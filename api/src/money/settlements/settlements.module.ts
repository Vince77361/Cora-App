import { Module, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CollaborationsModule } from '../../collab/collaborations/collaborations.module';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { InstagramModule } from '../../matching/instagram/instagram.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { Clock } from '../../core/common/clock';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { JobScheduler } from '../../core/jobs/job-scheduler';
import { JobsModule, workerEnabled } from '../../core/jobs/jobs.module';
import { KeepModule } from '../../collab/keep/keep.module';
import { LedgerModule } from '../ledger/ledger.module';
import { NotificationsModule } from '../../core/notifications/notifications.module';
import { PaymentsModule } from '../payments/payments.module';
import { PayoutAccountsModule } from '../payout-accounts/payout-accounts.module';
import { SnsMetricsModule } from '../../matching/sns-metrics';
import { StoresModule } from '../../accounts/stores/stores.module';
import { TrackingLinksModule } from '../../collab/tracking-links';
import { UploadsModule } from '../../core/uploads/uploads.module';
import { UsersModule } from '../../accounts/users/users.module';
import { DeliveryAutoConfirmHandler } from './jobs/delivery-auto-confirm.handler';
import { EvidenceMissingHaltHandler } from './jobs/evidence-missing-halt.handler';
import { PayoutSendHandler } from './jobs/payout-send.handler';
import { RefundUnsubmittedHandler } from './jobs/refund-unsubmitted.handler';
import { SettleHandler } from './jobs/settle.handler';
import { SettlementAutoConfirmHandler } from './jobs/settlement-auto-confirm.handler';
import { SubmitReminderHandler } from './jobs/submit-reminder.handler';
import { ViewSnapshotHandler } from './jobs/view-snapshot.handler';
import { DeadlinesService } from './deadlines.service';
import { DeliveriesRepository } from './deliveries.repository';
import { DeliveriesService } from './deliveries.service';
import { PayoutsDeletionParticipant } from './payouts-deletion.participant';
import { PayoutsService } from './payouts.service';
import { RefundsService } from './refunds.service';
import { RetentionPurgeService } from './retention-purge.service';
import { SettlementFinishService } from './settlement-finish.service';
import { SettlementsRepository } from './settlements.repository';
import { SettlementsService } from './settlements.service';
import { SubmissionsService } from './submissions.service';
import { ViewReportService } from './view-report.service';

// 정산 확정 30일 뒤 수치 정리는 매일 한국 시간 05:00. 조회수 읽기(SNS 지표)가 새벽 4~5시에 끝난 뒤라 겹치지 않는다.
const RETENTION_PURGE_HOUR_KST = 5;
const RETENTION_PURGE_KEY = 'retention-purge-daily';

// 링크 제출, 조회수 집계, 정산, 지급, 환급. 이 모듈의 작업 처리기는 여기서 작업 큐의 표에 올린다.
// 링크 제출의 컨트롤러는 협업 모델을 돌려줘야 해서 협업 조회·취소 모듈(CollaborationsApiModule)에 있다.
@Module({
  imports: [
    KeepModule,
    CollaborationsModule,
    JobsModule,
    NotificationsModule,
    IntegrationsModule,
    InstagramModule,
    SnsMetricsModule,
    CreatorsModule,
    UsersModule,
    LedgerModule,
    PaymentsModule,
    PayoutAccountsModule,
    StoresModule,
    TrackingLinksModule,
    UploadsModule,
  ],
  providers: [
    // 탈퇴 참여자는 아무도 주입하지 않는다. 탈퇴 모듈이 @DeletionParticipant()로 찾아 쓴다.
    PayoutsDeletionParticipant,
    SettlementsRepository,
    SettlementsService,
    SettlementFinishService,
    RetentionPurgeService,
    ViewReportService,
    SubmissionsService,
    PayoutsService,
    RefundsService,
    DeadlinesService,
    DeliveriesRepository,
    DeliveriesService,
    ViewSnapshotHandler,
    SettleHandler,
    SettlementAutoConfirmHandler,
    DeliveryAutoConfirmHandler,
    EvidenceMissingHaltHandler,
    PayoutSendHandler,
    RefundUnsubmittedHandler,
    SubmitReminderHandler,
  ],
  // 협업 조회·취소 모듈이 읽기 모델(조회수·정산·지급)을 모으고, 환급을 요청하고, 링크 제출을 받을 때 쓴다.
  // 운영 명령(ops)은 정산·지급·환급을 다시 보내거나 운영자 몫으로 커밋할 때 쓴다.
  // DeliveriesService는 납품 확인 API(협업 조회·취소 모듈), 읽을 때 확인(5b)과 운영 명령(7)이 쓴다.
  exports: [
    SettlementsService,
    SettlementsRepository,
    ViewReportService,
    RefundsService,
    PayoutsService,
    SubmissionsService,
    DeliveriesService,
  ],
})
export class SettlementsModule implements OnModuleInit, OnApplicationBootstrap {
  constructor(
    private readonly registry: JobHandlerRegistry,
    private readonly viewSnapshot: ViewSnapshotHandler,
    private readonly settle: SettleHandler,
    private readonly autoConfirm: SettlementAutoConfirmHandler,
    private readonly deliveryAutoConfirm: DeliveryAutoConfirmHandler,
    private readonly evidenceHalt: EvidenceMissingHaltHandler,
    private readonly payoutSend: PayoutSendHandler,
    private readonly refundUnsubmitted: RefundUnsubmittedHandler,
    private readonly submitReminder: SubmitReminderHandler,
    private readonly scheduler: JobScheduler,
    private readonly config: ConfigService,
    private readonly retentionPurge: RetentionPurgeService,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.registry.register('view-snapshot', (p, context) =>
      this.viewSnapshot.run(p, context),
    );
    this.registry.register('settle', (p, context) =>
      this.settle.run(p, context),
    );
    this.registry.register('settlement-auto-confirm', (p, context) =>
      this.autoConfirm.run(p, context),
    );
    this.registry.register('delivery-auto-confirm', (p) =>
      this.deliveryAutoConfirm.run(p),
    );
    this.registry.register('evidence-missing-halt', (p) =>
      this.evidenceHalt.run(p),
    );
    this.registry.register('payout-send', (p) => this.payoutSend.run(p));
    this.registry.register('refund-unsubmitted', (p, context) =>
      this.refundUnsubmitted.run(p, context),
    );
    this.registry.register('submit-reminder', (p) =>
      this.submitReminder.run(p),
    );
    this.registry.register('retention-purge', async () => {
      await this.retentionPurge.run(this.clock.now());
    });
  }

  // 모든 모듈의 처리기 등록이 끝난 뒤에 반복 작업을 올린다. 같은 jobKey라 서버를 켤 때마다 불러도 하나다.
  // 작업자가 꺼진 프로세스(운영 명령)는 작업을 실행하지 않으므로 올리지도 않는다: 큐(Redis)에 닿을 필요가 없게.
  async onApplicationBootstrap(): Promise<void> {
    if (
      !workerEnabled(
        this.config.get<string>('JOBS_WORKER'),
        process.env.JOBS_WORKER,
      )
    ) {
      return;
    }
    await this.scheduler.repeatDaily('retention-purge', {
      hourKst: RETENTION_PURGE_HOUR_KST,
      jobKey: RETENTION_PURGE_KEY,
    });
  }
}
