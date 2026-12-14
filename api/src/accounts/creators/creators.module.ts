import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { UploadsModule } from '../../core/uploads/uploads.module';
import { PrinciplesModule } from '../principles/principles.module';
import { UsersModule } from '../users/users.module';
import { ChannelBindingsDeletionParticipant } from './channel-bindings-deletion.participant';
import { ChannelBindingsRepository } from './channel-bindings.repository';
import { CreatorProfileDeletionParticipant } from './creator-profile-deletion.participant';
import { CreatorsController } from './creators.controller';
import { CreatorsRepository } from './creators.repository';
import { CreatorsService } from './creators.service';
import { FeaturedPostsDeletionParticipant } from './featured-posts-deletion.participant';
import { FeaturedPostsRepository } from './featured-posts.repository';
import { FeaturedPostsService } from './featured-posts.service';

@Module({
  imports: [IntegrationsModule, PrinciplesModule, UploadsModule, UsersModule],
  controllers: [CreatorsController],
  // 탈퇴 참여자는 아무도 주입하지 않는다. 탈퇴 모듈이 @DeletionParticipant()로 찾아 쓴다.
  providers: [
    ChannelBindingsDeletionParticipant,
    CreatorProfileDeletionParticipant,
    FeaturedPostsDeletionParticipant,
    CreatorsService,
    CreatorsRepository,
    ChannelBindingsRepository,
    FeaturedPostsService,
    FeaturedPostsRepository,
  ],
  // 지원자·오퍼 목록을 만드는 모듈은 CreatorsService만 쓴다. 인스타그램 모듈은 가져온 게시물 ID를 보려고 FeaturedPostsService를 쓴다.
  exports: [CreatorsService, FeaturedPostsService],
})
export class CreatorsModule {}
