import { BlogFeed } from '../../core/integrations/blog-feed/blog-feed.port';
import { FakeClock } from '../../../test/support/fake-clock';
import {
  BlogImportLimits,
  FEED_CACHE_MS,
  IMPORT_LIMIT,
  LIMIT_WINDOW_MS,
  RSS_READ_LIMIT,
} from './blog-import-limits';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function feedOf(title: string): BlogFeed {
  return {
    channelDescription: '',
    posts: [
      {
        title,
        link: 'https://blog.naver.com/min_closet/1',
        publishedAt: null,
        imageUrls: [],
      },
    ],
  };
}

describe('BlogImportLimits', () => {
  let clock: FakeClock;
  let limits: BlogImportLimits;

  beforeEach(() => {
    clock = new FakeClock(new Date('2026-11-26T03:00:00.000Z'));
    limits = new BlogImportLimits(clock);
  });

  it('uses the design limits of five reads and three imports in ten minutes', () => {
    expect(RSS_READ_LIMIT).toBe(5);
    expect(IMPORT_LIMIT).toBe(3);
    expect(LIMIT_WINDOW_MS).toBe(10 * 60 * 1000);
    expect(FEED_CACHE_MS).toBe(10 * 60 * 1000);
  });

  it('allows five rss reads and refuses the sixth within ten minutes', () => {
    const results = Array.from({ length: 6 }, () => limits.tryRssRead(USER));
    expect(results).toEqual([true, true, true, true, true, false]);
  });

  it('frees a slot when the oldest read leaves the window', () => {
    limits.tryRssRead(USER);
    clock.advance(60_000);
    for (let i = 0; i < 4; i += 1) limits.tryRssRead(USER);
    expect(limits.tryRssRead(USER)).toBe(false);

    // 첫 읽기가 10분 창을 벗어나면 한 칸이 빈다(나머지 넷은 아직 창 안).
    clock.advance(LIMIT_WINDOW_MS - 60_000);
    expect(limits.tryRssRead(USER)).toBe(true);
    expect(limits.tryRssRead(USER)).toBe(false);
  });

  it('counts each user separately', () => {
    for (let i = 0; i < 5; i += 1) limits.tryRssRead(USER);
    expect(limits.tryRssRead(USER)).toBe(false);
    expect(limits.tryRssRead(OTHER)).toBe(true);
  });

  it('counts imports apart from rss reads', () => {
    for (let i = 0; i < 5; i += 1) limits.tryRssRead(USER);
    expect([1, 2, 3, 4].map(() => limits.tryImport(USER))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    clock.advance(LIMIT_WINDOW_MS + 1);
    expect(limits.tryImport(USER)).toBe(true);
  });

  it('keeps a feed for ten minutes per blog id', () => {
    const feed = feedOf('하나');
    limits.cacheFeed('min_closet', feed);

    clock.advance(FEED_CACHE_MS - 1);
    expect(limits.cachedFeed('min_closet')).toBe(feed);
    expect(limits.cachedFeed('other_blog')).toBeNull();

    clock.advance(1);
    expect(limits.cachedFeed('min_closet')).toBeNull();
  });

  it('replaces the cached feed with a newer read', () => {
    limits.cacheFeed('min_closet', feedOf('옛 글'));
    const newer = feedOf('새 글');
    limits.cacheFeed('min_closet', newer);
    expect(limits.cachedFeed('min_closet')).toBe(newer);
  });
});
