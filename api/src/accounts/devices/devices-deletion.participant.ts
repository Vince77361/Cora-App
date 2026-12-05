import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { DevicesRepository } from './devices.repository';

// 탈퇴한 사용자의 기기로 푸시가 나가지 않도록 토큰을 모두 지운다. 막는 사유는 없다.
// 행이 알림 참여자(order 40)와 얽히지 않아 순서는 그 앞(35)에 둔다: 알림을 지우는 사이에 새 푸시가 나가지 않게.
@DeletionParticipant()
@Injectable()
export class DevicesDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'devices';
  readonly order = 35;

  constructor(private readonly devices: DevicesRepository) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  cleanup(userId: string): Promise<void> {
    return this.devices.deleteAllFor(userId);
  }
}
