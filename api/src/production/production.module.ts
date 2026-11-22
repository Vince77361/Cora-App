import { Module } from '@nestjs/common';
import { BrandsModule } from '../brands/brands.module';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { ContractsModule } from '../contracts/contracts.module';
import { CreatorsModule } from '../creators/creators.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrinciplesModule } from '../principles/principles.module';
import {
  CollaborationDraftsController,
  DraftsController,
} from './drafts/drafts.controller';
import { DraftsRepository } from './drafts/drafts.repository';
import { DRAFT_RANDOM, DraftsService } from './drafts/drafts.service';
import { GuidesController } from './guides/guides.controller';
import { GuidesRepository } from './guides/guides.repository';
import { GuidesService } from './guides/guides.service';

// 계약된 브랜드 협업의 제작·검토. 기획 가이드가 먼저이고, 초안·회고·보관함이 이어서 이 모듈에 들어온다.
@Module({
  imports: [
    CollaborationsModule,
    ContractsModule,
    CampaignsModule,
    PrinciplesModule,
    BrandsModule,
    CreatorsModule,
    NotificationsModule,
    IntegrationsModule,
    JobsModule,
  ],
  controllers: [
    GuidesController,
    CollaborationDraftsController,
    DraftsController,
  ],
  providers: [
    GuidesService,
    GuidesRepository,
    DraftsService,
    DraftsRepository,
    { provide: DRAFT_RANDOM, useValue: Math.random },
  ],
  // 초안 올리기(Task 5)가 방향 수정 요청이 걸려 있는지 묻는다.
  exports: [GuidesService],
})
export class ProductionModule {}
