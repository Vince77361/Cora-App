import { Module } from '@nestjs/common';
import { StoresModule } from '../../accounts/stores/stores.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { RedisModule } from '../../core/redis/redis.module';
import { PlaceLinksModule } from '../../matching/place-links/place-links.module';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { TrackingLinksController } from './tracking-links.controller';
import { TrackingLinksRepository } from './tracking-links.repository';
import { TrackingLinksService } from './tracking-links.service';

// 블로그 협업의 추적 링크 발급·리다이렉트·클릭 세기. 결제·정산 모듈이 이 모듈을 가져다 쓰고, 이 모듈은 둘 다 가져오지 않는다(순환 없음).
// 가게 이름·동네는 가게 서비스로, 연결된 플레이스 ID는 장소 연결 서비스로, 협업은 협업 저장소로 읽는다.
@Module({
  imports: [
    CollaborationsModule,
    StoresModule,
    PlaceLinksModule,
    RedisModule,
    IntegrationsModule,
  ],
  controllers: [TrackingLinksController],
  providers: [TrackingLinksService, TrackingLinksRepository],
  exports: [TrackingLinksService],
})
export class TrackingLinksModule {}
