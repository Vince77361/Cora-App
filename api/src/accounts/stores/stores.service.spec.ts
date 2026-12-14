import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import {
  ApplicationStatus,
  Store,
  StoreOnboardingStep,
  StoreSourceLink,
  UserRole,
} from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';
import { CreatorsService } from '../creators/creators.service';
import type { CreatorSummaryModel } from '../creators/dto/creator-profile.model';
import {
  PlaceCandidate,
  PlaceSearchError,
  PlaceSearchPort,
} from '../../core/integrations/place-search/place-search.port';
import {
  SourceLinkInput,
  StoreLinkAnalysisError,
  StoreLinkPort,
  StoreLinkResult,
} from '../../core/integrations/store-link/store-link.port';
import {
  PlaceRef,
  PostPlaceRefError,
  PostPlaceRefPort,
  PostToRead,
} from '../../core/integrations/post-place-ref/post-place-ref.port';
import { UploadsService } from '../../core/uploads/uploads.service';
import {
  OwnerMapLinkResult,
  PlaceAnchor,
  PlaceLinkCardModel,
  PlaceLinksService,
  PlaceMatchResult,
} from '../../matching/place-links/place-links.service';
import { UsersService } from '../users/users.service';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeVisibility } from '../../../test/support/fake-visibility';
import { FakeStoragePort } from '../../../test/support/fake-storage.port';
import { numberedSlug } from './slugify';
import { PlaceTakenError, StoresRepository } from './stores.repository';
import type {
  PublishedStoreDetail,
  StoreFields,
  StoreUpdateData,
  StoreWithLinks,
  DefaultTermsData,
} from './stores.repository';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import { StoresService } from './stores.service';

const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const COVER = `stores/${OWNER}/33333333-3333-4333-8333-333333333333.jpg`;
const LINKS: SourceLinkInput[] = [
  { kind: 'NAVER_MAP', url: 'https://map.naver.com/p/entry/place/1' },
  { kind: 'INSTAGRAM', url: 'https://www.instagram.com/hangeureut' },
];

// 서비스 규칙만 보려고 메모리에 저장하는 손 구현.
class FakeStoresRepository extends StoresRepository {
  readonly stores: StoreWithLinks[] = [];

  constructor() {
    super(null as never);
  }

  private byId(id: string): StoreWithLinks {
    const store = this.stores.find((s) => s.id === id);
    if (!store) throw new Error('no store');
    return store;
  }

  findActiveByOwnerId(ownerId: string): Promise<StoreWithLinks | null> {
    return Promise.resolve(
      this.stores.find((s) => s.ownerId === ownerId && !s.deletedAt) ?? null,
    );
  }

  // 테스트가 직접 채우는 지원 상태(살아 있는 지원만 넣는다).
  readonly applications: {
    storeId: string;
    creatorId: string;
    status: ApplicationStatus;
  }[] = [];

  // 테스트가 직접 채우는 열린 오퍼.
  readonly openOffers: {
    storeId: string;
    creatorId: string;
    id: string;
    latestVersion: number;
    status: 'SENT' | 'ACCEPTED';
    turn: 'STORE' | 'CREATOR';
  }[] = [];

  findPublishedDetail(
    storeId: string,
    viewerId: string,
  ): Promise<PublishedStoreDetail | null> {
    const store = this.stores.find(
      (s) => s.id === storeId && s.status === 'PUBLISHED' && !s.deletedAt,
    );
    if (!store) return Promise.resolve(null);
    return Promise.resolve({
      ...store,
      applications: this.applications
        .filter((a) => a.storeId === storeId && a.creatorId === viewerId)
        .map((a) => ({ status: a.status })),
      offers: this.openOffers
        .filter((o) => o.storeId === storeId && o.creatorId === viewerId)
        .map(({ id, latestVersion, status, turn }) => ({
          id,
          latestVersion,
          status,
          turn,
        })),
    });
  }

  findPublishedById(storeId: string): Promise<Store | null> {
    const store = this.stores.find(
      (s) => s.id === storeId && s.status === 'PUBLISHED' && !s.deletedAt,
    );
    return Promise.resolve(store ?? null);
  }

  // 사장님의 이용 정지는 이 가짜가 모른다(실제 저장소의 조건은 ops e2e가 DB로 본다). 공개 조건만 같다.
  findReachablePublishedById(storeId: string): Promise<Store | null> {
    return this.findPublishedById(storeId);
  }

  listPublished(excludeOwnerId: string): Promise<Store[]> {
    return Promise.resolve(
      this.stores
        .filter(
          (s) =>
            s.status === 'PUBLISHED' &&
            !s.deletedAt &&
            s.ownerId !== excludeOwnerId,
        )
        .sort(
          (a, b) =>
            (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
        ),
    );
  }

  replaceDraft(
    ownerId: string,
    fields: StoreFields,
    links: {
      kind: StoreSourceLink['kind'];
      url: string;
      summary: string | null;
    }[],
    now: Date,
  ): Promise<StoreWithLinks | null> {
    let store = this.stores.find((s) => s.ownerId === ownerId);
    if (store?.status === 'PUBLISHED') return Promise.resolve(null);
    if (!store) {
      store = makeStore({ ownerId });
      this.stores.push(store);
    }
    Object.assign(store, fields, { onboardingStep: 'PAGE' });
    store.sourceLinks = links.map((link) => ({
      id: randomUUID(),
      storeId: (store as Store).id,
      ...link,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }));
    return Promise.resolve(store);
  }

  update(storeId: string, data: StoreUpdateData): Promise<StoreWithLinks> {
    return Promise.resolve(Object.assign(this.byId(storeId), data));
  }

  // 실제 저장소는 칸마다 "null일 때만" 갱신한다. 여기서도 같은 규칙을 흉내 낸다(DB 시험이 진짜를 본다).
  fillEmptyLocation(
    storeId: string,
    fill: {
      address?: string;
      coordinates?: { latitude: number; longitude: number };
      placePhone?: string;
    },
  ): Promise<StoreWithLinks> {
    const store = this.byId(storeId);
    if (fill.address !== undefined) store.address ??= fill.address;
    if (
      fill.coordinates !== undefined &&
      store.latitude === null &&
      store.longitude === null
    ) {
      Object.assign(store, fill.coordinates);
    }
    if (fill.placePhone !== undefined) store.placePhone ??= fill.placePhone;
    return Promise.resolve(store);
  }

  setTrialInfo(
    storeId: string,
    info: { monthlyFee: number; endsOn: Date; postCount: number },
  ): Promise<StoreWithLinks> {
    return Promise.resolve(
      Object.assign(this.byId(storeId), {
        trialMonthlyFee: info.monthlyFee,
        trialEndsOn: info.endsOn,
        trialPostCount: info.postCount,
        trialSnoozedUntil: null,
      }),
    );
  }

  clearTrialInfo(storeId: string): Promise<StoreWithLinks> {
    return Promise.resolve(
      Object.assign(this.byId(storeId), {
        trialMonthlyFee: null,
        trialEndsOn: null,
        trialPostCount: null,
        trialSnoozedUntil: null,
      }),
    );
  }

  snoozeTrialCompare(storeId: string, until: Date): Promise<StoreWithLinks> {
    return Promise.resolve(
      Object.assign(this.byId(storeId), { trialSnoozedUntil: until }),
    );
  }

  markTrialHintSeen(storeId: string, now: Date): Promise<void> {
    const store = this.byId(storeId);
    store.trialHintSeenAt ??= now;
    return Promise.resolve();
  }

  saveManualDraft(
    ownerId: string,
    fields: StoreFields,
  ): Promise<StoreWithLinks | null> {
    let store = this.stores.find((s) => s.ownerId === ownerId);
    if (store?.status === 'PUBLISHED') return Promise.resolve(null);
    if (!store) {
      store = makeStore({ ownerId });
      this.stores.push(store);
    }
    // 링크는 건드리지 않는다.
    Object.assign(store, fields, { onboardingStep: 'PAGE' });
    return Promise.resolve(store);
  }

  findPublishedByPlaceKey(
    placeKey: string,
    exceptOwnerId: string,
  ): Promise<Store | null> {
    return Promise.resolve(
      this.stores.find(
        (s) =>
          s.naverPlaceKey === placeKey &&
          s.status === 'PUBLISHED' &&
          !s.deletedAt &&
          s.ownerId !== exceptOwnerId,
      ) ?? null,
    );
  }

  saveNaverDraft(
    ownerId: string,
    fields: StoreFields,
    link: {
      kind: StoreSourceLink['kind'];
      url: string;
      summary: string | null;
    },
    now: Date,
  ): Promise<StoreWithLinks | null> {
    return this.replaceDraft(ownerId, fields, [link], now);
  }

  // 유일 제약 재시도는 DB 테스트가 확인한다. 여기서는 겹치면 번호를 붙이는 규칙만 흉내 낸다.
  assignSlug(storeId: string, base: string): Promise<StoreWithLinks> {
    const store = this.byId(storeId);
    if (store.slug !== null) return Promise.resolve(store);
    const taken = new Set(this.stores.map((s) => s.slug));
    let slug = base;
    for (let n = 2; taken.has(slug); n += 1) slug = numberedSlug(base, n);
    store.slug = slug;
    return Promise.resolve(store);
  }

  setOnboardingStep(
    storeId: string,
    step: StoreOnboardingStep,
  ): Promise<StoreWithLinks> {
    return Promise.resolve(
      Object.assign(this.byId(storeId), { onboardingStep: step }),
    );
  }

  setDefaultTerms(
    storeId: string,
    terms: DefaultTermsData,
  ): Promise<StoreWithLinks> {
    return Promise.resolve(
      Object.assign(this.byId(storeId), {
        defaultFormat: terms.format,
        defaultVoucherName: terms.voucherName,
        defaultVoucherValue: terms.voucherValue,
        defaultVoucherPeople: terms.voucherPeople,
        defaultFixedCash: terms.fixedCash,
        defaultViewRatePerThousand: terms.viewRatePerThousand,
        defaultPerViewCap: terms.perViewCap,
        defaultUsageRights: terms.usageRights,
      }),
    );
  }

  publish(storeId: string, now: Date): Promise<StoreWithLinks> {
    const store = this.byId(storeId);
    // 공개된 가게끼리 장소 키가 유일한 DB 제약을 흉내 낸다.
    if (
      store.status === 'DRAFT' &&
      store.naverPlaceKey !== null &&
      this.stores.some(
        (s) =>
          s.id !== store.id &&
          s.status === 'PUBLISHED' &&
          !s.deletedAt &&
          s.naverPlaceKey === store.naverPlaceKey,
      )
    ) {
      return Promise.reject(new PlaceTakenError());
    }
    if (store.status === 'DRAFT') {
      Object.assign(store, {
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        publishedAt: now,
      });
    }
    return Promise.resolve(store);
  }
}

class FakeUsersService extends UsersService {
  role: UserRole | null = 'STORE';

