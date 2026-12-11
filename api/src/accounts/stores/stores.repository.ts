import { Injectable } from '@nestjs/common';
import {
  Prisma,
  ApplicationStatus,
  ContentFormat,
  OfferParty,
  OfferStatus,
  IndustryCategory,
  SourceLinkKind,
  Store,
  StoreOnboardingStep,
  StoreSourceLink,
  UsageRights,
} from '@prisma/client';
import { PROPOSAL_POLICY } from '../../core/common/collaboration-policy';
import { PrismaService } from '../../core/prisma/prisma.service';
import { numberedSlug, SLUG_MAX_LENGTH } from './slugify';

// 공개하려는 가게의 네이버 장소 키를 이미 다른 가게가 공개해 두었다(부분 유니크 위반).
// 서비스가 409 PLACE_TAKEN으로 바꾼다.
export class PlaceTakenError extends Error {
  constructor() {
    super('place key already taken by a published store');
    this.name = 'PlaceTakenError';
  }
}

// 공개(publish)는 status·onboarding_step·published_at만 바꾸므로, 새로 어길 수 있는 유일 제약은
// 공개된 가게끼리의 네이버 장소 키뿐이다. 그래도 대상 정보가 있으면 그것으로 한 번 더 좁힌다.
function isPlaceKeyViolation(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target: unknown = error.meta?.target;
  if (target === undefined || target === null) return true;
  const names = (Array.isArray(target) ? target : [target]).filter(
    (name): name is string => typeof name === 'string',
  );
  return names.some((name) => name.includes('naver_place_key'));
}

export type StoreWithLinks = Store & { sourceLinks: StoreSourceLink[] };

// 공개 상세: 요청자의 살아 있는 지원(지원 중, 오퍼 받음)과 열린 오퍼가 있으면 한 건씩 함께 읽는다.
export type PublishedStoreDetail = Store & {
  applications: { status: ApplicationStatus }[];
  offers: {
    id: string;
    latestVersion: number;
    status: OfferStatus;
    turn: OfferParty;
  }[];
};

// 가게의 글자 항목. 비어 있으면 null이다(업종 분류는 항상 값이 있다).
export interface StoreFields {
  name: string | null;
  category: string | null;
  industry: IndustryCategory;
  neighborhood: string | null;
  regionSido: string | null;
  regionSigungu: string | null;
  coverPhotoPath: string | null;
  signatureMenu: string | null;
  hours: string | null;
  seats: string | null;
  bestShootingTime: string | null;
  intro: string | null;
  tags: string[];
  customerPhrases: string[];
  // 사업장 주소와 지도 좌표(DB에만 둔다), 네이버 후보의 중복 방지 키와 "네이버에서 가져옴" 칸 목록.
  // 링크 분석·직접 입력은 이 넷을 비워서(null, []) 덮어쓴다. 다른 방식의 가게로 바뀌기 때문이다.
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  naverPlaceKey: string | null;
  naverFilledFields: string[];
  // 네이버 후보의 전화번호(숫자만). 좌표와 같은 대우라 주소가 바뀌면 함께 비운다. 앱에는 내지 않는다.
  placePhone: string | null;
}

// 고칠 때 쓰는 항목: 모양 항목 일부와 모집 한 줄, 예약 필수. 분석이 덮어쓰는 StoreFields에는 이 둘이 없다(다시 분석해도 지워지지 않는다).
export type StoreUpdateData = Partial<StoreFields> & {
  recruitLine?: string | null;
  reservationRequired?: boolean;
};

// 주소 이름이 겹쳐 다시 시도하는 최대 횟수. 같은 이름의 가게가 동시에 만들어질 때만 반복된다.
const SLUG_ATTEMPTS = 5;

export interface DefaultTermsData {
  format: ContentFormat;
  voucherName: string | null;
  voucherValue: number | null;
  voucherPeople: number | null;
  fixedCash: number;
  viewRatePerThousand: number | null;
  perViewCap: number | null;
  usageRights: UsageRights;
}

export interface SourceLinkData {
  kind: SourceLinkKind;
  url: string;
  summary: string | null;
}

// 링크는 지워진 행을 빼고, 종류 순서(네이버 지도, 캐치테이블, 인스타그램)로 읽는다.
const WITH_LINKS = {
  sourceLinks: { where: { deletedAt: null }, orderBy: { kind: 'asc' } },
} as const;

