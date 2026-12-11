import { Module } from '@nestjs/common';
import { ApplicationsModule } from '../../collab/applications/applications.module';
import { CollaborationsModule } from '../../collab/collaborations/collaborations.module';
import { DiscoveryModule } from '../discovery/discovery.module';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { PrinciplesModule } from '../../accounts/principles/principles.module';
import { StoresModule } from '../../accounts/stores/stores.module';
import { UsersModule } from '../../accounts/users/users.module';
import { VisibilityModule } from '../../accounts/visibility/visibility.module';
import { CardDetailsController } from './card-details.controller';
import { CardDetailsService } from './card-details.service';
import { RecommendationsController } from './recommendations.controller';
import { RecommendationsRepository } from './recommendations.repository';
import { RecommendationsService } from './recommendations.service';

@Module({
  imports: [
    UsersModule,
    ApplicationsModule,
    CreatorsModule,
    StoresModule,
    PrinciplesModule,
    VisibilityModule,
    CollaborationsModule,
    DiscoveryModule,
  ],
  controllers: [RecommendationsController, CardDetailsController],
  providers: [
    RecommendationsService,
    CardDetailsService,
    RecommendationsRepository,
  ],
})
export class RecommendationsModule {}
