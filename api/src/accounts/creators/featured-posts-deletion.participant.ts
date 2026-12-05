import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { Clock } from '../../core/common/clock';
import {
  PHOTOS_BUCKET,
  PORTFOLIO_BUCKET,
  StoragePort,
} from '../../core/integrations/storage/storage.port';
import { FeaturedPostsRepository } from './featured-posts.repository';

// 대표 게시물(포트폴리오·릴스)을 지운 것으로 표시하고 사진·영상 파일을 지운다.
// 게시물 행은 크리에이터 프로필·사용자 행을 가리키는 쪽이다(creator_id FK는 ON DELETE RESTRICT): 가리키는 쪽을 먼저 정리하도록
// 프로필 참여자(order 60)보다 앞에 돈다(order 50). 사용자 행은 지우지 않아 지금은 제약에 걸리지 않지만 순서를 지킨다.
@DeletionParticipant()
@Injectable()
export class FeaturedPostsDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'featured-posts';
  readonly order = 50;

  constructor(
    private readonly posts: FeaturedPostsRepository,
    private readonly storage: StoragePort,
    private readonly clock: Clock,
  ) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  async cleanup(userId: string): Promise<void> {
    const rows = await this.posts.listLive(userId);
    if (rows.length > 0) {
      const photos = new Set<string>();
      const videos = new Set<string>();
      for (const row of rows) {
        photos.add(row.mediaPath);
        if (row.thumbnailPath) photos.add(row.thumbnailPath);
        if (row.videoPath) videos.add(row.videoPath);
      }
      // 파일을 먼저 지우고 행을 표시한다: 중간에 실패해도 다시 돌 때 같은 파일을 다시 지운다(없는 경로는 무시한다).
      await this.storage.remove(PHOTOS_BUCKET, [...photos]);
      await this.storage.remove(PORTFOLIO_BUCKET, [...videos]);
    }
    await this.posts.softDeleteAll(userId, this.clock.now());
  }
}
