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

  it('fills expected views from settled views, else followers', async () => {
    const other = await seedOtherStore();
    const settled = await creator({ name: '정산 있음', followers: 100000 });
    for (const finalViews of [4000, 8000, null]) {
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
});
