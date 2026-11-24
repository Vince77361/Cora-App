import { Module } from '@nestjs/common';
import { BrandsModule } from '../brands/brands.module';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { CreatorsModule } from '../creators/creators.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { JobsModule } from '../jobs/jobs.module';
import { StoresModule } from '../stores/stores.module';
import { VisibilityModule } from '../visibility/visibility.module';
import { CollaborationEndingsService } from './collaboration-endings.service';
import { KeepContextService } from './keep-context.service';
import { KeepController } from './keep.controller';
import { KeepRepository } from './keep.repository';
import { KeepService } from './keep.service';

// 보관함. 협업이 끝나면 양쪽에 줄을 만드는 CollaborationEndingsService를 내보내고, 줄과 회고가 같이 쓰는
// 상대·다음 걸음 계산(KeepContextService)과 보관함 목록·편집·인사 글(KeepService)도 내보낸다.
// collaborations·conversations 모듈을 import하지 않는다(협업을 끝내는 모듈들이 이 모듈을 import하므로 순환이 생긴다).
// 협업·대화방은 이 모듈의 저장소가 읽기만 한다(R10).
@Module({
  imports: [
    JobsModule,
    IntegrationsModule,
    CreatorsModule,
    BrandsModule,
    StoresModule,
    CampaignsModule,
    VisibilityModule,
  ],
  controllers: [KeepController],
  providers: [
    KeepRepository,
    CollaborationEndingsService,
    KeepContextService,
    KeepService,
  ],
  // KeepService는 계정·설정이 "다시 만나고 싶은 상대 수"를 셀 때 쓴다(countFor).
  exports: [CollaborationEndingsService, KeepContextService, KeepService],
})
export class KeepModule {}
