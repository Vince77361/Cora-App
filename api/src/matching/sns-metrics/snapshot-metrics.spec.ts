import { PostMetrics } from '../../core/integrations/platform-metrics';
import { buildSnapshotMetrics, parseSnapshotMetrics } from './snapshot-metrics';

const metrics = (patch: Partial<PostMetrics> = {}): PostMetrics => ({
  views: 10_000,
  viewsMetricName: 'view_count',
  observedAt: new Date('2026-11-23T00:00:00.000Z'),
  ...patch,
});

describe('buildSnapshotMetrics', () => {
  it('builds YouTube Shorts metrics from viewCount, likes and comments', () => {
    const built = buildSnapshotMetrics(
      'YOUTUBE',
      metrics({
        views: 1200,
        viewsMetricName: 'viewCount',
        likes: 80,
        comments: 5,
      }),
      { previousViews: 1000 },
    );
    expect(built).toEqual({
      v: 1,
      platform: 'YOUTUBE',
      viewsMetricName: 'viewCount',
      likes: 80,
      comments: 5,
      anomalies: [],
    });
  });

  it('keeps clicks as a count key when a click-based platform provides it', () => {
    const built = buildSnapshotMetrics(
      'NAVER_BLOG',
      metrics({ views: 300, viewsMetricName: 'clicks', clicks: 300 }),
      { previousViews: null },
    );
    expect(built.clicks).toBe(300);
    expect(
      parseSnapshotMetrics(JSON.parse(JSON.stringify(built)))?.clicks,
    ).toBe(300);
  });

  describe('clicks as the counting unit', () => {
    const clicks = (n: number) =>
      metrics({ views: n, viewsMetricName: 'clicks', clicks: n });

    it('uses the clicks as the primary value even though the blog platforms have no view metric', () => {
      const built = buildSnapshotMetrics('NAVER_BLOG', clicks(400), {
        previousViews: 40,
        unit: 'CLICK',
      });
      expect(built.anomalies).toEqual(['DAILY_JUMP']);
    });

    it('flags a daily jump at 10 times and at least 300 clicks, not at the view threshold', () => {
      const flagged = (views: number, previousViews: number) =>
        buildSnapshotMetrics('TISTORY', clicks(views), {
          previousViews,
          unit: 'CLICK',
        }).anomalies;
      expect(flagged(300, 30)).toEqual(['DAILY_JUMP']);
      expect(flagged(299, 29)).toEqual([]);
      expect(flagged(299, 10)).toEqual([]);
      expect(flagged(1000, 101)).toEqual([]);
    });

    it('flags clicks that went down', () => {
      expect(
        buildSnapshotMetrics('NAVER_BLOG', clicks(5), {
          previousViews: 9,
          unit: 'CLICK',
        }).anomalies,
      ).toEqual(['VIEWS_DECREASED']);
    });

    it('does not judge anomalies for a broken click count', () => {
      const built = buildSnapshotMetrics('NAVER_BLOG', clicks(-1), {
        previousViews: 5,
        unit: 'CLICK',
      });
      expect(built.anomalies).toEqual([]);
      expect(built.clicks).toBeUndefined();
    });

    it('keeps the view thresholds for views and when no unit is given', () => {
      expect(
        buildSnapshotMetrics(
          'YOUTUBE',
          metrics({ views: 400, viewsMetricName: 'viewCount' }),
          { previousViews: 40, unit: 'VIEW' },
        ).anomalies,
      ).toEqual([]);
      expect(
        buildSnapshotMetrics(
          'YOUTUBE',
          metrics({ views: 9000, viewsMetricName: 'viewCount' }),
          { previousViews: 400 },
        ).anomalies,
      ).toEqual(['DAILY_JUMP']);
    });
  });

  it('builds TikTok metrics without keys the platform did not give', () => {
    const built = buildSnapshotMetrics(
      'TIKTOK',
      metrics({ likes: 500, comments: 12, shares: 6 }),
      { previousViews: null },
    );
    expect(built).toEqual({
      v: 1,
      platform: 'TIKTOK',
      viewsMetricName: 'view_count',
      likes: 500,
      comments: 12,
      shares: 6,
      anomalies: [],
    });
    expect(Object.keys(built)).not.toContain('saves');
    expect(Object.keys(built)).not.toContain('reach');
    expect(JSON.parse(JSON.stringify(built))).toEqual(built);
  });

  it('builds Instagram metrics with saves and reach', () => {
    const built = buildSnapshotMetrics(
      'INSTAGRAM',
      metrics({
        views: 3000,
        viewsMetricName: 'views',
        likes: 300,
        comments: 4,
        shares: 2,
        saves: 9,
        reach: 2500,
      }),
      { previousViews: 2500 },
    );
    expect(built).toEqual({
      v: 1,
      platform: 'INSTAGRAM',
      viewsMetricName: 'views',
      likes: 300,
      comments: 4,
      shares: 2,
      saves: 9,
      reach: 2500,
      anomalies: [],
    });
  });

  it('builds Threads metrics with replies, reposts and quotes', () => {
    const built = buildSnapshotMetrics(
      'THREADS',
      metrics({
        views: 800,
        viewsMetricName: 'views',
        likes: 40,
        replies: 3,
        reposts: 2,
        quotes: 1,
      }),
      { previousViews: null },
    );
    expect(built).toMatchObject({ replies: 3, reposts: 2, quotes: 1 });
  });

  it('does not put observedAt or views into metrics', () => {
    const built = buildSnapshotMetrics('TIKTOK', metrics(), {
      previousViews: null,
    });
    expect(built).not.toHaveProperty('observedAt');
    expect(built).not.toHaveProperty('views');
  });

  it('flags a decrease from the previous day', () => {
    const built = buildSnapshotMetrics('TIKTOK', metrics({ views: 900 }), {
      previousViews: 1000,
    });
    expect(built.anomalies).toContain('VIEWS_DECREASED');
  });

  it('flags low engagement only when likes are known', () => {
    const withLikes = buildSnapshotMetrics(
      'TIKTOK',
      metrics({ views: 10_000, likes: 1 }),
      { previousViews: null },
    );
    expect(withLikes.anomalies).toEqual(['LOW_ENGAGEMENT']);
    const withoutLikes = buildSnapshotMetrics(
      'TIKTOK',
      metrics({ views: 10_000 }),
      { previousViews: null },
    );
    expect(withoutLikes.anomalies).toEqual([]);
  });

  it('never flags SPIKE_VS_USUAL because usual views are not known at snapshot time', () => {
    const built = buildSnapshotMetrics(
      'TIKTOK',
      metrics({ views: 1_000_000, likes: 50_000 }),
      { previousViews: null },
    );
    expect(built.anomalies).not.toContain('SPIKE_VS_USUAL');
  });

  it('swallows an anomaly calculation error and leaves anomalies empty', () => {
    const built = buildSnapshotMetrics(
      'TIKTOK',
      metrics({ views: 5000, likes: 10 }),
      { previousViews: 1.5 },
    );
    expect(built.anomalies).toEqual([]);
    expect(built.platform).toBe('TIKTOK');
  });

  it('leaves anomalies empty when there is no primary views value', () => {
    const built = buildSnapshotMetrics('TIKTOK', metrics({ views: null }), {
      previousViews: 100,
    });
    expect(built.anomalies).toEqual([]);
  });

  it('leaves out metric values that are not non-negative safe integers', () => {
    const built = buildSnapshotMetrics(
      'TIKTOK',
      metrics({ likes: -3, comments: 2.5, shares: 4 }),
      { previousViews: null },
    );
    expect(built).not.toHaveProperty('likes');
    expect(built).not.toHaveProperty('comments');
    expect(built.shares).toBe(4);
  });
});

