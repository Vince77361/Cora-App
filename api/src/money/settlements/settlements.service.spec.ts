import { Logger } from '@nestjs/common';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { FakeMoneyDb } from '../../../test/support/fake-money-db';
import {
  FakeNotifications,
  FakeOperatorAlert,
  FakePayoutAccounts,
  FakePayoutPort,
  FakePaymentLookup,
  approvedPayment,
  FakeRefundPaymentPort,
} from '../../../test/support/fake-money-ports';
import { AppError } from '../../core/common/errors/app-error';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import {
  ViewCountPort,
  ViewCountUnavailableError,
} from '../../core/integrations/view-count/view-count.port';
import { postingsForPaymentApproved } from '../ledger/ledger-postings';
import { LedgerService } from '../ledger/ledger.service';
import {
  evidenceHaltJobKey,
  forcePayoutKey,
  forcePayoutRefundKey,
  settleJobKey,
  settlePayoutKey,
  settleRefundKey,
  snapshotJobKey,
  VIEW_COUNT_HALT_REASON,
} from './job-keys';
import { PayoutsService } from './payouts.service';
import { RefundsService } from './refunds.service';
import { SettlementFinishService } from './settlement-finish.service';
import { SettlementsService } from './settlements.service';

const COLLAB = '33333333-3333-4333-8333-333333333333';
const STORE = '11111111-1111-4111-8111-111111111111';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// 한국 시간 2026-12-08(화) 12:00에 링크를 제출했고, 7일 뒤 같은 시각(12-15)에 측정이 끝나 정산 작업이 돈다.
const SUBMITTED = new Date('2026-12-08T03:00:00.000Z');
const SETTLE_AT = new Date('2026-12-15T03:00:00.000Z');
// 설계: 정산 확정이 속한 주의 다음 주 수요일 10:00(한국 시간) = 2026-12-23.
const PAYDAY = new Date('2026-12-23T01:00:00.000Z');

class FakeViewCount extends ViewCountPort {
  reads: Array<{ url: string; submittedAt: Date }> = [];
  next: number | Error = 12500;

  isOwnedBy(): Promise<boolean> {
    return Promise.resolve(true);
  }
  read(input: { url: string; submittedAt: Date }): Promise<number> {
    this.reads.push(input);
    return this.next instanceof Error
      ? Promise.reject(this.next)
      : Promise.resolve(this.next);
  }
  readAccountAverage(): Promise<number> {
    return Promise.reject(new ViewCountUnavailableError());
  }
}

type Terms = {
  fixedCash: number;
  viewRatePerThousand: number | null;
  perViewCap: number | null;
};