  constructor() {
    super(null as never);
  }

  getRole(): Promise<UserRole | null> {
    return Promise.resolve(this.role);
  }
}

// 경로 검사(assertOwnedPath)는 진짜 규칙을 쓰고, 나머지 의존성은 쓰지 않는다.
class RealRulesUploads extends UploadsService {
  constructor() {
    super(null as never, null as never, null as never);
  }
}

class FakeCreatorsService extends CreatorsService {
  summary: CreatorSummaryModel | null = null;

  constructor() {
    super(
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
    );
  }

  getSummary(): Promise<CreatorSummaryModel | null> {
    return Promise.resolve(this.summary);
  }
}

class FakeStoreLinkPort extends StoreLinkPort {
  calls = 0;
  failWith: Error | null = null;
  result: StoreLinkResult = {
    store: {
      name: '한그릇 라멘',
      category: '라멘집',
      neighborhood: '성수동',
      signatureMenu: '돈코츠 라멘 11,000원',
      hours: '11:30 – 21:00',
      seats: '18석, 바 좌석',
      bestShootingTime: '오후 3시 – 5시',
      intro: '진한 국물',
      industry: null,
      regionSido: '서울특별시',
      regionSigungu: '성동구',
      reviewCount: 58,
      tags: ['진한국물', '바좌석'],
      customerPhrases: ['국물이 진해요'],
    },
    coverPhoto: {
      bytes: Buffer.from([0xff, 0xd8, 0xff]),
      contentType: 'image/jpeg',
    },
    linkSummaries: [
      { kind: 'NAVER_MAP', summary: '사진 12장, 메뉴 8개 찾음' },
      { kind: 'INSTAGRAM', summary: '게시물 9개 찾음' },
    ],
  };

  analyze(): Promise<StoreLinkResult> {
    this.calls += 1;
    return this.failWith
      ? Promise.reject(this.failWith)
      : Promise.resolve(this.result);
  }
}

// 손으로 쓴 장소 검색. 받은 검색어를 기록하고, 정해 둔 후보나 오류를 돌려준다.
class FakePlaceSearchPort extends PlaceSearchPort {
  calls: { query: string; area?: string }[] = [];
  results: PlaceCandidate[] = [place(1), place(2)];
  failWith: Error | null = null;

  search(query: string, area?: string): Promise<PlaceCandidate[]> {
    this.calls.push({ query, area });
    return this.failWith
      ? Promise.reject(this.failWith)
      : Promise.resolve(this.results);
  }
}

// 손으로 쓴 게시글 장소 읽기. 부른 인자를 기록하고, 정해 둔 값이나 오류를 돌려준다.
class FakePostPlaceRefPort extends PostPlaceRefPort {
  extracted: PostToRead[] = [];
  mapLinks: string[] = [];
  refs: PlaceRef[] = [];
  placeId: string | null = '1';
  extractFails: Error | null = null;
  placeIdFails: Error | null = null;
  placeCalls: string[] = [];
  place: PlaceRef | null = null;
  placeFails: Error | null = null;

  extract(post: PostToRead): Promise<PlaceRef[]> {
    this.extracted.push(post);
    return this.extractFails
      ? Promise.reject(this.extractFails)
      : Promise.resolve(this.refs);
  }

  placeOf(mapLink: string): Promise<PlaceRef | null> {
    this.placeCalls.push(mapLink);
    return this.placeFails
      ? Promise.reject(this.placeFails)
      : Promise.resolve(this.place);
  }

  naverPlaceIdOf(mapLink: string): Promise<string | null> {
    this.mapLinks.push(mapLink);
    return this.placeIdFails
      ? Promise.reject(this.placeIdFails)
      : Promise.resolve(this.placeId);
  }
}

// 손으로 쓴 가게 연결. 판정은 Task 4 시험이 보므로 여기서는 부른 인자와 돌려줄 값만 다룬다.
class FakePlaceLinksService extends PlaceLinksService {
  ownerCalls: {
    storeId: string;
    userId: string;
    naverPlaceId: string | null;
  }[] = [];
  matchCalls: { anchor: PlaceAnchor; refs: PlaceRef[]; postUrl: string }[] = [];
  matchResult: PlaceMatchResult = { result: 'NONE', linkId: null };
  card: PlaceLinkCardModel | null = null;
  ownerFails: Error | null = null;
  ownerResult: OwnerMapLinkResult = 'LINKED';
  matchFails: Error | null = null;

  constructor() {
    super(null as never, null as never, null as never);
  }

  setOwnerMapLink(
    storeId: string,
    userId: string,
    naverPlaceId: string | null,
  ): Promise<OwnerMapLinkResult> {
    this.ownerCalls.push({ storeId, userId, naverPlaceId });
    return this.ownerFails
      ? Promise.reject(this.ownerFails)
      : Promise.resolve(this.ownerResult);
  }

  matchPost(input: {
    anchor: PlaceAnchor;
    refs: PlaceRef[];
    postUrl: string;
  }): Promise<PlaceMatchResult> {
    this.matchCalls.push(input);
    return this.matchFails
      ? Promise.reject(this.matchFails)
      : Promise.resolve(this.matchResult);
  }

