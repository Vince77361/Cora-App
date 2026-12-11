import { Payment } from '@prisma/client';
import { OperatorAlertPort } from '../../src/core/integrations/operator-alert/operator-alert.port';
import { PaymentPort } from '../../src/core/integrations/payment/payment.port';
import {
  PayoutFailedError,
  PayoutPort,
} from '../../src/core/integrations/payout/payout.port';
import { NotificationsService } from '../../src/core/notifications/notifications.service';

export type FakeNotifyInput = Parameters<NotificationsService['notify']>[0];

// 알림은 (사용자, 중복 방지 키)마다 한 건이다. 같은 키로 다시 보내면 조용히 한 건으로 남는 실제 동작만 흉내 낸다.
export class FakeNotifications {
  readonly sent: FakeNotifyInput[] = [];
  // 모든 호출(중복 포함). 같은 알림을 몇 번 보내려 했는지 본다.
  readonly attempts: FakeNotifyInput[] = [];
  failWith: Error | null = null;

  notify(input: FakeNotifyInput): Promise<void> {
    this.attempts.push(input);
    if (this.failWith) return Promise.reject(this.failWith);
    const duplicate =
      input.dedupeKey !== undefined &&
      this.sent.some(
        (s) => s.userId === input.userId && s.dedupeKey === input.dedupeKey,
      );
    if (!duplicate) this.sent.push(input);
    return Promise.resolve();
  }

  kinds(): string[] {
    return this.sent.map((s) => `${s.role}:${s.kind}`);
  }
}

export class FakeOperatorAlert extends OperatorAlertPort {
  readonly alerts: Array<{ subject: string; body: string }> = [];
  failWith: Error | null = null;

  alert(input: { subject: string; body: string }): Promise<void> {
    this.alerts.push({ subject: input.subject, body: input.body });
    return this.failWith ? Promise.reject(this.failWith) : Promise.resolve();
  }
}

// 송금 포트. 같은 중복 방지 키로 다시 불러도 한 번만 나간 것으로 센다(실제 포트의 계약).
export class FakePayoutPort extends PayoutPort {
  readonly calls: Array<Parameters<PayoutPort['send']>[0]> = [];
  readonly sentKeys = new Set<string>();
  // 'fail'은 송금 쪽이 실패를 알린 것, 'error'는 연결 오류 같은 예상 밖의 오류다.
  mode: 'ok' | 'fail' | 'error' = 'ok';

  send(
    input: Parameters<PayoutPort['send']>[0],
  ): Promise<{ externalId: string }> {
    this.calls.push(input);
    if (this.mode === 'fail') return Promise.reject(new PayoutFailedError());
    if (this.mode === 'error') return Promise.reject(new Error('timeout'));
    this.sentKeys.add(input.idempotencyKey);
    return Promise.resolve({ externalId: `ext-${input.idempotencyKey}` });
  }
}

// 환급만 쓰는 PG 포트.
export class FakeRefundPaymentPort extends PaymentPort {
  readonly refundCalls: Array<Parameters<PaymentPort['refund']>[0]> = [];
  readonly refundedKeys = new Set<string>();
  failRefund: Error | null = null;

  createCheckout(): Promise<{ checkoutUrl: string }> {
    return Promise.reject(new Error('이 시험에서는 쓰지 않아요.'));
  }
  verifyWebhook(): null {
    return null;
  }
  fetchStatus(): Promise<{
    status: 'PENDING' | 'APPROVED' | 'FAILED';
    pgTransactionId: string | null;
  }> {
    return Promise.reject(new Error('이 시험에서는 쓰지 않아요.'));
  }
  refund(
    input: Parameters<PaymentPort['refund']>[0],
  ): Promise<{ externalId: string }> {
    this.refundCalls.push(input);
    if (this.failRefund) return Promise.reject(this.failRefund);
    this.refundedKeys.add(input.idempotencyKey);
    return Promise.resolve({ externalId: `pg-${input.idempotencyKey}` });
  }
}

// 환급이 PG 거래 번호를 찾으려고 부르는 결제 조회(PaymentsService의 일부).
export class FakePaymentLookup {
  payments: Payment[] = [];

  findFundingPayment(collaborationId: string): Promise<Payment | null> {
    return Promise.resolve(
      this.payments.find(
        (p) => p.collaborationId === collaborationId && p.status === 'APPROVED',
      ) ?? null,
    );
  }

  findPayment(paymentId: string): Promise<Payment | null> {
    return Promise.resolve(
      this.payments.find((p) => p.id === paymentId) ?? null,
    );
  }
}

export function approvedPayment(p: {
  id: string;
  collaborationId: string;
  pgTransactionId: string;
  amountEscrow: number;
  amountFee: number;
}): Payment {
  return {
    status: 'APPROVED',
    ...p,
  } as unknown as Payment;
}

// 지급 계좌 모듈. 등록 알림 구독을 시험이 직접 흔들 수 있다.
export class FakePayoutAccounts {
  account: {
    bankCode: string;
    accountNumber: string;
    holderName: string;
  } | null = {
    bankCode: '004',
    accountNumber: '0000000000000',
    holderName: '테스트',
  };
  throws: Error | null = null;
  private listeners: Array<(creatorId: string) => Promise<void>> = [];

  getForPayout(): Promise<typeof this.account> {
    if (this.throws) return Promise.reject(this.throws);
    return Promise.resolve(this.account);
  }

  onRegistered(listener: (creatorId: string) => Promise<void>): void {
    this.listeners.push(listener);
  }

  async register(creatorId: string): Promise<void> {
    for (const l of this.listeners) await l(creatorId);
  }
}
