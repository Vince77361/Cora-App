import { Module } from '@nestjs/common';
import { UsersModule } from '../../accounts/users/users.module';
import { PlaceLinksController } from './place-links.controller';
import { PlaceLinksDeletionParticipant } from './place-links-deletion.participant';
import { PlaceLinksRepository } from './place-links.repository';
import { PlaceLinksService } from './place-links.service';

// 게시글이 가리키는 장소와 광고주 가게의 연결. 가게 모듈을 import하지 않는다(가게 서비스가 이 모듈을 부른다). 게시글 가져오기와 A2 저장, 탈퇴가 서비스만 가져다 쓴다.
@Module({
  imports: [UsersModule],
  controllers: [PlaceLinksController],
  // 탈퇴 참여자는 아무도 주입하지 않는다. 탈퇴 모듈이 @DeletionParticipant()로 찾아 쓴다.
  providers: [
    PlaceLinksService,
    PlaceLinksRepository,
    PlaceLinksDeletionParticipant,
  ],
  exports: [PlaceLinksService],
})
export class PlaceLinksModule {}
