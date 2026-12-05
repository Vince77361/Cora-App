import { Module, OnModuleInit } from '@nestjs/common';
import { ApplicationsModule } from '../applications/applications.module';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { InstagramModule } from '../../matching/instagram/instagram.module';
import { SnsMetricsModule } from '../../matching/sns-metrics';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { JobsModule } from '../../core/jobs/jobs.module';
import { KeepModule } from '../keep/keep.module';
import { NotificationsModule } from '../../core/notifications/notifications.module';
import { StoresModule } from '../../accounts/stores/stores.module';
import { UsersModule } from '../../accounts/users/users.module';
import { VisibilityModule } from '../../accounts/visibility/visibility.module';
import { DeclineNoticeHandler } from './jobs/decline-notice.handler';
import { OfferResponseExpiryHandler } from './jobs/offer-response-expiry.handler';
import { PaymentDueExpiryHandler } from './jobs/payment-due-expiry.handler';
import { OffersDeletionParticipant } from './offers-deletion.participant';
import { OfferVersionsRepository } from './offer-versions.repository';
import { OffersController } from './offers.controller';
import { OffersRepository } from './offers.repository';
import { OffersService } from './offers.service';
import { ProposalsController } from './proposals.controller';
import { ProposalsService } from './proposals.service';

@Module({
  imports: [
    KeepModule,
    NotificationsModule,
    JobsModule,
    UsersModule,
    StoresModule,
    CreatorsModule,
    ApplicationsModule,
    CollaborationsModule,
    ConversationsModule,
    InstagramModule,
    // 틱톡·스레드 수락 조건이 연결 현황을 읽는다(barrel로만 가져온다).
    SnsMetricsModule,
    VisibilityModule,
  ],
  // OffersController가 먼저다: offers/sent·offers/received가 offers/:id보다 앞서 등록돼야 한다.
  controllers: [OffersController, ProposalsController],
  providers: [
    // 탈퇴 참여자는 아무도 주입하지 않는다. 탈퇴 모듈이 @DeletionParticipant()로 찾아 쓴다.
    OffersDeletionParticipant,
    OffersService,
    ProposalsService,
    OffersRepository,
    OfferVersionsRepository,
    DeclineNoticeHandler,
    PaymentDueExpiryHandler,
    OfferResponseExpiryHandler,
  ],
  // 3번 계획(결제)이 오퍼 상태를 읽고 바꿀 때 쓴다.
  exports: [OffersService],
})
export class OffersModule implements OnModuleInit {
  constructor(
    private readonly registry: JobHandlerRegistry,
    private readonly declineNotice: DeclineNoticeHandler,
    private readonly paymentDueExpiry: PaymentDueExpiryHandler,
    private readonly offerResponseExpiry: OfferResponseExpiryHandler,
  ) {}

  // 오퍼가 맡은 작업의 처리기를 작업 큐의 표에 올린다(jobs 모듈은 기능 모듈을 모른다).
  onModuleInit(): void {
    this.registry.register('decline-notice', (p) => this.declineNotice.run(p));
    this.registry.register('payment-due-expiry', (p) =>
      this.paymentDueExpiry.run(p),
    );
    this.registry.register('offer-response-expiry', (p) =>
      this.offerResponseExpiry.run(p),
    );
  }
}
