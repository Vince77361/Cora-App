import { Module, OnModuleInit } from '@nestjs/common';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { JobsModule } from '../../core/jobs/jobs.module';
import { KeepModule } from '../keep/keep.module';
import { LedgerModule } from '../../money/ledger/ledger.module';
import { NotificationsModule } from '../../core/notifications/notifications.module';
import { OffersModule } from '../offers/offers.module';
import { PaymentsModule } from '../../money/payments/payments.module';
import { PayoutAccountsModule } from '../../money/payout-accounts/payout-accounts.module';
import { SettlementsModule } from '../../money/settlements/settlements.module';
import { TrackingLinksModule } from '../tracking-links';
import { StoresModule } from '../../accounts/stores/stores.module';
import { DeliveryController } from './delivery.controller';
import { CancelRequestsRepository } from './cancel-requests.repository';
import { CollaborationsController } from './collaborations.controller';
import { CollaborationsModule } from './collaborations.module';
import { CollaborationsService } from './collaborations.service';
import { CancelRefundHandler } from './jobs/cancel-refund.handler';
import { CancelRequestExpiryHandler } from './jobs/cancel-request-expiry.handler';
import { StoreResultController } from './store-result.controller';
import { StoreResultService } from './store-result.service';
import { SubmissionsController } from './submissions.controller';
import { ViewReportController } from './view-report.controller';

// 협업을 읽고 결제 뒤에 그만두는 API. 결제·정산·장부·계좌·알림 모듈을 모두 쓰므로 그 모듈들이 import하는
// 기본 CollaborationsModule과 따로 둔다(원장 판단 R10): 이 모듈은 아무도 import하지 않아 순환이 없다.
@Module({
  imports: [
    KeepModule,
    CollaborationsModule,
    SettlementsModule,
    PaymentsModule,
    LedgerModule,
    PayoutAccountsModule,
    NotificationsModule,
    JobsModule,
    OffersModule,
    StoresModule,
    CreatorsModule,
    IntegrationsModule,
    TrackingLinksModule,
  ],
  controllers: [
    CollaborationsController,
    SubmissionsController,
    DeliveryController,
    StoreResultController,
    ViewReportController,
  ],
  providers: [
    CollaborationsService,
    StoreResultService,
    CancelRequestsRepository,
    CancelRequestExpiryHandler,
    CancelRefundHandler,
  ],
})
export class CollaborationsApiModule implements OnModuleInit {
  constructor(
    private readonly registry: JobHandlerRegistry,
    private readonly cancelRequestExpiry: CancelRequestExpiryHandler,
    private readonly cancelRefund: CancelRefundHandler,
  ) {}

  // 취소 요청 만료, 취소 환급 재시도 작업의 처리기를 작업 큐의 표에 올린다(jobs 모듈은 기능 모듈을 모른다).
  onModuleInit(): void {
    this.registry.register('cancel-request-expiry', (p) =>
      this.cancelRequestExpiry.run(p),
    );
    this.registry.register('cancel-refund', (p, context) =>
      this.cancelRefund.run(p, context),
    );
  }
}
