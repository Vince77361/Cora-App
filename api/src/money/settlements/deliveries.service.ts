import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Collaboration,
  DeliveryConfirmation,
  DeliveryDisputeReason,
  Prisma,
  SettlementConfirmer,
} from '@prisma/client';
import { CollaborationsRepository } from '../../collab/collaborations/collaborations.repository';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { OperatorAlertPort } from '../../core/integrations/operator-alert/operator-alert.port';
import { CollaborationEndingsService } from '../../collab/keep/collaboration-endings.service';
import { JobRunContext, JobScheduler } from '../../core/jobs/job-scheduler';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { StoresService } from '../../accounts/stores/stores.service';
import { DeliveriesRepository } from './deliveries.repository';
import {
  decideDeliveryConfirm,
  decideDeliveryDispute,
  deliveryConfirmDueAt,
  DeliveryGate,
  extendedConfirmDueAt,
  deliveryGateOf,
  isDeliveryOverdue,
  isOverduePending,
  requestsDeliveryConfirmation,
  settlesOnDeliveryConfirm,
} from './delivery-rules';
import {
  DELIVERY_DISPUTED_HALT_REASON,
  deliveryAutoConfirmJobKey,
  haltedNoticeKey,
  haltJobKeys,
  settleJobKey,
} from './job-keys';
import { SettlementsRepository } from './settlements.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 링크 제출 뒤 사장님의 납품 확인(설계 4장). 확인 행(delivery_confirmations)이 COUNTING 안의 하위 상태를 담는다.
// 이 서비스는 돈을 옮기지 않는다: 확인은 "언제 옮겨도 되는가"만 바꾸고, 제공 혜택만 오퍼는 낼 돈이 없어 확인이 곧 끝이다.
// 잠금 순서는 협업(오퍼 → 협업) → 확인 행이다. 뒤 계획(이의·읽을 때 확인, 정산 관문, 운영 명령)이 이 서비스에 메서드를 더한다.
@Injectable()
export class DeliveriesService {
  private readonly logger = new Logger(DeliveriesService.name);

  constructor(
    private readonly collaborations: CollaborationsRepository,
    private readonly repository: DeliveriesRepository,
    private readonly settlements: SettlementsRepository,
    private readonly endings: CollaborationEndingsService,
    private readonly notifications: NotificationsService,
    private readonly stores: StoresService,
    private readonly jobs: JobScheduler,
    private readonly clock: Clock,
    private readonly config: ConfigService,
    private readonly operatorAlert: OperatorAlertPort,
  ) {}

  // 스위치(DELIVERY_CONFIRMATION_ENABLED, 기본 true). 설정을 읽지 못하면 켜진 것으로 본다(기본값과 같다).
  isEnabled(): boolean {
    return this.config.get<boolean>('DELIVERY_CONFIRMATION_ENABLED') !== false;
  }

  // 이 협업의 링크 제출이 확인 행을 만드는가(가게 오퍼이고 스위치가 켜져 있다).
  requestsOnSubmit(collaboration: Pick<Collaboration, 'kind'>): boolean {
    return requestsDeliveryConfirmation(collaboration.kind, this.isEnabled());
  }

  // 링크 제출 트랜잭션 안에서 부른다(FUNDED → COUNTING과 같은 트랜잭션): 대기 행을 만들고 확인 기한(제출 + 48시간)을 돌려준다.
  // 단계 이동이 졌을 때는 부르지 않는다. 호출한 쪽이 이동에 성공한 뒤에만 부른다.
  async requestOnSubmit(
    collaborationId: string,
    submittedAt: Date,
    tx: Prisma.TransactionClient,
  ): Promise<Date> {
    const dueAt = deliveryConfirmDueAt(submittedAt);
    await this.repository.createPending(collaborationId, dueAt, tx);
    return dueAt;
  }

  // 제출 커밋 뒤에 자동 확인 작업을 확인 기한에 올린다. 작업 키는 협업마다 하나다. 올리지 못하면 던진다(호출한 쪽이 제출을 되돌린다).
  scheduleAutoConfirm(collaborationId: string, dueAt: Date): Promise<void> {
    return this.jobs.schedule(
      'delivery-auto-confirm',
      { collaborationId },
      dueAt,
      deliveryAutoConfirmJobKey(collaborationId),
    );
  }

