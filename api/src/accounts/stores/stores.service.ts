import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { SourceLinkKind, Store, StoreOnboardingStep } from '@prisma/client';
import { Clock } from '../../core/common/clock';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import { phoneDigits } from '../../core/common/phone-digits';
import { STORE_PAGE_POLICY } from '../../core/common/collaboration-policy';
import { RATE_LIMITED_MESSAGE } from '../../core/common/errors/all-exceptions.filter';
import { AppError } from '../../core/common/errors/app-error';
import { regionTier, SIDO_LIST } from '../../core/common/regions';
import { CreatorsService } from '../creators/creators.service';
import {
  PlaceSearchPort,
  PlaceCandidate,
  PlaceSearchError,
} from '../../core/integrations/place-search/place-search.port';
import {
  PostPlaceRefError,
  PostPlaceRefPort,
} from '../../core/integrations/post-place-ref/post-place-ref.port';
import { StoragePort } from '../../core/integrations/storage/storage.port';
import {
  SourceLinkInput,
  StoreLinkAnalysisError,
  StoreLinkPort,
  StoreLinkResult,
} from '../../core/integrations/store-link/store-link.port';
import { UploadsService } from '../../core/uploads/uploads.service';
import {
  PlaceAnchor,
  PlaceLinkCardModel,
  PlaceLinksService,
} from '../../matching/place-links/place-links.service';
import { UsersService } from '../users/users.service';
import { VisibilityService } from '../visibility/visibility.service';
import { AdvanceStep } from './dto/advance-onboarding.dto';
import { CreateFromNaverDto } from './dto/create-from-naver.dto';
import { NaverPlaceCandidateModel } from './dto/naver-place-candidate.model';
import { NaverSearchQueryDto } from './dto/naver-search-query.dto';
import {
  AnalyzeStoreLinksResultModel,
  MyStoreModel,
} from './dto/my-store.model';
import { ManualStoreDto } from './dto/manual-store.dto';
import { OfferTermsModel } from './dto/offer-terms.model';
import { StoreBranchModel } from './dto/store-branch.model';
import { SetDefaultTermsDto } from './dto/set-default-terms.dto';
import { StoreCardSource } from './dto/store-card-source';
import { StoreDetailModel, StoreSummaryModel } from './dto/store-public.model';
import { TrialInfoDto } from './dto/trial-info.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import { filledFieldsFor, removeFilledOnEdit } from './naver-fill';
import { SlidingWindowLimit } from './naver-search-limit';
import { buildTerms, hasAnyRewardElement, termsModelOf } from './reward-terms';
import { instagramHandleOf } from './source-link-rules';
import { slugify } from './slugify';
import { trialBannerOf } from './trial-banner';
import {
  PlaceTakenError,
  StoreFields,
  StoresRepository,
  StoreUpdateData,
  StoreWithLinks,
} from './stores.repository';

// 등록 단계의 순서. 앞으로만 간다.
const STEP_ORDER: StoreOnboardingStep[] = ['PAGE', 'DRAFTS', 'TERMS', 'DONE'];

// 사진 형식에서 저장 확장자를 정한다. 사진 업로드 규칙(JPEG, PNG, HEIC)과 같은 목록이다.
const EXTENSION_BY_CONTENT_TYPE: Record<string, string | undefined> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
};

// 사용자 한 명이 네이버를 부를 수 있는 횟수(설계 4.3).
const NAVER_CALLS_PER_MINUTE = 10;
// 직접 입력 화면이 이름을 치는 동안 디바운스로 부르는 지점 찾기는 호출이 잦아 따로, 더 넉넉하게 센다.
const BRANCH_CALLS_PER_MINUTE = 20;
const MINUTE_MS = 60_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 비어 있거나 공백뿐이면 null. DTO가 이미 다듬지만 서비스를 직접 부르는 곳에서도 같은 규칙이 지켜지게 한다.
function blankToNull(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

// 앞에서부터 count개, 항목마다 length자까지만 남긴다. 공백뿐인 항목은 버린다.
function limitList(
  items: string[] | null | undefined,
  count: number,
  length: number,
): string[] {
  return (items ?? [])
    .map((item) => item.trim().slice(0, length).trim())
    .filter((item) => item.length > 0)
    .slice(0, count);
}

// 후기 글 주소의 호스트로 읽는 방법을 고른다(주소 검사가 이미 이 호스트들만 통과시킨다).
function reviewPostPlatformOf(url: string): 'NAVER_BLOG' | 'TISTORY' | null {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return null;
  }
  if (host === 'blog.naver.com' || host === 'm.blog.naver.com') {
    return 'NAVER_BLOG';
  }
  return host.endsWith('.tistory.com') ? 'TISTORY' : null;
}

