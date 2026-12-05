import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
  MONEY_HELD_MESSAGE,
} from '../../core/account-deletion/account-deletion.participant';
import { Clock } from '../../core/common/clock';
import { isMoneyHeld } from './collaboration-stage';
import { CollaborationsRepository } from './collaborations.repository';

// 진행 중인 협업이 끝나야 탈퇴할 수 있다(공통 모델 20장). 당사자 어느 쪽이든 막고, 멈춘(HALTED) 협업도 돈이 보관 중이라 막는다.
// 결제창이 열려 있는 결제도 돈이 곧 들어올 수 있어 같이 막는다(차단과 같은 기준).
// 정리할 것은 없다: 결제 전 협업의 취소는 오퍼 참여자(offers)가 오퍼와 함께 끝낸다.
@DeletionParticipant()
@Injectable()
export class CollaborationsDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'collaborations';

  constructor(
    private readonly collaborations: CollaborationsRepository,
    private readonly clock: Clock,
  ) {}

  async blockers(userId: string): Promise<DeletionBlockerFinding[]> {
    const rows = await this.collaborations.listStagesForUser(userId);
    let held = rows.some((c) => isMoneyHeld(c.kind, c.stage));
    if (!held) {
      const now = this.clock.now();
      for (const c of rows) {
        if (await this.collaborations.hasOpenPayment(c.id, now)) {
          held = true;
          break;
        }
      }
    }
    return held
      ? [
          {
            blocker: 'MONEY_HELD',
            message: MONEY_HELD_MESSAGE,
          },
        ]
      : [];
  }

  cleanup(): Promise<void> {
    return Promise.resolve();
  }
}
