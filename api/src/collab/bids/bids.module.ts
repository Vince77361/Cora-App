import { Module } from '@nestjs/common';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { PrinciplesModule } from '../../accounts/principles/principles.module';
import { StoresModule } from '../../accounts/stores/stores.module';
import { UsersModule } from '../../accounts/users/users.module';
import { VisibilityModule } from '../../accounts/visibility/visibility.module';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { OffersModule } from '../offers/offers.module';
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
    // 입찰은 오퍼다: 만들기·정리·커밋 뒤 알림은 오퍼 모듈이 내보낸 OffersService로 한다.
    OffersModule,
  ],
  controllers: [BidsController],
  providers: [BidsService, BidsRepository],
})
export class BidsModule {}
