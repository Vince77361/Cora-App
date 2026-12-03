import { OfferStatus } from '@prisma/client';
import { bidWeek } from '../../src/collab/bids/bid-rules';
import { BidsRepository } from '../../src/collab/bids/bids.repository';
import {
  seedBidCollaboration,
  seedBidCreator,
  seedBidOffer,
} from '../helpers/bids';
import { createOffer } from '../helpers/create-offer';
import { prisma } from './setup-db';

const OWNER = '88888888-8888-4888-8888-888888888881';
const CREATOR = '88888888-8888-4888-8888-888888888882';
const CREATOR_2 = '88888888-8888-4888-8888-888888888883';
// 한국 시간 월요일(2026-11-30)이 주 시작이다. DATE 열이라 날짜만 남는다.
const WEEK = new Date('2026-11-30T00:00:00.000Z');
const NEXT_WEEK = new Date('2026-12-07T00:00:00.000Z');

let storeId: string;

beforeEach(async () => {
  // setup-db가 매 테스트 전에 모든 표를 비우므로 기준 데이터를 다시 만든다.
  await prisma.user.createMany({
    data: [
      { id: OWNER, role: 'STORE' },
      { id: CREATOR, role: 'CREATOR' },
      { id: CREATOR_2, role: 'CREATOR' },
    ],
  });
  storeId = (await prisma.store.create({ data: { ownerId: OWNER } })).id;
});

function offer(
  creatorId: string,
  over: { kind?: 'STANDARD' | 'BID'; bidAmount?: number | null } = {},
) {
  return createOffer(prisma, {
    storeId,
    creatorId,
    status: 'SENT',
    expiresAt: new Date('2026-12-03T00:00:00Z'),
    ...over,
  });
}

