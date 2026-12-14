import { Module, OnModuleInit } from '@nestjs/common';
import { CollaborationsModule } from '../../collab/collaborations/collaborations.module';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { JobsModule } from '../../core/jobs/jobs.module';
import { LedgerModule } from '../ledger/ledger.module';
import { NotificationsModule } from '../../core/notifications/notifications.module';
import { OffersModule } from '../../collab/offers/offers.module';
import { StoresModule } from '../../accounts/stores/stores.module';
import { TrackingLinksModule } from '../../collab/tracking-links';
import { UsersModule } from '../../accounts/users/users.module';
import { PaymentRecheckHandler } from './jobs/payment-recheck.handler';
import { PaymentsController } from './payments.controller';
import { PaymentsRepository } from './payments.repository';
import { PaymentsService } from './payments.service';
import { PaymentsWebhookController } from './payments.webhook.controller';

// 개발 전용 가짜 결제 경로는 PaymentsDevModule이 조건부로 붙인다.
@Module({
  imports: [
    CollaborationsModule,
    LedgerModule,
    OffersModule,
    JobsModule,
    NotificationsModule,
    IntegrationsModule,
    StoresModule,
    CreatorsModule,
    TrackingLinksModule,
    UsersModule,
  ],
  controllers: [PaymentsController, PaymentsWebhookController],
  providers: [PaymentsService, PaymentsRepository, PaymentRecheckHandler],
  // 협업·정산·가게 통계 모듈과 운영 명령이 쓴다.
  exports: [PaymentsService],
})
export class PaymentsModule implements OnModuleInit {
  constructor(
    private readonly registry: JobHandlerRegistry,
    private readonly recheck: PaymentRecheckHandler,
  ) {}

  onModuleInit(): void {
    this.registry.register('payment-recheck', (p) => this.recheck.run(p));
  }
}
