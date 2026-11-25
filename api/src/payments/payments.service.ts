import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Collaboration, Payment, PaymentMethod, Prisma } from '@prisma/client';
import { scheduleSubmissionDeadlineJobs } from '../collaborations/collaboration-jobs';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { Clock } from '../common/clock';
import { AppError } from '../common/errors/app-error';
import { securityLog } from '../common/logging/security-log';
import { CreatorsService } from '../creators/creators.service';
import { OperatorAlertPort } from '../integrations/operator-alert/operator-alert.port';
import { PaymentPort } from '../integrations/payment/payment.port';
import { JobScheduler } from '../jobs/job-scheduler';
import { postingsForPaymentApproved } from '../ledger/ledger-postings';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  deliveryLeadOk,
  PAYMENT_MIN_LEAD_HOURS,
  submitDueAtFor,
} from '../offers/delivery-date';
import { OffersService } from '../offers/offers.service';
import { paymentLedgerKey } from '../settlements/job-keys';
import { feeFor } from '../settlements/settlement-math';
import {
  maxCashBurden,
  readDeliveryDueDate,
  readTerms,
} from '../stores/reward-terms';
import { StoresService } from '../stores/stores.service';
import { UsersService } from '../users/users.service';
import { PaymentCreatedModel } from './dto/payment-created.model';
import { PaymentQuoteModel } from './dto/payment-quote.model';
import { PaymentStatusModel } from './dto/payment-status.model';
import { BrandApproval, BrandPayments } from './brand-payments';
import { PaymentsRepository } from './payments.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

// 결제창을 닫았거나 통지가 늦는 경우를 위해, 10분마다 최대 6번 PG에 직접 묻는다.
export const RECHECK_INTERVAL_MINUTES = 10;
export const RECHECK_MAX_ATTEMPTS = 6;

// 협업이 이미 끝났거나(만료·취소), 같은 협업의 다른 결제가 이미 보관을 시작해서 이 승인을 반영하지 못한 경우 모두.
export const LATE_APPROVAL_SUBJECT =
  '협업에 반영하지 못한 결제가 승인됐어요. 운영 명령으로 환불해 주세요.';
export const UNEXPECTED_APPROVAL_SUBJECT =
  '실패로 기록된 결제에 승인 통지가 왔어요. PG에서 확인하고 환불해 주세요.';

// PG가 알려 준 결제 결과. 직접 조회(fetchStatus)로 얻은 결과는 거래 번호가 없을 수 있다.
export interface PaymentResult {
  paymentId: string;
  pgTransactionId: string | null;
  status: 'APPROVED' | 'FAILED';
}

export interface ApplyResultOptions {
  // 요청을 받는 길(웹훅, 개발용 경로)은 이미 저장된 결제를 알림 때문에 오류로 돌려주지 않는다(원장 판단 R22).
  // 작업 처리기는 던져서 큐가 다시 시도하게 한다(기본).
  swallowNotifyErrors?: boolean;
}

// 결제가 진행 중인 협업(PENDING이고 요청한 지 60분이 안 됐다)에 새 결제를 만들려 할 때의 409.
// 결제창을 연 사람이 같은 결제에 대해 두 번째 결제창을 열면 돈이 두 번 나갈 수 있어, 서버가 막는다(앱의 막음은 같은 화면을 연 동안만이다).
// 가게 사장님과 브랜드 모두 자기 결제를 다시 시도하는 사람이라 "브랜드가"를 빼고, 조건 제안·그만두기 쪽 문구(브랜드가 결제를 진행하고 있어요)와 같은 말투로 둔다.
export const PAYMENT_IN_PROGRESS_MESSAGE =
  '결제를 진행하고 있어요. 잠시 뒤 다시 시도해 주세요.';

// 같은 409(CONFLICT) 가운데 결제가 진행 중이라 막은 것을 앱이 가를 수 있게 details.reason에 싣는 표지.
// 앱은 이 값으로 "이미 결제했거나 기한이 지났어요" 같은 다른 409 문구와 구분해 보인다.
export const PAYMENT_IN_PROGRESS_REASON = 'PAYMENT_IN_PROGRESS';

// 진행 중인 결제를 PG에 다시 물을 때 기다리는 시간. 넘으면 답을 못 받은 것으로 보고 기존 409를 낸다(요청을 오래 붙잡지 않는다).
export const PG_STATUS_TIMEOUT_MS = 5000;

// 새 결제를 만들려 할 때 진행 중이던 대기 결제를 PG에 다시 물은 결과.
// none: 진행 중인 결제가 없다(PG에 묻지 않았다). pending: PG가 아직 대기라 했거나 모르는 값·오류·시간 초과다(409로 간다).
// failed: PG가 실패라고 확정해 줬다. 이것은 "새 결제를 시도해 봐도 된다"는 신호일 뿐 허가가 아니다: 결제 행이 실제로 FAILED가 됐는지는
//   동시 승인이 이기면 달라질 수 있고, 호출한 쪽은 트랜잭션 안에서 잠금을 잡고 단계와 진행 중 여부를 다시 확인한 뒤에만 새 결제를 만든다.
// approved: PG가 승인이라 했고 승인 적용까지 마쳤다(새 결제를 만들지 않는다).
export type PendingReconcile = 'none' | 'pending' | 'failed' | 'approved';

