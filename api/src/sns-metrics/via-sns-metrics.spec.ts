import { SNS_PLATFORMS } from '../integrations/platform-metrics';
import { VIA_LEGACY_VIEW_COUNT, viaSnsMetrics } from './via-sns-metrics';

describe('viaSnsMetrics', () => {
  it.each([
    ['INSTAGRAM', false],
    ['THREADS', true],
    ['TIKTOK', true],
    ['NAVER_BLOG', false],
    ['YOUTUBE', false],
    ['TISTORY', false],
  ] as const)('returns the expected route for %s', (platform, expected) => {
    expect(viaSnsMetrics(platform)).toBe(expected);
  });

  it('keeps the old route for a collaboration without a platform', () => {
    expect(viaSnsMetrics(null)).toBe(false);
  });

  it('covers every known platform in the route table above', () => {
    expect(SNS_PLATFORMS).toHaveLength(6);
  });

  it('lists only Instagram on the legacy view count route for now', () => {
    expect(VIA_LEGACY_VIEW_COUNT).toEqual(['INSTAGRAM']);
  });
});
