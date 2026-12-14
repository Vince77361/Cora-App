import { ANOMALY_POLICY, detectViewAnomalies } from './anomaly';

describe('ANOMALY_POLICY', () => {
  it('keeps the proposed thresholds in one place', () => {
    expect(ANOMALY_POLICY).toEqual({
      spikeMultiplier: 10,
      lowEngagementMinViews: 1000,
      lowEngagementRatio: 0.002,
      dailyJumpMultiplier: 10,
      dailyJumpMinViews: 5000,
    });
  });
});

describe('detectViewAnomalies', () => {
  it('returns no flags when only views are given', () => {
    expect(detectViewAnomalies({ views: 100000 })).toEqual([]);
  });

  describe('SPIKE_VS_USUAL', () => {
    it('flags views exactly at the multiplier of the usual views', () => {
      expect(detectViewAnomalies({ views: 10000, usualViews: 1000 })).toEqual([
        'SPIKE_VS_USUAL',
      ]);
    });

    it('does not flag views just below the multiplier', () => {
      expect(detectViewAnomalies({ views: 9999, usualViews: 1000 })).toEqual(
        [],
      );
    });

    it('does not flag when usual views is zero, null or missing', () => {
      expect(detectViewAnomalies({ views: 5000, usualViews: 0 })).toEqual([]);
      expect(detectViewAnomalies({ views: 5000, usualViews: null })).toEqual(
        [],
      );
      expect(detectViewAnomalies({ views: 5000 })).toEqual([]);
    });
  });

  describe('LOW_ENGAGEMENT', () => {
    it('flags likes below the ratio once views reach the minimum', () => {
      expect(detectViewAnomalies({ views: 1000, likes: 1 })).toEqual([
        'LOW_ENGAGEMENT',
      ]);
    });

    it('flags zero likes', () => {
      expect(detectViewAnomalies({ views: 1000, likes: 0 })).toEqual([
        'LOW_ENGAGEMENT',
      ]);
    });

    it('does not flag likes exactly at the ratio', () => {
      expect(detectViewAnomalies({ views: 1000, likes: 2 })).toEqual([]);
    });

    it('compares exactly without floating point error', () => {
      // 3000 * 0.002 는 부동소수에서 6에 딱 떨어지지 않을 수 있다. 정확히 6이면 걸리지 않아야 한다.
      expect(detectViewAnomalies({ views: 3000, likes: 6 })).toEqual([]);
      expect(detectViewAnomalies({ views: 3000, likes: 5 })).toEqual([
        'LOW_ENGAGEMENT',
      ]);
      expect(detectViewAnomalies({ views: 7000, likes: 14 })).toEqual([]);
      expect(detectViewAnomalies({ views: 7000, likes: 13 })).toEqual([
        'LOW_ENGAGEMENT',
      ]);
    });

    it('does not flag below the minimum views', () => {
      expect(detectViewAnomalies({ views: 999, likes: 0 })).toEqual([]);
    });

    it('does not flag when likes is null or missing', () => {
      expect(detectViewAnomalies({ views: 5000, likes: null })).toEqual([]);
      expect(detectViewAnomalies({ views: 5000 })).toEqual([]);
    });
  });

  describe('DAILY_JUMP', () => {
    it('flags a jump exactly at the multiplier and minimum views', () => {
      expect(detectViewAnomalies({ views: 5000, previousViews: 500 })).toEqual([
        'DAILY_JUMP',
      ]);
    });

    it('does not flag just below the multiplier', () => {
      expect(detectViewAnomalies({ views: 9999, previousViews: 1000 })).toEqual(
        [],
      );
    });

    it('does not flag below the minimum views', () => {
      expect(detectViewAnomalies({ views: 4999, previousViews: 100 })).toEqual(
        [],
      );
    });

    it('does not flag when previous views is zero, null or missing', () => {
      expect(detectViewAnomalies({ views: 9000, previousViews: 0 })).toEqual(
        [],
      );
      expect(detectViewAnomalies({ views: 9000, previousViews: null })).toEqual(
        [],
      );
    });
  });

  describe('custom policy', () => {
    const clickPolicy = { dailyJumpMultiplier: 10, dailyJumpMinViews: 300 };

    it('flags DAILY_JUMP at the lower click threshold that the default policy ignores', () => {
      expect(
        detectViewAnomalies({ views: 900, previousViews: 80 }, clickPolicy),
      ).toContain('DAILY_JUMP');
      expect(
        detectViewAnomalies({ views: 900, previousViews: 80 }),
      ).not.toContain('DAILY_JUMP');
    });

    it('does not flag below the custom minimum or multiplier', () => {
      expect(
        detectViewAnomalies({ views: 299, previousViews: 10 }, clickPolicy),
      ).not.toContain('DAILY_JUMP');
      expect(
        detectViewAnomalies({ views: 1000, previousViews: 100 }, clickPolicy),
      ).toContain('DAILY_JUMP');
      expect(
        detectViewAnomalies({ views: 999, previousViews: 100 }, clickPolicy),
      ).not.toContain('DAILY_JUMP');
    });
  });

  describe('VIEWS_DECREASED', () => {
    it('flags views below the previous views', () => {
      expect(detectViewAnomalies({ views: 99, previousViews: 100 })).toEqual([
        'VIEWS_DECREASED',
      ]);
    });

    it('does not flag equal views', () => {
      expect(detectViewAnomalies({ views: 100, previousViews: 100 })).toEqual(
        [],
      );
    });

    it('flags a drop to zero from a positive previous value', () => {
      expect(detectViewAnomalies({ views: 0, previousViews: 1 })).toEqual([
        'VIEWS_DECREASED',
      ]);
    });

    it('does not flag when previous views is null or missing', () => {
      expect(detectViewAnomalies({ views: 0, previousViews: null })).toEqual(
        [],
      );
    });
  });

  it('returns several flags in declaration order without duplicates', () => {
    expect(
      detectViewAnomalies({
        views: 50000,
        likes: 10,
        usualViews: 1000,
        previousViews: 2000,
      }),
    ).toEqual(['SPIKE_VS_USUAL', 'LOW_ENGAGEMENT', 'DAILY_JUMP']);
  });

  it.each([
    ['views negative', { views: -1 }],
    ['views fractional', { views: 1.5 }],
    ['views NaN', { views: Number.NaN }],
    ['views Infinity', { views: Number.POSITIVE_INFINITY }],
    ['likes negative', { views: 10, likes: -1 }],
    ['likes fractional', { views: 10, likes: 0.5 }],
    ['usualViews negative', { views: 10, usualViews: -5 }],
    ['usualViews fractional', { views: 10, usualViews: 2.5 }],
    ['previousViews negative', { views: 10, previousViews: -5 }],
    ['previousViews NaN', { views: 10, previousViews: Number.NaN }],
  ])('throws for invalid input: %s', (_name, input) => {
    expect(() => detectViewAnomalies(input)).toThrow(Error);
  });
});
