import { SNS_PLATFORMS } from '../integrations/platform-metrics/sns-platform';
import { REWARD_POLICY } from './collaboration-policy';
import { VIEW_RATE_BY_PLATFORM, viewRateRangeOf } from './sns-policy';

describe('VIEW_RATE_BY_PLATFORM', () => {
  it('has a range for every platform', () => {
    expect(Object.keys(VIEW_RATE_BY_PLATFORM).sort()).toEqual(
      [...SNS_PLATFORMS].sort(),
    );
  });
});

describe('viewRateRangeOf', () => {
  it.each(SNS_PLATFORMS)(
    'starts from the current REWARD_POLICY.viewRate for %s',
    (platform) => {
      expect(viewRateRangeOf(platform)).toEqual(REWARD_POLICY.viewRate);
    },
  );

  it('does not let callers change the shared range', () => {
    const range = viewRateRangeOf('THREADS');
    range.max = 1;
    expect(viewRateRangeOf('THREADS').max).toBe(REWARD_POLICY.viewRate.max);
    expect(viewRateRangeOf('TIKTOK').max).toBe(REWARD_POLICY.viewRate.max);
  });
});