@Injectable()
export class StoresService {
  constructor(
    private readonly stores: StoresRepository,
    private readonly users: UsersService,
    private readonly uploads: UploadsService,
    private readonly storage: StoragePort,
    private readonly storeLink: StoreLinkPort,
    private readonly places: PlaceSearchPort,
    private readonly creators: CreatorsService,
    private readonly visibility: VisibilityService,
    private readonly placeLinks: PlaceLinksService,
    private readonly postRefs: PostPlaceRefPort,
    private readonly clock: Clock,
    private readonly snsGate: SnsPlatformGate,
  ) {
    // 찾기와 만들기(다시 찾는다)는 각각 분당 10회로 따로 센다. 찾기를 한도까지 써도 고른 뒤 만들기는 막히지 않게 하려는 것이다.
    this.searchLimit = new SlidingWindowLimit(
      NAVER_CALLS_PER_MINUTE,
      MINUTE_MS,
      clock,
    );
    this.createLimit = new SlidingWindowLimit(
      NAVER_CALLS_PER_MINUTE,
      MINUTE_MS,
      clock,
    );
    // 지점 찾기도 네이버를 부르므로 한 계정이 하루 예산을 태우지 못하게 따로 센다.
    this.branchLimit = new SlidingWindowLimit(
      BRANCH_CALLS_PER_MINUTE,
      MINUTE_MS,
      clock,
    );
  }

  private readonly logger = new Logger(StoresService.name);
  private readonly searchLimit: SlidingWindowLimit;
  private readonly createLimit: SlidingWindowLimit;
  private readonly branchLimit: SlidingWindowLimit;

  // 링크를 분석해 등록 중인 가게를 만들거나 덮어쓴다. 분석이 실패해도 링크만 저장한 빈 가게로 이어 간다.
  async analyze(
    userId: string,
    links: SourceLinkInput[],
  ): Promise<AnalyzeStoreLinksResultModel> {
    await this.assertStoreRole(userId);
    // 이미 공개된 가게면 비용이 드는 분석을 하기 전에 막는다. 저장 단계에서도 한 번 더 확인한다.
    if (
      (await this.stores.findActiveByOwnerId(userId))?.status === 'PUBLISHED'
    ) {
      throw this.alreadyPublished();
    }

    let result: StoreLinkResult | null = null;
    try {
      result = await this.storeLink.analyze(links);
    } catch (error) {
      // 읽지 못한 것은 사용자가 직접 채울 수 있다. 그 밖의 예외는 우리 쪽 문제라 그대로 올린다.
      if (!(error instanceof StoreLinkAnalysisError)) throw error;
    }

    const saved = await this.stores.replaceDraft(
      userId,
      await this.fieldsFrom(userId, result),
      links.map((link) => ({
        kind: link.kind,
        url: link.url,
        summary:
          result?.linkSummaries.find((s) => s.kind === link.kind)?.summary ??
          null,
      })),
      this.clock.now(),
    );
    if (!saved) throw this.alreadyPublished();
    // 지도 링크 장소로 빈 위치 칸이 채워질 수 있어 연결 뒤의 가게를 응답에 쓴다.
    const linked = await this.linkPlaces(userId, await this.ensureSlug(saved));
    return {
      store: this.toMyStore(linked.store),
      analysisFailed: result === null,
      placeLinkCard: linked.card,
    };
  }

  // 가게 이름으로 같은 이름의 지점을 찾는다. 직접 입력 화면이 하나 이하면 지점 줄을 숨긴다.
  // 네이버에 닿지 못하거나 하루 한도·사용자별 분당 한도에 닿아도 직접 입력은 이어 가야 하므로 빈 목록이다.
  async findBranches(
    userId: string,
    name: string,
  ): Promise<StoreBranchModel[]> {
    await this.assertStoreRole(userId);
    if (!this.branchLimit.tryTake(userId)) return [];
    let found: PlaceCandidate[];
    try {
      found = await this.places.search(name);
    } catch (error) {
      if (
        error instanceof PlaceSearchError ||
        (error instanceof AppError && error.code === 'RATE_LIMITED')
      ) {
        return [];
      }
      throw error;
    }
    return found.map((place) => ({
      label: place.branchLabel ?? place.neighborhood ?? '본점',
      address: place.address,
      neighborhood: place.neighborhood,
      regionSido: place.regionSido,
      regionSigungu: place.regionSigungu,
    }));
  }

  // 네이버에서 가게 후보를 찾는다. 후보는 저장하지 않는다. 업종 분류·좌표·지도 링크는 응답에 내지 않는다.
  async searchNaver(
    userId: string,
    dto: NaverSearchQueryDto,
  ): Promise<NaverPlaceCandidateModel[]> {
    await this.assertStoreRole(userId);
    const found = await this.searchPlaces(this.searchLimit, userId, dto);
    return found.map((place) => ({
      placeKey: place.placeKey,
      name: place.name,
      category: place.category,
      address: place.address,
      neighborhood: place.neighborhood,
      regionSido: place.regionSido,
      regionSigungu: place.regionSigungu,
      branchLabel: place.branchLabel,
    }));
  }

