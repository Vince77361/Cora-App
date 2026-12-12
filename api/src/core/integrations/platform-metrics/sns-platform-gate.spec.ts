import { ContentFormat } from '@prisma/client';
import {
  CONNECT_PLATFORMS,
  isSnsPlatformOpen,
  platformOfFormat,
} from './sns-platform-gate';
import { SNS_PLATFORMS, SnsPlatform } from './sns-platform';
import { viaSnsMetrics } from './via-sns-metrics';

describe('isSnsPlatformOpen', () => {
  it('opens TikTok and Threads only when listed', () => {
    expect(isSnsPlatformOpen('TIKTOK', ['TIKTOK'])).toBe(true);
    expect(isSnsPlatformOpen('THREADS', ['TIKTOK'])).toBe(false);
    expect(isSnsPlatformOpen('THREADS', ['TIKTOK', 'THREADS'])).toBe(true);
    expect(isSnsPlatformOpen('TIKTOK', [])).toBe(false);
  });

  it('opens Instagram only when listed', () => {
    expect(isSnsPlatformOpen('INSTAGRAM', ['INSTAGRAM'])).toBe(true);
    expect(isSnsPlatformOpen('INSTAGRAM', ['TIKTOK', 'THREADS'])).toBe(false);
  });

  it('ignores blog and other names in the list', () => {
    expect(isSnsPlatformOpen('NAVER_BLOG', ['NAVER_BLOG'])).toBe(false);
    expect(isSnsPlatformOpen('YOUTUBE', ['YOUTUBE'])).toBe(false);
    expect(isSnsPlatformOpen('TISTORY', ['TISTORY'])).toBe(false);
  });
});

describe('platformOfFormat', () => {
  const TABLE: Array<[ContentFormat, SnsPlatform | null]> = [
    ['REELS', 'INSTAGRAM'],
    ['CARD_NEWS', 'INSTAGRAM'],
    ['TIKTOK_VIDEO', 'TIKTOK'],
    ['THREADS_POST', 'THREADS'],
    ['SHORTS', 'YOUTUBE'],
    ['BLOG', null],
  ];

  it('maps every content format to its platform', () => {
    expect(TABLE).toHaveLength(Object.values(ContentFormat).length);
    for (const [format, platform] of TABLE) {
      expect(platformOfFormat(format)).toBe(platform);
    }
  });
});

describe('CONNECT_PLATFORMS', () => {
  it('equals the platforms viaSnsMetrics sends to the new path', () => {
    expect([...CONNECT_PLATFORMS]).toEqual(['INSTAGRAM', 'TIKTOK', 'THREADS']);
    expect([...CONNECT_PLATFORMS]).toEqual(SNS_PLATFORMS.filter(viaSnsMetrics));
  });
});