// 공개 조건: 공개 상태이고, 지워지지 않았고, 기본 오퍼 조건이 있다.
// 목록과 상세가 같은 조건을 쓰도록 한 곳에 둔다. 4번 계획이 업종 필터를 여기에 끼운다.
const PUBLISHED = {
  status: 'PUBLISHED',
  deletedAt: null,
  defaultFormat: { not: null },
} as const;

// 크리에이터에게 보여 주는 가게(목록·저장된 오늘 목록·상세)는 사장님의 이용이 정지되지 않은 것만이다(브랜드 탐색 설계 "둘러보기").
// PUBLISHED에 넣지 않은 까닭: 그 조건은 이미 있는 오퍼·결제·납품 화면의 가게 카드(findPublishedById)도 쓰는데,
// 정지가 진행 중인 협업을 건드리면 안 된다(정지는 새 노출만 막는다).
const NOT_SUSPENDED_OWNER = { owner: { suspendedAt: null } } as const;

// 가게 조회는 모두 여기를 거친다.
@Injectable()
export class StoresRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 지워진(deleted_at) 가게는 없는 것으로 본다.
  findActiveByOwnerId(ownerId: string): Promise<StoreWithLinks | null> {
    return this.prisma.store.findFirst({
      where: { ownerId, deletedAt: null },
      include: WITH_LINKS,
    });
  }

  // 공개 여부와 관계없이 읽는다(지워진 가게는 없는 것). 제안 상세처럼 당사자가 읽는 곳이 쓴다.
  findById(storeId: string): Promise<Store | null> {
    return this.prisma.store.findFirst({
      where: { id: storeId, deletedAt: null },
    });
  }

  // 가게가 넣은 인스타그램 링크 주소(없으면 null). 평소 조회수를 읽을 계정을 정하는 데 쓴다.
  async findInstagramLinkUrl(storeId: string): Promise<string | null> {
    const link = await this.prisma.storeSourceLink.findFirst({
      where: { storeId, kind: 'INSTAGRAM', deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { url: true },
    });
    return link?.url ?? null;
  }

  // 다른 주인의 공개된 가게 중 같은 네이버 장소 키를 가진 것. 등록 중인 가게와 지워진 가게는 막지 않는다.
  findPublishedByPlaceKey(
    placeKey: string,
    exceptOwnerId: string,
  ): Promise<Store | null> {
    return this.prisma.store.findFirst({
      where: {
        naverPlaceKey: placeKey,
        status: 'PUBLISHED',
        deletedAt: null,
        ownerId: { not: exceptOwnerId },
      },
    });
  }

  findPublishedById(storeId: string): Promise<Store | null> {
    return this.prisma.store.findFirst({
      where: { id: storeId, ...PUBLISHED },
    });
  }

  // 새 지원·제안처럼 그 가게 앞으로 새 행을 만드는 쪽이 쓴다: 공개된 가게이고 사장님의 이용이 정지되지 않았다.
  // 이미 있는 오퍼·협업이 읽는 findPublishedById는 정지와 상관없이 그대로 둔다(정지는 진행 중인 협업을 건드리지 않는다).
  findReachablePublishedById(storeId: string): Promise<Store | null> {
    return this.prisma.store.findFirst({
      where: { id: storeId, ...PUBLISHED, ...NOT_SUSPENDED_OWNER },
    });
  }

  // 저장된 오늘 목록의 가게를 다시 읽는다. 공개가 내려갔거나 지워진 가게는 빠진다. 최근 공개 순.
  findPublishedByIds(ids: string[]): Promise<Store[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.prisma.store.findMany({
      where: { ...PUBLISHED, ...NOT_SUSPENDED_OWNER, id: { in: ids } },
      orderBy: [
        { publishedAt: { sort: 'desc', nulls: 'last' } },
        { id: 'asc' },
      ],
    });
  }

  // 지원 모듈을 import하면 모듈이 순환하므로, 내 지원 상태는 관계로 함께 읽는다.
  // 열린 오퍼: 기한 전의 SENT, 협업이 끝나지 않은(closedAt 없는) ACCEPTED, 방금 거절해 아직 되돌릴 수 있는 DECLINED.
  // 결제 기한이 지난 ACCEPTED는 곧 만료로 저장되므로 뺀다. 마지막 것은 제안(proposeToStore)이 열린 오퍼로 보아 409를 내는 것과 같은 기준이다.
  findPublishedDetail(
    storeId: string,
    viewerId: string,
    now: Date,
  ): Promise<PublishedStoreDetail | null> {
    const undoSince = new Date(
      now.getTime() - PROPOSAL_POLICY.declineUndoSeconds * 1000,
    );
    return this.prisma.store.findFirst({
      where: { id: storeId, ...PUBLISHED, ...NOT_SUSPENDED_OWNER },
      include: {
        applications: {
          where: {
            creatorId: viewerId,
            status: { in: ['APPLIED', 'OFFERED'] },
            deletedAt: null,
          },
          select: { status: true },
          take: 1,
        },
        offers: {
          where: {
            creatorId: viewerId,
            deletedAt: null,
            closedAt: null,
            OR: [
              { status: 'SENT', expiresAt: { gt: now } },
              {
                status: 'ACCEPTED',
                OR: [{ paymentDueAt: null }, { paymentDueAt: { gt: now } }],
              },
              { status: 'DECLINED', declinedAt: { gt: undoSince } },
            ],
          },
          select: { id: true, latestVersion: true, status: true, turn: true },
          take: 1,
        },
      },
    });
  }

  // 최근 공개 순. 지역 순서는 서비스가 이 순서를 지키며 묶는다.
  listPublished(excludeOwnerId: string): Promise<Store[]> {
    return this.prisma.store.findMany({
      where: {
        ...PUBLISHED,
        ...NOT_SUSPENDED_OWNER,
        ownerId: { not: excludeOwnerId },
      },
      orderBy: [
        { publishedAt: { sort: 'desc', nulls: 'last' } },
        { id: 'asc' },
      ],
    });
  }

  // 등록 중인 가게를 분석 결과로 덮어쓰거나, 없으면 만든다. 이미 공개된 가게면 아무것도 바꾸지 않고 null.
  // 같은 사용자의 요청이 동시에 와도 owner_id 유니크 때문에 가게는 하나이고, 갱신 조건(DRAFT)이
  // 갱신 문장 안에 있어서 확인한 뒤 공개되어도 공개된 가게를 덮어쓰지 않는다.
  replaceDraft(
    ownerId: string,
    fields: StoreFields,
    links: SourceLinkData[],
    now: Date,
  ): Promise<StoreWithLinks | null> {
    return this.prisma.$transaction(async (tx) => {
      // upsert는 먼저 찾고 넣는 두 단계라 처음 만들 때 두 요청이 겹치면 유일 제약에 걸려 500이 된다.
      // ON CONFLICT DO NOTHING으로 한 문장에 처리해 겹쳐도 가게는 하나이고 둘 다 이어 간다.
      await tx.store.createMany({
        data: [{ ownerId }],
        skipDuplicates: true,
      });
      const store = await tx.store.findUniqueOrThrow({ where: { ownerId } });
      const { count } = await tx.store.updateMany({
        where: { id: store.id, status: 'DRAFT' },
        data: { ...fields, onboardingStep: 'PAGE', deletedAt: null },
      });
      if (count === 0) return null;
      // 출처 링크는 이번 링크로 통째로 바꾼다. 이전 것은 지운 표시만 한다.
      await tx.storeSourceLink.updateMany({
        where: { storeId: store.id, deletedAt: null },
        data: { deletedAt: now },
      });
      await tx.storeSourceLink.createMany({
        data: links.map((link) => ({ storeId: store.id, ...link })),
      });
      return tx.store.findUniqueOrThrow({
        where: { id: store.id },
        include: WITH_LINKS,
      });
    });
  }

  // 네이버로 찾은 가게로 등록 중인 가게를 만들거나 덮어쓴다. 링크는 NAVER_MAP 하나로 통째로 바꾼다.
  // replaceDraft와 같은 조건부 갱신이라 이미 공개된 가게면 아무것도 바꾸지 않고 null이다.
  saveNaverDraft(
    ownerId: string,
    fields: StoreFields,
    link: SourceLinkData,
    now: Date,
  ): Promise<StoreWithLinks | null> {
    return this.replaceDraft(ownerId, fields, [link], now);
  }

  setTrialInfo(
    storeId: string,
    info: { monthlyFee: number; endsOn: Date; postCount: number },
  ): Promise<StoreWithLinks> {
    return this.prisma.store.update({
      where: { id: storeId },
      // 정보가 바뀌면 "나중에"로 숨긴 것도 풀어, 새 종료일 기준으로 다시 보여 준다.
      data: {
        trialMonthlyFee: info.monthlyFee,
        trialEndsOn: info.endsOn,
        trialPostCount: info.postCount,
        trialSnoozedUntil: null,
      },
      include: WITH_LINKS,
    });
  }

  clearTrialInfo(storeId: string): Promise<StoreWithLinks> {
    return this.prisma.store.update({
      where: { id: storeId },
      data: {
        trialMonthlyFee: null,
        trialEndsOn: null,
        trialPostCount: null,
        trialSnoozedUntil: null,
      },
      include: WITH_LINKS,
    });
  }

  snoozeTrialCompare(storeId: string, until: Date): Promise<StoreWithLinks> {
    return this.prisma.store.update({
      where: { id: storeId },
      data: { trialSnoozedUntil: until },
      include: WITH_LINKS,
    });
  }

  // 처음 본 시각만 남긴다.
  async markTrialHintSeen(storeId: string, now: Date): Promise<void> {
    await this.prisma.store.updateMany({
      where: { id: storeId, trialHintSeenAt: null },
      data: { trialHintSeenAt: now },
    });
  }

  // 직접 입력으로 등록 중인 가게를 만들거나 덮어쓴다. 이미 저장된 링크는 건드리지 않는다.
  // 공개된 가게면 아무것도 바꾸지 않고 null이다(replaceDraft와 같은 조건부 갱신).
  async saveManualDraft(
    ownerId: string,
    fields: StoreFields,
  ): Promise<StoreWithLinks | null> {
    return this.prisma.$transaction(async (tx) => {
      // upsert는 먼저 찾고 넣는 두 단계라 처음 만들 때 두 요청이 겹치면 유일 제약에 걸려 500이 된다.
      // ON CONFLICT DO NOTHING으로 한 문장에 처리해 겹쳐도 가게는 하나이고 둘 다 이어 간다.
      await tx.store.createMany({
        data: [{ ownerId }],
        skipDuplicates: true,
      });
      const store = await tx.store.findUniqueOrThrow({ where: { ownerId } });
      const { count } = await tx.store.updateMany({
        where: { id: store.id, status: 'DRAFT' },
        data: { ...fields, onboardingStep: 'PAGE', deletedAt: null },
      });
      if (count === 0) return null;
      return tx.store.findUniqueOrThrow({
        where: { id: store.id },
        include: WITH_LINKS,
      });
    });
  }

  // 주소 이름이 아직 없는 가게에만 만든다(WHERE slug IS NULL). 이미 있으면 바꾸지 않는다.
  // base가 쓰였으면 -2, -3…을 붙이고, 확인과 저장 사이에 다른 가게가 가져가 유일 제약에 걸리면 다시 고른다.
  async assignSlug(storeId: string, base: string): Promise<StoreWithLinks> {
    for (let attempt = 1; attempt <= SLUG_ATTEMPTS; attempt += 1) {
      const taken = new Set(
        (
          await this.prisma.store.findMany({
            // 번호를 붙이려고 잘린 이름도 찾도록 번호 자리(최대 5자)를 비운 앞부분으로 찾는다.
            where: {
              slug: { startsWith: base.slice(0, SLUG_MAX_LENGTH - 6) },
            },
            select: { slug: true },
          })
        ).map((row) => row.slug),
      );
      let slug = base;
      for (let n = 2; taken.has(slug); n += 1) slug = numberedSlug(base, n);
      try {
        await this.prisma.store.updateMany({
          where: { id: storeId, slug: null },
          data: { slug },
        });
        break;
      } catch (error) {
        const clash =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';
        if (!clash || attempt === SLUG_ATTEMPTS) throw error;
      }
    }
    return this.prisma.store.findUniqueOrThrow({
      where: { id: storeId },
      include: WITH_LINKS,
    });
  }

  update(storeId: string, data: StoreUpdateData): Promise<StoreWithLinks> {
    return this.prisma.store.update({
      where: { id: storeId },
      data,
      include: WITH_LINKS,
    });
  }

  // 비어 있는 칸만 채운다(Ruling P18). 칸마다 "그 칸이 null일 때만"을 갱신 문장 안에 두어, 읽은 뒤 사장님이 값을 넣어도 덮어쓰지 않는다.
  // 좌표는 위도·경도가 한 쌍이라 둘 다 비어 있을 때만 함께 채운다(반쪽 좌표는 틀린 위치다).
  fillEmptyLocation(
    storeId: string,
    fill: {
      address?: string;
      coordinates?: { latitude: number; longitude: number };
      placePhone?: string;
    },
  ): Promise<StoreWithLinks> {
    return this.prisma.$transaction(async (tx) => {
      if (fill.address !== undefined) {
        await tx.store.updateMany({
          where: { id: storeId, address: null },
          data: { address: fill.address },
        });
      }
      if (fill.coordinates !== undefined) {
        await tx.store.updateMany({
          where: { id: storeId, latitude: null, longitude: null },
          data: fill.coordinates,
        });
      }
      if (fill.placePhone !== undefined) {
        await tx.store.updateMany({
          where: { id: storeId, placePhone: null },
          data: { placePhone: fill.placePhone },
        });
      }
      return tx.store.findUniqueOrThrow({
        where: { id: storeId },
        include: WITH_LINKS,
      });
    });
  }

  setOnboardingStep(
    storeId: string,
    step: StoreOnboardingStep,
  ): Promise<StoreWithLinks> {
    return this.prisma.store.update({
      where: { id: storeId },
      data: { onboardingStep: step },
      include: WITH_LINKS,
    });
  }

  setDefaultTerms(
    storeId: string,
    terms: DefaultTermsData,
  ): Promise<StoreWithLinks> {
    return this.prisma.store.update({
      where: { id: storeId },
      data: {
        defaultFormat: terms.format,
        defaultVoucherName: terms.voucherName,
        defaultVoucherValue: terms.voucherValue,
        defaultVoucherPeople: terms.voucherPeople,
        defaultFixedCash: terms.fixedCash,
        defaultViewRatePerThousand: terms.viewRatePerThousand,
        defaultPerViewCap: terms.perViewCap,
        defaultUsageRights: terms.usageRights,
      },
      include: WITH_LINKS,
    });
  }

  // DRAFT일 때만 공개로 바꾼다. 이미 공개된 가게는 공개 시각을 그대로 둔다.
  // 같은 네이버 장소 키를 가진 다른 가게가 먼저 공개돼 있으면 부분 유니크가 막아 PlaceTakenError를 던진다.
  async publish(storeId: string, now: Date): Promise<StoreWithLinks> {
    try {
      await this.prisma.store.updateMany({
        where: { id: storeId, status: 'DRAFT' },
        data: { status: 'PUBLISHED', onboardingStep: 'DONE', publishedAt: now },
      });
    } catch (error) {
      if (isPlaceKeyViolation(error)) throw new PlaceTakenError();
      throw error;
    }
    return this.prisma.store.findUniqueOrThrow({
      where: { id: storeId },
      include: WITH_LINKS,
    });
  }

  // 회원 탈퇴: 정리할 가게의 id와 지울 사진 경로. 가게가 없으면 null.
  findForDeletion(
    ownerId: string,
  ): Promise<{ id: string; coverPhotoPath: string | null } | null> {
    return this.prisma.store.findFirst({
      where: { ownerId, deletedAt: null },
      select: { id: true, coverPhotoPath: true },
    });
  }

  // 회원 탈퇴: 공개를 내리고 프로필을 지운다. 행은 남긴다(상대 화면의 오퍼·협업이 이 행을 가리키고, 이름 자리에 label이 보인다).
  // 공개 주소 이름(slug)·위치·연락·소개처럼 가게를 알아볼 수 있는 값은 비우고, 연결한 링크와 만든 초안은 소프트 삭제한다.
  // AI 초안 기능은 지웠지만(2026-12-06) 테이블 `store_content_drafts`에는 옛 행이 남아 있어 탈퇴 정리를 그대로 둔다(행이 더 생기지는 않는다).
  // 테이블을 지우는 마이그레이션은 소유자 확인 뒤에 한다.
  // 이미 정리한 가게에 다시 불러도 같은 값이 된다.
  async anonymizeForDeletion(
    storeId: string,
    label: string,
    now: Date,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.store.update({
        where: { id: storeId },
        data: {
          status: 'DRAFT',
          publishedAt: null,
          name: label,
          category: null,
          neighborhood: null,
          regionSido: null,
          regionSigungu: null,
          address: null,
          latitude: null,
          longitude: null,
          naverPlaceKey: null,
          naverFilledFields: [],
          placePhone: null,
          coverPhotoPath: null,
          signatureMenu: null,
          hours: null,
          seats: null,
          bestShootingTime: null,
          intro: null,
          slug: null,
          tags: [],
          customerPhrases: [],
          recruitLine: null,
          updatedAt: now,
        },
      }),
      this.prisma.storeSourceLink.updateMany({
        where: { storeId, deletedAt: null },
        data: { deletedAt: now },
      }),
      this.prisma.storeContentDraft.updateMany({
        where: { storeId, deletedAt: null },
        data: { deletedAt: now },
      }),
    ]);
  }
}