  // 고른 후보로 등록 중인 가게를 만들거나 덮어쓴다. 클라이언트가 보낸 이름·주소는 믿지 않고,
  // 같은 이름·동네로 다시 검색해 placeKey가 같은 후보를 찾아 그 값으로 저장한다.
  async createFromNaver(
    userId: string,
    dto: CreateFromNaverDto,
  ): Promise<MyStoreModel> {
    await this.assertStoreRole(userId);
    if (
      (await this.stores.findActiveByOwnerId(userId))?.status === 'PUBLISHED'
    ) {
      throw this.alreadyPublished();
    }
    const found = await this.searchPlaces(this.createLimit, userId, dto);
    const chosen = found.find((place) => place.placeKey === dto.placeKey);
    if (!chosen) {
      throw new AppError('NOT_FOUND', '가게를 다시 찾아 주세요.');
    }
    // 다른 계정이 이미 공개한 가게면 막는다. 등록 중인 가게끼리는 서로 막지 않는다(공개할 때 막는다).
    if (await this.stores.findPublishedByPlaceKey(chosen.placeKey, userId)) {
      throw this.placeTaken();
    }
    const saved = await this.stores.saveNaverDraft(
      userId,
      {
        name: chosen.name,
        category: chosen.category,
        // 추측하지 못하면 기본값이다(공통 모델 3장). 이때 industry는 "가져옴" 표시에 넣지 않는다.
        industry: chosen.industry ?? 'FOOD_CAFE',
        neighborhood: chosen.neighborhood,
        regionSido: chosen.regionSido,
        regionSigungu: chosen.regionSigungu,
        // 공식 검색은 사진·메뉴·영업시간·좌석·소개를 주지 않는다. 사장님이 채운다.
        coverPhotoPath: null,
        signatureMenu: null,
        hours: null,
        seats: null,
        bestShootingTime: null,
        intro: null,
        tags: [],
        customerPhrases: [],
        address: chosen.address,
        latitude: chosen.latitude,
        longitude: chosen.longitude,
        naverPlaceKey: chosen.placeKey,
        naverFilledFields: filledFieldsFor(chosen),
        // 게시글 판정의 전화 신호. 후보에 전화가 없으면 null이다.
        placePhone: phoneDigits(chosen.telephone),
      },
      {
        kind: 'NAVER_MAP',
        url: chosen.mapLink,
        summary: '네이버 지도에서 찾음',
      },
      this.clock.now(),
    );
    if (!saved) throw this.alreadyPublished();
    // 링크를 검색 주소 하나로 통째로 바꿨으니 A2에서 잇던 예전 지도 링크 연결은 해제한다(없는 링크로 계속 붙지 않게).
    try {
      await this.placeLinks.setOwnerMapLink(saved.id, userId, null);
    } catch (error) {
      this.skipPlaceLink('map_link', saved.id, error);
    }
    return this.toMyStore(await this.ensureSlug(saved));
  }

  // 링크 없이 직접 넣은 정보로 등록 중인 가게를 만들거나 덮어쓴다. 이미 저장된 링크는 남긴다.
  async createManually(
    userId: string,
    input: ManualStoreDto,
  ): Promise<MyStoreModel> {
    await this.assertStoreRole(userId);
    if (
      (await this.stores.findActiveByOwnerId(userId))?.status === 'PUBLISHED'
    ) {
      throw this.alreadyPublished();
    }
    const path = blankToNull(input.coverPhotoPath);
    // 남의 사진이나 임의 경로를 끼워 넣지 못하게 저장 전에 소유자를 확인한다.
    if (path) this.uploads.assertOwnedPath(userId, path, 'STORE_COVER');
    const branch = input.branch;
    const saved = await this.stores.saveManualDraft(userId, {
      name: blankToNull(input.name),
      category: null,
      industry: 'FOOD_CAFE',
      // 지점을 골랐으면 그 지점의 동네와 지역을 채운다.
      neighborhood: blankToNull(branch?.neighborhood),
      regionSido: branch?.regionSido ?? null,
      regionSigungu: blankToNull(branch?.regionSigungu),
      coverPhotoPath: path,
      signatureMenu: blankToNull(input.signatureMenu),
      hours: null,
      seats: null,
      bestShootingTime: null,
      intro: null,
      tags: [],
      customerPhrases: [],
      // 직접 입력은 네이버로 찾은 가게의 주소·좌표·키·표시를 비운다.
      address: null,
      latitude: null,
      longitude: null,
      naverPlaceKey: null,
      naverFilledFields: [],
      placePhone: null,
    });
    if (!saved) throw this.alreadyPublished();
    return this.toMyStore(await this.ensureSlug(saved));
  }

  // 읽기는 주인 여부만 본다. 역할을 바꿔도 내 가게는 그대로 읽힌다.
  // 개정 전에 만들어진 가게는 주소 이름이 없어서 읽을 때 채운다.
  async getMine(userId: string): Promise<MyStoreModel> {
    return this.toMyStore(
      await this.ensureSlug(await this.requireMine(userId)),
    );
  }

  async update(userId: string, input: UpdateStoreDto): Promise<MyStoreModel> {
    await this.assertStoreRole(userId);
    const store = await this.requireMine(userId);
    const data: StoreUpdateData = {};
    if (input.name !== undefined) {
      const name = blankToNull(input.name);
      if (!name) {
        throw new AppError('VALIDATION_FAILED', '가게 이름을 넣어 주세요.');
      }
      data.name = name;
    }
    for (const key of [
      'category',
      'neighborhood',
      'regionSigungu',
      'signatureMenu',
      'hours',
      'seats',
      'bestShootingTime',
      'intro',
    ] as const) {
      if (input[key] !== undefined) data[key] = blankToNull(input[key]);
    }
    if (input.recruitLine !== undefined) {
      data.recruitLine = blankToNull(input.recruitLine);
    }
    if (input.reservationRequired !== undefined) {
      data.reservationRequired = input.reservationRequired;
    }
    if (input.tags !== undefined) data.tags = input.tags;
    if (input.customerPhrases !== undefined) {
      data.customerPhrases = input.customerPhrases;
    }
    if (input.industry !== undefined) data.industry = input.industry;
    if (input.regionSido !== undefined) {
      if (!(SIDO_LIST as readonly string[]).includes(input.regionSido)) {
        throw new AppError('VALIDATION_FAILED', '시·도를 골라 주세요.');
      }
      data.regionSido = input.regionSido;
    }
    if (input.coverPhotoPath !== undefined) {
      const path = blankToNull(input.coverPhotoPath);
      // 남의 사진이나 임의 경로를 끼워 넣지 못하게 저장 전에 소유자를 확인한다.
      if (path) this.uploads.assertOwnedPath(userId, path, 'STORE_COVER');
      data.coverPhotoPath = path;
    }
    if (input.address !== undefined) {
      data.address = blankToNull(input.address);
      // 주소를 고치면 좌표와 전화번호는 낡은 값이라 믿지 않고 비운다(옛 값으로 다른 가게 글이 자동 연결되지 않게).
      data.latitude = null;
      data.longitude = null;
      data.placePhone = null;
    }
    const filled = removeFilledOnEdit(store.naverFilledFields, data);
    if (filled.length !== store.naverFilledFields.length) {
      data.naverFilledFields = filled;
    }
    // 이름이 처음 생기는 수정이면 여기서 주소 이름이 만들어진다.
    return this.toMyStore(
      await this.ensureSlug(await this.stores.update(store.id, data)),
    );
  }

