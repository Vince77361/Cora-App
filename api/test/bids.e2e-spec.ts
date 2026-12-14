import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { StoragePort } from '../src/core/integrations/storage/storage.port';
import {
  seedBidCollaboration,
  seedBidCreator,
  seedBidOffer,
  seedSettledViews,
  type SeedBidCreatorInput,
  type SeedBidOfferInput,
} from './helpers/bids';
import { createOffer } from './helpers/create-offer';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { OTHER, USER_A } from './support/fake-token-verifier';

// user-a는 공개된 가게의 광고주, user-b는 크리에이터다. 후보 크리에이터는 DB에 바로 만든다.
const authA = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
// 한국 시간 2026-12-01(화) 09:00. 이번 주는 2026-11-30(월)에 시작한다.
const T0 = new Date('2026-12-01T00:00:00.000Z');
// 다음 주가 시작하는 한국 시간 월요일 0시.
const NEXT_MONDAY = new Date('2026-12-06T15:00:00.000Z');
const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;
const DAY = 24 * HOUR;

interface BudgetBody {
  weekStart: string;
  amount: number | null;
  used: number;
  remaining: number | null;
  sentCount: number;
}
interface CandidateBody {
  creatorId: string;
  displayName: string;
  coverUrl: string;
  coverKind: 'PHOTO' | 'VIDEO';
  field: string | null;
  contentFocus: string | null;
  followers: number | null;
  expectedViews: { min: number; max: number; estimated: boolean } | null;
  otherSido: string | null;
}

