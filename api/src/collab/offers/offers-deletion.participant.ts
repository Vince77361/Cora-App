import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { OffersService } from './offers.service';

// 보낸 오퍼(입찰 포함)와 결제 전에 수락된 오퍼는 취소하고 받은 오퍼는 거절한다. 상대 화면에는 여느 종료와 같은 모습으로 보인다.
// 알림에 상대의 이름이 들어가므로 알림·프로필·가게 이름을 바꾸는 참여자보다 먼저 돈다(order 10).
@DeletionParticipant()
@Injectable()
export class OffersDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'offers';
  readonly order = 10;

  constructor(private readonly offers: OffersService) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  cleanup(userId: string): Promise<void> {
    return this.offers.endOpenForDeletedUser(userId);
  }
}
