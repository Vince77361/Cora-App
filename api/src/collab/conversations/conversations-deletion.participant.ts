import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { Clock } from '../../core/common/clock';
import { ConversationsRepository } from './conversations.repository';
import { ConversationsService } from './conversations.service';

// 탈퇴한 사람이 낀 방을 읽기만 되는 닫힌 방으로 바꾼다. 지우지 않는 것은 상대가 기록(채팅·계약)을 계속 볼 수 있어야 해서다.
// 상대 이름은 `탈퇴한 사용자`로 읽는 쪽에서 바꾼다. 닫는 순서는 오퍼 참여자(order 10) 뒤다: 오퍼가 끝낸 방은 이미 닫혀 있다.
@DeletionParticipant()
@Injectable()
export class ConversationsDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'conversations';
  readonly order = 30;

  constructor(
    private readonly repository: ConversationsRepository,
    private readonly conversations: ConversationsService,
    private readonly clock: Clock,
  ) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  async cleanup(userId: string): Promise<void> {
    const closed = await this.repository.closeAllForDeletedUser(
      userId,
      this.clock.now(),
    );
    // 커밋 뒤에 상대 화면에 알린다. 전달이 실패해도 던지지 않는다(publishUpdated).
    for (const id of closed) {
      await this.conversations.publishUpdated(id, 'STATUS');
    }
  }
}
