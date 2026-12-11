import { Logger } from '@nestjs/common';
import { FakeMoneyDb } from '../../../test/support/fake-money-db';
import {
  approvedPayment,
  FakeNotifications,
  FakeOperatorAlert,
  FakePaymentLookup,
  FakeRefundPaymentPort,
} from '../../../test/support/fake-money-ports';
import {
  postingsForFullRefund,
  postingsForPaymentApproved,
} from '../ledger/ledger-postings';
import { LedgerService } from '../ledger/ledger.service';
import { DeadlinesService } from './deadlines.service';
import { unsubmittedRefundKey } from './job-keys';
import { RefundsService } from './refunds.service';

const COLLAB = '33333333-3333-4333-8333-333333333333';
const STORE = '11111111-1111-4111-8111-111111111111';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const PAYMENT = '55555555-5555-4555-8555-555555555555';

async function build(
  options: {
    method?: 'NONE' | 'FIXED' | 'PER_VIEW' | 'FIXED_AND_PER_VIEW';
    stage?: 'FUNDED' | 'COUNTING' | 'REFUNDED' | 'SETTLED' | 'HALTED';
    escrow?: number;
    fee?: number;
    // 결제는 있지만 장부에는 아직 안 올린 경우를 만들려고 끈다.
    fundLedger?: boolean;
  } = {},
) {
  const { escrow = 60000, fee = 6000, fundLedger = true } = options;
  const db = new FakeMoneyDb();
  db.addCollaboration({
    id: COLLAB,
    stage: options.stage ?? 'FUNDED',
    settlementMethod: options.method ?? 'PER_VIEW',
    commissionerId: STORE,
    creatorId: CREATOR,
  });
  const lookup = new FakePaymentLookup();
  if (options.method !== 'NONE') {
    lookup.payments = [
      approvedPayment({
        id: PAYMENT,
        collaborationId: COLLAB,
        pgTransactionId: 'pg-main',
        amountEscrow: escrow,
        amountFee: fee,
      }),
    ];
  }
  const ledger = new LedgerService(db.ledger);
  if (fundLedger && options.method !== 'NONE') {
    await ledger.post(
      COLLAB,
      postingsForPaymentApproved({ escrow, fee }),
      `payment:${PAYMENT}`,
    );
  }
  const port = new FakeRefundPaymentPort();
  const refunds = new RefundsService(
    db.settlementsRepository,
    lookup as never,
    port,
    new FakeOperatorAlert(),
  );
  const notifications = new FakeNotifications();
  const ended: string[] = [];
  const endings = {
    onEnded: (id: string) => {
      ended.push(id);
      return Promise.resolve();
    },
  };
  const service = new DeadlinesService(
    db.settlementsRepository,
    db.collaborationsRepository,
    ledger,
    lookup as never,
    refunds,
    notifications as never,
    endings as never,
  );
  return { db, lookup, ledger, port, notifications, ended, service };
}