  cardOf(): Promise<PlaceLinkCardModel | null> {
    return Promise.resolve(this.card);
  }
}

function place(n: number, over: Partial<PlaceCandidate> = {}): PlaceCandidate {
  return {
    placeKey: String(n).repeat(32).slice(0, 32),
    name: '한그릇 라멘',
    category: '라멘',
    industry: 'FOOD_CAFE',
    address: `서울 성동구 성수이로 ${n}`,
    neighborhood: '성수동2가',
    regionSido: '서울특별시',
    regionSigungu: '성동구',
    branchLabel: n === 1 ? '성수점' : null,
    latitude: 37.5446,
    longitude: 127.0557,
    telephone: null,
    mapLink: `https://map.naver.com/p/search/place-${n}`,
    ...over,
  };
}

function makeStore(over: Partial<StoreWithLinks> = {}): StoreWithLinks {
  const at = new Date('2026-11-11T03:00:00.000Z');
  return {
    id: randomUUID(),
    ownerId: OWNER,
    status: 'DRAFT',
    onboardingStep: 'PAGE',
    name: null,
    category: null,
    industry: 'FOOD_CAFE',
    neighborhood: null,
    regionSido: null,
    regionSigungu: null,
    coverPhotoPath: null,
    signatureMenu: null,
    hours: null,
    seats: null,
    bestShootingTime: null,
    intro: null,
    slug: null,
    tags: [],
    customerPhrases: [],
    address: null,
    latitude: null,
    longitude: null,
    naverPlaceKey: null,
    naverFilledFields: [],
    placePhone: null,
    recruitLine: null,
    trialMonthlyFee: null,
    trialEndsOn: null,
    trialPostCount: null,
    trialSnoozedUntil: null,
    trialHintSeenAt: null,
    defaultFormat: null,
    defaultVoucherName: null,
    defaultVoucherValue: null,
    defaultVoucherPeople: null,
    defaultFixedCash: 0,
    defaultViewRatePerThousand: null,
    defaultPerViewCap: null,
    defaultUsageRights: 'STORE_REPOST_3M',
    publishedAt: null,
    reservationRequired: false,
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
    sourceLinks: [],
    ...over,
  };
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (e) {
    return (e as AppError).code;
  }
  return undefined;
}

describe('StoresService', () => {
  let repo: FakeStoresRepository;
  let users: FakeUsersService;
  let creators: FakeCreatorsService;
  let link: FakeStoreLinkPort;
  let places: FakePlaceSearchPort;
  let storage: FakeStoragePort;
  let clock: FakeClock;
  let visibility: FakeVisibility;
  let postRefs: FakePostPlaceRefPort;
  let placeLinks: FakePlaceLinksService;
  let service: StoresService;

  beforeEach(() => {
    repo = new FakeStoresRepository();
    users = new FakeUsersService();
    creators = new FakeCreatorsService();
    link = new FakeStoreLinkPort();
    places = new FakePlaceSearchPort();
    storage = new FakeStoragePort();
    clock = new FakeClock();
    visibility = new FakeVisibility();
    postRefs = new FakePostPlaceRefPort();
    placeLinks = new FakePlaceLinksService();
    service = new StoresService(
      repo,
      users,
      new RealRulesUploads(),
      storage,
      link,
      places,
      creators,
      visibility,
      placeLinks,
      postRefs,
      clock,
      // 개발 기본값과 같게 인스타그램만 연다(3단계부터 릴스 조회수 수당도 게이트를 본다).
      SnsPlatformGate.of(['INSTAGRAM']),
    );
  });

  describe('analyze', () => {
    it('copies the cover photo into storage and saves its path', async () => {
      const { store, analysisFailed } = await service.analyze(OWNER, LINKS);
      expect(analysisFailed).toBe(false);
      expect(storage.uploaded).toHaveLength(1);
      expect(storage.uploaded[0].path).toMatch(
        new RegExp(`^stores/${OWNER}/[0-9a-f-]{36}\\.jpg$`),
      );
      expect(store.coverPhotoUrl).toBe(
        `https://fake-storage.test/public/${storage.uploaded[0].path}`,
      );
    });

    it('defaults the industry to FOOD_CAFE when the analysis gives none', async () => {
      const { store } = await service.analyze(OWNER, LINKS);
      expect(store.industry).toBe('FOOD_CAFE');
    });

    it('saves tags and customer phrases from the analysis', async () => {
      const { store } = await service.analyze(OWNER, LINKS);
      expect(store.tags).toEqual(['진한국물', '바좌석']);
      expect(store.customerPhrases).toEqual(['국물이 진해요']);
    });

    it('gives a new store a slug and adds a number when it is taken', async () => {
      repo.stores.push(makeStore({ ownerId: OTHER, slug: 'hangeureut-ramen' }));
      const { store } = await service.analyze(OWNER, LINKS);
      expect(store.slug).toBe('hangeureut-ramen-2');
      expect(store.publicUrl).toBe('cora.page/l/hangeureut-ramen-2');
    });

    it('cuts analyzed tags and customer phrases to the page limits', async () => {
      link.result.store.tags = [
        '하나',
        '둘',
        '셋',
        '넷',
        '다섯',
        '여섯',
        '열글자를넘는아주긴꼬리표입니다',
      ];
      link.result.store.customerPhrases = [
        '하나',
        '스무 글자를 넘는 아주아주 긴 손님 문구입니다',
        '셋',
        '넷',
      ];
      const { store } = await service.analyze(OWNER, LINKS);
      expect(store.tags).toEqual(['하나', '둘', '셋', '넷', '다섯']);
      expect(store.customerPhrases).toEqual([
        '하나',
        '스무 글자를 넘는 아주아주 긴 손님',
        '셋',
      ]);
      link.result.store.tags = ['열글자를넘는아주긴꼬리표입니다'];
      const next = await service.analyze(OWNER, LINKS);
      expect(next.store.tags).toEqual(['열글자를넘는아주긴꼬']);
    });

    it('drops a region that is not in the sido list', async () => {
      link.result.store.regionSido = '서울';
      const { store } = await service.analyze(OWNER, LINKS);
      expect(store.regionSido).toBeNull();
    });

    it('overwrites a draft, replaces its links and keeps its default terms', async () => {
      await service.analyze(OWNER, LINKS);
      await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { voucher: {} },
      });
      await service.update(OWNER, { name: '고친 이름' });
      await service.advanceOnboarding(OWNER, 'TERMS');

      const { store } = await service.analyze(OWNER, [LINKS[1]]);
      expect(store.name).toBe('한그릇 라멘');
      expect(store.onboardingStep).toBe('PAGE');
      expect(store.sourceLinks).toEqual([
        {
          kind: 'INSTAGRAM',
          url: LINKS[1].url,
          summary: '게시물 9개 찾음',
        },
      ]);
      expect(store.defaultTerms?.voucherName).toBe('식사권');
      expect(repo.stores).toHaveLength(1);
    });

    it('falls back to an empty store when analysis fails', async () => {
      link.failWith = new StoreLinkAnalysisError();
      const { store, analysisFailed } = await service.analyze(OWNER, LINKS);
      expect(analysisFailed).toBe(true);
      expect(store).toMatchObject({
        status: 'DRAFT',
        onboardingStep: 'PAGE',
        name: null,
        industry: 'FOOD_CAFE',
        coverPhotoUrl: null,
      });
      expect(store.sourceLinks.map((l) => l.summary)).toEqual([null, null]);
      expect(storage.uploaded).toHaveLength(0);
    });

    it('lets other analysis errors bubble up', async () => {
      link.failWith = new Error('boom');
      await expect(service.analyze(OWNER, LINKS)).rejects.toThrow('boom');
      expect(repo.stores).toHaveLength(0);
    });

    it('refuses a published store without calling the analyzer', async () => {
      repo.stores.push(makeStore({ status: 'PUBLISHED' }));
      expect(await codeOf(service.analyze(OWNER, LINKS))).toBe('CONFLICT');
      expect(link.calls).toBe(0);
    });

    it('turns a lost race with a publish into a 409 and keeps the store', async () => {
      const published = makeStore({ status: 'PUBLISHED', name: '공개 가게' });
      // 확인할 때는 가게가 없었는데 저장하는 순간 이미 공개된 경우.
      jest.spyOn(repo, 'findActiveByOwnerId').mockResolvedValueOnce(null);
      repo.stores.push(published);
      expect(await codeOf(service.analyze(OWNER, LINKS))).toBe('CONFLICT');
      expect(published.name).toBe('공개 가게');
    });

    describe('place links', () => {
      const MAP = 'https://map.naver.com/p/entry/place/1';
      const POST = 'https://blog.naver.com/someone/223000000001';
      const CARD: PlaceLinkCardModel = {
        id: '44444444-4444-4444-8444-444444444444',
        status: 'PENDING',
        refName: '한그릇라멘 성수',
        refAddress: null,
        postUrl: POST,
        storeName: '한그릇 라멘',
      };
      const withPost = (url = POST): SourceLinkInput[] => [
        ...LINKS,
        { kind: 'REVIEW_POST', url },
      ];

      describe('filling the location from the map link place', () => {
        const SEONGSU: PlaceRef = {
          source: 'NAVER_PLACE',
          externalId: '1000000001',
          name: '한그릇 라멘 성수점',
          roadAddress: '서울특별시 성동구 성수이로 100 (성수동2가)',
          latitude: 37.5446,
          longitude: 127.0557,
          phone: '02-1234-5678',
          mentionedHandles: [],
        };

        it('fills the empty address, coordinates and phone and builds the anchor from them', async () => {
          postRefs.place = SEONGSU;
          const { store } = await service.analyze(OWNER, withPost());
          expect(postRefs.placeCalls).toEqual([MAP]);
          expect(store.address).toBe(
            '서울특별시 성동구 성수이로 100 (성수동2가)',
          );
          expect(repo.stores[0]).toMatchObject({
            latitude: 37.5446,
            longitude: 127.0557,
            placePhone: '0212345678',
            // 네이버 검색으로 채운 값이 아니므로 표시와 키는 그대로다.
            naverPlaceKey: null,
            naverFilledFields: [],
          });
          expect(placeLinks.matchCalls[0].anchor).toMatchObject({
            roadAddress: '서울특별시 성동구 성수이로 100 (성수동2가)',
            latitude: 37.5446,
            longitude: 127.0557,
            phone: '0212345678',
          });
          // 전화는 응답에 내지 않는다.
          expect(JSON.stringify(store)).not.toContain('0212345678');
        });

        it('fills only the columns that are still empty and keeps what the owner put in', async () => {
          postRefs.place = SEONGSU;
          const original = repo.replaceDraft.bind(repo);
          // 저장 직후 사장님이 주소를 넣어 둔 상태를 만든다.
          jest
            .spyOn(repo, 'replaceDraft')
            .mockImplementationOnce(async (...a) => {
              const saved = await original(...a);
              if (saved)
                Object.assign(saved, { address: '사장님이 넣은 주소' });
              return saved;
            });
          const { store } = await service.analyze(OWNER, LINKS);
          expect(store.address).toBe('사장님이 넣은 주소');
          expect(repo.stores[0]).toMatchObject({
            latitude: 37.5446,
            placePhone: '0212345678',
          });
        });

        it('does not call the map place reader when every location column is filled', async () => {
          postRefs.place = SEONGSU;
          const original = repo.replaceDraft.bind(repo);
          jest
            .spyOn(repo, 'replaceDraft')
            .mockImplementationOnce(async (...a) => {
              const saved = await original(...a);
              if (saved) {
                Object.assign(saved, {
                  address: '사장님 주소',
                  latitude: 37.1,
                  longitude: 127.1,
                  placePhone: '0298765432',
                });
              }
              return saved;
            });
          await service.analyze(OWNER, LINKS);
          expect(postRefs.placeCalls).toEqual([]);
          expect(repo.stores[0].latitude).toBe(37.1);
        });

        it('skips filling from the map place when the map link belongs to another store', async () => {
          postRefs.place = SEONGSU;
          placeLinks.ownerResult = 'CONFLICT';
          const { store } = await service.analyze(OWNER, withPost());
          expect(postRefs.placeCalls).toEqual([]);
          expect(store.address).toBeNull();
          expect(repo.stores[0]).toMatchObject({
            latitude: null,
            longitude: null,
            placePhone: null,
          });
          // 후기 글 판정은 그대로 이어진다.
          expect(placeLinks.matchCalls).toHaveLength(1);
        });

        it('leaves the store as it is when the map link gives no place', async () => {
          const { store } = await service.analyze(OWNER, LINKS);
          expect(postRefs.placeCalls).toEqual([MAP]);
          expect(store.address).toBeNull();
          expect(repo.stores[0]).toMatchObject({
            latitude: null,
            longitude: null,
            placePhone: null,
          });
        });

        it('does not read a place when there is no map link', async () => {
          await service.analyze(OWNER, [LINKS[1]]);
          expect(postRefs.placeCalls).toEqual([]);
        });

        it('keeps the analysis going and still reads the review post when the place cannot be read', async () => {
          postRefs.placeFails = new PostPlaceRefError('unavailable');
          const warn = jest
            .spyOn(Logger.prototype, 'warn')
            .mockImplementation(() => undefined);
          placeLinks.matchResult = { result: 'CONFIRM', linkId: CARD.id };
          placeLinks.card = CARD;
          const { store, placeLinkCard } = await service.analyze(
            OWNER,
            withPost(),
          );
          expect(store.name).toBe('한그릇 라멘');
          expect(store.address).toBeNull();
          expect(placeLinkCard).toEqual(CARD);
          // 지도 링크 연결은 이미 이어졌다.
          expect(placeLinks.ownerCalls).toHaveLength(1);
          expect(warn).toHaveBeenCalledWith('place_link_skipped', {
            step: 'map_place',
            kind: 'unavailable',
            storeId: store.id,
          });
          warn.mockRestore();
        });
      });

      it('links the naver place id from the A2 map link as an owner link', async () => {
        postRefs.placeId = '1000000001';
        const { store, placeLinkCard } = await service.analyze(OWNER, LINKS);
        expect(postRefs.mapLinks).toEqual([MAP]);
        expect(placeLinks.ownerCalls).toEqual([
          { storeId: store.id, userId: OWNER, naverPlaceId: '1000000001' },
        ]);
        expect(placeLinkCard).toBeNull();
      });

      it('revokes the owner link when the A2 map link is removed', async () => {
        const { store } = await service.analyze(OWNER, [LINKS[1]]);
        expect(postRefs.mapLinks).toEqual([]);
        expect(placeLinks.ownerCalls).toEqual([
          { storeId: store.id, userId: OWNER, naverPlaceId: null },
        ]);
      });

      it('revokes the old owner link when the new map link has no place id', async () => {
        postRefs.placeId = null;
        const { store } = await service.analyze(OWNER, LINKS);
        expect(placeLinks.ownerCalls).toEqual([
          { storeId: store.id, userId: OWNER, naverPlaceId: null },
        ]);
      });

      it('returns a confirm card when the A2 review post only partly matches', async () => {
        placeLinks.matchResult = { result: 'CONFIRM', linkId: CARD.id };
        placeLinks.card = CARD;
        const { placeLinkCard } = await service.analyze(OWNER, withPost());
        expect(placeLinkCard).toEqual(CARD);
        expect(postRefs.extracted).toEqual([
          { platform: 'NAVER_BLOG', url: POST },
        ]);
      });

      it('sends the saved store as the anchor with the instagram handle of the same save', async () => {
        const { store } = await service.analyze(OWNER, withPost());
        expect(placeLinks.matchCalls).toHaveLength(1);
        const [call] = placeLinks.matchCalls;
        expect(call.postUrl).toBe(POST);
        expect(call.anchor).toEqual({
          storeId: store.id,
          name: '한그릇 라멘',
          roadAddress: null,
          latitude: null,
          longitude: null,
          phone: null,
          instagramHandle: 'hangeureut',
        });
      });

      it('picks the platform from the host of the review post', async () => {
        await service.analyze(OWNER, withPost('https://m.blog.naver.com/a/1'));
        await service.analyze(OWNER, withPost('https://mine.tistory.com/12'));
        expect(postRefs.extracted.map((post) => post.platform)).toEqual([
          'NAVER_BLOG',
          'TISTORY',
        ]);
      });

      it('returns no card when the review post does not need a confirmation', async () => {
        placeLinks.matchResult = { result: 'AUTO', linkId: CARD.id };
        placeLinks.card = CARD;
        expect((await service.analyze(OWNER, withPost())).placeLinkCard).toBe(
          null,
        );
      });

      it('does not read the review post when the store has no name', async () => {
        link.failWith = new StoreLinkAnalysisError();
        const { placeLinkCard } = await service.analyze(OWNER, withPost());
        expect(placeLinkCard).toBeNull();
        expect(postRefs.extracted).toEqual([]);
        expect(placeLinks.matchCalls).toEqual([]);
      });

      it('keeps the analysis result when reading the review post fails', async () => {
        postRefs.extractFails = new PostPlaceRefError('unavailable');
        const warn = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        const { store, placeLinkCard, analysisFailed } = await service.analyze(
          OWNER,
          withPost(),
        );
        expect(analysisFailed).toBe(false);
        expect(placeLinkCard).toBeNull();
        expect(store.name).toBe('한그릇 라멘');
        expect(store.sourceLinks.map((l) => l.kind)).toEqual([
          'NAVER_MAP',
          'INSTAGRAM',
          'REVIEW_POST',
        ]);
        // 분류와 가게 id만 남기고 글 주소는 남기지 않는다.
        expect(warn).toHaveBeenCalledWith('place_link_skipped', {
          step: 'review_post',
          kind: 'unavailable',
          storeId: store.id,
        });
        expect(JSON.stringify(warn.mock.calls)).not.toContain('blog.naver');
        warn.mockRestore();
      });

      it('keeps the analysis result and still reads the post when the map link cannot be resolved', async () => {
        postRefs.placeIdFails = new PostPlaceRefError('not_found');
        const warn = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        placeLinks.matchResult = { result: 'CONFIRM', linkId: CARD.id };
        placeLinks.card = CARD;
        const { store, placeLinkCard } = await service.analyze(
          OWNER,
          withPost(),
        );
        expect(store.name).toBe('한그릇 라멘');
        expect(placeLinks.ownerCalls).toEqual([]);
        expect(placeLinkCard).toEqual(CARD);
        expect(warn).toHaveBeenCalledWith('place_link_skipped', {
          step: 'map_link',
          kind: 'not_found',
          storeId: store.id,
        });
        warn.mockRestore();
      });

      it('keeps the analysis result on an unexpected linking error', async () => {
        placeLinks.matchFails = new Error('db down');
        placeLinks.ownerFails = new Error('db down');
        const warn = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        const result = await service.analyze(OWNER, withPost());
        expect(result.analysisFailed).toBe(false);
        expect(result.placeLinkCard).toBeNull();
        expect(warn).toHaveBeenCalledTimes(2);
        warn.mockRestore();
      });
    });

    it('requires the STORE role', async () => {
      users.role = 'CREATOR';
      expect(await codeOf(service.analyze(OWNER, LINKS))).toBe('FORBIDDEN');
      expect(link.calls).toBe(0);
    });
  });

