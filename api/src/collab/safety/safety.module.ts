import { Module } from '@nestjs/common';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { StoresModule } from '../../accounts/stores/stores.module';
import { UsersModule } from '../../accounts/users/users.module';
import { VisibilityModule } from '../../accounts/visibility/visibility.module';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { JobsModule } from '../../core/jobs/jobs.module';
import { NotificationsModule } from '../../core/notifications/notifications.module';
import { OffersModule } from '../offers/offers.module';
import { SettlementsModule } from '../../money/settlements/settlements.module';
import { BlocksController } from './blocks.controller';
import { FeaturedPostReportsController } from './featured-post-reports.controller';
import { ReportsController } from './reports.controller';
import { SafetyRepository } from './safety.repository';
import { SafetyService } from './safety.service';

// 차단과 신고(사용자·대화방·대표 게시물). 오퍼·대화·협업·정산·크리에이터·가게 모듈이 내보낸 서비스와 저장소만 쓰고, 이 모듈을 import하는 쪽은 운영 명령(ops)뿐이다.
// 차단을 읽는 공통 필터(VisibilityService)는 이 모듈이 아니라 VisibilityRepository가 blocks 표를 읽는다(순환을 피한다).
@Module({
  imports: [
    CollaborationsModule,
    ConversationsModule,
    CreatorsModule,
    IntegrationsModule,
    JobsModule,
    NotificationsModule,
    OffersModule,
    SettlementsModule,
    StoresModule,
    UsersModule,
    VisibilityModule,
  ],
  controllers: [
    BlocksController,
    FeaturedPostReportsController,
    ReportsController,
  ],
  providers: [SafetyService, SafetyRepository],
  exports: [SafetyService],
})
export class SafetyModule {}
