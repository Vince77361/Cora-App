import { Injectable } from '@nestjs/common';
import {
  AccountDeletionParticipant,
  DeletionBlockerFinding,
  DeletionParticipant,
} from '../../core/account-deletion/account-deletion.participant';
import { Clock } from '../../core/common/clock';
import { kstDateString } from '../../core/common/kst';
import { PayoutAccountsService } from '../payout-accounts/payout-accounts.service';
import { upcomingPayday } from './payday';
import { SettlementsRepository } from './settlements.repository';

// 받을 돈이 남아 있으면 탈퇴할 수 없다(공통 모델 20장): 계좌가 없어 지급되지 않은 정산, 수요일 송금을 기다리는 지급.
// 정리할 것은 없다: 지급·정산 행은 장부와 같이 남는다.
@DeletionParticipant()
@Injectable()
export class PayoutsDeletionParticipant implements AccountDeletionParticipant {
  readonly name = 'payouts';

  constructor(
    private readonly settlements: SettlementsRepository,
    private readonly accounts: PayoutAccountsService,
    private readonly clock: Clock,
  ) {}

  async blockers(userId: string): Promise<DeletionBlockerFinding[]> {
    const dates = await this.settlements.listUnpaidPayoutDates(userId);
    if (dates.length === 0) return [];
    if (!(await this.accounts.hasAccount(userId))) {
      return [
        {
          blocker: 'PAYOUT_PENDING',
          message:
            '받을 금액이 있어요. 계좌를 등록해 지급받은 뒤 탈퇴해 주세요.',
        },
      ];
    }
    // 계좌가 있으면 수요일 송금을 기다리는 것이다. 이미 지난 지급일은 다음 수요일로 옮겨 다시 올라가므로 다음 지급일을 말한다.
    const now = this.clock.now();
    const next = upcomingPayday(now);
    const last = dates.reduce(
      (latest, d) => (d.getTime() > latest.getTime() ? d : latest),
      next,
    );
    const [, month, day] = kstDateString(last).split('-').map(Number);
    return [
      {
        blocker: 'PAYOUT_PENDING',
        message: `${month}월 ${day}일 지급이 끝나면 탈퇴할 수 있어요.`,
      },
    ];
  }

  cleanup(): Promise<void> {
    return Promise.resolve();
  }
}