  describe('manual input', () => {
    it('fills the region of the chosen branch and gives the store a slug', async () => {
      const store = await service.createManually(OWNER, {
        name: ' 한그릇 라멘 ',
        branch: {
          label: '합정점',
          neighborhood: '합정동',
          regionSido: '서울특별시',
          regionSigungu: '마포구',
        },
      });
      expect(store).toMatchObject({
        name: '한그릇 라멘',
        neighborhood: '합정동',
        regionSido: '서울특별시',
        regionSigungu: '마포구',
        slug: 'hangeureut-ramen',
      });
    });

    it('keeps the links already saved', async () => {
      await service.analyze(OWNER, LINKS);
      const store = await service.createManually(OWNER, { name: '새 가게' });
      expect(store.sourceLinks).toHaveLength(2);
    });

    it('refuses a published store and checks the cover path owner', async () => {
      expect(
        await codeOf(
          service.createManually(OWNER, {
            name: '가게',
            coverPhotoPath: COVER.replace(OWNER, OTHER),
          }),
        ),
      ).toBe('FORBIDDEN');
      repo.stores.push(makeStore({ ownerId: OTHER, status: 'PUBLISHED' }));
      expect(
        await codeOf(service.createManually(OTHER, { name: '가게' })),
      ).toBe('CONFLICT');
    });

    it('finds branches through the place search port and needs the STORE role', async () => {
      places.results = [place(1), place(2)];
      expect(await service.findBranches(OWNER, '한그릇 라멘')).toEqual([
        {
          label: '성수점',
          address: '서울 성동구 성수이로 1',
          neighborhood: '성수동2가',
          regionSido: '서울특별시',
          regionSigungu: '성동구',
        },
        {
          // 지점 이름이 없으면 동네로 부른다.
          label: '성수동2가',
          address: '서울 성동구 성수이로 2',
          neighborhood: '성수동2가',
          regionSido: '서울특별시',
          regionSigungu: '성동구',
        },
      ]);
      expect(places.calls).toEqual([{ query: '한그릇 라멘', area: undefined }]);
      users.role = 'CREATOR';
      expect(await codeOf(service.findBranches(OWNER, '한그릇 라멘'))).toBe(
        'FORBIDDEN',
      );
    });

    it('labels a branch 본점 when it has neither a branch label nor a neighborhood', async () => {
      places.results = [
        place(1, { branchLabel: null, neighborhood: null, regionSido: null }),
      ];
      const [branch] = await service.findBranches(OWNER, '한그릇 라멘');
      expect(branch.label).toBe('본점');
    });

    it('returns no branches when the place search fails or hits its limit', async () => {
      places.failWith = new PlaceSearchError();
      expect(await service.findBranches(OWNER, '한그릇 라멘')).toEqual([]);
      // F7은 못 찾아도 직접 입력을 이어 가야 하므로 하루 한도도 빈 목록이다.
      places.failWith = new AppError('RATE_LIMITED', '한도');
      expect(await service.findBranches(OWNER, '한그릇 라멘')).toEqual([]);
      // 그 밖의 오류는 우리 쪽 문제라 숨기지 않는다.
      places.failWith = new Error('boom');
      await expect(service.findBranches(OWNER, '한그릇 라멘')).rejects.toThrow(
        'boom',
      );
    });

    it('allows twenty branch lookups a minute per user and answers the next with an empty list without calling naver', async () => {
      for (let i = 0; i < 20; i++) {
        await service.findBranches(OWNER, '한그릇 라멘');
      }
      expect(places.calls).toHaveLength(20);
      expect(await service.findBranches(OWNER, '한그릇 라멘')).toEqual([]);
      expect(places.calls).toHaveLength(20);
    });

    it('lets the same user look up branches again a minute later', async () => {
      for (let i = 0; i < 21; i++) {
        await service.findBranches(OWNER, '한그릇 라멘');
      }
      clock.advance(60_000);
      expect(await service.findBranches(OWNER, '한그릇 라멘')).toHaveLength(2);
      expect(places.calls).toHaveLength(21);
    });

    it('does not let one user’s branch lookups affect another user', async () => {
      for (let i = 0; i < 21; i++) {
        await service.findBranches(OWNER, '한그릇 라멘');
      }
      expect(await service.findBranches(OTHER, '한그릇 라멘')).toHaveLength(2);
    });

    it('counts branch lookups apart from searching and creating', async () => {
      for (let i = 0; i < 20; i++) {
        await service.findBranches(OWNER, '한그릇 라멘');
      }
      // 지점 찾기를 한도까지 써도 찾기와 만들기는 막히지 않고, 반대로 찾기를 다 써도 지점 찾기는 막히지 않는다.
      await expect(
        service.searchNaver(OWNER, { name: '한그릇' }),
      ).resolves.toHaveLength(2);
      clock.advance(60_000);
      for (let i = 0; i < 10; i++) {
        await service.searchNaver(OWNER, { name: '한그릇' });
      }
      expect(await codeOf(service.searchNaver(OWNER, { name: '한그릇' }))).toBe(
        'RATE_LIMITED',
      );
      expect(await service.findBranches(OWNER, '한그릇 라멘')).toHaveLength(2);
    });

    it('does not count branch lookups that fail the role check', async () => {
      users.role = 'CREATOR';
      for (let i = 0; i < 25; i++) {
        await codeOf(service.findBranches(OWNER, '한그릇 라멘'));
      }
      users.role = 'STORE';
      expect(await service.findBranches(OWNER, '한그릇 라멘')).toHaveLength(2);
    });
  });

