import { viewsPurgedOf } from './views-purged';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-20T03:00:00.000Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY_MS);
const shorts = {
  platform: 'YOUTUBE' as const,
  settlementMethod: 'PER_VIEW' as const,
};
const confirmed = (finalViews: number | null, days = 31) => ({
  status: 'CONFIRMED' as const,
  finalViews,
  confirmedAt: daysAgo(days),
});

describe('viewsPurgedOf', () => {
  it('is true for a confirmed Shorts settlement whose view count is gone after 30 days', () => {
    expect(viewsPurgedOf(shorts, confirmed(null, 31), NOW)).toBe(true);
    expect(viewsPurgedOf(shorts, confirmed(null, 30), NOW)).toBe(true);
    expect(
      viewsPurgedOf(
        { ...shorts, settlementMethod: 'FIXED_AND_PER_VIEW' },
        confirmed(null, 31),
        NOW,
      ),
    ).toBe(true);
  });

  it('is false for a forced payout confirmed a day ago, which never had views', () => {
    expect(viewsPurgedOf(shorts, confirmed(null, 1), NOW)).toBe(false);
    expect(viewsPurgedOf(shorts, confirmed(null, 29), NOW)).toBe(false);
  });

  it('is false while the number is still there', () => {
    expect(viewsPurgedOf(shorts, confirmed(1200, 31), NOW)).toBe(false);
  });

  it('is false before confirmation, because retention never touches those rows', () => {
    expect(
      viewsPurgedOf(
        shorts,
        { status: 'UNCONFIRMED', finalViews: null, confirmedAt: null },
        NOW,
      ),
    ).toBe(false);
    expect(
      viewsPurgedOf(
        shorts,
        { status: 'DISPUTED', finalViews: null, confirmedAt: daysAgo(90) },
        NOW,
      ),
    ).toBe(false);
    expect(
      viewsPurgedOf(
        shorts,
        { status: 'CONFIRMED', finalViews: null, confirmedAt: null },
        NOW,
      ),
    ).toBe(false);
  });

  it('is false for a fixed-cash-only offer, which never had a view count', () => {
    expect(
      viewsPurgedOf(
        { ...shorts, settlementMethod: 'FIXED' },
        confirmed(null, 31),
        NOW,
      ),
    ).toBe(false);
  });

  it('is false for other platforms and blog clicks, which the purge does not blank', () => {
    expect(
      viewsPurgedOf(
        { ...shorts, platform: 'INSTAGRAM' },
        confirmed(null, 31),
        NOW,
      ),
    ).toBe(false);
    expect(
      viewsPurgedOf({ ...shorts, platform: null }, confirmed(null, 31), NOW),
    ).toBe(false);
  });

  it('is false without a settlement', () => {
    expect(viewsPurgedOf(shorts, null, NOW)).toBe(false);
  });
});
