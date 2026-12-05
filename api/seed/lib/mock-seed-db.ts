import { randomUUID } from 'node:crypto';
import type {
  ContentFormat,
  OfferEndReason,
  OfferParty,
  Prisma,
  PrismaClient,
  SettlementMethod,
  SourceLinkKind,
  UsageRights,
} from '@prisma/client';
import type { Posting } from '../../src/money/ledger/ledger-postings';
import {
  settlePayoutKey,
  settleRefundKey,
} from '../../src/money/settlements/job-keys';

export interface MockCreatorProfileData {
  displayName: string;
  contentFocus: string | null;
  instagramHandle: string | null;
  photoPath: string | null;
  regionSido: string;
  regionSigungu: string | null;
}

// 시드가 만드는 대표 게시물(모두 사진첩, 사진). 순서는 목록의 차례(1번부터)다.
export interface MockFeaturedPostData {
  mediaPath: string;
  caption: string;
}

export interface MockStoreData {
  name: string;
  category: string;
  neighborhood: string;
  regionSido: string;
  regionSigungu: string;
  coverPhotoPath: string;
  signatureMenu: string;
  hours: string;
  seats: string;
  bestShootingTime: string;
  intro: string;
  slug: string;
  tags: string[];
  customerPhrases: string[];
  recruitLine: string;
  trialMonthlyFee: number;
  trialEndsOn: Date;
  trialPostCount: number;
  // 다시 돌릴 때마다 비교 줄이 보이도록 "나중에"와 안내 확인 기록을 비운다.
  trialSnoozedUntil: Date | null;
  trialHintSeenAt: Date | null;
  defaultFormat: ContentFormat;
  defaultVoucherName: string | null;
  defaultVoucherValue: number | null;
  defaultVoucherPeople: number | null;
  defaultFixedCash: number;
  defaultViewRatePerThousand: number | null;
  defaultPerViewCap: number | null;
  defaultUsageRights: UsageRights;
  publishedAt: Date;
}

export interface MockSourceLinkData {
  kind: SourceLinkKind;
  url: string;
  summary: string | null;
}

export interface MockApplicationData {
  creatorId: string;
  pitch: string | null;
  createdAt: Date;
}

export interface MockVersionData {
  number: number;
  authorParty: OfferParty;
  format: ContentFormat;
  pieces: number;
  voucherName: string | null;
  voucherValue: number | null;
  voucherPeople: number | null;
  fixedCash: number;
  viewRatePerThousand: number | null;
  perViewCap: number | null;
  usageRights: UsageRights;
  idea: string | null;
  principles: string[];
  series: {
    name: string;
    format: ContentFormat;
    note: string | null;
  } | null;
  createdAt: Date;
}

// 제안(오퍼) 하나와 그 판본들. 만든 뒤의 상태를 그대로 적는다(수락·거절·기한 같은 흐름은 시드가 거치지 않는다).
export interface MockOfferData {
  // 협업이 어느 오퍼에 붙는지 가리키는 이름표(저장하지 않는다).
  key: string;
  creatorId: string;
  status: 'SENT' | 'ACCEPTED' | 'DECLINED';
  turn: OfferParty;
  initiatedBy: OfferParty;
  endReason: OfferEndReason | null;
  endedBy: OfferParty | null;
  createdAt: Date;
  expiresAt: Date;
  acceptedAt: Date | null;
  declinedAt: Date | null;
  // 협업이 끝난 시각. 차면 ACCEPTED여도 열린 오퍼로 세지 않는다.
  closedAt: Date | null;
  versions: MockVersionData[];
}

// 정산까지 끝난 협업 한 건(돈, 조회수, 지급·환급 행, 장부 줄)을 통째로 적는다.
export interface MockCollaborationData {
  offerKey: string;
  creatorId: string;
  terms: Prisma.InputJsonObject;
  settlementMethod: SettlementMethod;
  fundedAt: Date;
  submitDueAt: Date;
  submittedUrl: string;
  submittedAt: Date;
  countingEndsAt: Date;
  payment: {
    amountEscrow: number;
    amountFee: number;
    feeRate: number;
    pgTransactionId: string;
  };
  snapshots: { dayIndex: number; views: number; takenAt: Date }[];
  settlement: {
    finalViews: number;
    payoutAmount: number;
    refundAmount: number;
    // 확인 절차를 거쳐 끝난 정산이다(계산 상자가 고정 현금과 조회수 수당을 나눠 보여 준다).
    fixedCashAmount: number;
    viewPayAmount: number;
    status: 'CONFIRMED';
    calculatedAt: Date;
    confirmedAt: Date;
    confirmedBy: 'COMMISSIONER' | 'AUTO';
    settledAt: Date;
    usualViews: number;
    multiplierTenths: number;
    usualReadAt: Date;
  };
  payout: { amount: number; scheduledFor: Date };
  refund: { amount: number };
  // 장부 줄. 결제 승인 묶음과 정산 묶음이고, 실제 서비스와 같은 계산 함수로 만든 값이다.
  fundingPostings: Posting[];
  settlementPostings: Posting[];
}

