import {
  SNS_PLATFORMS,
  SnsPlatform,
} from '../../core/integrations/platform-metrics';
import { VIA_LEGACY_VIEW_COUNT, viaSnsMetrics } from './via-sns-metrics';

describe('viaSnsMetrics', () => {
  const EXPECTED: Record<SnsPlatform, boolean> = {
    INSTAGRAM: false,
    THREADS: true,
    TIKTOK: true,
    NAVER_BLOG: false,
    YOUTUBE: false,
    TISTORY: false,
  };

  it.each(Object.entries(EXPECTED))(
    'returns the expected route for %s',
    (platform, expected) => {
      expect(viaSnsMetrics(platform as SnsPlatform)).toBe(expected);
    },
  );

  it('keeps the old route for a collaboration without a platform', () => {
    expect(viaSnsMetrics(null)).toBe(false);
  });

  it('covers every known platform in the route table above', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...SNS_PLATFORMS].sort());
  });

  it('lists only Instagram on the legacy view count route for now', () => {
    expect(VIA_LEGACY_VIEW_COUNT).toEqual(['INSTAGRAM']);
  });
});
