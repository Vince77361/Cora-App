import { Logger } from '@nestjs/common';
import { FakeMoneyDb } from '../../../test/support/fake-money-db';
import {
  approvedPayment,
  FakeOperatorAlert,
  FakePaymentLookup,
  FakeRefundPaymentPort,
} from '../../../test/support/fake-money-ports';
import { lateRefundKey, unsubmittedRefundKey } from './job-keys';
import { RefundsService } from './refunds.service';

const COLLAB = '33333333-3333-4333-8333-333333333333';
const OTHER_COLLAB = '44444444-4444-4444-8444-444444444444';
const PAYMENT = '55555555-5555-4555-8555-555555555555';
const LATE_PAYMENT = '66666666-6666-4666-8666-666666666666';

function build() {
  const db = new FakeMoneyDb();
  db.addCollaboration({ id: COLLAB });
  db.addCollaboration({ id: OTHER_COLLAB });
  const lookup = new FakePaymentLookup();
  lookup.payments = [
    approvedPayment({
      id: PAYMENT,
      collaborationId: COLLAB,
      pgTransactionId: 'pg-main',
      amountEscrow: 60000,
      amountFee: 6000,
    }),
  ];
  const port = new FakeRefundPaymentPort();
  const alert = new FakeOperatorAlert();
  const service = new RefundsService(
    db.settlementsRepository,
    lookup as never,
    port,
    alert,
  );
  return { db, lookup, port, alert, service };
}

// 보안 로그는 한 줄 JSON이다. 시험이 로그 출력으로 어지러워지지 않게 막고, 남은 줄만 본다.
function captureSecurityLog() {
  const lines: Array<Record<string, unknown>> = [];
  const keep = (line: unknown) => {
    if (typeof line === 'string' && line.includes('REFUND_RESULT')) {
      lines.push(JSON.parse(line) as Record<string, unknown>);
    }
  };
  jest.spyOn(Logger.prototype, 'log').mockImplementation(keep);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(keep);
  return lines;
}

afterEach(() => jest.restoreAllMocks());

describe('RefundsService.request', () => {
  it('creates no row for a zero-won refund', async () => {
    const { db, service } = build();

    await expect(
      service.request(COLLAB, 0, 'settle-refund:c'),
    ).resolves.toBeNull();

    expect(db.refunds).toEqual([]);
  });

  it('keeps one row when the same key is requested twice', async () => {
    const { db, service } = build();
    const tx = {} as never;

    await service.request(COLLAB, 35000, 'settle-refund:c', tx);
    await service.request(COLLAB, 35000, 'settle-refund:c', tx);

    expect(db.refunds).toHaveLength(1);
    expect(db.refunds[0]).toMatchObject({ amount: 35000, status: 'PENDING' });
  });

  it('only creates the row inside the callers transaction and leaves the PG call for after the commit', async () => {
    const { port, service } = build();

    const row = await service.request(
      COLLAB,
      35000,
      'settle-refund:c',
      {} as never,
    );

    expect(row?.status).toBe('PENDING');
    expect(port.refundCalls).toEqual([]);
  });

  it('refunds at once when there is no transaction to wait for', async () => {
    captureSecurityLog();
    const { db, port, service } = build();

    await service.request(COLLAB, 35000, 'settle-refund:c');

    expect(port.refundCalls).toEqual([
      {
        pgTransactionId: 'pg-main',
        amount: 35000,
        idempotencyKey: `refund:${db.refunds[0].id}`,
      },
    ]);
    expect(db.refunds[0].status).toBe('DONE');
  });
});

