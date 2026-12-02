import { Module } from '@nestjs/common';
import { KeepModule } from '../../collab/keep/keep.module';
import { NotificationsModule } from '../../core/notifications/notifications.module';
import { InstagramModule } from '../../matching/instagram/instagram.module';
import { PayoutAccountsModule } from '../../money/payout-accounts/payout-accounts.module';
import { CreatorsModule } from '../creators/creators.module';
import { StoresModule } from '../stores/stores.module';
import { UsersModule } from '../users/users.module';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

// 계정·설정 첫 화면의 요약만 모은다. 다른 모듈은 이 모듈을 import하지 않는다(읽기 전용 모음이라 순환이 생기지 않게).
@Module({
  imports: [
    UsersModule,
    CreatorsModule,
    StoresModule,
    InstagramModule,
    PayoutAccountsModule,
    KeepModule,
    NotificationsModule,
  ],
  controllers: [SettingsController],
  providers: [SettingsService],
})
export class SettingsModule {}