  // 운영 명령이 확인 행의 상태를 읽을 때 쓴다(resume의 이의 거절, resolve-delivery의 상태 검사). tx를 주면 호출한 쪽 트랜잭션에서 읽는다.
  confirmationOf(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DeliveryConfirmation | null> {
    return this.repository.find(collaborationId, tx);
  }

  // 운영 resolve-delivery confirm의 트랜잭션 부분(설계 4.4). 호출한 쪽(ops)이 협업 잠금(정산 행 → 오퍼 → 협업)을 이미 잡았고,
  // 같은 트랜잭션에서 감사 기록과 장부 검산을 한다. 이의 행을 OPERATOR 확인으로 바꾸고, 멈춘 협업을 풀어 준다:
  // 제공 혜택만은 HALTED → SETTLED + 보관함 줄(낼 돈이 없어 확인이 곧 끝), 돈이 있으면 HALTED → COUNTING(남은 작업은 ops가 커밋 뒤에 다시 올린다).
  // 이의 행이 아니거나 협업이 그사이 바뀌었으면 false(트랜잭션을 되돌리는 것은 호출한 쪽이다).
  async confirmDisputedByOperator(
    collaboration: Collaboration,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    if (
      !(await this.repository.confirmDisputed(
        collaboration.id,
        this.clock.now(),
        tx,
      ))
    ) {
      return false;
    }
    const settles = settlesOnDeliveryConfirm(collaboration.settlementMethod);
    const moved = await this.collaborations.advance(
      collaboration.id,
      'HALTED',
      settles ? 'SETTLED' : 'COUNTING',
      { haltedReason: null, stageBeforeHalt: null },
      tx,
    );
    if (!moved) return false;
    if (settles) await this.endings.onEnded(collaboration.id, tx);
    return true;
  }

  // 운영 확인이 커밋된 뒤: 자동 확인 작업을 지우고 크리에이터에게 "납품이 확인됐어요."(이름 없이)를 보낸다. 운영 모듈은 알림을 보내지 않아
  // 이 서비스가 맡는다(설계 4.5). 돈이 있는 오퍼의 정산 작업 재등록은 ops가 rescheduleCounting으로 한다.
  afterOperatorConfirmed(collaborationId: string): Promise<void> {
    return this.afterConfirmed(collaborationId, 'OPERATOR');
  }

  // 운영 재개(설계 4.3.1 ③)의 트랜잭션 부분: 대기 행이면 확인 기한을 max(원래, 지금 + 24시간)으로 늘리고 새 기한을 돌려준다.
  // 대기 행이 아니면(없음, 확인됨) null. 호출한 쪽이 협업 잠금을 잡고 있다. 커밋 뒤에 rescheduleAutoConfirm으로 작업을 새 기한에 올린다.
  async extendPendingDue(
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ before: Date; after: Date } | null> {
    const row = await this.repository.find(collaborationId, tx);
    if (!row || row.status !== 'PENDING') return null;
    const after = extendedConfirmDueAt(row.confirmDueAt, this.clock.now());
    if (after.getTime() !== row.confirmDueAt.getTime()) {
      if (!(await this.repository.extendDue(collaborationId, after, tx))) {
        return null;
      }
    }
    return { before: row.confirmDueAt, after };
  }

  // 늘린 기한에 자동 확인 작업을 다시 올린다. 멈추면서 지웠지만 지우지 못한 옛 작업이 남아 있으면 같은 키라 새 시각이 무시되므로 먼저 지운다.
  // 올리지 못하면 던진다(호출한 쪽이 경고로 알린다: 읽을 때 확인과 정산 관문이 뒷받침한다).
  async rescheduleAutoConfirm(
    collaborationId: string,
    dueAt: Date,
  ): Promise<void> {
    await this.jobs.cancel(deliveryAutoConfirmJobKey(collaborationId));
    await this.scheduleAutoConfirm(collaborationId, dueAt);
  }

  // 제출을 되돌리는 트랜잭션 안에서 행을 지운다(제출을 되돌렸는데 대기 행만 남지 않게).
  removeOnUndo(
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    return this.repository.remove(collaborationId, tx);
  }

  // POST /collaborations/:id/delivery/confirm. 맡긴 쪽(가게 오퍼의 사장님)만: 남의 협업은 404, 크리에이터는 403, 상태가 맞지 않으면 409.
  async confirmByCommissioner(
    userId: string,
    collaborationId: string,
  ): Promise<void> {
    const collaboration = UUID.test(collaborationId)
      ? await this.collaborations.findById(collaborationId)
      : null;
    const row = collaboration
      ? await this.repository.find(collaborationId)
      : null;
    const decision = decideDeliveryConfirm({ collaboration, row, userId });
    if (decision === 'not_found') {
      throw new AppError('NOT_FOUND', '협업을 찾을 수 없어요.');
    }
    if (decision === 'forbidden') {
      throw new AppError('FORBIDDEN', '맡긴 쪽만 납품을 확인할 수 있어요.');
    }
    if (decision === 'conflict') throw this.cannotConfirm();

    const outcome = await this.commitConfirmation(
      collaborationId,
      'COMMISSIONER',
    );
    // 자동 확인이 먼저 이겼거나 그사이 멈췄다면 진 쪽이다. 읽은 시점에 따라 응답이 달라지지 않게
    // 진 쪽은 항상 409다(이미 확인된 뒤의 두 번째 누름과 같다).
    if (outcome === 'lost') throw this.cannotConfirm();
    await this.afterConfirmed(collaborationId, 'COMMISSIONER');
  }

  // POST /collaborations/:id/delivery/dispute. 맡긴 쪽만, 확인 기한 안에, 한 번(설계 4.2). 남의 협업은 404, 크리에이터는 403, 나머지는 409.
  // 이의는 확인 행 PENDING → DISPUTED와 협업 COUNTING → HALTED를 한 트랜잭션에서 한다. 졌으면(다른 확인·이의가 먼저, 멈춤) 항상 409다.
  async dispute(
    userId: string,
    collaborationId: string,
    input: { reason: DeliveryDisputeReason; note?: string | null },
  ): Promise<void> {
    const collaboration = UUID.test(collaborationId)
      ? await this.collaborations.findById(collaborationId)
      : null;
    const row = collaboration
      ? await this.repository.find(collaborationId)
      : null;
    const now = this.clock.now();
    const decision = decideDeliveryDispute({
      collaboration,
      row,
      userId,
      now,
    });
    if (decision === 'not_found') {
      throw new AppError('NOT_FOUND', '협업을 찾을 수 없어요.');
    }
    if (decision === 'forbidden') {
      throw new AppError('FORBIDDEN', '맡긴 쪽만 납품에 이의할 수 있어요.');
    }
    if (decision === 'conflict') {
      // 기한이 지난 대기를 이의 대신 자동 확인으로 푼다(읽을 때 확인과 같은 길, 설계 4.3.1 ②). 응답은 그대로 409다.
      if (
        collaboration &&
        row &&
        isOverduePending(row, collaboration.stage, now)
      ) {
        await this.settleOverdueOnRead([collaborationId]);
      }
      throw this.cannotDispute();
    }

    const halted = await this.commitDispute(collaborationId, {
      reason: input.reason,
      note: input.note?.trim() || null,
    });
    if (halted === 'lost') throw this.cannotDispute();
    await this.afterDisputed(halted, input.reason);
  }

  // 협업을 읽을 때(상세·목록) 먼저 부르는 자가 복구(설계 4.3.1 ②): 집계 중(COUNTING)이고 확인 기한이 지난 대기 행을
  // 자동 확인 작업과 같은 autoConfirm으로 그 자리에서 푼다. 자동 확인 작업이 빠졌거나 실패해도 협업이 COUNTING에 남지 않게 한다.
  // 멈춘 협업은 건드리지 않는다. 행은 협업 id 전체에 한 번의 질의로 읽고(N+1 없음), 조건부 갱신이라 몇 번 불려도 결과가 같다.
  // 확인한 협업 id를 돌려줘 호출한 쪽이 다시 읽게 한다. 한 협업의 확인이 실패해도 읽기를 막지 않고 로그만 남긴다.
  async settleOverdueOnRead(collaborationIds: string[]): Promise<string[]> {
    if (collaborationIds.length === 0) return [];
    const now = this.clock.now();
    const due = await this.repository.listPendingDue(collaborationIds, now);
    const settled: string[] = [];
    for (const row of due) {
      if (!isOverduePending(row, row.stage, now)) continue;
      try {
        if ((await this.autoConfirm(row.collaborationId)) === 'confirmed') {
          settled.push(row.collaborationId);
        }
      } catch (error) {
        this.logger.warn(
          `읽을 때 납품 확인을 하지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
    return settled;
  }

  // 정산 관문(설계 4.3): 돈을 옮기는 정산 작업이 장부 줄을 만들기 전에 부른다. 'proceed'일 때만 돈을 옮겨도 된다.
  // - 확인 행 없음(배포 전에 제출한 협업, 스위치를 껐을 때)과 CONFIRMED는 'proceed'.
  // - 기한이 지난 PENDING은 이 자리에서 autoConfirm(자동 확인 작업과 같은 메서드, AUTO)으로 풀고 행을 다시 읽어 판정한다:
  //   자동 확인 작업이 빠졌거나 실패해도 돈이 묶이지 않고, 사장님 확인과 겹쳐 졌어도(행이 이미 CONFIRMED) 'proceed'다.
  // - 기한 전 PENDING은 던진다: 큐가 다시 시도한다(정상 흐름에서는 생기지 않는다. 48시간 < 7일, 운영 재개의 기한 연장 뒤에는
  //   정산 작업을 새 기한 이후로 올린다). 마지막 시도에서도 던지게 되면 운영자에게 알린다(작업이 끝나면 돈은 보관에 남는다).
  // - DISPUTED는 'blocked'다: 호출한 쪽은 돈을 옮기지 않고 작업을 조용히 끝낸다(멈춘 협업을 단계가 걸러내는 것과 같다).
  //   이의가 걸리면 협업이 같은 트랜잭션에서 HALTED가 되어 보통 이 줄에 오지 않지만, 운영 재개 등으로 단계가 COUNTING으로 돌아와도
  //   이의 행은 resolve-delivery만 풀 수 있으므로 돈이 나가지 않게 여기서 한 번 더 막는다.
  // 판정이 'proceed'면 돈을 옮기는 트랜잭션 전에 한 번만 읽어도 된다: 행은 CONFIRMED → 다른 상태로 돌아가지 않고, 확인 행은
  // 링크 제출 때만 만들어지므로 행 없음 → 있음으로 바뀌지도 않는다(상태가 한쪽으로만 간다).
  // 운영 명령(resume-settlement, force-payout, force-refund)은 이 관문을 지나지 않는다: 운영자의 명시적 결정이다(설계 4.4).
  async assertDeliveryConfirmed(
    collaborationId: string,
    context?: JobRunContext,
  ): Promise<'proceed' | 'blocked'> {
    let row = await this.repository.find(collaborationId);
    let gate = deliveryGateOf(row, this.clock.now());
    if (gate === 'auto_confirm') {
      await this.autoConfirm(collaborationId);
      // 사장님 확인이 먼저 이겼다면 CONFIRMED, 이의가 먼저였다면 DISPUTED다. 다시 읽은 행으로만 판정한다.
      row = await this.repository.find(collaborationId);
      gate = deliveryGateOf(row, this.clock.now());
    }
    if (gate === 'proceed') return 'proceed';
    if (gate === 'blocked') {
      this.logger.warn(
        `납품 이의가 걸린 협업은 정산하지 않아요: ${collaborationId}`,
      );
      return 'blocked';
    }
    // 'wait', 또는 자동 확인이 졌는데도 아직 PENDING(협업이 집계 중이 아니게 된 경우): 던져서 큐가 다시 시도하게 한다.
    if (context?.finalAttempt) {
      await this.alertGateStuck(collaborationId, row?.confirmDueAt ?? null);
    }
    throw new Error('납품 확인이 끝나지 않아 아직 정산할 수 없어요.');
  }

  // 확인 행의 관문 판정만 읽는다(자동 확인도 알림도 하지 않는다). 계산을 만들거나 확정하는 다른 길(캡처 증빙, 운영 확정)이
  // 정산 관문과 같은 기준으로 "아직 아니다"를 가릴 때 쓴다. tx를 주면 호출한 쪽의 트랜잭션(협업 잠금 아래)에서 읽는다.
  async gateOf(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<{ gate: DeliveryGate; confirmDueAt: Date | null }> {
    const row = await this.repository.find(collaborationId, tx);
    return {
      gate: deliveryGateOf(row, this.clock.now()),
      confirmDueAt: row?.confirmDueAt ?? null,
    };
  }

  // 정산 관문이 마지막 시도까지 풀리지 않았다. 돈은 보관에 그대로 있으므로 운영자가 확인할 수 있게만 알린다(실패해도 던지지 않는다).
  private async alertGateStuck(
    collaborationId: string,
    dueAt: Date | null,
  ): Promise<void> {
    try {
      await this.operatorAlert.alert({
        subject:
          '[Cora] 납품 확인이 끝나지 않아 정산이 멈췄어요. 확인해 주세요.',
        body: [
          `협업 ID: ${collaborationId}`,
          `확인 기한: ${dueAt ? dueAt.toISOString() : '알 수 없음'}`,
          '기한이 지나면 자동 확인되지만 정산 작업은 시도를 다 썼어요. 돈은 보관에 있어요. 급하면 force-payout으로 끝낼 수 있어요.',
        ].join('\n'),
      });
    } catch (error) {
      this.logger.error(
        `운영자 알림을 보내지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // delivery-auto-confirm 작업과 정산 관문·읽을 때 확인이 부르는 같은 길(confirmed_by = AUTO).
  // 확인 기한이 지난 대기 행이고 협업이 집계 중일 때만 한다. 이미 확인했거나 이의가 걸렸거나 멈췄으면 아무 일도 하지 않는다(몇 번 불려도 결과가 같다).
  // 기한 전에 불리면(운영 재개가 기한을 늘렸는데 옛 작업이 남은 경우) 하지 않는다: 사장님이 이의할 기회를 잃지 않게.
  async autoConfirm(collaborationId: string): Promise<'confirmed' | 'skipped'> {
    const row = await this.repository.find(collaborationId);
    if (!row || !isDeliveryOverdue(row, this.clock.now())) return 'skipped';
    const outcome = await this.commitConfirmation(
      collaborationId,
      'AUTO',
      this.clock.now(),
    );
    if (outcome !== 'confirmed') return 'skipped';
    await this.afterConfirmed(collaborationId, 'AUTO');
    return 'confirmed';
  }

  // 커밋 부분. 협업(오퍼 → 협업)을 먼저 잠그고, 집계 중(COUNTING)인 가게 오퍼의 대기 행을 조건부로 확인으로 바꾼다.
  // 제공 혜택만이면 같은 트랜잭션에서 COUNTING → SETTLED + 보관함 줄을 만든다(낼 돈이 없어 장부는 건드리지 않는다).
  // 졌거나(다른 확인이 먼저, 이의, 멈춤) 되돌렸으면 'lost'다. dueBy를 주면 그 시각 이후에 기한이 끝난 행만 확인한다.
  private commitConfirmation(
    collaborationId: string,
    by: SettlementConfirmer,
    dueBy?: Date,
  ): Promise<'confirmed' | 'lost'> {
    return this.settlements.transaction<'confirmed', 'lost'>(
      async (tx, rollback) => {
        if (!(await this.settlements.lockCollaboration(collaborationId, tx))) {
          return rollback('lost');
        }
        const collaboration = await this.collaborations.findById(
          collaborationId,
          tx,
        );
        if (
          !collaboration ||
          collaboration.kind !== 'STORE_OFFER' ||
          collaboration.stage !== 'COUNTING'
        ) {
          return rollback('lost');
        }
        // 자동 확인은 잠근 뒤 기한을 다시 본다: 읽은 뒤에 운영 재개가 기한을 늘렸을 수 있다.
        if (dueBy) {
          const row = await this.repository.find(collaborationId, tx);
          if (!row || !isDeliveryOverdue(row, dueBy)) return rollback('lost');
        }
        const now = this.clock.now();
        if (
          !(await this.repository.confirmPending(collaborationId, by, now, tx))
        ) {
          return rollback('lost');
        }
        if (settlesOnDeliveryConfirm(collaboration.settlementMethod)) {
          const settled = await this.collaborations.advance(
            collaborationId,
            'COUNTING',
            'SETTLED',
            {},
            tx,
          );
          if (!settled) return rollback('lost');
          await this.endings.onEnded(collaborationId, tx);
        }
        return 'confirmed';
      },
    );
  }

  // 커밋 뒤: 자동 확인 작업을 지우고 크리에이터에게 알린다. 둘 다 이미 저장된 확인을 되돌리지 않는다(실패는 로그만).
  // 지우지 못한 작업은 처리기가 확인 행을 보고 아무 일도 하지 않는다.
  private async afterConfirmed(
    collaborationId: string,
    by: SettlementConfirmer,
  ): Promise<void> {
    try {
      await this.jobs.cancel(deliveryAutoConfirmJobKey(collaborationId));
    } catch (error) {
      this.logger.warn(
        `납품 자동 확인 작업을 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    await this.notifyConfirmed(collaborationId, by);
    await this.settleStrandedMoney(collaborationId);
  }

  // 돈이 있는 오퍼는 측정이 끝난 뒤(countingEndsAt 이하)에 확인이 이뤄지면 그 정산 작업을 다시 올린다(검토 판정 H).
  // 기한 전·이의 상태에서 돈 정산 작업이 이미 돌았다면 관문이 던져 시도를 다 쓰고 끝났거나(기한 전) 조용히 끝났을 수 있다(이의).
  // 그러면 확인이 났는데도 정산을 돌릴 작업이 없어 돈이 COUNTING에 묶인다. 같은 작업 키라 대기·재시도 중인 작업이 있으면 그대로이고
  // (몇 번 불려도 한 번), 아직 측정 중이면 원래 정산 시각의 작업이 돈다(올리지 않는다). 실패는 로그만 남긴다:
  // 이미 저장된 확인은 되돌리지 않고, 지급은 운영 force-payout으로 끝낼 수 있다.
  private async settleStrandedMoney(collaborationId: string): Promise<void> {
    try {
      const collaboration = await this.collaborations.findById(collaborationId);
      const now = this.clock.now();
      if (
        !collaboration ||
        collaboration.kind !== 'STORE_OFFER' ||
        collaboration.stage !== 'COUNTING' ||
        settlesOnDeliveryConfirm(collaboration.settlementMethod) ||
        !collaboration.countingEndsAt ||
        collaboration.countingEndsAt.getTime() > now.getTime()
      ) {
        return;
      }
      await this.jobs.schedule(
        'settle',
        { collaborationId },
        now,
        settleJobKey(collaborationId),
      );
    } catch (error) {
      this.logger.warn(
        `납품 확인 뒤 정산 작업을 다시 올리지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 크리에이터에게 "{가게 이름}이 납품을 확인했어요." 자동 확인이면 이름 없이 "납품이 확인됐어요."
  private async notifyConfirmed(
    collaborationId: string,
    by: SettlementConfirmer,
  ): Promise<void> {
    try {
      const collaboration = await this.collaborations.findById(collaborationId);
      if (!collaboration) return;
      const actor =
        by === 'COMMISSIONER'
          ? await this.storeActor(collaboration)
          : undefined;
      await this.notifications.notify({
        userId: collaboration.creatorId,
        role: 'CREATOR',
        kind: 'DELIVERY_CONFIRMED',
        actor,
        target: { kind: 'COLLABORATION', id: collaboration.id },
        dedupeKey: `delivery-confirmed:${collaboration.id}`,
      });
    } catch (error) {
      this.logger.warn(
        `납품 확인 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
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

  // 커밋 부분. 협업(오퍼 → 협업)을 먼저 잠그고, 집계 중인 가게 오퍼의 대기 행을 기한 안에서 조건부로 이의로 바꾸며
  // 같은 트랜잭션에서 협업을 멈춘다(이 멈춤은 확인 행 DISPUTED와 따로 있을 수 없다). 졌으면 'lost'.
  // 돌려주는 협업은 멈춘 뒤의 행이다(멈춘 시각 updatedAt이 알림 키에 쓰인다).
  private commitDispute(
    collaborationId: string,
    input: { reason: DeliveryDisputeReason; note: string | null },
  ): Promise<Collaboration | 'lost'> {
    return this.settlements.transaction<Collaboration, 'lost'>(
      async (tx, rollback) => {
        if (!(await this.settlements.lockCollaboration(collaborationId, tx))) {
          return rollback('lost');
        }
        const collaboration = await this.collaborations.findById(
          collaborationId,
          tx,
        );
        if (
          !collaboration ||
          collaboration.kind !== 'STORE_OFFER' ||
          collaboration.stage !== 'COUNTING'
        ) {
          return rollback('lost');
        }
        // 잠근 뒤 기한을 다시 본다: 기한이 지난 대기는 자동 확인의 몫이다.
        const row = await this.repository.find(collaborationId, tx);
        const now = this.clock.now();
        if (!row || row.confirmDueAt.getTime() <= now.getTime()) {
          return rollback('lost');
        }
        if (
          !(await this.repository.disputePending(
            collaborationId,
            { ...input, at: now },
            tx,
          ))
        ) {
          return rollback('lost');
        }
        const halted = await this.collaborations.advance(
          collaborationId,
          'COUNTING',
          'HALTED',
          {
            stageBeforeHalt: 'COUNTING',
            haltedReason: DELIVERY_DISPUTED_HALT_REASON,
          },
          tx,
        );
        if (!halted) return rollback('lost');
        const fresh = await this.collaborations.findById(collaborationId, tx);
        if (!fresh) return rollback('lost');
        return fresh;
      },
    );
  }

  // 이의가 커밋된 뒤: 남은 작업을 지우고(자동 확인 작업 포함), 운영자에게 메일을 보내고, 양쪽에 멈춤 알림을 보낸다.
  // 모두 이미 저장된 이의와 멈춤을 되돌리지 않는다(실패는 로그만, 작업을 지우지 못한 것은 메일에 적는다).
  // 지우지 못한 작업은 처리기가 단계(HALTED)와 행 상태(DISPUTED)를 보고 아무 일도 하지 않는다.
  private async afterDisputed(
    collaboration: Collaboration,
    reason: DeliveryDisputeReason,
  ): Promise<void> {
    const failures: string[] = [];
    try {
      for (const key of haltJobKeys(collaboration.id)) {
        await this.jobs.cancel(key);
      }
    } catch (error) {
      failures.push(`작업 취소 실패: ${collaboration.id}`);
      this.logger.error(
        `납품 이의로 멈춘 협업의 작업을 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    // 메일 서버가 느려도 응답이 늦어지지 않게 기다리지 않는다(신고 접수와 같다). 호출은 이 요청 안에서 시작되고 실패는 로그로 남긴다.
    void (async () => {
      try {
        await this.operatorAlert.alert({
          subject: '[Cora] 납품 이의 · 협업 멈춤',
          body: [
            `협업 ID: ${collaboration.id}`,
            `이의 사유: ${reason}`,
            '사장님이 납품에 이의를 제기해 협업이 멈췄어요. 운영 명령 resolve-delivery로 확인해 주세요.',
            ...failures,
          ].join('\n'),
        });
      } catch (error) {
        this.logger.error(
          `운영자 알림을 보내지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    })();
    await this.notifyHalted(collaboration);
  }

  // 양쪽에 기존 멈춤 알림("협업이 잠시 멈췄어요…")을 보낸다. 멈춘 시각이 들어간 키라 풀었다가 다시 멈춰도 새로 간다.
  private async notifyHalted(collaboration: Collaboration): Promise<void> {
    const target = { kind: 'COLLABORATION', id: collaboration.id } as const;
    const dedupeKey = haltedNoticeKey(
      collaboration.id,
      collaboration.updatedAt,
    );
    const sides = [
      { userId: collaboration.commissionerId, role: 'STORE' },
      { userId: collaboration.creatorId, role: 'CREATOR' },
    ] as const;
    for (const side of sides) {
      try {
        await this.notifications.notify({
          ...side,
          kind: 'COLLABORATION_HALTED',
          target,
          dedupeKey,
        });
      } catch (error) {
        this.logger.warn(
          `협업 멈춤 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
  }

  private cannotConfirm(): AppError {
    return new AppError('CONFLICT', '지금은 납품을 확인할 수 없어요.');
  }

  private cannotDispute(): AppError {
    return new AppError('CONFLICT', '지금은 납품에 이의할 수 없어요.');
  }
}
