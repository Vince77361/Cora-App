import type { JobPayload } from '../../../core/jobs/job-scheduler';
import { PaymentRecheckHandler } from './payment-recheck.handler';

const PAYMENT = '55555555-5555-4555-8555-555555555555';

function build() {
  const calls: Array<[string, number]> = [];
  let failure: Error | null = null;
  const payments = {
    recheck: (paymentId: string, attempt: number) => {
      calls.push([paymentId, attempt]);
      return failure ? Promise.reject(failure) : Promise.resolve();
    },
  };
  return {
    calls,
    failWith: (error: Error) => {
      failure = error;
    },
    handler: new PaymentRecheckHandler(payments as never),
  };
}

describe('PaymentRecheckHandler', () => {
  it('rechecks the payment with the attempt number from the payload', async () => {
    const { calls, handler } = build();

    await handler.run({ paymentId: PAYMENT, attempt: 1 });
    await handler.run({ paymentId: PAYMENT, attempt: 4 });

    expect(calls).toEqual([
      [PAYMENT, 1],
      [PAYMENT, 4],
    ]);
  });

  it('rethrows a service failure so the queue tries again', async () => {
    const { handler, failWith } = build();
    failWith(new Error('pg down'));

    await expect(
      handler.run({ paymentId: PAYMENT, attempt: 1 }),
    ).rejects.toThrow('pg down');
  });

  it.each([
    ['empty payload', {}],
    ['no attempt', { paymentId: PAYMENT }],
    ['no payment id', { attempt: 1 }],
    ['a string attempt', { paymentId: PAYMENT, attempt: '1' }],
    ['a numeric payment id', { paymentId: 5, attempt: 1 }],
    ['a collaboration payload', { collaborationId: PAYMENT }],
  ])('fails the job for %s and checks no payment', async (_name, payload) => {
    const { calls, handler } = build();

    await expect(handler.run(payload as unknown as JobPayload)).rejects.toThrow(
      'paymentId와 attempt가 없어요',
    );

    expect(calls).toEqual([]);
  });
});