describe('parseSnapshotMetrics', () => {
  const valid = {
    v: 1,
    platform: 'TIKTOK',
    viewsMetricName: 'view_count',
    likes: 126,
    comments: 12,
    anomalies: ['LOW_ENGAGEMENT'],
  };

  it('round-trips what buildSnapshotMetrics made', () => {
    const built = buildSnapshotMetrics(
      'INSTAGRAM',
      metrics({
        views: 2000,
        viewsMetricName: 'views',
        likes: 1,
        saves: 3,
      }),
      { previousViews: 3000 },
    );
    const stored: unknown = JSON.parse(JSON.stringify(built));
    expect(parseSnapshotMetrics(stored)).toEqual(built);
  });

  it('parses a valid object', () => {
    expect(parseSnapshotMetrics(valid)).toEqual(valid);
  });

  it('returns null for an unknown version', () => {
    expect(parseSnapshotMetrics({ ...valid, v: 2 })).toBeNull();
  });

  it.each([null, undefined, 'x', 3, true, [], [valid]])(
    'returns null for a non-object (%p)',
    (input) => {
      expect(parseSnapshotMetrics(input)).toBeNull();
    },
  );

  it.each([
    ['unknown platform', { platform: 'MYSPACE' }],
    ['missing platform', { platform: undefined }],
    ['non-string metric name', { viewsMetricName: 3 }],
    ['missing metric name', { viewsMetricName: undefined }],
    ['non-array anomalies', { anomalies: 'LOW_ENGAGEMENT' }],
    ['missing anomalies', { anomalies: undefined }],
  ])('returns null for a wrong shape: %s', (_label, patch) => {
    expect(parseSnapshotMetrics({ ...valid, ...patch })).toBeNull();
  });

  it('drops negative, fractional and non-numeric metric keys and keeps the rest', () => {
    const parsed = parseSnapshotMetrics({
      ...valid,
      likes: -1,
      comments: 1.5,
      shares: '7',
      saves: Number.MAX_SAFE_INTEGER + 2,
      reach: 0,
    });
    expect(parsed).not.toBeNull();
    expect(parsed).not.toHaveProperty('likes');
    expect(parsed).not.toHaveProperty('comments');
    expect(parsed).not.toHaveProperty('shares');
    expect(parsed).not.toHaveProperty('saves');
    expect(parsed?.reach).toBe(0);
    expect(parsed?.viewsMetricName).toBe('view_count');
  });

  it('keeps only known anomaly flags', () => {
    const parsed = parseSnapshotMetrics({
      ...valid,
      anomalies: ['DAILY_JUMP', 'FUTURE_FLAG', 3, 'VIEWS_DECREASED'],
    });
    expect(parsed?.anomalies).toEqual(['DAILY_JUMP', 'VIEWS_DECREASED']);
  });

  it('removes duplicate anomaly flags', () => {
    const parsed = parseSnapshotMetrics({
      ...valid,
      anomalies: ['DAILY_JUMP', 'DAILY_JUMP'],
    });
    expect(parsed?.anomalies).toEqual(['DAILY_JUMP']);
  });

  it('never leaves an undefined key that would vanish in JSON', () => {
    const parsed = parseSnapshotMetrics(valid);
    expect(parsed).not.toBeNull();
    for (const value of Object.values(parsed as object)) {
      expect(value).not.toBeUndefined();
    }
    expect(JSON.parse(JSON.stringify(parsed))).toEqual(parsed);
  });

  it('does not copy unknown extra keys', () => {
    const parsed = parseSnapshotMetrics({ ...valid, secret: 'x' });
    expect(parsed).not.toHaveProperty('secret');
  });
});