describe('bids', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let storeId: string;

  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;
  const getBudget = (auth = authA) =>
    request(server).get('/bids/budget').set(auth);
  const putBudget = (amount: unknown, auth = authA) =>
    request(server).put('/bids/budget').set(auth).send({ amount });
  const candidatesRes = (query = '', auth = authA) =>
    request(server).get(`/bids/candidates${query}`).set(auth);
  const candidates = async (query = '') =>
    (await candidatesRes(query).expect(200)).body as CandidateBody[];
  const idsOf = async (query = '') =>
    (await candidates(query)).map((c) => c.creatorId);
  const pass = (creatorId: unknown, auth = authA) =>
    request(server).post('/bids/passes').set(auth).send({ creatorId });
  const creator = (input: Partial<SeedBidCreatorInput> = {}) =>
    seedBidCreator(prisma, { name: '크리에이터', ...input });

  // 다른 광고주의 공개된 가게.
  async function seedOtherStore(): Promise<{ id: string; ownerId: string }> {
    const ownerId = randomUUID();
    await prisma.user.create({ data: { id: ownerId, role: 'STORE' } });
    const store = await prisma.store.create({
      data: {
        ownerId,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '남의 가게',
        regionSido: '서울특별시',
        regionSigungu: '성동구',
        defaultFormat: 'REELS',
        defaultViewRatePerThousand: 2000,
        publishedAt: T0,
      },
    });
    return { id: store.id, ownerId };
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(T0);
    await prisma.user.createMany({
      data: [
        { id: USER_A, role: 'STORE' },
        { id: OTHER, role: 'CREATOR' },
      ],
    });
    storeId = (
      await prisma.store.create({
        data: {
          ownerId: USER_A,
          status: 'PUBLISHED',
          onboardingStep: 'DONE',
          name: '하루 한 컵',
          industry: 'FOOD_CAFE',
          regionSido: '서울특별시',
          regionSigungu: '성동구',
          defaultFormat: 'REELS',
          defaultViewRatePerThousand: 2000,
          publishedAt: T0,
        },
      })
    ).id;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token', async () => {
    await request(server).get('/bids/budget').expect(401);
    await request(server)
      .put('/bids/budget')
      .send({ amount: 300000 })
      .expect(401);
    await request(server).get('/bids/candidates').expect(401);
    await request(server)
      .post('/bids/passes')
      .send({ creatorId: randomUUID() })
      .expect(401);
  });

  it('returns an empty budget for a new week', async () => {
    const res = await getBudget().expect(200);
    expect(res.body).toEqual({
      weekStart: '2026-11-30',
      amount: null,
      used: 0,
      remaining: null,
      sentCount: 0,
    });
  });

  it('saves a budget and refuses one below what is already used', async () => {
    const saved = await putBudget(300000).expect(200);
    expect(saved.body).toEqual({
      weekStart: '2026-11-30',
      amount: 300000,
      used: 0,
      remaining: 300000,
      sentCount: 0,
    });
    for (const name of ['첫째', '둘째']) {
      await seedBidOffer(prisma, {
        storeId,
        creatorId: await creator({ name }),
        amount: 100000,
        createdAt: T0,
      });
    }
    expect((await getBudget().expect(200)).body as BudgetBody).toEqual({
      weekStart: '2026-11-30',
      amount: 300000,
      used: 200000,
      remaining: 100000,
      sentCount: 2,
    });

    const refused = await putBudget(150000).expect(409);
    expect(codeOf(refused)).toBe('CONFLICT');
    expect(messageOf(refused)).toBe(
      '이번 주에 이미 쓴 금액보다 적게 정할 수 없어요.',
    );
    // 쓴 금액과 같게는 정할 수 있다.
    const lowered = await putBudget(200000).expect(200);
    expect((lowered.body as BudgetBody).remaining).toBe(0);
  });

  it('keeps a budget to its week and starts the next week empty', async () => {
    await putBudget(500000).expect(200);
    clock.set(NEXT_MONDAY);
    expect((await getBudget().expect(200)).body).toEqual({
      weekStart: '2026-12-07',
      amount: null,
      used: 0,
      remaining: null,
      sentCount: 0,
    });
  });

  it('rejects a budget outside 30000 to 10000000 or off the 10000 step', async () => {
    for (const amount of [
      20000,
      35000,
      10010000,
      0,
      -30000,
      '300000',
      30000.5,
    ]) {
      const res = await putBudget(amount).expect(400);
      expect(codeOf(res)).toBe('VALIDATION_FAILED');
    }
    await putBudget(30000).expect(200);
    await putBudget(10000000).expect(200);
  });

  it('refuses bidding endpoints to creators and unpublished stores', async () => {
    const creatorId = await creator();
    for (const res of [
      await getBudget(authB),
      await putBudget(300000, authB),
      await candidatesRes('', authB),
      await pass(creatorId, authB),
    ]) {
      expect(res.status).toBe(403);
      expect(codeOf(res)).toBe('FORBIDDEN');
    }

    await prisma.store.update({
      where: { id: storeId },
      data: { status: 'DRAFT' },
    });
    for (const res of [
      await getBudget(),
      await putBudget(300000),
      await candidatesRes(),
      await pass(creatorId),
    ]) {
      expect(res.status).toBe(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect(messageOf(res)).toBe('가게를 먼저 공개해 주세요.');
    }
  });

  it('lists only creators with a featured post and instagram', async () => {
    const ok = await creator({
      name: '모카',
      contentFocus: '카페 릴스',
      followers: 2100,
      posts: [
        { kind: 'VIDEO', thumbnailPath: 'featured-posts/x/thumb.jpg' },
        { kind: 'PHOTO' },
      ],
      principles: { fields: ['FASHION', 'BEAUTY'] },
    });
    await creator({ name: '게시물 없음', posts: [] });
    await creator({ name: '지운 게시물만', posts: [{ deleted: true }] });
    await creator({ name: '인스타 없음', instagram: false });

    const list = await candidates();
    expect(list).toEqual([
      {
        creatorId: ok,
        displayName: '모카',
        coverUrl: app
          .get<StoragePort>(StoragePort)
          .publicUrl('featured-posts/x/thumb.jpg'),
        coverKind: 'VIDEO',
        field: 'FASHION',
        contentFocus: '카페 릴스',
        followers: 2100,
        expectedViews: { min: 840, max: 1260, estimated: true },
        otherSido: null,
      },
    ]);
  });

  it('uses the photo itself as the cover when there is no thumbnail', async () => {
    const id = await creator({ posts: [{ kind: 'PHOTO' }] });
    const [card] = await candidates();
    expect(card).toMatchObject({
      creatorId: id,
      coverKind: 'PHOTO',
      coverUrl: app
        .get<StoragePort>(StoragePort)
        .publicUrl(`featured-posts/${id}/1.jpg`),
      field: null,
      contentFocus: null,
      followers: null,
      expectedViews: null,
    });
  });

  it('leaves out creators who avoid the store industry or blocked the store', async () => {
    await prisma.store.update({
      where: { id: storeId },
      data: { industry: 'ALCOHOL' },
    });
    const ok = await creator({ name: '보임' });
    await creator({
      name: '주류 피함',
      principles: { fields: ['FOOD_CAFE'], blockedIndustries: ['ALCOHOL'] },
    });
    const blocker = await creator({ name: '광고주를 차단' });
    await prisma.block.create({
      data: { blockerId: blocker, blockedId: USER_A },
    });
    const blocked = await creator({ name: '광고주가 차단' });
    await prisma.block.create({
      data: { blockerId: USER_A, blockedId: blocked },
    });

    expect(await idsOf()).toEqual([ok]);
  });

  it('leaves out a creator with an open offer or unfinished collaboration with this store', async () => {
    const free = await creator({ name: '열린 것 없음' });
    const sent = await creator({ name: '응답 대기' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: sent,
      amount: 30000,
      createdAt: T0,
    });
    const standard = await creator({ name: '보통 오퍼 대기' });
    await createOffer(prisma, {
      storeId,
      creatorId: standard,
      status: 'SENT',
      createdAt: T0,
      expiresAt: new Date(T0.getTime() + 7 * DAY),
    });
    const unpaid = await creator({ name: '결제 대기' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: unpaid,
      amount: 30000,
      createdAt: T0,
      status: 'ACCEPTED',
      paymentDueAt: new Date(T0.getTime() + 3 * DAY),
    });
    // 되돌리기 30초 안의 거절은 아직 열린 것이다(입찰을 보내면 409라 카드를 보이지 않는다).
    const undoable = await creator({ name: '되돌릴 수 있음' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: undoable,
      amount: 30000,
      createdAt: T0,
      status: 'DECLINED',
      declinedAt: new Date(T0.getTime() - 10 * SECOND),
    });
    // 결제를 마쳐 결제 기한이 의미 없는 협업은 끝나지 않은 협업으로 빠진다.
    const working = await creator({ name: '협업 중' });
    const funded = await seedBidOffer(prisma, {
      storeId,
      creatorId: working,
      amount: 30000,
      createdAt: new Date(T0.getTime() - 5 * DAY),
      status: 'ACCEPTED',
      paymentDueAt: new Date(T0.getTime() - 2 * DAY),
    });
    await seedBidCollaboration(prisma, {
      offer: funded,
      ownerId: USER_A,
      stage: 'FUNDED',
      paid: true,
    });
    // 다른 광고주와의 열린 오퍼는 이 광고주의 후보를 막지 않는다.
    const elsewhere = await creator({ name: '다른 곳 대기' });
    const other = await seedOtherStore();
    await seedBidOffer(prisma, {
      storeId: other.id,
      creatorId: elsewhere,
      amount: 30000,
      createdAt: T0,
    });

    expect((await idsOf()).sort()).toEqual([free, elsewhere].sort());
  });

  it('brings a creator back after the bid was declined or expired in the same week', async () => {
    const declined = await creator({ name: '거절' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: declined,
      amount: 30000,
      createdAt: T0,
      status: 'DECLINED',
      declinedAt: new Date(T0.getTime() + HOUR),
    });
    const expired = await creator({ name: '기한 지남' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: expired,
      amount: 30000,
      createdAt: T0,
    });

    clock.set(new Date(T0.getTime() + HOUR + 10 * SECOND));
    expect(await idsOf()).toEqual([]);

    // 응답 기한(2일)이 지나면 만료 작업이 돌기 전이어도 읽을 때 만료로 본다.
    clock.set(new Date(T0.getTime() + 2 * DAY + SECOND));
    expect((await idsOf()).sort()).toEqual([declined, expired].sort());
  });

  it('leaves out a creator passed this week and brings them back next week', async () => {
    const passed = await creator({ name: '넘김' });
    const kept = await creator({ name: '남음' });

    await pass(passed).expect(204);
    // 같은 주에 다시 넘겨도 오류 없이 무시한다.
    await pass(passed).expect(204);
    expect(await idsOf()).toEqual([kept]);
    await expect(prisma.bidPass.count()).resolves.toBe(1);

    clock.set(NEXT_MONDAY);
    expect((await idsOf()).sort()).toEqual([passed, kept].sort());
  });

  it('rejects a pass for an unknown creator or a malformed id', async () => {
    const missing = await pass(randomUUID()).expect(404);
    expect(codeOf(missing)).toBe('NOT_FOUND');
    const malformed = await pass('not-a-uuid').expect(400);
    expect(codeOf(malformed)).toBe('VALIDATION_FAILED');
  });

  it('orders candidates by district, province, field match then latest post', async () => {
    const at = (day: number) => new Date(Date.UTC(2026, 10, day));
    const far = await creator({
      name: '부산',
      regionSido: '부산광역시',
      regionSigungu: '해운대구',
      principles: { fields: ['FOOD_CAFE'] },
      posts: [{ createdAt: at(28) }],
    });
    const provinceOther = await creator({
      name: '마포 뷰티',
      regionSigungu: '마포구',
      principles: { fields: ['BEAUTY'] },
      posts: [{ createdAt: at(27) }],
    });
    const provinceMatch = await creator({
      name: '마포 카페',
      regionSigungu: '마포구',
      principles: { fields: ['FOOD_CAFE'] },
      posts: [{ createdAt: at(10) }],
    });
    const nationwideMatch = await creator({
      name: '전국 카페',
      nationwide: true,
      principles: { fields: ['BEAUTY', 'FOOD_CAFE'] },
      posts: [{ createdAt: at(5) }],
    });
    const districtOld = await creator({
      name: '성동 옛날',
      principles: null,
      posts: [{ createdAt: at(1) }],
    });
    const districtNew = await creator({
      name: '성동 최근',
      principles: { fields: ['BEAUTY'] },
      posts: [{ createdAt: at(2) }, { createdAt: at(20) }],
    });

    const list = await candidates();
    expect(list.map((c) => c.creatorId)).toEqual([
      districtNew,
      districtOld,
      provinceMatch,
      nationwideMatch,
      provinceOther,
      far,
    ]);
    const card = (id: string) => list.find((c) => c.creatorId === id);
    expect(card(far)?.otherSido).toBe('부산광역시');
    expect(card(nationwideMatch)).toMatchObject({
      otherSido: null,
      field: 'BEAUTY',
    });
    expect(card(provinceOther)?.otherSido).toBeNull();
  });

  it('puts the first creator in front when asked', async () => {
    const near = await creator({ name: '가까움' });
    const far = await creator({
      name: '멂',
      regionSido: '부산광역시',
      regionSigungu: '해운대구',
    });
    expect(await idsOf()).toEqual([near, far]);
    expect(await idsOf(`?first=${far}`)).toEqual([far, near]);
    // 후보가 아닌 사람은 무시한다.
    expect(await idsOf(`?first=${randomUUID()}`)).toEqual([near, far]);
    const malformed = await candidatesRes('?first=nope').expect(400);
    expect(codeOf(malformed)).toBe('VALIDATION_FAILED');
  });

  it('returns at most 20 candidates', async () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 10, 1, 0, minute));
    const ids: string[] = [];
    for (let i = 0; i < 21; i += 1) {
      ids.push(
        await creator({ name: `후보 ${i}`, posts: [{ createdAt: at(i) }] }),
      );
    }
    const list = await idsOf();
    expect(list).toHaveLength(20);
    // 대표 게시물이 가장 오래된 사람이 빠진다.
    expect(list).not.toContain(ids[0]);
  });

  it('fills expected views from three or more settled views, else followers', async () => {
    const other = await seedOtherStore();
    const settled = await creator({ name: '정산 있음', followers: 100000 });
    for (const finalViews of [4000, 8000, 6000, null]) {
      await seedSettledViews(prisma, {
        storeId: other.id,
        ownerId: other.ownerId,
        creatorId: settled,
        finalViews,
      });
    }
    const followers = await creator({ name: '팔로워만', followers: 2101 });
    const none = await creator({ name: '둘 다 없음' });
    const zero = await creator({ name: '팔로워 0명', followers: 0 });

    const views = new Map(
      (await candidates()).map((c) => [c.creatorId, c.expectedViews]),
    );
    expect(views.get(settled)).toEqual({
      min: 4500,
      max: 7500,
      estimated: false,
    });
    expect(views.get(followers)).toEqual({
      min: 840,
      max: 1261,
      estimated: true,
    });
    expect(views.get(none)).toBeNull();
    expect(views.get(zero)).toBeNull();
  });

  it('does not count blog settlements, which are clicks, in the expected views', async () => {
    const other = await seedOtherStore();
    // 릴스 정산 세 건 평균 6000 → 4500~7500. 블로그 정산(클릭 200)이 끼면 평균이 크게 내려간다.
    const mixed = await creator({ name: '블로그 섞임', followers: 100000 });
    for (const [finalViews, format] of [
      [4000, 'REELS'],
      [8000, 'REELS'],
      [6000, 'REELS'],
      [200, 'BLOG'],
    ] as const) {
      await seedSettledViews(prisma, {
        storeId: other.id,
        ownerId: other.ownerId,
        creatorId: mixed,
        finalViews,
        format,
      });
    }
    // 릴스 둘 + 블로그 하나는 조회수 정산이 두 건뿐이라 팔로워 추정으로 간다.
    const two = await creator({ name: '릴스 둘 블로그 하나', followers: 2101 });
    for (const [finalViews, format] of [
      [4000, 'REELS'],
      [8000, 'REELS'],
      [90, 'BLOG'],
    ] as const) {
      await seedSettledViews(prisma, {
        storeId: other.id,
        ownerId: other.ownerId,
        creatorId: two,
        finalViews,
        format,
      });
    }

    const views = new Map(
      (await candidates()).map((c) => [c.creatorId, c.expectedViews]),
    );
    expect(views.get(mixed)).toEqual({
      min: 4500,
      max: 7500,
      estimated: false,
    });
    expect(views.get(two)).toEqual({ min: 840, max: 1261, estimated: true });
  });

  it('leaves out the store owner and creators without an active profile', async () => {
    const ok = await creator({ name: '활동 중' });
    const left = await creator({ name: '탈퇴' });
    await prisma.user.update({
      where: { id: left },
      data: { deletedAt: T0 },
    });
    const hidden = await creator({ name: '프로필 지움' });
    await prisma.creatorProfile.update({
      where: { userId: hidden },
      data: { deletedAt: T0 },
    });
    expect(await idsOf()).toEqual([ok]);
  });

  describe('placing bids and reading results', () => {
    interface SentBody {
      id: string;
      kind: string;
      bidAmount: number | null;
      view: string;
      version: number;
      collaborationId: string | null;
      sentAt: string;
      creator: { userId: string };
      terms: Record<string, unknown>;
    }
    interface ResultBody {
      offerId: string;
      creator: { userId: string; displayName: string };
      amount: number;
      view: string;
      paid: boolean;
      collaborationId: string | null;
      respondDueAt: string;
      sentAt: string;
    }
    interface ResultsBody {
      weekStart: string;
      budget: number | null;
      used: number;
      counts: { accepted: number; waiting: number; declined: number };
      bids: ResultBody[];
    }

    const placeBid = (creatorId: unknown, amount: unknown, auth = authA) =>
      request(server).post('/bids').set(auth).send({ creatorId, amount });
    const resultsRes = (auth = authA) =>
      request(server).get('/bids/results').set(auth);
    const results = async () =>
      (await resultsRes().expect(200)).body as ResultsBody;
    const used = async () =>
      ((await getBudget().expect(200)).body as BudgetBody).used;
    const detailsOf = (res: request.Response) =>
      (res.body as { error: { details: unknown } }).error.details;
    const idOf = (res: request.Response) => (res.body as SentBody).id;
    // user-b를 후보로 만든다: 받은 오퍼와 거절을 토큰으로 직접 해 볼 수 있다.
    const creatorB = () => creator({ name: '비 크리에이터', userId: OTHER });
    const at = (ms: number) => new Date(T0.getTime() + ms);

    it('rejects placing bids and reading results with no token', async () => {
      await request(server)
        .post('/bids')
        .send({ creatorId: randomUUID(), amount: 50000 })
        .expect(401);
      await request(server).get('/bids/results').expect(401);
    });

    it('refuses placing bids and reading results to creators and unpublished stores', async () => {
      const creatorId = await creator();
      await putBudget(500000).expect(200);
      // 역할 검사가 금액 검사보다 먼저다.
      for (const res of [
        await placeBid(creatorId, 40000, authB),
        await resultsRes(authB),
      ]) {
        expect(res.status).toBe(403);
        expect(codeOf(res)).toBe('FORBIDDEN');
      }
      await prisma.store.update({
        where: { id: storeId },
        data: { status: 'DRAFT' },
      });
      for (const res of [
        await placeBid(creatorId, 40000),
        await resultsRes(),
      ]) {
        expect(res.status).toBe(409);
        expect(messageOf(res)).toBe('가게를 먼저 공개해 주세요.');
      }
      expect(await prisma.offer.count()).toBe(0);
    });

    it('places a bid as a per-view offer capped at the amount with a 2 day deadline', async () => {
      await creatorB();
      await putBudget(500000).expect(200);

      const res = await placeBid(OTHER, 50000).expect(201);
      const body = res.body as SentBody;
      expect(body).toMatchObject({
        kind: 'BID',
        bidAmount: 50000,
        view: 'WAITING',
        version: 1,
        collaborationId: null,
        sentAt: T0.toISOString(),
        creator: { userId: OTHER },
        terms: {
          format: 'REELS',
          fixedCash: 0,
          viewRatePerThousand: 2000,
          perViewCap: 50000,
        },
      });
      const stored = await prisma.offer.findUniqueOrThrow({
        where: { id: body.id },
        include: { conversation: true },
      });
      expect(stored).toMatchObject({
        kind: 'BID',
        bidAmount: 50000,
        status: 'SENT',
        storeId,
        creatorId: OTHER,
        applicationId: null,
        expiresAt: at(2 * DAY),
      });
      // 대화방은 보통 오퍼처럼 열린다.
      expect(stored.conversation).toMatchObject({ status: 'OPEN' });

      const received = (
        await request(server)
          .get('/offers/received?tab=new')
          .set(authB)
          .expect(200)
      ).body as { id: string; kind: string; respondDueAt: string }[];
      expect(received.find((r) => r.id === body.id)).toMatchObject({
        kind: 'BID',
        respondDueAt: at(2 * DAY).toISOString(),
      });

      const notes = await prisma.notification.findMany();
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({
        userId: OTHER,
        kind: 'OFFER_RECEIVED',
        actorUserId: USER_A,
        targetId: body.id,
      });
      expect((await getBudget().expect(200)).body).toMatchObject({
        used: 50000,
        remaining: 450000,
        sentCount: 1,
      });
    });

    it('asks for a budget before the first bid of the week', async () => {
      await creatorB();
      // 지난주 예산은 이번 주 예산이 아니다.
      await prisma.bidBudget.create({
        data: {
          storeId,
          weekStart: new Date('2026-11-23T00:00:00.000Z'),
          amount: 500000,
        },
      });
      const res = await placeBid(OTHER, 50000).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect(messageOf(res)).toBe('이번 주 예산을 먼저 정해 주세요.');
      expect(detailsOf(res)).toEqual({ reason: 'BUDGET_MISSING' });
      expect(await prisma.offer.count()).toBe(0);
    });

    it('rejects an amount other than the three bid amounts', async () => {
      await creatorB();
      await putBudget(500000).expect(200);
      for (const amount of [40000, 0, -50000, 200000, '50000', 50000.5]) {
        const res = await placeBid(OTHER, amount).expect(400);
        expect(codeOf(res)).toBe('VALIDATION_FAILED');
      }
      const malformed = await placeBid('not-a-uuid', 50000).expect(400);
      expect(codeOf(malformed)).toBe('VALIDATION_FAILED');
      expect(await prisma.offer.count()).toBe(0);
      for (const amount of [30000, 100000]) {
        await placeBid(await creator({ name: `${amount}` }), amount).expect(
          201,
        );
      }
    });

    it('refuses a bid that would pass the weekly budget', async () => {
      await creatorB();
      await putBudget(500000).expect(200);
      // 10만 원 셋 + 5만 원 하나 + 3만 원 넷 = 47만 원을 이미 썼다.
      for (const amount of [
        100000, 100000, 100000, 50000, 30000, 30000, 30000, 30000,
      ]) {
        await seedBidOffer(prisma, {
          storeId,
          creatorId: await creator({ name: `${amount}` }),
          amount,
          createdAt: T0,
        });
      }
      expect(await used()).toBe(470000);

      const res = await placeBid(OTHER, 50000).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect(messageOf(res)).toBe('남은 예산이 부족해요.');
      expect(detailsOf(res)).toEqual({
        reason: 'BUDGET_EXCEEDED',
        remaining: 30000,
      });
      expect(await prisma.offer.count({ where: { creatorId: OTHER } })).toBe(0);
      expect(await prisma.conversation.count()).toBe(0);
      expect(await prisma.notification.count()).toBe(0);

      // 남은 만큼은 그대로 쓸 수 있다.
      await placeBid(OTHER, 30000).expect(201);
      expect((await getBudget().expect(200)).body).toMatchObject({
        used: 500000,
        remaining: 0,
      });
    });

    it('lets only one of two concurrent bids take the last of the budget', async () => {
      await putBudget(100000).expect(200);
      await seedBidOffer(prisma, {
        storeId,
        creatorId: await creator({ name: '먼저 보낸 사람' }),
        amount: 50000,
        createdAt: T0,
      });
      const first = await creator({ name: '첫째' });
      const second = await creator({ name: '둘째' });

      // 서로 다른 크리에이터라 쌍 잠금·열린 오퍼 유일 인덱스로는 막히지 않는다. 예산 행 잠금만이 둘을 한 줄로 세운다.
      const [a, b] = await Promise.all([
        placeBid(first, 50000),
        placeBid(second, 50000),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const lost = a.status === 409 ? a : b;
      expect(detailsOf(lost)).toEqual({
        reason: 'BUDGET_EXCEEDED',
        remaining: 0,
      });
      expect(await prisma.offer.count({ where: { kind: 'BID' } })).toBe(2);
      expect(await prisma.conversation.count()).toBe(1);
      expect(await used()).toBe(100000);
    });

    it('returns 404 when bidding on a creator who avoids the store industry', async () => {
      await prisma.store.update({
        where: { id: storeId },
        data: { industry: 'ALCOHOL' },
      });
      await putBudget(500000).expect(200);
      const avoider = await creator({
        name: '주류 피함',
        principles: { fields: ['FOOD_CAFE'], blockedIndustries: ['ALCOHOL'] },
      });
      const res = await placeBid(avoider, 50000).expect(404);
      expect(codeOf(res)).toBe('NOT_FOUND');
      expect(messageOf(res)).toBe('크리에이터를 찾을 수 없어요.');
      expect(await prisma.offer.count()).toBe(0);
    });

    it('returns 404 when bidding on someone who is not a candidate', async () => {
      await putBudget(500000).expect(200);
      const blocker = await creator({ name: '광고주를 차단' });
      await prisma.block.create({
        data: { blockerId: blocker, blockedId: USER_A },
      });
      const noInstagram = await creator({
        name: '인스타 없음',
        instagram: false,
      });
      const noPost = await creator({ name: '게시물 없음', posts: [] });
      const passed = await creator({ name: '이번 주 넘김' });
      await pass(passed).expect(204);
      // 탈퇴한 계정(정리 중이든 끝났든 users.deleted_at이 채워져 있다)은 프로필이 남아 있어도 후보가 아니다.
      const left = await creator({ name: '탈퇴한 크리에이터' });
      await prisma.user.update({
        where: { id: left },
        data: { deletedAt: T0 },
      });
      // 결제를 마친 협업이 끝나지 않았다(오퍼는 닫혔지만 협업 중이다).
      const working = await creator({ name: '협업 중' });
      const funded = await seedBidOffer(prisma, {
        storeId,
        creatorId: working,
        amount: 30000,
        createdAt: at(-5 * DAY),
        status: 'ACCEPTED',
        paymentDueAt: at(-2 * DAY),
        closedAt: at(-3 * DAY),
      });
      await seedBidCollaboration(prisma, {
        offer: funded,
        ownerId: USER_A,
        stage: 'FUNDED',
        paid: true,
      });
      const before = await prisma.offer.count();

      for (const id of [
        blocker,
        noInstagram,
        noPost,
        passed,
        left,
        working,
        randomUUID(),
        // 광고주 본인은 크리에이터 프로필이 없다.
        USER_A,
      ]) {
        const res = await placeBid(id, 30000);
        expect([id, res.status]).toEqual([id, 404]);
        expect(codeOf(res)).toBe('NOT_FOUND');
      }
      expect(await prisma.offer.count()).toBe(before);
    });

    it('returns 409 when an open offer to that creator already exists', async () => {
      await creatorB();
      await putBudget(500000).expect(200);
      await placeBid(OTHER, 30000).expect(201);
      const again = await placeBid(OTHER, 50000).expect(409);
      expect(messageOf(again)).toBe('이미 보낸 오퍼가 있어요.');

      // 답을 기다리는 보통 오퍼도 막는다.
      const standard = await creator({ name: '보통 오퍼 대기' });
      await createOffer(prisma, {
        storeId,
        creatorId: standard,
        status: 'SENT',
        createdAt: T0,
        expiresAt: at(7 * DAY),
      });
      const blocked = await placeBid(standard, 30000).expect(409);
      expect(messageOf(blocked)).toBe('이미 보낸 오퍼가 있어요.');

      expect(await prisma.offer.count({ where: { kind: 'BID' } })).toBe(1);
      expect(await used()).toBe(30000);
    });

    it('lets a bid through when the open offer to that creator has already lapsed', async () => {
      await creatorB();
      await putBudget(500000).expect(200);
      // 기한이 지났지만 아직 SENT로 저장된 보통 오퍼. 입찰 전에 정리돼 막지 않는다.
      const lapsed = await createOffer(prisma, {
        storeId,
        creatorId: OTHER,
        status: 'SENT',
        createdAt: at(-8 * DAY),
        expiresAt: at(-DAY),
      });
      await placeBid(OTHER, 50000).expect(201);
      expect(
        (await prisma.offer.findUniqueOrThrow({ where: { id: lapsed.id } }))
          .status,
      ).toBe('EXPIRED');
    });

    it('returns the amount on decline after the undo window, expiry and cancel', async () => {
      await creatorB();
      const cancelled = await creator({ name: '취소할 사람' });
      const unanswered = await creator({ name: '답 없는 사람' });
      await putBudget(300000).expect(200);
      const declinedId = idOf(await placeBid(OTHER, 100000).expect(201));
      const cancelledId = idOf(await placeBid(cancelled, 100000).expect(201));
      clock.advance(HOUR);
      await placeBid(unanswered, 100000).expect(201);
      expect(await used()).toBe(300000);

      await request(server)
        .post(`/offers/${declinedId}/decline`)
        .set(authB)
        .send({})
        .expect(200);
      clock.advance(30 * SECOND);
      expect(await used()).toBe(200000);

      await request(server)
        .post(`/offers/${cancelledId}/cancel`)
        .set(authA)
        .expect(200);
      expect(await used()).toBe(100000);

      // 응답 기한(보낸 때부터 2일)이 지나면 만료 작업 전이어도 돌아온다.
      clock.set(at(HOUR + 2 * DAY));
      expect(await used()).toBe(0);
      expect((await getBudget().expect(200)).body).toMatchObject({
        remaining: 300000,
        sentCount: 3,
      });
    });

    it('keeps counting a declined bid during the 30 second undo window', async () => {
      await creatorB();
      const next = await creator({ name: '다음 사람' });
      await putBudget(100000).expect(200);
      const id = idOf(await placeBid(OTHER, 100000).expect(201));
      await request(server)
        .post(`/offers/${id}/decline`)
        .set(authB)
        .send({ reason: 'SCHEDULE' })
        .expect(200);

      // 크리에이터가 되돌릴 수 있는 동안은 예산을 그대로 쥐고, 광고주에게는 대기로 보인다.
      expect(await used()).toBe(100000);
      const refused = await placeBid(next, 30000).expect(409);
      expect(detailsOf(refused)).toEqual({
        reason: 'BUDGET_EXCEEDED',
        remaining: 0,
      });
      expect((await results()).bids).toMatchObject([
        { offerId: id, view: 'WAITING' },
      ]);

      clock.advance(30 * SECOND);
      expect(await used()).toBe(0);
      const after = await results();
      expect(after.bids).toMatchObject([{ offerId: id, view: 'DECLINED' }]);
      expect(after.counts).toEqual({ accepted: 0, waiting: 0, declined: 1 });
      await placeBid(next, 30000).expect(201);
    });

    it('returns the amount when an accepted bid passes its payment deadline unpaid', async () => {
      await creatorB();
      await putBudget(100000).expect(200);
      const offer = await seedBidOffer(prisma, {
        storeId,
        creatorId: OTHER,
        amount: 100000,
        createdAt: T0,
        status: 'ACCEPTED',
        acceptedAt: T0,
        paymentDueAt: at(3 * DAY),
      });
      const collaboration = await seedBidCollaboration(prisma, {
        offer,
        ownerId: USER_A,
        stage: 'AWAITING_PAYMENT',
      });
      expect(await used()).toBe(100000);
      clock.set(at(3 * DAY - SECOND));
      expect(await used()).toBe(100000);

      clock.set(at(3 * DAY));
      expect(await used()).toBe(0);
      // 같은 크리에이터에게 다시 입찰할 수 있다: 입찰 전에 기한 지난 수락과 그 협업을 정리한다.
      await placeBid(OTHER, 100000).expect(201);
      expect(
        (await prisma.offer.findUniqueOrThrow({ where: { id: offer.id } }))
          .status,
      ).toBe('EXPIRED');
      expect(
        (
          await prisma.collaboration.findUniqueOrThrow({
            where: { id: collaboration.id },
          })
        ).stage,
      ).toBe('CANCELLED');
    });

    it('keeps counting a paid bid after it is cancelled', async () => {
      await putBudget(300000).expect(200);
      // 결제가 승인되면 결제 기한을 지운다.
      const paid = await seedBidOffer(prisma, {
        storeId,
        creatorId: await creator({ name: '결제 뒤 취소' }),
        amount: 100000,
        createdAt: T0,
        status: 'ACCEPTED',
        acceptedAt: T0,
        paymentDueAt: null,
      });
      await seedBidCollaboration(prisma, {
        offer: paid,
        ownerId: USER_A,
        stage: 'CANCELLED',
        paid: true,
      });
      const unpaid = await seedBidOffer(prisma, {
        storeId,
        creatorId: await creator({ name: '결제 전 취소' }),
        amount: 50000,
        createdAt: T0,
        status: 'ACCEPTED',
        acceptedAt: T0,
        paymentDueAt: at(3 * DAY),
      });
      await seedBidCollaboration(prisma, {
        offer: unpaid,
        ownerId: USER_A,
        stage: 'CANCELLED',
      });

      expect(await used()).toBe(100000);
      // 결제 기한이 지나도 결제된 입찰은 돌아오지 않는다.
      clock.set(at(4 * DAY));
      expect(await used()).toBe(100000);
    });

    it('lists results with counts, views and payment state', async () => {
      await putBudget(500000).expect(200);
      const seed = async (
        name: string,
        amount: number,
        sentAgo: number,
        over: Partial<SeedBidOfferInput> = {},
      ) => {
        const creatorId = await creator({ name });
        const offer = await seedBidOffer(prisma, {
          storeId,
          creatorId,
          amount,
          createdAt: at(-sentAgo),
          ...over,
        });
        return { creatorId, offer };
      };
      const accepted = await seed('수락', 30000, 5 * HOUR, {
        status: 'ACCEPTED',
        acceptedAt: at(-HOUR),
        paymentDueAt: at(3 * DAY),
      });
      const acceptedCollab = await seedBidCollaboration(prisma, {
        offer: accepted.offer,
        ownerId: USER_A,
        stage: 'AWAITING_PAYMENT',
      });
      const paid = await seed('결제됨', 50000, 4 * HOUR, {
        status: 'ACCEPTED',
        acceptedAt: at(-HOUR),
        paymentDueAt: null,
      });
      const paidCollab = await seedBidCollaboration(prisma, {
        offer: paid.offer,
        ownerId: USER_A,
        stage: 'FUNDED',
        paid: true,
      });
      const waiting = await seed('대기', 100000, 3 * HOUR);
      const declined = await seed('거절', 30000, 2 * HOUR, {
        status: 'DECLINED',
        declinedAt: at(-HOUR),
      });
      const expired = await seed('만료', 50000, HOUR, { status: 'EXPIRED' });

      const body = await results();
      expect(body).toMatchObject({
        weekStart: '2026-11-30',
        budget: 500000,
        used: 180000,
        counts: { accepted: 2, waiting: 1, declined: 1 },
      });
      const row = (
        x: { creatorId: string; offer: { id: string; expiresAt: Date } },
        name: string,
        amount: number,
        sentAgo: number,
      ) => ({
        offerId: x.offer.id,
        creator: { userId: x.creatorId, displayName: name },
        amount,
        respondDueAt: x.offer.expiresAt.toISOString(),
        sentAt: at(-sentAgo).toISOString(),
      });
      // 최근에 보낸 것부터.
      expect(body.bids).toMatchObject([
        {
          ...row(expired, '만료', 50000, HOUR),
          view: 'EXPIRED',
          paid: false,
          collaborationId: null,
        },
        {
          ...row(declined, '거절', 30000, 2 * HOUR),
          view: 'DECLINED',
          paid: false,
          collaborationId: null,
        },
        {
          ...row(waiting, '대기', 100000, 3 * HOUR),
          view: 'WAITING',
          paid: false,
          collaborationId: null,
        },
        {
          ...row(paid, '결제됨', 50000, 4 * HOUR),
          view: 'ACCEPTED',
          paid: true,
          collaborationId: paidCollab.id,
        },
        {
          ...row(accepted, '수락', 30000, 5 * HOUR),
          view: 'ACCEPTED',
          paid: false,
          collaborationId: acceptedCollab.id,
        },
      ]);
      expect(body.bids).toHaveLength(5);
      // 거절 이유 칸은 없다(설계 B12).
      expect(Object.keys(body.bids[1]).sort()).toEqual(
        [
          'amount',
          'collaborationId',
          'creator',
          'offerId',
          'paid',
          'respondDueAt',
          'sentAt',
          'view',
        ].sort(),
      );
    });

    it('does not show last week bids in this week results or count', async () => {
      // 지난주 토요일에 보낸, 아직 답을 기다리는 입찰.
      await seedBidOffer(prisma, {
        storeId,
        creatorId: await creator({ name: '지난주' }),
        amount: 100000,
        createdAt: at(-3 * DAY),
        expiresAt: at(DAY),
      });
      const thisWeek = await seedBidOffer(prisma, {
        storeId,
        creatorId: await creator({ name: '이번 주' }),
        amount: 30000,
        createdAt: at(-HOUR),
      });

      const body = await results();
      expect(body).toMatchObject({
        weekStart: '2026-11-30',
        budget: null,
        used: 30000,
        counts: { accepted: 0, waiting: 1, declined: 0 },
      });
      expect(body.bids.map((b) => b.offerId)).toEqual([thisWeek.id]);
      expect((await getBudget().expect(200)).body).toMatchObject({
        used: 30000,
        sentCount: 1,
      });
    });

    it('shows an empty week with zero counts', async () => {
      expect(await results()).toEqual({
        weekStart: '2026-11-30',
        budget: null,
        used: 0,
        counts: { accepted: 0, waiting: 0, declined: 0 },
        bids: [],
      });
    });
  });
});
