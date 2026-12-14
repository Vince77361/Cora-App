import { Injectable, Logger } from '@nestjs/common';
import {
  Collaboration,
  CollaborationStage,
  Message,
  PlaceLinkSource,
  Prisma,
} from '@prisma/client';
import {
  scheduleSubmissionDeadlineJobs,
  submissionDeadlineJobKeys,
} from '../../collab/collaborations/collaboration-jobs';
import { canTransition } from '../../collab/collaborations/collaboration-stage';
import { CollaborationsRepository } from '../../collab/collaborations/collaborations.repository';
import { AccountDeletionService } from '../../accounts/account-deletion/account-deletion.service';
import { UsersService } from '../../accounts/users/users.service';
import { SuspendedUserGate } from '../../core/auth/suspended-user.gate';
import { RealtimePublisher } from '../../core/realtime/realtime-publisher';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { FeaturedPostsService } from '../../accounts/creators/featured-posts.service';
import { Clock } from '../../core/common/clock';
import { hasUnsafeControlChars } from '../../core/common/text-validation';
import { ConversationsService } from '../../collab/conversations/conversations.service';
import { JobScheduler } from '../../core/jobs/job-scheduler';
import { CollaborationEndingsService } from '../../collab/keep/collaboration-endings.service';
import {
  postingsForFullRefund,
  postingsForPaymentApproved,
} from '../../money/ledger/ledger-postings';
import { LedgerService } from '../../money/ledger/ledger.service';
import { PaymentsService } from '../../money/payments/payments.service';
import { SafetyService } from '../../collab/safety/safety.service';
import {
  forcePayoutKey,
  forcePayoutRefundKey,
  forceRefundKey,
  DELIVERY_DISPUTED_HALT_REASON,
  haltJobKeys,
  lateRefundKey,
  payoutJobKey,
  paymentLedgerKey,
  SETTLEMENT_DISPUTED_HALT_REASON,
  settleJobKey,
  snapshotJobKey,
  VIEW_COUNT_HALT_REASON,
} from '../../money/settlements/job-keys';
import {
  measurementDaysOf,
  measurementStageOf,
} from '../../money/settlements/measurement';
import { PayoutsService } from '../../money/settlements/payouts.service';
import { RefundsService } from '../../money/settlements/refunds.service';
import { rewardOf } from '../../money/settlements/settlement-reward';
import { SettlementsRepository } from '../../money/settlements/settlements.repository';
import { DeliveriesService } from '../../money/settlements/deliveries.service';
import { settlesOnDeliveryConfirm } from '../../money/settlements/delivery-rules';
import { SettlementsService } from '../../money/settlements/settlements.service';
import { ViewReportService } from '../../money/settlements/view-report.service';
import { AppError } from '../../core/common/errors/app-error';
import { PlaceLinksService } from '../../matching/place-links/place-links.service';
import { hasViewPay } from '../../accounts/stores/reward-terms';
import {
  IssuedSetupCode,
  NewOperatorInput,
  OperatorAccountError,
  OperatorAccountsService,
} from '../admin/operator-accounts.service';
import { OpsError } from './ops-error';
import { formatSnapshot } from './ops-format';
import { OpsRepository } from './ops.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_OPERATOR = 100;
const MAX_REASON = 1000;
const SHOW_CONVERSATION_DEFAULT = 50;
const SHOW_CONVERSATION_MAX = 200;
// 운영팀 메시지의 글자 수(코드 포인트, 앞뒤 공백을 지운 뒤). 관리자 웹 설계 6.2.
const NOTE_MAX = 500;
// place-link-link의 외부 ID(장소 ID 또는 게시글 주소)의 최대 글자 수. 연결 표의 external_id CHECK(500자)와 같아야
// 넘는 입력이 날 DB 오류 대신 운영자 문구로 거절된다.
const EXTERNAL_ID_MAX = 500;

// 운영자가 멈춘 협업의 사유. 조회수를 읽지 못해 멈춘 것(VIEW_COUNT_UNAVAILABLE)과 구별한다.
export const OPERATOR_HALT_REASON = 'OPERATOR_HALT';

// 돈이 보관 중이라 운영자가 강제로 끝낼 수 있는 가게 오퍼의 단계. 멈춘 협업도 돈은 그대로 있다.
const FORCEABLE_STAGES: CollaborationStage[] = ['FUNDED', 'COUNTING', 'HALTED'];

export interface OpsActor {
  operator: string;
  reason: string;
  // 관리자 웹에서 실행한 운영자 계정 id. 명령줄 실행은 없다(감사 기록에 null).
  operatorId?: string;
}

// lines는 운영자에게 보여 줄 결과이고, warnings는 커밋된 뒤의 단계(작업 등록, PG 호출)에서 난 문제다.
// 경고가 있으면 돈의 상태는 이미 커밋됐으니 show로 확인하고 retry-* 명령으로 이어 간다.
export interface OpsResult {
  lines: string[];
  warnings: string[];
}

// 모든 돈 정정은 이 서비스를 거친다. 명령마다:
// - 협업 행을 잠근 트랜잭션 안에서 단계를 조건부로 바꾸고, 장부 줄과 감사 기록을 함께 남긴 뒤 장부를 검산한다
//   (하나라도 실패하면 전부 되돌아간다).
// - 작업 취소·등록, PG 호출처럼 트랜잭션 밖에서 해야 하는 일은 커밋 뒤에 하고, 실패하면 경고로 알린다.
// - 장부 키와 돈 행 키가 명령·협업마다 정해져 있어 같은 명령을 다시 실행해도 두 번 움직이지 않는다.
@Injectable()
export class OpsService {
  private readonly logger = new Logger(OpsService.name);

  constructor(
    private readonly repository: OpsRepository,
    private readonly collaborations: CollaborationsRepository,
    private readonly ledger: LedgerService,
    private readonly jobs: JobScheduler,
    private readonly payments: PaymentsService,
    private readonly settlements: SettlementsService,
    private readonly settlementsRepository: SettlementsRepository,
    private readonly payouts: PayoutsService,
    private readonly refunds: RefundsService,
    private readonly clock: Clock,
    private readonly viewReport: ViewReportService,
    private readonly safety: SafetyService,
    private readonly endings: CollaborationEndingsService,
    private readonly deliveries: DeliveriesService,
    private readonly accounts: OperatorAccountsService,
    private readonly conversations: ConversationsService,
    private readonly placeLinks: PlaceLinksService,
    private readonly featuredPosts: FeaturedPostsService,
    private readonly accountDeletion: AccountDeletionService,
    private readonly users: UsersService,
    private readonly suspendedUsers: SuspendedUserGate,
    private readonly realtime: RealtimePublisher,
    private readonly creators: CreatorsService,
  ) {}

  // 돈을 보관 중인 협업을 멈춘다. 등록된 정산·집계·제출 기한 작업을 취소한다.
  async halt(collaborationId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    const from = await this.inCollaboration(collaborationId, async (tx, c) => {
      if (!canTransition(c.kind, c.stage, 'HALTED')) {
        throw new OpsError(
          `${c.stage} 단계는 멈출 수 없어요. 돈을 보관 중인 단계만 멈출 수 있어요.`,
        );
      }
      // 확인 전인 계산이 있는 협업을 멈추면 확인·재개·강제 끝내기가 모두 막혀 갇힌다. 그 협업은 이의 제기(자동으로 멈춤)나
      // 확인(사장님·자동·confirm-evidence)으로만 움직인다. 돈은 확인 전에는 나가지 않는다.
      const open = await this.settlementsRepository.findSettlement(c.id, tx);
      if (open && open.status !== 'CONFIRMED') {
        throw new OpsError(
          `조회 자료 확인이 끝나지 않은 정산이 있어 멈출 수 없어요. (${open.status}) 돈은 확인 전에는 나가지 않아요. 이의가 걸렸다면 resolve-dispute, 캡처 자료라면 confirm-evidence로 처리해 주세요.`,
        );
      }
      await this.advanceOrConflict(c, c.stage, 'HALTED', tx, {
        stageBeforeHalt: c.stage,
        haltedReason: OPERATOR_HALT_REASON,
      });
      await this.finish(tx, 'halt', c.id, actor, { from: c.stage });
      return c.stage;
    });
    const warnings: string[] = [];
    await this.afterCommit(warnings, '작업 취소', () =>
      this.cancelJobs(collaborationId),
    );
    return {
      lines: [`협업을 멈췄어요. (${from} → HALTED)`],
      warnings,
    };
  }

