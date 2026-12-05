import {
  PayoutFailedError,
  type PayoutPort,
} from '../../../src/core/integrations/payout/payout.port';

type SendInput = Parameters<PayoutPort['send']>[0];

export interface PayoutHarness {
  port: PayoutPort;
  // 같은 idempotencyKey로 실제로 나간 송금 수.
  effectiveSends: (idempotencyKey: string) => Promise<number>;
  // 송금 서비스가 이 요청을 실패로 답하는 상황을 만들고, 그때 보낼 입력을 돌려준다.
  failingSend: (base: SendInput) => Promise<SendInput>;
}

const BASE: SendInput = {
  bankCode: '004',
  accountNumber: '1234567890',
  holderName: '김크리',
  amount: 1000,
  idempotencyKey: 'payout-1',
};

export function payoutContract(make: () => Promise<PayoutHarness>): void {
  it('sends once and returns the same id for the same idempotency key', async () => {
    const h = await make();

    const first = await h.port.send(BASE);
    const second = await h.port.send(BASE);

    expect(first.externalId).not.toBe('');
    expect(second.externalId).toBe(first.externalId);
    await expect(h.effectiveSends(BASE.idempotencyKey)).resolves.toBe(1);
  });

  it('throws PayoutFailedError when the service answers with a failure and sends nothing', async () => {
    const h = await make();
    const input = await h.failingSend({ ...BASE, idempotencyKey: 'payout-2' });

    await expect(h.port.send(input)).rejects.toBeInstanceOf(PayoutFailedError);
    await expect(h.effectiveSends('payout-2')).resolves.toBe(0);
  });
}