async function build(
  options: {
    terms?: Terms;
    method?: 'FIXED' | 'PER_VIEW' | 'FIXED_AND_PER_VIEW';
    stage?: 'COUNTING' | 'HALTED' | 'SETTLED' | 'FUNDED';
    kind?: 'STORE_OFFER' | 'BRAND_CONTRACT';
    // 장부에 올려 둔 에스크로. 기본은 조건의 최대 현금 부담과 같다.
    escrow?: number;
    haltedReason?: string | null;
    submitted?: boolean;
    now?: Date;
    format?: string;
  } = {},
) {
  const terms = options.terms ?? {
    fixedCash: 0,
    viewRatePerThousand: 2000,
    perViewCap: 60000,
  };
  const burden = terms.fixedCash + (terms.perViewCap ?? 0);
  const escrow = options.escrow ?? burden;
  const db = new FakeMoneyDb();
  db.addCollaboration({
    id: COLLAB,
    kind: options.kind ?? 'STORE_OFFER',
    stage: options.stage ?? 'COUNTING',
    settlementMethod: options.method ?? 'PER_VIEW',
    commissionerId: STORE,
    creatorId: CREATOR,
    terms: { format: options.format ?? 'REELS', ...terms },
    haltedReason: options.haltedReason ?? null,
    submittedUrl:
      options.submitted === false
        ? null
        : 'https://www.instagram.com/reel/C8abc/',
    submittedAt: options.submitted === false ? null : SUBMITTED,
    countingEndsAt: SETTLE_AT,
  });
  const clock = new FakeClock(options.now ?? SETTLE_AT);
  const ledger = new LedgerService(db.ledger);
  if (escrow > 0) {
    // 수수료는 최대 현금 부담의 10%(내림)다.
    await ledger.post(
      COLLAB,
      postingsForPaymentApproved({ escrow, fee: Math.floor(escrow / 10) }),
      'payment:p1',
    );
  }
  const jobs = new FakeJobScheduler(new JobHandlerRegistry());
  const notifications = new FakeNotifications();
  const alert = new FakeOperatorAlert();
  const payoutPort = new FakePayoutPort();
  const accounts = new FakePayoutAccounts();
  const lookup = new FakePaymentLookup();
  lookup.payments = [
    approvedPayment({
      id: '55555555-5555-4555-8555-555555555555',
      collaborationId: COLLAB,
      pgTransactionId: 'pg-main',
      amountEscrow: escrow,
      amountFee: Math.floor(escrow / 10),
    }),
  ];
  const refundPort = new FakeRefundPaymentPort();
  const payouts = new PayoutsService(
    db.settlementsRepository,
    accounts as never,
    payoutPort,
    alert,
    notifications as never,
    jobs,
    clock,
  );
  const refunds = new RefundsService(
    db.settlementsRepository,
    lookup as never,
    refundPort,
    alert,
  );
  const viewCount = new FakeViewCount();
  const finisher = new SettlementFinishService(
    db.settlementsRepository,
    db.collaborationsRepository,
    viewCount,
    notifications as never,
    payouts,
    refunds,
    { getInstagramHandle: () => Promise.resolve(null) } as never,
    clock,
  );
  const gate = {
    result: 'proceed' as 'proceed' | 'blocked',
    error: null as Error | null,
  };
  const deliveries = {
    assertDeliveryConfirmed: () =>
      gate.error ? Promise.reject(gate.error) : Promise.resolve(gate.result),
  };
  const viewReport = {
    calls: [] as string[],
    evidenceViews: [] as number[],
    createResult: 'created' as 'created' | 'exists' | 'gone',
    requestEvidence: function (this: { calls: string[] }) {
      this.calls.push('requestEvidence');
      return Promise.resolve();
    },
    announceCalculation: function (this: { calls: string[] }) {
      this.calls.push('announce');
      return Promise.resolve();
    },
    createCalculation: function (
      this: {
        calls: string[];
        evidenceViews: number[];
        createResult: 'created' | 'exists' | 'gone';
      },
      _id: string,
      capture?: { statedViews: number },
    ) {
      this.calls.push('create');
      if (capture) this.evidenceViews.push(capture.statedViews);
      return Promise.resolve(this.createResult);
    },
  };
  const ended: string[] = [];
  // 블로그 클릭 읽기. failWith를 주면 DB를 읽지 못한 것이다.
  const trackingLinks = {
    failWith: null as Error | null,
    cumulativeClicks: function (this: { failWith: Error | null }) {
      return this.failWith ? Promise.reject(this.failWith) : Promise.resolve(5);
    },
  };
  const service = new SettlementsService(
    db.settlementsRepository,
    db.collaborationsRepository,
    { getConnection: () => Promise.resolve({ handle: 'moca' }) } as never,
    viewCount,
    {} as never,
    jobs,
    alert,
    notifications as never,
    ledger,
    payouts,
    refunds,
    finisher,
    viewReport as never,
    {
      onEnded: (id: string) => {
        ended.push(id);
        return Promise.resolve();
      },
    } as never,
    clock,
    deliveries as never,
    null as never,
    trackingLinks as never,
  );
  return {
    db,
    ledger,
    jobs,
    notifications,
    alert,
    payoutPort,
    refundPort,
    viewCount,
    viewReport,
    trackingLinks,
    gate,
    ended,
    clock,
    service,
  };
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const FIXED_ONLY: Terms = {
  fixedCash: 30000,
  viewRatePerThousand: null,
  perViewCap: null,
};

describe('SettlementsService.settle with fixed cash only', () => {
  it('pays the whole fixed cash in one step, refunds nothing and schedules the Wednesday transfer', async () => {
    const { db, ledger, jobs, notifications, service } = await build({
      terms: FIXED_ONLY,
      method: 'FIXED',
    });

    await service.settle(COLLAB, settleJobKey(COLLAB));

    expect(db.collaborations.get(COLLAB)?.stage).toBe('SETTLED');
    expect(db.settlements).toHaveLength(1);
    expect(db.settlements[0]).toMatchObject({
      status: 'CONFIRMED',
      confirmedBy: 'NOT_NEEDED',
      finalViews: null,
      payoutAmount: 30000,
      refundAmount: 0,
      fixedCashAmount: 30000,
      viewPayAmount: 0,
      settledAt: SETTLE_AT,
    });
    // 설계 2장: 지급 = 고정 현금, 환불은 없고 수수료는 돌려주지 않는다. 에스크로는 0이 된다.
    expect(await ledger.accountBalances(COLLAB)).toEqual({
      PG_IN: -33000,
      ESCROW: 0,
      CREATOR_PAYABLE: 30000,
      STORE_REFUND: 0,
      FEE_REVENUE: 3000,
    });
    expect(db.payouts).toHaveLength(1);
    expect(db.payouts[0]).toMatchObject({
      amount: 30000,
      status: 'PENDING',
      idempotencyKey: settlePayoutKey(COLLAB),
      scheduledFor: PAYDAY,
    });
    expect(db.refunds).toEqual([]);
    expect(jobs.pending().map((j) => [j.name, j.runAt])).toEqual([
      ['payout-send', PAYDAY],
    ]);
    expect(notifications.kinds().sort()).toEqual([
      'CREATOR:SETTLEMENT_CONFIRMED',
      'STORE:SETTLEMENT_REFUNDED',
    ]);
  });

  it('settles and notifies once however many times the job runs', async () => {
    const { db, ledger, jobs, notifications, payoutPort, service } =
      await build({ terms: FIXED_ONLY, method: 'FIXED' });

    await service.settle(COLLAB, settleJobKey(COLLAB));
    await service.settle(COLLAB, settleJobKey(COLLAB));
    await service.settle(COLLAB, settleJobKey(COLLAB));

    expect(db.settlements).toHaveLength(1);
    expect(db.payouts).toHaveLength(1);
    expect(jobs.pending()).toHaveLength(1);
    expect(notifications.sent).toHaveLength(2);
    expect((await ledger.accountBalances(COLLAB)).CREATOR_PAYABLE).toBe(30000);
    expect(
      db.ledger.rows.filter((r) => r.idempotencyKey === settleJobKey(COLLAB)),
    ).toHaveLength(1);
    expect(payoutPort.calls).toEqual([]);
  });

  it('moves nothing and throws when the ledger escrow differs from the fixed cash in the terms', async () => {
    const { db, jobs, service } = await build({
      terms: FIXED_ONLY,
      method: 'FIXED',
      escrow: 20000,
    });

    await expect(service.settle(COLLAB, settleJobKey(COLLAB))).rejects.toThrow(
      '에스크로 잔액(20000)이 조건의 최대 현금 부담(30000)과 달라요',
    );

    expect(db.collaborations.get(COLLAB)?.stage).toBe('COUNTING');
    expect(db.settlements).toEqual([]);
    expect(db.payouts).toEqual([]);
    expect(db.ledger.rows.map((r) => r.reason)).toEqual([
      'PAYMENT_ESCROW',
      'PAYMENT_FEE',
    ]);
    expect(jobs.jobs).toEqual([]);
  });

  it('rolls everything back, including the stage, when the ledger already holds this settlement key', async () => {
    const { db, ledger, service } = await build({
      terms: FIXED_ONLY,
      method: 'FIXED',
    });
    await ledger.post(
      COLLAB,
      [
        {
          debit: 'ESCROW',
          credit: 'CREATOR_PAYABLE',
          amount: 30000,
          reason: 'SETTLEMENT_PAYOUT',
        },
      ],
      settleJobKey(COLLAB),
    );

    await expect(
      service.settle(COLLAB, settleJobKey(COLLAB)),
    ).rejects.toThrow();

    expect(db.collaborations.get(COLLAB)?.stage).toBe('COUNTING');
    expect(db.settlements).toEqual([]);
    expect(db.payouts).toEqual([]);
  });
});

describe('SettlementsService.settle gate and branches', () => {
  it('moves no money while the delivery is disputed and ends the job quietly', async () => {
    const { db, gate, viewReport, service } = await build({
      terms: FIXED_ONLY,
      method: 'FIXED',
    });
    gate.result = 'blocked';

    await expect(
      service.settle(COLLAB, settleJobKey(COLLAB)),
    ).resolves.toBeUndefined();

    expect(db.collaborations.get(COLLAB)?.stage).toBe('COUNTING');
    expect(db.settlements).toEqual([]);
    expect(viewReport.calls).toEqual([]);
  });

  it('lets the gate error through so the queue tries again before the confirmation deadline', async () => {
    const { db, gate, service } = await build({
      terms: FIXED_ONLY,
      method: 'FIXED',
    });
    gate.error = new Error('납품 확인이 끝나지 않아 아직 정산할 수 없어요.');

    await expect(service.settle(COLLAB, settleJobKey(COLLAB))).rejects.toThrow(
      '납품 확인',
    );

    expect(db.settlements).toEqual([]);
  });

  it('does nothing for a missing collaboration and for one that is not measuring or settled', async () => {
    const funded = await build({ stage: 'FUNDED' });

    await funded.service.settle(COLLAB, 'k');
    await funded.service.settle('77777777-7777-4777-8777-777777777777', 'k');

    expect(funded.db.settlements).toEqual([]);
    expect(funded.viewReport.calls).toEqual([]);
  });

  it('does not settle a brand contract, which has no readable terms copy', async () => {
    const { db, service } = await build({ kind: 'BRAND_CONTRACT' });

    const error = await service.settle(COLLAB, settleJobKey(COLLAB)).then(
      () => null,
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(AppError);
    expect(db.settlements).toEqual([]);
    expect(db.ledger.rows).toHaveLength(2);
  });
});

describe('SettlementsService.settle with a view payment', () => {
  it('makes only the calculation and moves no money, leaving the payout to the confirmation', async () => {
    const { db, ledger, viewReport, jobs, service } = await build();
    db.snapshots.push(
      ...[5, 6, 7].map(
        (dayIndex) =>
          ({
            id: `s${dayIndex}`,
            collaborationId: COLLAB,
            dayIndex,
            views: 12500,
          }) as never,
      ),
    );

    await service.settle(COLLAB, settleJobKey(COLLAB));

    // 설계 21장: 계산만 만들고(UNCONFIRMED) 장부는 옮기지 않는다.
    expect(viewReport.calls).toEqual(['create', 'announce']);
    expect(db.collaborations.get(COLLAB)?.stage).toBe('COUNTING');
    expect((await ledger.accountBalances(COLLAB)).ESCROW).toBe(60000);
    expect(db.payouts).toEqual([]);
    expect(jobs.jobs).toEqual([]);
  });

  it('reads the last day itself when its snapshot job has not run yet', async () => {
    const { db, viewCount, service } = await build();
    db.snapshots.push(
      ...[4, 5, 6].map(
        (dayIndex) =>
          ({
            id: `s${dayIndex}`,
            collaborationId: COLLAB,
            dayIndex,
            views: 9000,
          }) as never,
      ),
    );
    viewCount.next = 12500;

    await service.settle(COLLAB, settleJobKey(COLLAB));

    expect(db.snapshots.find((s) => s.dayIndex === 7)).toMatchObject({
      views: 12500,
      takenAt: SETTLE_AT,
    });
  });

  it('does not announce when the collaboration changed under the calculation', async () => {
    const { db, viewReport, service } = await build();
    viewReport.createResult = 'gone';
    db.snapshots.push({
      collaborationId: COLLAB,
      dayIndex: 7,
      views: 1,
    } as never);

    await service.settle(COLLAB, settleJobKey(COLLAB));

    expect(viewReport.calls).toEqual(['create']);
  });

  it('only announces again when an unconfirmed calculation already exists', async () => {
    const { db, viewReport, service } = await build();
    db.settlements.push({
      collaborationId: COLLAB,
      status: 'UNCONFIRMED',
    } as never);

    await service.settle(COLLAB, settleJobKey(COLLAB));

    expect(viewReport.calls).toEqual(['announce']);
  });

  it('asks for a capture and schedules the halt three days after the measurement when the last three days are unreadable', async () => {
    const { db, viewCount, viewReport, jobs, service } = await build();
    viewCount.next = new ViewCountUnavailableError();
    db.snapshots.push(
      ...[0, 1, 2, 3, 4].map(
        (dayIndex) =>
          ({
            id: `s${dayIndex}`,
            collaborationId: COLLAB,
            dayIndex,
            views: 3000,
          }) as never,
      ),
    );

    await service.settle(COLLAB, settleJobKey(COLLAB));
    await service.settle(COLLAB, settleJobKey(COLLAB));

    expect(viewReport.calls.filter((c) => c === 'create')).toEqual([]);
    expect(
      viewReport.calls.filter((c) => c === 'requestEvidence'),
    ).toHaveLength(2);
    // 설계 21장: 측정 기간이 끝난 뒤 3일 안에 캡처가 없으면 멈춘다. 같은 키라 한 번만 올라간다.
    expect(jobs.pending()).toHaveLength(1);
    expect(jobs.pending()[0]).toMatchObject({
      name: 'evidence-missing-halt',
      runAt: new Date(SETTLE_AT.getTime() + 3 * DAY),
      jobKey: evidenceHaltJobKey(COLLAB),
    });
    expect(db.collaborations.get(COLLAB)?.stage).toBe('COUNTING');
  });

  it('alerts the operator, not the creator, and still schedules the halt when a blog click read fails at settlement', async () => {
    const { db, alert, viewReport, jobs, trackingLinks, service } = await build(
      { format: 'BLOG' },
    );
    trackingLinks.failWith = new Error('db down');
    db.snapshots.push(
      ...[0, 1, 2, 3, 4].map(
        (dayIndex) =>
          ({
            id: `s${dayIndex}`,
            collaborationId: COLLAB,
            dayIndex,
            views: null,
          }) as never,
      ),
    );

    await service.settle(COLLAB, settleJobKey(COLLAB), { finalAttempt: true });

    expect(viewReport.calls).toEqual([]);
    expect(alert.alerts).toHaveLength(1);
    expect(jobs.pending()).toHaveLength(1);
    expect(jobs.pending()[0].name).toBe('evidence-missing-halt');
  });

  it('builds the calculation from the capture views when the creator already sent one', async () => {
    const { db, viewCount, viewReport, service } = await build();
    viewCount.next = new ViewCountUnavailableError();
    db.evidence.push({ collaborationId: COLLAB, statedViews: 8800 } as never);

    await service.settle(COLLAB, settleJobKey(COLLAB));

    expect(viewReport.evidenceViews).toEqual([8800]);
    expect(viewReport.calls).toContain('announce');
  });
});

describe('SettlementsService.settleHaltedWithViews (operator resume)', () => {
  async function resume(
    views: number,
    options: Parameters<typeof build>[0] = {},
  ) {
    const ctx = await build({
      stage: 'HALTED',
      haltedReason: VIEW_COUNT_HALT_REASON,
      ...options,
    });
    const collaboration = ctx.db.collaborations.get(COLLAB)!;
    const result = await ctx.service.settleHaltedWithViews(
      {} as never,
      collaboration,
      views,
    );
    return { ...ctx, result };
  }

  it('pays views x rate down to the won and refunds the rest of the cap: 12,500 views at 2,000 per thousand', async () => {
    const { db, ledger, result } = await resume(12500);

    // 설계 2장: 12,500회 × 1,000회당 2,000원 = 25,000원. 환불 = 상한 − 수당 = 35,000원.
    expect(result).toEqual({ payout: 25000, refund: 35000 });
    expect(db.settlements[0]).toMatchObject({
      finalViews: 12500,
      payoutAmount: 25000,
      refundAmount: 35000,
      fixedCashAmount: 0,
      viewPayAmount: 25000,
      confirmedBy: 'OPERATOR',
      status: 'CONFIRMED',
    });
    expect(await ledger.accountBalances(COLLAB)).toEqual({
      PG_IN: -66000,
      ESCROW: 0,
      CREATOR_PAYABLE: 25000,
      STORE_REFUND: 35000,
      FEE_REVENUE: 6000,
    });
    expect(db.payouts[0]).toMatchObject({
      amount: 25000,
      idempotencyKey: settlePayoutKey(COLLAB),
    });
    expect(db.refunds[0]).toMatchObject({
      amount: 35000,
      idempotencyKey: settleRefundKey(COLLAB),
    });
    expect(db.collaborations.get(COLLAB)).toMatchObject({
      stage: 'SETTLED',
      haltedReason: null,
      stageBeforeHalt: null,
    });
  });

  it('caps the pay at the cap and refunds nothing when the views overshoot', async () => {
    const { db, result } = await resume(40000);

    expect(result).toEqual({ payout: 60000, refund: 0 });
    // 환급 0원은 행을 만들지 않는다.
    expect(db.refunds).toEqual([]);
    expect(db.payouts[0].amount).toBe(60000);
  });

  it('pays exactly the cap at the views where the raw amount equals it', async () => {
    // 30,000회 × 2,000 ÷ 1,000 = 60,000 = 상한.
    const { result } = await resume(30000);

    expect(result).toEqual({ payout: 60000, refund: 0 });
  });

  it('pays nothing and refunds the whole cap for zero views, creating no payout row', async () => {
    const { db, result } = await resume(0);

    expect(result).toEqual({ payout: 0, refund: 60000 });
    expect(db.payouts).toEqual([]);
    expect(db.refunds[0].amount).toBe(60000);
  });

  it('rounds the pay down to the won, never up', async () => {
    // 999회 × 2,000 ÷ 1,000 = 1,998. 1회 × 1,500 ÷ 1,000 = 1.5 → 1.
    const a = await resume(999);
    const b = await resume(1, {
      terms: { fixedCash: 0, viewRatePerThousand: 1500, perViewCap: 10000 },
    });

    expect(a.result).toEqual({ payout: 1998, refund: 58002 });
    expect(b.result).toEqual({ payout: 1, refund: 9999 });
  });

  it('adds the fixed cash on top of the view pay and keeps it out of the refund', async () => {
    const { db, ledger, result } = await resume(12500, {
      terms: { fixedCash: 10000, viewRatePerThousand: 2000, perViewCap: 60000 },
      method: 'FIXED_AND_PER_VIEW',
    });

    // 지급 = 고정 현금 + 수당 = 10,000 + 25,000. 환불 = 상한 − 수당 = 35,000. 합 = 최대 현금 부담 70,000.
    expect(result).toEqual({ payout: 35000, refund: 35000 });
    expect(db.settlements[0]).toMatchObject({
      fixedCashAmount: 10000,
      viewPayAmount: 25000,
    });
    expect((await ledger.accountBalances(COLLAB)).ESCROW).toBe(0);
  });

  it('refuses to settle when the ledger escrow is not the maximum cash burden of the terms', async () => {
    const { db, ledger, service } = await build({
      stage: 'HALTED',
      haltedReason: VIEW_COUNT_HALT_REASON,
      escrow: 50000,
    });

    await expect(
      service.settleHaltedWithViews(
        {} as never,
        db.collaborations.get(COLLAB)!,
        12500,
      ),
    ).rejects.toThrow('에스크로 잔액(50000)');

    expect((await ledger.accountBalances(COLLAB)).ESCROW).toBe(50000);
  });

  it('answers null and changes nothing when the collaboration is no longer halted', async () => {
    const { db, ledger, service } = await build({ stage: 'COUNTING' });

    await expect(
      service.settleHaltedWithViews(
        {} as never,
        db.collaborations.get(COLLAB)!,
        12500,
      ),
    ).resolves.toBeNull();

    expect(db.settlements).toEqual([]);
    expect((await ledger.accountBalances(COLLAB)).ESCROW).toBe(60000);
  });

  it('does not settle a second time after it has settled', async () => {
    const { db, ledger, service } = await resume(12500);

    await expect(
      service.settleHaltedWithViews(
        {} as never,
        db.collaborations.get(COLLAB)!,
        99999,
      ),
    ).resolves.toBeNull();

    expect((await ledger.accountBalances(COLLAB)).CREATOR_PAYABLE).toBe(25000);
  });

  it('refuses views for an offer without a view payment', async () => {
    const { db, service } = await build({
      stage: 'HALTED',
      terms: FIXED_ONLY,
      method: 'FIXED',
    });

    await expect(
      service.settleHaltedWithViews(
        {} as never,
        db.collaborations.get(COLLAB)!,
        100,
      ),
    ).rejects.toThrow('조회수 수당이 없는 협업');
  });

  it('finishes after the commit with the same keys, sending notices once', async () => {
    const { db, jobs, notifications, service } = await resume(12500);

    await service.finishSettlementOf(COLLAB);
    await service.finishSettlementOf(COLLAB);

    expect(db.payouts).toHaveLength(1);
    expect(jobs.pending().map((j) => j.name)).toEqual(['payout-send']);
    expect(notifications.kinds().sort()).toEqual([
      'CREATOR:SETTLEMENT_CONFIRMED',
      'STORE:SETTLEMENT_REFUNDED',
    ]);
  });
});

describe('SettlementsService.settleForced (operator force-payout)', () => {
  async function force(
    amount: number,
    options: Parameters<typeof build>[0] = {},
  ) {
    const ctx = await build({ stage: 'HALTED', ...options });
    // 운영 명령이 연 트랜잭션 안에서 부른다: 던지면 호출한 쪽의 트랜잭션이 함께 되돌아간다.
    const result = await ctx.db
      .atomic(() =>
        ctx.service.settleForced(
          {} as never,
          ctx.db.collaborations.get(COLLAB)!,
          amount,
        ),
      )
      .then(
        (value) => ({ value, error: null as unknown }),
        (error: unknown) => ({ value: null, error }),
      );
    return { ...ctx, ...result };
  }

  it('pays the given amount and returns the rest of the escrow to the store, fee kept', async () => {
    const { db, ledger, value } = await force(20000);

    expect(value).toEqual({ payout: 20000, refund: 40000 });
    expect(await ledger.accountBalances(COLLAB)).toEqual({
      PG_IN: -66000,
      ESCROW: 0,
      CREATOR_PAYABLE: 20000,
      STORE_REFUND: 40000,
      FEE_REVENUE: 6000,
    });
    expect(db.ledger.rows.map((r) => r.reason).slice(2)).toEqual([
      'FORCED_PAYOUT',
      'FORCED_REFUND',
    ]);
    expect(db.payouts[0].idempotencyKey).toBe(forcePayoutKey(COLLAB));
    expect(db.refunds[0].idempotencyKey).toBe(forcePayoutRefundKey(COLLAB));
    expect(db.settlements[0]).toMatchObject({
      finalViews: null,
      viewPayAmount: 20000,
      confirmedBy: 'OPERATOR',
    });
  });

  it('pays the whole escrow and refunds nothing when the amount equals it', async () => {
    const { db, value } = await force(60000);

    expect(value).toEqual({ payout: 60000, refund: 0 });
    expect(db.refunds).toEqual([]);
  });

  it('refunds the whole escrow and creates no payout for zero won', async () => {
    const { db, value } = await force(0);

    expect(value).toEqual({ payout: 0, refund: 60000 });
    expect(db.payouts).toEqual([]);
  });

  it.each([
    ['more than the escrow', 60001],
    ['negative', -1],
    ['fractional', 100.5],
  ])(
    'throws and rolls everything back for an amount that is %s',
    async (_name, amount) => {
      const { db, ledger, error } = await force(amount);

      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toContain('강제 지급액');
      expect(db.collaborations.get(COLLAB)?.stage).toBe('HALTED');
      expect(db.settlements).toEqual([]);
      expect(db.payouts).toEqual([]);
      expect((await ledger.accountBalances(COLLAB)).ESCROW).toBe(60000);
    },
  );
});

describe('SettlementsService.takeSnapshot', () => {
  it('stores the days views once and reads the view count only once for the same day', async () => {
    const { db, viewCount, service } = await build({
      now: new Date(SUBMITTED.getTime() + 2 * DAY),
    });

    await service.takeSnapshot(COLLAB, 2);
    await service.takeSnapshot(COLLAB, 2);

    expect(db.snapshots).toHaveLength(1);
    expect(db.snapshots[0]).toMatchObject({ dayIndex: 2, views: 12500 });
    expect(viewCount.reads).toHaveLength(1);
  });

  it.each([
    ['missing connection', 'noconnection'],
    ['unavailable view count', 'unavailable'],
    ['a negative number', -5],
    ['a fractional number', 1.5],
  ])('stores null, never zero, for %s', async (_name, mode) => {
    const ctx = await build();
    if (mode === 'unavailable')
      ctx.viewCount.next = new ViewCountUnavailableError();
    else if (typeof mode === 'number') ctx.viewCount.next = mode;
    const service =
      mode === 'noconnection'
        ? new SettlementsService(
            ctx.db.settlementsRepository,
            ctx.db.collaborationsRepository,
            { getConnection: () => Promise.resolve(null) } as never,
            ctx.viewCount,
            {} as never,
            ctx.jobs,
            ctx.alert,
            ctx.notifications as never,
            ctx.ledger,
            {} as never,
            {} as never,
            {} as never,
            ctx.viewReport as never,
            {} as never,
            ctx.clock,
            {
              assertDeliveryConfirmed: () => Promise.resolve('proceed'),
            } as never,
            null as never,
            null as never,
          )
        : ctx.service;

    await service.takeSnapshot(COLLAB, 1);

    expect(ctx.db.snapshots).toHaveLength(1);
    expect(ctx.db.snapshots[0].views).toBeNull();
  });

  it('keeps no snapshot for an unexpected error before the final attempt, and null on the final attempt', async () => {
    const { db, viewCount, service } = await build();
    viewCount.next = new Error('timeout');

    await expect(
      service.takeSnapshot(COLLAB, 3, { finalAttempt: false }),
    ).rejects.toThrow('timeout');
    expect(db.snapshots).toEqual([]);

    await service.takeSnapshot(COLLAB, 3, { finalAttempt: true });
    expect(db.snapshots).toHaveLength(1);
    expect(db.snapshots[0].views).toBeNull();
  });

  it('asks for a capture when the latest three days are all unreadable, but not before', async () => {
    const { db, viewCount, viewReport, service } = await build();
    viewCount.next = new ViewCountUnavailableError();

    await service.takeSnapshot(COLLAB, 0);
    await service.takeSnapshot(COLLAB, 1);
    expect(viewReport.calls).toEqual([]);

    await service.takeSnapshot(COLLAB, 2);

    expect(viewReport.calls).toEqual(['requestEvidence']);
    expect(db.collaborations.get(COLLAB)?.stage).toBe('COUNTING');
  });

  it('alerts the operator instead of asking the creator for a capture when a blog click read fails three days in a row', async () => {
    const { db, alert, viewReport, trackingLinks, service } = await build({
      format: 'BLOG',
    });
    trackingLinks.failWith = new Error('db down');

    for (const dayIndex of [0, 1, 2]) {
      await service.takeSnapshot(COLLAB, dayIndex, { finalAttempt: true });
    }

    expect(db.snapshots.map((snapshot) => snapshot.views)).toEqual([
      null,
      null,
      null,
    ]);
    expect(viewReport.calls).toEqual([]);
    expect(alert.alerts).toHaveLength(1);
    expect(alert.alerts[0].body).toContain(COLLAB);
    expect(db.collaborations.get(COLLAB)?.stage).toBe('COUNTING');
  });

  it('does nothing for a collaboration that is not measuring, has no view payment, or already has a calculation', async () => {
    const funded = await build({ stage: 'FUNDED' });
    const fixed = await build({ terms: FIXED_ONLY, method: 'FIXED' });
    const calculated = await build();
    calculated.db.settlements.push({ collaborationId: COLLAB } as never);

    await funded.service.takeSnapshot(COLLAB, 1);
    await fixed.service.takeSnapshot(COLLAB, 1);
    await calculated.service.takeSnapshot(COLLAB, 1);

    expect(funded.viewCount.reads).toEqual([]);
    expect(fixed.viewCount.reads).toEqual([]);
    expect(calculated.viewCount.reads).toEqual([]);
  });

  it('reads nothing before a link has been submitted', async () => {
    const { db, viewCount, service } = await build({ submitted: false });

    await service.takeSnapshot(COLLAB, 0);

    expect(viewCount.reads).toEqual([]);
    expect(db.snapshots[0].views).toBeNull();
  });
});

describe('SettlementsService.haltIfEvidenceMissing', () => {
  it('halts the collaboration, alerts the operator, tells both sides and clears the remaining jobs', async () => {
    const { db, jobs, alert, notifications, service } = await build();
    await jobs.schedule(
      'settle',
      { collaborationId: COLLAB },
      SETTLE_AT,
      settleJobKey(COLLAB),
    );
    await jobs.schedule(
      'view-snapshot',
      { collaborationId: COLLAB, dayIndex: 3 },
      SETTLE_AT,
      snapshotJobKey(COLLAB, 3),
    );

    await service.haltIfEvidenceMissing(COLLAB);

    expect(db.collaborations.get(COLLAB)).toMatchObject({
      stage: 'HALTED',
      stageBeforeHalt: 'COUNTING',
      haltedReason: VIEW_COUNT_HALT_REASON,
    });
    expect(alert.alerts).toHaveLength(1);
    expect(notifications.kinds().sort()).toEqual([
      'CREATOR:COLLABORATION_HALTED',
      'STORE:COLLABORATION_HALTED',
    ]);
    expect(jobs.pending()).toEqual([]);
    // 돈은 에스크로에 그대로 있다.
    expect(db.ledger.rows).toHaveLength(2);
  });

  it('does not halt when a capture or a calculation arrived before the deadline', async () => {
    const withEvidence = await build();
    withEvidence.db.evidence.push({ collaborationId: COLLAB } as never);
    const withCalculation = await build();
    withCalculation.db.settlements.push({ collaborationId: COLLAB } as never);

    await withEvidence.service.haltIfEvidenceMissing(COLLAB);
    await withCalculation.service.haltIfEvidenceMissing(COLLAB);

    expect(withEvidence.db.collaborations.get(COLLAB)?.stage).toBe('COUNTING');
    expect(withCalculation.db.collaborations.get(COLLAB)?.stage).toBe(
      'COUNTING',
    );
    expect(withEvidence.alert.alerts).toEqual([]);
  });

  it('does nothing for a settled or missing collaboration', async () => {
    const settled = await build({ stage: 'SETTLED' });

    await settled.service.haltIfEvidenceMissing(COLLAB);
    await settled.service.haltIfEvidenceMissing(
      '77777777-7777-4777-8777-777777777777',
    );

    expect(settled.db.collaborations.get(COLLAB)?.stage).toBe('SETTLED');
    expect(settled.alert.alerts).toEqual([]);
  });

  it('halts once and sends one notice per side when the job runs again', async () => {
    const { db, notifications, service } = await build();

    await service.haltIfEvidenceMissing(COLLAB);
    await service.haltIfEvidenceMissing(COLLAB);

    expect(db.advances.filter((a) => a.to === 'HALTED')).toHaveLength(1);
    expect(notifications.sent).toHaveLength(2);
  });
});