  // 멈춘 협업을 멈추기 전 단계로 되돌린다. 신고나 조회수 읽기 실패로 멈춘 협업도 같다.
  // 정산 중이었다면 정산을 지금 실행하게 올리고, 제출을 기다리던 중이었다면 미제출 환급과 기한 알림을 다시 올린다
  // (기한이 이미 지났으면 미제출 환급이 바로 돈다).
  // 납품 확인(설계 4.3.1 ③): 사장님의 납품 이의로 멈춘 협업은 풀지 않는다(resolve-delivery로만 푼다). 납품 확인을 기다리던(PENDING)
  // 협업은 확인 기한을 max(원래, 지금 + 24시간)으로 늘려(멈춘 동안 이의할 기회를 잃지 않게) 자동 확인 작업을 새 기한에 다시 올리고,
  // 돈이 있는 오퍼의 정산 작업은 새 기한보다 일찍 돌지 않게 한다(관문의 "기한 전" 가지는 큐 재시도를 다 쓴다).
  async resume(collaborationId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    const { to, collaboration, extended } = await this.inCollaboration(
      collaborationId,
      async (tx, c) => {
        if (c.stage !== 'HALTED') {
          throw new OpsError(`멈춘 협업이 아니에요. (지금 단계: ${c.stage})`);
        }
        const row =
          c.kind === 'STORE_OFFER'
            ? await this.deliveries.confirmationOf(c.id, tx)
            : null;
        // 멈춤 사유 글자만 보지 않는다: 이의 행(DISPUTED)은 resume이 풀 수 없어 정산 관문에 다시 걸리므로 행 상태로도 막는다.
        if (
          c.haltedReason === DELIVERY_DISPUTED_HALT_REASON ||
          row?.status === 'DISPUTED'
        ) {
          throw new OpsError('납품 이의는 resolve-delivery로만 풀어요.');
        }
        await this.assertNoOpenSettlement(c, tx);
        const to = c.stageBeforeHalt;
        if (!to) {
          throw new OpsError(
            '멈추기 전 단계를 알 수 없어요. force-refund나 force-payout으로 끝내 주세요.',
          );
        }
        if (!canTransition(c.kind, 'HALTED', to, to)) {
          throw new OpsError(`${to} 단계로는 되돌릴 수 없어요.`);
        }
        const measuring = to === measurementStageOf(c.kind);
        // 납품 확인을 기다리는 제공 혜택만 오퍼에는 측정 기간이 없다(낼 돈이 없어 정산 작업도 없다): 자동 확인 작업이 끝낸다.
        const voucherOnlyWaiting =
          c.kind === 'STORE_OFFER' &&
          settlesOnDeliveryConfirm(c.settlementMethod) &&
          row?.status === 'PENDING';
        if (
          measuring &&
          !voucherOnlyWaiting &&
          (!c.submittedAt || !c.countingEndsAt)
        ) {
          throw new OpsError(
            '집계 시작·종료 시각이 없어서 집계 작업을 다시 올릴 수 없어요.',
          );
        }
        if (to === 'FUNDED' && !c.submitDueAt) {
          throw new OpsError(
            '제출 기한이 없어서 제출 기한 작업을 올릴 수 없어요.',
          );
        }
        await this.advanceOrConflict(c, 'HALTED', to, tx, {
          haltedReason: null,
          stageBeforeHalt: null,
        });
        // 확인 기한 연장은 단계를 되돌리는 같은 트랜잭션에서 한다: 기한만 늘고 단계가 안 돌아오는(또는 반대) 틈이 없다.
        const extended =
          measuring && row?.status === 'PENDING'
            ? await this.deliveries.extendPendingDue(c.id, tx)
            : null;
        if (measuring && row?.status === 'PENDING' && !extended) {
          throw this.conflict();
        }
        await this.finish(tx, 'resume', c.id, actor, {
          from: 'HALTED',
          to,
          haltedReason: c.haltedReason,
          ...(extended
            ? {
                previousConfirmDueAt: extended.before.toISOString(),
                confirmDueAt: extended.after.toISOString(),
              }
            : {}),
        });
        return { to, collaboration: c, extended };
      },
    );
    const warnings: string[] = [];
    const now = this.clock.now();
    if (to === 'COUNTING') {
      if (extended) {
        const dueAt = extended.after;
        await this.afterCommit(warnings, '납품 자동 확인 작업 등록', () =>
          this.deliveries.rescheduleAutoConfirm(collaborationId, dueAt),
        );
      }
      // 제공 혜택만 오퍼는 올릴 집계·정산 작업이 없다(자동 확인 작업이 끝낸다).
      if (!settlesOnDeliveryConfirm(collaboration.settlementMethod)) {
        await this.afterCommit(warnings, '집계·정산 작업 등록', () =>
          this.rescheduleCounting(collaboration, now, extended?.after),
        );
      }
    } else if (to === 'FUNDED' && collaboration.submitDueAt) {
      const dueAt = collaboration.submitDueAt;
      await this.afterCommit(warnings, '제출 기한 작업 등록', async () => {
        for (const key of submissionDeadlineJobKeys(collaborationId)) {
          await this.jobs.cancel(key);
        }
        await scheduleSubmissionDeadlineJobs(
          this.jobs,
          collaborationId,
          dueAt,
          now,
        );
      });
    }
    return { lines: [`협업을 다시 열었어요. (HALTED → ${to})`], warnings };
  }

  // 집계 중이던 협업을 재개하면 멈추기 전의 일정을 이어 간다(일찍 정산하지 않는다):
  // 아직 기록되지 않은 날의 조회수 작업을 원래 시각(제출 시각 + 날수)으로 다시 올리고(지난 시각이면 바로 돈다),
  // 정산은 max(지금, 원래 정산 시각, notBefore)에 올린다. notBefore는 늘어난 납품 확인 기한이다(설계 4.3.1 ③): 그보다 일찍 돌면 관문이
  // "기한 전"으로 던져 큐 재시도를 다 쓴다. 멈추면서 모두 취소했으므로 같은 키로 다시 올릴 수 있다.
  private async rescheduleCounting(
    c: Collaboration,
    now: Date,
    notBefore?: Date,
  ): Promise<void> {
    const submittedAt = c.submittedAt;
    const endsAt = c.countingEndsAt;
    if (!submittedAt || !endsAt) return;
    // 조회수 수당이 없는 협업(고정 현금만)은 조회수를 세지 않으니 조회수 작업은 올리지 않고 정산만 올린다.
    const viewPay = hasViewPay(await rewardOf(c, this.settlementsRepository));
    // 측정 일수는 협업이 정한다(가게 오퍼 7일).
    const lastDay = measurementDaysOf(c);
    const recorded = new Set(
      (await this.settlementsRepository.listSnapshots(c.id)).map(
        (snapshot) => snapshot.dayIndex,
      ),
    );
    for (let day = 0; viewPay && day <= lastDay; day += 1) {
      if (recorded.has(day)) continue;
      const key = snapshotJobKey(c.id, day);
      await this.jobs.cancel(key);
      await this.jobs.schedule(
        'view-snapshot',
        { collaborationId: c.id, dayIndex: day },
        new Date(submittedAt.getTime() + day * DAY_MS),
        key,
      );
    }
    const settleKey = settleJobKey(c.id);
    await this.jobs.cancel(settleKey);
    await this.jobs.schedule(
      'settle',
      { collaborationId: c.id },
      new Date(
        Math.max(now.getTime(), endsAt.getTime(), notBefore?.getTime() ?? 0),
      ),
      settleKey,
    );
  }

  // 조회수를 읽지 못해 멈춘 협업을 운영자가 확인한 조회수로 정산한다. 지급·환급·알림은 일반 정산과 같다.
  // 납품 확인 관문(설계 4.3)을 지나지 않는다: 운영자의 명시적 결정이다(설계 4.4). 일반 정산 작업만 관문을 지난다.
  async resumeSettlement(
    collaborationId: string,
    views: number,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertWhole(views, '조회수');
    const result = await this.inCollaboration(
      collaborationId,
      async (tx, c) => {
        if (c.stage !== 'HALTED' || c.haltedReason !== VIEW_COUNT_HALT_REASON) {
          throw new OpsError(
            '조회수를 읽지 못해 멈춘 협업만 조회수로 정산할 수 있어요.',
          );
        }
        await this.assertNoOpenSettlement(c, tx);
        const settled = await this.settlements.settleHaltedWithViews(
          tx,
          c,
          views,
        );
        if (!settled) throw this.conflict();
        await this.finish(tx, 'resume-settlement', c.id, actor, {
          views,
          ...settled,
        });
        return settled;
      },
    );
    const warnings: string[] = [];
    await this.afterCommit(warnings, '정산 뒷단계(지급 작업·알림·환급)', () =>
      this.settlements.finishSettlementOf(collaborationId),
    );
    await this.afterCommit(warnings, '작업 취소', () =>
      this.cancelJobs(collaborationId),
    );
    return {
      lines: [
        `조회수 ${count(views)}으로 정산했어요. 지급 ${won(result.payout)}원, 환급 ${won(result.refund)}원.`,
      ],
      warnings,
    };
  }

  // 보관 중인 전액과 수수료를 사장님에게 환급하고 REFUNDED로 끝낸다.
  // 납품 확인 관문(설계 4.3)을 지나지 않는다(설계 4.4, 운영자의 결정). 돈은 크리에이터가 아니라 사장님에게 가므로 관문이 지킬 것도 없다.
  async forceRefund(
    collaborationId: string,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    const { refundId, escrow, fee } = await this.inCollaboration(
      collaborationId,
      async (tx, c) => {
        this.assertForceable(c);
        await this.assertNoOpenSettlement(c, tx);
        const refunded = await this.refundAll(tx, c);
        await this.finish(tx, 'force-refund', c.id, actor, {
          from: c.stage,
          escrow: refunded.escrow,
          fee: refunded.fee,
          refundId: refunded.refundId,
        });
        return refunded;
      },
    );
    const warnings: string[] = [];
    await this.afterCommit(warnings, '작업 취소', () =>
      this.cancelJobs(collaborationId),
    );
    if (refundId) await this.sendRefund(refundId, warnings);
    return {
      lines: [
        `전액을 환급해요. 보관액 ${won(escrow)}원 + 수수료 ${won(fee)}원 = ${won(escrow + fee)}원. (REFUNDED)`,
      ],
      warnings,
    };
  }

  // force-refund와 resolve-delivery reject가 같이 쓰는 돈 길: 보관액과 수수료 전액을 사장님에게 돌려주는 장부 줄을 쓰고 환급을 요청하며
  // 협업을 REFUNDED로 끝낸다(감사 기록·장부 검산은 부르는 쪽의 finish가 한다). 같은 협업에 장부 키가 이미 있으면 거절한다(두 번 움직이지 않는다).
  private async refundAll(
    tx: Prisma.TransactionClient,
    c: Collaboration,
  ): Promise<{ refundId: string | null; escrow: number; fee: number }> {
    const balances = await this.ledger.accountBalances(c.id, tx);
    const escrow = balances.ESCROW;
    const fee = balances.FEE_REVENUE;
    if (escrow + fee <= 0) {
      throw new OpsError('환급할 보관 금액이 없어요.');
    }
    await this.advanceOrConflict(c, c.stage, 'REFUNDED', tx, {
      haltedReason: null,
      stageBeforeHalt: null,
    });
    // 환급으로 끝난 협업(확인 행이 DISPUTED면 HALTED_REFUND, 아니면 MISSED_DEADLINE)의
    // 보관함 줄을 같은 트랜잭션에서 만든다.
    await this.endings.onEnded(c.id, tx);
    const key = forceRefundKey(c.id);
    if (
      (await this.ledger.post(
        c.id,
        postingsForFullRefund({ escrow, fee }),
        key,
        tx,
      )) === 'duplicate'
    ) {
      throw new OpsError('이 협업은 이미 강제 환급 장부가 있어요.');
    }
    const refund = await this.refunds.request(c.id, escrow + fee, key, tx);
    return { refundId: refund?.id ?? null, escrow, fee };
  }

