import { Module } from '@nestjs/common';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { PrinciplesModule } from '../../accounts/principles/principles.module';
import { StoresModule } from '../../accounts/stores/stores.module';
import { UsersModule } from '../../accounts/users/users.module';
import { VisibilityModule } from '../../accounts/visibility/visibility.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { FeedController } from './feed.controller';
import { FeedRepository } from './feed.repository';
import { FeedService } from './feed.service';

// 광고주의 릴스 피드. 다른 모듈은 이 모듈을 쓰지 않는다.
@Module({
  imports: [
    IntegrationsModule,
    UsersModule,
    StoresModule,
    CreatorsModule,
    PrinciplesModule,
    VisibilityModule,
  ],
  controllers: [FeedController],
  providers: [FeedService, FeedRepository],
})
export class FeedModule {}