describe('bidding schema', () => {
  it('defaults existing and new offers to the STANDARD kind with no bid amount', async () => {
    await offer(CREATOR);
    // Prisma 기본값이 아니라 DB 열 기본값을 보려고 kind를 빼고 직접 넣은 행도 확인한다(배포 전 오퍼와 같은 모양).
    const existing = await offer(CREATOR_2);
    await prisma.$executeRaw`
      UPDATE offers SET kind = DEFAULT WHERE id = ${existing.id}::uuid`;
    const rows = await prisma.$queryRaw<
      { kind: string; bid_amount: number | null }[]
    >`SELECT kind::text AS kind, bid_amount FROM offers ORDER BY created_at`;
    expect(rows).toEqual([
      { kind: 'STANDARD', bid_amount: null },
      { kind: 'STANDARD', bid_amount: null },
    ]);
  });

  it('keeps a BID offer with its bid amount', async () => {
    const row = await offer(CREATOR, { kind: 'BID', bidAmount: 50000 });
    expect(row).toMatchObject({ kind: 'BID', bidAmount: 50000 });
  });

  it('rejects a BID offer without a bid amount and a STANDARD offer with one', async () => {
    await expect(offer(CREATOR, { kind: 'BID' })).rejects.toThrow(
      /offers_bid_amount_check/,
    );
    await expect(
      offer(CREATOR_2, { kind: 'STANDARD', bidAmount: 30000 }),
    ).rejects.toThrow(/offers_bid_amount_check/);
  });

  it('keeps one budget per store and week', async () => {
    await prisma.bidBudget.create({
      data: { storeId, weekStart: WEEK, amount: 300000 },
    });
    await expect(
      prisma.bidBudget.create({
        data: { storeId, weekStart: WEEK, amount: 500000 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.bidBudget.create({
        data: { storeId, weekStart: NEXT_WEEK, amount: 500000 },
      }),
    ).resolves.toMatchObject({ weekStart: NEXT_WEEK, amount: 500000 });
  });

  it('keeps one pass per store, creator and week', async () => {
    await prisma.bidPass.create({
      data: { storeId, creatorId: CREATOR, weekStart: WEEK },
    });
    await expect(
      prisma.bidPass.create({
        data: { storeId, creatorId: CREATOR, weekStart: WEEK },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.bidPass.create({
        data: { storeId, creatorId: CREATOR_2, weekStart: WEEK },
      }),
    ).resolves.toBeDefined();
    await expect(
      prisma.bidPass.create({
        data: { storeId, creatorId: CREATOR, weekStart: NEXT_WEEK },
      }),
    ).resolves.toBeDefined();
  });
});

// 한국 시간 2026-12-01(화) 09:00. 이번 주는 2026-11-30(월) 0시(KST)부터 7일이다.
const NOW = new Date('2026-12-01T00:00:00.000Z');
const SECOND = 1000;
const DAY = 24 * 60 * 60 * SECOND;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const later = (ms: number) => new Date(NOW.getTime() + ms);

describe('BidsRepository', () => {
  const repo = new BidsRepository(prisma as never);
  const week = bidWeek(NOW);

  beforeEach(async () => {
    // 입찰 조건은 광고주 기본 조건에서 만들므로 조회수 단가가 있어야 한다.
    await prisma.store.update({
      where: { id: storeId },
      data: { defaultFormat: 'REELS', defaultViewRatePerThousand: 2000 },
    });
  });

  // 입찰 하나에 크리에이터 하나: 열린 오퍼 유일 인덱스에 걸리지 않게 줄마다 새 사람에게 보낸다.
  async function bid(
    amount: number,
    over: {
      status?: OfferStatus;
      createdAt?: Date;
      expiresAt?: Date;
      declinedAt?: Date | null;
      paymentDueAt?: Date | null;
      store?: string;
    } = {},
  ) {
    const creatorId = await seedBidCreator(prisma, { name: '크리에이터' });
    const { store, ...rest } = over;
    return seedBidOffer(prisma, {
      storeId: store ?? storeId,
      creatorId,
      amount,
      createdAt: over.createdAt ?? ago(DAY),
      ...rest,
    });
  }

  it('sums committed bid amounts by the budget table rules', async () => {
    // 센다: 응답 기한 안의 보냄.
    await bid(30000, { expiresAt: later(DAY) });
    // 세지 않는다: 기한이 지났지만 아직 만료로 저장되지 않은 보냄(읽을 때 만료).
    await bid(50000, { expiresAt: ago(SECOND) });
    // 센다: 되돌리기 30초 안의 거절.
    await bid(50000, { status: 'DECLINED', declinedAt: ago(10 * SECOND) });
    // 세지 않는다: 되돌리기 30초가 지난 거절.
    await bid(100000, { status: 'DECLINED', declinedAt: ago(31 * SECOND) });
    // 센다: 결제가 승인된 수락(결제 기한이 지났어도).
    const paid = await bid(100000, {
      status: 'ACCEPTED',
      paymentDueAt: ago(DAY),
    });
    await seedBidCollaboration(prisma, {
      offer: paid,
      ownerId: OWNER,
      stage: 'FUNDED',
      paid: true,
    });
    // 센다: 결제 뒤 환급된 수락.
    const refunded = await bid(30000, {
      status: 'ACCEPTED',
      paymentDueAt: ago(DAY),
    });
    await seedBidCollaboration(prisma, {
      offer: refunded,
      ownerId: OWNER,
      stage: 'REFUNDED',
      paid: true,
    });
    // 센다: 결제 뒤 취소된 수락.
    const paidCancelled = await bid(50000, {
      status: 'ACCEPTED',
      paymentDueAt: later(DAY),
    });
    await seedBidCollaboration(prisma, {
      offer: paidCancelled,
      ownerId: OWNER,
      stage: 'CANCELLED',
      paid: true,
    });
    // 센다: 결제 전, 결제 기한 안, 취소되지 않음.
    const waiting = await bid(30000, {
      status: 'ACCEPTED',
      paymentDueAt: later(DAY),
    });
    await seedBidCollaboration(prisma, {
      offer: waiting,
      ownerId: OWNER,
      stage: 'AWAITING_PAYMENT',
    });
    // 세지 않는다: 결제 전에 결제 기한이 지남(결제 행이 승인 전이어도).
    const overdue = await bid(100000, {
      status: 'ACCEPTED',
      paymentDueAt: ago(SECOND),
    });
    await seedBidCollaboration(prisma, {
      offer: overdue,
      ownerId: OWNER,
      stage: 'AWAITING_PAYMENT',
      paymentStatus: 'PENDING',
    });
    // 세지 않는다: 결제 전에 취소된 협업.
    const cancelled = await bid(50000, {
      status: 'ACCEPTED',
      paymentDueAt: later(DAY),
    });
    await seedBidCollaboration(prisma, {
      offer: cancelled,
      ownerId: OWNER,
      stage: 'CANCELLED',
    });
    // 세지 않는다: 만료, 취소.
    await bid(100000, { status: 'EXPIRED' });
    await bid(100000, { status: 'CANCELLED' });
    // 세지 않는다: 지난주에 보낸 입찰, 다른 광고주의 입찰, 보통 오퍼.
    await bid(100000, {
      createdAt: new Date(week.start.getTime() - SECOND),
      expiresAt: later(DAY),
    });
    const otherOwner = '88888888-8888-4888-8888-888888888884';
    await prisma.user.create({ data: { id: otherOwner, role: 'STORE' } });
    const other = await prisma.store.create({
      data: {
        ownerId: otherOwner,
        defaultFormat: 'REELS',
        defaultViewRatePerThousand: 2000,
      },
    });
    await bid(100000, { store: other.id, expiresAt: later(DAY) });
    await offer(CREATOR);

    await expect(repo.committedAmount(storeId, week, NOW)).resolves.toBe(
      30000 + 50000 + 100000 + 30000 + 50000 + 30000,
    );
  });

  it('counts the bids sent this week whatever their state', async () => {
    await bid(30000, { expiresAt: later(DAY) });
    await bid(50000, { status: 'EXPIRED' });
    await bid(100000, {
      createdAt: new Date(week.start.getTime() - SECOND),
    });
    await offer(CREATOR);
    await expect(repo.sentCount(storeId, week)).resolves.toBe(2);
  });

  it('saves one budget per week and locks it inside a transaction', async () => {
    await expect(repo.findBudget(storeId, week.weekStart)).resolves.toBeNull();
    await repo.upsertBudget(storeId, week.weekStart, 300000);
    await repo.upsertBudget(storeId, week.weekStart, 500000);
    await expect(repo.findBudget(storeId, week.weekStart)).resolves.toEqual({
      amount: 500000,
    });
    await expect(
      prisma.$transaction((tx) => repo.lockBudget(storeId, week.weekStart, tx)),
    ).resolves.toEqual({ amount: 500000 });
    await expect(
      prisma.$transaction((tx) => repo.lockBudget(storeId, '2026-12-07', tx)),
    ).resolves.toBeNull();
  });

  it('ignores a second pass of the same creator in the same week', async () => {
    await repo.addPass(storeId, CREATOR, week.weekStart);
    await repo.addPass(storeId, CREATOR, week.weekStart);
    await expect(prisma.bidPass.count()).resolves.toBe(1);
  });

  it('lists creators with a visible featured post, instagram and no open offer or pass', async () => {
    const ok = await seedBidCreator(prisma, {
      name: '후보',
      posts: [
        { createdAt: new Date('2026-11-10T00:00:00.000Z') },
        { createdAt: new Date('2026-11-20T00:00:00.000Z') },
        // 지운 게시물은 가장 늦은 게시 시각에 들지 않는다.
        { createdAt: new Date('2026-11-25T00:00:00.000Z'), deleted: true },
        // 신고로 숨긴 게시물도 들지 않는다.
        { createdAt: new Date('2026-11-28T00:00:00.000Z'), hidden: true },
      ],
    });
    await seedBidCreator(prisma, { name: '게시물 없음', posts: [] });
    await seedBidCreator(prisma, {
      name: '지운 게시물만',
      posts: [{ deleted: true }],
    });
    await seedBidCreator(prisma, {
      name: '숨긴 게시물만',
      posts: [{ hidden: true }, { hidden: true }],
    });
    await seedBidCreator(prisma, { name: '인스타 없음', instagram: false });
    const unlinked = await seedBidCreator(prisma, { name: '연결 끊음' });
    await prisma.instagramConnection.update({
      where: { creatorId: unlinked },
      data: { deletedAt: ago(DAY) },
    });
    const waiting = await seedBidCreator(prisma, { name: '응답 대기' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: waiting,
      amount: 30000,
      createdAt: ago(DAY),
    });
    const lapsed = await seedBidCreator(prisma, { name: '기한 지남' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: lapsed,
      amount: 30000,
      createdAt: ago(3 * DAY),
    });
    const undoable = await seedBidCreator(prisma, { name: '되돌릴 수 있음' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: undoable,
      amount: 30000,
      createdAt: ago(DAY),
      status: 'DECLINED',
      declinedAt: ago(10 * SECOND),
    });
    const declined = await seedBidCreator(prisma, { name: '거절 확정' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: declined,
      amount: 30000,
      createdAt: ago(DAY),
      status: 'DECLINED',
      declinedAt: ago(31 * SECOND),
    });
    const unpaid = await seedBidCreator(prisma, { name: '결제 대기' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: unpaid,
      amount: 30000,
      createdAt: ago(DAY),
      status: 'ACCEPTED',
      paymentDueAt: later(DAY),
    });
    const passed = await seedBidCreator(prisma, { name: '이번 주 넘김' });
    await repo.addPass(storeId, passed, week.weekStart);
    const passedBefore = await seedBidCreator(prisma, { name: '지난주 넘김' });
    await repo.addPass(storeId, passedBefore, '2026-11-23');

    const rows = await repo.candidateRows(storeId, OWNER, week.weekStart, NOW);
    const byId = new Map(rows.map((r) => [r.creatorId, r]));
    expect([...byId.keys()].sort()).toEqual(
      [ok, lapsed, declined, passedBefore].sort(),
    );
    expect(byId.get(ok)?.latestPostAt).toEqual(
      new Date('2026-11-20T00:00:00.000Z'),
    );
  });

  it('reads final views of settled collaborations only', async () => {
    const settled = await bid(30000, {
      status: 'ACCEPTED',
      paymentDueAt: ago(DAY),
    });
    const collaboration = await seedBidCollaboration(prisma, {
      offer: settled,
      ownerId: OWNER,
      stage: 'SETTLED',
      paid: true,
    });
    await prisma.settlement.create({
      data: {
        collaborationId: collaboration.id,
        finalViews: 4000,
        payoutAmount: 0,
        refundAmount: 0,
      },
    });
    const counting = await bid(30000, {
      status: 'ACCEPTED',
      paymentDueAt: ago(DAY),
    });
    const open = await seedBidCollaboration(prisma, {
      offer: counting,
      ownerId: OWNER,
      stage: 'COUNTING',
      paid: true,
    });
    await prisma.settlement.create({
      data: {
        collaborationId: open.id,
        finalViews: 9000,
        payoutAmount: 0,
        refundAmount: 0,
      },
    });
    const views = await repo.settledViews([
      settled.creatorId,
      counting.creatorId,
    ]);
    expect(views.get(settled.creatorId)).toEqual([4000]);
    expect(views.get(counting.creatorId) ?? []).toEqual([]);
  });

  it('checks one creator against the candidate rules and can leave open offers to the offer module', async () => {
    const ok = await seedBidCreator(prisma, { name: '후보' });
    await seedBidCreator(prisma, { name: '다른 후보' });
    const noInstagram = await seedBidCreator(prisma, {
      name: '인스타 없음',
      instagram: false,
    });
    const passed = await seedBidCreator(prisma, { name: '이번 주 넘김' });
    await repo.addPass(storeId, passed, week.weekStart);
    const waiting = await seedBidCreator(prisma, { name: '응답 대기' });
    await seedBidOffer(prisma, {
      storeId,
      creatorId: waiting,
      amount: 30000,
      createdAt: ago(DAY),
    });
    const only = async (creatorId: string, keepOpenOffers = true) =>
      (
        await repo.candidateRows(storeId, OWNER, week.weekStart, NOW, {
          creatorId,
          keepOpenOffers,
        })
      ).map((r) => r.creatorId);

    expect(await only(ok)).toEqual([ok]);
    expect(await only(noInstagram)).toEqual([]);
    expect(await only(passed)).toEqual([]);
    // 열린 오퍼는 입찰 저장(오퍼 모듈)이 409로 막으므로, 한 사람만 볼 때는 거르지 않을 수 있다.
    expect(await only(waiting)).toEqual([waiting]);
    expect(await only(waiting, false)).toEqual([]);
  });

  it('reads this week bids newest first with payment and collaboration', async () => {
    // 이번 주는 한국 시간 월요일 0시(= 일요일 15:00 UTC)에 시작한다. 그 조금 뒤에 보낸 입찰.
    const older = await bid(30000, {
      createdAt: new Date(week.start.getTime() + SECOND),
      status: 'ACCEPTED',
      paymentDueAt: null,
    });
    const funded = await seedBidCollaboration(prisma, {
      offer: older,
      ownerId: OWNER,
      stage: 'FUNDED',
      paid: true,
    });
    const pending = await bid(50000, {
      createdAt: ago(DAY),
      status: 'ACCEPTED',
      paymentDueAt: later(DAY),
    });
    const cancelled = await seedBidCollaboration(prisma, {
      offer: pending,
      ownerId: OWNER,
      stage: 'CANCELLED',
      paymentStatus: 'PENDING',
    });
    const newest = await bid(100000, { createdAt: ago(SECOND) });
    // 지난주 입찰과 보통 오퍼는 읽지 않는다.
    await bid(100000, { createdAt: new Date(week.start.getTime() - SECOND) });
    await offer(CREATOR);

    const rows = await repo.weekBids(storeId, week);
    expect(rows).toEqual([
      {
        offerId: newest.id,
        creatorId: newest.creatorId,
        amount: 100000,
        status: 'SENT',
        expiresAt: newest.expiresAt,
        declinedAt: null,
        paymentDueAt: null,
        sentAt: ago(SECOND),
        paid: false,
        collaborationId: null,
        collaborationCancelled: false,
      },
      {
        offerId: pending.id,
        creatorId: pending.creatorId,
        amount: 50000,
        status: 'ACCEPTED',
        expiresAt: pending.expiresAt,
        declinedAt: null,
        paymentDueAt: later(DAY),
        sentAt: ago(DAY),
        // 승인되지 않은 결제 행은 결제됨이 아니다.
        paid: false,
        collaborationId: cancelled.id,
        collaborationCancelled: true,
      },
      {
        offerId: older.id,
        creatorId: older.creatorId,
        amount: 30000,
        status: 'ACCEPTED',
        expiresAt: older.expiresAt,
        declinedAt: null,
        paymentDueAt: null,
        sentAt: new Date(week.start.getTime() + SECOND),
        paid: true,
        collaborationId: funded.id,
        collaborationCancelled: false,
      },
    ]);
  });
});