  describe('naver search', () => {
    it('returns candidates without industry, coordinates or map links', async () => {
      const found = await service.searchNaver(OWNER, {
        name: '한그릇 라멘',
        area: '성수동',
      });
      expect(places.calls).toEqual([{ query: '한그릇 라멘', area: '성수동' }]);
      expect(found).toEqual([
        {
          placeKey: place(1).placeKey,
          name: '한그릇 라멘',
          category: '라멘',
          address: '서울 성동구 성수이로 1',
          neighborhood: '성수동2가',
          regionSido: '서울특별시',
          regionSigungu: '성동구',
          branchLabel: '성수점',
        },
        expect.objectContaining({ placeKey: place(2).placeKey }),
      ]);
      for (const key of ['latitude', 'longitude', 'mapLink']) {
        expect(found[0]).not.toHaveProperty(key);
      }
      expect(JSON.stringify(found)).not.toContain('industry');
    });

    it('treats a blank area as no area', async () => {
      await service.searchNaver(OWNER, { name: '한그릇', area: '  ' });
      expect(places.calls[0].area).toBeUndefined();
    });

    it('rejects non-store roles without calling naver', async () => {
      users.role = 'CREATOR';
      expect(await codeOf(service.searchNaver(OWNER, { name: '한그릇' }))).toBe(
        'FORBIDDEN',
      );
      expect(places.calls).toHaveLength(0);
    });

    it('turns PlaceSearchError into a generic naver connection error', async () => {
      places.failWith = new PlaceSearchError();
      const err = (await service
        .searchNaver(OWNER, { name: '비밀가게' })
        .catch((e: unknown) => e)) as AppError;
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({
        code: 'INTERNAL',
        message: '네이버에 연결하지 못했어요.',
      });
      expect(String(err.message)).not.toContain('비밀가게');
    });

    it('passes the daily budget error through as RATE_LIMITED', async () => {
      places.failWith = new AppError('RATE_LIMITED', '오늘은 더 할 수 없어요.');
      expect(await codeOf(service.searchNaver(OWNER, { name: '한그릇' }))).toBe(
        'RATE_LIMITED',
      );
    });

    it('lets other errors bubble up', async () => {
      places.failWith = new Error('boom');
      await expect(
        service.searchNaver(OWNER, { name: '한그릇' }),
      ).rejects.toThrow('boom');
    });

    it('allows ten searches a minute per user and blocks the eleventh without calling naver', async () => {
      for (let i = 0; i < 10; i++) {
        await service.searchNaver(OWNER, { name: '한그릇' });
      }
      const err = await service
        .searchNaver(OWNER, { name: '한그릇' })
        .catch((e: unknown) => e as AppError);
      expect(err).toMatchObject({ code: 'RATE_LIMITED' });
      expect(places.calls).toHaveLength(10);
      // 다른 사용자는 영향이 없다.
      repo.stores.push(makeStore({ ownerId: OTHER }));
      await service.searchNaver(OTHER, { name: '한그릇' });
      expect(places.calls).toHaveLength(11);
    });

    it('lets the same user search again a minute later', async () => {
      for (let i = 0; i < 10; i++) {
        await service.searchNaver(OWNER, { name: '한그릇' });
      }
      expect(await codeOf(service.searchNaver(OWNER, { name: '한그릇' }))).toBe(
        'RATE_LIMITED',
      );
      clock.advance(60_000);
      await expect(
        service.searchNaver(OWNER, { name: '한그릇' }),
      ).resolves.toHaveLength(2);
    });

    it('does not count requests that fail the role check', async () => {
      users.role = 'CREATOR';
      for (let i = 0; i < 12; i++) {
        await codeOf(service.searchNaver(OWNER, { name: '한그릇' }));
      }
      users.role = 'STORE';
      await expect(
        service.searchNaver(OWNER, { name: '한그릇' }),
      ).resolves.toHaveLength(2);
    });
  });

