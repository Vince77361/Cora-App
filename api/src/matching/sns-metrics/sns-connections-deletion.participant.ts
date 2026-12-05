import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { SnsConnectionsService } from './sns-connections.service';

// SNS 연결의 토큰을 지우고 REVOKED로 둔다. 조회수 기록(정산 증빙)은 그대로 남는다.
@DeletionParticipant()
@Injectable()
export class SnsConnectionsDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'sns-connections';

  constructor(private readonly connections: SnsConnectionsService) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  cleanup(userId: string): Promise<void> {
    return this.connections.revokeAllForDeletedUser(userId);
  }
}