  // 사장님이 납품에 이의해 멈춘 협업(HALTED + 확인 행 DISPUTED)을 운영자가 끝낸다(설계 4.4).
  // - confirm: 확인 행을 CONFIRMED(OPERATOR)로 바꾸고 협업을 푼다. 제공 혜택만은 HALTED → SETTLED + 보관함 줄(낼 돈이 없어 장부는 그대로),
  //   돈이 있으면 HALTED → COUNTING이고 커밋 뒤에 집계·정산 작업을 다시 올린다(그 정산 작업이 이의 중에 미뤄진 캡처 계산도 만든다).
  //   크리에이터 알림은 정산 모듈의 DeliveriesService가 보낸다(운영 모듈은 알림을 보내지 않는다).
  // - reject: 돈이 있으면 force-refund와 같은 길(보관액 + 수수료 전액 환급, REFUNDED). 제공 혜택만은 돈 없이 REFUNDED.
  //   확인 행은 DISPUTED로 남긴다: 보관함 사유(HALTED_REFUND)를 가르는 재료다(R19). 알림은 보내지 않는다(이의 때 안내한 대로 운영자가 직접 연락한다).
  // 납품 확인 관문을 지나지 않는다: 이 명령이 그 관문(이의 행)을 푸는 유일한 길이다.
  async resolveDelivery(
    collaborationId: string,
    decision: 'confirm' | 'reject',
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    if (decision !== 'confirm' && decision !== 'reject') {
      throw new OpsError('--decision은 confirm 또는 reject여야 해요.');
    }
    const result = await this.inCollaboration(
      collaborationId,
      async (tx, c) => {
        if (c.kind !== 'STORE_OFFER') {
          throw new OpsError('가게 오퍼 협업만 납품 이의를 처리할 수 있어요.');
        }
        if (c.stage !== 'HALTED') {
          throw new OpsError(`멈춘 협업이 아니에요. (지금 단계: ${c.stage})`);
        }
        const row = await this.deliveries.confirmationOf(c.id, tx);
        if (row?.status !== 'DISPUTED') {
          throw new OpsError(
            `납품 이의가 걸려 멈춘 협업만 처리할 수 있어요. (납품 확인: ${row?.status ?? '없음'}) 신고로 멈춘 협업은 resume으로 푸세요.`,
          );
        }
        await this.assertNoOpenSettlement(c, tx);
        const voucherOnly = settlesOnDeliveryConfirm(c.settlementMethod);

        if (decision === 'confirm') {
          if (!(await this.deliveries.confirmDisputedByOperator(c, tx))) {
            throw this.conflict();
          }
          const to = voucherOnly ? 'SETTLED' : 'COUNTING';
          await this.finish(tx, 'resolve-delivery', c.id, actor, {
            decision,
            from: 'HALTED',
            to,
          });
          return { decision, voucherOnly, to, refundId: null, money: null };
        }

        let money: { escrow: number; fee: number } | null = null;
        let refundId: string | null = null;
        if (voucherOnly) {
          await this.advanceOrConflict(c, 'HALTED', 'REFUNDED', tx, {
            haltedReason: null,
            stageBeforeHalt: null,
          });
          await this.endings.onEnded(c.id, tx);
        } else {
          const refunded = await this.refundAll(tx, c);
          money = { escrow: refunded.escrow, fee: refunded.fee };
          refundId = refunded.refundId;
        }
        await this.finish(tx, 'resolve-delivery', c.id, actor, {
          decision,
          from: 'HALTED',
          to: 'REFUNDED',
          escrow: money?.escrow ?? 0,
          fee: money?.fee ?? 0,
          refundId,
        });
        return {
          decision,
          voucherOnly,
          to: 'REFUNDED' as const,
          refundId,
          money,
        };
      },
    );

    const warnings: string[] = [];
    if (result.decision === 'confirm') {
      if (result.voucherOnly) {
        await this.afterCommit(warnings, '작업 취소', () =>
          this.cancelJobs(collaborationId),
        );
      } else {
        // 멈추면서 지운 집계·정산 작업을 올린다: 정산 작업이 이의 중에 미뤄 둔 캡처 계산도 만든다. 협업은 커밋된 뒤의 행으로 읽는다.
        await this.afterCommit(warnings, '집계·정산 작업 등록', async () => {
          const fresh = await this.collaborations.findById(collaborationId);
          if (fresh) await this.rescheduleCounting(fresh, this.clock.now());
        });
      }
      await this.afterCommit(warnings, '납품 확인 알림', () =>
        this.deliveries.afterOperatorConfirmed(collaborationId),
      );
      return {
        lines: [
          result.voucherOnly
            ? '납품을 확인한 것으로 처리하고 협업을 끝냈어요. (HALTED → SETTLED)'
            : '납품을 확인한 것으로 처리했어요. 집계·정산 작업을 다시 올렸어요. (HALTED → COUNTING)',
        ],
        warnings,
      };
    }

    await this.afterCommit(warnings, '작업 취소', () =>
      this.cancelJobs(collaborationId),
    );
    if (result.refundId) await this.sendRefund(result.refundId, warnings);
    const refundLine = result.money
      ? `보관액 ${won(result.money.escrow)}원 + 수수료 ${won(result.money.fee)}원 = ${won(result.money.escrow + result.money.fee)}원을 전액 환급해요.`
      : '낼 돈이 없어 환급은 없어요.';
    return {
      lines: [
        `납품을 인정하지 않고 끝냈어요. ${refundLine} (REFUNDED)`,
        '알림은 보내지 않아요. 이의 때 안내한 대로 양쪽에 직접 연락해 주세요.',
      ],
      warnings,
    };
  }

  // 보관액 안에서 amount를 크리에이터에게 지급하고 남은 보관액을 사장님에게 환급한 뒤 SETTLED로 끝낸다.
  // 납품 확인 관문(설계 4.3)을 지나지 않는다: 확인 행이 PENDING·DISPUTED여도 운영자가 정한 금액을 지급한다(설계 4.4, 운영자의 결정).
  async forcePayout(
    collaborationId: string,
    amount: number,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertWhole(amount, '지급액');
    if (amount === 0) {
      throw new OpsError(
        '지급액은 1원 이상이어야 해요. 전액 환급은 force-refund를 쓰세요.',
      );
    }
    const result = await this.inCollaboration(
      collaborationId,
      async (tx, c) => {
        this.assertForceable(c);
        await this.assertNoOpenSettlement(c, tx);
        const escrow = await this.ledger.escrowBalance(c.id, tx);
        if (amount > escrow) {
          throw new OpsError(
            `지급액(${won(amount)}원)이 보관액(${won(escrow)}원)보다 커요.`,
          );
        }
        const settled = await this.settlements.settleForced(tx, c, amount);
        if (!settled) throw this.conflict();
        await this.finish(tx, 'force-payout', c.id, actor, {
          from: c.stage,
          escrow,
          ...settled,
        });
        return settled;
      },
    );
    const warnings: string[] = [];
    await this.afterCommit(warnings, '작업 취소', () =>
      this.cancelJobs(collaborationId),
    );
    await this.afterCommit(warnings, '정산 뒷단계(지급 작업·알림·환급)', () =>
      this.settlements.finishSettlementOf(collaborationId, {
        payout: forcePayoutKey(collaborationId),
        refund: forcePayoutRefundKey(collaborationId),
      }),
    );
    return {
      lines: [
        `지급 ${won(result.payout)}원, 환급 ${won(result.refund)}원으로 끝냈어요. (SETTLED)`,
      ],
      warnings,
    };
  }

  // 크리에이터가 낸 조회수 캡처로 만든 계산을 운영자가 확인 완료로 확정한다. 캡처 자료는 사장님의 확인으로도 48시간으로도
  // 확정되지 않으므로 이 명령만 확정한다. 장부·지급·환급은 사장님 확인과 같은 길(ViewReportService.settleCalculation)이다.
  async confirmEvidence(
    collaborationId: string,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    const settled = await this.inCollaboration(
      collaborationId,
      async (tx, c) => {
        const settlement = await this.settlementsRepository.findSettlement(
          c.id,
          tx,
        );
        if (
          !settlement ||
          settlement.status !== 'UNCONFIRMED' ||
          settlement.evidenceSource !== 'CAPTURE'
        ) {
          throw new OpsError(
            '캡처로 만든, 확인 전(UNCONFIRMED)인 계산이 있는 협업만 확인할 수 있어요.',
          );
        }
        const measuring = measurementStageOf(c.kind);
        if (c.stage !== measuring) {
          throw new OpsError(
            `집계 중(${measuring})인 협업만 확인할 수 있어요. (지금 단계: ${c.stage})`,
          );
        }
        await this.assertDeliveryConfirmed(c.id, tx);
        const ok = await this.viewReport.settleCalculation(tx, c.id, {
          by: 'OPERATOR',
          key: settleJobKey(c.id),
          fromStatus: 'UNCONFIRMED',
          fromStage: 'MEASUREMENT',
          onlySource: 'CAPTURE',
        });
        if (!ok) throw this.conflict();
        await this.settlementsRepository.confirmEvidence(
          c.id,
          actor.operator.trim(),
          this.clock.now(),
          tx,
        );
        await this.finish(tx, 'confirm-evidence', c.id, actor, {
          views: settlement.finalViews,
          payout: settlement.payoutAmount,
          refund: settlement.refundAmount,
        });
        return settlement;
      },
    );
    return this.afterConfirmation(collaborationId, {
      line: `캡처 조회수 ${count(settled.finalViews ?? 0)}으로 확정했어요. 지급 ${won(settled.payoutAmount)}원, 환급 ${won(settled.refundAmount)}원.`,
    });
  }

