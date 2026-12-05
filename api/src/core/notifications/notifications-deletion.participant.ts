import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../account-deletion/account-deletion.participant';
import { DELETED_USER_NAME } from '../account-deletion/deleted-user-label';
import { Clock } from '../common/clock';
import { NotificationsRepository } from './notifications.repository';

// 내 알림을 지우고, 남의 알림에 들어간 내 이름·사진 사본을 `탈퇴한 사용자`와 기본 그림으로 바꾼다.
@DeletionParticipant()
@Injectable()
export class NotificationsDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'notifications';
  readonly order = 40;

  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly clock: Clock,
  ) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  async cleanup(userId: string): Promise<void> {
    await this.notifications.deleteAllFor(userId, this.clock.now());
    await this.notifications.anonymizeActor(userId, DELETED_USER_NAME);
  }
}