  // 체험단 계약 정보를 저장한다(F8 비교와 홈의 줄이 쓴다). 등록 중이든 공개 뒤든 고칠 수 있다.
  async putTrialInfo(
    userId: string,
    input: TrialInfoDto,
  ): Promise<MyStoreModel> {
    await this.assertStoreRole(userId);
    const store = await this.requireMine(userId);
    return this.toMyStore(
      await this.stores.setTrialInfo(store.id, {
        monthlyFee: input.monthlyFee,
        // 날짜만 저장하는 열이라 UTC 0시로 넣어도 날짜가 밀리지 않는다.
        endsOn: new Date(`${input.endsOn}T00:00:00.000Z`),
        postCount: input.postCount,
      }),
    );
  }

  async deleteTrialInfo(userId: string): Promise<void> {
    await this.assertStoreRole(userId);
    const store = await this.requireMine(userId);
    await this.stores.clearTrialInfo(store.id);
  }

  // "나중에": 7일 동안 비교 줄을 숨긴다.
  async snoozeTrialCompare(userId: string): Promise<void> {
    await this.assertStoreRole(userId);
    const store = await this.requireMine(userId);
    const until = new Date(
      this.clock.now().getTime() +
        STORE_PAGE_POLICY.trialSnoozeDays * 24 * 60 * 60 * 1000,
    );
    await this.stores.snoozeTrialCompare(store.id, until);
  }

  async markTrialHintSeen(userId: string): Promise<void> {
    await this.assertStoreRole(userId);
    const store = await this.requireMine(userId);
    await this.stores.markTrialHintSeen(store.id, this.clock.now());
  }

  // 앞 단계로만 간다. 같거나 뒤 단계 요청은 바꾸지 않고 지금 상태를 돌려준다.
  async advanceOnboarding(
    userId: string,
    step: AdvanceStep,
  ): Promise<MyStoreModel> {
    await this.assertStoreRole(userId);
    const store = await this.requireMine(userId);
    if (STEP_ORDER.indexOf(step) <= STEP_ORDER.indexOf(store.onboardingStep)) {
      return this.toMyStore(store);
    }
    return this.toMyStore(await this.stores.setOnboardingStep(store.id, step));
  }

  // 등록 중이든 공개 뒤든 고칠 수 있다. 기본값과 조회 단가를 채운 값을 저장한다.
  async setDefaultTerms(
    userId: string,
    input: SetDefaultTermsDto,
  ): Promise<MyStoreModel> {
    await this.assertStoreRole(userId);
    const store = await this.requireMine(userId);
    // 연결해 조회수를 읽을 수 없는(게이트가 닫힌) 플랫폼의 기본 조건에는 조회수 수당을 넣을 수 없다.
    const terms = buildTerms(
      input,
      {},
      {
        openPlatforms: this.snsGate.openPlatforms(),
      },
    );
    return this.toMyStore(
      await this.stores.setDefaultTerms(store.id, {
        format: terms.format,
        voucherName: terms.voucherName,
        voucherValue: terms.voucherValue,
        voucherPeople: terms.voucherPeople,
        fixedCash: terms.fixedCash,
        viewRatePerThousand: terms.viewRatePerThousand,
        perViewCap: terms.perViewCap,
        usageRights: terms.usageRights,
      }),
    );
  }

  async publish(userId: string): Promise<MyStoreModel> {
    await this.assertStoreRole(userId);
    const store = await this.requireMine(userId);
    if (store.status === 'PUBLISHED') return this.toMyStore(store);
    if (!store.name) {
      throw new AppError('CONFLICT', '가게 이름을 넣어 주세요.');
    }
    if (!store.defaultFormat) {
      throw new AppError('CONFLICT', '기본 오퍼 조건을 정해 주세요.');
    }
    const terms = this.termsOf(store);
    if (!terms || !hasAnyRewardElement(terms)) {
      throw new AppError('CONFLICT', '보상을 하나 이상 정해 주세요.');
    }
    if (!store.regionSido) {
      throw new AppError('CONFLICT', '가게가 있는 시·도를 골라 주세요.');
    }
    try {
      return this.toMyStore(
        await this.stores.publish(store.id, this.clock.now()),
      );
    } catch (error) {
      // 찾을 때는 비어 있었는데 공개하기 전에 다른 계정이 먼저 공개했다(부분 유니크가 막았다).
      if (error instanceof PlaceTakenError) throw this.placeTaken();
      throw error;
    }
  }

