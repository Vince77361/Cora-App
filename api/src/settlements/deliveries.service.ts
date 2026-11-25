import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Collaboration, Prisma, SettlementConfirmer } from '@prisma/client';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { Clock } from '../common/clock';
import { AppError } from '../common/errors/app-error';
import { CollaborationEndingsService } from '../keep/collaboration-endings.service';
import { JobScheduler } from '../jobs/job-scheduler';
import { NotificationsService } from '../notifications/notifications.service';
import { StoresService } from '../stores/stores.service';
import { DeliveriesRepository } from './deliveries.repository';
import {
  decideDeliveryConfirm,
  deliveryConfirmDueAt,
  isDeliveryOverdue,
  requestsDeliveryConfirmation,
  settlesOnDeliveryConfirm,
} from './delivery-rules';
import { deliveryAutoConfirmJobKey } from './job-keys';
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
    if (outcome === 'confirmed') {
      await this.afterConfirmed(collaborationId, 'COMMISSIONER');
      return;
    }
    // 자동 확인이 먼저 이겼다면 원하던 결과이니 성공으로 둔다. 그 밖(멈춤 등)이면 409다.
    const after = await this.repository.find(collaborationId);
    if (after?.status !== 'CONFIRMED') throw this.cannotConfirm();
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

  private cannotConfirm(): AppError {
    return new AppError('CONFLICT', '지금은 납품을 확인할 수 없어요.');
  }
}
