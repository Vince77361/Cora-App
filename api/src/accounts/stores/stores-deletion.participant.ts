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
import { StoresRepository } from './stores.repository';

// 가게의 공개를 내리고 사진을 지우고 이름을 `탈퇴한 사용자`로 바꾼다. 행은 남아 상대 화면이 이름·기본 그림 자리를 보인다.
// 알림에 가게 이름이 들어가는 오퍼 정리(order 10)보다 뒤에 돈다.
@DeletionParticipant()
@Injectable()
export class StoresDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'stores';
  readonly order = 60;

  constructor(
    private readonly stores: StoresRepository,
    private readonly storage: StoragePort,
    private readonly clock: Clock,
  ) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  async cleanup(userId: string): Promise<void> {
    const store = await this.stores.findForDeletion(userId);
    if (!store) return;
    // 파일을 먼저 지우고 경로를 비운다: 파일 삭제가 실패해 다시 돌 때도 경로가 남아 있어 다시 지운다(없는 경로는 무시한다).
    if (store.coverPhotoPath) {
      await this.storage.remove(PHOTOS_BUCKET, [store.coverPhotoPath]);
    }
    await this.stores.anonymizeForDeletion(
      store.id,
      DELETED_USER_NAME,
      this.clock.now(),
    );
  }
}
