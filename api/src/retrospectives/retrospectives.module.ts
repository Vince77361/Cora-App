import { Module } from '@nestjs/common';
import { CollaborationsModule } from '../collaborations/collaborations.module';
import { KeepModule } from '../keep/keep.module';
import { RetrospectivesController } from './retrospectives.controller';
import { RetrospectivesRepository } from './retrospectives.repository';
import { RetrospectivesService } from './retrospectives.service';

// 나만 보는 회고. 협업 저장소로 당사자를 확인하고, 상대 이름과 "새 제안 만들기" 대상은 보관함 모듈의 같은 계산을 쓴다.
@Module({
  imports: [CollaborationsModule, KeepModule],
  controllers: [RetrospectivesController],
  providers: [RetrospectivesService, RetrospectivesRepository],
})
export class RetrospectivesModule {}
