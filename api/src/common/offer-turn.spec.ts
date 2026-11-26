import { OfferStatus } from '@prisma/client';
import { PROPOSAL_POLICY } from './collaboration-policy';
import {
  canUndoDecline,
  OfferTimes,
  proposalGroup,
  ProposalOfferState,
  storedStatusAt,
} from './offer-turn';

// 오퍼 모듈(offer-rules.spec, proposal-rules.spec)에서 옮겨 온 시험. 함수가 이 파일로 옮겨 와서 시험도 함께 옮겼다.
const T0 = new Date('2026-12-01T00:00:00Z');
const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;
const DAY = 24 * HOUR;
const at = (offsetMs: number): Date => new Date(T0.getTime() + offsetMs);

// T0에 보낸 오퍼.
function sent(over: Partial<OfferTimes> = {}): OfferTimes {
  return {
    status: 'SENT',
    expiresAt: at(PROPOSAL_POLICY.responseDays * DAY),
    paymentDueAt: null,
    declinedAt: null,
    ...over,
  };
}
function declined(declinedAt: Date): OfferTimes {
  return sent({ status: 'DECLINED', declinedAt });
}

describe('storedStatusAt', () => {
  it('does not expire an accepted offer by the 7 day response deadline', () => {
    // 응답 기한(expiresAt)은 SENT에만 걸린다. 수락 뒤에는 결제 기한이 대신한다.
    const offer = sent({
      status: 'ACCEPTED',
      expiresAt: at(DAY),
      paymentDueAt: at(5 * DAY),
    });
    expect(storedStatusAt(offer, at(2 * DAY))).toBe('ACCEPTED');
  });
});

describe('canUndoDecline', () => {
  it('allows undo only within 30 seconds', () => {
    const offer = declined(T0);
    expect(canUndoDecline(offer, at(29 * SECOND))).toBe(true);
    expect(canUndoDecline(offer, at(30 * SECOND))).toBe(false);
  });

  it('never allows undo for an offer that is not declined', () => {
    const statuses: OfferStatus[] = [
      'SENT',
      'ACCEPTED',
      'EXPIRED',
      'CANCELLED',
    ];
    for (const status of statuses) {
      expect(canUndoDecline(sent({ status, declinedAt: T0 }), T0)).toBe(false);
    }
    expect(canUndoDecline(sent({ status: 'DECLINED' }), T0)).toBe(false);
  });
});

describe('proposalGroup', () => {
  const offer = (
    over: Partial<ProposalOfferState> = {},
  ): ProposalOfferState => ({
    status: 'SENT',
    turn: 'CREATOR',
    expiresAt: new Date(T0.getTime() + 3 * DAY),
    paymentDueAt: null,
    declinedAt: null,
    ...over,
  });

  it('groups an offer by whose turn it is', () => {
    expect(proposalGroup(offer({ turn: 'CREATOR' }), 'CREATOR', T0)).toBe(
      'MY_TURN',
    );
    expect(proposalGroup(offer({ turn: 'CREATOR' }), 'STORE', T0)).toBe(
      'WAITING',
    );
    expect(proposalGroup(offer({ turn: 'STORE' }), 'STORE', T0)).toBe(
      'MY_TURN',
    );
  });

  it('puts accepted, declined, cancelled and expired offers in the ended group', () => {
    for (const status of ['ACCEPTED', 'DECLINED', 'CANCELLED'] as const) {
      expect(proposalGroup(offer({ status }), 'CREATOR', T0)).toBe('ENDED');
      expect(proposalGroup(offer({ status }), 'STORE', T0)).toBe('ENDED');
    }
    expect(proposalGroup(offer({ status: 'EXPIRED' }), 'STORE', T0)).toBe(
      'ENDED',
    );
  });

  it('treats an unanswered offer past its deadline as ended even before it is stored', () => {
    const late = offer({ expiresAt: new Date(T0.getTime() - 1) });
    expect(proposalGroup(late, 'CREATOR', T0)).toBe('ENDED');
  });

  it('keeps a decline waiting for the store until the creator can no longer undo it', () => {
    const declined = offer({
      status: 'DECLINED',
      declinedAt: new Date(T0.getTime() - 10 * 1000),
    });
    expect(proposalGroup(declined, 'STORE', T0)).toBe('WAITING');
    expect(proposalGroup(declined, 'CREATOR', T0)).toBe('ENDED');
    const later = new Date(T0.getTime() + 25 * 1000);
    expect(proposalGroup(declined, 'STORE', later)).toBe('ENDED');
  });
});