  describe('create from naver', () => {
    const input = (n = 1) => ({
      name: '한그릇 라멘',
      area: '성수동',
      placeKey: place(n).placeKey,
    });

    it('creates a draft store from a naver candidate with filled fields marked', async () => {
      const store = await service.createFromNaver(OWNER, input());
      expect(places.calls).toEqual([{ query: '한그릇 라멘', area: '성수동' }]);
      expect(store).toMatchObject({
        status: 'DRAFT',
        onboardingStep: 'PAGE',
        name: '한그릇 라멘',
        category: '라멘',
        industry: 'FOOD_CAFE',
        neighborhood: '성수동2가',
        regionSido: '서울특별시',
        regionSigungu: '성동구',
        address: '서울 성동구 성수이로 1',
        naverFilledFields: [
          'name',
          'category',
          'industry',
          'address',
          'region',
        ],
      });
      expect(store.slug).toBe('hangeureut-ramen');
      // 좌표와 장소 키는 응답에 내지 않고 DB에만 둔다.
      for (const key of ['latitude', 'longitude', 'naverPlaceKey']) {
        expect(store).not.toHaveProperty(key);
      }
      expect(repo.stores[0]).toMatchObject({
        latitude: 37.5446,
        longitude: 127.0557,
        naverPlaceKey: place(1).placeKey,
      });
    });

    it('stores the place phone from a naver candidate and never returns it in the API', async () => {
      places.results = [place(1, { telephone: '0212345678' })];
      const store = await service.createFromNaver(OWNER, input());
      expect(repo.stores[0].placePhone).toBe('0212345678');
      // 전화는 판정에만 쓰고 응답에는 내지 않는다.
      expect(store).not.toHaveProperty('placePhone');
      expect(JSON.stringify(store)).not.toContain('0212345678');
      expect(JSON.stringify(await service.getMine(OWNER))).not.toContain(
        '0212345678',
      );
    });

    it('revokes the owner map link of the earlier A2 save when the store is rebuilt from a search', async () => {
      const store = await service.createFromNaver(OWNER, input());
      expect(placeLinks.ownerCalls).toEqual([
        { storeId: store.id, userId: OWNER, naverPlaceId: null },
      ]);
    });

    it('keeps the store when revoking the owner map link fails', async () => {
      placeLinks.ownerFails = new Error('db down');
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const store = await service.createFromNaver(OWNER, input());
      expect(store.name).toBe('한그릇 라멘');
      expect(warn).toHaveBeenCalledWith('place_link_skipped', {
        step: 'map_link',
        kind: 'unexpected_error',
        storeId: store.id,
      });
      warn.mockRestore();
    });

    it('keeps no place phone when the naver candidate has none', async () => {
      await service.createFromNaver(OWNER, input());
      expect(repo.stores[0].placePhone).toBeNull();
    });

    it('defaults the industry to FOOD_CAFE without marking it filled when the guess is null', async () => {
      places.results = [place(1, { industry: null, category: null })];
      const store = await service.createFromNaver(OWNER, input());
      expect(store.industry).toBe('FOOD_CAFE');
      expect(store.naverFilledFields).toEqual(['name', 'address', 'region']);
    });

    it('does not fill photo, menu, hours, seats or intro', async () => {
      const store = await service.createFromNaver(OWNER, input());
      expect(store).toMatchObject({
        coverPhotoUrl: null,
        signatureMenu: null,
        hours: null,
        seats: null,
        bestShootingTime: null,
        intro: null,
        tags: [],
        customerPhrases: [],
      });
      expect(storage.uploaded).toHaveLength(0);
    });

    it('stores one NAVER_MAP source link built from the search', async () => {
      const store = await service.createFromNaver(OWNER, input());
      expect(store.sourceLinks).toEqual([
        {
          kind: 'NAVER_MAP',
          url: place(1).mapLink,
          summary: '네이버 지도에서 찾음',
        },
      ]);
    });

    it('re-searches and rejects a placeKey that is not in the results', async () => {
      const err = await service
        .createFromNaver(OWNER, { ...input(), placeKey: 'f'.repeat(32) })
        .catch((e: unknown) => e as AppError);
      expect(err).toMatchObject({
        code: 'NOT_FOUND',
        message: '가게를 다시 찾아 주세요.',
      });
      expect(places.calls).toHaveLength(1);
      expect(repo.stores).toHaveLength(0);
    });

    it('uses the searched candidate, never client-supplied values', async () => {
      // 클라이언트가 보낼 수 있는 것은 이름, 동네, 키뿐이라 후보 값은 항상 검색 결과에서 온다.
      places.results = [place(1, { name: '진짜 이름' })];
      const store = await service.createFromNaver(OWNER, {
        ...input(),
        name: '가짜 이름',
      });
      expect(store.name).toBe('진짜 이름');
    });

    it('rejects a place already published by another account with reason PLACE_TAKEN', async () => {
      repo.stores.push(
        makeStore({
          ownerId: OTHER,
          status: 'PUBLISHED',
          name: '먼저 공개한 가게',
          naverPlaceKey: place(1).placeKey,
        }),
      );
      const err = (await service
        .createFromNaver(OWNER, input())
        .catch((e: unknown) => e)) as AppError;
      expect(err).toMatchObject({
        code: 'CONFLICT',
        message: '이미 Cora에 등록된 가게예요.',
        details: { reason: 'PLACE_TAKEN' },
      });
      // 누가 가졌는지 알려 주지 않는다.
      expect(JSON.stringify(err.details)).not.toContain('먼저 공개한 가게');
      expect(repo.stores.filter((s) => s.ownerId === OWNER)).toHaveLength(0);
    });

    it('allows a place that only another draft holds', async () => {
      repo.stores.push(
        makeStore({ ownerId: OTHER, naverPlaceKey: place(1).placeKey }),
      );
      const store = await service.createFromNaver(OWNER, input());
      expect(store.name).toBe('한그릇 라멘');
    });

    it('does not overwrite an already published store', async () => {
      repo.stores.push(makeStore({ status: 'PUBLISHED', name: '공개 가게' }));
      const err = await service
        .createFromNaver(OWNER, input())
        .catch((e: unknown) => e as AppError);
      expect(err).toMatchObject({
        code: 'CONFLICT',
        message: '이미 공개한 가게는 다시 만들 수 없어요.',
      });
      expect(repo.stores[0].name).toBe('공개 가게');
      expect(places.calls).toHaveLength(0);
    });

    it('turns a lost race with a publish into a 409 and keeps the store', async () => {
      const published = makeStore({ status: 'PUBLISHED', name: '공개 가게' });
      jest.spyOn(repo, 'findActiveByOwnerId').mockResolvedValueOnce(null);
      repo.stores.push(published);
      expect(await codeOf(service.createFromNaver(OWNER, input()))).toBe(
        'CONFLICT',
      );
      expect(published.name).toBe('공개 가게');
    });

    it('overwrites a draft made earlier from links', async () => {
      await service.analyze(OWNER, LINKS);
      const store = await service.createFromNaver(OWNER, input());
      expect(repo.stores).toHaveLength(1);
      expect(store.sourceLinks.map((l) => l.kind)).toEqual(['NAVER_MAP']);
      expect(store.tags).toEqual([]);
      expect(store.signatureMenu).toBeNull();
    });

    it('turns PlaceSearchError into a generic naver connection error', async () => {
      places.failWith = new PlaceSearchError();
      expect(
        await service.createFromNaver(OWNER, input()).catch((e: unknown) => e),
      ).toMatchObject({
        code: 'INTERNAL',
        message: '네이버에 연결하지 못했어요.',
      });
      expect(repo.stores).toHaveLength(0);
    });

    it('passes the daily budget error through as RATE_LIMITED', async () => {
      places.failWith = new AppError('RATE_LIMITED', '오늘은 더 할 수 없어요.');
      expect(await codeOf(service.createFromNaver(OWNER, input()))).toBe(
        'RATE_LIMITED',
      );
    });

    it('rejects non-store roles', async () => {
      users.role = 'CREATOR';
      expect(await codeOf(service.createFromNaver(OWNER, input()))).toBe(
        'FORBIDDEN',
      );
      expect(places.calls).toHaveLength(0);
    });

    it('limits creations to ten a minute per user, counted apart from searches', async () => {
      for (let i = 0; i < 10; i++) {
        await service.searchNaver(OWNER, { name: '한그릇' });
      }
      // 찾기를 한도까지 써도 고른 뒤 만들기는 막히지 않는다.
      await service.createFromNaver(OWNER, input());
      for (let i = 0; i < 9; i++) {
        await service.createFromNaver(OWNER, input()).catch(() => undefined);
      }
      expect(await codeOf(service.createFromNaver(OWNER, input()))).toBe(
        'RATE_LIMITED',
      );
    });
  });

  describe('clearing naver data', () => {
    it('clears naver data when the store is re-created from links or manually', async () => {
      places.results = [place(1, { telephone: '0212345678' })];
      await service.createFromNaver(OWNER, {
        name: '한그릇 라멘',
        placeKey: place(1).placeKey,
      });
      await service.analyze(OWNER, LINKS);
      expect(repo.stores[0]).toMatchObject({
        address: null,
        latitude: null,
        longitude: null,
        placePhone: null,
        naverPlaceKey: null,
        naverFilledFields: [],
      });

      await service.createFromNaver(OWNER, {
        name: '한그릇 라멘',
        placeKey: place(1).placeKey,
      });
      const manual = await service.createManually(OWNER, { name: '직접 입력' });
      expect(manual).toMatchObject({ address: null, naverFilledFields: [] });
      expect(repo.stores[0]).toMatchObject({
        latitude: null,
        longitude: null,
        placePhone: null,
        naverPlaceKey: null,
      });
    });
  });

  describe('editing a naver store', () => {
    beforeEach(async () => {
      places.results = [place(1, { telephone: '0212345678' }), place(2)];
      await service.createFromNaver(OWNER, {
        name: '한그릇 라멘',
        placeKey: place(1).placeKey,
      });
    });

    it('drops the marker of each edited field', async () => {
      const store = await service.update(OWNER, {
        name: '새 이름',
        neighborhood: '합정동',
      });
      expect(store.naverFilledFields).toEqual([
        'category',
        'industry',
        'address',
      ]);
    });

    it('keeps the markers when other fields are edited', async () => {
      const store = await service.update(OWNER, { hours: '11시' });
      expect(store.naverFilledFields).toEqual([
        'name',
        'category',
        'industry',
        'address',
        'region',
      ]);
    });

    it('drops naver markers and coordinates when the address is edited', async () => {
      const store = await service.update(OWNER, {
        address: '  서울 마포구 1  ',
      });
      expect(store.address).toBe('서울 마포구 1');
      expect(store.naverFilledFields).not.toContain('address');
      expect(repo.stores[0]).toMatchObject({ latitude: null, longitude: null });
      // 장소 키는 가게가 어느 네이버 장소인지를 말하므로 남는다.
      expect(repo.stores[0].naverPlaceKey).toBe(place(1).placeKey);
    });

    it('clears coordinates and place phone when the owner edits the address', async () => {
      expect(repo.stores[0]).toMatchObject({
        latitude: 37.5446,
        longitude: 127.0557,
        placePhone: '0212345678',
      });
      await service.update(OWNER, { address: '서울 마포구 양화로 1' });
      expect(repo.stores[0]).toMatchObject({
        latitude: null,
        longitude: null,
        placePhone: null,
      });
    });

    it('clears the address with a blank value', async () => {
      const store = await service.update(OWNER, { address: '   ' });
      expect(store.address).toBeNull();
      expect(repo.stores[0]).toMatchObject({
        latitude: null,
        longitude: null,
        placePhone: null,
      });
    });

    it('keeps the coordinates when the address is not edited', async () => {
      await service.update(OWNER, { name: '새 이름' });
      expect(repo.stores[0]).toMatchObject({
        latitude: 37.5446,
        placePhone: '0212345678',
      });
    });
  });
  describe('trial info', () => {
    beforeEach(async () => {
      await service.analyze(OWNER, LINKS);
    });

    it('saves the contract info and snoozes the compare banner for 7 days', async () => {
      clock.set(new Date('2026-11-13T03:00:00.000Z'));
      const saved = await service.putTrialInfo(OWNER, {
        monthlyFee: 300000,
        endsOn: '2026-12-10',
        postCount: 12,
      });
      expect(saved.trialInfo).toEqual({
        monthlyFee: 300000,
        endsOn: '2026-12-10',
        postCount: 12,
      });
      expect(saved.trialBanner).toBe('COMPARE');
      await service.snoozeTrialCompare(OWNER);
      expect((await service.getMine(OWNER)).trialBanner).toBeNull();
      clock.advance(7 * 24 * 60 * 60 * 1000);
      expect((await service.getMine(OWNER)).trialBanner).toBe('COMPARE');
    });

    it('clears the info and needs the STORE role', async () => {
      await service.putTrialInfo(OWNER, {
        monthlyFee: 1,
        endsOn: '2027-01-01',
        postCount: 1,
      });
      await service.deleteTrialInfo(OWNER);
      expect((await service.getMine(OWNER)).trialInfo).toBeNull();
      users.role = 'CREATOR';
      expect(await codeOf(service.snoozeTrialCompare(OWNER))).toBe('FORBIDDEN');
    });
  });

