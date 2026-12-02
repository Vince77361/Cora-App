import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { UploadsModule } from '../../core/uploads/uploads.module';
import { PrinciplesModule } from '../principles/principles.module';
import { UsersModule } from '../users/users.module';
import { CreatorsController } from './creators.controller';
import { CreatorsRepository } from './creators.repository';
import { CreatorsService } from './creators.service';
import { FeaturedPostsRepository } from './featured-posts.repository';
import { FeaturedPostsService } from './featured-posts.service';

@Module({
  imports: [IntegrationsModule, PrinciplesModule, UploadsModule, UsersModule],
  controllers: [CreatorsController],
  providers: [
    CreatorsService,
    CreatorsRepository,
    FeaturedPostsService,
    FeaturedPostsRepository,
  ],
  // 지원자·오퍼 목록을 만드는 모듈은 CreatorsService만 쓴다. 인스타그램 모듈은 가져온 게시물 ID를 보려고 FeaturedPostsService를 쓴다.
  exports: [CreatorsService, FeaturedPostsService],
})
export class CreatorsModule {}
