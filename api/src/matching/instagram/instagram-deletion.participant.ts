import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { InstagramRepository } from './instagram.repository';

// 인스타그램 연결과 봉한 토큰을 지운다. 줄을 남기면 아이디 유일 제약이 그 아이디를 계속 막는다(연결 해제와 같은 이유).
@DeletionParticipant()
@Injectable()
export class InstagramDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'instagram';

  constructor(private readonly repository: InstagramRepository) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  cleanup(userId: string): Promise<void> {
    return this.repository.remove(userId);
  }
}