  // 이의가 걸려 멈춘 협업(DISPUTED 정산)을 처리한다. views를 주면 그 조회수로 다시 계산해 확정하고(VIEWS_CORRECTED),
  // 주지 않으면 계산 그대로 확정한다(UPHELD_AS_IS). 협업은 HALTED → SETTLED로 끝난다.
  async resolveDispute(
    collaborationId: string,
    views: number | undefined,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    if (views !== undefined) this.assertWhole(views, '조회수');
    const result = await this.inCollaboration(
      collaborationId,
      async (tx, c) => {
        const settlement = await this.settlementsRepository.findSettlement(
          c.id,
          tx,
        );
        if (
          !settlement ||
          settlement.status !== 'DISPUTED' ||
          c.stage !== 'HALTED' ||
          c.haltedReason !== SETTLEMENT_DISPUTED_HALT_REASON
        ) {
          throw new OpsError(
            '이의가 걸려 멈춘 협업(DISPUTED 정산, HALTED)만 처리할 수 있어요.',
          );
        }
        await this.assertDeliveryConfirmed(c.id, tx);
        const ok = await this.viewReport.settleCalculation(tx, c.id, {
          by: 'OPERATOR',
          key: settleJobKey(c.id),
          fromStatus: 'DISPUTED',
          fromStage: 'HALTED',
          patch: { haltedReason: null, stageBeforeHalt: null },
          correctedViews: views,
        });
        if (!ok) throw this.conflict();
        const after = await this.settlementsRepository.findSettlement(c.id, tx);
        if (!after) throw this.conflict();
        await this.settlementsRepository.resolveDisputes(
          c.id,
          {
            resolution:
              views === undefined ? 'UPHELD_AS_IS' : 'VIEWS_CORRECTED',
            resolvedViews: views ?? null,
            at: this.clock.now(),
          },
          tx,
        );
        if (settlement.evidenceSource === 'CAPTURE') {
          await this.settlementsRepository.confirmEvidence(
            c.id,
            actor.operator.trim(),
            this.clock.now(),
            tx,
          );
        }
        await this.finish(tx, 'resolve-dispute', c.id, actor, {
          resolution: views === undefined ? 'UPHELD_AS_IS' : 'VIEWS_CORRECTED',
          views: views ?? null,
          payout: after.payoutAmount,
          refund: after.refundAmount,
        });
        return after;
      },
    );
    return this.afterConfirmation(collaborationId, {
      line:
        views === undefined
          ? `계산 그대로 확정했어요. 지급 ${won(result.payoutAmount)}원, 환급 ${won(result.refundAmount)}원.`
          : `조회수 ${count(views)}으로 다시 계산해 확정했어요. 지급 ${won(result.payoutAmount)}원, 환급 ${won(result.refundAmount)}원.`,
    });
  }

  // 납품 확인(설계 4.3)이 끝나지 않은 협업의 계산은 확정하지 않는다: confirm-evidence와 resolve-dispute는 조회 자료를 판단하는 명령이지
  // 납품을 판단하는 명령이 아니고, 이 길은 정산 관문을 지나지 않는 계산(캡처)을 확정할 수 있다. 확인 행이 없거나 CONFIRMED면 지금처럼 진행한다.
  // resume-settlement·force-payout·force-refund는 설계 4.4의 운영자 결정이라 이 검사를 하지 않는다.
  private async assertDeliveryConfirmed(
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    if (
      (await this.deliveries.gateOf(collaborationId, tx)).gate !== 'proceed'
    ) {
      throw new OpsError(
        '납품 확인이 끝나지 않았어요. resolve-delivery로 먼저 풀어 주세요.',
      );
    }
  }

  // 확정이 커밋된 뒤의 단계(지급 작업·알림·PG 환급)와 남은 작업 정리. 실패하면 경고로 알린다.
  private async afterConfirmation(
    collaborationId: string,
    p: { line: string },
  ): Promise<OpsResult> {
    const warnings: string[] = [];
    await this.afterCommit(warnings, '정산 뒷단계(지급 작업·알림·환급)', () =>
      this.settlements.finishSettlementOf(collaborationId),
    );
    await this.afterCommit(warnings, '작업 취소', () =>
      this.cancelJobs(collaborationId),
    );
    return { lines: [p.line], warnings };
  }

  // 송금이 FAILED인 지급, 또는 지급일이 지났는데 송금 작업이 시도를 다 써서 PENDING으로 남은 지급을 같은 중복 방지 키로 다시 보낸다.
  // FAILED는 지급일이 아니어도 바로 보내지만, PENDING은 지급일 전이면 거절한다(송금은 늘 수요일 묶음이다).
  async retryPayout(payoutId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(payoutId, '지급');
    const payout = await this.payouts.findById(payoutId);
    if (!payout) throw new OpsError('지급을 찾을 수 없어요.');
    const wasPending = payout.status === 'PENDING';
    if (payout.status !== 'FAILED' && !wasPending) {
      throw new OpsError(
        `FAILED 상태의 지급, 또는 지급일이 지난 PENDING 지급만 다시 보낼 수 있어요. (지금: ${payout.status})`,
      );
    }
    if (
      wasPending &&
      payout.scheduledFor.getTime() > this.clock.now().getTime()
    ) {
      throw new OpsError(
        '아직 지급일 전이라 다시 보낼 수 없어요. 지급일이 지난 뒤에 실행해 주세요. (PENDING)',
      );
    }
    await this.inCollaboration(payout.collaborationId, async (tx, c) => {
      // PENDING은 이미 대기라 되돌릴 것이 없다. 송금은 send가 같은 키로 한 번만 보내고 DONE 갱신도 조건부다.
      if (!wasPending && !(await this.payouts.reopenFailed(payout.id, tx))) {
        throw this.conflict();
      }
      await this.finish(tx, 'retry-payout', c.id, actor, {
        payoutId: payout.id,
        amount: payout.amount,
        previousStatus: payout.status,
      });
    });
    const warnings: string[] = [];
    try {
      await this.payouts.send(payout.id);
    } catch (error) {
      // 일시 오류: 지급은 대기로 남아 있으니 작업 큐가 이어서 보내게 올려 둔다.
      warnings.push(`송금 중 오류가 났어요(${describe(error)}).`);
      await this.afterCommit(warnings, '송금 작업 등록', () =>
        this.jobs.schedule(
          'payout-send',
          { payoutId: payout.id },
          this.clock.now(),
          payoutJobKey(payout.id),
        ),
      );
    }
    const after = await this.payouts.findById(payout.id);
    const status = after?.status ?? 'UNKNOWN';
    if (status === 'FAILED') {
      warnings.push('송금이 다시 실패했어요. PG 쪽 상태를 확인해 주세요.');
    }
    const lines = [
      status === 'DONE'
        ? `지급 ${won(payout.amount)}원을 보냈어요. (DONE)`
        : status === 'PENDING'
          ? `지급이 ${wasPending ? '대기로 남아 있어요' : '대기로 되돌아갔어요'}. 계좌가 없으면 계좌를 등록한 뒤 다음 지급일에 나가고, 아니면 작업 큐가 이어서 보내요. (PENDING)`
          : `지급 상태: ${status}`,
    ];
    return { lines, warnings };
  }

  // 큐가 시도를 다 썼거나 실패한 환급(PENDING·FAILED)을 같은 중복 방지 키로 다시 PG에 보낸다.
  async retryRefund(refundId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(refundId, '환급');
    const refund = await this.settlementsRepository.findRefundById(refundId);
    if (!refund) throw new OpsError('환급을 찾을 수 없어요.');
    if (refund.status === 'DONE') {
      throw new OpsError('이미 환급이 끝났어요. (DONE)');
    }
    await this.inCollaboration(refund.collaborationId, async (tx, c) => {
      await this.finish(tx, 'retry-refund', c.id, actor, {
        refundId: refund.id,
        amount: refund.amount,
        previousStatus: refund.status,
      });
    });
    const warnings: string[] = [];
    await this.sendRefund(refund.id, warnings);
    return {
      lines:
        warnings.length === 0
          ? [`환급 ${won(refund.amount)}원을 보냈어요. (DONE)`]
          : [],
      warnings,
    };
  }

  // 협업에 반영되지 못한 승인 결제(끝난 뒤에 승인됐거나 두 번째 결제)를 돌려보낸다.
  // 장부에는 결제 승인 묶음과 전액 환급 묶음이 함께 남는다(돈이 PG에서 들어왔다 바로 나간다).
  async refundPayment(paymentId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(paymentId, '결제');
    const payment = await this.payments.findPayment(paymentId);
    if (!payment) throw new OpsError('결제를 찾을 수 없어요.');
    if (payment.status !== 'APPROVED' || !payment.pgTransactionId) {
      throw new OpsError(
        `승인된 결제만 환불할 수 있어요. (지금: ${payment.status})`,
      );
    }
    const total = payment.amountEscrow + payment.amountFee;
    const refundId = await this.inCollaboration(
      payment.collaborationId,
      async (tx, c) => {
        const funding = await this.payments.findFundingPayment(c.id);
        if (funding?.id === payment.id) {
          throw new OpsError(
            '이 결제는 협업의 보관을 시작시킨 결제예요. force-refund로 환급해 주세요.',
          );
        }
        const refundKey = lateRefundKey(payment.id);
        if (await this.refunds.findByKey(refundKey)) {
          throw new OpsError('이미 환급한 결제예요.');
        }
        const posted = await this.ledger.post(
          c.id,
          postingsForPaymentApproved({
            escrow: payment.amountEscrow,
            fee: payment.amountFee,
          }),
          paymentLedgerKey(payment.id),
          tx,
        );
        if (posted === 'duplicate') {
          throw new OpsError(
            '이 결제의 승인 장부 줄이 이미 있어요. 협업에 반영된 결제일 수 있으니 show로 확인해 주세요.',
          );
        }
        await this.ledger.post(
          c.id,
          postingsForFullRefund({
            escrow: payment.amountEscrow,
            fee: payment.amountFee,
          }),
          refundKey,
          tx,
        );
        const refund = await this.refunds.request(c.id, total, refundKey, tx);
        await this.finish(tx, 'refund-payment', c.id, actor, {
          paymentId: payment.id,
          escrow: payment.amountEscrow,
          fee: payment.amountFee,
          refundId: refund?.id ?? null,
        });
        return refund?.id ?? null;
      },
    );
    const warnings: string[] = [];
    if (refundId) await this.sendRefund(refundId, warnings);
    return {
      lines: [`결제 ${won(total)}원을 환불해요. (협업 단계는 그대로예요)`],
      warnings,
    };
  }