  // 공개된 가게 목록. 내 가게는 빠지고, 내가 피하는 업종의 가게도 빠진다.
  // 내 활동 지역과 가까운 가게가 먼저 나온다(같은 묶음에서는 최근 공개 순).
  async listPublished(userId: string): Promise<StoreSummaryModel[]> {
    const [published, creator] = await Promise.all([
      this.stores.listPublished(userId),
      this.creators.getSummary(userId),
    ]);
    const rows = await this.visibility.filterCommissioners(published, userId);
    // 크리에이터 프로필이 없으면 지역을 모르므로 최근 공개 순만 쓴다.
    const mine = creator
      ? {
          regionSido: creator.regionSido,
          regionSigungu: creator.regionSigungu,
          nationwide: creator.nationwide,
        }
      : null;
    return rows
      .map((row, index) => ({
        row,
        index,
        tier: mine ? regionTier(row, mine) : 2,
      }))
      .sort((a, b) => a.tier - b.tier || a.index - b.index)
      .map(({ row }) => this.toSummary(row));
  }

  // 크리에이터의 하루 추천이 쓰는 공개 가게 카드의 재료. listPublished와 같은 조건(내 가게와 피하는 업종은 빠진다)이고
  // 지역 순서는 매기지 않는다(추천이 점수로 정한다). 최근 공개 순.
  async listPublishedCards(creatorId: string): Promise<StoreCardSource[]> {
    return this.toCardSources(
      await this.stores.listPublished(creatorId),
      creatorId,
    );
  }

  // 저장된 오늘 목록의 가게를 다시 읽는다. 읽을 때마다 피하는 업종을 다시 거른다.
  async findPublishedCards(
    ids: string[],
    creatorId: string,
  ): Promise<StoreCardSource[]> {
    const rows = await this.stores.findPublishedByIds(
      ids.filter((id) => UUID.test(id)),
    );
    return this.toCardSources(
      rows.filter((row) => row.ownerId !== creatorId),
      creatorId,
    );
  }

  // 내 가게여도 공개된 것만 보인다(미리 보기). 등록 중인 가게와, 내가 피하는 업종의 가게는 404다.
  async getPublished(
    userId: string,
    storeId: string,
  ): Promise<StoreDetailModel> {
    const store = UUID.test(storeId)
      ? await this.stores.findPublishedDetail(storeId, userId, this.clock.now())
      : null;
    if (
      !store ||
      !(await this.visibility.commissionerVisibleTo(store, userId))
    ) {
      throw new AppError('NOT_FOUND', '가게를 찾을 수 없어요.');
    }
    const mine = store.applications[0]?.status;
    const open = store.offers[0];
    return {
      ...this.toSummary(store),
      // 사업장 주소는 공개 정보다. 좌표와 장소 키는 내지 않는다.
      address: store.address,
      signatureMenu: store.signatureMenu,
      hours: store.hours,
      seats: store.seats,
      bestShootingTime: store.bestShootingTime,
      intro: store.intro,
      reservationRequired: store.reservationRequired,
      myApplicationStatus:
        mine === 'APPLIED' || mine === 'OFFERED' ? mine : 'NONE',
      myOpenOffer: open
        ? {
            id: open.id,
            latestVersion: open.latestVersion,
            myTurn: open.status === 'SENT' && open.turn === 'CREATOR',
          }
        : null,
    };
  }

  // 다른 모듈(지원, 오퍼, 초안)이 쓰는 조회. 내 가게가 없으면 404.
  async requireMyStore(userId: string): Promise<Store> {
    return this.requireMine(userId);
  }

  // uuid 모양이 아닌 값은 DB에 보내지 않고 없는 가게로 본다(500이 되지 않게).
  async requirePublished(storeId: string): Promise<Store> {
    // 지원처럼 새 행을 만드는 길만 쓴다. 사장님의 이용이 정지된 가게는 없는 가게와 같게 404다.
    const store = UUID.test(storeId)
      ? await this.stores.findReachablePublishedById(storeId)
      : null;
    if (!store) throw new AppError('NOT_FOUND', '가게를 찾을 수 없어요.');
    return store;
  }

  // 새 제안을 받을 수 있는 가게인지(공개이고 사장님의 이용이 정지되지 않음). 이미 있는 오퍼 카드(getOfferCard)와 따로 본다.
  async isReachable(storeId: string): Promise<boolean> {
    if (!UUID.test(storeId)) return false;
    return (await this.stores.findReachablePublishedById(storeId)) !== null;
  }

  // 오퍼 모듈이 받은 오퍼 카드와 알림 대상을 만들 때 쓴다. 공개된 가게가 아니면 null.
  async getOfferCard(storeId: string): Promise<{
    ownerId: string;
    // 알림이 가게 사진 경로를 사본으로 저장할 때 쓴다(응답에는 URL만 나간다).
    coverPhotoPath: string | null;
    summary: StoreSummaryModel;
    intro: string | null;
    bestShootingTime: string | null;
    // 협업 화면(A7)의 방문 단계 안내가 읽는다.
    reservationRequired: boolean;
  } | null> {
    const store = UUID.test(storeId)
      ? await this.stores.findPublishedById(storeId)
      : null;
    if (!store) return null;
    return {
      ownerId: store.ownerId,
      coverPhotoPath: store.coverPhotoPath,
      summary: this.toSummary(store),
      intro: store.intro,
      bestShootingTime: store.bestShootingTime,
      reservationRequired: store.reservationRequired,
    };
  }

