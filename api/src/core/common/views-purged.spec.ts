import { viewsPurgedOf } from './views-purged';

const shorts = {
  platform: 'YOUTUBE' as const,
  settlementMethod: 'PER_VIEW' as const,
};

describe('viewsPurgedOf', () => {
  it('is true for a confirmed Shorts settlement whose view count is gone', () => {
    expect(
      viewsPurgedOf(shorts, { status: 'CONFIRMED', finalViews: null }),
    ).toBe(true);
    expect(
      viewsPurgedOf(
        { ...shorts, settlementMethod: 'FIXED_AND_PER_VIEW' },
        { status: 'CONFIRMED', finalViews: null },
      ),
    ).toBe(true);
  });

  it('is false while the number is still there', () => {
    expect(
      viewsPurgedOf(shorts, { status: 'CONFIRMED', finalViews: 1200 }),
    ).toBe(false);
  });

  it('is false before confirmation, because retention never touches those rows', () => {
    expect(
      viewsPurgedOf(shorts, { status: 'UNCONFIRMED', finalViews: null }),
    ).toBe(false);
    expect(
      viewsPurgedOf(shorts, { status: 'DISPUTED', finalViews: null }),
    ).toBe(false);
  });

  it('is false for a fixed-cash-only offer, which never had a view count', () => {
    expect(
      viewsPurgedOf(
        { ...shorts, settlementMethod: 'FIXED' },
        { status: 'CONFIRMED', finalViews: null },
      ),
    ).toBe(false);
  });

  it('is false for other platforms and blog clicks, which the purge does not blank', () => {
    expect(
      viewsPurgedOf(
        { ...shorts, platform: 'INSTAGRAM' },
        { status: 'CONFIRMED', finalViews: null },
      ),
    ).toBe(false);
    expect(
      viewsPurgedOf(
        { ...shorts, platform: null },
        { status: 'CONFIRMED', finalViews: null },
      ),
    ).toBe(false);
  });

  it('is false without a settlement', () => {
    expect(viewsPurgedOf(shorts, null)).toBe(false);
  });
});