  // 신고를 처리 완료로 표시한다. 신고로 멈춘 협업은 여기서 풀지 않는다(확인한 뒤 resume으로 따로 푼다: 돈이 걸린 결정이다).
  async resolveReport(reportId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(reportId, '신고');
    const done = await this.repository.transaction(async (tx) => {
      const outcome = await this.safety.resolveReport(
        reportId,
        actor.operator.trim(),
        tx,
      );
      if (outcome.result === 'MISSING') {
        throw new OpsError('신고를 찾을 수 없어요.');
      }
      if (outcome.result === 'ALREADY') {
        throw new OpsError('이미 처리 완료로 표시한 신고예요.');
      }
      const { report } = outcome;
      const collaborationId =
        report.targetKind === 'CONVERSATION'
          ? await this.repository.collaborationIdOfConversation(
              report.targetId,
              tx,
            )
          : null;
      await this.repository.writeAudit(
        {
          command: 'resolve-report',
          collaborationId,
          operator: actor.operator.trim(),
          operatorId: actor.operatorId ?? null,
          reason: actor.reason.trim(),
          detail: {
            reportId: report.id,
            targetKind: report.targetKind,
            targetId: report.targetId,
            reportReason: report.reason,
          },
          createdAt: this.clock.now(),
        },
        tx,
      );
      return report;
    });
    return {
      lines: [
        `신고를 처리 완료로 표시했어요. (대상: ${done.targetKind} ${done.targetId}, 사유: ${done.reason})`,
      ],
      warnings: [],
    };
  }

  // 신고로 숨겨진 대표 게시물의 숨김을 풀고 그 게시물의 열린 신고를 모두 처리 완료로 표시한다(다음 신고 한 건에 바로 다시 숨지 않게).
  // 크리에이터가 이미 지운 게시물도 푼다: 숨김이 남은 지운 행이 같은 파일의 재업로드를 막기 때문이다. 돈이 걸리지 않아 협업을 잠그지 않는다.
  async unhideContent(postId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(postId, '대표 게시물');
    const done = await this.repository.transaction(async (tx) => {
      const unhidden = await this.featuredPosts.unhideByOperator(postId, tx);
      if (unhidden.result === 'MISSING') {
        throw new OpsError('대표 게시물을 찾을 수 없어요.');
      }
      if (unhidden.result === 'NOT_HIDDEN') {
        throw new OpsError(
          '숨겨진 게시물이 아니에요. 열린 신고만 닫으려면 resolve-content-reports를 쓰세요.',
        );
      }
      const resolvedReports = await this.safety.resolveFeaturedPostReports(
        postId,
        actor.operator.trim(),
        tx,
      );
      await this.writeContentAudit(
        'unhide-content',
        { postId, creatorId: unhidden.creatorId, resolvedReports },
        actor,
        tx,
      );
      return resolvedReports;
    });
    return {
      lines: [
        `대표 게시물의 숨김을 풀고 열린 신고 ${done}건을 처리 완료로 표시했어요. (게시물: ${postId})`,
      ],
      warnings: [],
    };
  }

  // 대표 게시물을 지우고 남은 게시물의 순서를 1..n으로 당기며 열린 신고를 처리 완료로 표시한다. 게시물·신고·감사 기록은 한 트랜잭션이다.
  // 파일(사진·첫 화면 그림·영상)은 커밋 뒤에 지운다: 실패해도 게시물은 이미 지워졌으니 경고(종료 코드 1, 돈 안내 문구가 붙는다) 대신 결과 줄로 알린다.
  async deleteContent(postId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(postId, '대표 게시물');
    const done = await this.repository.transaction(async (tx) => {
      const deleted = await this.featuredPosts.deleteByOperator(
        postId,
        this.clock.now(),
        tx,
      );
      if (deleted.result === 'MISSING') {
        throw new OpsError('대표 게시물을 찾을 수 없어요.');
      }
      if (deleted.result === 'ALREADY') {
        throw new OpsError(
          '이미 지운 게시물이에요. 열린 신고만 닫으려면 resolve-content-reports를 쓰세요.',
        );
      }
      const resolvedReports = await this.safety.resolveFeaturedPostReports(
        postId,
        actor.operator.trim(),
        tx,
      );
      const removedFiles =
        deleted.files.photos.length + deleted.files.videos.length;
      await this.writeContentAudit(
        'delete-content',
        {
          postId,
          creatorId: deleted.creatorId,
          resolvedReports,
          removedFiles,
        },
        actor,
        tx,
      );
      return { files: deleted.files, resolvedReports, removedFiles };
    });
    const removed = await this.featuredPosts.removeFiles(postId, done.files);
    return {
      lines: [
        `대표 게시물을 지우고 열린 신고 ${done.resolvedReports}건을 처리 완료로 표시했어요. (게시물: ${postId})`,
        removed
          ? `파일 ${done.removedFiles}개를 지웠어요.`
          : '파일을 지우지 못했어요. 게시물은 이미 지워졌어요(파일은 나중에 저장소에서 직접 정리하세요).',
      ],
      warnings: [],
    };
  }

  // 대표 게시물의 열린 신고만 처리 완료로 표시한다. 게시물은 숨기지도 지우지도 숨김을 풀지도 않는다(지워진 게시물의 신고도 닫을 수 있다).
  async resolveContentReports(
    postId: string,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(postId, '대표 게시물');
    const done = await this.repository.transaction(async (tx) => {
      const post = await this.featuredPosts.findForOperator(postId, tx);
      if (!post) throw new OpsError('대표 게시물을 찾을 수 없어요.');
      const resolvedReports = await this.safety.resolveFeaturedPostReports(
        postId,
        actor.operator.trim(),
        tx,
      );
      if (resolvedReports === 0) {
        throw new OpsError('열린 신고가 없어요.');
      }
      await this.writeContentAudit(
        'resolve-content-reports',
        { postId, creatorId: post.creatorId, resolvedReports },
        actor,
        tx,
      );
      return { resolvedReports, hidden: post.hidden && !post.deleted };
    });
    return {
      lines: [
        `열린 신고 ${done.resolvedReports}건을 처리 완료로 표시했어요. 게시물은 그대로예요. (게시물: ${postId})`,
        ...(done.hidden
          ? ['이 게시물은 아직 숨겨져 있어요. 풀려면 unhide-content를 쓰세요.']
          : []),
      ],
      warnings: [],
    };
  }

  // 대표 게시물 명령의 감사 기록. detail에는 대상 게시물·크리에이터·처리한 신고 수만 남긴다(신고 글·캡션은 남기지 않는다).
  private writeContentAudit(
    command: 'unhide-content' | 'delete-content' | 'resolve-content-reports',
    detail: {
      postId: string;
      creatorId: string;
      resolvedReports: number;
      removedFiles?: number;
    },
    actor: OpsActor,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const { postId, ...rest } = detail;
    return this.repository.writeAudit(
      {
        command,
        collaborationId: null,
        operator: actor.operator.trim(),
        operatorId: actor.operatorId ?? null,
        reason: actor.reason.trim(),
        detail: { targetKind: 'FEATURED_POST', targetId: postId, ...rest },
        createdAt: this.clock.now(),
      },
      tx,
    );
  }

  // 크리에이터가 프로필에 쓴 소개나 블로그 아이디를 지운다(신고로 확인한 연락처, 남의 블로그). 돈이 걸리지 않아 협업을 잠그지 않는다.
  // 블로그 아이디를 지우면 저장소가 그 블로그의 본인 확인(코드·시각)도 함께 지운다(creatorTextClearData). 이미 가져온 대표 게시물은 남는다.
  // 지운 글 자체는 감사 기록에 옮겨 적지 않는다: 지우려는 글이 연락처일 수 있어, 기록이 그 글의 사본이 되면 지운 뜻이 없다.
  async clearCreatorText(
    userId: string,
    field: string,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(userId, '사용자');
    if (field !== 'bio' && field !== 'blog') {
      throw new OpsError('--field는 bio 또는 blog여야 해요.');
    }
    const label = field === 'bio' ? '소개' : '블로그 아이디';
    const hadValue = await this.repository.transaction(async (tx) => {
      const cleared = await this.repository.clearCreatorText(userId, field, tx);
      if (!cleared) {
        throw new OpsError('크리에이터 프로필을 찾을 수 없어요.');
      }
      await this.repository.writeAudit(
        {
          command: 'clear-creator-text',
          collaborationId: null,
          operator: actor.operator.trim(),
          operatorId: actor.operatorId ?? null,
          reason: actor.reason.trim(),
          detail: { userId, field, hadValue: cleared.hadValue },
          createdAt: this.clock.now(),
        },
        tx,
      );
      return cleared.hadValue;
    });
    return {
      lines: [
        hadValue
          ? `크리에이터의 ${label}을(를) 지웠어요. (사용자: ${userId})`
          : `크리에이터의 ${label}이(가) 이미 비어 있어요. (사용자: ${userId})`,
      ],
      warnings: [],
    };
  }

