import { Module } from '@nestjs/common';
import { CreatorsModule } from '../creators/creators.module';
import { PlaceLinksModule } from '../../matching/place-links/place-links.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { UploadsModule } from '../../core/uploads/uploads.module';
import { UsersModule } from '../users/users.module';
import { VisibilityModule } from '../visibility/visibility.module';
import { StoresController } from './stores.controller';
import { StoresDeletionParticipant } from './stores-deletion.participant';
import { StoresRepository } from './stores.repository';
import { StoresService } from './stores.service';

@Module({
  imports: [
    IntegrationsModule,
    UploadsModule,
    UsersModule,
    CreatorsModule,
    VisibilityModule,
    PlaceLinksModule,
  ],
  controllers: [StoresController],
  // 탈퇴 참여자는 아무도 주입하지 않는다. 탈퇴 모듈이 @DeletionParticipant()로 찾아 쓴다.
  providers: [StoresService, StoresRepository, StoresDeletionParticipant],
  // 콘텐츠 초안, 지원, 오퍼가 내 가게와 공개 가게를 찾을 때 쓴다.
  exports: [StoresService],
})
export class StoresModule {}
