import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { DELETED_USER_NAME } from '../../core/account-deletion/deleted-user-label';
import { Clock } from '../../core/common/clock';
import {
  PHOTOS_BUCKET,
  StoragePort,
} from '../../core/integrations/storage/storage.port';
import { CreatorsRepository } from './creators.repository';

// 크리에이터 프로필의 이름을 `탈퇴한 사용자`로 바꾸고 사진·소개·채널 정보를 지운다. 행은 남아 상대 화면이 이름·기본 그림 자리를 보인다.
// 대표 게시물(order 50)이 끝난 뒤에, 알림에 이름이 들어가는 오퍼 정리(order 10) 뒤에 돈다.
@DeletionParticipant()
@Injectable()
export class CreatorProfileDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'creator-profile';
  readonly order = 60;

  constructor(
    private readonly creators: CreatorsRepository,
    private readonly storage: StoragePort,
    private readonly clock: Clock,
  ) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  async cleanup(userId: string): Promise<void> {
    // 파일을 먼저 지우고 경로를 비운다: 중간에 실패해도 다시 돌 때 경로가 남아 있어 다시 지운다.
    const paths = await this.creators.listPhotoPaths(userId);
    if (paths.length > 0) await this.storage.remove(PHOTOS_BUCKET, paths);
    await this.creators.anonymizeForDeletion(
      userId,
      DELETED_USER_NAME,
      this.clock.now(),
    );
  }
}