// 링크를 낸 뒤 사장님의 납품 확인을 기다리는 협업 한 건(COUNTING, 확인 행 PENDING). 정산 전이라 정산·지급·환급·조회수 줄은 없다.
// 제공 혜택만 오퍼는 낼 돈이 없어 payment이 null이고 장부 줄도 비어 있으며 countingEndsAt도 없다.
export interface MockPendingDeliveryData {
  offerKey: string;
  creatorId: string;
  terms: Prisma.InputJsonObject;
  settlementMethod: SettlementMethod;
  fundedAt: Date;
  submitDueAt: Date;
  // 이 링크가 다시 돌릴 때 이 협업을 찾는 표지다(돈이 없는 협업은 결제 표지가 없어서). 시드끼리 서로 달라야 한다.
  submittedUrl: string;
  submittedAt: Date;
  // 측정 기간이 끝나는 시각. 돈이 있을 때만 제출 + 7일이다.
  countingEndsAt: Date | null;
  // 자동 확인 시각(제출 + 48시간).
  confirmDueAt: Date;
  payment: {
    amountEscrow: number;
    amountFee: number;
    feeRate: number;
    pgTransactionId: string;
  } | null;
  // 결제 승인 묶음(서버와 같은 계산 함수로 만든 값). 돈이 없으면 빈 목록이다.
  fundingPostings: Posting[];
}

export interface MockSeriesData {
  creatorId: string;
  name: string;
  format: ContentFormat;
  note: string | null;
}

export interface MockStoreFlowInput {
  storeId: string;
  // 협업을 맡긴 쪽(commissioner)인 가게 사장님.
  ownerId: string;
  mockCreatorIds: string[];
  applications: MockApplicationData[];
  offers: MockOfferData[];
  collaboration: MockCollaborationData;
  // 납품 확인을 기다리는 협업들(제공 혜택만, 고정 현금).
  pendingDeliveries: MockPendingDeliveryData[];
  series: MockSeriesData[];
}

// 목업 가게·크리에이터 행을 맞추는 포트. 테스트에서는 손으로 쓴 가짜를, 실행에서는 Prisma 구현을 쓴다.
export interface MockSeedDb {
  upsertCreatorProfile(
    userId: string,
    data: MockCreatorProfileData,
  ): Promise<void>;
  // 이 크리에이터의 대표 게시물을 목록으로 통째로 바꾼다(목업 계정의 행만 대상이라 실제로 지우고 다시 만든다).
  replaceFeaturedPosts(
    userId: string,
    posts: MockFeaturedPostData[],
  ): Promise<void>;
  // 가게는 한 계정에 하나라 ownerId로 맞춘다. 출처 링크는 목업 목록으로 통째로 바꾼다.
  upsertStore(
    ownerId: string,
    data: MockStoreData,
    links: MockSourceLinkData[],
  ): Promise<{ storeId: string }>;
  // 이 가게와 목업 크리에이터들의 지원·제안(과 그 협업·돈 행)·시리즈만 지우고 다시 만든다. 그 밖의 행은 건드리지 않는다.
  resetStoreFlow(input: MockStoreFlowInput): Promise<void>;
}

// 한 번 돌고 끝나는 시드라서 repository를 거치지 않고 Prisma를 직접 쓴다.
export class PrismaMockSeedDb implements MockSeedDb {
  constructor(private readonly prisma: PrismaClient) {}

