import { randomUUID } from 'node:crypto';
import { CollaborationsRepository } from '../../src/collab/collaborations/collaborations.repository';
import { Clock } from '../../src/core/common/clock';
import { KeepRepository } from '../../src/collab/keep/keep.repository';
import { CollaborationEndingsService } from '../../src/collab/keep/collaboration-endings.service';
import { LedgerRepository } from '../../src/money/ledger/ledger.repository';
import { LedgerService } from '../../src/money/ledger/ledger.service';
import { postingsForPaymentApproved } from '../../src/money/ledger/ledger-postings';
import { DeliveriesRepository } from '../../src/money/settlements/deliveries.repository';
import { DeliveriesService } from '../../src/money/settlements/deliveries.service';
import { PayoutsService } from '../../src/money/settlements/payouts.service';
import { RefundsService } from '../../src/money/settlements/refunds.service';
import { SettlementsRepository } from '../../src/money/settlements/settlements.repository';
import { SettlementsService } from '../../src/money/settlements/settlements.service';
import { createOffer } from '../helpers/create-offer';
import { prisma } from './setup-db';

// 정산 관문(설계 4.3, 계획 1의 검토 1순위): 납품 확인 전에는 ESCROW → CREATOR_PAYABLE 장부 줄이 생기지 않는다.
// 저장소는 모두 진짜(cora_test DB)이고, 돈을 옮기는 서비스(정산·장부·지급·환급·납품 확인)도 진짜다.
// 가짜는 DB 밖의 것(시계, 큐, 알림, 운영자 메일, PG·송금·정산 뒷단계)뿐이다.
const OWNER = '99999999-9999-4999-8999-999999999991';
const T0 = new Date('2026-12-01T03:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const DUE = new Date(T0.getTime() + 48 * HOUR);
const PERIOD_END = new Date(T0.getTime() + 7 * DAY);
const ESCROW = 100000;

class StepClock extends Clock {
  constructor(private at: Date) {
    super();
  }
  now(): Date {
    return this.at;
  }
  set(at: Date): void {
    this.at = at;
  }
}

const quiet = { alert: () => Promise.resolve() };
const silentNotifications = { notify: () => Promise.resolve() };
const idleJobs = {
  schedule: () => Promise.resolve(),
  repeatDaily: () => Promise.resolve(),
  cancel: () => Promise.resolve(),
};

function build(clock: Clock) {
  const collaborations = new CollaborationsRepository(prisma as never, clock);
  const settlementsRepository = new SettlementsRepository(prisma as never);
  const ledger = new LedgerService(new LedgerRepository(prisma as never));
  const endings = new CollaborationEndingsService(
    new KeepRepository(prisma as never),
    clock,
  );
  const deliveries = new DeliveriesService(
    collaborations,
    new DeliveriesRepository(prisma as never),
    settlementsRepository,
    endings,
    silentNotifications as never,
    { getOfferCard: () => Promise.resolve(null) } as never,
    idleJobs,
    clock,
    { get: () => undefined } as never,
    quiet,
  );
  const payouts = new PayoutsService(
    settlementsRepository,
    null as never,
    null as never,
    quiet,
    silentNotifications as never,
    idleJobs,
    clock,
  );
  const refunds = new RefundsService(
    settlementsRepository,
    null as never,
    null as never,
    quiet,
  );
  const settlements = new SettlementsService(
    settlementsRepository,
    collaborations,
    null as never,
    null as never,
    null as never,
    idleJobs,
    quiet,
    silentNotifications as never,
    ledger,
    payouts,
    refunds,
    // 정산 뒷단계(지급 작업 등록, 알림, PG 환급)는 장부와 상관없다.
    { finish: () => Promise.resolve() } as never,
    null as never,
    endings,
    clock,
    deliveries,
    null as never,
    null as never,
  );
  return { settlements, deliveries, ledger };
}

let storeId: string;

beforeEach(async () => {
  await prisma.user.createMany({
    data: [{ id: OWNER, role: 'STORE' }],
  });
  storeId = (await prisma.store.create({ data: { ownerId: OWNER } })).id;
});

// 고정 현금 100,000원 협업이 링크를 내고 집계 중(COUNTING)인 상태: 보관 장부까지 채운다.
// delivery를 주면 확인 행도 만든다(기한은 제출 + 48시간).
async function seedCounting(delivery: 'NONE' | 'PENDING' | 'DISPUTED') {
  // 열린 오퍼는 (가게, 크리에이터)마다 하나라 협업마다 크리에이터를 새로 만든다.
  const creatorId = randomUUID();
  await prisma.user.create({ data: { id: creatorId, role: 'CREATOR' } });
  const offer = await createOffer(prisma, {
    storeId,
    creatorId,
    status: 'ACCEPTED',
    format: 'REELS',
    fixedCash: ESCROW,
    expiresAt: new Date('2026-12-08T00:00:00Z'),
  });
  const collaboration = await prisma.collaboration.create({
    data: {
      kind: 'STORE_OFFER',
      stage: 'COUNTING',
      commissionerId: OWNER,
      creatorId,
      offerId: offer.id,
      storeId,
      terms: { format: 'REELS', pieces: 1, fixedCash: ESCROW },
      settlementMethod: 'FIXED',
      submittedUrl: 'https://www.instagram.com/reel/C8abc123/',
      submittedAt: T0,
      countingEndsAt: PERIOD_END,
    },
  });
  const ledger = new LedgerService(new LedgerRepository(prisma as never));
  await ledger.post(
    collaboration.id,
    postingsForPaymentApproved({ escrow: ESCROW, fee: ESCROW / 10 }),
    `payment:${collaboration.id}`,
  );
  if (delivery !== 'NONE') {
    await prisma.deliveryConfirmation.create({
      data: {
        collaborationId: collaboration.id,
        confirmDueAt: DUE,
        ...(delivery === 'DISPUTED'
          ? {
              status: 'DISPUTED',
              disputeReason: 'LINK_BROKEN',
              disputedAt: new Date(T0.getTime() + HOUR),
            }
          : {}),
      },
    });
  }
  return collaboration.id;
}

const payableLines = (collaborationId: string) =>
  prisma.ledgerEntry.findMany({
    where: {
      collaborationId,
      debitAccount: 'ESCROW',
      creditAccount: 'CREATOR_PAYABLE',
    },
  });

describe('settlement gate on the real database', () => {
  it('writes no ledger entry while the delivery is pending or disputed', async () => {
    // 확인 기한 전의 대기: 작업이 던져 큐가 다시 시도하게 한다.
    const pendingId = await seedCounting('PENDING');
    const early = new StepClock(new Date(T0.getTime() + 24 * HOUR));
    await expect(
      build(early).settlements.settle(pendingId, `settle:${pendingId}`),
    ).rejects.toThrow();
    expect(await payableLines(pendingId)).toHaveLength(0);
    expect(
      (
        await prisma.collaboration.findUniqueOrThrow({
          where: { id: pendingId },
        })
      ).stage,
    ).toBe('COUNTING');
    expect(await prisma.settlement.count()).toBe(0);
    expect(
      (
        await prisma.deliveryConfirmation.findUniqueOrThrow({
          where: { collaborationId: pendingId },
        })
      ).status,
    ).toBe('PENDING');

    // 이의 행인데 단계가 COUNTING으로 돌아와 있어도(운영 재개 같은 경우) 조용히 끝나고 돈은 그대로다.
    const disputedId = await seedCounting('DISPUTED');
    const late = new StepClock(new Date(PERIOD_END.getTime() + HOUR));
    await expect(
      build(late).settlements.settle(disputedId, `settle:${disputedId}`),
    ).resolves.toBeUndefined();
    expect(await payableLines(disputedId)).toHaveLength(0);
    expect(
      (
        await prisma.collaboration.findUniqueOrThrow({
          where: { id: disputedId },
        })
      ).stage,
    ).toBe('COUNTING');
    expect(
      await prisma.settlement.count({ where: { collaborationId: disputedId } }),
    ).toBe(0);
    expect(await build(late).ledger.escrowBalance(disputedId)).toBe(ESCROW);
  });

  it('confirms an overdue pending row exactly once when the settle job and the owner confirm race', async () => {
    // 같은 경쟁을 협업 여러 개로 되풀이한다: 어느 쪽이 이겨도 확인은 한 번, 장부는 한 벌이다.
    const winners = new Set<string>();
    for (let round = 0; round < 4; round += 1) {
      const id = await seedCounting('PENDING');
      const { settlements, deliveries } = build(
        new StepClock(new Date(PERIOD_END.getTime() + HOUR)),
      );
      const [settled, confirmed] = await Promise.allSettled([
        settlements.settle(id, `settle:${id}`),
        deliveries.confirmByCommissioner(OWNER, id),
      ]);
      // 정산 작업은 어떤 경우에도 끝까지 간다(자동 확인에 이기든 지든 확인된 행을 본다).
      expect(settled.status).toBe('fulfilled');
      // 사장님 요청은 이기면 성공이고, 졌으면 409(CONFLICT)다. 다른 오류는 없다.
      if (confirmed.status === 'rejected') {
        expect(String((confirmed.reason as Error).message)).toContain('확인');
      }

      const row = await prisma.deliveryConfirmation.findUniqueOrThrow({
        where: { collaborationId: id },
      });
      expect(row.status).toBe('CONFIRMED');
      expect(['COMMISSIONER', 'AUTO']).toContain(row.confirmedBy);
      winners.add(row.confirmedBy as string);
      if (confirmed.status === 'fulfilled') {
        expect(row.confirmedBy).toBe('COMMISSIONER');
      } else {
        expect(row.confirmedBy).toBe('AUTO');
      }

      const lines = await payableLines(id);
      expect(lines).toHaveLength(1);
      expect(lines[0].amount).toBe(ESCROW);
      expect(
        (await prisma.collaboration.findUniqueOrThrow({ where: { id } })).stage,
      ).toBe('SETTLED');
      expect(
        await prisma.settlement.count({ where: { collaborationId: id } }),
      ).toBe(1);
      expect(
        await prisma.payout.count({ where: { collaborationId: id } }),
      ).toBe(1);
    }
    expect(winners.size).toBeGreaterThan(0);
  });

  it('confirms an overdue pending row inside the settle job when nobody else does', async () => {
    const id = await seedCounting('PENDING');
    const { settlements } = build(
      new StepClock(new Date(PERIOD_END.getTime() + HOUR)),
    );
    await settlements.settle(id, `settle:${id}`);
    const row = await prisma.deliveryConfirmation.findUniqueOrThrow({
      where: { collaborationId: id },
    });
    expect(row).toMatchObject({ status: 'CONFIRMED', confirmedBy: 'AUTO' });
    expect(await payableLines(id)).toHaveLength(1);
  });

  it('treats a collaboration without a confirmation row as confirmed', async () => {
    const id = await seedCounting('NONE');
    const { settlements, deliveries } = build(
      new StepClock(new Date(PERIOD_END.getTime() + HOUR)),
    );
    await expect(deliveries.assertDeliveryConfirmed(id)).resolves.toBe(
      'proceed',
    );
    await settlements.settle(id, `settle:${id}`);
    expect(
      (await prisma.collaboration.findUniqueOrThrow({ where: { id } })).stage,
    ).toBe('SETTLED');
    const lines = await payableLines(id);
    expect(lines).toHaveLength(1);
    expect(lines[0].amount).toBe(ESCROW);
    expect(
      await prisma.deliveryConfirmation.count({
        where: { collaborationId: id },
      }),
    ).toBe(0);
  });

  it('settles once with a confirmed row and lets a second run end quietly', async () => {
    const id = await seedCounting('PENDING');
    await prisma.deliveryConfirmation.update({
      where: { collaborationId: id },
      data: {
        status: 'CONFIRMED',
        confirmedAt: DUE,
        confirmedBy: 'COMMISSIONER',
      },
    });
    const { settlements } = build(
      new StepClock(new Date(PERIOD_END.getTime() + HOUR)),
    );
    await settlements.settle(id, `settle:${id}`);
    await settlements.settle(id, `settle:${id}`);
    expect(await payableLines(id)).toHaveLength(1);
  });
});
