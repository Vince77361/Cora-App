import { INestApplication } from '@nestjs/common';
import { PlaceLinkStatus, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { OTHER, STRANGER, USER_A } from './support/fake-token-verifier';

// 광고주 둘(USER_A=user-a, OTHER=user-b)과 크리에이터 하나(STRANGER=user-c)다.
const owner = { Authorization: 'Bearer user-a' };
const otherOwner = { Authorization: 'Bearer user-b' };
const creator = { Authorization: 'Bearer user-c' };
const POST = 'https://blog.naver.com/someone/223000000001';
const SIGNALS = {
  refName: '하루 카페 본점',
  refAddress: '서울특별시 성동구 서울숲2길 10',
  distanceM: null,
  name: 'SIMILAR',
  road: 'UNKNOWN',
  phone: 'SAME',
  handle: false,
  franchise: false,
  rulesVersion: 1,
};

jest.setTimeout(30000);

describe('place links (post to store matching)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let storeA: string;
  let storeB: string;

  async function createStore(ownerId: string, name: string): Promise<string> {
    await prisma.user.upsert({
      where: { id: ownerId },
      update: { role: 'STORE' },
      create: { id: ownerId, role: 'STORE' },
    });
    const store = await prisma.store.create({
      data: {
        ownerId,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name,
        regionSido: '서울특별시',
        regionSigungu: '성동구',
        defaultFormat: 'REELS',
        publishedAt: new Date(),
      },
    });
    return store.id;
  }

  function link(
    storeId: string,
    externalId: string,
    over: {
      status?: PlaceLinkStatus;
      method?: 'OWNER_LINK' | 'SCORE_AUTO' | 'CONFIRM_CARD' | 'OPERATOR';
    } = {},
  ) {
    return prisma.storePlaceLink.create({
      data: {
        storeId,
        source: 'NAVER_PLACE',
        externalId,
        method: over.method ?? 'CONFIRM_CARD',
        status: over.status ?? 'PENDING',
        score: 55,
        signals: SIGNALS,
        evidenceUrl: POST,
      },
    });
  }

  const post = (path: string, headers: Record<string, string> = owner) =>
    request(server).post(`/stores/me/place-links/${path}`).set(headers);

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    storeA = await createStore(USER_A, '하루 카페');
    storeB = await createStore(OTHER, '다른 가게');
    await prisma.user.upsert({
      where: { id: STRANGER },
      update: { role: 'CREATOR' },
      create: { id: STRANGER, role: 'CREATOR' },
    });
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('lists only my pending cards', async () => {
    const mine = await link(storeA, '1001');
    await link(storeA, '1002', { status: 'LINKED' });
    await link(storeA, '1003', { status: 'REJECTED' });
    await link(storeB, '1004');
    const res = await request(server)
      .get('/stores/me/place-links/pending')
      .set(owner)
      .expect(200);
    expect(res.body).toEqual({
      items: [
        {
          id: mine.id,
          status: 'PENDING',
          refName: '하루 카페 본점',
          refAddress: '서울특별시 성동구 서울숲2길 10',
          postUrl: POST,
          storeName: '하루 카페',
        },
      ],
    });
  });

  it('requires a login', async () => {
    await request(server).get('/stores/me/place-links/pending').expect(401);
  });

  it('returns 404 when another advertiser answers my card', async () => {
    const mine = await link(storeA, '2001');
    const linked = await link(storeA, '2002', {
      status: 'LINKED',
      method: 'SCORE_AUTO',
    });
    await post(`${mine.id}/confirm`, otherOwner).expect(404);
    await post(`${mine.id}/reject`, otherOwner).expect(404);
    await post(`${linked.id}/unlink`, otherOwner).expect(404);
    // 없는 uuid도 같은 404다. uuid가 아닌 값은 400이다.
    await post('00000000-0000-4000-8000-000000000000/confirm').expect(404);
    await post('not-a-uuid/confirm').expect(400);
    const rows = await prisma.storePlaceLink.findMany({
      orderBy: { externalId: 'asc' },
    });
    expect(rows.map((r) => r.status)).toEqual(['PENDING', 'LINKED']);
    expect(rows.every((r) => r.confirmedBy === null)).toBe(true);
  });

  it('returns 403 for a creator', async () => {
    const mine = await link(storeA, '3001');
    await request(server)
      .get('/stores/me/place-links/pending')
      .set(creator)
      .expect(403);
    await post(`${mine.id}/confirm`, creator).expect(403);
    await post(`${mine.id}/reject`, creator).expect(403);
    await post(`${mine.id}/unlink`, creator).expect(403);
  });

  it('confirms a card and then refuses the opposite answer with 409', async () => {
    const mine = await link(storeA, '4001');
    const res = await post(`${mine.id}/confirm`).expect(200);
    expect(res.body).toMatchObject({ id: mine.id, status: 'LINKED' });
    // 같은 답은 그대로 200이다.
    await post(`${mine.id}/confirm`).expect(200);
    const conflict = await post(`${mine.id}/reject`).expect(409);
    expect(conflict.body).toMatchObject({
      error: { code: 'CONFLICT', message: '이미 답한 확인이에요.' },
    });
    const row = await prisma.storePlaceLink.findUniqueOrThrow({
      where: { id: mine.id },
    });
    expect(row).toMatchObject({
      status: 'LINKED',
      method: 'CONFIRM_CARD',
      confirmedBy: USER_A,
    });
    expect(row.confirmedAt).not.toBeNull();
  });

  it('rejects a card and unlinks an automatic link', async () => {
    const pending = await link(storeA, '5001');
    await post(`${pending.id}/reject`).expect(200);
    const auto = await link(storeA, '5002', {
      status: 'LINKED',
      method: 'SCORE_AUTO',
    });
    const res = await post(`${auto.id}/unlink`).expect(200);
    expect(res.body).toMatchObject({ id: auto.id, status: 'REJECTED' });
    const ownerLinked = await link(storeA, '5003', {
      status: 'LINKED',
      method: 'OWNER_LINK',
    });
    const refused = await post(`${ownerLinked.id}/unlink`).expect(409);
    expect(refused.body).toMatchObject({
      error: { message: '이 연결은 여기서 뗄 수 없어요.' },
    });
  });

  it('lets only one of two advertisers link the same place at the same time', async () => {
    const a = await link(storeA, '6001');
    const b = await link(storeB, '6001');
    const [resA, resB] = await Promise.all([
      post(`${a.id}/confirm`, owner),
      post(`${b.id}/confirm`, otherOwner),
    ]);
    expect([resA.status, resB.status].sort()).toEqual([200, 409]);
    const loser = resA.status === 409 ? resA : resB;
    expect(loser.body).toMatchObject({
      error: { message: '다른 가게에 이미 연결된 곳이에요.' },
    });
    const rows = await prisma.storePlaceLink.findMany({
      where: { source: 'NAVER_PLACE', externalId: '6001' },
    });
    expect(rows.filter((r) => r.status === 'LINKED')).toHaveLength(1);
    // 진 쪽은 대기로 남는다.
    expect(rows.filter((r) => r.status === 'PENDING')).toHaveLength(1);
  });
});