  describe('getMine and requireMyStore', () => {
    it('fills the slug of an older store on read', async () => {
      repo.stores.push(makeStore({ name: '한그릇 라멘', slug: null }));
      const store = await service.getMine(OWNER);
      expect(store.slug).toBe('hangeureut-ramen');
    });

    it('returns 404 when there is no store', async () => {
      expect(await codeOf(service.getMine(OWNER))).toBe('NOT_FOUND');
      expect(await codeOf(service.requireMyStore(OWNER))).toBe('NOT_FOUND');
    });

    it('ignores a soft-deleted store', async () => {
      repo.stores.push(makeStore({ deletedAt: new Date() }));
      expect(await codeOf(service.requireMyStore(OWNER))).toBe('NOT_FOUND');
    });
  });

  describe('update', () => {
    beforeEach(async () => {
      await service.analyze(OWNER, LINKS);
    });

    it('trims text, turns blank into null and leaves missing fields alone', async () => {
      const saved = await service.update(OWNER, {
        name: '  새 이름  ',
        hours: '   ',
        seats: '',
        intro: ' 소개 ',
      });
      expect(saved).toMatchObject({
        name: '새 이름',
        hours: null,
        seats: null,
        intro: '소개',
        signatureMenu: '돈코츠 라멘 11,000원',
      });
    });

    it('keeps the slug when the name changes', async () => {
      const before = (await service.getMine(OWNER)).slug;
      const saved = await service.update(OWNER, { name: '다른 이름' });
      expect(saved.name).toBe('다른 이름');
      expect(saved.slug).toBe(before);
    });

    it('saves tags, customer phrases and the recruit line', async () => {
      const saved = await service.update(OWNER, {
        tags: ['국물'],
        customerPhrases: ['맛있어요'],
        recruitLine: ' 사진 잘 찍어 주세요 ',
      });
      expect(saved).toMatchObject({
        tags: ['국물'],
        customerPhrases: ['맛있어요'],
        recruitLine: '사진 잘 찍어 주세요',
      });
    });

    it('checks the cover photo path belongs to the caller', async () => {
      const other = `stores/${OTHER}/33333333-3333-4333-8333-333333333333.jpg`;
      expect(
        await codeOf(service.update(OWNER, { coverPhotoPath: other })),
      ).toBe('FORBIDDEN');
      expect(
        await codeOf(service.update(OWNER, { coverPhotoPath: 'stores/x.jpg' })),
      ).toBe('FORBIDDEN');
      const saved = await service.update(OWNER, { coverPhotoPath: COVER });
      expect(saved.coverPhotoUrl).toBe(
        `https://fake-storage.test/public/${COVER}`,
      );
    });

    it('requires the STORE role', async () => {
      users.role = 'BRAND';
      expect(await codeOf(service.update(OWNER, { name: 'x' }))).toBe(
        'FORBIDDEN',
      );
    });
  });

  describe('onboarding step', () => {
    it('only moves forward and returns the current store otherwise', async () => {
      await service.analyze(OWNER, LINKS);
      expect(
        (await service.advanceOnboarding(OWNER, 'DRAFTS')).onboardingStep,
      ).toBe('DRAFTS');
      expect(
        (await service.advanceOnboarding(OWNER, 'TERMS')).onboardingStep,
      ).toBe('TERMS');
      // 같은 단계와 앞 단계는 바꾸지 않는다.
      expect(
        (await service.advanceOnboarding(OWNER, 'TERMS')).onboardingStep,
      ).toBe('TERMS');
      expect(
        (await service.advanceOnboarding(OWNER, 'DRAFTS')).onboardingStep,
      ).toBe('TERMS');
    });

    it('returns 404 without a store', async () => {
      expect(await codeOf(service.advanceOnboarding(OWNER, 'DRAFTS'))).toBe(
        'NOT_FOUND',
      );
    });
  });

  describe('default terms', () => {
    beforeEach(async () => {
      await service.analyze(OWNER, LINKS);
    });

    it('rejects per-view default terms on a TikTok format while the platform is closed', async () => {
      await expect(
        service.setDefaultTerms(OWNER, {
          format: 'TIKTOK_VIDEO',
          reward: { perView: {} },
        }),
      ).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
        message: '아직 조회수 수당을 쓸 수 없는 형식이에요.',
      });
      // 조회수 수당이 없는 기본 조건은 닫힌 플랫폼이어도 저장된다.
      const saved = await service.setDefaultTerms(OWNER, {
        format: 'TIKTOK_VIDEO',
        reward: { voucher: {} },
      });
      expect(saved.defaultTerms?.format).toBe('TIKTOK_VIDEO');
    });