  async upsertCreatorProfile(
    userId: string,
    data: MockCreatorProfileData,
  ): Promise<void> {
    await this.prisma.creatorProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      // deletedAt을 비우는 건, 지워진 채 남은 목업 프로필이 시드 뒤에도 안 보이는 것을 막기 위해서다.
      update: { ...data, deletedAt: null },
    });
  }

  async replaceFeaturedPosts(
    userId: string,
    posts: MockFeaturedPostData[],
  ): Promise<void> {
    await this.prisma.$transaction([
      // 릴스 보기 기록(feed_views)이 게시물을 RESTRICT로 가리키므로 게시물보다 먼저 지운다. 목업 크리에이터의 게시물에 쌓인 기록만 대상이다.
      this.prisma.feedView.deleteMany({
        where: { post: { creatorId: userId } },
      }),
      this.prisma.featuredPost.deleteMany({ where: { creatorId: userId } }),
      this.prisma.featuredPost.createMany({
        data: posts.map((post, index) => ({
          creatorId: userId,
          position: index + 1,
          source: 'GALLERY' as const,
          kind: 'PHOTO' as const,
          mediaPath: post.mediaPath,
          caption: post.caption,
        })),
      }),
    ]);
  }

  async upsertStore(
    ownerId: string,
    data: MockStoreData,
    links: MockSourceLinkData[],
  ): Promise<{ storeId: string }> {
    const fields = {
      ...data,
      status: 'PUBLISHED' as const,
      onboardingStep: 'DONE' as const,
      industry: 'FOOD_CAFE' as const,
    };
    const store = await this.prisma.store.upsert({
      where: { ownerId },
      create: { ownerId, ...fields },
      update: { ...fields, deletedAt: null },
    });
    // 링크는 id를 기억할 필요가 없어서 지우고 다시 만든다. 이 가게의 행만 대상이다.
    await this.prisma.$transaction([
      this.prisma.storeSourceLink.deleteMany({ where: { storeId: store.id } }),
      this.prisma.storeSourceLink.createMany({
        data: links.map((l) => ({ ...l, storeId: store.id })),
      }),
    ]);
    return { storeId: store.id };
  }

  async resetStoreFlow(input: MockStoreFlowInput): Promise<void> {
    const {
      storeId,
      ownerId,
      mockCreatorIds,
      collaboration: c,
      pendingDeliveries,
    } = input;
    // 이 시드가 전에 만든 협업만 지운다: 시드가 고정한 결제 표지(pgTransactionId)로 찾는다.
    // 시연 중 앱으로 만든 협업이나 시험 계정의 협업은 이 범위가 아니라서, 그 돈 행(장부는 만들기만 하는 표)과 함께 남는다.
    const previousSeedPayments = await this.prisma.payment.findMany({
      where: {
        pgTransactionId: {
          in: [
            c.payment.pgTransactionId,
            ...pendingDeliveries.flatMap((p) =>
              p.payment ? [p.payment.pgTransactionId] : [],
            ),
          ],
        },
      },
      select: { collaborationId: true },
    });
    // 제공 혜택만 협업은 결제 행이 없어 이 가게의 협업 중 시드가 정한 제출 링크로 찾는다.
    const previousSeedByLink = await this.prisma.collaboration.findMany({
      where: {
        storeId,
        // 목업 크리에이터의 협업만: 같은 링크를 낸 다른 사람의 협업을 시드가 지우지 않게 범위를 더 좁힌다.
        creatorId: { in: mockCreatorIds },
        submittedUrl: { in: pendingDeliveries.map((p) => p.submittedUrl) },
      },
      select: { id: true },
    });
    const seedCollaborationIds = [
      ...new Set([
        ...previousSeedPayments.map((p) => p.collaborationId),
        ...previousSeedByLink.map((p) => p.id),
      ]),
    ];
    const ofSeed = { collaborationId: { in: seedCollaborationIds } };

    // 오퍼가 지원을 가리키므로 오퍼를 먼저 지운다. 부분 유니크 인덱스(살아 있는 지원·열린 오퍼는 하나)
    // 때문에 논리 삭제가 아니라 실제로 지운다. 목업 계정의 행만 지우는 시드라서 허용한다.
    const scope = {
      OR: [{ storeId }, { creatorId: { in: mockCreatorIds } }],
    };
    // 지우는 오퍼는 협업이 안 붙은 것과 시드 협업의 오퍼뿐이다(남의 협업이 붙은 오퍼는 지울 수 없어 남긴다).
    // 남은 오퍼가 열린 오퍼(수락됐고 협업이 안 끝남)라 새 제안과 부분 유니크 인덱스에 걸리면 시드는 실패한다(지우지 않는다).
    const offerScope = {
      AND: [
        scope,
        {
          OR: [
            { collaboration: { is: null } },
            { collaboration: { is: { id: { in: seedCollaborationIds } } } },
          ],
        },
      ],
    };

    // 새 행의 id를 먼저 정해, 서로 가리키는 행을 한 번의 배치 트랜잭션으로 만든다(원격 DB라 왕복을 줄인다).
    const offerIds = new Map(input.offers.map((o) => [o.key, randomUUID()]));
    const offerId = offerIds.get(c.offerKey);
    if (!offerId) throw new Error('협업이 붙을 오퍼를 찾지 못했어요.');
    const collaborationId = randomUUID();
    const paymentId = randomUUID();
    // 납품 확인 대기 협업마다 id를 먼저 정한다(결제 id도 장부 멱등 키에 쓰인다).
    const pendingIds = pendingDeliveries.map((p) => ({
      data: p,
      collaborationId: randomUUID(),
      paymentId: randomUUID(),
      offerId: offerIds.get(p.offerKey),
    }));
    if (pendingIds.some((p) => !p.offerId)) {
      throw new Error('납품 확인 대기 협업이 붙을 오퍼를 찾지 못했어요.');
    }

    const ledgerRows = (
      key: string,
      postings: Posting[],
      forCollaborationId = collaborationId,
    ): Prisma.LedgerEntryCreateManyInput[] => {
      const batchId = randomUUID();
      return postings
        .filter((p) => p.amount !== 0)
        .map((p) => ({
          collaborationId: forCollaborationId,
          batchId,
          debitAccount: p.debit,
          creditAccount: p.credit,
          amount: p.amount,
          reason: p.reason,
          idempotencyKey: key,
        }));
    };

    // 남기는 오퍼(남의 협업이 붙은 오퍼)가 가리키는 지원은 지우지 않는다. 지우면 DB가 그 오퍼의 지원 칸을 비워 남의 오퍼를 바꾸게 된다.
    const keptOffers = await this.prisma.offer.findMany({
      where: {
        AND: [
          scope,
          { applicationId: { not: null } },
          { collaboration: { is: { id: { notIn: seedCollaborationIds } } } },
        ],
      },
      select: { applicationId: true },
    });
    const keptApplicationIds = keptOffers.flatMap((o) =>
      o.applicationId ? [o.applicationId] : [],
    );
    // 남긴 지원 중 이 가게의 살아 있는(APPLIED, OFFERED) 지원과 같은 크리에이터의 목업 지원은 새로 만들지 않는다.
    // 같은 가게·크리에이터의 살아 있는 지원은 부분 유니크 인덱스로 하나뿐이라, 만들면 시드가 P2002로 실패한다.
    // 오퍼 시드는 지원을 가리키지 않아서(applicationId 없음) 남긴 지원을 그대로 두면 이어지는 곳이 깨지지 않는다.
    const keptLiveApplications = await this.prisma.application.findMany({
      where: {
        id: { in: keptApplicationIds },
        storeId,
        status: { in: ['APPLIED', 'OFFERED'] },
        deletedAt: null,
      },
      select: { creatorId: true },
    });
    const keptLiveCreatorIds = new Set(
      keptLiveApplications.map((a) => a.creatorId),
    );
    const newApplications = input.applications.filter(
      (a) => !keptLiveCreatorIds.has(a.creatorId),
    );

    await this.prisma.$transaction([
      this.prisma.ledgerEntry.deleteMany({ where: ofSeed }),
      this.prisma.viewSnapshot.deleteMany({ where: ofSeed }),
      this.prisma.payout.deleteMany({ where: ofSeed }),
      this.prisma.refund.deleteMany({ where: ofSeed }),
      this.prisma.settlement.deleteMany({ where: ofSeed }),
      // 협업을 가리키는 자식 표(캡처, 이의)도 시드가 만든 협업 것만 지운다. 협업보다 먼저 지워야 한다.
      this.prisma.viewEvidence.deleteMany({ where: ofSeed }),
      this.prisma.settlementDispute.deleteMany({ where: ofSeed }),
      // 5번 계획의 표도 협업을 가리킨다(FK는 onDelete가 없어 RESTRICT). 앱에서 대화를 열거나 계약을 맺은 시드 협업이 있으면
      // 협업을 못 지워 시드가 P2003으로 실패하므로 먼저 지운다. 멤버와 메시지는 대화방보다, 계약은 결제보다 먼저다.
      this.prisma.conversationMember.deleteMany({
        where: { conversation: ofSeed },
      }),
      this.prisma.message.deleteMany({ where: { conversation: ofSeed } }),
      this.prisma.conversation.deleteMany({ where: ofSeed }),
      this.prisma.contract.deleteMany({ where: ofSeed }),
      this.prisma.termsVersion.deleteMany({ where: ofSeed }),
      this.prisma.match.deleteMany({ where: ofSeed }),
      // 확인 행도 협업을 가리킨다(FK는 RESTRICT). 앱에서 "납품 확인"을 눌러 보관함 줄(keep_entries)이 생긴 시드 협업도
      // 있어 둘 다 협업보다 먼저 지운다. 보관함 줄은 사람이 읽는 기록이지만 시드 협업은 어차피 새 협업으로 바뀐다.
      this.prisma.deliveryConfirmation.deleteMany({ where: ofSeed }),
      this.prisma.keepEntry.deleteMany({ where: ofSeed }),
      // 회고도 협업을 가리킨다(FK RESTRICT). 회고 서비스는 협업 종류를 안 보고 SETTLED면 받아서, 제공 혜택만 시드 협업을
      // 시연 중 확인하면 양쪽이 회고를 남길 수 있다. 지우지 않으면 다음 시드가 P2003으로 실패한다.
      this.prisma.retrospective.deleteMany({ where: ofSeed }),
      this.prisma.payment.deleteMany({ where: ofSeed }),
      this.prisma.cancelRequest.deleteMany({ where: ofSeed }),
      this.prisma.opsAuditLog.deleteMany({ where: ofSeed }),
      this.prisma.collaboration.deleteMany({
        where: { id: { in: seedCollaborationIds } },
      }),
      // 대화방은 협업 없이 오퍼만 가리킬 수도 있다(오퍼 대화, FK RESTRICT). 시연 중 앱에서 아직 수락 전인 시드 오퍼의
      // 대화를 열면 이 방이 생겨, 위의 협업 대화만 지워서는 오퍼를 못 지워 시드가 P2003으로 실패한다.
      // 지우는 오퍼(offerScope)의 방만 멤버, 메시지, 방 순서로 먼저 지운다. 남의 협업이 붙은 오퍼의 방은 범위 밖이라 남는다.
      this.prisma.conversationMember.deleteMany({
        where: { conversation: { offer: offerScope } },
      }),
      this.prisma.message.deleteMany({
        where: { conversation: { offer: offerScope } },
      }),
      this.prisma.conversation.deleteMany({ where: { offer: offerScope } }),
      // 판본이 오퍼를 가리키므로 판본, 오퍼, 지원 순서로 지운다.
      this.prisma.offerVersion.deleteMany({ where: { offer: offerScope } }),
      this.prisma.offer.deleteMany({ where: offerScope }),
      this.prisma.application.deleteMany({
        where: { AND: [scope, { id: { notIn: keptApplicationIds } }] },
      }),
      this.prisma.creatorSeries.deleteMany({
        where: { creatorId: { in: mockCreatorIds } },
      }),
      this.prisma.application.createMany({
        data: newApplications.map((a) => ({
          storeId,
          creatorId: a.creatorId,
          status: 'APPLIED' as const,
          pitch: a.pitch,
          createdAt: a.createdAt,
        })),
      }),
      this.prisma.creatorSeries.createMany({ data: input.series }),
      // createMany는 판본을 함께 만들 수 없어 오퍼마다 만든다. 오퍼의 조건은 판본에 있다.
      ...input.offers.map((o) =>
        this.prisma.offer.create({
          data: {
            id: offerIds.get(o.key),
            storeId,
            creatorId: o.creatorId,
            status: o.status,
            latestVersion: o.versions.length,
            turn: o.turn,
            initiatedBy: o.initiatedBy,
            endReason: o.endReason,
            endedBy: o.endedBy,
            createdAt: o.createdAt,
            expiresAt: o.expiresAt,
            acceptedAt: o.acceptedAt,
            declinedAt: o.declinedAt,
            respondedAt: o.acceptedAt ?? o.declinedAt,
            closedAt: o.closedAt,
            versions: {
              create: o.versions.map((v) => ({
                number: v.number,
                authorParty: v.authorParty,
                format: v.format,
                pieces: v.pieces,
                voucherName: v.voucherName,
                voucherValue: v.voucherValue,
                voucherPeople: v.voucherPeople,
                fixedCash: v.fixedCash,
                viewRatePerThousand: v.viewRatePerThousand,
                perViewCap: v.perViewCap,
                usageRights: v.usageRights,
                idea: v.idea,
                principles: v.principles,
                seriesName: v.series?.name ?? null,
                seriesFormat: v.series?.format ?? null,
                seriesNote: v.series?.note ?? null,
                createdAt: v.createdAt,
              })),
            },
          },
        }),
      ),
      this.prisma.collaboration.create({
        data: {
          id: collaborationId,
          kind: 'STORE_OFFER',
          stage: 'SETTLED',
          commissionerId: ownerId,
          creatorId: c.creatorId,
          offerId,
          storeId,
          terms: c.terms,
          settlementMethod: c.settlementMethod,
          fundedAt: c.fundedAt,
          submitDueAt: c.submitDueAt,
          submittedUrl: c.submittedUrl,
          submittedAt: c.submittedAt,
          countingEndsAt: c.countingEndsAt,
        },
      }),
      // 결제 승인 시각은 협업이 보관을 시작한 시각(fundedAt)과 같다(3번 R35).
      this.prisma.payment.create({
        data: {
          id: paymentId,
          collaborationId,
          amountEscrow: c.payment.amountEscrow,
          amountFee: c.payment.amountFee,
          feeRate: c.payment.feeRate,
          method: 'CARD',
          status: 'APPROVED',
          pgTransactionId: c.payment.pgTransactionId,
          requestedAt: c.fundedAt,
          approvedAt: c.fundedAt,
        },
      }),
      this.prisma.ledgerEntry.createMany({
        data: [
          ...ledgerRows(`payment:${paymentId}`, c.fundingPostings),
          ...ledgerRows(`settle:${collaborationId}`, c.settlementPostings),
        ],
      }),
      // 납품 확인 대기 협업: 제출 시각 이후의 COUNTING. 돈이 있는 협업은 결제 승인 묶음이 에스크로에 있다.
      ...pendingIds.flatMap((p) => [
        this.prisma.collaboration.create({
          data: {
            id: p.collaborationId,
            kind: 'STORE_OFFER',
            stage: 'COUNTING',
            commissionerId: ownerId,
            creatorId: p.data.creatorId,
            offerId: p.offerId,
            storeId,
            terms: p.data.terms,
            settlementMethod: p.data.settlementMethod,
            fundedAt: p.data.fundedAt,
            submitDueAt: p.data.submitDueAt,
            submittedUrl: p.data.submittedUrl,
            submittedAt: p.data.submittedAt,
            countingEndsAt: p.data.countingEndsAt,
          },
        }),
        this.prisma.deliveryConfirmation.create({
          data: {
            collaborationId: p.collaborationId,
            status: 'PENDING',
            confirmDueAt: p.data.confirmDueAt,
            createdAt: p.data.submittedAt,
          },
        }),
        ...(p.data.payment
          ? [
              this.prisma.payment.create({
                data: {
                  id: p.paymentId,
                  collaborationId: p.collaborationId,
                  amountEscrow: p.data.payment.amountEscrow,
                  amountFee: p.data.payment.amountFee,
                  feeRate: p.data.payment.feeRate,
                  method: 'CARD',
                  status: 'APPROVED',
                  pgTransactionId: p.data.payment.pgTransactionId,
                  requestedAt: p.data.fundedAt,
                  approvedAt: p.data.fundedAt,
                },
              }),
              this.prisma.ledgerEntry.createMany({
                data: ledgerRows(
                  `payment:${p.paymentId}`,
                  p.data.fundingPostings,
                  p.collaborationId,
                ),
              }),
            ]
          : []),
      ]),
      this.prisma.viewSnapshot.createMany({
        data: c.snapshots.map((snap) => ({ ...snap, collaborationId })),
      }),
      this.prisma.settlement.create({
        data: { collaborationId, ...c.settlement },
      }),
      // 지급일이 이미 지난 협업이라 지급·환급 행은 끝난(DONE) 상태다. 대기 행은 큐의 작업이 있어야 처리되는데 시드는 큐를 쓰지 않는다.
      this.prisma.payout.create({
        data: {
          collaborationId,
          amount: c.payout.amount,
          status: 'DONE',
          externalId: 'seed-payout',
          idempotencyKey: settlePayoutKey(collaborationId),
          scheduledFor: c.payout.scheduledFor,
        },
      }),
      this.prisma.refund.create({
        data: {
          collaborationId,
          amount: c.refund.amount,
          status: 'DONE',
          externalId: 'seed-refund',
          idempotencyKey: settleRefundKey(collaborationId),
        },
      }),
    ]);
  }
}
