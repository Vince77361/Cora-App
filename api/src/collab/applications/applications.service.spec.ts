import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { Application, Store, UserRole } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeVisibility } from '../../../test/support/fake-visibility';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { AppError } from '../../core/common/errors/app-error';
import { CreatorsService } from '../../accounts/creators/creators.service';
import type { CreatorCardSource } from '../../accounts/creators/dto/creator-card-source';
import type {
  CreatorProfileModel,
  CreatorSummaryModel,
} from '../../accounts/creators/dto/creator-profile.model';
import {
  NotifyInput,
  NotificationsService,
} from '../../core/notifications/notifications.service';
import type { StoreCardSource } from '../../accounts/stores/dto/store-card-source';
import type { StoreSummaryModel } from '../../accounts/stores/dto/store-public.model';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { ApplicationsRepository } from './applications.repository';
import { ApplicationsService } from './applications.service';

const OWNER = '11111111-1111-4111-8111-111111111111';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const CREATOR_B = '33333333-3333-4333-8333-333333333333';
const CREATOR_C = '44444444-4444-4444-8444-444444444444';

// 서비스 규칙만 보려고 메모리에 저장하는 손 구현. 조건부 갱신(SQL)과 유니크 인덱스는 e2e가 확인한다.
class FakeApplicationsRepository extends ApplicationsRepository {
  readonly rows: Application[] = [];
  // 사장님이 하트를 보낸 크리에이터. 결정 저장소의 읽기를 대신한다.
  readonly hearts = new Set<string>();
  // 사장님(ownerId)이 이미 하트·저장·넘긴 크리에이터. 결정 저장소의 읽기를 대신한다.
  readonly decided = new Map<string, Set<string>>();
  seq = 0;

  constructor() {
    super(null as never);
  }

  private live(storeId: string, creatorId: string): Application | undefined {
    return this.rows.find(
      (r) =>
        r.storeId === storeId &&
        r.creatorId === creatorId &&
        !r.deletedAt &&
        (r.status === 'APPLIED' || r.status === 'OFFERED'),
    );
  }

  findLive(storeId: string, creatorId: string): Promise<Application | null> {
    return Promise.resolve(this.live(storeId, creatorId) ?? null);
  }

  create(
    storeId: string,
    creatorId: string,
    pitch: string | null = null,
  ): Promise<Application | null> {
    if (this.live(storeId, creatorId)) return Promise.resolve(null);
    this.seq += 1;
    const row: Application = {
      id: randomUUID(),
      storeId,
      creatorId,
      status: 'APPLIED',
      pitch,
      skippedFromPicksAt: null,
      createdAt: new Date(Date.UTC(2026, 10, 11, 0, 0, this.seq)),
      updatedAt: new Date(),
      deletedAt: null,
    };
    this.rows.push(row);
    return Promise.resolve(row);
  }

  hasStoreHeart(_ownerId: string, creatorId: string): Promise<boolean> {
    return Promise.resolve(this.hearts.has(creatorId));
  }

  listDecidedCreatorIds(ownerId: string): Promise<Set<string>> {
    return Promise.resolve(new Set(this.decided.get(ownerId) ?? []));
  }

  cancelApplied(storeId: string, creatorId: string): Promise<boolean> {
    const row = this.live(storeId, creatorId);
    if (row?.status !== 'APPLIED') return Promise.resolve(false);
    row.status = 'CANCELLED';
    return Promise.resolve(true);
  }

