import { FakeClock } from '../../../../test/support/fake-clock';
import { FakePlatformMetricsAdapter } from './fake-platform-metrics.adapter';
import {
  PlatformMetricsPort,
  SnsConnection,
  SnsMetricUnavailableError,
  SnsPersonalAccountError,
  SnsPostNotOwnedError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
} from './platform-metrics.port';
import { PostRef } from './sns-platform';
import { VIEW_DEFINITIONS } from './view-definitions';

const NOW = new Date('2026-11-08T05:00:00.000Z');
const submittedAt = new Date('2026-11-01T00:00:00.000Z');

function connection(
  platform: SnsConnection['platform'],
  handle = 'haru_cup',
): SnsConnection {
  return {
    platform,
    externalAccountId: `fake-${platform.toLowerCase()}-${handle}`,
    handle,
    accessToken: `fake:${handle}`,
  };
}

const instagramRef = (postKey = 'Cabc123'): PostRef => ({
  platform: 'INSTAGRAM',
  postKey,
  url: `https://www.instagram.com/reel/${postKey}/`,
});
const threadsRef = (postKey = 'Tabc123'): PostRef => ({
  platform: 'THREADS',
  postKey,
  url: `https://www.threads.com/t/${postKey}`,
});
const tiktokRef = (postKey = '7300000000000000001'): PostRef => ({
  platform: 'TIKTOK',
  postKey,
  url: `https://www.tiktok.com/@haru_cup/video/${postKey}`,
});