    it('saves the default terms as three reward elements', async () => {
      const saved = await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { voucher: {}, perView: {} },
      });
      expect(saved.defaultTerms).toEqual({
        format: 'REELS',
        pieces: 1,
        voucherName: '식사권',
        voucherValue: 40000,
        voucherPeople: 2,
        fixedCash: 0,
        viewRatePerThousand: 2000,
        perViewCap: 60000,
        usageRights: 'STORE_REPOST_3M',
        countUnit: 'VIEW',
        maxCashBurden: 60000,
        settlementMethod: 'PER_VIEW',
      });
      // 보상에 넣지 않은 요소는 비운다.
      const perView = await service.setDefaultTerms(OWNER, {
        format: 'SHORTS',
        reward: { perView: { ratePerThousand: 3000, cap: 100000 } },
        usageRights: 'STORE_REPOST_6M',
      });
      expect(perView.defaultTerms).toMatchObject({
        voucherName: null,
        voucherValue: null,
        voucherPeople: null,
        viewRatePerThousand: 3000,
        perViewCap: 100000,
        usageRights: 'STORE_REPOST_6M',
        countUnit: 'VIEW',
        maxCashBurden: 100000,
      });
    });

    it('fills 2000 won per thousand and a 60000 cap when view pay is on without values', async () => {
      const saved = await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { perView: {} },
      });
      expect(saved.defaultTerms).toMatchObject({
        viewRatePerThousand: 2000,
        perViewCap: 60000,
      });
    });

    it('returns the maximum cash burden with the default terms', async () => {
      const both = await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { voucher: {}, perView: { cap: 80000 } },
      });
      expect(both.defaultTerms?.maxCashBurden).toBe(80000);
      const voucherOnly = await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { voucher: {} },
      });
      expect(voucherOnly.defaultTerms).toMatchObject({
        countUnit: 'VIEW',
        maxCashBurden: 0,
        settlementMethod: 'NONE',
      });
    });

    it('rejects a rate and fixed cash outside the allowed range', async () => {
      expect(
        await codeOf(
          service.setDefaultTerms(OWNER, {
            format: 'REELS',
            reward: { perView: { ratePerThousand: 10000 } },
          }),
        ),
      ).toBe('VALIDATION_FAILED');
      expect(
        await codeOf(
          service.setDefaultTerms(OWNER, {
            format: 'REELS',
            reward: { voucher: {}, fixedCash: 35000 },
          }),
        ),
      ).toBe('VALIDATION_FAILED');
    });

    it('rejects a blog with a click rate outside the click range', async () => {
      expect(
        await codeOf(
          service.setDefaultTerms(OWNER, {
            format: 'BLOG',
            reward: { voucher: {}, perView: { ratePerThousand: 2000 } },
          }),
        ),
      ).toBe('VALIDATION_FAILED');
    });

    it('accepts a blog with click pay at the default click rate', async () => {
      const saved = await service.setDefaultTerms(OWNER, {
        format: 'BLOG',
        reward: { voucher: {}, perView: {} },
      });
      expect(saved.defaultTerms).toMatchObject({
        format: 'BLOG',
        viewRatePerThousand: 200,
        perViewCap: 60000,
      });
    });

    it('is allowed on a published store too', async () => {
      await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { voucher: {} },
      });
      await service.publish(OWNER);
      const saved = await service.setDefaultTerms(OWNER, {
        format: 'SHORTS',
        reward: { perView: {} },
      });
      expect(saved.status).toBe('PUBLISHED');
      expect(saved.defaultTerms?.settlementMethod).toBe('PER_VIEW');
    });
  });

  describe('publish', () => {
    it('rejects publishing without a name', async () => {
      link.failWith = new StoreLinkAnalysisError();
      await service.analyze(OWNER, LINKS);
      await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { voucher: {} },
      });
      await service.update(OWNER, { regionSido: '서울특별시' });
      expect(await codeOf(service.publish(OWNER))).toBe('CONFLICT');
    });

    it('rejects publishing without default terms', async () => {
      await service.analyze(OWNER, LINKS);
      expect(await codeOf(service.publish(OWNER))).toBe('CONFLICT');
    });

    it('rejects publishing without a region', async () => {
      link.result.store.regionSido = null;
      await service.analyze(OWNER, LINKS);
      await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { voucher: {} },
      });
      expect(await codeOf(service.publish(OWNER))).toBe('CONFLICT');
      await service.update(OWNER, { regionSido: '서울특별시' });
      expect((await service.publish(OWNER)).status).toBe('PUBLISHED');
    });

    it('maps a PlaceTakenError at publish to PLACE_TAKEN', async () => {
      await service.createFromNaver(OWNER, {
        name: '한그릇 라멘',
        placeKey: place(1).placeKey,
      });
      await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { voucher: {} },
      });
      // 찾을 때는 비어 있었는데 공개하기 전에 다른 계정이 먼저 공개한 경우.
      repo.stores.push(
        makeStore({
          ownerId: OTHER,
          status: 'PUBLISHED',
          naverPlaceKey: place(1).placeKey,
        }),
      );
      const err = await service.publish(OWNER).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({
        code: 'CONFLICT',
        message: '이미 Cora에 등록된 가게예요.',
        details: { reason: 'PLACE_TAKEN' },
      });
      expect(repo.stores[0].status).toBe('DRAFT');
    });

    it('lets other publish errors bubble up', async () => {
      await service.analyze(OWNER, LINKS);
      await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { voucher: {} },
      });
      jest.spyOn(repo, 'publish').mockRejectedValueOnce(new Error('boom'));
      await expect(service.publish(OWNER)).rejects.toThrow('boom');
    });

    it('publishes with the clock time and does nothing the second time', async () => {
      await service.analyze(OWNER, LINKS);
      await service.setDefaultTerms(OWNER, {
        format: 'REELS',
        reward: { voucher: {} },
      });
      const first = await service.publish(OWNER);
      expect(first).toMatchObject({
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
      });
      const publishedAt = repo.stores[0].publishedAt;
      expect(publishedAt).toEqual(clock.now());
      clock.advance(60_000);
      await service.publish(OWNER);
      expect(repo.stores[0].publishedAt).toEqual(publishedAt);
    });
  });

  describe('public reads', () => {
    it('shows the address on the public detail but never coordinates or the place key', async () => {
      const store = makeStore({
        ownerId: OWNER,
        status: 'PUBLISHED',
        name: '한그릇 라멘',
        address: '서울 성동구 성수이로 1',
        latitude: 37.5,
        longitude: 127.0,
        naverPlaceKey: place(1).placeKey,
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
      });
      repo.stores.push(store);
      const detail = await service.getPublished(OTHER, store.id);
      expect(detail.address).toBe('서울 성동구 성수이로 1');
      for (const key of ['latitude', 'longitude', 'naverPlaceKey']) {
        expect(detail).not.toHaveProperty(key);
      }
    });

    it('treats a malformed id as not found', async () => {
      expect(await codeOf(service.getPublished(OTHER, 'not-a-uuid'))).toBe(
        'NOT_FOUND',
      );
      expect(await codeOf(service.requirePublished('not-a-uuid'))).toBe(
        'NOT_FOUND',
      );
    });

    it('hides a store of an avoided industry from the list and returns 404 for its detail', async () => {
      const hidden = makeStore({
        ownerId: OWNER,
        status: 'PUBLISHED',
        name: '술집',
        industry: 'ALCOHOL',
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
      });
      const shown = makeStore({
        ownerId: randomUUID(),
        status: 'PUBLISHED',
        name: '카페',
        industry: 'FOOD_CAFE',
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
      });
      repo.stores.push(hidden, shown);
      visibility.hiddenIndustries.add('ALCOHOL');
      const list = await service.listPublished(OTHER);
      expect(list.map((s) => s.id)).toEqual([shown.id]);
      expect(await codeOf(service.getPublished(OTHER, hidden.id))).toBe(
        'NOT_FOUND',
      );
    });

    it('orders published stores by recency only for a nationwide creator', async () => {
      const at = (day: number) => new Date(Date.UTC(2026, 10, day));
      const seoul = makeStore({
        ownerId: randomUUID(),
        status: 'PUBLISHED',
        name: '서울 가게',
        regionSido: '서울특별시',
        regionSigungu: '마포구',
        publishedAt: at(1),
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
      });
      const busan = makeStore({
        ownerId: randomUUID(),
        status: 'PUBLISHED',
        name: '부산 가게',
        regionSido: '부산광역시',
        regionSigungu: '해운대구',
        publishedAt: at(3),
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
      });
      const jeju = makeStore({
        ownerId: randomUUID(),
        status: 'PUBLISHED',
        name: '제주 가게',
        regionSido: '제주특별자치도',
        regionSigungu: null,
        publishedAt: at(2),
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
      });
      repo.stores.push(seoul, busan, jeju);
      creators.summary = {
        regionSido: null,
        regionSigungu: null,
        nationwide: true,
      } as CreatorSummaryModel;
      const nationwideList = await service.listPublished(OTHER);
      // 모두 같은 묶음이라 최근 공개 순 그대로다.
      expect(nationwideList.map((s) => s.id)).toEqual([
        busan.id,
        jeju.id,
        seoul.id,
      ]);
      // 같은 구·군이 있으면 전국보다 앞선다.
      creators.summary = {
        regionSido: '서울특별시',
        regionSigungu: '마포구',
        nationwide: false,
      } as CreatorSummaryModel;
      expect((await service.listPublished(OTHER)).map((s) => s.id)).toEqual([
        seoul.id,
        busan.id,
        jeju.id,
      ]);
      // 프로필이 없으면 지역을 모르니 모두 같은 묶음이다.
      creators.summary = null;
      expect((await service.listPublished(OTHER)).map((s) => s.id)).toEqual([
        busan.id,
        jeju.id,
        seoul.id,
      ]);
    });

    it("reads the viewer's live application status onto the detail", async () => {
      const published = makeStore({
        ownerId: OWNER,
        status: 'PUBLISHED',
        name: '한그릇 라멘',
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
      });
      repo.stores.push(published);
      expect(
        (await service.getPublished(OTHER, published.id)).myApplicationStatus,
      ).toBe('NONE');
      repo.applications.push({
        storeId: published.id,
        creatorId: OTHER,
        status: 'APPLIED',
      });
      expect(
        (await service.getPublished(OTHER, published.id)).myApplicationStatus,
      ).toBe('APPLIED');
      repo.applications[0].status = 'OFFERED';
      expect(
        (await service.getPublished(OTHER, published.id)).myApplicationStatus,
      ).toBe('OFFERED');
      // 다른 사람의 지원은 보이지 않는다.
      expect(
        (await service.getPublished(OWNER, published.id)).myApplicationStatus,
      ).toBe('NONE');
    });

    it('reads my open offer onto the detail and says whose turn it is', async () => {
      const published = makeStore({
        ownerId: OWNER,
        status: 'PUBLISHED',
        name: '한그릇 라멘',
        defaultFormat: 'REELS',
      });
      repo.stores.push(published);
      expect(
        (await service.getPublished(OTHER, published.id)).myOpenOffer,
      ).toBeNull();
      const offerId = randomUUID();
      repo.openOffers.push({
        storeId: published.id,
        creatorId: OTHER,
        id: offerId,
        latestVersion: 2,
        status: 'SENT',
        turn: 'CREATOR',
      });
      expect(
        (await service.getPublished(OTHER, published.id)).myOpenOffer,
      ).toEqual({ id: offerId, latestVersion: 2, myTurn: true });
      repo.openOffers[0].turn = 'STORE';
      expect(
        (await service.getPublished(OTHER, published.id)).myOpenOffer,
      ).toEqual({ id: offerId, latestVersion: 2, myTurn: false });
      // 수락된 오퍼는 열려 있어도 내가 새 판본을 낼 차례가 아니다.
      repo.openOffers[0].status = 'ACCEPTED';
      repo.openOffers[0].turn = 'CREATOR';
      expect(
        (await service.getPublished(OTHER, published.id)).myOpenOffer?.myTurn,
      ).toBe(false);
      // 다른 사람의 오퍼는 보이지 않는다.
      expect(
        (await service.getPublished(OWNER, published.id)).myOpenOffer,
      ).toBeNull();
    });

    it('hides drafts and soft-deleted stores', async () => {
      const draft = makeStore({ ownerId: OTHER });
      repo.stores.push(draft);
      expect(await codeOf(service.getPublished(OTHER, draft.id))).toBe(
        'NOT_FOUND',
      );
      expect(await codeOf(service.requirePublished(draft.id))).toBe(
        'NOT_FOUND',
      );
    });
  });
});
