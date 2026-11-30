import { Module } from '@nestjs/common';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { PrinciplesModule } from '../../accounts/principles/principles.module';
import { StoresModule } from '../../accounts/stores/stores.module';
import { UsersModule } from '../../accounts/users/users.module';
import { VisibilityModule } from '../../accounts/visibility/visibility.module';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { BidsController } from './bids.controller';
import { BidsRepository } from './bids.repository';
import { BidsService } from './bids.service';

@Module({
  imports: [
    UsersModule,
    StoresModule,
    CreatorsModule,
    PrinciplesModule,
    VisibilityModule,
    CollaborationsModule,
  ],
  controllers: [BidsController],
  providers: [BidsService, BidsRepository],
})
export class BidsModule {}
