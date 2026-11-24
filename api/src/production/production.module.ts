import { Module, OnModuleInit } from '@nestjs/common';
import { BrandsModule } from '../brands/brands.module';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { ContractsModule } from '../contracts/contracts.module';
import { CreatorsModule } from '../creators/creators.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { JobHandlerRegistry } from '../jobs/job-handler-registry';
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
import { DraftBrandReminderHandler } from './jobs/draft-brand-reminder.handler';
import { DraftFileCleanupHandler } from './jobs/draft-file-cleanup.handler';
import { DraftDueReminderHandler } from './jobs/draft-due-reminder.handler';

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
    DraftDueReminderHandler,
    DraftBrandReminderHandler,
    DraftFileCleanupHandler,
  ],
  // 초안 올리기가 방향 수정 요청이 걸려 있는지 묻고(GuidesService), 운영 재개가 브랜드 반응 알림을 다시 올린다(DraftsService).
  exports: [GuidesService, DraftsService],
})
export class ProductionModule implements OnModuleInit {
  constructor(
    private readonly registry: JobHandlerRegistry,
    private readonly dueReminder: DraftDueReminderHandler,
    private readonly brandReminder: DraftBrandReminderHandler,
    private readonly fileCleanup: DraftFileCleanupHandler,
  ) {}

  // 작업 처리기는 이 모듈이 맡는다(같은 이름을 두 곳이 맡으면 시작할 때 드러난다).
  onModuleInit(): void {
    this.registry.register('draft-due-reminder', (p) =>
      this.dueReminder.run(p),
    );
    this.registry.register('draft-brand-reminder', (p) =>
      this.brandReminder.run(p),
    );
    this.registry.register('draft-file-cleanup', (p) =>
      this.fileCleanup.run(p),
    );
  }
}
