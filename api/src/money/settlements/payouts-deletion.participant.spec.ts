import { Clock } from '../../core/common/clock';
import { PayoutAccountsService } from '../payout-accounts/payout-accounts.service';
import { PayoutsDeletionParticipant } from './payouts-deletion.participant';
import { SettlementsRepository } from './settlements.repository';

const USER = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-02T03:00:00.000Z');

class FixedClock extends Clock {
  now(): Date {
    return new Date(NOW);
  }
}

class FakeSettlements extends SettlementsRepository {
  unpaid: Date[] = [];
  constructor() {
    super(null as never);
  }
  listUnpaidPayoutDates() {
    return Promise.resolve(this.unpaid);
  }
}

class FakeAccounts extends PayoutAccountsService {
  has = true;
  erased: Array<{ creatorId: string; now: Date }> = [];
  constructor() {
    super(null as never, null as never, null as never);
  }
  hasAccount() {
    return Promise.resolve(this.has);
  }
  eraseForDeletion(creatorId: string, now: Date) {
    this.erased.push({ creatorId, now });
    return Promise.resolve();
  }
}

describe('PayoutsDeletionParticipant', () => {
  let settlements: FakeSettlements;
  let accounts: FakeAccounts;
  let participant: PayoutsDeletionParticipant;

  beforeEach(() => {
    settlements = new FakeSettlements();
    accounts = new FakeAccounts();
    participant = new PayoutsDeletionParticipant(
      settlements,
      accounts,
      new FixedClock(),
    );
  });

  it('erases the payout account of the leaving user at the clock time', async () => {
    await participant.cleanup(USER);
    expect(accounts.erased).toEqual([{ creatorId: USER, now: NOW }]);
  });

  it('can run again and leaves the same result', async () => {
    await participant.cleanup(USER);
    await participant.cleanup(USER);
    expect(accounts.erased).toEqual([
      { creatorId: USER, now: NOW },
      { creatorId: USER, now: NOW },
    ]);
  });

  it('blocks deletion before cleanup while a payout is still owed', async () => {
    settlements.unpaid = [new Date('2026-12-09T00:00:00.000Z')];
    accounts.has = false;
    const findings = await participant.blockers(USER);
    expect(findings.map((f) => f.blocker)).toEqual(['PAYOUT_PENDING']);
    expect(accounts.erased).toEqual([]);
  });

  it('does not block when nothing is owed', async () => {
    expect(await participant.blockers(USER)).toEqual([]);
  });
});