  // 크리에이터가 쇼츠 제출 때 묶인 유튜브 채널을 푼다(soft delete). 돈이 걸리지 않아 협업을 잠그지 않고, 이미 낸 협업도 건드리지 않는다.
  // 풀 것이 없어도 같은 성공으로 답하고 감사 기록을 남긴다(누가 언제 다시 시도했는지도 기록이다).
  // 감사 기록에는 크리에이터 id와 풀었는지만 남긴다: 채널 id는 크리에이터의 공개 정보지만 기록에 옮길 이유가 없다.
  async unbindChannel(
    creatorId: string,
    platform: string,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(creatorId, '크리에이터');
    if (platform !== 'YOUTUBE') {
      throw new OpsError('--platform은 YOUTUBE여야 해요.');
    }
    const unbound = await this.repository.transaction(async (tx) => {
      const changed = await this.creators.unbindChannel(
        creatorId,
        platform,
        tx,
      );
      await this.repository.writeAudit(
        {
          command: 'unbind-channel',
          collaborationId: null,
          operator: actor.operator.trim(),
          operatorId: actor.operatorId ?? null,
          reason: actor.reason.trim(),
          detail: { creatorId, platform, unbound: changed },
          createdAt: this.clock.now(),
        },
        tx,
      );
      return changed;
    });
    return {
      lines: [
        unbound
          ? `유튜브 채널 묶기를 풀었어요. 크리에이터는 다른 채널의 영상을 다시 낼 수 있어요. (크리에이터: ${creatorId})`
          : `묶인 채널이 없어요. 바꾼 것이 없어요. (크리에이터: ${creatorId})`,
      ],
      warnings: [],
    };
  }

  // 사용자의 이용을 정지한다(공통 모델 19장). 사용자 행의 표시 하나만 바꾸고 협업·돈·작업 큐는 건드리지 않으므로 협업을 잠그지 않는다.
  // 이미 정지돼 있으면 시각을 바꾸지 않고 같은 성공으로 답한다(멱등). 어느 쪽이든 감사 기록을 남긴다: 누가 언제 다시 시도했는지도 기록이다.
  // 사유(--reason)는 감사 기록에만 있고 사용자에게 보이지 않는다.
  suspendUser(userId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(userId, '사용자');
    return this.suspend(() => Promise.resolve(userId), actor, null);
  }

  // 신고(사용자 신고)가 가리키는 사용자의 이용을 정지한다. 관리자 웹은 사용자 id를 보여 주지 않아서 신고 id로 대상을 찾는다.
  // 사용자 신고가 아니면(대화방·게시물) 거절한다: 그 신고의 대상은 사용자 한 사람이 아니다. 신고를 처리 완료로 표시하지는 않는다(resolve-report가 따로 한다).
  suspendReportedUser(reportId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(reportId, '신고');
    return this.suspend(
      async (tx) => {
        const target = await this.safety.findReportTarget(reportId, tx);
        if (!target) throw new OpsError('신고를 찾을 수 없어요.');
        if (target.targetKind !== 'USER') {
          throw new OpsError(
            '사용자 신고만 이용 정지할 수 있어요. 대화방·게시물 신고는 그 대상에 맞는 명령을 쓰세요.',
          );
        }
        return target.targetId;
      },
      actor,
      reportId,
    );
  }