beforeEach(() => {
  // 환급 결과의 보안 로그가 시험 출력을 어지럽히지 않게 막는다.
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('DeadlinesService.refundUnsubmitted with money', () => {
  it('gives back everything paid, fee included, and ends the collaboration', async () => {
    const { db, ledger, port, notifications, ended, service } = await build();

    await service.refundUnsubmitted(COLLAB);

    expect(db.collaborations.get(COLLAB)?.stage).toBe('REFUNDED');
    // 설계 4장 장부: 보관 → 가게_환급(상한), 수수료_수익 → 가게_환급(수수료). 지급은 없다.
    expect(await ledger.accountBalances(COLLAB)).toEqual({
      PG_IN: -66000,
      ESCROW: 0,
      CREATOR_PAYABLE: 0,
      STORE_REFUND: 66000,
      FEE_REVENUE: 0,
    });
    expect(db.refunds).toHaveLength(1);
    expect(db.refunds[0]).toMatchObject({
      amount: 66000,
      status: 'DONE',
      idempotencyKey: unsubmittedRefundKey(COLLAB),
    });
    expect(port.refundCalls).toEqual([
      {
        pgTransactionId: 'pg-main',
        amount: 66000,
        idempotencyKey: `refund:${db.refunds[0].id}`,
      },
    ]);
    expect(db.payouts).toEqual([]);
    expect(ended).toEqual([COLLAB]);
    expect(notifications.sent).toHaveLength(2);
    expect(notifications.sent[0]).toMatchObject({
      userId: STORE,
      kind: 'UNSUBMITTED_REFUNDED',
      params: { amount: 66000 },
    });
    expect(notifications.sent[1]).toMatchObject({
      userId: CREATOR,
      kind: 'UNSUBMITTED_ENDED',
    });
  });

  it('refunds the cap alone when the fee is zero', async () => {
    const { db, ledger, service } = await build({ escrow: 10000, fee: 0 });

    await service.refundUnsubmitted(COLLAB);

    expect(db.refunds[0].amount).toBe(10000);
    expect((await ledger.accountBalances(COLLAB)).STORE_REFUND).toBe(10000);
  });

  it('refunds and notifies once however many times the job runs', async () => {
    const { db, ledger, port, notifications, ended, service } = await build();

    await service.refundUnsubmitted(COLLAB);
    await service.refundUnsubmitted(COLLAB);
    await service.refundUnsubmitted(COLLAB);

    expect(port.refundCalls).toHaveLength(1);
    expect(db.refunds).toHaveLength(1);
    expect(
      db.ledger.rows.filter((r) => r.idempotencyKey.startsWith('unsubmitted:')),
    ).toHaveLength(2);
    expect((await ledger.accountBalances(COLLAB)).STORE_REFUND).toBe(66000);
    expect(notifications.sent).toHaveLength(2);
    expect(ended).toEqual([COLLAB]);
  });

  it('finishes the PG refund and the notices on the next run when the process died after the commit', async () => {
    const { db, ledger, port, notifications, service } = await build();
    port.failRefund = new Error('pg down');

    await expect(service.refundUnsubmitted(COLLAB)).rejects.toThrow('pg down');

    // 커밋은 끝났다: 단계와 장부와 환급 행이 있고 PG만 아직이다.
    expect(db.collaborations.get(COLLAB)?.stage).toBe('REFUNDED');
    expect(db.refunds[0].status).toBe('PENDING');
    expect(notifications.sent).toEqual([]);

    port.failRefund = null;
    await service.refundUnsubmitted(COLLAB);

    expect(db.refunds[0].status).toBe('DONE');
    expect(port.refundedKeys.size).toBe(1);
    expect(notifications.sent).toHaveLength(2);
    // 다시 돌아도 장부는 두 배가 되지 않는다.
    expect((await ledger.accountBalances(COLLAB)).STORE_REFUND).toBe(66000);
  });

  it.each(['SETTLED', 'COUNTING', 'HALTED'] as const)(
    'does not touch a %s collaboration, which has no refund of this job',
    async (stage) => {
      const { db, port, notifications, service } = await build({ stage });

      await service.refundUnsubmitted(COLLAB);

      expect(db.collaborations.get(COLLAB)?.stage).toBe(stage);
      expect(db.refunds).toEqual([]);
      expect(port.refundCalls).toEqual([]);
      expect(notifications.sent).toEqual([]);
    },
  );

  it('leaves a collaboration the operator already moved to REFUNDED alone', async () => {
    const { db, port, notifications, service } = await build({
      stage: 'REFUNDED',
    });

    await service.refundUnsubmitted(COLLAB);

    expect(db.refunds).toEqual([]);
    expect(port.refundCalls).toEqual([]);
    expect(notifications.sent).toEqual([]);
  });

  it('does nothing for a collaboration that no longer exists', async () => {
    const { port, service } = await build();

    await service.refundUnsubmitted('77777777-7777-4777-8777-777777777777');

    expect(port.refundCalls).toEqual([]);
  });

  it('throws and changes nothing when the funded collaboration has no payment', async () => {
    const { db, lookup, service } = await build();
    lookup.payments = [];

    await expect(service.refundUnsubmitted(COLLAB)).rejects.toThrow(
      '결제를 찾을 수 없어요',
    );

    expect(db.collaborations.get(COLLAB)?.stage).toBe('FUNDED');
    expect(db.refunds).toEqual([]);
  });

  it('rolls the stage back when the ledger does not hold the money it is told to refund', async () => {
    const { db, port, notifications, service } = await build({
      fundLedger: false,
    });

    await expect(service.refundUnsubmitted(COLLAB)).rejects.toThrow(
      '장부 오류',
    );

    expect(db.collaborations.get(COLLAB)?.stage).toBe('FUNDED');
    expect(db.refunds).toEqual([]);
    expect(db.ledger.rows).toEqual([]);
    expect(port.refundCalls).toEqual([]);
    expect(notifications.sent).toEqual([]);
  });

  it('refuses to refund a funded collaboration whose ledger already holds an unsubmitted refund', async () => {
    const { db, ledger, service } = await build();
    await ledger.post(
      COLLAB,
      postingsForFullRefund({ escrow: 60000, fee: 6000 }),
      `unsubmitted:${COLLAB}`,
    );

    await expect(service.refundUnsubmitted(COLLAB)).rejects.toThrow(
      '환급 장부 줄이 이미 있어요',
    );

    expect(db.collaborations.get(COLLAB)?.stage).toBe('FUNDED');
    expect(db.refunds).toEqual([]);
  });
});

describe('DeadlinesService.refundUnsubmitted without money (voucher only)', () => {
  it('ends the collaboration without any ledger row or refund and tells both sides it ended', async () => {
    const { db, port, notifications, ended, service } = await build({
      method: 'NONE',
    });

    await service.refundUnsubmitted(COLLAB);

    expect(db.collaborations.get(COLLAB)?.stage).toBe('REFUNDED');
    expect(db.ledger.rows).toEqual([]);
    expect(db.refunds).toEqual([]);
    expect(port.refundCalls).toEqual([]);
    expect(ended).toEqual([COLLAB]);
    expect(notifications.kinds().sort()).toEqual([
      'CREATOR:UNSUBMITTED_ENDED',
      'STORE:UNSUBMITTED_ENDED',
    ]);
    // 금액이 든 환급 문구는 보내지 않는다.
    expect(
      notifications.sent.some((n) => n.kind === 'UNSUBMITTED_REFUNDED'),
    ).toBe(false);
  });

  it('ends and notifies once when the job runs again', async () => {
    const { notifications, ended, service } = await build({ method: 'NONE' });

    await service.refundUnsubmitted(COLLAB);
    await service.refundUnsubmitted(COLLAB);

    expect(ended).toEqual([COLLAB]);
    expect(notifications.sent).toHaveLength(2);
  });

  it('does not send the unsubmitted notice for a collaboration another path already ended', async () => {
    const { notifications, ended, service } = await build({
      method: 'NONE',
      stage: 'REFUNDED',
    });

    await service.refundUnsubmitted(COLLAB);

    expect(ended).toEqual([]);
    expect(notifications.sent).toEqual([]);
  });
});

describe('DeadlinesService.remind', () => {
  it('reminds the creator how many days are left while nothing is submitted', async () => {
    const { notifications, service } = await build();

    await service.remind(COLLAB, 3);

    expect(notifications.sent).toEqual([
      {
        userId: CREATOR,
        role: 'CREATOR',
        kind: 'SUBMIT_REMINDER',
        params: { days: 3 },
        target: { kind: 'COLLABORATION', id: COLLAB },
        dedupeKey: `reminder:${COLLAB}:3`,
      },
    ]);
  });

  it('keeps one reminder per day count and sends the three-day and one-day ones separately', async () => {
    const { notifications, service } = await build();

    await service.remind(COLLAB, 3);
    await service.remind(COLLAB, 3);
    await service.remind(COLLAB, 1);

    expect(notifications.sent.map((n) => n.params)).toEqual([
      { days: 3 },
      { days: 1 },
    ]);
  });

  it.each(['COUNTING', 'SETTLED', 'REFUNDED', 'HALTED'] as const)(
    'stays silent once the collaboration is %s',
    async (stage) => {
      const { notifications, service } = await build({ stage });

      await service.remind(COLLAB, 1);

      expect(notifications.sent).toEqual([]);
    },
  );

  it('stays silent for a collaboration that no longer exists', async () => {
    const { notifications, service } = await build();

    await service.remind('77777777-7777-4777-8777-777777777777', 1);

    expect(notifications.sent).toEqual([]);
  });
});
