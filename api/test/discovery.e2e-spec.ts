import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { OTHER, USER_A } from './support/fake-token-verifier';

// user-a는 역할이 없는 사용자, user-b는 크리에이터다. 가게는 DB에 바로 만든다.
// 사장님의 크리에이터 결정은 store-discovery 시험이 본다.
const authA = { Authorization: 'Bearer user-a' };
const authCreator = { Authorization: 'Bearer user-b' };
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
const PRINCIPLES = {
  fields: ['ACCESSORY'],
  blockedIndustries: [] as string[],
  faceOk: true,
  scriptOk: true,
  honestReview: true,
  feeBand: 'W300K',
  trialDays: 'ANY',
};
// 한국 시간 2026-11-11 12:00.
const NOON = new Date('2026-11-11T03:00:00.000Z');

describe('discovery decisions', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;

  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const setRole = (auth: Record<string, string>, role: string) =>
    request(server).patch('/me/role').set(auth).send({ role }).expect(200);
  const put = (auth: Record<string, string>, body: Record<string, unknown>) =>
    request(server).put('/discovery/decisions').set(auth).send(body);

  // user-b를 크리에이터로 만든다. 원칙이 null이면 원칙 없이 둔다.
  async function makeCreator(
    principles: Record<string, unknown> | null = {},
  ): Promise<void> {
    await setRole(authCreator, 'CREATOR');
    await request(server)
      .put('/creators/me')
      .set(authCreator)
      .send({ displayName: '하루 한 컵', ...REGION })
      .expect(200);
    if (principles) {
      await request(server)
        .put('/creators/me/principles')
        .set(authCreator)
        .send({ ...PRINCIPLES, ...principles })
        .expect(200);
    }
  }

  async function seedStore(name = '한그릇 라멘'): Promise<string> {
    const ownerId = randomUUID();
    await prisma.user.create({ data: { id: ownerId, role: 'STORE' } });
    const store = await prisma.store.create({
      data: {
        ownerId,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name,
        industry: 'FOOD_CAFE',
        ...REGION,
        intro: '작은 가게예요.',
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
        defaultFixedCash: 0,
        publishedAt: new Date('2026-11-01T00:00:00Z'),
      },
    });
    return store.id;
  }

  const decisionRows = () => prisma.swipeDecision.findMany();

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(NOON);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token', async () => {
    await request(server).put('/discovery/decisions').send({}).expect(401);
    await request(server).put('/discovery/decisions/pass-reason').expect(401);
    await request(server).delete('/discovery/decisions/last').expect(401);
    await request(server)
      .put(`/discovery/store-passes/${randomUUID()}`)
      .expect(401);
  });

  it('rejects a decision on a campaign card', async () => {
    await makeCreator();
    const res = await put(authCreator, {
      targetKind: 'CAMPAIGN',
      targetId: randomUUID(),
      decision: 'LIKE',
    }).expect(400);
    expect(codeOf(res)).toBe('VALIDATION_FAILED');
    expect(await decisionRows()).toHaveLength(0);
  });

  it('no longer serves received proposals, inquiries, interests or comparison', async () => {
    await makeCreator();
    await request(server)
      .get('/discovery/received-proposals')
      .set(authCreator)
      .expect(404);
    await request(server)
      .post(`/discovery/received-proposals/${randomUUID()}/inquiry`)
      .set(authCreator)
      .send({ message: '안녕하세요' })
      .expect(404);
    await request(server)
      .get('/discovery/interests')
      .set(authCreator)
      .expect(404);
    await request(server)
      .get(`/discovery/compare?a=${randomUUID()}&b=${randomUUID()}`)
      .set(authCreator)
      .expect(404);
  });

  describe('who may decide', () => {
    it('refuses a decision from a user without a role', async () => {
      const res = await put(authA, {
        targetKind: 'CREATOR',
        targetId: OTHER,
        decision: 'LIKE',
      }).expect(403);
      expect(codeOf(res)).toBe('FORBIDDEN');
      expect(await decisionRows()).toHaveLength(0);
    });

    it('refuses a creator deciding on a creator', async () => {
      await makeCreator();
      await put(authCreator, {
        targetKind: 'CREATOR',
        targetId: USER_A,
        decision: 'LIKE',
      }).expect(400);
    });
  });

  describe('pass, pass reason and undo', () => {
    it('saves a pass reason for a store pass', async () => {
      await makeCreator();
      const storeId = await seedStore();
      await request(server)
        .put(`/discovery/store-passes/${storeId}`)
        .set(authCreator)
        .expect(204);
      await request(server)
        .put('/discovery/decisions/pass-reason')
        .set(authCreator)
        .send({ targetKind: 'STORE', targetId: storeId, reason: 'REGION' })
        .expect(204);
      const [row] = await decisionRows();
      expect(row).toMatchObject({
        actorId: OTHER,
        targetKind: 'STORE',
        targetId: storeId,
        campaignId: null,
        decision: 'PASS',
        passReason: 'REGION',
      });
    });

    it('refuses a pass reason for a kind that the role cannot pass', async () => {
      await makeCreator();
      await request(server)
        .put('/discovery/decisions/pass-reason')
        .set(authCreator)
        .send({ targetKind: 'CREATOR', targetId: USER_A, reason: 'MOOD' })
        .expect(400);
      await request(server)
        .put('/discovery/decisions/pass-reason')
        .set(authCreator)
        .send({ targetKind: 'CAMPAIGN', targetId: randomUUID(), reason: 'FEE' })
        .expect(400);
    });

    it('returns 404 when passing a store that is not published or does not exist', async () => {
      await makeCreator();
      await request(server)
        .put(`/discovery/store-passes/${randomUUID()}`)
        .set(authCreator)
        .expect(404);
      await request(server)
        .put('/discovery/store-passes/not-a-uuid')
        .set(authCreator)
        .expect(400);
    });

    it('keeps the stored pass when the same store pass is sent twice', async () => {
      await makeCreator();
      const storeId = await seedStore();
      const send = () =>
        request(server)
          .put(`/discovery/store-passes/${storeId}`)
          .set(authCreator)
          .expect(204);
      await send();
      await request(server)
        .put('/discovery/decisions/pass-reason')
        .set(authCreator)
        .send({ targetKind: 'STORE', targetId: storeId, reason: 'REGION' })
        .expect(204);
      await send();
      const rows = await decisionRows();
      expect(rows).toHaveLength(1);
      expect(rows[0].passReason).toBe('REGION');
    });

    it('undoes a store pass', async () => {
      await makeCreator();
      const storeId = await seedStore();
      await request(server)
        .put(`/discovery/store-passes/${storeId}`)
        .set(authCreator)
        .expect(204);
      const res = await request(server)
        .delete('/discovery/decisions/last')
        .set(authCreator)
        .expect(200);
      expect(res.body).toEqual({ targetKind: 'STORE', targetId: storeId });
      expect(await decisionRows()).toHaveLength(0);
    });

    it('refuses undo for a user without a role', async () => {
      await request(server)
        .delete('/discovery/decisions/last')
        .set(authA)
        .expect(403);
    });
  });
});