  private async suspend(
    findUserId: (tx: Prisma.TransactionClient) => Promise<string>,
    actor: OpsActor,
    reportId: string | null,
  ): Promise<OpsResult> {
    const { userId, outcome } = await this.repository.transaction(
      async (tx) => {
        const target = await findUserId(tx);
        const result = await this.users.suspend(target, this.clock.now(), tx);
        if (result === 'NOT_FOUND') {
          throw new OpsError(
            '사용자를 찾을 수 없어요. 탈퇴한 사용자는 정지할 수 없어요.',
          );
        }
        await this.repository.writeAudit(
          {
            command: 'suspend-user',
            collaborationId: null,
            operator: actor.operator.trim(),
            operatorId: actor.operatorId ?? null,
            reason: actor.reason.trim(),
            detail: {
              userId: target,
              changed: result === 'SUSPENDED',
              ...(reportId ? { reportId } : {}),
            },
            createdAt: this.clock.now(),
          },
          tx,
        );
        return { userId: target, outcome: result };
      },
    );
    // 커밋 뒤: 이 프로세스의 기억을 지워 바로 막고, 이미 붙어 있던 소켓을 끊는다(새 연결은 정지 확인에서 거절된다).
    // 이미 정지돼 있던 경우에도 다시 한다(앞의 정지가 소켓을 끊지 못했을 수 있다). 끊지 못해도 정지는 이미 커밋됐다.
    this.suspendedUsers.forget(userId);
    try {
      await this.realtime.disconnectUsers([userId]);
    } catch (error) {
      this.logger.warn(
        `정지한 사용자의 소켓을 끊지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    // 신고 id로 정지한 경우(웹)는 사용자 id를 화면에 돌려주지 않는다: 관리자 웹은 사용자 id를 앞 8자만 보이는 것이 원칙이고,
    // 이 명령을 신고 id로 따로 둔 까닭도 그것이다. 사용자 id로 직접 정지한 경우(CLI)는 운영자가 넣은 id이므로 전체를 적는다.
    const who = reportId ? `사용자 ${userId.slice(0, 8)}…` : userId;
    return {
      lines: [
        outcome === 'SUSPENDED'
          ? `이용을 정지했어요. (${reportId ? who : `사용자: ${who}`}) 최대 5초 안에 요청이 막혀요.`
          : `이미 이용이 정지돼 있어요. 바꾼 것이 없어요. (${reportId ? who : `사용자: ${who}`})`,
        '진행 중인 협업과 보관 중인 돈, 정산·지급·환급은 그대로 가요. 멈추려면 halt를 따로 쓰세요.',
        '이미 붙어 있던 실시간 연결은 웹에서 실행하면 바로 끊기고, 명령줄(yarn ops)에서 실행하면 토큰이 만료될 때 끊겨요.',
      ],
      warnings: [],
    };
  }

  // 이용 정지를 푼다. 정지돼 있지 않으면 아무것도 바꾸지 않고(멱등) 감사 기록만 남긴다.
  async unsuspendUser(userId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(userId, '사용자');
    const outcome = await this.repository.transaction(async (tx) => {
      const result = await this.users.unsuspend(userId, tx);
      if (result === 'NOT_FOUND') {
        throw new OpsError(
          '사용자를 찾을 수 없어요. 탈퇴한 사용자는 정지를 풀 수 없어요.',
        );
      }
      await this.repository.writeAudit(
        {
          command: 'unsuspend-user',
          collaborationId: null,
          operator: actor.operator.trim(),
          operatorId: actor.operatorId ?? null,
          reason: actor.reason.trim(),
          detail: { userId, changed: result === 'RESUMED' },
          createdAt: this.clock.now(),
        },
        tx,
      );
      return result;
    });
    this.suspendedUsers.forget(userId);
    return {
      lines: [
        outcome === 'RESUMED'
          ? `이용 정지를 풀었어요. (사용자: ${userId}) 최대 5초 안에 다시 쓸 수 있어요.`
          : `정지돼 있지 않아요. 바꾼 것이 없어요. (사용자: ${userId})`,
      ],
      warnings: [],
    };
  }

  // 멈추거나 실패한 회원 탈퇴 정리를 다시 올린다. 멈춘(BLOCKED) 것은 REQUESTED로 되돌리고(정리 작업이 막는 사유를 다시 본다),
  // 재시도를 다 쓴 REQUESTED·CLEANED는 그대로 작업만 다시 올린다. 이미 끝난(DONE) 탈퇴는 거절한다. 돈이 걸리지 않아 협업을 잠그지 않는다.
  async resumeDeletion(userId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(userId, '사용자');
    const previous = await this.repository.transaction(async (tx) => {
      const row = await this.accountDeletion.findStatus(userId);
      if (!row) throw new OpsError('탈퇴 요청이 없어요.');
      if (row.status === 'DONE') {
        throw new OpsError('이미 끝난 탈퇴예요. 다시 돌릴 것이 없어요.');
      }
      if (row.status === 'BLOCKED') {
        if (!(await this.accountDeletion.reopenBlocked(userId, tx))) {
          throw new OpsError('탈퇴 상태가 바뀌었어요. 다시 확인해 주세요.');
        }
      }
      await this.repository.writeAudit(
        {
          command: 'resume-deletion',
          collaborationId: null,
          operator: actor.operator.trim(),
          operatorId: actor.operatorId ?? null,
          reason: actor.reason.trim(),
          detail: { userId, previousStatus: row.status },
          createdAt: this.clock.now(),
        },
        tx,
      );
      return row.status;
    });
    const warnings: string[] = [];
    await this.afterCommit(warnings, '탈퇴 정리 작업 등록', () =>
      this.accountDeletion.schedule(userId, 'RESUME'),
    );
    return {
      lines: [
        `탈퇴 정리를 다시 올렸어요. (사용자: ${userId}, 이전 상태: ${previous})`,
      ],
      warnings,
    };
  }

  // 잘못 붙은 가게-장소 연결을 해제한다(설계 7.4). 돈이 걸리지 않아 협업을 잠그지 않는다.
  // 연결 줄의 변경과 감사 기록을 한 트랜잭션에 묶어, 기록이 실패하면 해제도 되돌린다.
  // 감사 기록에는 연결 id만 남긴다(장소 ID·글 주소는 연결 줄에 있다).
  async revokePlaceLink(linkId: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(linkId, '연결');
    await this.repository.transaction(async (tx) => {
      await this.placeLinkRefusal(() =>
        this.placeLinks.revokeByOperator(linkId, tx),
      );
      await this.writePlaceLinkAudit(
        'place-link-revoke',
        { linkId },
        actor,
        tx,
      );
    });
    return {
      lines: [`가게-장소 연결을 해제했어요. (연결: ${linkId})`],
      warnings: [],
    };
  }

  // 가게에 장소를 운영자가 직접 연결한다(설계 7.4). 거절·해제된 줄도 되살리고, 다른 가게에 이미 연결된 장소는 거절한다.
  // 감사 기록에는 가게 id와 출처만 남긴다: 외부 ID가 게시글 주소일 수 있어 로그·기록에 옮기지 않는다.
  async linkPlace(
    storeId: string,
    source: string,
    externalId: string,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(storeId, '가게');
    const sources = Object.values(PlaceLinkSource);
    if (!sources.includes(source as PlaceLinkSource)) {
      throw new OpsError(
        `--source는 ${sources.join(' 또는 ')} 중 하나여야 해요.`,
      );
    }
    const external = (externalId ?? '').trim();
    if (external === '' || external.length > EXTERNAL_ID_MAX) {
      throw new OpsError(
        `--external은 1자 이상 ${EXTERNAL_ID_MAX}자 이하여야 해요.`,
      );
    }
    await this.repository.transaction(async (tx) => {
      await this.placeLinkRefusal(() =>
        this.placeLinks.linkByOperator(
          storeId,
          source as PlaceLinkSource,
          external,
          tx,
        ),
      );
      await this.writePlaceLinkAudit(
        'place-link-link',
        { storeId, source },
        actor,
        tx,
      );
    });
    return {
      lines: [`가게에 장소를 연결했어요. (가게: ${storeId}, 출처: ${source})`],
      warnings: [],
    };
  }

  // 연결 모듈의 거절(AppError)을 운영자가 읽는 문구(OpsError)로 바꾼다. 문구는 그대로 쓴다.
  private async placeLinkRefusal(run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error) {
      if (error instanceof AppError) throw new OpsError(error.message);
      throw error;
    }
  }

  private writePlaceLinkAudit(
    command: string,
    detail: Prisma.InputJsonObject,
    actor: OpsActor,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    return this.repository.writeAudit(
      {
        command,
        collaborationId: null,
        operator: actor.operator.trim(),
        operatorId: actor.operatorId ?? null,
        reason: actor.reason.trim(),
        detail,
        createdAt: this.clock.now(),
      },
      tx,
    );
  }

  // 신고를 확인하려고 대화방의 최근 메시지를 출력한다. 대화는 두 사람만 읽는 것이라, 읽은 사실을 같은 트랜잭션에서 감사 기록에 남기고
  // 기록이 실패하면 출력도 하지 않는다(안내 줄은 저장된 코드를 그대로 보여 준다: 보는 사람이 없으므로 문구를 만들지 않는다).
  async showConversation(
    conversationId: string,
    limit: number | undefined,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(conversationId, '대화방');
    const count = limit ?? SHOW_CONVERSATION_DEFAULT;
    if (
      !Number.isInteger(count) ||
      count < 1 ||
      count > SHOW_CONVERSATION_MAX
    ) {
      throw new OpsError(
        `--limit은 1 이상 ${SHOW_CONVERSATION_MAX} 이하의 정수여야 해요.`,
      );
    }
    const read = await this.repository.transaction(async (tx) => {
      const found = await this.repository.readConversation(
        conversationId,
        count,
        tx,
      );
      if (!found) throw new OpsError('대화방을 찾을 수 없어요.');
      await this.repository.writeAudit(
        {
          command: 'show-conversation',
          collaborationId: found.conversation.collaborationId,
          operator: actor.operator.trim(),
          operatorId: actor.operatorId ?? null,
          reason: actor.reason.trim(),
          detail: {
            conversationId,
            limit: count,
            messageCount: found.messages.length,
          },
          createdAt: this.clock.now(),
        },
        tx,
      );
      return found;
    });
    const { conversation, messages } = read;
    // 두 사람은 방의 참가자다. 참가자가 아닌 보낸 사람은 있을 수 없지만, 있으면 맡긴 쪽으로 잘못 적지 않게 따로 표시한다.
    const who = (senderId: string | null): string => {
      if (senderId === null) return '안내';
      if (senderId === read.creatorId) return '크리에이터';
      return read.memberIds.includes(senderId) ? '맡긴 쪽' : '참가자 아님';
    };
    return {
      lines: [
        `대화방 ${conversation.id} · ${ownerOfRoom(conversation)} · 상태 ${conversation.status}${
          conversation.closedReason ? `(${conversation.closedReason})` : ''
        } · 메시지 ${messages.length}개 (마지막 번호 ${conversation.lastSeq})`,
        ...messages.map(
          (m) =>
            `#${m.seq} ${m.createdAt.toISOString()} [${who(m.senderId)}] ${describeMessage(m, this.conversations.systemTextForOperator(m))}`,
        ),
      ],
      warnings: [],
    };
  }

  // 열린 대화방에 운영팀 메시지("Cora 운영팀: …" 안내 줄)를 남긴다(관리자 웹 설계 6.2, R12). 운영자는 방의 참여자가 되지 않는다.
  // 방 행을 잠근 트랜잭션에서 상태를 보고 안내 줄과 감사 기록을 함께 남기고, 커밋된 뒤에만 두 사람에게 전한다(푸시는 MessageNotifier).
  // 감사 기록에는 글자 수만 남긴다: 글은 메시지 행에 있고, 사용자에게 보낸 글의 사본을 다른 표에 두지 않는다. 로그에도 글을 넣지 않는다.
  async postNote(
    conversationId: string,
    text: string,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    this.assertUuid(conversationId, '대화방');
    const body = (text ?? '').trim();
    const length = Array.from(body).length;
    if (length < 1 || length > NOTE_MAX) {
      throw new OpsError(`--text는 1자 이상 ${NOTE_MAX}자 이하여야 해요.`);
    }
    if (hasUnsafeControlChars(body)) {
      throw new OpsError('--text에는 제어 문자를 쓸 수 없어요.');
    }
    const messageId = await this.repository.transaction(async (tx) => {
      const room = await this.repository.lockConversation(conversationId, tx);
      if (!room) throw new OpsError('대화방을 찾을 수 없어요.');
      // 닫힌 방(차단)·요청 방·거절된 방에는 넣지 않는다. 두 사람이 서로 쓸 수 없는 방에 운영팀만 말하게 되기 때문이다(설계 6.3 K6).
      if (room.status !== 'OPEN') {
        throw new OpsError('지금은 이 대화방에 메시지를 보낼 수 없어요.');
      }
      const line = await this.conversations.postSystem(
        conversationId,
        'OPERATOR_NOTE',
        { text: body },
        tx,
      );
      await this.repository.writeAudit(
        {
          command: 'post-note',
          // 제안 단계의 오퍼 방은 협업이 없어 null이다(설계 6.3 K4).
          collaborationId: room.collaborationId,
          operator: actor.operator.trim(),
          operatorId: actor.operatorId ?? null,
          reason: actor.reason.trim(),
          detail: { conversationId, length },
          createdAt: this.clock.now(),
        },
        tx,
      );
      return line.id;
    });
    // 커밋된 뒤라 실패해도 메시지는 남는다. publishCreated는 전달 실패를 던지지 않는다(다음에 방을 열면 보인다).
    await this.conversations.publishCreated(messageId);
    return {
      lines: [
        `대화방 ${conversationId}에 운영팀 메시지를 남겼어요. (${length}자)`,
      ],
      warnings: [],
    };
  }

  // 읽기 전용. 감사 기록을 남기지 않는다. 계좌번호는 출력하지 않는다.
  async show(collaborationId: string): Promise<OpsResult> {
    this.assertUuid(collaborationId, '협업');
    const snapshot = await this.repository.snapshot(collaborationId);
    if (!snapshot) throw new OpsError('협업을 찾을 수 없어요.');
    const [balances, funding] = await Promise.all([
      this.ledger.accountBalances(collaborationId),
      this.payments.findFundingPayment(collaborationId),
    ]);
    return {
      lines: formatSnapshot(
        snapshot,
        balances,
        funding?.id ?? null,
        this.clock.now(),
      ),
      warnings: [],
    };
  }

  // 협업 행을 잠근 트랜잭션에서 run을 실행한다. 협업이 없거나 id가 틀리면 OpsError다.
  private inCollaboration<T>(
    collaborationId: string,
    run: (
      tx: Prisma.TransactionClient,
      collaboration: Collaboration,
    ) => Promise<T>,
  ): Promise<T> {
    this.assertUuid(collaborationId, '협업');
    return this.repository.transaction(async (tx) => {
      if (!(await this.repository.lockCollaboration(collaborationId, tx))) {
        throw new OpsError('협업을 찾을 수 없어요.');
      }
      const collaboration = await this.collaborations.findById(
        collaborationId,
        tx,
      );
      if (!collaboration) throw new OpsError('협업을 찾을 수 없어요.');
      return run(tx, collaboration);
    });
  }

  // 관리자 웹 운영자 계정을 만든다(서버 전용). 설정 코드는 출력에 한 번만 쓰고 감사 기록에는 아이디와 역할만 남긴다.
  // 계정 행과 감사 기록은 한 트랜잭션이다: 기록 없이 계정이 생기거나 계정 없이 기록이 남지 않는다.
  async addOperator(
    input: NewOperatorInput,
    actor: OpsActor,
  ): Promise<OpsResult> {
    this.assertActor(actor);
    const issued = await this.repository.transaction(async (tx) => {
      const made = await this.accountStep(() => this.accounts.add(input, tx));
      await this.writeAccountAudit(tx, 'operator-add', actor, {
        login: made.login,
        role: made.role,
      });
      return made;
    });
    return {
      lines: [
        `운영자 계정을 만들었어요. (아이디: ${issued.login}, 역할: ${issued.role})`,
        ...setupCodeLines(issued),
      ],
      warnings: [],
    };
  }

  // 운영자 계정을 끄고 로그인 세션을 모두 끝낸다(서버 전용).
  async disableOperator(login: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    const done = await this.repository.transaction(async (tx) => {
      const off = await this.accountStep(() =>
        this.accounts.disable(login, tx),
      );
      await this.writeAccountAudit(tx, 'operator-disable', actor, {
        login: off.login,
      });
      return off;
    });
    return {
      lines: [
        `운영자 계정을 껐어요. 열린 로그인 세션도 모두 끝냈어요. (아이디: ${done.login})`,
      ],
      warnings: [],
    };
  }

  // 운영자의 암호·TOTP를 지우고 새 설정 코드를 낸다(서버 전용). 세션은 모두 끝난다.
  async resetOperator(login: string, actor: OpsActor): Promise<OpsResult> {
    this.assertActor(actor);
    const issued = await this.repository.transaction(async (tx) => {
      const made = await this.accountStep(() => this.accounts.reset(login, tx));
      await this.writeAccountAudit(tx, 'operator-reset', actor, {
        login: made.login,
      });
      return made;
    });
    return {
      lines: [
        `운영자의 암호와 인증 앱 등록을 지웠어요. 열린 로그인 세션도 모두 끝냈어요. (아이디: ${issued.login})`,
        ...setupCodeLines(issued),
      ],
      warnings: [],
    };
  }

  // 계정 모듈의 거절을 운영 명령의 거절로 바꾼다(러너가 DENIED로 기록하고 메시지를 그대로 보여 준다).
  private async accountStep<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof OperatorAccountError) {
        throw new OpsError(error.message);
      }
      throw error;
    }
  }

  // 운영자 계정 명령의 감사 기록. 협업과 무관하다(collaboration_id null). detail에 설정 코드를 넣지 않는다.
  private async writeAccountAudit(
    tx: Prisma.TransactionClient,
    command: string,
    actor: OpsActor,
    detail: Prisma.InputJsonObject,
  ): Promise<void> {
    await this.repository.writeAudit(
      {
        command,
        collaborationId: null,
        operator: actor.operator.trim(),
        operatorId: actor.operatorId ?? null,
        reason: actor.reason.trim(),
        detail,
        createdAt: this.clock.now(),
      },
      tx,
    );
  }

  // 명령의 끝: 감사 기록을 남기고 그 협업의 장부를 검산한다. 어긋나면 던져서 트랜잭션 전체를 되돌린다.
  private async finish(
    tx: Prisma.TransactionClient,
    command: string,
    collaborationId: string,
    actor: OpsActor,
    detail: Prisma.InputJsonObject,
  ): Promise<void> {
    await this.repository.writeAudit(
      {
        command,
        collaborationId,
        operator: actor.operator.trim(),
        operatorId: actor.operatorId ?? null,
        reason: actor.reason.trim(),
        detail,
        createdAt: this.clock.now(),
      },
      tx,
    );
    await this.ledger.assertCollaborationBalanced(collaborationId, tx);
  }

  private async advanceOrConflict(
    collaboration: Collaboration,
    from: CollaborationStage,
    to: CollaborationStage,
    tx: Prisma.TransactionClient,
    patch: Parameters<CollaborationsRepository['advance']>[3],
  ): Promise<void> {
    if (
      !(await this.collaborations.advance(
        collaboration.id,
        from,
        to,
        patch,
        tx,
      ))
    ) {
      throw this.conflict();
    }
  }

  // 조회 자료 확인 전(UNCONFIRMED)이나 이의 중(DISPUTED)인 정산이 있으면 돈이 나가는 명령을 거절한다.
  // 이 정산은 확인 완료(사장님·자동·운영 확정)나 이의 처리로만 끝난다: 다른 길로 끝내면 계산이 남은 채 협업이 어긋난다.
  // 정산 행은 inCollaboration이 이미 잠갔으니 여기서 읽은 값이 그대로 유지된다.
  private async assertNoOpenSettlement(
    c: Collaboration,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const settlement = await this.settlementsRepository.findSettlement(
      c.id,
      tx,
    );
    if (settlement && settlement.status !== 'CONFIRMED') {
      throw new OpsError(
        `조회 자료 확인이 끝나지 않은 정산이 있어요. (${settlement.status}) 이의가 걸렸다면 resolve-dispute, 캡처 자료라면 confirm-evidence로 처리해 주세요.`,
      );
    }
  }

  // 강제 환급·지급이 가능한 단계. 가게 오퍼는 돈이 보관 중인 FUNDED·COUNTING·HALTED다.
  // 가게 오퍼가 아닌 협업은 강제로 끝내지 않는다: 그런 옛 행은 광고주 통합 때 끝내거나 소프트 삭제했으니, 지우지 않고 남은 행이
  // 있어도 돈 길(장부·환급·지급)에 들이지 않는다(이 검사가 없으면 HALTED 단계라는 이유만으로 환급이 열린다).
  private assertForceable(c: Collaboration): void {
    if (c.kind !== 'STORE_OFFER') {
      throw new OpsError('가게 오퍼 협업만 강제로 끝낼 수 있어요.');
    }
    if (!FORCEABLE_STAGES.includes(c.stage)) {
      throw new OpsError(
        `${c.stage} 단계에서는 쓸 수 없어요. 돈을 보관 중인 FUNDED·COUNTING·HALTED 단계만 가능해요.`,
      );
    }
  }

  // 커밋된 뒤의 단계. 실패해도 이미 커밋된 일을 되돌릴 수 없으니 경고로 모아 운영자에게 보여 준다.
  private async afterCommit(
    warnings: string[],
    label: string,
    run: () => Promise<void>,
  ): Promise<void> {
    try {
      await run();
    } catch (error) {
      this.logger.error(`${label} 실패: ${describe(error)}`);
      warnings.push(`${label}에 실패했어요(${describe(error)}).`);
    }
  }

  // PG 환급. 실패하면 환급 행은 PENDING으로 남으니 retry-refund로 이어 간다.
  private async sendRefund(
    refundId: string,
    warnings: string[],
  ): Promise<void> {
    try {
      await this.refunds.retry(refundId);
    } catch (error) {
      this.logger.error(`PG 환급 실패: ${describe(error)}`);
      warnings.push(
        `PG 환급에 실패했어요(${describe(error)}). yarn ops retry-refund --refund ${refundId} 로 다시 보내세요.`,
      );
    }
  }

  // 멈췄거나 끝난 협업에 남은 정산·집계·제출 기한 작업을 지운다. 지울 것이 없어도 오류가 아니다.
  private async cancelJobs(collaborationId: string): Promise<void> {
    for (const key of haltJobKeys(collaborationId)) await this.jobs.cancel(key);
  }

  private assertActor(actor: OpsActor): void {
    const operator = actor.operator?.trim() ?? '';
    const reason = actor.reason?.trim() ?? '';
    if (!operator) throw new OpsError('--operator(실행한 사람)가 필요해요.');
    if (!reason) throw new OpsError('--reason(사유)이 필요해요.');
    if (operator.length > MAX_OPERATOR) {
      throw new OpsError(`--operator는 ${MAX_OPERATOR}자 이하여야 해요.`);
    }
    if (reason.length > MAX_REASON) {
      throw new OpsError(`--reason은 ${MAX_REASON}자 이하여야 해요.`);
    }
  }

  private assertUuid(id: string, label: string): void {
    if (!UUID.test(id))
      throw new OpsError(`${label} id 형식이 올바르지 않아요.`);
  }

  private assertWhole(value: number, label: string): void {
    if (!Number.isInteger(value) || value < 0) {
      throw new OpsError(`${label}은(는) 0 이상의 정수여야 해요.`);
    }
  }

  private conflict(): OpsError {
    return new OpsError(
      '협업의 단계가 그사이 바뀌었어요. show로 확인한 뒤 다시 실행해 주세요.',
    );
  }
}

