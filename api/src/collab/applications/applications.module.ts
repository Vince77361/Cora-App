import { Module } from '@nestjs/common';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { NotificationsModule } from '../../core/notifications/notifications.module';
import { StoresModule } from '../../accounts/stores/stores.module';
import { UsersModule } from '../../accounts/users/users.module';
import { VisibilityModule } from '../../accounts/visibility/visibility.module';
import {
  ApplicationsController,
  MyApplicationsController,
} from './applications.controller';
import { ApplicationsDeletionParticipant } from './applications-deletion.participant';
import { ApplicationsRepository } from './applications.repository';
import { ApplicationsService } from './applications.service';

// CollaborationsModule은 다른 기능 모듈을 import하지 않아 순환이 없다(지원자 추천의 마친 협업 수).
// StoresModule이 이 모듈을 import하면 순환이다. 가게 상세의 내 지원 상태는 StoresRepository가 직접 읽는다.
@Module({
  imports: [
    NotificationsModule,
    StoresModule,
    CreatorsModule,
    UsersModule,
    CollaborationsModule,
    VisibilityModule,
  ],
  controllers: [ApplicationsController, MyApplicationsController],
  // 탈퇴 참여자는 아무도 주입하지 않는다. 탈퇴 모듈이 @DeletionParticipant()로 찾아 쓴다.
  providers: [
    ApplicationsService,
    ApplicationsRepository,
    ApplicationsDeletionParticipant,
  ],
  // 오퍼 모듈이 지원 상태를 바꾸고 센다.
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