  listApplied(storeId: string): Promise<Application[]> {
    return Promise.resolve(
      this.rows
        .filter(
          (r) =>
            r.storeId === storeId && r.status === 'APPLIED' && !r.deletedAt,
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
    );
  }

  listLiveCreatorIds(storeId: string): Promise<Set<string>> {
    return Promise.resolve(
      new Set(
        this.rows
          .filter(
            (r) =>
              r.storeId === storeId &&
              !r.deletedAt &&
              (r.status === 'APPLIED' || r.status === 'OFFERED'),
          )
          .map((r) => r.creatorId),
      ),
    );
  }

  markOffered(storeId: string, creatorId: string): Promise<string | null> {
    const row = this.live(storeId, creatorId);
    if (row?.status !== 'APPLIED') return Promise.resolve(null);
    row.status = 'OFFERED';
    return Promise.resolve(row.id);
  }

  closeOffered(applicationId: string): Promise<void> {
    const row = this.rows.find((r) => r.id === applicationId);
    if (row?.status === 'OFFERED') row.status = 'CLOSED';
    return Promise.resolve();
  }

  reopenOffered(applicationId: string): Promise<void> {
    const row = this.rows.find((r) => r.id === applicationId);
    if (row?.status === 'OFFERED') row.status = 'APPLIED';
    return Promise.resolve();
  }

  listLiveByCreator(creatorId: string): Promise<Application[]> {
    return Promise.resolve(
      this.rows
        .filter(
          (r) =>
            r.creatorId === creatorId &&
            !r.deletedAt &&
            (r.status === 'APPLIED' || r.status === 'OFFERED'),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
    );
  }

  countApplied(storeId: string): Promise<number> {
    return Promise.resolve(
      this.rows.filter((r) => r.storeId === storeId && r.status === 'APPLIED')
        .length,
    );
  }
}

// 마친 협업 수만 손으로 정해 준다.
class FakeCollaborations extends CollaborationsRepository {
  readonly finished = new Map<string, number>();

  constructor() {
    super(null as never, null as never);
  }

  // 끝나지 않은 협업이 있는 크리에이터(가게 주인이 맡긴 것).
  readonly open = new Set<string>();

  countByCreators(creatorIds: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    for (const id of creatorIds) {
      const n = this.finished.get(id);
      if (n) map.set(id, n);
    }
    return Promise.resolve(map);
  }

  listOpenCreatorIds(
    _commissionerId: string,
    creatorIds: string[],
  ): Promise<Set<string>> {
    return Promise.resolve(
      new Set(creatorIds.filter((id) => this.open.has(id))),
    );
  }
}

class FakeUsersService extends UsersService {
  role: UserRole | null = 'CREATOR';

  constructor() {
    super(null as never);
  }

  getRole(): Promise<UserRole | null> {
    return Promise.resolve(this.role);
  }
}

class FakeStoresService extends StoresService {
  store: Store | null = null;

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
      null as never,
      null as never,
      null as never,
    );
  }

  requirePublished(): Promise<Store> {
    if (!this.store) throw new AppError('NOT_FOUND', '가게를 찾을 수 없어요.');
    return Promise.resolve(this.store);
  }

  requireMyStore(): Promise<Store> {
    if (!this.store)
      throw new AppError('NOT_FOUND', '가게를 먼저 만들어 주세요.');
    return Promise.resolve(this.store);
  }

  // 지금 공개되어 이 크리에이터에게 보이는 가게. 공개·피하는 업종 판단은 가게 서비스의 일이라 여기서는 손으로 정한다.
  readonly visibleCards = new Map<
    string,
    { name: string; coverPhotoUrl: string | null }
  >();
  readonly cardRequests: string[][] = [];

  findPublishedCards(ids: string[]): Promise<StoreCardSource[]> {
    this.cardRequests.push(ids);
    return Promise.resolve(
      ids.flatMap((id) => {
        const card = this.visibleCards.get(id);
        if (!card) return [];
        return [
          {
            ownerId: OWNER,
            summary: { id, ...card } as StoreSummaryModel,
            intro: null,
            recruitLine: null,
            publishedAt: null,
          },
        ];
      }),
    );
  }
}

class FakeCreatorsService extends CreatorsService {
  readonly profiles = new Map<string, CreatorProfileModel>();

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

  add(
    userId: string,
    regionSido: string,
    regionSigungu: string | null,
    contentFocus: string | null = null,
  ): void {
    this.profiles.set(userId, {
      userId,
      displayName: `활동 ${userId.slice(0, 1)}`,
      contentFocus,
      photoUrl: null,
      regionSido,
      regionSigungu,
      nationwide: false,
      bio: null,
      naverBlogId: null,
      instagramHandle: null,
      instagramConnected: false,
      followers: null,
      cardHeadline: null,
      cardPhotoUrl: null,
      customTags: [],
      principleTags: [],
      availableFrom: null,
      feeBand: null,
    });
  }

  getSummary(userId: string): Promise<CreatorSummaryModel | null> {
    return Promise.resolve(this.profiles.get(userId) ?? null);
  }

  getSummaries(userIds: string[]): Promise<Map<string, CreatorSummaryModel>> {
    return Promise.resolve(
      new Map(
        userIds.flatMap((id) => {
          const profile = this.profiles.get(id);
          return profile ? [[id, profile] as const] : [];
        }),
      ),
    );
  }

  // 전체 둘러보기 풀. 대표 게시물 한 줄(headline)과 가입 시각만 손으로 정한다.
  readonly cards = new Map<
    string,
    { posts: number; headline: string | null; joinedAt: Date }
  >();

  addCard(
    userId: string,
    opts: {
      posts?: number;
      headline?: string | null;
      joinedMinute?: number;
    } = {},
  ): void {
    this.cards.set(userId, {
      posts: opts.posts ?? 1,
      headline: opts.headline ?? null,
      joinedAt: new Date(Date.UTC(2026, 9, 1, 0, opts.joinedMinute ?? 0)),
    });
  }

