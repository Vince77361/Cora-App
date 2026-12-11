import { JobHandlerRegistry } from '../../../core/jobs/job-handler-registry';
import type { JobPayload } from '../../../core/jobs/job-scheduler';
import { DeliveryAutoConfirmHandler } from './delivery-auto-confirm.handler';
import { EvidenceMissingHaltHandler } from './evidence-missing-halt.handler';
import { PayoutSendHandler } from './payout-send.handler';
import { RefundUnsubmittedHandler } from './refund-unsubmitted.handler';
import { SettleHandler } from './settle.handler';
import { SettlementAutoConfirmHandler } from './settlement-auto-confirm.handler';
import { SubmitReminderHandler } from './submit-reminder.handler';
import { ViewSnapshotHandler } from './view-snapshot.handler';

const COLLAB = '33333333-3333-4333-8333-333333333333';
const PAYOUT = '55555555-5555-4555-8555-555555555555';

// 서비스 호출을 기록하는 손 구현. 처리기가 서비스에 무엇을 넘기는지만 본다(서비스 규칙은 서비스 시험이 본다).
function recorder<Args extends unknown[]>() {
  const calls: Args[] = [];
  let failure: Error | null = null;
  return {
    calls,
    failWith: (error: Error) => {
      failure = error;
    },
    fn: (...args: Args): Promise<void> => {
      calls.push(args);
      return failure ? Promise.reject(failure) : Promise.resolve();
    },
  };
}

// 처리기가 동기로 던지든 거절된 약속을 돌려주든 큐에는 같은 실패다. 시험은 둘을 같은 것으로 본다.
function rejectionOf(call: () => Promise<void>): Promise<unknown> {
  return (async () => call())().then(
    () => null,
    (e: unknown) => e,
  );
}

describe('SettleHandler', () => {
  it('settles with the collaboration id and the ledger key settle:<id>, passing the job context along', async () => {
    const settle = recorder<[string, string, unknown]>();
    const handler = new SettleHandler({ settle: settle.fn } as never);
    const context = { finalAttempt: false };

    await handler.run({ collaborationId: COLLAB }, context);

    // 설계 4장: 정산 장부의 중복 방지 키는 작업 키와 같은 settle:<협업 id>다.
    expect(settle.calls).toEqual([[COLLAB, `settle:${COLLAB}`, context]]);
  });

  it('lets the service error reach the queue so the job is retried', async () => {
    const settle = recorder<[string, string, unknown]>();
    settle.failWith(new Error('db down'));
    const handler = new SettleHandler({ settle: settle.fn } as never);

    await expect(handler.run({ collaborationId: COLLAB })).rejects.toThrow(
      'db down',
    );
  });

  it.each([
    ['no collaboration id', {}],
    ['a numeric collaboration id', { collaborationId: 7 }],
  ])(
    'fails the job for a payload with %s and never calls the service',
    async (_name, payload) => {
      const settle = recorder<[string, string, unknown]>();
      const handler = new SettleHandler({ settle: settle.fn } as never);

      const error = await rejectionOf(() => handler.run(payload as JobPayload));

      expect(error).toBeInstanceOf(Error);
      expect(settle.calls).toEqual([]);
    },
  );

  it('shows a bad payload as a rejected job through the registry, not as a thrown call', async () => {
    const settle = recorder<[string, string, unknown]>();
    const handler = new SettleHandler({ settle: settle.fn } as never);
    const registry = new JobHandlerRegistry();
    registry.register('settle', (payload, context) =>
      handler.run(payload, context),
    );

    const outcome = registry.run('settle', {}, { finalAttempt: true });

    await expect(outcome).rejects.toThrow('collaborationId');
  });
});

describe('RefundUnsubmittedHandler', () => {
  it('refunds the collaboration and passes the job context so only the final attempt alerts', async () => {
    const refund = recorder<[string, unknown]>();
    const handler = new RefundUnsubmittedHandler({
      refundUnsubmitted: refund.fn,
    } as never);
    const context = { finalAttempt: true, jobId: 'j1' };

    await handler.run({ collaborationId: COLLAB }, context);

    expect(refund.calls).toEqual([[COLLAB, context]]);
  });

  it('rethrows a service failure and rejects a payload without the collaboration id', async () => {
    const refund = recorder<[string, unknown]>();
    refund.failWith(new Error('pg down'));
    const handler = new RefundUnsubmittedHandler({
      refundUnsubmitted: refund.fn,
    } as never);

    await expect(handler.run({ collaborationId: COLLAB })).rejects.toThrow(
      'pg down',
    );
    refund.calls.length = 0;
    expect(await rejectionOf(() => handler.run({}))).toBeInstanceOf(Error);
    expect(refund.calls).toEqual([]);
  });
});

describe('PayoutSendHandler', () => {
  it('sends the payout named in the payload', async () => {
    const send = recorder<[string]>();
    const handler = new PayoutSendHandler({ send: send.fn } as never);

    await handler.run({ payoutId: PAYOUT });

    expect(send.calls).toEqual([[PAYOUT]]);
  });

  it('rethrows a transfer failure so the queue tries again', async () => {
    const send = recorder<[string]>();
    send.failWith(new Error('timeout'));
    const handler = new PayoutSendHandler({ send: send.fn } as never);

    await expect(handler.run({ payoutId: PAYOUT })).rejects.toThrow('timeout');
  });

  it.each([
    ['empty payload', {}],
    ['numeric id', { payoutId: 12 }],
    ['collaboration payload', { collaborationId: COLLAB }],
  ])(
    'fails the job with a clear message for %s and sends no money',
    async (_name, payload) => {
      const send = recorder<[string]>();
      const handler = new PayoutSendHandler({ send: send.fn } as never);

      await expect(handler.run(payload as JobPayload)).rejects.toThrow(
        'payoutId가 없어요',
      );

      expect(send.calls).toEqual([]);
    },
  );
});