type ApprovalOutcome = 'funded' | 'not-awaiting-payment' | 'already-handled';

const recheckJobKey = (paymentId: string, attempt: number) =>
  `payment-recheck:${paymentId}:${attempt}`;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly payments: PaymentsRepository,
    private readonly collaborations: CollaborationsRepository,
    private readonly offers: OffersService,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService,
    private readonly jobs: JobScheduler,
    private readonly users: UsersService,
    private readonly stores: StoresService,
    private readonly creators: CreatorsService,
    private readonly paymentPort: PaymentPort,
    private readonly operatorAlert: OperatorAlertPort,
    private readonly config: ConfigService,
    private readonly clock: Clock,
    private readonly brandPayments: BrandPayments,
  ) {}

  async getQuote(
    userId: string,
    collaborationId: string,
  ): Promise<PaymentQuoteModel> {
    // 브랜드 계약의 견적은 계약 모듈이 계약 사본에서 만든다(결제 모듈은 계약 모듈을 import할 수 없다).
    if ((await this.users.getRole(userId)) === 'BRAND') {
      return this.brandPayments.require().quote(userId, collaborationId);
    }
    const collaboration = await this.requirePayable(userId, collaborationId);
    return this.quoteOf(collaboration);
  }

  async create(
    userId: string,
    collaborationId: string,
    method: PaymentMethod,
  ): Promise<PaymentCreatedModel> {
    await this.refuseBrandContract(userId, collaborationId);
    const collaboration = await this.requirePayable(userId, collaborationId);
    // 합의 납품일이 24시간 안이면 결제하자마자 미제출 환급이 도는 협업이 된다. PG 조회·결제 행 쓰기 전에 막는다.
    // 날짜가 없으면(결제 후 14일 규칙) 늘 통과다.
    if (
      !deliveryLeadOk(
        readDeliveryDueDate(collaboration.terms),
        this.clock.now(),
        PAYMENT_MIN_LEAD_HOURS * HOUR_MS,
      )
    ) {
      throw new AppError(
        'CONFLICT',
        '합의한 납품일이 너무 가까워 결제할 수 없어요.',
      );
    }
    // 진행 중인 결제가 있으면 409를 내기 전에 PG에 한 번 묻는다. PG 호출은 외부 포트라 아래 트랜잭션(행 잠금) 밖에서 끝낸다.
    // 승인이면 방금 적용했으니 새 결제 없이 409(협업은 이미 결제 뒤라 "결제할 수 있는 협업이 아니에요"가 자연스럽다).
    if (
      (await this.reconcilePendingBeforeNewPayment(collaborationId)) ===
      'approved'
    ) {
      throw this.notPayable();
    }
    const quote = await this.quoteOf(collaboration);
    const now = this.clock.now();
    // 오퍼 행을 먼저 잠그고(승인과 같은 오퍼 → 결제 순서) 오퍼와 협업이 아직 결제를 기다리는지 다시 본다:
    // 위의 확인과 쓰기 사이에 취소·만료·승인이 끼어들거나, 같은 협업에 동시에 만드는 요청이 대기 결제를 둘 만들지 못하게.
    const created = await this.payments.transaction<Payment, 'not-payable'>(
      async (tx, rollback) => {
        if (
          collaboration.offerId &&
          !(await this.offers.lockAcceptedForPayment(collaboration.offerId, tx))
        ) {
          return rollback('not-payable');
        }
        // 오퍼 → 결제 순서(승인과 같다)로 결제 행을 잠가, 같은 협업에 동시에 만드는 요청이 서로의 대기 결제를 보게 한다.
        await this.payments.lockOpenPayments(collaborationId, tx);
        const current = await this.collaborations.findById(collaborationId, tx);
        if (current?.stage !== 'AWAITING_PAYMENT') {
          return rollback('not-payable');
        }
        await this.refuseWhilePaying(collaborationId, now, tx);
        return this.payments.replacePending(
          {
            collaborationId,
            amountEscrow: quote.escrow,
            amountFee: quote.fee,
            feeRate: quote.feeRate,
            method,
            requestedAt: now,
          },
          tx,
        );
      },
    );
    if (created === 'not-payable') throw this.notPayable();
    const payment = created;
    const { checkoutUrl } = await this.paymentPort.createCheckout({
      paymentId: payment.id,
      amount: quote.total,
      method,
      orderName: quote.orderName,
    });
    // 재확인은 웹훅을 놓칠 때를 위한 안전망이다. 올리지 못해도 결제는 웹훅으로 완료된다.
    try {
      await this.scheduleRecheck(payment.id, 1, now);
    } catch (error) {
      this.logger.warn(
        `결제 재확인 작업을 올리지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    return { paymentId: payment.id, checkoutUrl };
  }

  // 브랜드 계약의 결제를 만든다(계약 모듈의 동의 트랜잭션 안에서 부른다). 보관액은 계약 사본의 최대 현금 부담(제작비 + 성과 추가 상한)이고
  // 수수료는 그 금액 × 수수료율이다. 값은 요청이 아니라 계약 사본에서 온 인자만 쓴다.
  // 결제가 진행 중(60분 안의 대기 결제)이면 409로 막고 아무것도 바꾸지 않는다. 60분이 지난 대기 결제만 취소로 바꾸고 새로 만든다.
  // requestedAt을 넣어 60분 동안 조건 제안·그만두기·새 결제·차단이 막힌다.
  // 호출한 쪽이 lockOpenPayments로 결제 행을 먼저 잠근 뒤 협업 행을 잠가야 한다(승인과 같은 순서: 결제 → 협업).
  async createForContract(
    collaborationId: string,
    input: {
      fixedCash: number;
      performance: { ratePer1000: number; cap: number } | null;
      feeRate: number;
      method: PaymentMethod;
    },
    tx: Prisma.TransactionClient,
  ): Promise<Payment> {
    const escrow = maxCashBurden({
      fixedCash: input.fixedCash,
      perViewCap: input.performance?.cap ?? null,
    });
    if (escrow <= 0) {
      throw new Error('계약에 낼 돈이 없어요.');
    }
    const now = this.clock.now();
    await this.refuseWhilePaying(collaborationId, now, tx);
    return this.payments.replacePending(
      {
        collaborationId,
        amountEscrow: escrow,
        amountFee: feeFor(escrow, input.feeRate),
        feeRate: input.feeRate,
        method: input.method,
        requestedAt: now,
      },
      tx,
    );
  }

  // 새 결제를 만들기 직전에 호출한다(가게 결제 생성과 브랜드 계약 동의가 같은 도우미를 쓴다). 반드시 트랜잭션·행 잠금 밖에서 부른다:
  // PG 조회는 외부 호출이라 잠금을 쥔 채 기다리면 같은 협업의 승인·취소가 함께 멈춘다.
  // 진행 중(PAYING = 60분 안의 PENDING)인 결제가 있으면 PG에 한 번 묻고, PG가 확인한 것만 따른다. 앱이 "결제창을 닫았다"고 해도 취소하지 않는다.
  // - FAILED: 기존 applyResult 길로 그 결제를 FAILED로 바꾼다(조건부 갱신 PENDING → FAILED, 장부는 건드리지 않는다). 호출한 쪽이 이어서 새 결제를 만든다.
  // - APPROVED: 기존 applyResult 길로 승인을 한 번만 적용한다(보관·장부·알림은 같은 키라 동시에 와도 한 번이다). 호출한 쪽은 새 결제를 만들지 않고 409로 끝낸다.
  // - 아직 대기이거나 조회가 실패·시간 초과·적용 실패: 아무것도 바꾸지 않는다. 호출한 쪽의 트랜잭션 안 검사(refuseWhilePaying)가 기존 409를 낸다.
  // 이 결과는 어디까지나 "미리 보기"다: 호출한 쪽은 트랜잭션 안에서 잠금을 잡고 진행 중 여부를 다시 확인하므로, 사이에 끼어든 승인이나 동시 요청은 거기서 걸러진다.
  async reconcilePendingBeforeNewPayment(
    collaborationId: string,
  ): Promise<PendingReconcile> {
    const open = await this.collaborations.findOpenPayment(
      collaborationId,
      this.clock.now(),
    );
    if (!open) return 'none';
    const found = await this.askPgWithin(open.id);
    // 허용 목록: PG가 확정해 준 APPROVED와 FAILED만 따른다. PENDING이든 모르는 값이든(어댑터가 PG 문자열을 그대로 넘긴 경우 포함)
    // 아무것도 바꾸지 않는다. 모르는 값이 applyResult의 승인 길로 새어 들어가 보관을 시작하는 일도 막는다.
    if (!found || (found.status !== 'APPROVED' && found.status !== 'FAILED')) {
      return 'pending';
    }
    try {
      await this.applyResult(
        {
          paymentId: open.id,
          pgTransactionId: found.pgTransactionId,
          status: found.status,
        },
        // 요청을 받는 길이라 이미 저장된 결제를 알림 실패 때문에 오류로 돌려주지 않는다(원장 판단 R22).
        { swallowNotifyErrors: true },
      );
    } catch (error) {
      // 적용하지 못했으면 결제는 그대로 대기다(승인은 재확인 작업이 이어 맡는다). 새 결제를 만들지 않고 409로 둔다.
      this.logger.warn(
        `진행 중인 결제의 PG 결과를 적용하지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      return 'pending';
    }
    return found.status === 'FAILED' ? 'failed' : 'approved';
  }

  // PG에 결제 상태를 한 번 묻는다. 오류나 시간 초과는 "답을 못 받음"(null)이다: 호출한 쪽은 아무것도 취소하지 않는다.
  private async askPgWithin(
    paymentId: string,
  ): Promise<Awaited<ReturnType<PaymentPort['fetchStatus']>> | null> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        this.paymentPort.fetchStatus(paymentId),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('PG 조회 시간 초과')),
            PG_STATUS_TIMEOUT_MS,
          );
        }),
      ]);
    } catch (error) {
      this.logger.warn(
        `진행 중인 결제를 PG에 다시 묻지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // 이 협업에 진행 중인 결제(조건 제안·그만두기를 막는 것과 같은 기준: 대기 중이고 요청한 지 60분이 안 됐다)가 있으면 409.
  // 호출한 쪽의 트랜잭션 안에서, 결제 행을 잠근 뒤에 부른다. 취소·실패·승인된 결제와 60분이 지난 대기 결제는 진행 중이 아니다.
  private async refuseWhilePaying(
    collaborationId: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    if (await this.collaborations.hasOpenPayment(collaborationId, now, tx)) {
      throw new AppError('CONFLICT', PAYMENT_IN_PROGRESS_MESSAGE, {
        reason: PAYMENT_IN_PROGRESS_REASON,
      });
    }
  }

  // 협업의 대기·취소 결제 행을 잠근다. 승인 트랜잭션이 결제 → 협업 순으로 잡으므로, 결제를 바꾸고 협업도 잠그는 쪽은 이것을 먼저 부른다.
  lockOpenPayments(
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    return this.payments.lockOpenPayments(collaborationId, tx);
  }

  // 커밋된 브랜드 결제의 결제창을 연다(외부 포트라 트랜잭션 밖). 재확인 작업은 안전망이라 올리지 못해도 결제는 웹훅으로 완료된다.
  async openCheckout(
    payment: Payment,
    orderName: string,
  ): Promise<PaymentCreatedModel> {
    let checkoutUrl: string;
    try {
      ({ checkoutUrl } = await this.paymentPort.createCheckout({
        paymentId: payment.id,
        amount: payment.amountEscrow + payment.amountFee,
        method: payment.method,
        orderName,
      }));
    } catch (error) {
      // 결제창을 열지 못한 결제가 PENDING으로 남으면 60분 동안 조건 제안과 그만두기를 막는다: 실패로 바꿔 잠금을 푼다.
      // 바꾸지 못해도(이미 승인·취소됨) 원래 오류를 그대로 던진다. 조건부 갱신이라 승인된 결제는 건드리지 않는다.
      try {
        await this.payments.markFailed(payment.id);
      } catch (markError) {
        this.logger.warn(
          `결제창을 열지 못한 결제를 실패로 바꾸지 못했어요: ${markError instanceof Error ? markError.name : 'unknown'}`,
        );
      }
      throw error;
    }
    try {
      await this.scheduleRecheck(payment.id, 1, this.clock.now());
    } catch (error) {
      this.logger.warn(
        `결제 재확인 작업을 올리지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    return { paymentId: payment.id, checkoutUrl };
  }

  // 브랜드 계약의 수수료율(%). 가게 오퍼와 같은 설정 한 곳(FEE_RATE_*)에서 읽고 같은 검사를 거친다.
  brandFeeRate(): number {
    return this.feeRate('FEE_RATE_BRAND_CONTRACT');
  }

  // 환급이 PG에 돌려보낼 결제. 정산·미제출 환급 같은 돈 처리가 쓴다(결제한 사람의 권한 확인 없음 — 서버 안의 호출 전용).
  async findFundingPayment(collaborationId: string): Promise<{
    id: string;
    pgTransactionId: string;
    amountEscrow: number;
    amountFee: number;
  } | null> {
    const payment = await this.payments.findFundingPayment(collaborationId);
    if (!payment?.pgTransactionId) return null;
    return {
      id: payment.id,
      pgTransactionId: payment.pgTransactionId,
      amountEscrow: payment.amountEscrow,
      amountFee: payment.amountFee,
    };
  }

  // 운영 명령(환급)이 결제 하나를 읽는다. 서버 안의 호출 전용이다(결제한 사람의 권한 확인 없음).
  async findPayment(paymentId: string): Promise<{
    id: string;
    collaborationId: string;
    status: Payment['status'];
    pgTransactionId: string | null;
    amountEscrow: number;
    amountFee: number;
  } | null> {
    const payment = UUID.test(paymentId)
      ? await this.payments.findById(paymentId)
      : null;
    if (!payment) return null;
    return {
      id: payment.id,
      collaborationId: payment.collaborationId,
      status: payment.status,
      pgTransactionId: payment.pgTransactionId,
      amountEscrow: payment.amountEscrow,
      amountFee: payment.amountFee,
    };
  }

  // 협업 여러 개가 보관을 시작할 때 낸 금액(에스크로와 수수료). 결제가 없는 협업은 맵에 없다.
  // 협업 조회 화면이 쓴다(서버 안의 호출 전용).
  async fundedAmounts(
    collaborationIds: string[],
  ): Promise<Map<string, { escrow: number; fee: number }>> {
    const rows = await this.payments.mapFundingPayments(collaborationIds);
    return new Map(
      [...rows].map(([id, payment]) => [
        id,
        { escrow: payment.amountEscrow, fee: payment.amountFee },
      ]),
    );
  }

  async getStatus(
    userId: string,
    paymentId: string,
  ): Promise<PaymentStatusModel> {
    const payment = await this.requireOwnedPayment(userId, paymentId);
    return { status: payment.status };
  }

  // 그 협업을 맡긴 사장님의 결제만 돌려준다. 남의 결제는 없는 결제와 같게 404.
  async requireOwnedPayment(
    userId: string,
    paymentId: string,
  ): Promise<Payment> {
    // 사장님(가게 오퍼)과 브랜드(브랜드 계약)가 자기 결제를 읽는다. 크리에이터는 읽지 못한다.
    const role = await this.users.getRole(userId);
    if (role !== 'STORE' && role !== 'BRAND') {
      throw new AppError('FORBIDDEN', '가게나 브랜드 계정만 쓸 수 있어요.');
    }
    const payment = UUID.test(paymentId)
      ? await this.payments.findById(paymentId)
      : null;
    const collaboration = payment
      ? await this.collaborations.findById(payment.collaborationId)
      : null;
    if (!payment || collaboration?.commissionerId !== userId) {
      throw this.paymentNotFound();
    }
    return payment;
  }

  // PG의 통지(웹훅), 직접 조회(재확인), 개발용 가짜 결제창이 모두 지나는 하나의 길이다.
  // 같은 결과가 여러 번 와도 장부와 단계는 한 번만 바뀐다. 다만 이미 승인된 결제에 같은 통지가 또 오면
  // 커밋 뒤의 후속 단계(작업 등록·알림)를 다시 시도한다: 커밋과 알림 사이에 죽었어도 재시도가 고친다.
  async applyResult(
    result: PaymentResult,
    options: ApplyResultOptions = {},
  ): Promise<void> {
    const payment = UUID.test(result.paymentId)
      ? await this.payments.findById(result.paymentId)
      : null;
    if (!payment) {
      this.logger.warn('모르는 결제의 통지를 받았어요.');
      return;
    }
    if (result.status === 'FAILED') {
      await this.payments.markFailed(payment.id);
      this.logResult(payment, 'FAILED', 'PG_FAILED');
      return;
    }
    // 대기 중이거나 새 결제에 밀려 취소된 결제는 승인 트랜잭션을 탄다. 이미 승인됐거나 실패한 결제만 따로 본다.
    if (payment.status === 'APPROVED' || payment.status === 'FAILED') {
      await this.reactToSettledPayment(payment, options);
      return;
    }
    if (!result.pgTransactionId) {
      throw new Error('PG가 승인했는데 거래 번호가 없어요.');
    }
    await this.approve(payment, result.pgTransactionId, options);
  }

  // 작업 큐가 결제를 만든 10분 뒤부터 부른다. 아직 대기 중이면 PG에 직접 묻는다.
  // 개발 서버를 다시 띄우면 가짜 PG의 기록이 사라져 PENDING으로 돌아오는데, 이것은 "아직 모름"이지 실패가 아니다.
  async recheck(paymentId: string, attempt: number): Promise<void> {
    const payment = UUID.test(paymentId)
      ? await this.payments.findById(paymentId)
      : null;
    if (!payment) return;
    // 이미 승인됐다: 앞선 실행이 승인을 커밋한 뒤 남은 단계(작업 등록·알림)에서 던졌을 수 있다. 같은 통지가 또 온 것처럼
    // 다시 태워 남은 단계를 마친다(같은 키라 이미 된 일은 그대로다).
    if (payment.status === 'APPROVED') {
      await this.applyResult({
        paymentId: payment.id,
        pgTransactionId: payment.pgTransactionId,
        status: 'APPROVED',
      });
      return;
    }
    // 새 결제에 밀려난(CANCELLED) 결제도 결제창이 열려 있었다면 승인될 수 있다. 그 웹훅을 놓친 경우를 이 재확인이 잡는다.
    // 실패(FAILED)한 결제만 건너뛴다.
    if (payment.status !== 'PENDING' && payment.status !== 'CANCELLED') return;
    const found = await this.paymentPort.fetchStatus(payment.id);
    if (found.status === 'PENDING') {
      if (attempt < RECHECK_MAX_ATTEMPTS) {
        await this.scheduleRecheck(payment.id, attempt + 1, this.clock.now());
      } else {
        this.logger.warn(
          `결제 재확인을 ${RECHECK_MAX_ATTEMPTS}번 했지만 아직 대기 중이라 멈춰요.`,
        );
      }
      return;
    }
    await this.applyResult({
      paymentId: payment.id,
      pgTransactionId: found.pgTransactionId,
      status: found.status,
    });
  }

  private async approve(
    payment: Payment,
    pgTransactionId: string,
    options: ApplyResultOptions,
  ): Promise<void> {
    const collaboration = await this.collaborations.findById(
      payment.collaborationId,
    );
    if (!collaboration) {
      this.logger.warn('결제의 협업을 찾을 수 없어요.');
      return;
    }
    const now = this.clock.now();
    if (collaboration.kind === 'BRAND_CONTRACT') {
      return this.approveBrand(payment, pgTransactionId, now, options);
    }
    // 잠그는 순서: 오퍼 → 결제 → 협업. 오퍼의 취소·만료가 오퍼 → 협업 순이라 같은 순서를 지켜 교착(40P01)을 피한다.
    // 협업 단계를 장부보다 먼저 옮긴다: 결제할 수 없는 협업이면 장부에 손도 대지 않고 앞 단계까지 되돌린다.
    // 어느 단계든 실패하면 전부 되돌린다(결제만 승인되고 장부가 없는 상태가 남지 않게).
    const outcome = await this.payments.transaction<
      'funded',
      Exclude<ApprovalOutcome, 'funded'>
    >(async (tx, rollback) => {
      if (
        collaboration.offerId &&
        !(await this.offers.clearPaymentDue(collaboration.offerId, tx))
      ) {
        // 오퍼가 이미 만료·취소됐다.
        return rollback('not-awaiting-payment');
      }
      if (
        !(await this.payments.markApproved(
          payment.id,
          pgTransactionId,
          now,
          tx,
        ))
      ) {
        // 같은 통지를 동시에 처리한 쪽이 먼저 바꿨거나(APPROVED), 그사이 결제가 실패로 끝났다(FAILED).
        return rollback('already-handled');
      }
      if (
        !(await this.collaborations.advance(
          collaboration.id,
          'AWAITING_PAYMENT',
          'FUNDED',
          {
            fundedAt: now,
            // 합의 납품일이 있으면 그날 한국 시간 끝, 없으면 보관 시작 + 14일. 미제출 환급·기한 알림은 이 값을 그대로 쓴다.
            submitDueAt: submitDueAtFor(
              readDeliveryDueDate(collaboration.terms),
              now,
            ),
          },
          tx,
        ))
      ) {
        return rollback('not-awaiting-payment');
      }
      const posted = await this.ledger.post(
        collaboration.id,
        postingsForPaymentApproved({
          escrow: payment.amountEscrow,
          fee: payment.amountFee,
        }),
        paymentLedgerKey(payment.id),
        tx,
      );
      if (posted === 'duplicate') {
        // 대기 중인 결제에 이미 장부 줄이 있다면 상태가 어긋난 것이다. 조용히 넘기지 않고 되돌려 드러낸다.
        throw new Error('대기 중인 결제의 장부 줄이 이미 있어요.');
      }
      return 'funded';
    });

    if (outcome === 'funded') {
      this.logResult(payment, 'ALLOWED', 'APPROVED');
      const funded = await this.collaborations.findById(collaboration.id);
      if (funded) await this.afterFunded(funded, options);
      return;
    }
    if (outcome === 'already-handled') {
      const fresh = await this.payments.findById(payment.id);
      if (fresh?.status === 'APPROVED' || fresh?.status === 'FAILED') {
        await this.reactToSettledPayment(fresh, options);
      }
      return;
    }
    await this.recordLateApproval(payment, pgTransactionId, now);
  }

  // 브랜드 계약의 결제 승인. 결제를 APPROVED로 바꾼 같은 트랜잭션에서 계약 모듈의 처리기가 협업·계약·장부를 옮긴다:
  // 계약이 AWAITING_BRAND이고 이 결제가 그 계약의 결제이면 체결(CONTRACTED)하고, 아니면(조건이 바뀌어 무효가 됐거나 협업이 끝났다)
  // 계약 없이 전액 환급 줄과 환급 행을 남긴다. 어느 단계든 실패하면 전부 되돌린다(결제만 승인되고 장부가 없는 상태가 남지 않게).
  // 잠그는 순서: 결제 → 협업 → 계약 → 장부(브랜드 계약에는 오퍼가 없다).
  private async approveBrand(
    payment: Payment,
    pgTransactionId: string,
    now: Date,
    options: ApplyResultOptions,
  ): Promise<void> {
    const handler = this.brandPayments.require();
    const applied = await this.payments.transaction<
      BrandApproval,
      'already-handled'
    >(async (tx, rollback) => {
      if (
        !(await this.payments.markApproved(
          payment.id,
          pgTransactionId,
          now,
          tx,
        ))
      ) {
        // 같은 통지를 동시에 처리한 쪽이 먼저 바꿨거나(APPROVED), 그사이 결제가 실패로 끝났다(FAILED).
        return rollback('already-handled');
      }
      return handler.applyApproval(payment, now, tx);
    });
    if (applied === 'already-handled') {
      const fresh = await this.payments.findById(payment.id);
      if (fresh?.status === 'APPROVED' || fresh?.status === 'FAILED') {
        await this.reactToSettledPayment(fresh, options);
      }
      return;
    }
    this.logResult(
      payment,
      applied.outcome === 'concluded' ? 'ALLOWED' : 'DENIED',
      applied.outcome === 'concluded' ? 'APPROVED' : 'NO_CONTRACT',
    );
    await applied.afterCommit(options);
  }

  // 이 승인을 협업에 반영할 수 없다(협업이 이미 끝났거나, 같은 협업의 다른 결제가 이미 보관을 시작했다).
  // 돈은 PG에서 빠져나갔으므로 결제만 승인으로 기록하고, 단계와 장부는 건드리지 않은 채 운영자에게 환불을 부탁한다
  // (운영 명령은 10번 작업). 알림을 먼저 보낸다: 알림이 실패하면 결제가 아직 승인으로 기록되지 않아 PG가 다시 보낼 때
  // 신호가 다시 나간다(동시에 오면 두 번 갈 수 있지만 한 번도 안 가는 것보다 낫다).
  private async recordLateApproval(
    payment: Payment,
    pgTransactionId: string,
    now: Date,
  ): Promise<void> {
    await this.operatorAlert.alert({
      subject: LATE_APPROVAL_SUBJECT,
      body: `결제 ID: ${payment.id}`,
    });
    await this.payments.markApproved(payment.id, pgTransactionId, now);
    this.logResult(payment, 'DENIED', 'LATE_APPROVAL');
  }

  // 결제 결과 반영을 보안 로그에 남긴다. 대상은 협업 ID이고 금액(에스크로+수수료)만 싣는다:
  // 카드·계좌 정보와 PG 거래 번호는 넣지 않는다.
  private logResult(
    payment: Payment,
    result: 'ALLOWED' | 'DENIED' | 'FAILED',
    reason: string,
  ): void {
    securityLog('PAYMENT_RESULT', {
      target: payment.collaborationId,
      amount: payment.amountEscrow + payment.amountFee,
      result,
      reason,
    });
  }

  // 이미 승인됐거나 실패한 결제에 승인 통지가 또 왔다.
  // 승인된 결제이고 협업이 아직 FUNDED면 후속 단계를 다시 시도한다(같은 키라 이미 된 일은 그대로다).
  // 실패로 기록된 결제에 승인이 오면 돈이 나간 것이므로 운영자에게 알린다.
  private async reactToSettledPayment(
    payment: Payment,
    options: ApplyResultOptions,
  ): Promise<void> {
    if (payment.status === 'APPROVED') {
      const collaboration = await this.collaborations.findById(
        payment.collaborationId,
      );
      if (collaboration?.kind === 'BRAND_CONTRACT') {
        await this.brandPayments.require().retryApproved(payment, options);
      } else if (collaboration?.stage === 'FUNDED') {
        await this.afterFunded(collaboration, options);
      }
      return;
    }
    await this.operatorAlert.alert({
      subject: UNEXPECTED_APPROVAL_SUBJECT,
      body: `결제 ID: ${payment.id}`,
    });
    this.logResult(payment, 'DENIED', 'UNEXPECTED_APPROVAL');
  }

  // 커밋 뒤의 후속 단계. 모두 같은 키라 다시 불러도 한 번만 일어난다.
  // 작업 등록이 실패하면 던진다: 미제출 환급이 빠지면 안 되므로 재시도가 고치게 한다.
  private async afterFunded(
    collaboration: Collaboration,
    options: ApplyResultOptions,
  ): Promise<void> {
    const dueAt = collaboration.submitDueAt;
    if (!dueAt) throw new Error('보관이 시작된 협업에 제출 기한이 없어요.');
    // 미제출 환급과 기한 알림. 식사권만 있는 오퍼의 수락도 같은 도우미로 같은 키의 작업을 올린다.
    await scheduleSubmissionDeadlineJobs(
      this.jobs,
      collaboration.id,
      dueAt,
      this.clock.now(),
    );
    if (collaboration.offerId) {
      await this.offers.cancelPaymentDueJob(collaboration.offerId);
    }
    await this.notifyFunded(collaboration, options);
  }

  private async notifyFunded(
    collaboration: Collaboration,
    options: ApplyResultOptions,
  ): Promise<void> {
    const send = async () => {
      const actor = await this.storeActor(collaboration);
      await this.notifications.notify({
        userId: collaboration.creatorId,
        role: 'CREATOR',
        kind: 'PAYMENT_FUNDED',
        actor,
        target: { kind: 'COLLABORATION', id: collaboration.id },
        dedupeKey: `funded:${collaboration.id}`,
      });
    };
    if (!options.swallowNotifyErrors) return send();
    try {
      await send();
    } catch (error) {
      this.logger.warn(
        `결제 완료 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 알림에 넣을 가게. 비공개로 바뀌었거나 읽지 못하면 기본 이름을 쓴다.
  private async storeActor(collaboration: Collaboration) {
    let card: Awaited<ReturnType<StoresService['getOfferCard']>> = null;
    try {
      card = collaboration.storeId
        ? await this.stores.getOfferCard(collaboration.storeId)
        : null;
    } catch (error) {
      this.logger.warn(
        `알림에 넣을 가게를 읽지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    return {
      userId: collaboration.commissionerId,
      name: card?.summary.name ?? '가게',
      photoPath: card?.coverPhotoPath ?? null,
    };
  }

  private scheduleRecheck(
    paymentId: string,
    attempt: number,
    from: Date,
  ): Promise<void> {
    return this.jobs.schedule(
      'payment-recheck',
      { paymentId, attempt },
      new Date(from.getTime() + RECHECK_INTERVAL_MINUTES * MINUTE_MS),
      recheckJobKey(paymentId, attempt),
    );
  }

  // 사장님 계정이고 이 협업을 맡긴 사람이어야 한다. 남의 협업은 없는 협업과 같게 404.
  private async requireOwned(
    userId: string,
    collaborationId: string,
  ): Promise<Collaboration> {
    await this.assertStoreRole(userId);
    const collaboration = UUID.test(collaborationId)
      ? await this.collaborations.findById(collaborationId)
      : null;
    if (
      !collaboration ||
      collaboration.kind !== 'STORE_OFFER' ||
      collaboration.commissionerId !== userId
    ) {
      throw new AppError('NOT_FOUND', '협업을 찾을 수 없어요.');
    }
    return collaboration;
  }

  // 결제할 수 있는 협업이어야 한다. 결제 기한이 지난 오퍼는 먼저 만료로 저장해(읽을 때 만료와 같은 길) 협업을 끝낸다.
  private async requirePayable(
    userId: string,
    collaborationId: string,
  ): Promise<Collaboration> {
    const collaboration = await this.requireOwned(userId, collaborationId);
    if (collaboration.offerId) {
      await this.offers.expireUnpaid(collaboration.offerId);
    }
    const fresh = await this.collaborations.findById(collaboration.id);
    if (fresh?.stage !== 'AWAITING_PAYMENT') {
      throw this.notPayable();
    }
    return fresh;
  }

  private async quoteOf(
    collaboration: Collaboration,
  ): Promise<PaymentQuoteModel> {
    const terms = readTerms(collaboration.terms);
    // 보관할 금액은 최대 현금 부담(고정 현금 + 조회수 수당 상한)이다. 결제를 기다리는 협업에는 반드시 있다.
    const escrow = maxCashBurden(terms);
    if (escrow <= 0) {
      throw new Error('결제를 기다리는 협업의 조건에 낼 돈이 없어요.');
    }
    const feeRate = this.feeRate('FEE_RATE_STORE_OFFER');
    const fee = feeFor(escrow, feeRate);
    const card = collaboration.storeId
      ? await this.stores.getOfferCard(collaboration.storeId)
      : null;
    const creator = await this.creators.getSummary(collaboration.creatorId);
    return {
      escrow,
      fee,
      feeRate,
      total: escrow + fee,
      orderName: `${card?.summary.name ?? '가게'} 콘텐츠 제작비`,
      creatorName: creator?.displayName ?? '크리에이터',
      creatorPhotoUrl: creator?.photoUrl ?? null,
      format: terms.format,
      pieces: terms.pieces,
      voucherName: terms.voucherName,
      voucherValue: terms.voucherValue,
      voucherPeople: terms.voucherPeople,
      fixedCash: terms.fixedCash,
      perViewCap: terms.perViewCap,
    };
  }

  private feeRate(
    key: 'FEE_RATE_STORE_OFFER' | 'FEE_RATE_BRAND_CONTRACT',
  ): number {
    const rate = Number(this.config.getOrThrow(key));
    if (!Number.isInteger(rate) || rate < 0 || rate > 100) {
      throw new Error(`수수료율이 올바르지 않아요: ${rate}`);
    }
    return rate;
  }

  // 브랜드 계약에는 이 길로 결제를 만들지 않는다: 결제는 브랜드의 계약 동의(POST /collaborations/:id/contract/brand-consent)로만 만든다.
  // 이 협업을 맡긴 브랜드는 409, 그 밖의 브랜드는 없는 협업과 같게 404다.
  private async refuseBrandContract(
    userId: string,
    collaborationId: string,
  ): Promise<void> {
    if ((await this.users.getRole(userId)) !== 'BRAND') return;
    const collaboration = UUID.test(collaborationId)
      ? await this.collaborations.findById(collaborationId)
      : null;
    if (
      collaboration?.kind === 'BRAND_CONTRACT' &&
      collaboration.commissionerId === userId
    ) {
      throw new AppError('CONFLICT', '계약에 동의하면서 결제해 주세요.');
    }
    throw new AppError('NOT_FOUND', '협업을 찾을 수 없어요.');
  }

  private async assertStoreRole(userId: string): Promise<void> {
    if ((await this.users.getRole(userId)) !== 'STORE') {
      throw new AppError('FORBIDDEN', '가게 계정만 쓸 수 있어요.');
    }
  }

  private notPayable(): AppError {
    return new AppError('CONFLICT', '결제할 수 있는 협업이 아니에요.');
  }

  private paymentNotFound(): AppError {
    return new AppError('NOT_FOUND', '결제를 찾을 수 없어요.');
  }
}
