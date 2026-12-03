import { Module } from '@nestjs/common';
import { StoresModule } from '../../accounts/stores/stores.module';
import { UsersModule } from '../../accounts/users/users.module';
import { PlaceLinksController } from './place-links.controller';
import { PlaceLinksRepository } from './place-links.repository';
import { PlaceLinksService } from './place-links.service';

// 게시글이 가리키는 장소와 광고주 가게의 연결. 게시글 가져오기와 A2 저장, 탈퇴가 서비스만 가져다 쓴다.
@Module({
  imports: [StoresModule, UsersModule],
  controllers: [PlaceLinksController],
  providers: [PlaceLinksService, PlaceLinksRepository],
  exports: [PlaceLinksService],
})
export class PlaceLinksModule {}