// 방의 주인. 협업 방은 협업(수락된 가게 오퍼의 방은 오퍼도), 제안 단계의 오퍼 방은 협업이 없다(설계 8.1 K1·K4).
function ownerOfRoom(room: {
  collaborationId: string | null;
  offerId: string | null;
}): string {
  if (room.collaborationId === null) {
    return `협업 없음(제안 중 · 오퍼 ${room.offerId ?? '-'})`;
  }
  return room.offerId === null
    ? `협업 ${room.collaborationId}`
    : `협업 ${room.collaborationId} · 오퍼 ${room.offerId}`;
}

// 메시지 한 줄의 내용. 글은 그대로, 카드는 제목, 안내 줄은 앱과 같은 문구(systemText, 예: "Cora 운영팀: …")다(Ruling A14).
// 문구를 만들 수 없는 모르는 코드만 저장된 코드와 값을 그대로 보인다.
function describeMessage(m: Message, systemText: string | null): string {
  if (m.kind === 'TEXT') return m.text ?? '';
  if (m.kind === 'CONTENT_CARD') return `[콘텐츠 카드] ${m.cardTitle ?? ''}`;
  if (systemText !== null) return systemText;
  return `[${m.systemCode ?? 'SYSTEM'}] ${JSON.stringify(m.systemParams ?? {})}`;
}

// 설정 코드를 보여 주는 줄. 이 출력이 코드를 볼 수 있는 유일한 곳이다(DB에는 해시만, 로그·감사 기록에는 없다).
function setupCodeLines(issued: IssuedSetupCode): string[] {
  return [
    `설정 코드: ${issued.setupCode}`,
    `이 코드는 다시 보여 주지 않아요. ${issued.expiresAt.toISOString()}까지 관리자 웹의 처음 설정에서 아이디와 함께 넣게 운영자에게 따로 전해 주세요.`,
  ];
}

const won = (n: number): string => n.toLocaleString('en-US');
const count = won;

// 어댑터(PG·송금)의 오류 메시지에는 계좌나 예금주 같은 값이 섞일 수 있어 출력하지도 로그에 남기지도 않는다.
// 오류의 종류(name)와 고정 문구만 낸다. 원인은 PG·송금 쪽 콘솔에서 확인한다.
function describe(error: unknown): string {
  return error instanceof Error ? `${error.name} 오류` : '알 수 없는 오류';
}