  listCardSources(): Promise<CreatorCardSource[]> {
    return Promise.resolve(
      [...this.cards].map(([userId, card]) => ({
        userId,
        displayName: this.profiles.get(userId)?.displayName ?? '',
        instagramHandle: null,
        headline: card.headline,
        photoUrl: null,
        customTags: [],
        posts: Array.from({ length: card.posts }, (_, i) => ({
          id: `${userId}-${i}`,
          position: i + 1,
          source: 'GALLERY' as const,
          kind: 'PHOTO' as const,
          photoUrl: 'https://img.test/p.jpg',
          mediaUrl: 'https://img.test/p.jpg',
          videoUrl: null,
          durationSec: null,
          caption: i === 0 ? card.headline : null,
          instagramMediaId: null,
          hidden: false,
          underReview: false,
        })),
        joinedAt: card.joinedAt,
      })),
    );
  }

  getActor(userId: string): ReturnType<CreatorsService['getActor']> {
    const profile = this.profiles.get(userId);
    return Promise.resolve(
      profile
        ? {
            userId,
            name: profile.displayName,
            photoPath: `creators/${userId.slice(0, 1)}.jpg`,
          }
        : null,
    );
  }

  requireProfile(userId: string): Promise<CreatorProfileModel> {
    const profile = this.profiles.get(userId);
    if (!profile) {
      throw new AppError('CONFLICT', '크리에이터 프로필을 먼저 만들어 주세요.');
    }
    return Promise.resolve(profile);
  }
}

// 알림 서비스는 따로 시험한다. 여기서는 지원 서비스가 어떤 알림을 부르는지만 기록한다.
class FakeNotifications extends NotificationsService {
  readonly sent: NotifyInput[] = [];
  fail = false;
  // 이 종류의 알림만 실패시킨다(다른 알림은 그대로 남는지 보려고).
  failKind: string | null = null;

  constructor() {
    super(null as never, null as never, null as never);
  }

  notify(input: NotifyInput): Promise<void> {
    if (this.fail || input.kind === this.failKind) {
      return Promise.reject(new Error('notify down'));
    }
    this.sent.push(input);
    return Promise.resolve();
  }
}

