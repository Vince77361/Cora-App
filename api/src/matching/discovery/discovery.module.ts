import { Module } from '@nestjs/common';
import { ApplicationsModule } from '../../collab/applications/applications.module';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { StoresModule } from '../../accounts/stores/stores.module';
import { UsersModule } from '../../accounts/users/users.module';
import { VisibilityModule } from '../../accounts/visibility/visibility.module';
import { DiscoveryController } from './discovery.controller';
import { DiscoveryRepository } from './discovery.repository';
import { DiscoveryService } from './discovery.service';
import { StoreInterestsService } from './store-interests.service';

@Module({
  imports: [
    UsersModule,
    ApplicationsModule,
    CreatorsModule,
    StoresModule,
    VisibilityModule,
  ],
  controllers: [DiscoveryController],
  providers: [DiscoveryService, StoreInterestsService, DiscoveryRepository],
})
export class DiscoveryModule {}