  // 제안 상세처럼 당사자(가게 주인, 상대 크리에이터)가 읽는 가게 정보. 공개 여부와 관계없이 읽는다.
  async getPartyCard(storeId: string): Promise<{
    ownerId: string;
    id: string;
    name: string;
    coverPhotoUrl: string | null;
    recruitLine: string | null;
  } | null> {
    const store = UUID.test(storeId)
      ? await this.stores.findById(storeId)
      : null;
    if (!store) return null;
    return {
      ownerId: store.ownerId,
      id: store.id,
      name: store.name ?? '가게',
      coverPhotoUrl: this.coverUrl(store.coverPhotoPath),
      recruitLine: store.recruitLine,
    };
  }

  // 블로그 추적 링크가 가게 지도 검색 주소를 만들 때 쓴다. 공개 여부와 관계없이 읽는다(협업이 이미 시작된 가게다). 지워진 가게는 null.
  async getMapSearchContext(
    storeId: string,
  ): Promise<{ name: string | null; neighborhood: string | null } | null> {
    if (!UUID.test(storeId)) return null;
    const store = await this.stores.findById(storeId);
    if (!store) return null;
    return { name: store.name, neighborhood: store.neighborhood };
  }

  // 가게의 인스타그램 링크에서 아이디를 꺼낸다. 링크를 넣지 않았거나 계정 주소가 아니면 null이다.
  async getInstagramHandle(storeId: string): Promise<string | null> {
    if (!UUID.test(storeId)) return null;
    const url = await this.stores.findInstagramLinkUrl(storeId);
    return url ? instagramHandleOf(url) : null;
  }

  // 체험단 비교(G3)가 읽는 내 가게와 체험단 계약 정보. 가게가 없으면 404, 계약 정보가 없으면 trial이 null이다.
  async getTrialContext(userId: string): Promise<{
    storeId: string;
    trial: { monthlyFee: number; endsOn: string; postCount: number } | null;
  }> {
    await this.assertStoreRole(userId);
    const store = await this.requireMine(userId);
    return { storeId: store.id, trial: this.toMyStore(store).trialInfo };
  }

  private async requireMine(userId: string): Promise<StoreWithLinks> {
    const store = await this.stores.findActiveByOwnerId(userId);
    if (!store) throw new AppError('NOT_FOUND', '가게를 먼저 만들어 주세요.');
    return store;
  }

  private async assertStoreRole(userId: string): Promise<void> {
    if ((await this.users.getRole(userId)) !== 'STORE') {
      throw new AppError('FORBIDDEN', '광고주 계정만 쓸 수 있어요.');
    }
  }

  // 이름이 있는데 주소 이름이 없는 가게에만 만든다. 한 번 생기면 이름을 고쳐도 바꾸지 않는다.
  private async ensureSlug(store: StoreWithLinks): Promise<StoreWithLinks> {
    if (store.slug !== null || !store.name) return store;
    return this.stores.assignSlug(store.id, slugify(store.name));
  }

  // 앱이 details.reason으로 알아보고 "이미 등록된 가게" 시트를 보인다. 누가 가졌는지는 알려 주지 않는다.
  private placeTaken(): AppError {
    return new AppError('CONFLICT', '이미 Cora에 등록된 가게예요.', {
      reason: 'PLACE_TAKEN',
    });
  }

  // 사용자별 한도를 지킨 뒤 네이버를 부른다. 한도를 넘으면 네이버를 부르지 않는다.
  // 네이버 오류의 원인(응답, 키, 검색어)은 어댑터가 이미 걸러 냈고 여기서는 고정 문구로만 바꾼다.
  private async searchPlaces(
    limit: SlidingWindowLimit,
    userId: string,
    dto: { name: string; area?: string },
  ): Promise<PlaceCandidate[]> {
    if (!limit.tryTake(userId)) {
      throw new AppError('RATE_LIMITED', RATE_LIMITED_MESSAGE);
    }
    try {
      return await this.places.search(
        dto.name,
        blankToNull(dto.area) ?? undefined,
      );
    } catch (error) {
      if (error instanceof PlaceSearchError) {
        throw new AppError('INTERNAL', '네이버에 연결하지 못했어요.');
      }
      // 하루 한도(RATE_LIMITED)는 그대로 올린다. 앱이 같은 문구로 보인다.
      throw error;
    }
  }

