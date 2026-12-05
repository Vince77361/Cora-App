import { PROPOSAL_POLICY } from '../../core/common/collaboration-policy';
import {
  DECLINE_UNDO_SECONDS,
  needsInstagram,
  OfferTimes,
  paymentDaysLeft,
  PAYMENT_DUE_DAYS,
  requiredConnectionFor,
  responseDays,
  storedStatusAt,
  viewForCreator,
  viewForStore,
} from './offer-rules';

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
// 수락한 시각 = acceptedAt에 받은 오퍼.
function accepted(acceptedAt: Date): OfferTimes {
  return sent({
    status: 'ACCEPTED',
    paymentDueAt: new Date(acceptedAt.getTime() + PAYMENT_DUE_DAYS * DAY),
  });
}
function declined(declinedAt: Date): OfferTimes {
  return sent({ status: 'DECLINED', declinedAt });
}

describe('offer rules', () => {
  it('uses the agreed policy values', () => {
    expect(PROPOSAL_POLICY.responseDays).toBe(7);
    expect(PAYMENT_DUE_DAYS).toBe(3);
    expect(DECLINE_UNDO_SECONDS).toBe(30);
  });

  it('is WAITING for both sides right after sending', () => {
    expect(storedStatusAt(sent(), T0)).toBe('SENT');
    expect(viewForStore(sent(), T0)).toBe('WAITING');
    expect(viewForCreator(sent(), T0)).toBe('WAITING');
  });

  it('expires a sent offer exactly 7 days after sending', () => {
    const offer = sent();
    expect(storedStatusAt(offer, at(7 * DAY - 1))).toBe('SENT');
    expect(storedStatusAt(offer, at(7 * DAY))).toBe('EXPIRED');
    expect(viewForStore(offer, at(7 * DAY))).toBe('EXPIRED');
    expect(viewForCreator(offer, at(7 * DAY))).toBe('EXPIRED');
  });

  it('expires an accepted offer 3 days after acceptance', () => {
    const acceptedAt = at(DAY);
    const offer = accepted(acceptedAt);
    expect(storedStatusAt(offer, at(4 * DAY - 1))).toBe('ACCEPTED');
    expect(viewForStore(offer, at(4 * DAY - 1))).toBe('ACCEPTED');
    expect(storedStatusAt(offer, at(4 * DAY))).toBe('EXPIRED');
    expect(viewForCreator(offer, at(4 * DAY))).toBe('EXPIRED');
  });

  it('hides a decline from the store for 30 seconds', () => {
    const offer = declined(T0);
    expect(viewForStore(offer, at(29 * SECOND))).toBe('WAITING');
    expect(viewForStore(offer, at(30 * SECOND))).toBe('DECLINED');
  });

  it('shows a decline to the creator immediately', () => {
    expect(viewForCreator(declined(T0), T0)).toBe('DECLINED');
  });

  it('maps cancelled offers to CANCELLED for both sides', () => {
    const offer = sent({ status: 'CANCELLED' });
    expect(viewForStore(offer, T0)).toBe('CANCELLED');
    expect(viewForCreator(offer, T0)).toBe('CANCELLED');
  });

  it('rounds payment days left up', () => {
    const offer = accepted(T0);
    expect(paymentDaysLeft(offer, T0)).toBe(3);
    expect(paymentDaysLeft(offer, at(DAY - HOUR))).toBe(3);
    expect(paymentDaysLeft(offer, at(DAY))).toBe(2);
    expect(paymentDaysLeft(offer, at(2 * DAY - HOUR))).toBe(2);
    expect(paymentDaysLeft(offer, at(2 * DAY + HOUR))).toBe(1);
    expect(paymentDaysLeft(offer, at(3 * DAY - HOUR))).toBe(1);
  });

  it('has no payment days left unless the offer is accepted and not yet due', () => {
    expect(paymentDaysLeft(sent(), T0)).toBeNull();
    expect(paymentDaysLeft(declined(T0), T0)).toBeNull();
    expect(paymentDaysLeft(accepted(T0), at(3 * DAY))).toBeNull();
  });

  describe('needsInstagram', () => {
    it('needs a connection for a reels or card-news offer with view pay', () => {
      for (const format of ['REELS', 'CARD_NEWS'] as const) {
        expect(needsInstagram({ format, perViewCap: 60000 }, false)).toBe(true);
        expect(needsInstagram({ format, perViewCap: 60000 }, true)).toBe(false);
      }
    });

    it('does not need one without view pay or for other formats', () => {
      for (const format of ['REELS', 'CARD_NEWS'] as const) {
        expect(needsInstagram({ format, perViewCap: null }, false)).toBe(false);
      }
      for (const format of ['SHORTS', 'BLOG'] as const) {
        expect(needsInstagram({ format, perViewCap: 60000 }, false)).toBe(
          false,
        );
      }
    });
  });

  describe('requiredConnectionFor', () => {
    const none = { instagram: false, active: new Set<'TIKTOK' | 'THREADS'>() };

    it('requires a TikTok connection for any TikTok offer when TikTok is open', () => {
      for (const perViewCap of [null, 60000]) {
        expect(
          requiredConnectionFor({ format: 'TIKTOK_VIDEO', perViewCap }, none, [
            'TIKTOK',
          ]),
        ).toBe('TIKTOK');
      }
    });

    it('requires a Threads connection for a Threads offer when Threads is open', () => {
      expect(
        requiredConnectionFor(
          { format: 'THREADS_POST', perViewCap: null },
          none,
          ['THREADS'],
        ),
      ).toBe('THREADS');
    });

    it('requires nothing for a TikTok offer while TikTok is closed', () => {
      expect(
        requiredConnectionFor(
          { format: 'TIKTOK_VIDEO', perViewCap: 60000 },
          none,
          [],
        ),
      ).toBeNull();
      expect(
        requiredConnectionFor(
          { format: 'TIKTOK_VIDEO', perViewCap: null },
          none,
          ['THREADS'],
        ),
      ).toBeNull();
    });

    it('requires nothing when the TikTok connection is active', () => {
      expect(
        requiredConnectionFor(
          { format: 'TIKTOK_VIDEO', perViewCap: 60000 },
          { instagram: false, active: new Set(['TIKTOK'] as const) },
          ['TIKTOK'],
        ),
      ).toBeNull();
    });

    it('keeps the Instagram rule (per-view only)', () => {
      for (const format of ['REELS', 'CARD_NEWS'] as const) {
        for (const perViewCap of [null, 60000]) {
          for (const instagram of [false, true]) {
            const expected = needsInstagram({ format, perViewCap }, instagram)
              ? 'INSTAGRAM'
              : null;
            expect(
              requiredConnectionFor(
                { format, perViewCap },
                { instagram, active: new Set() },
                ['TIKTOK', 'THREADS'],
              ),
            ).toBe(expected);
          }
        }
      }
    });

    it('requires nothing for shorts and blog', () => {
      for (const format of ['SHORTS', 'BLOG'] as const) {
        expect(
          requiredConnectionFor({ format, perViewCap: 60000 }, none, [
            'TIKTOK',
            'THREADS',
          ]),
        ).toBeNull();
      }
    });
  });

  describe('responseDays', () => {
    it('gives a regular offer seven days and a bid two days to answer', () => {
      expect(responseDays('STANDARD')).toBe(7);
      expect(responseDays('STANDARD')).toBe(PROPOSAL_POLICY.responseDays);
      expect(responseDays('BID')).toBe(2);
    });
  });
});
