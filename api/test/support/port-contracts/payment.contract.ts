import type { PaymentPort } from '../../../src/core/integrations/payment/payment.port';

export interface PaymentHarness {
  port: PaymentPort;
  // PG가 이 결제를 승인했다는 상태를 만든다.
  approveAtPg: (paymentId: string, amount: number) => Promise<void>;
  // 사용자가 결제창만 닫은 상태. 그 창으로 아직 돈이 나갈 수 있다.
  closeWindowAtPg: (paymentId: string) => Promise<void>;
  // PG가 "이 결제창으로는 더 승인될 수 없다"고 확정한 상태(사용자 취소가 확인됨, 기한 만료).
  cancelAtPg: (paymentId: string) => Promise<void>;
  // 승인된 결제에 대해 PG가 보내는 서명된 통지.
  signedWebhook: (paymentId: string) => { rawBody: string; signature: string };
  // 서명은 그대로 두고 본문만 바꾼다. 본문은 여전히 올바른 JSON이어야 서명 검사가 막는지 확인된다.
  tamper: (rawBody: string) => string;
  // 같은 idempotencyKey로 PG에 실제로 반영된 환급 수.
  effectiveRefunds: (idempotencyKey: string) => Promise<number>;
}

export function paymentContract(make: () => Promise<PaymentHarness>): void {
  it('creates a checkout url', async () => {
    const { port } = await make();
    const { checkoutUrl } = await port.createCheckout({
      paymentId: 'pay_1',
      amount: 50000,
      method: 'CARD',
      orderName: '협업',
    });
    expect(checkoutUrl).not.toBe('');
  });

  it('reads a signed notice', async () => {
    const h = await make();
    await h.approveAtPg('pay_1', 50000);
    const { rawBody, signature } = h.signedWebhook('pay_1');

    const notice = h.port.verifyWebhook(rawBody, signature);

    expect(notice).toMatchObject({ paymentId: 'pay_1', status: 'APPROVED' });
    expect(notice?.pgTransactionId).not.toBe('');
  });

  it('returns null for a tampered body and for a wrong signature', async () => {
    const h = await make();
    await h.approveAtPg('pay_1', 50000);
    const { rawBody, signature } = h.signedWebhook('pay_1');

    expect(h.port.verifyWebhook(h.tamper(rawBody), signature)).toBeNull();
    expect(h.port.verifyWebhook(rawBody, 'not-the-signature')).toBeNull();
    expect(h.port.verifyWebhook(rawBody, '')).toBeNull();
  });

  it('reports an approved payment from fetchStatus with its pg transaction id', async () => {
    const h = await make();
    await h.approveAtPg('pay_1', 50000);

    const status = await h.port.fetchStatus('pay_1');

    expect(status.status).toBe('APPROVED');
    expect(status.pgTransactionId).toEqual(expect.any(String));
    expect(status.pgTransactionId).not.toBe('');
  });

  // 돈 안전 계약(payment.port.ts): 창만 닫힌 결제를 FAILED로 돌려주면 서버가 새 결제창을 열고, 첫 창이 나중에 승인돼 이중 결제가 된다.
  it('reports PENDING, not FAILED, while the checkout window may still pay', async () => {
    const h = await make();
    await h.closeWindowAtPg('pay_closed');

    await expect(h.port.fetchStatus('pay_closed')).resolves.toEqual({
      status: 'PENDING',
      pgTransactionId: null,
    });
  });

  it('reports FAILED only when the PG confirmed the payment can no longer be approved', async () => {
    const h = await make();
    await h.cancelAtPg('pay_cancelled');

    const status = await h.port.fetchStatus('pay_cancelled');

    expect(status.status).toBe('FAILED');
  });

  it('refunds once for the same idempotency key', async () => {
    const h = await make();
    await h.approveAtPg('pay_1', 50000);
    const input = {
      pgTransactionId: 'tx-1',
      amount: 50000,
      idempotencyKey: 'refund-1',
    };

    const first = await h.port.refund(input);
    const second = await h.port.refund(input);

    expect(second.externalId).toBe(first.externalId);
    await expect(h.effectiveRefunds('refund-1')).resolves.toBe(1);
  });
}