describe('FakePlatformMetricsAdapter', () => {
  let adapter: PlatformMetricsPort;

  beforeEach(() => {
    adapter = new FakePlatformMetricsAdapter(new FakeClock(NOW));
  });

  describe('verifyOwnership', () => {
    it('is true for a normal post of the connected platform', async () => {
      await expect(
        adapter.verifyOwnership(connection('INSTAGRAM'), instagramRef()),
      ).resolves.toBe(true);
    });

    it('is false when the scenario contains notmine in the handle or the post key', async () => {
      await expect(
        adapter.verifyOwnership(
          connection('INSTAGRAM', 'notmine_shop'),
          instagramRef(),
        ),
      ).resolves.toBe(false);
      await expect(
        adapter.verifyOwnership(
          connection('INSTAGRAM'),
          instagramRef('notmine1'),
        ),
      ).resolves.toBe(false);
    });

    it('is false when the connection platform differs from the post platform', async () => {
      await expect(
        adapter.verifyOwnership(connection('THREADS'), instagramRef()),
      ).resolves.toBe(false);
      await expect(
        adapter.verifyOwnership(connection('TIKTOK'), threadsRef()),
      ).resolves.toBe(false);
    });

    it('throws SnsTokenExpiredError when the scenario contains expired', async () => {
      await expect(
        adapter.verifyOwnership(
          connection('TIKTOK', 'expired_user'),
          tiktokRef(),
        ),
      ).rejects.toBeInstanceOf(SnsTokenExpiredError);
    });

    it('treats expired as stronger than notmine and a platform mismatch', async () => {
      await expect(
        adapter.verifyOwnership(
          connection('THREADS', 'expired_notmine'),
          instagramRef(),
        ),
      ).rejects.toBeInstanceOf(SnsTokenExpiredError);
    });

    it('does not leak scenarios of another platform: a mismatch stays false', async () => {
      await expect(
        adapter.verifyOwnership(
          connection('TIKTOK', 'views-9'),
          instagramRef(),
        ),
      ).resolves.toBe(false);
    });
  });

  describe('readMetrics views', () => {
    it('reads 600 views per elapsed day since submission by default', async () => {
      const metrics = await adapter.readMetrics(
        connection('INSTAGRAM'),
        instagramRef(),
        { submittedAt },
      );
      expect(metrics.views).toBe(4200);
    });

    it('reads zero before the first full day and when submittedAt is missing', async () => {
      const early = new FakePlatformMetricsAdapter(
        new FakeClock(new Date('2026-11-01T10:00:00.000Z')),
      );
      await expect(
        early.readMetrics(connection('INSTAGRAM'), instagramRef(), {
          submittedAt,
        }),
      ).resolves.toMatchObject({ views: 0 });
      await expect(
        adapter.readMetrics(connection('INSTAGRAM'), instagramRef()),
      ).resolves.toMatchObject({ views: 0 });
    });

    it('does not go below zero when submittedAt is in the future', async () => {
      const metrics = await adapter.readMetrics(
        connection('INSTAGRAM'),
        instagramRef(),
        { submittedAt: new Date('2026-12-01T00:00:00.000Z') },
      );
      expect(metrics.views).toBe(0);
    });

    it('uses views-N from the handle or the post key', async () => {
      await expect(
        adapter.readMetrics(
          connection('INSTAGRAM', 'haru_views-4320'),
          instagramRef(),
          { submittedAt },
        ),
      ).resolves.toMatchObject({ views: 4320 });
      await expect(
        adapter.readMetrics(connection('INSTAGRAM'), instagramRef('views-0'), {
          submittedAt,
        }),
      ).resolves.toMatchObject({ views: 0 });
    });

    it('uses the handle for a tiktok scenario because the id is only digits', async () => {
      await expect(
        adapter.readMetrics(
          connection('TIKTOK', 'haru_views-1500'),
          tiktokRef(),
        ),
      ).resolves.toMatchObject({ views: 1500 });
    });

    it('sets observedAt to the clock time', async () => {
      const metrics = await adapter.readMetrics(
        connection('INSTAGRAM'),
        instagramRef(),
      );
      expect(metrics.observedAt).toEqual(NOW);
    });
  });

  describe('readMetrics metric names', () => {
    it.each([
      ['INSTAGRAM', instagramRef(), 'views'],
      ['THREADS', threadsRef(), 'views'],
      ['TIKTOK', tiktokRef(), 'view_count'],
    ] as const)(
      'names the views metric of %s as %s',
      async (platform, ref, name) => {
        const metrics = await adapter.readMetrics(connection(platform), ref);
        expect(metrics.viewsMetricName).toBe(name);
        // 정의표와 같은 이름이어야 보상 입력의 출처 추적이 어긋나지 않는다.
        expect(metrics.viewsMetricName).toBe(
          VIEW_DEFINITIONS[platform].metricName,
        );
      },
    );
  });

  describe('readMetrics likes and secondary metrics', () => {
    it('defaults likes to 3% of views rounded down', async () => {
      const metrics = await adapter.readMetrics(
        connection('INSTAGRAM'),
        instagramRef(),
        { submittedAt },
      );
      // 4200 * 0.03 = 126
      expect(metrics.likes).toBe(126);
    });

    it('rounds the default likes down', async () => {
      const metrics = await adapter.readMetrics(
        connection('THREADS', 'haru_views-1999'),
        threadsRef(),
      );
      // 1999 * 0.03 = 59.97
      expect(metrics.likes).toBe(59);
    });

    it('uses likes-N when given, independent of views', async () => {
      const metrics = await adapter.readMetrics(
        connection('TIKTOK', 'haru_views-1000_likes-500'),
        tiktokRef(),
      );
      expect(metrics.views).toBe(1000);
      expect(metrics.likes).toBe(500);
    });

    it('gives instagram comments, saves, shares and reach derived from likes', async () => {
      const metrics = await adapter.readMetrics(
        connection('INSTAGRAM', 'haru_views-10000_likes-200'),
        instagramRef(),
      );
      expect(metrics).toMatchObject({
        likes: 200,
        comments: 20,
        saves: 40,
        shares: 10,
        reach: 8000,
      });
      expect(metrics).not.toHaveProperty('replies');
      expect(metrics).not.toHaveProperty('reposts');
      expect(metrics).not.toHaveProperty('quotes');
    });

    it('gives threads replies, reposts, quotes and shares derived from likes', async () => {
      const metrics = await adapter.readMetrics(
        connection('THREADS', 'haru_views-10000_likes-200'),
        threadsRef(),
      );
      expect(metrics).toMatchObject({
        likes: 200,
        replies: 20,
        reposts: 10,
        quotes: 4,
        shares: 6,
      });
      expect(metrics).not.toHaveProperty('comments');
      expect(metrics).not.toHaveProperty('saves');
      expect(metrics).not.toHaveProperty('reach');
    });

    it('gives tiktok only comments and shares besides likes', async () => {
      const metrics = await adapter.readMetrics(
        connection('TIKTOK', 'haru_views-10000_likes-200'),
        tiktokRef(),
      );
      expect(metrics).toMatchObject({ likes: 200, comments: 20, shares: 10 });
      expect(metrics).not.toHaveProperty('saves');
      expect(metrics).not.toHaveProperty('reach');
      expect(metrics).not.toHaveProperty('replies');
    });
  });

  describe('readMetrics failures', () => {
    it('throws SnsMetricUnavailableError for an unavailable scenario', async () => {
      await expect(
        adapter.readMetrics(
          connection('INSTAGRAM'),
          instagramRef('unavailable1'),
        ),
      ).rejects.toBeInstanceOf(SnsMetricUnavailableError);
    });

    it('throws SnsTokenExpiredError for an expired scenario', async () => {
      await expect(
        adapter.readMetrics(connection('THREADS', 'expired_a'), threadsRef()),
      ).rejects.toBeInstanceOf(SnsTokenExpiredError);
    });

    it('throws SnsRateLimitedError with a 60 second retry hint', async () => {
      const error = await adapter
        .readMetrics(connection('TIKTOK', 'ratelimited_a'), tiktokRef())
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SnsRateLimitedError);
      expect((error as SnsRateLimitedError).retryAfterSeconds).toBe(60);
    });

    it('throws SnsPostNotOwnedError when the platforms differ', async () => {
      await expect(
        adapter.readMetrics(connection('THREADS'), instagramRef()),
      ).rejects.toBeInstanceOf(SnsPostNotOwnedError);
    });

    it('throws SnsPostNotOwnedError for a notmine scenario in the handle or the post key', async () => {
      await expect(
        adapter.readMetrics(
          connection('INSTAGRAM', 'haru_notmine'),
          instagramRef(),
        ),
      ).rejects.toBeInstanceOf(SnsPostNotOwnedError);
      await expect(
        adapter.readMetrics(connection('THREADS'), threadsRef('notmine-1')),
      ).rejects.toBeInstanceOf(SnsPostNotOwnedError);
    });

    it('applies expired before notmine and notmine before ratelimited and unavailable', async () => {
      await expect(
        adapter.readMetrics(
          connection('INSTAGRAM', 'expired_notmine'),
          instagramRef(),
        ),
      ).rejects.toBeInstanceOf(SnsTokenExpiredError);
      await expect(
        adapter.readMetrics(
          connection('INSTAGRAM', 'notmine_ratelimited_unavailable'),
          instagramRef(),
        ),
      ).rejects.toBeInstanceOf(SnsPostNotOwnedError);
    });

    it('does not match views-N or likes-N when a longer word ends with them', async () => {
      const reviews = await adapter.readMetrics(
        connection('INSTAGRAM', 'reviews-5'),
        instagramRef(),
        { submittedAt },
      );
      // 시나리오 값이 아니므로 기본값(제출 후 7일 × 600)이어야 한다.
      expect(reviews.views).toBe(4200);
      const dislikes = await adapter.readMetrics(
        connection('INSTAGRAM', 'dislikes-3_views-1000'),
        instagramRef(),
      );
      expect(dislikes.views).toBe(1000);
      // dislikes-3이 걸렸다면 likes가 3이 된다. 기본값은 views의 3%다.
      expect(dislikes.likes).toBe(30);
    });

    it('still matches views-N and likes-N after a separator or at the start', async () => {
      const metrics = await adapter.readMetrics(
        connection('INSTAGRAM', 'views-200'),
        instagramRef('x_likes-9'),
      );
      expect(metrics.views).toBe(200);
      expect(metrics.likes).toBe(9);
    });

    it('applies expired before the other scenarios', async () => {
      await expect(
        adapter.readMetrics(
          connection('INSTAGRAM', 'expired_unavailable_ratelimited'),
          instagramRef(),
        ),
      ).rejects.toBeInstanceOf(SnsTokenExpiredError);
      // 플랫폼이 달라도 만료가 먼저다(재연결이 먼저 필요하다).
      await expect(
        adapter.readMetrics(connection('THREADS', 'expired'), instagramRef()),
      ).rejects.toBeInstanceOf(SnsTokenExpiredError);
    });

    it('reports a platform mismatch before unavailable and ratelimited', async () => {
      await expect(
        adapter.readMetrics(
          connection('THREADS', 'unavailable_ratelimited'),
          instagramRef(),
        ),
      ).rejects.toBeInstanceOf(SnsPostNotOwnedError);
    });

    it('applies ratelimited before unavailable', async () => {
      await expect(
        adapter.readMetrics(
          connection('INSTAGRAM', 'unavailable_ratelimited'),
          instagramRef(),
        ),
      ).rejects.toBeInstanceOf(SnsRateLimitedError);
    });

    it('matches scenario words case-insensitively', async () => {
      await expect(
        adapter.readMetrics(connection('INSTAGRAM', 'EXPIRED'), instagramRef()),
      ).rejects.toBeInstanceOf(SnsTokenExpiredError);
    });
  });
});

describe('platform metrics error classes', () => {
  it.each([
    [new SnsPersonalAccountError(), 'SnsPersonalAccountError'],
    [new SnsTokenExpiredError(), 'SnsTokenExpiredError'],
    [new SnsRateLimitedError(60), 'SnsRateLimitedError'],
    [new SnsMetricUnavailableError(), 'SnsMetricUnavailableError'],
    [new SnsPostNotOwnedError(), 'SnsPostNotOwnedError'],
  ])('%s keeps its class name as the name', (error, name) => {
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe(name);
  });

  it('keeps a null retry hint on SnsRateLimitedError', () => {
    expect(new SnsRateLimitedError(null).retryAfterSeconds).toBeNull();
  });
});
