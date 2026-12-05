import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { ApplicationsRepository } from './applications.repository';

// 내가 낸 지원은 취소하고, 내 가게로 온 지원은 닫는다. 오퍼가 나간 지원은 오퍼 참여자(offers)가 오퍼와 함께 닫으므로 그 뒤에 돈다.
@DeletionParticipant()
@Injectable()
export class ApplicationsDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'applications';
  readonly order = 20;

  constructor(private readonly applications: ApplicationsRepository) {}

  blockers(): Promise<DeletionBlockerFinding[]> {
    return Promise.resolve([]);
  }

  async cleanup(userId: string): Promise<void> {
    await this.applications.cancelAppliedByCreator(userId);
    await this.applications.closeForStoreOwner(userId);
  }
}