describe('RefundsService.execute', () => {
  it('sends a pending refund once, whatever number of times the job runs', async () => {
    captureSecurityLog();
    const { db, port, service } = build();
    await service.request(
      COLLAB,
      66000,
      unsubmittedRefundKey(COLLAB),
      {} as never,
    );
    const id = db.refunds[0].id;

    await service.execute(id);
    await service.execute(id);
    await service.execute(id);

    expect(port.refundCalls).toHaveLength(1);
    expect(port.refundCalls[0].amount).toBe(66000);
    expect(db.refunds[0]).toMatchObject({
      status: 'DONE',
      externalId: `pg-refund:${id}`,
    });
  });

  it('does nothing for a refund that does not exist', async () => {
    const { port, service } = build();

    await service.execute('77777777-7777-4777-8777-777777777777');

    expect(port.refundCalls).toEqual([]);
  });

  it('keeps the row pending and rethrows when the PG fails, so the queue tries again', async () => {
    captureSecurityLog();
    const { db, port, service } = build();
    await service.request(COLLAB, 35000, 'settle-refund:c', {} as never);
    port.failRefund = new Error('pg down');

    await expect(service.execute(db.refunds[0].id)).rejects.toThrow('pg down');

    expect(db.refunds[0].status).toBe('PENDING');
    port.failRefund = null;
    await service.execute(db.refunds[0].id);
    expect(db.refunds[0].status).toBe('DONE');
  });

  it('alerts the operator only on the final attempt, so retries do not pile up alarms', async () => {
    captureSecurityLog();
    const { db, port, alert, service } = build();
    await service.request(COLLAB, 35000, 'settle-refund:c', {} as never);
    port.failRefund = new Error('pg down');
    const id = db.refunds[0].id;

    await expect(
      service.execute(id, { finalAttempt: false }),
    ).rejects.toThrow();
    expect(alert.alerts).toEqual([]);

    await expect(service.execute(id, { finalAttempt: true })).rejects.toThrow();
    expect(alert.alerts).toHaveLength(1);
    expect(alert.alerts[0].body).toContain(id);
  });

  it('alerts when it does not know whether this is the final attempt', async () => {
    captureSecurityLog();
    const { db, port, alert, service } = build();
    await service.request(COLLAB, 35000, 'settle-refund:c', {} as never);
    port.failRefund = new Error('pg down');

    await expect(service.execute(db.refunds[0].id)).rejects.toThrow();

    expect(alert.alerts).toHaveLength(1);
  });

  it('still throws the PG error when the operator alert itself fails', async () => {
    captureSecurityLog();
    const { db, port, alert, service } = build();
    await service.request(COLLAB, 35000, 'settle-refund:c', {} as never);
    port.failRefund = new Error('pg down');
    alert.failWith = new Error('mail down');
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    await expect(service.execute(db.refunds[0].id)).rejects.toThrow('pg down');
  });

  it('sends the same PG key again when only the DONE update failed, so the PG refunds once', async () => {
    captureSecurityLog();
    const { db, port, service } = build();
    await service.request(COLLAB, 35000, 'settle-refund:c', {} as never);
    const id = db.refunds[0].id;
    const markDone = jest
      .spyOn(db.settlementsRepository, 'markRefundDone')
      .mockRejectedValueOnce(new Error('db down'));

    await expect(service.execute(id)).rejects.toThrow('db down');
    expect(db.refunds[0].status).toBe('PENDING');
    await service.execute(id);

    expect(markDone).toHaveBeenCalledTimes(2);
    expect(port.refundCalls).toHaveLength(2);
    // 두 번 보냈지만 키가 같아 PG에서는 한 번의 환급이다.
    expect(port.refundedKeys.size).toBe(1);
    expect(db.refunds[0].status).toBe('DONE');
  });

  it('logs the amount of a sent refund and the failure reason without anything else', async () => {
    const lines = captureSecurityLog();
    const { db, port, service } = build();
    await service.request(COLLAB, 35000, 'settle-refund:c', {} as never);
    port.failRefund = new TypeError('secret detail');
    const id = db.refunds[0].id;

    await expect(service.execute(id)).rejects.toThrow();
    port.failRefund = null;
    await service.execute(id);

    expect(lines.map((l) => [l.result, l.reason, l.amount, l.target])).toEqual([
      ['FAILED', 'TypeError', 35000, COLLAB],
      ['ALLOWED', 'SENT', 35000, COLLAB],
    ]);
  });
});

describe('RefundsService PG transaction lookup', () => {
  it('refunds a late payment against that payments own PG transaction', async () => {
    captureSecurityLog();
    const { db, lookup, port, service } = build();
    lookup.payments.push(
      approvedPayment({
        id: LATE_PAYMENT,
        collaborationId: COLLAB,
        pgTransactionId: 'pg-late',
        amountEscrow: 60000,
        amountFee: 6000,
      }),
    );
    await service.request(COLLAB, 66000, lateRefundKey(LATE_PAYMENT));

    expect(port.refundCalls[0].pgTransactionId).toBe('pg-late');
    expect(db.refunds[0].status).toBe('DONE');
  });

  it('does not send a refund keyed to a payment of another collaboration', async () => {
    captureSecurityLog();
    const { db, lookup, port, service } = build();
    lookup.payments.push(
      approvedPayment({
        id: LATE_PAYMENT,
        collaborationId: OTHER_COLLAB,
        pgTransactionId: 'pg-other',
        amountEscrow: 1000,
        amountFee: 100,
      }),
    );
    await service.request(
      COLLAB,
      66000,
      lateRefundKey(LATE_PAYMENT),
      {} as never,
    );

    await expect(service.execute(db.refunds[0].id)).rejects.toThrow(
      '환급할 결제를 찾을 수 없어요',
    );

    expect(port.refundCalls).toEqual([]);
  });

  it('throws when the collaboration has no funding payment to give back', async () => {
    captureSecurityLog();
    const { db, lookup, port, service } = build();
    lookup.payments = [];
    await service.request(COLLAB, 35000, 'settle-refund:c', {} as never);

    await expect(service.execute(db.refunds[0].id)).rejects.toThrow(
      '환급할 결제를 찾을 수 없어요',
    );
    expect(port.refundCalls).toEqual([]);
  });
});

describe('RefundsService.retry (operator command)', () => {
  it('answers already-done without calling the PG for a finished refund', async () => {
    captureSecurityLog();
    const { db, port, service } = build();
    await service.request(COLLAB, 35000, 'settle-refund:c');
    port.refundCalls.length = 0;

    await expect(service.retry(db.refunds[0].id)).resolves.toBe('already-done');

    expect(port.refundCalls).toEqual([]);
  });

  it('resends a failed refund with the same key and marks it done', async () => {
    captureSecurityLog();
    const { db, port, service } = build();
    await service.request(COLLAB, 35000, 'settle-refund:c', {} as never);
    db.refunds[0].status = 'FAILED';
    const id = db.refunds[0].id;

    await expect(service.retry(id)).resolves.toBe('done');

    expect(port.refundCalls[0].idempotencyKey).toBe(`refund:${id}`);
    expect(db.refunds[0].status).toBe('DONE');
  });

  it('throws for a refund that does not exist', async () => {
    const { service } = build();

    await expect(
      service.retry('77777777-7777-4777-8777-777777777777'),
    ).rejects.toThrow('환급을 찾을 수 없어요');
  });
});