  // A2 저장 뒤 가게 연결을 잇는다(설계 4.1, 4.3). 연결은 덤이라 어떤 실패도 분석 결과를 막지 않는다.
  // 지도 링크, 지도 링크 장소로 위치 채우기, 후기 글은 서로 막지 않도록 따로 감싼다. 로그에는 분류와 가게 id만 남긴다(주소·글 주소 금지).
  private async linkPlaces(
    userId: string,
    saved: StoreWithLinks,
  ): Promise<{ store: StoreWithLinks; card: PlaceLinkCardModel | null }> {
    const urlOf = (kind: SourceLinkKind): string | null =>
      saved.sourceLinks.find((link) => link.kind === kind)?.url ?? null;
    const mapUrl = urlOf('NAVER_MAP');

    // 지도 링크가 다른 가게에 이미 연결돼 있으면(CONFLICT) 그 장소의 값으로 우리 가게 칸을 채우지 않는다.
    let mapLinkConflict = false;
    try {
      // 링크를 빼면 예전 OWNER_LINK 줄을 해제한다. 꼴이 다른 링크(검색 주소 등)는 ID가 없어 같은 결과다.
      const placeId =
        mapUrl === null ? null : await this.postRefs.naverPlaceIdOf(mapUrl);
      const linked = await this.placeLinks.setOwnerMapLink(
        saved.id,
        userId,
        placeId,
      );
      mapLinkConflict = linked === 'CONFLICT';
    } catch (error) {
      this.skipPlaceLink('map_link', saved.id, error);
    }

    // 후기 글 판정의 앵커가 채운 값으로 만들어지도록 먼저 채운다.
    const store =
      mapUrl === null || mapLinkConflict
        ? saved
        : await this.fillLocationFromMap(saved, mapUrl);
    return { store, card: await this.matchReviewPost(store, urlOf) };
  }

  // 지도 링크가 가리키는 장소의 주소·좌표·전화로 가게의 빈 칸만 채운다(Ruling P18). 사장님이 넣은 값은 덮지 않는다.
  // 네이버 검색으로 채운 값이 아니므로 naverFilledFields·naverPlaceKey는 건드리지 않는다.
  private async fillLocationFromMap(
    store: StoreWithLinks,
    mapUrl: string,
  ): Promise<StoreWithLinks> {
    const needAddress = store.address === null;
    const needCoordinates = store.latitude === null && store.longitude === null;
    const needPhone = store.placePhone === null;
    if (!needAddress && !needCoordinates && !needPhone) return store;
    try {
      const place = await this.postRefs.placeOf(mapUrl);
      if (!place) return store;
      const address = needAddress
        ? (blankToNull(place.roadAddress)?.slice(0, 100).trimEnd() ?? null)
        : null;
      const hasCoordinates =
        needCoordinates &&
        place.latitude !== null &&
        place.longitude !== null &&
        Number.isFinite(place.latitude) &&
        Number.isFinite(place.longitude);
      const phone = needPhone ? phoneDigits(place.phone) : null;
      if (address === null && !hasCoordinates && phone === null) return store;
      return await this.stores.fillEmptyLocation(store.id, {
        ...(address !== null ? { address } : {}),
        ...(hasCoordinates
          ? {
              coordinates: {
                latitude: place.latitude as number,
                longitude: place.longitude as number,
              },
            }
          : {}),
        ...(phone !== null ? { placePhone: phone } : {}),
      });
    } catch (error) {
      this.skipPlaceLink('map_place', store.id, error);
      return store;
    }
  }

  private async matchReviewPost(
    store: StoreWithLinks,
    urlOf: (kind: SourceLinkKind) => string | null,
  ): Promise<PlaceLinkCardModel | null> {
    const postUrl = urlOf('REVIEW_POST');
    if (postUrl === null || !store.name) return null;
    try {
      const platform = reviewPostPlatformOf(postUrl);
      if (platform === null) return null;
      const refs = await this.postRefs.extract({ platform, url: postUrl });
      const anchor: PlaceAnchor = {
        storeId: store.id,
        name: store.name,
        roadAddress: store.address,
        latitude: store.latitude,
        longitude: store.longitude,
        phone: store.placePhone,
        instagramHandle: instagramHandleOf(urlOf('INSTAGRAM') ?? ''),
      };
      const matched = await this.placeLinks.matchPost({
        anchor,
        refs,
        postUrl,
      });
      // 바로 답할 수 있게 CONFIRM일 때만 카드를 싣는다(AUTO는 이미 연결됐다).
      return matched.result === 'CONFIRM' && matched.linkId !== null
        ? await this.placeLinks.cardOf(store.id, matched.linkId)
        : null;
    } catch (error) {
      this.skipPlaceLink('review_post', store.id, error);
      return null;
    }
  }

  private skipPlaceLink(step: string, storeId: string, error: unknown): void {
    const kind =
      error instanceof PostPlaceRefError ? error.kind : 'unexpected_error';
    this.logger.warn('place_link_skipped', { step, kind, storeId });
  }

  private alreadyPublished(): AppError {
    return new AppError('CONFLICT', '이미 공개한 가게는 다시 만들 수 없어요.');
  }