describe('ViewSnapshotHandler', () => {
  it('takes the snapshot of the given day with the job context', async () => {
    const snapshot = recorder<[string, number, unknown]>();
    const handler = new ViewSnapshotHandler({
      takeSnapshot: snapshot.fn,
    } as never);
    const context = { finalAttempt: true };

    await handler.run({ collaborationId: COLLAB, dayIndex: 3 }, context);

    expect(snapshot.calls).toEqual([[COLLAB, 3, context]]);
  });

  it.each([0, 7, 14])(
    'accepts day %i, the ends of the measurement range',
    async (dayIndex) => {
      const snapshot = recorder<[string, number, unknown]>();
      const handler = new ViewSnapshotHandler({
        takeSnapshot: snapshot.fn,
      } as never);

      await handler.run({ collaborationId: COLLAB, dayIndex });

      expect(snapshot.calls[0][1]).toBe(dayIndex);
    },
  );

  it.each([
    ['one past the range', 15],
    ['negative', -1],
    ['fractional', 1.5],
    ['a string', '3'],
    ['missing', undefined],
  ])(
    'rejects a day index that is %s and reads nothing',
    async (_name, dayIndex) => {
      const snapshot = recorder<[string, number, unknown]>();
      const handler = new ViewSnapshotHandler({
        takeSnapshot: snapshot.fn,
      } as never);

      const error = await rejectionOf(() =>
        handler.run({ collaborationId: COLLAB, dayIndex } as JobPayload),
      );

      expect(error).toBeInstanceOf(Error);
      expect(snapshot.calls).toEqual([]);
    },
  );
});

describe('SubmitReminderHandler', () => {
  it('reminds with the days left from the payload', async () => {
    const remind = recorder<[string, number]>();
    const handler = new SubmitReminderHandler({ remind: remind.fn } as never);

    await handler.run({ collaborationId: COLLAB, daysLeft: 3 });
    await handler.run({ collaborationId: COLLAB, daysLeft: 1 });

    expect(remind.calls).toEqual([
      [COLLAB, 3],
      [COLLAB, 1],
    ]);
  });

  it.each([
    ['zero', 0],
    ['negative', -2],
    ['fractional', 0.5],
    ['missing', undefined],
  ])(
    'rejects days left that is %s and sends no reminder',
    async (_name, daysLeft) => {
      const remind = recorder<[string, number]>();
      const handler = new SubmitReminderHandler({ remind: remind.fn } as never);

      const error = await rejectionOf(() =>
        handler.run({ collaborationId: COLLAB, daysLeft }),
      );

      expect(error).toBeInstanceOf(Error);
      expect(remind.calls).toEqual([]);
    },
  );
});

describe('DeliveryAutoConfirmHandler', () => {
  it('auto confirms the collaboration and rethrows a failure for the retry', async () => {
    const confirm = recorder<[string]>();
    const handler = new DeliveryAutoConfirmHandler({
      autoConfirm: confirm.fn,
    } as never);

    await handler.run({ collaborationId: COLLAB });
    expect(confirm.calls).toEqual([[COLLAB]]);

    confirm.failWith(new Error('db down'));
    await expect(handler.run({ collaborationId: COLLAB })).rejects.toThrow(
      'db down',
    );
  });

  it('rejects a payload without the collaboration id', async () => {
    const confirm = recorder<[string]>();
    const handler = new DeliveryAutoConfirmHandler({
      autoConfirm: confirm.fn,
    } as never);

    expect(await rejectionOf(() => handler.run({}))).toBeInstanceOf(Error);
    expect(confirm.calls).toEqual([]);
  });
});

describe('EvidenceMissingHaltHandler', () => {
  it('halts when the evidence is missing, using the collaboration id', async () => {
    const halt = recorder<[string]>();
    const handler = new EvidenceMissingHaltHandler({
      haltIfEvidenceMissing: halt.fn,
    } as never);

    await handler.run({ collaborationId: COLLAB });

    expect(halt.calls).toEqual([[COLLAB]]);
  });

  it('rethrows a failure and rejects a payload without the collaboration id', async () => {
    const halt = recorder<[string]>();
    halt.failWith(new Error('mail down'));
    const handler = new EvidenceMissingHaltHandler({
      haltIfEvidenceMissing: halt.fn,
    } as never);

    await expect(handler.run({ collaborationId: COLLAB })).rejects.toThrow(
      'mail down',
    );
    halt.calls.length = 0;
    expect(await rejectionOf(() => handler.run({}))).toBeInstanceOf(Error);
    expect(halt.calls).toEqual([]);
  });
});

describe('SettlementAutoConfirmHandler', () => {
  it('auto confirms the view report with the job context', async () => {
    const confirm = recorder<[string, unknown]>();
    const handler = new SettlementAutoConfirmHandler({
      autoConfirm: confirm.fn,
    } as never);
    const context = { finalAttempt: false };

    await handler.run({ collaborationId: COLLAB }, context);

    expect(confirm.calls).toEqual([[COLLAB, context]]);
  });

  it('rethrows a failure and rejects a payload without the collaboration id', async () => {
    const confirm = recorder<[string, unknown]>();
    confirm.failWith(new Error('db down'));
    const handler = new SettlementAutoConfirmHandler({
      autoConfirm: confirm.fn,
    } as never);

    await expect(handler.run({ collaborationId: COLLAB })).rejects.toThrow(
      'db down',
    );
    confirm.calls.length = 0;
    expect(await rejectionOf(() => handler.run({}))).toBeInstanceOf(Error);
    expect(confirm.calls).toEqual([]);
  });
});
