import { Module } from '@nestjs/common';
import { ApplicationsModule } from '../applications/applications.module';
import { CreatorsModule } from '../creators/creators.module';
import { StoresModule } from '../stores/stores.module';
import { UsersModule } from '../users/users.module';
import { VisibilityModule } from '../visibility/visibility.module';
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
