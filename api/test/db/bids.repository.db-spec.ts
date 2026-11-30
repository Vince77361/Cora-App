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