function makeStore(over: Partial<Store> = {}): Store {
  const at = new Date('2026-11-11T03:00:00.000Z');
  return {
    id: randomUUID(),
    ownerId: OWNER,
    status: 'PUBLISHED',
    onboardingStep: 'DONE',
    name: '한그릇 라멘',
    category: null,
    industry: 'FOOD_CAFE',
    neighborhood: null,
    regionSido: '서울특별시',
    regionSigungu: '성동구',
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
    defaultFormat: 'REELS',
    defaultVoucherName: null,
    defaultVoucherValue: null,
    defaultVoucherPeople: null,
    defaultFixedCash: 0,
    defaultViewRatePerThousand: null,
    defaultPerViewCap: null,
    defaultUsageRights: 'STORE_REPOST_3M',
    publishedAt: at,
    reservationRequired: false,
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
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

describe('ApplicationsService', () => {
  let repo: FakeApplicationsRepository;
  let users: FakeUsersService;
  let stores: FakeStoresService;
  let creators: FakeCreatorsService;
  let push: FakeNotifications;
  let collaborations: FakeCollaborations;
  let clock: FakeClock;
  let visibility: FakeVisibility;
  let service: ApplicationsService;
  let store: Store;

  beforeEach(() => {
    repo = new FakeApplicationsRepository();
    users = new FakeUsersService();
    stores = new FakeStoresService();
    creators = new FakeCreatorsService();
    push = new FakeNotifications();
    collaborations = new FakeCollaborations();
    visibility = new FakeVisibility();
    clock = new FakeClock(new Date('2026-11-14T03:00:00.000Z'));
    service = new ApplicationsService(
      repo,
      users,
      stores,
      creators,
      push,
      collaborations,
      visibility,
      clock,
    );
    store = makeStore();
    stores.store = store;
    creators.add(CREATOR, '서울특별시', '성동구');
  });

  describe('live applicants', () => {
    it('lists applied and offered creators of a store but not cancelled ones', async () => {
      creators.add(CREATOR_B, '서울특별시', '성동구');
      creators.add(CREATOR_C, '서울특별시', '성동구');
      await service.apply(CREATOR, store.id);
      await service.apply(CREATOR_B, store.id);
      await service.apply(CREATOR_C, store.id);
      await repo.markOffered(store.id, CREATOR_B);
      await repo.cancelApplied(store.id, CREATOR_C);

      expect([...(await service.listLiveCreatorIds(store.id))].sort()).toEqual(
        [CREATOR, CREATOR_B].sort(),
      );
    });
  });

  describe('mutual interest with a store heart', () => {
    it('notifies both sides when the creator applies after the store sent a heart', async () => {
      repo.hearts.add(CREATOR);

      await service.apply(CREATOR, store.id);

      const mutual = push.sent.filter((n) => n.kind === 'MUTUAL_INTEREST');
      const key = `store-mutual:${store.id}:${CREATOR}`;
      expect(mutual).toEqual([
        {
          userId: OWNER,
          role: 'STORE',
          kind: 'MUTUAL_INTEREST',
          actor: {
            userId: CREATOR,
            name: '활동 2',
            photoPath: 'creators/2.jpg',
          },
          target: { kind: 'STORE_INTERESTS', id: null },
          dedupeKey: key,
        },
        {
          userId: CREATOR,
          role: 'CREATOR',
          kind: 'MUTUAL_INTEREST',
          actor: { userId: OWNER, name: '한그릇 라멘', photoPath: null },
          target: { kind: 'STORE_DETAIL', id: store.id },
          dedupeKey: key,
        },
      ]);
    });

    it('sends nothing when the heart is gone by the time the notification is sent', async () => {
      await service.apply(CREATOR, store.id);
      push.sent.length = 0;

      await service.notifyStoreMutual(store, CREATOR);

      expect(push.sent).toEqual([]);
    });

    it('does not send a mutual interest notification without a heart', async () => {
      await service.apply(CREATOR, store.id);

      expect(push.sent.map((n) => n.kind)).toEqual(['APPLICATION_RECEIVED']);
    });

    it('keeps the application when the notification fails', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      repo.hearts.add(CREATOR);
      push.failKind = 'MUTUAL_INTEREST';

      await expect(service.apply(CREATOR, store.id)).resolves.toMatchObject({
        status: 'APPLIED',
      });
      expect(repo.rows).toHaveLength(1);
      // 서로 관심 알림만 실패하고 지원 알림은 그대로 남는다. 실패는 삼키지 않고 경고로 남긴다(양쪽에 하나씩 보내므로 두 번).
      expect(push.sent.map((n) => n.kind)).toEqual(['APPLICATION_RECEIVED']);
      expect(warn).toHaveBeenCalledTimes(2);
    });
  });

  describe('apply', () => {
    it('returns 404 when the store industry is one the creator avoids', async () => {
      visibility.hiddenIndustries.add(store.industry);
      expect(await codeOf(service.apply(CREATOR, store.id))).toBe('NOT_FOUND');
      expect(repo.rows).toHaveLength(0);
    });

    it('creates an APPLIED application and notifies the store owner', async () => {
      const result = await service.apply(CREATOR, store.id);
      expect(result).toEqual({
        id: repo.rows[0].id,
        storeId: store.id,
        status: 'APPLIED',
      });
      expect(push.sent).toEqual([
        {
          userId: OWNER,
          role: 'STORE',
          kind: 'APPLICATION_RECEIVED',
          actor: {
            userId: CREATOR,
            name: '활동 2',
            photoPath: 'creators/2.jpg',
          },
          target: { kind: 'STORE_APPLICANTS', id: null },
          dedupeKey: `application-received:${result.id}`,
        },
      ]);
    });

    it('saves the trimmed pitch and lists it for the owner', async () => {
      await service.apply(CREATOR, store.id, {
        pitch: '  성수동 카페 릴스 30편  ',
      });
      expect(repo.rows[0].pitch).toBe('성수동 카페 릴스 30편');
      users.role = 'STORE';
      expect((await service.listApplicants(OWNER))[0].pitch).toBe(
        '성수동 카페 릴스 30편',
      );
    });

    it('stores a blank pitch as null', async () => {
      await service.apply(CREATOR, store.id, { pitch: '   ' });
      expect(repo.rows[0].pitch).toBeNull();
      users.role = 'STORE';
      expect((await service.listApplicants(OWNER))[0].pitch).toBeNull();
    });

    it('requires the CREATOR role before anything else', async () => {
      users.role = 'STORE';
      stores.store = null;
      expect(await codeOf(service.apply(CREATOR, store.id))).toBe('FORBIDDEN');
    });

    it('returns 404 when the store is not published', async () => {
      stores.store = null;
      expect(await codeOf(service.apply(CREATOR, store.id))).toBe('NOT_FOUND');
    });

    it('rejects applying to my own store before checking the profile', async () => {
      stores.store = makeStore({ ownerId: CREATOR });
      creators.profiles.clear();
      expect(await codeOf(service.apply(CREATOR, store.id))).toBe('CONFLICT');
      expect(repo.rows).toHaveLength(0);
    });

    it('requires a creator profile', async () => {
      creators.profiles.clear();
      expect(await codeOf(service.apply(CREATOR, store.id))).toBe('CONFLICT');
    });

    it('rejects a second live application, including an OFFERED one', async () => {
      await service.apply(CREATOR, store.id);
      expect(await codeOf(service.apply(CREATOR, store.id))).toBe('CONFLICT');
      await repo.markOffered(store.id, CREATOR);
      expect(await codeOf(service.apply(CREATOR, store.id))).toBe('CONFLICT');
      expect(repo.rows).toHaveLength(1);
    });

    it('turns a lost race on the unique index into a conflict', async () => {
      // 미리 읽을 때는 없었는데 만드는 순간 다른 요청이 먼저 만든 경우.
      jest.spyOn(repo, 'findLive').mockResolvedValue(null);
      await service.apply(CREATOR, store.id);
      expect(await codeOf(service.apply(CREATOR, store.id))).toBe('CONFLICT');
    });

    it('still succeeds when the push fails', async () => {
      jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      push.fail = true;
      const result = await service.apply(CREATOR, store.id);
      expect(result.status).toBe('APPLIED');
    });

    it('allows applying again after cancelling', async () => {
      await service.apply(CREATOR, store.id);
      await service.cancel(CREATOR, store.id);
      const again = await service.apply(CREATOR, store.id);
      expect(again.status).toBe('APPLIED');
      expect(repo.rows).toHaveLength(2);
    });
  });

  describe('cancel', () => {
    it('requires the CREATOR role', async () => {
      users.role = 'STORE';
      expect(await codeOf(service.cancel(CREATOR, store.id))).toBe('FORBIDDEN');
    });

    it('cancels an APPLIED application', async () => {
      await service.apply(CREATOR, store.id);
      await service.cancel(CREATOR, store.id);
      expect(repo.rows[0].status).toBe('CANCELLED');
    });

    it('refuses to cancel once an offer was sent', async () => {
      await service.apply(CREATOR, store.id);
      await repo.markOffered(store.id, CREATOR);
      expect(await codeOf(service.cancel(CREATOR, store.id))).toBe('CONFLICT');
      expect(repo.rows[0].status).toBe('OFFERED');
    });

    it('returns 404 with no live application or a non-uuid store id', async () => {
      expect(await codeOf(service.cancel(CREATOR, store.id))).toBe('NOT_FOUND');
      expect(await codeOf(service.cancel(CREATOR, 'not-a-uuid'))).toBe(
        'NOT_FOUND',
      );
    });
  });

  describe('listMine', () => {
    const at = (day: number) => new Date(Date.UTC(2026, 10, day));
    const seed = (
      storeId: string,
      status: Application['status'],
      createdAt: Date,
      over: Partial<Application> = {},
    ): Application => {
      const row: Application = {
        id: randomUUID(),
        storeId,
        creatorId: CREATOR,
        status,
        pitch: null,
        skippedFromPicksAt: null,
        createdAt,
        updatedAt: createdAt,
        deletedAt: null,
        ...over,
      };
      repo.rows.push(row);
      return row;
    };

    it('requires the CREATOR role', async () => {
      users.role = 'STORE';
      await expect(service.listMine(CREATOR)).rejects.toMatchObject({
        code: 'FORBIDDEN',
        message: '크리에이터 계정만 쓸 수 있어요.',
      });
    });

    it('lists live applications to visible stores, newest first', async () => {
      const [a, b, c, d, e] = Array.from({ length: 5 }, () => randomUUID());
      for (const id of [a, b, c, d, e]) {
        stores.visibleCards.set(id, {
          name: `가게 ${id.slice(0, 4)}`,
          coverPhotoUrl: `https://img.test/${id}.jpg`,
        });
      }
      const applied = seed(a, 'APPLIED', at(10));
      const offered = seed(b, 'OFFERED', at(12));
      seed(c, 'CANCELLED', at(13));
      seed(d, 'CLOSED', at(14));
      seed(e, 'APPLIED', at(15), { deletedAt: at(16) });
      seed(a, 'APPLIED', at(17), { creatorId: CREATOR_B });

      expect(await service.listMine(CREATOR)).toEqual([
        {
          applicationId: offered.id,
          storeId: b,
          storeName: `가게 ${b.slice(0, 4)}`,
          photoUrl: `https://img.test/${b}.jpg`,
          status: 'OFFERED',
          appliedAt: at(12).toISOString(),
        },
        {
          applicationId: applied.id,
          storeId: a,
          storeName: `가게 ${a.slice(0, 4)}`,
          photoUrl: `https://img.test/${a}.jpg`,
          status: 'APPLIED',
          appliedAt: at(10).toISOString(),
        },
      ]);
    });

    it('leaves out stores that are no longer published or visible to me', async () => {
      const shown = randomUUID();
      const hidden = randomUUID();
      stores.visibleCards.set(shown, {
        name: '보이는 가게',
        coverPhotoUrl: null,
      });
      seed(shown, 'APPLIED', at(10));
      seed(hidden, 'APPLIED', at(11));

      const rows = await service.listMine(CREATOR);
      expect(rows.map((row) => row.storeId)).toEqual([shown]);
      expect(stores.cardRequests).toEqual([[hidden, shown]]);
    });

    it('does not ask for store cards when nothing is live', async () => {
      expect(await service.listMine(CREATOR)).toEqual([]);
      expect(stores.cardRequests).toEqual([]);
    });
  });

  describe('listApplicants', () => {
    beforeEach(() => {
      users.role = 'STORE';
    });

    it('requires the STORE role', async () => {
      users.role = 'CREATOR';
      expect(await codeOf(service.listApplicants(OWNER))).toBe('FORBIDDEN');
    });

    it('returns 404 without a store', async () => {
      stores.store = null;
      expect(await codeOf(service.listApplicants(OWNER))).toBe('NOT_FOUND');
    });

    it('lists only APPLIED applicants', async () => {
      creators.add(CREATOR_B, '서울특별시', '성동구');
      await repo.create(store.id, CREATOR);
      await repo.create(store.id, CREATOR_B);
      await repo.markOffered(store.id, CREATOR_B);
      const list = await service.listApplicants(OWNER);
      expect(list.map((a) => a.creator.userId)).toEqual([CREATOR]);
    });

    it('leaves out applicants who avoid the store industry', async () => {
      creators.add(CREATOR_B, '서울특별시', '성동구');
      await repo.create(store.id, CREATOR);
      await repo.create(store.id, CREATOR_B);
      visibility.hiddenCreators.add(CREATOR_B);
      const list = await service.listApplicants(OWNER);
      expect(list.map((a) => a.creator.userId)).toEqual([CREATOR]);
    });

    it('lists applicants from the store district first', async () => {
      // 지원 순서: 다른 시·도, 같은 시·도 다른 구, 같은 구. 최근 지원이 위가 되도록 거꾸로 쌓인다.
      creators.profiles.clear();
      creators.add(CREATOR, '부산광역시', '해운대구');
      creators.add(CREATOR_B, '서울특별시', '강남구');
      creators.add(CREATOR_C, '서울특별시', '성동구');
      await repo.create(store.id, CREATOR_C);
      await repo.create(store.id, CREATOR);
      await repo.create(store.id, CREATOR_B);
      const list = await service.listApplicants(OWNER);
      expect(list.map((a) => a.creator.userId)).toEqual([
        CREATOR_C,
        CREATOR_B,
        CREATOR,
      ]);
    });

    it('keeps the newest first inside the same region group', async () => {
      creators.add(CREATOR_B, '서울특별시', '성동구');
      await repo.create(store.id, CREATOR);
      await repo.create(store.id, CREATOR_B);
      const list = await service.listApplicants(OWNER);
      expect(list.map((a) => a.creator.userId)).toEqual([CREATOR_B, CREATOR]);
      expect(list[0].applicationId).toBe(repo.rows[1].id);
      expect(list[0].appliedAt).toBe(repo.rows[1].createdAt.toISOString());
    });

    it('skips applicants whose profile was removed', async () => {
      await repo.create(store.id, CREATOR);
      creators.profiles.clear();
      expect(await service.listApplicants(OWNER)).toEqual([]);
    });
  });

  describe('listRecommended', () => {
    // 지원자 하나를 만들고 프로필과 마친 협업 수를 정한다.
    async function applicant(
      region: [string, string | null],
      opts: { focus?: string; pitch?: string; finished?: number } = {},
    ): Promise<string> {
      const userId = randomUUID();
      creators.add(userId, region[0], region[1], opts.focus ?? null);
      if (opts.finished) collaborations.finished.set(userId, opts.finished);
      const row = await repo.create(store.id, userId, opts.pitch ?? null);
      return row!.id;
    }

    it('requires the STORE role and a store', async () => {
      users.role = 'CREATOR';
      expect(await codeOf(service.listRecommended(OWNER))).toBe('FORBIDDEN');
      users.role = 'STORE';
      stores.store = null;
      expect(await codeOf(service.listRecommended(OWNER))).toBe('NOT_FOUND');
    });

    it('leaves out applicants who avoid the store industry and does not count them as new', async () => {
      users.role = 'STORE';
      const near = ['서울특별시', '성동구'] as [string, string];
      const visible = await applicant(near);
      const avoiding = randomUUID();
      creators.add(avoiding, near[0], near[1], null);
      await repo.create(store.id, avoiding);
      visibility.hiddenCreators.add(avoiding);
      const result = await service.listRecommended(OWNER);
      expect(result.items.map((i) => i.applicationId)).toEqual([visible]);
      expect(result.totalNew).toBe(1);
    });

    it('returns at most three applicants and the total of new applications', async () => {
      users.role = 'STORE';
      const far = ['부산광역시', '해운대구'] as [string, string];
      const ids: string[] = [];
      for (let i = 0; i < 5; i += 1) ids.push(await applicant(far));
      const near = await applicant(['서울특별시', '성동구']);
      const res = await service.listRecommended(OWNER);
      expect(res.totalNew).toBe(6);
      expect(res.items).toHaveLength(3);
      expect(res.items[0].applicationId).toBe(near);
      // 점수가 같은 나머지는 먼저 지원한 순이다.
      expect(res.items.slice(1).map((i) => i.applicationId)).toEqual([
        ids[0],
        ids[1],
      ]);
    });

    it('returns fewer than three when fewer applied', async () => {
      users.role = 'STORE';
      await applicant(['서울특별시', '성동구']);
      const res = await service.listRecommended(OWNER);
      expect(res.totalNew).toBe(1);
      expect(res.items).toHaveLength(1);
      expect(await service.listRecommended(OWNER)).toEqual(res);
    });

    it('builds the reasons and pitch from the facts used for the score', async () => {
      users.role = 'STORE';
      const id = await applicant(['서울특별시', '성동구'], {
        focus: '카페 릴스',
        pitch: '성수동 카페를 찍을게요',
        finished: 1,
      });
      const [item] = (await service.listRecommended(OWNER)).items;
      expect(item.applicationId).toBe(id);
      expect(item.pitch).toBe('성수동 카페를 찍을게요');
      expect(item.reasons).toEqual([
        '같은 동네예요',
        '맛집·카페 콘텐츠를 만들어요',
        '지난 협업을 1번 마쳤어요',
      ]);
    });

    it('picks up to three live applicants by score when there are applicants', async () => {
      users.role = 'STORE';
      const near = await applicant(['서울특별시', '성동구']);
      // 지원자가 있으면 전체 풀의 사람은 섞이지 않는다.
      const poolOnly = randomUUID();
      creators.add(poolOnly, '서울특별시', '성동구');
      creators.addCard(poolOnly, { headline: '풀에만 있음' });
      const res = await service.listRecommended(OWNER);
      expect(res.source).toBe('APPLICANTS');
      expect(res.items.map((i) => i.applicationId)).toEqual([near]);
      expect(res.items[0].appliedAt).toBe(repo.rows[0].createdAt.toISOString());
    });

    it('ignores the old skipped-from-picks mark', async () => {
      users.role = 'STORE';
      const near = await applicant(['서울특별시', '성동구']);
      const far = await applicant(['부산광역시', '해운대구']);
      // 한 장씩 보던 화면이 없어져 넘긴 표시는 이 응답에서 쓰지 않는다. 옛 데이터에 남은 표시를 직접 심는다.
      repo.rows.find((r) => r.id === near)!.skippedFromPicksAt = clock.now();
      const res = await service.listRecommended(OWNER);
      expect(res.items.map((i) => i.applicationId)).toEqual([near, far]);
      expect(res.totalNew).toBe(2);
    });
  });

  describe('listRecommended when nobody applied', () => {
    const SEONGDONG: [string, string] = ['서울특별시', '성동구'];
    const BUSAN: [string, string] = ['부산광역시', '해운대구'];

    // 대표 게시물이 있는 크리에이터를 전체 풀에 올린다.
    function pooled(
      region: [string, string | null],
      opts: {
        focus?: string;
        headline?: string | null;
        posts?: number;
        finished?: number;
        joinedMinute?: number;
      } = {},
    ): string {
      const userId = randomUUID();
      creators.add(userId, region[0], region[1], opts.focus ?? null);
      creators.addCard(userId, {
        posts: opts.posts,
        headline: opts.headline,
        joinedMinute: opts.joinedMinute,
      });
      if (opts.finished) collaborations.finished.set(userId, opts.finished);
      return userId;
    }
    const idsOf = (res: { items: { creator: { userId: string } }[] }) =>
      res.items.map((i) => i.creator.userId);

    beforeEach(() => {
      users.role = 'STORE';
    });

    it('falls back to all creators when nobody applied', async () => {
      const near = pooled(SEONGDONG, { headline: '성수 카페' });
      const far = pooled(BUSAN, { joinedMinute: 5 });
      const res = await service.listRecommended(OWNER);
      expect(res.source).toBe('ALL');
      expect(res.totalNew).toBe(0);
      expect(idsOf(res)).toEqual([near, far]);
      // 지원이 없으니 지원 번호와 시각이 없다.
      expect(res.items[0]).toMatchObject({
        applicationId: null,
        appliedAt: null,
        pitch: null,
        reasons: ['같은 동네예요'],
      });
    });

    it('excludes creators who avoid the store industry, have no featured post, or already have an open offer', async () => {
      const ok = pooled(BUSAN);
      const avoiding = pooled(SEONGDONG);
      visibility.hiddenCreators.add(avoiding);
      pooled(SEONGDONG, { posts: 0 });
      const offered = pooled(SEONGDONG);
      await repo.create(store.id, offered);
      await repo.markOffered(store.id, offered);
      const collaborating = pooled(SEONGDONG);
      collaborations.open.add(collaborating);
      const res = await service.listRecommended(OWNER);
      expect(res.source).toBe('ALL');
      expect(idsOf(res)).toEqual([ok]);
    });

    it('scores a featured-post line like a pitch, and breaks ties by the most recent join', async () => {
      const olderPlain = pooled(BUSAN, { joinedMinute: 1 });
      const newerPlain = pooled(BUSAN, { joinedMinute: 9 });
      const lined = pooled(BUSAN, { joinedMinute: 0, headline: '한 줄' });
      const res = await service.listRecommended(OWNER);
      expect(idsOf(res)).toEqual([lined, newerPlain, olderPlain]);
    });

    it('returns at most three', async () => {
      for (let i = 0; i < 5; i += 1) pooled(BUSAN, { joinedMinute: i });
      expect((await service.listRecommended(OWNER)).items).toHaveLength(3);
    });

    it('returns fewer than three when fewer exist', async () => {
      pooled(BUSAN);
      expect((await service.listRecommended(OWNER)).items).toHaveLength(1);
      creators.cards.clear();
      expect(await service.listRecommended(OWNER)).toEqual({
        source: 'ALL',
        totalNew: 0,
        items: [],
      });
    });

    it('is stable across calls on the same day', async () => {
      for (let i = 0; i < 6; i += 1) pooled(BUSAN, { joinedMinute: i });
      const first = await service.listRecommended(OWNER);
      clock.set(new Date('2026-11-14T14:59:00.000Z'));
      expect(await service.listRecommended(OWNER)).toEqual(first);
    });

    it('leaves out a creator whose profile was removed', async () => {
      const gone = pooled(SEONGDONG);
      creators.profiles.delete(gone);
      const ok = pooled(BUSAN);
      expect(idsOf(await service.listRecommended(OWNER))).toEqual([ok]);
    });

    // 하트(LIKE)·저장(HOLD)·넘김(PASS)은 모두 사장님이 이미 정한 사람이라 같은 읽기로 거른다.
    it('leaves out creators the owner already decided on, whether liked, saved or passed', async () => {
      const decided = [pooled(SEONGDONG), pooled(SEONGDONG), pooled(SEONGDONG)];
      const ok = pooled(BUSAN);
      repo.decided.set(OWNER, new Set(decided));
      const res = await service.listRecommended(OWNER);
      expect(res.source).toBe('ALL');
      expect(idsOf(res)).toEqual([ok]);
    });

    it('does not leave out creators another owner decided on', async () => {
      const theirs = pooled(SEONGDONG);
      repo.decided.set(randomUUID(), new Set([theirs]));
      expect(idsOf(await service.listRecommended(OWNER))).toEqual([theirs]);
    });

    it('falls back to all creators with a positive total when every applicant profile was removed', async () => {
      const gone = await repo.create(store.id, randomUUID());
      const alsoGone = await repo.create(store.id, randomUUID());
      expect(gone && alsoGone).toBeTruthy();
      const ok = pooled(BUSAN);
      const res = await service.listRecommended(OWNER);
      // 지원 줄은 있는데 보여 줄 프로필이 없어 풀로 내려간다. 홈은 totalNew가 아니라 source로 가른다.
      expect(res.source).toBe('ALL');
      expect(res.totalNew).toBe(2);
      expect(idsOf(res)).toEqual([ok]);
    });
  });

  describe('used by offers', () => {
    it('markOffered returns the id of the live APPLIED application, else null', async () => {
      expect(await service.markOffered(store.id, CREATOR)).toBeNull();
      const created = await service.apply(CREATOR, store.id);
      expect(await service.markOffered(store.id, CREATOR)).toBe(created.id);
      expect(await service.markOffered(store.id, CREATOR)).toBeNull();
    });

    it('closeFor moves OFFERED to CLOSED and is safe to call twice', async () => {
      const created = await service.apply(CREATOR, store.id);
      await service.closeFor(created.id);
      expect(repo.rows[0].status).toBe('APPLIED');
      await service.markOffered(store.id, CREATOR);
      await service.closeFor(created.id);
      await service.closeFor(created.id);
      expect(repo.rows[0].status).toBe('CLOSED');
    });

    it('reopen moves OFFERED back to APPLIED and leaves other statuses alone', async () => {
      const created = await service.apply(CREATOR, store.id);
      await service.reopen(created.id);
      expect(repo.rows[0].status).toBe('APPLIED');
      await service.markOffered(store.id, CREATOR);
      await service.reopen(created.id);
      await service.reopen(created.id);
      expect(repo.rows[0].status).toBe('APPLIED');
      await service.markOffered(store.id, CREATOR);
      await service.closeFor(created.id);
      await service.reopen(created.id);
      expect(repo.rows[0].status).toBe('CLOSED');
    });

    it('countNew counts only APPLIED applications', async () => {
      creators.add(CREATOR_B, '서울특별시', null);
      await service.apply(CREATOR, store.id);
      await service.apply(CREATOR_B, store.id);
      await service.markOffered(store.id, CREATOR_B);
      expect(await service.countNew(store)).toBe(1);
    });

    it('countNew leaves out applicants who avoid the store industry', async () => {
      creators.add(CREATOR_B, '서울특별시', null);
      await service.apply(CREATOR, store.id);
      await service.apply(CREATOR_B, store.id);
      visibility.hiddenCreators.add(CREATOR_B);
      expect(await service.countNew(store)).toBe(1);
    });
  });
});