  // 분석 결과(없으면 빈 가게)를 저장할 글자 항목으로 바꾸고, 대표 사진은 우리 Storage로 복사한다.
  private async fieldsFrom(
    userId: string,
    result: StoreLinkResult | null,
  ): Promise<StoreFields> {
    const found = result?.store;
    return {
      name: blankToNull(found?.name),
      category: blankToNull(found?.category),
      // 분석이 추측하지 못하면 기본값이다(공통 모델 3장).
      industry: found?.industry ?? 'FOOD_CAFE',
      neighborhood: blankToNull(found?.neighborhood),
      // 고정 목록에 없는 값은 쓰지 않는다. 지역 정렬과 공개 조건이 이 값을 믿는다.
      regionSido: (
        SIDO_LIST as readonly (string | null | undefined)[]
      ).includes(found?.regionSido)
        ? (found?.regionSido ?? null)
        : null,
      regionSigungu: blankToNull(found?.regionSigungu),
      coverPhotoPath: await this.copyCover(userId, result),
      signatureMenu: blankToNull(found?.signatureMenu),
      hours: blankToNull(found?.hours),
      seats: blankToNull(found?.seats),
      bestShootingTime: blankToNull(found?.bestShootingTime),
      intro: blankToNull(found?.intro),
      // 분석이 한도를 넘겨 줘도 PATCH로 넣을 수 있는 값만 저장한다(앱이 받은 목록을 그대로 다시 보내도 400이 나지 않게).
      tags: limitList(
        found?.tags,
        STORE_PAGE_POLICY.tagsMax,
        STORE_PAGE_POLICY.tagLength,
      ),
      customerPhrases: limitList(
        found?.customerPhrases,
        STORE_PAGE_POLICY.phrasesMax,
        STORE_PAGE_POLICY.phraseLength,
      ),
      // 링크 분석은 네이버로 찾은 가게의 주소·좌표·키·표시를 비운다.
      address: null,
      latitude: null,
      longitude: null,
      naverPlaceKey: null,
      naverFilledFields: [],
      placePhone: null,
    };
  }

  // 외부 주소를 그대로 쓰지 않고 우리 Storage에 복사한다. 형식을 모르면 사진 없이 둔다.
  private async copyCover(
    userId: string,
    result: StoreLinkResult | null,
  ): Promise<string | null> {
    const cover = result?.coverPhoto;
    const extension = cover && EXTENSION_BY_CONTENT_TYPE[cover.contentType];
    if (!cover || !extension) return null;
    const path = `stores/${userId}/${randomUUID()}.${extension}`;
    await this.storage.upload(path, cover.bytes, cover.contentType);
    return path;
  }

  private coverUrl(path: string | null): string | null {
    return path ? this.storage.publicUrl(path) : null;
  }

  // 저장된 기본 조건을 그대로 보여 준다(범위는 저장할 때 검사했다). 기본 형식이 비어 있으면 아직 정하지 않은 것이다.
  private termsOf(store: Store): OfferTermsModel | null {
    if (!store.defaultFormat) return null;
    return termsModelOf(
      store.defaultFormat,
      {
        voucherName: store.defaultVoucherName,
        voucherValue: store.defaultVoucherValue,
        voucherPeople: store.defaultVoucherPeople,
        fixedCash: store.defaultFixedCash,
        viewRatePerThousand: store.defaultViewRatePerThousand,
        perViewCap: store.defaultPerViewCap,
      },
      store.defaultUsageRights,
    );
  }

  private toMyStore(store: StoreWithLinks): MyStoreModel {
    return {
      id: store.id,
      status: store.status,
      onboardingStep: store.onboardingStep,
      name: store.name,
      category: store.category,
      industry: store.industry,
      neighborhood: store.neighborhood,
      regionSido: store.regionSido,
      regionSigungu: store.regionSigungu,
      address: store.address,
      naverFilledFields: store.naverFilledFields,
      coverPhotoUrl: this.coverUrl(store.coverPhotoPath),
      signatureMenu: store.signatureMenu,
      hours: store.hours,
      seats: store.seats,
      bestShootingTime: store.bestShootingTime,
      intro: store.intro,
      slug: store.slug,
      publicUrl: store.slug
        ? `${STORE_PAGE_POLICY.publicPageHost}/l/${store.slug}`
        : null,
      tags: store.tags,
      customerPhrases: store.customerPhrases,
      recruitLine: store.recruitLine,
      reservationRequired: store.reservationRequired,
      trialInfo:
        store.trialMonthlyFee !== null &&
        store.trialEndsOn !== null &&
        store.trialPostCount !== null
          ? {
              monthlyFee: store.trialMonthlyFee,
              endsOn: store.trialEndsOn.toISOString().slice(0, 10),
              postCount: store.trialPostCount,
            }
          : null,
      trialBanner: trialBannerOf(
        {
          ...store,
          hasReviewPostLink: store.sourceLinks.some(
            (link) => link.kind === 'REVIEW_POST',
          ),
        },
        this.clock.now(),
      ),
      defaultTerms: this.termsOf(store),
      sourceLinks: store.sourceLinks.map((link) => ({
        kind: link.kind,
        url: link.url,
        summary: link.summary,
      })),
    };
  }

  private async toCardSources(
    rows: Store[],
    creatorId: string,
  ): Promise<StoreCardSource[]> {
    const visible = await this.visibility.filterCommissioners(rows, creatorId);
    return visible.map((row) => ({
      ownerId: row.ownerId,
      summary: this.toSummary(row),
      intro: row.intro,
      recruitLine: row.recruitLine,
      publishedAt: row.publishedAt,
    }));
  }

  // 공개 조건(이름, 기본 조건)은 조회 쿼리와 공개 규칙이 보장한다. 어긋나면 데이터 문제라 500이다.
  private toSummary(store: Store): StoreSummaryModel {
    const defaultTerms = this.termsOf(store);
    if (!store.name || !defaultTerms) {
      throw new AppError('INTERNAL', '공개된 가게의 정보가 비어 있어요.');
    }
    return {
      id: store.id,
      name: store.name,
      category: store.category,
      industry: store.industry,
      neighborhood: store.neighborhood,
      regionSido: store.regionSido,
      regionSigungu: store.regionSigungu,
      coverPhotoUrl: this.coverUrl(store.coverPhotoPath),
      defaultTerms,
    };
  }
}
