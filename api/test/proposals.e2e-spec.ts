import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import {
  addVersion,
  createOffer,
  type TestOfferInput,
} from './helpers/create-offer';
import { seedBidOffer } from './helpers/bids';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { OTHER, STRANGER, USER_A } from './support/fake-token-verifier';

const auth = { Authorization: 'Bearer user-a' };
const T0 = new Date('2026-12-01T00:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
// 조회수 보상만 있는 조건.
const PER_VIEW_TERMS = {
  voucherName: null,
  voucherValue: null,
  voucherPeople: null,
  viewRatePerThousand: 2000,
  perViewCap: 60000,
} as const;

interface RowBody {
  offerId: string;
  initiatedBy: 'STORE' | 'CREATOR';
  counterpart: { name: string; photoUrl: string | null };
  group: 'MY_TURN' | 'WAITING' | 'ENDED';
  version: number;
  counter: boolean;
  format: string;
  pieces: number;
  daysLeft: number | null;
  endKind: 'AGREED' | 'ENDED' | 'EXPIRED' | null;
  endReason: string | null;
  collaborationId: string | null;
  seenByCounterpart: boolean;
  seenAt: string | null;
}
interface VersionBody {
  number: number;
  authorParty: string;
  terms: {
    fixedCash: number;
    voucherValue: number | null;
    format: string;
    viewRatePerThousand: number | null;
    perViewCap: number | null;
    maxCashBurden: number;
  };
  idea: string | null;
  deliveryDueDate: string | null;
}
interface DetailBody {
  offerId: string;
  status: string;
  myParty: string;
  group: string;
  latest: VersionBody;
  previous: VersionBody | null;
  changed: string[];
  store: { id: string; name: string; recruitLine: string | null };
  counterpart: { userId: string; name: string; photoUrl: string | null };
  feeRate: number;
  needsInstagram: boolean;
  expiresAt: string;
  endKind: string | null;
  endReason: string | null;
  collaborationId: string | null;
  seenByCounterpart: boolean;
  seenAt: string | null;
}

describe('proposals', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;

  const setRole = (role: 'STORE' | 'CREATOR') =>
    request(server).patch('/me/role').set(auth).send({ role }).expect(200);
  const list = (tab: string) =>
    request(server).get(`/offers/proposals?tab=${tab}`).set(auth);
  const rowsOf = async (tab: 'active' | 'ended'): Promise<RowBody[]> =>
    (await list(tab).expect(200)).body as RowBody[];
  const detail = (id: string) => request(server).get(`/offers/${id}`).set(auth);

  async function seedCreator(name = '다른 크리에이터'): Promise<string> {
    const userId = randomUUID();
    await prisma.user.create({ data: { id: userId, role: 'CREATOR' } });
    await prisma.creatorProfile.create({
      data: { userId, displayName: name, ...REGION },
    });
    return userId;
  }

  async function seedStore(
    ownerId: string,
    name = '남의 가게',
  ): Promise<string> {
    const store = await prisma.store.create({
      data: {
        ownerId,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name,
        neighborhood: '성수동',
        regionSido: REGION.regionSido,
        regionSigungu: REGION.regionSigungu,
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
        publishedAt: T0,
      },
    });
    return store.id;
  }

  // 내 가게(user-a, 사장님). 역할을 바꾼 뒤 직접 만든다.
  async function seedMyStore(): Promise<string> {
    await setRole('STORE');
    return seedStore(USER_A, '한그릇 라멘');
  }

  async function seedOtherStore(name = '남의 가게'): Promise<string> {
    const ownerId = randomUUID();
    await prisma.user.create({ data: { id: ownerId, role: 'STORE' } });
    return seedStore(ownerId, name);
  }

  function seedOffer(
    storeId: string,
    creatorId: string,
    over: Partial<TestOfferInput> = {},
  ) {
    return createOffer(prisma, {
      storeId,
      creatorId,
      format: 'REELS',
      voucherName: '식사권',
      voucherValue: 40000,
      voucherPeople: 2,
      status: 'SENT',
      expiresAt: new Date(clock.now().getTime() + 3 * DAY),
      createdAt: clock.now(),
      ...over,
    });
  }

  // 크리에이터가 시작한 오퍼: 판본 1은 가게, 판본 2는 크리에이터이고 차례는 사장님이다.
  async function seedCreatorStarted(
    storeId: string,
    creatorId: string,
    over: Partial<TestOfferInput> = {},
  ) {
    const offer = await seedOffer(storeId, creatorId, {
      initiatedBy: 'STORE',
      turn: 'CREATOR',
      ...over,
    });
    await addVersion(prisma, offer.id, 'CREATOR', { fixedCash: 30000 });
    return offer;
  }

  // 입찰 수수료율을 보통 오퍼와 다른 값으로 띄워, 미리 보기가 어느 키를 읽었는지 가린다.
  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    // 설정은 AppModule을 import할 때 읽으므로 환경 변수 대신 만든 앱의 설정에 넣는다.
    app.get(ConfigService).set('FEE_RATE_BID', 12);
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(T0);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token or a bad tab', async () => {
    await request(server).get('/offers/proposals?tab=active').expect(401);
    await request(server).get(`/offers/${randomUUID()}`).expect(401);
    await setRole('STORE');
    await list('all').expect(400);
    await request(server).get('/offers/proposals').set(auth).expect(400);
  });

  it('refuses an account without a role', async () => {
    await request(server)
      .get('/me')
      .set(auth)
      .expect(200)
      .then((res) =>
        expect(res.body).toMatchObject({ id: USER_A, role: null }),
      );
    await list('active').expect(403);
  });

  // 사장님은 user-a, 오퍼를 받는 크리에이터는 user-b, 가게 페이지에서 먼저 제안하는 크리에이터는 user-c다.
  it('tells which side started each proposal', async () => {
    const authB = { Authorization: 'Bearer user-b' };
    const authC = { Authorization: 'Bearer user-c' };
    const storeId = await seedMyStore();
    for (const userId of [OTHER, STRANGER]) {
      await prisma.user.create({ data: { id: userId, role: 'CREATOR' } });
      await prisma.creatorProfile.create({
        data: { userId, displayName: '하루 한 컵', ...REGION },
      });
    }
    const { id: sent } = (
      await request(server)
        .post('/offers')
        .set(auth)
        .send({ creatorId: OTHER, format: 'REELS', reward: { voucher: {} } })
        .expect(201)
    ).body as { id: string };
    const { offerId: proposed } = (
      await request(server)
        .post(`/stores/${storeId}/proposals`)
        .set(authC)
        .send({ format: 'REELS', reward: { voucher: {}, fixedCash: 30000 } })
        .expect(201)
    ).body as { offerId: string };
    const initiatorsOf = async (headers: Record<string, string>) =>
      Object.fromEntries(
        (
          (
            await request(server)
              .get('/offers/proposals?tab=active')
              .set(headers)
              .expect(200)
          ).body as RowBody[]
        ).map((row) => [row.offerId, row.initiatedBy]),
      );

    expect(await initiatorsOf(auth)).toEqual({
      [sent]: 'STORE',
      [proposed]: 'CREATOR',
    });
    expect(await initiatorsOf(authB)).toEqual({ [sent]: 'STORE' });
    expect(await initiatorsOf(authC)).toEqual({ [proposed]: 'CREATOR' });
  });

  it('closes the offer room when the expiry is discovered on read', async () => {
    // 응답 기한 작업 없이 시계만 7일을 넘긴 뒤 제안함·받은 오퍼를 읽는다(읽을 때 만료).
    const authB = { Authorization: 'Bearer user-b' };
    await seedMyStore();
    await prisma.user.create({ data: { id: OTHER, role: 'CREATOR' } });
    await prisma.creatorProfile.create({
      data: { userId: OTHER, displayName: '하루 한 컵', ...REGION },
    });
    const { id: offerId } = (
      await request(server)
        .post('/offers')
        .set(auth)
        .send({ creatorId: OTHER, format: 'REELS', reward: { voucher: {} } })
        .expect(201)
    ).body as { id: string };
    const roomOf = () =>
      prisma.conversation.findUniqueOrThrow({
        where: { offerId },
        include: { messages: { orderBy: { seq: 'asc' } } },
      });
    expect((await roomOf()).status).toBe('OPEN');

    clock.advance(7 * DAY);
    await Promise.all([
      rowsOf('ended'),
      request(server).get('/offers/received?tab=new').set(authB).expect(200),
      request(server).get('/offers/proposals?tab=ended').set(authB).expect(200),
    ]);
    await detail(offerId).expect(200);
    await rowsOf('active');

    expect(
      (await prisma.offer.findUniqueOrThrow({ where: { id: offerId } })).status,
    ).toBe('EXPIRED');
    const room = await roomOf();
    expect(room).toMatchObject({
      status: 'CLOSED',
      closedReason: 'OFFER_ENDED',
      collaborationId: null,
    });
    expect(room.messages.map((m) => m.systemCode)).toEqual([
      'OFFER_SENT',
      'OFFER_ENDED',
    ]);
    await request(server)
      .post(`/conversations/${room.id}/messages`)
      .set(authB)
      .send({ clientId: randomUUID(), kind: 'TEXT', text: '안녕하세요' })
      .expect(409);
  });

  describe('as a store owner', () => {
    let storeId: string;
    beforeEach(async () => {
      storeId = await seedMyStore();
    });

    it('groups an offer by whose turn it is', async () => {
      const waitingCreator = await seedCreator('기다리는 사람');
      const answerCreator = await seedCreator('답할 사람');
      // 사장님이 방금 보낸 오퍼(판본 1, 차례는 크리에이터)와 크리에이터가 역제안한 오퍼(차례는 사장님).
      const waiting = await seedOffer(storeId, waitingCreator, {
        createdAt: new Date(T0.getTime() + 2 * HOUR),
      });
      const mine = await seedCreatorStarted(storeId, answerCreator);

      const rows = await rowsOf('active');
      expect(rows.map((row) => [row.offerId, row.group])).toEqual([
        [mine.id, 'MY_TURN'],
        [waiting.id, 'WAITING'],
      ]);
      expect(rows[0]).toMatchObject({
        counterpart: { name: '답할 사람', photoUrl: null },
        version: 2,
        counter: true,
        format: 'REELS',
        pieces: 1,
        daysLeft: null,
        endKind: null,
        endReason: null,
        collaborationId: null,
      });
      expect(rows[1]).toMatchObject({
        counterpart: { name: '기다리는 사람' },
        version: 1,
        counter: false,
        daysLeft: 3,
      });
    });

    it('orders offers in the same group by the latest version', async () => {
      const first = await seedCreator('먼저');
      const second = await seedCreator('나중');
      const older = await seedOffer(storeId, first, {
        createdAt: new Date(T0.getTime() - 5 * HOUR),
      });
      const newer = await seedOffer(storeId, second, {
        createdAt: new Date(T0.getTime() - 1 * HOUR),
      });
      const rows = await rowsOf('active');
      expect(rows.map((row) => row.offerId)).toEqual([newer.id, older.id]);
    });

    it('puts accepted, declined, cancelled and expired offers in the ended tab', async () => {
      const agreed = await seedOffer(storeId, await seedCreator('합의'), {
        status: 'ACCEPTED',
      });
      const declined = await seedOffer(storeId, await seedCreator('거절'), {
        status: 'DECLINED',
        declinedAt: new Date(T0.getTime() - HOUR),
        endReason: 'SCHEDULE',
        endedBy: 'CREATOR',
      });
      const cancelled = await seedOffer(storeId, await seedCreator('취소'), {
        status: 'CANCELLED',
        endReason: 'TERMS',
        endedBy: 'STORE',
      });
      const expired = await seedOffer(storeId, await seedCreator('만료'), {
        status: 'EXPIRED',
      });
      const open = await seedOffer(storeId, await seedCreator('진행'));

      expect((await rowsOf('active')).map((row) => row.offerId)).toEqual([
        open.id,
      ]);
      const ended = await rowsOf('ended');
      const byId = new Map(ended.map((row) => [row.offerId, row]));
      expect(ended).toHaveLength(4);
      expect(byId.get(agreed.id)).toMatchObject({
        group: 'ENDED',
        endKind: 'AGREED',
        daysLeft: null,
      });
      // 거절 이유는 광고주에게 감춘다(설계 F5): 크리에이터가 고른 SCHEDULE이 사장님에게는 NO_REASON으로 보인다.
      expect(byId.get(declined.id)).toMatchObject({
        endKind: 'ENDED',
        endReason: 'NO_REASON',
      });
      expect(byId.get(cancelled.id)).toMatchObject({
        endKind: 'ENDED',
        endReason: 'TERMS',
      });
      expect(byId.get(expired.id)).toMatchObject({
        endKind: 'EXPIRED',
        endReason: null,
      });
    });

    it('counts the days left to answer and zero for less than a day', async () => {
      const a = await seedOffer(storeId, await seedCreator('일 곱'), {
        expiresAt: new Date(T0.getTime() + 7 * DAY),
      });
      const b = await seedOffer(storeId, await seedCreator('이틀 조금'), {
        expiresAt: new Date(T0.getTime() + 1 * DAY + 3 * HOUR),
      });
      const c = await seedOffer(storeId, await seedCreator('몇 시간'), {
        expiresAt: new Date(T0.getTime() + 5 * HOUR),
      });
      const days = new Map(
        (await rowsOf('active')).map((row) => [row.offerId, row.daysLeft]),
      );
      expect(days.get(a.id)).toBe(7);
      expect(days.get(b.id)).toBe(2);
      expect(days.get(c.id)).toBe(0);
    });

    it('marks a row as a counter proposal when the other party wrote version 2 or later', async () => {
      const creatorId = await seedCreator();
      const offer = await seedOffer(storeId, creatorId);
      expect((await rowsOf('active'))[0]).toMatchObject({ counter: false });
      // 크리에이터가 역제안(판본 2)하면 사장님에게는 역제안이다.
      await addVersion(prisma, offer.id, 'CREATOR', { fixedCash: 30000 });
      expect((await rowsOf('active'))[0]).toMatchObject({
        counter: true,
        group: 'MY_TURN',
        version: 2,
      });
      // 사장님이 고쳐 다시 보내면(판본 3) 상대가 쓴 판본이 아니라 역제안이 아니다.
      await addVersion(prisma, offer.id, 'STORE', { fixedCash: 20000 });
      expect((await rowsOf('active'))[0]).toMatchObject({
        counter: false,
        group: 'WAITING',
        version: 3,
      });
    });

    it('keeps a decline from showing until the creator can no longer undo it', async () => {
      const creatorId = await seedCreator();
      const offer = await seedOffer(storeId, creatorId, {
        status: 'DECLINED',
        declinedAt: new Date(T0.getTime() - 10 * 1000),
        endReason: 'NO_REASON',
        endedBy: 'CREATOR',
      });
      expect((await rowsOf('active')).map((row) => row.offerId)).toEqual([
        offer.id,
      ]);
      expect(await rowsOf('ended')).toEqual([]);
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body).toMatchObject({
        status: 'WAITING',
        group: 'WAITING',
        endKind: null,
        endReason: null,
      });
      clock.set(new Date(T0.getTime() + 25 * 1000));
      expect(await rowsOf('active')).toEqual([]);
      expect((await rowsOf('ended'))[0]).toMatchObject({
        endKind: 'ENDED',
        endReason: 'NO_REASON',
      });
    });

    it('expires an overdue offer before listing it', async () => {
      const offer = await seedOffer(storeId, await seedCreator(), {
        expiresAt: new Date(T0.getTime() + HOUR),
      });
      clock.set(new Date(T0.getTime() + 2 * HOUR));
      expect(await rowsOf('active')).toEqual([]);
      expect((await rowsOf('ended'))[0]).toMatchObject({
        offerId: offer.id,
        endKind: 'EXPIRED',
      });
      const stored = await prisma.offer.findUniqueOrThrow({
        where: { id: offer.id },
      });
      expect(stored.status).toBe('EXPIRED');
    });

    it('expires an overdue offer when its detail is read first', async () => {
      const offer = await seedOffer(storeId, await seedCreator(), {
        expiresAt: new Date(T0.getTime() + HOUR),
      });
      clock.set(new Date(T0.getTime() + 2 * HOUR));
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body).toMatchObject({
        group: 'ENDED',
        endKind: 'EXPIRED',
        status: 'EXPIRED',
      });
      const stored = await prisma.offer.findUniqueOrThrow({
        where: { id: offer.id },
      });
      expect(stored.status).toBe('EXPIRED');
    });

    it('still opens the detail for the owner when the store is not published', async () => {
      const offer = await seedOffer(storeId, await seedCreator('하루 한 컵'));
      await prisma.store.update({
        where: { id: storeId },
        data: { status: 'DRAFT' },
      });
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body).toMatchObject({
        myParty: 'STORE',
        store: { id: storeId, name: '한그릇 라멘' },
        counterpart: { name: '하루 한 컵' },
      });
      // 남의 제안은 그대로 404다.
      const elsewhere = await seedOtherStore();
      await prisma.store.update({
        where: { id: elsewhere },
        data: { status: 'DRAFT' },
      });
      const foreign = await seedOffer(elsewhere, await seedCreator());
      await detail(foreign.id).expect(404);
    });

    it('returns the recruit line of the store with the detail', async () => {
      await prisma.store.update({
        where: { id: storeId },
        data: { recruitLine: '사진 잘 찍어 주세요' },
      });
      const offer = await seedOffer(storeId, await seedCreator());
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body.store.recruitLine).toBe('사진 잘 찍어 주세요');
    });

    it('does not list offers of other stores', async () => {
      const elsewhere = await seedOtherStore();
      await seedOffer(elsewhere, await seedCreator());
      expect(await rowsOf('active')).toEqual([]);
      expect(await rowsOf('ended')).toEqual([]);
    });

    it('shows the kind of a bid on its row and detail and previews the bid fee rate', async () => {
      const bid = await seedBidOffer(prisma, {
        storeId,
        creatorId: await seedCreator('입찰 받은 사람'),
        amount: 50000,
        createdAt: clock.now(),
      });
      const regular = await seedOffer(storeId, await seedCreator('보통'));
      const kinds = Object.fromEntries(
        ((await rowsOf('active')) as (RowBody & { kind: string })[]).map(
          (row) => [row.offerId, row.kind],
        ),
      );
      expect(kinds).toEqual({ [bid.id]: 'BID', [regular.id]: 'STANDARD' });

      const bidDetail = (await detail(bid.id).expect(200))
        .body as DetailBody & {
        kind: string;
      };
      expect(bidDetail).toMatchObject({ kind: 'BID', feeRate: 12 });
      expect(bidDetail.latest.terms).toMatchObject({
        fixedCash: 0,
        perViewCap: 50000,
      });
      const regularDetail = (await detail(regular.id).expect(200))
        .body as DetailBody & { kind: string };
      expect(regularDetail).toMatchObject({
        kind: 'STANDARD',
        feeRate: Number(
          app.get(ConfigService).getOrThrow('FEE_RATE_STORE_OFFER'),
        ),
      });
    });

    it('returns the latest and previous versions with the changed fields', async () => {
      const creatorId = await seedCreator('하루 한 컵');
      const offer = await seedOffer(storeId, creatorId);
      await addVersion(prisma, offer.id, 'CREATOR', {
        fixedCash: 30000,
        voucherValue: 50000,
        idea: '신메뉴 소개',
      });
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body).toMatchObject({
        offerId: offer.id,
        status: 'WAITING',
        myParty: 'STORE',
        group: 'MY_TURN',
        changed: ['VOUCHER', 'FIXED_CASH', 'IDEA'],
        store: { id: storeId, name: '한그릇 라멘', recruitLine: null },
        counterpart: { userId: creatorId, name: '하루 한 컵', photoUrl: null },
        needsInstagram: false,
        expiresAt: offer.expiresAt.toISOString(),
        endKind: null,
        endReason: null,
        collaborationId: null,
      });
      expect(body.latest).toMatchObject({
        number: 2,
        authorParty: 'CREATOR',
        terms: { fixedCash: 30000, voucherValue: 50000 },
        idea: '신메뉴 소개',
      });
      expect(body.previous).toMatchObject({
        number: 1,
        authorParty: 'STORE',
        terms: { fixedCash: 0, voucherValue: 40000 },
      });
      expect(body.feeRate).toBe(
        Number(app.get(ConfigService).getOrThrow('FEE_RATE_STORE_OFFER')),
      );
    });

    it('adds the delivery date to the changed fields when it differs from the previous version', async () => {
      const offer = await seedOffer(storeId, await seedCreator());
      await addVersion(prisma, offer.id, 'CREATOR', {
        usageRights: 'STORE_REPOST_3M',
        deliveryDueDate: '2026-12-20',
        idea: '신메뉴 소개',
      });
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      // 화면 순서: 사용권 다음이 납품일이다.
      expect(body.changed).toEqual([
        'USAGE_RIGHTS',
        'DELIVERY_DUE_DATE',
        'IDEA',
      ]);
      expect(body.latest.deliveryDueDate).toBe('2026-12-20');
      expect(body.previous?.deliveryDueDate).toBeNull();
    });

    it('does not mark the delivery date as changed when both versions share it', async () => {
      const offer = await seedOffer(storeId, await seedCreator(), {
        deliveryDueDate: '2026-12-20',
      });
      await addVersion(prisma, offer.id, 'CREATOR', { fixedCash: 30000 });
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body.changed).toEqual(['FIXED_CASH']);
      expect(body.latest.deliveryDueDate).toBe('2026-12-20');
    });

    it('has no previous version and no changed fields for the first version', async () => {
      const offer = await seedOffer(storeId, await seedCreator());
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body).toMatchObject({
        previous: null,
        changed: [],
        group: 'WAITING',
      });
      expect(body.latest.number).toBe(1);
    });

    it('returns the collaboration id for an agreed proposal', async () => {
      const creatorId = await seedCreator();
      const offer = await seedOffer(storeId, creatorId, {
        status: 'ACCEPTED',
        acceptedAt: T0,
        paymentDueAt: new Date(T0.getTime() + 3 * DAY),
      });
      const collaboration = await prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage: 'AWAITING_PAYMENT',
          commissionerId: USER_A,
          creatorId,
          offerId: offer.id,
          storeId,
          terms: { format: 'REELS', pieces: 1, fixedCash: 0 },
          settlementMethod: 'NONE',
        },
      });
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body).toMatchObject({
        status: 'ACCEPTED',
        group: 'ENDED',
        endKind: 'AGREED',
        collaborationId: collaboration.id,
      });
      expect((await rowsOf('ended'))[0]).toMatchObject({
        endKind: 'AGREED',
        collaborationId: collaboration.id,
      });
    });

    it('returns 404 for a proposal I am not part of', async () => {
      const elsewhere = await seedOtherStore();
      const foreign = await seedOffer(elsewhere, await seedCreator());
      const res = await detail(foreign.id).expect(404);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'NOT_FOUND',
      );
      await detail(randomUUID()).expect(404);
      await detail('not-a-uuid').expect(404);
    });

    it('serves the fixed routes before the id route', async () => {
      await request(server).get('/offers/sent').set(auth).expect(200);
      await rowsOf('active');
    });
  });

  describe('as a creator', () => {
    beforeEach(async () => {
      await setRole('CREATOR');
      await prisma.creatorProfile.create({
        data: { userId: USER_A, displayName: '하루 한 컵', ...REGION },
      });
    });

    it('shows the creator both offers received and proposals started', async () => {
      const receivedStore = await seedOtherStore('받은 가게');
      const startedStore = await seedOtherStore('내가 제안한 가게');
      const received = await seedOffer(receivedStore, USER_A, {
        createdAt: new Date(T0.getTime() + HOUR),
      });
      const started = await seedOffer(startedStore, USER_A, {
        initiatedBy: 'STORE',
        turn: 'CREATOR',
      });
      await addVersion(prisma, started.id, 'CREATOR', { fixedCash: 30000 });

      const rows = await rowsOf('active');
      expect(rows.map((row) => [row.offerId, row.group])).toEqual([
        [received.id, 'MY_TURN'],
        [started.id, 'WAITING'],
      ]);
      expect(rows[0]).toMatchObject({
        counterpart: { name: '받은 가게' },
        counter: false,
        version: 1,
      });
      // 내가 쓴 판본이 최신이라 내 쪽에서는 역제안이 아니다.
      expect(rows[1]).toMatchObject({
        counterpart: { name: '내가 제안한 가게' },
        counter: false,
        version: 2,
        daysLeft: 3,
      });
    });

    it('shows a decline as ended right away', async () => {
      const store = await seedOtherStore();
      const offer = await seedOffer(store, USER_A, {
        status: 'DECLINED',
        declinedAt: new Date(T0.getTime() - 10 * 1000),
        endReason: 'NO_REASON',
        endedBy: 'CREATOR',
      });
      expect(await rowsOf('active')).toEqual([]);
      expect((await rowsOf('ended'))[0]).toMatchObject({
        offerId: offer.id,
        endKind: 'ENDED',
        endReason: 'NO_REASON',
      });
    });

    it('does not list offers sent to other creators', async () => {
      const store = await seedOtherStore();
      await seedOffer(store, await seedCreator());
      expect(await rowsOf('active')).toEqual([]);
    });

    it('returns the detail with the store as the counterpart', async () => {
      const store = await seedOtherStore('성수 카페');
      const ownerId = (
        await prisma.store.findUniqueOrThrow({ where: { id: store } })
      ).ownerId;
      const offer = await seedOffer(store, USER_A, PER_VIEW_TERMS);
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body).toMatchObject({
        myParty: 'CREATOR',
        group: 'MY_TURN',
        status: 'WAITING',
        counterpart: { userId: ownerId, name: '성수 카페' },
        store: { id: store, name: '성수 카페' },
        // 조회수 수당이 있는데 인스타그램 연동이 없다.
        needsInstagram: true,
      });
      // 역제안(F6)은 받은 오퍼의 최신 판본 조건에서 시작하므로 크리에이터도 그 조건을 읽는다.
      expect(body.latest).toMatchObject({
        number: 1,
        terms: {
          format: 'REELS',
          viewRatePerThousand: 2000,
          perViewCap: 60000,
          maxCashBurden: 60000,
        },
      });
    });

    it('returns the previous version and the changed fields to the creator too', async () => {
      const store = await seedOtherStore('성수 카페');
      const offer = await seedOffer(store, USER_A);
      await addVersion(prisma, offer.id, 'CREATOR', {
        fixedCash: 30000,
        voucherValue: 50000,
        idea: '신메뉴 소개',
      });
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body).toMatchObject({
        myParty: 'CREATOR',
        changed: ['VOUCHER', 'FIXED_CASH', 'IDEA'],
      });
      expect(body.latest).toMatchObject({
        number: 2,
        authorParty: 'CREATOR',
        terms: { fixedCash: 30000, voucherValue: 50000 },
      });
      expect(body.previous).toMatchObject({
        number: 1,
        authorParty: 'STORE',
        terms: { fixedCash: 0, voucherValue: 40000 },
      });
    });

    it('expires an overdue offer when the creator reads its detail first', async () => {
      const store = await seedOtherStore();
      const offer = await seedOffer(store, USER_A, {
        expiresAt: new Date(T0.getTime() + HOUR),
      });
      clock.set(new Date(T0.getTime() + 2 * HOUR));
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body).toMatchObject({ group: 'ENDED', endKind: 'EXPIRED' });
      const stored = await prisma.offer.findUniqueOrThrow({
        where: { id: offer.id },
      });
      expect(stored.status).toBe('EXPIRED');
    });

    it('returns the recruit line of the store to the creator', async () => {
      const store = await seedOtherStore('성수 카페');
      await prisma.store.update({
        where: { id: store },
        data: { recruitLine: '주말 촬영 가능한 분' },
      });
      const offer = await seedOffer(store, USER_A);
      const body = (await detail(offer.id).expect(200)).body as DetailBody;
      expect(body.store.recruitLine).toBe('주말 촬영 가능한 분');
    });

    it('returns 404 for a proposal I am not part of', async () => {
      const store = await seedOtherStore();
      const foreign = await seedOffer(store, await seedCreator());
      await detail(foreign.id).expect(404);
    });
  });
  // 받는 쪽이 최신 판본을 열면 보낸 쪽에게 "상대가 봤어요"가 보인다(설계 6장, R15).
  // 사장님은 user-a, 크리에이터는 user-b, 제3자는 user-c다.
  describe('seen by the counterpart', () => {
    const authB = { Authorization: 'Bearer user-b' };
    const authC = { Authorization: 'Bearer user-c' };
    let storeId: string;

    const markSeen = (
      headers: Record<string, string>,
      id: string,
      body: Record<string, unknown>,
    ) => request(server).post(`/offers/${id}/seen`).set(headers).send(body);
    const seenOf = async (id: string) => {
      const row = await prisma.offer.findUniqueOrThrow({ where: { id } });
      return { seenVersion: row.seenVersion, seenAt: row.seenAt };
    };
    const detailAs = async (
      headers: Record<string, string>,
      id: string,
    ): Promise<DetailBody> =>
      (await request(server).get(`/offers/${id}`).set(headers).expect(200))
        .body as DetailBody;
    const rowAs = async (
      headers: Record<string, string>,
      id: string,
    ): Promise<RowBody | undefined> =>
      (
        (
          await request(server)
            .get('/offers/proposals?tab=active')
            .set(headers)
            .expect(200)
        ).body as RowBody[]
      ).find((row) => row.offerId === id);
    const NOT_SEEN = { seenByCounterpart: false, seenAt: null };

    beforeEach(async () => {
      storeId = await seedMyStore();
      await prisma.user.create({ data: { id: OTHER, role: 'CREATOR' } });
      await prisma.creatorProfile.create({
        data: { userId: OTHER, displayName: '하루 한 컵', ...REGION },
      });
    });

    it('marks the latest version as seen when the recipient opens it', async () => {
      const offer = await seedOffer(storeId, OTHER);
      // 상세를 읽는 것(GET)만으로는 기록하지 않는다.
      await detailAs(authB, offer.id);
      await rowAs(authB, offer.id);
      expect(await seenOf(offer.id)).toEqual({
        seenVersion: null,
        seenAt: null,
      });

      const res = await markSeen(authB, offer.id, { version: 1 }).expect(204);
      expect(res.text).toBe('');
      expect(await seenOf(offer.id)).toEqual({ seenVersion: 1, seenAt: T0 });

      // 같은 판본을 다시 봐도 처음 본 시각을 지킨다.
      clock.advance(HOUR);
      await markSeen(authB, offer.id, { version: 1 }).expect(204);
      expect(await seenOf(offer.id)).toEqual({ seenVersion: 1, seenAt: T0 });
    });

    it('ignores a seen call from the author of the latest version', async () => {
      const offer = await seedOffer(storeId, OTHER);
      await markSeen(auth, offer.id, { version: 1 }).expect(204);
      expect(await seenOf(offer.id)).toEqual({
        seenVersion: null,
        seenAt: null,
      });
      expect(await detailAs(auth, offer.id)).toMatchObject(NOT_SEEN);
    });

    it('ignores a seen call for an older version', async () => {
      const offer = await seedOffer(storeId, OTHER);
      await addVersion(prisma, offer.id, 'CREATOR', { fixedCash: 30000 });
      // 판본 2는 크리에이터가 써서 사장님이 받는 쪽이다. 앞 판본이나 없는 판본 번호는 기록하지 않는다.
      await markSeen(auth, offer.id, { version: 1 }).expect(204);
      await markSeen(auth, offer.id, { version: 3 }).expect(204);
      expect(await seenOf(offer.id)).toEqual({
        seenVersion: null,
        seenAt: null,
      });
      await markSeen(auth, offer.id, { version: 2 }).expect(204);
      expect(await seenOf(offer.id)).toEqual({ seenVersion: 2, seenAt: T0 });
    });

    it('ignores a seen call on a proposal that is no longer open', async () => {
      const accepted = await seedOffer(storeId, OTHER, {
        status: 'ACCEPTED',
        acceptedAt: T0,
      });
      // 같은 쌍에 열린 오퍼는 하나라 기한이 지난 오퍼는 다른 가게의 것이다. user-b는 두 오퍼 모두 받는 쪽이다.
      const expired = await seedOffer(await seedOtherStore(), OTHER, {
        expiresAt: new Date(T0.getTime() - HOUR),
      });
      await markSeen(authB, accepted.id, { version: 1 }).expect(204);
      await markSeen(authB, expired.id, { version: 1 }).expect(204);
      for (const id of [accepted.id, expired.id]) {
        expect(await seenOf(id)).toEqual({ seenVersion: null, seenAt: null });
      }
    });

    it('shows the sender that the other side saw the latest version', async () => {
      const offer = await seedOffer(storeId, OTHER);
      expect(await rowAs(auth, offer.id)).toMatchObject(NOT_SEEN);
      expect(await detailAs(auth, offer.id)).toMatchObject(NOT_SEEN);

      await markSeen(authB, offer.id, { version: 1 }).expect(204);

      const seen = { seenByCounterpart: true, seenAt: T0.toISOString() };
      expect(await rowAs(auth, offer.id)).toMatchObject(seen);
      expect(await detailAs(auth, offer.id)).toMatchObject(seen);
      // 받는 쪽에게는 보이지 않는다.
      expect(await rowAs(authB, offer.id)).toMatchObject(NOT_SEEN);
      expect(await detailAs(authB, offer.id)).toMatchObject(NOT_SEEN);
    });

    it('clears the seen mark when a new version is sent', async () => {
      const offer = await seedOffer(storeId, OTHER);
      await markSeen(authB, offer.id, { version: 1 }).expect(204);
      expect(await detailAs(auth, offer.id)).toMatchObject({
        seenByCounterpart: true,
      });

      // 크리에이터가 판본 2를 내면 판본 1의 읽음은 누구에게도 보이지 않는다.
      await request(server)
        .post(`/offers/${offer.id}/versions`)
        .set(authB)
        .send({ format: 'REELS', reward: { voucher: {}, fixedCash: 30000 } })
        .expect(201);
      expect(await detailAs(auth, offer.id)).toMatchObject(NOT_SEEN);
      expect(await detailAs(authB, offer.id)).toMatchObject(NOT_SEEN);
      expect(await rowAs(authB, offer.id)).toMatchObject(NOT_SEEN);

      clock.advance(HOUR);
      await markSeen(auth, offer.id, { version: 2 }).expect(204);
      expect(await detailAs(authB, offer.id)).toMatchObject({
        seenByCounterpart: true,
        seenAt: new Date(T0.getTime() + HOUR).toISOString(),
      });
      expect(await detailAs(auth, offer.id)).toMatchObject(NOT_SEEN);
    });

    it('returns 404 for a stranger', async () => {
      await prisma.user.create({ data: { id: STRANGER, role: 'CREATOR' } });
      const offer = await seedOffer(storeId, OTHER);
      const res = await markSeen(authC, offer.id, { version: 1 }).expect(404);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'NOT_FOUND',
      );
      await markSeen(authC, randomUUID(), { version: 1 }).expect(404);
      await markSeen(authC, 'not-a-uuid', { version: 1 }).expect(404);
      expect(await seenOf(offer.id)).toEqual({
        seenVersion: null,
        seenAt: null,
      });
    });

    it('rejects a missing token or a bad version', async () => {
      const offer = await seedOffer(storeId, OTHER);
      await request(server)
        .post(`/offers/${offer.id}/seen`)
        .send({ version: 1 })
        .expect(401);
      await markSeen(authB, offer.id, {}).expect(400);
      await markSeen(authB, offer.id, { version: 0 }).expect(400);
      await markSeen(authB, offer.id, { version: 1.5 }).expect(400);
      await markSeen(authB, offer.id, { version: '1' }).expect(400);
    });
  });
});
