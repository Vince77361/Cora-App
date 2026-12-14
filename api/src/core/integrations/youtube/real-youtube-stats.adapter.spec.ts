import { FakeHttpFetch } from '../../../../test/support/fake-http-fetch';
import { RealYoutubeStatsAdapter } from './real-youtube-stats.adapter';
import {
  YoutubeQuotaError,
  YoutubeVideoNotFoundError,
} from './youtube-stats.port';

const KEY = 'test-key-XYZ';
const VIDEOS_URL = 'https://www.googleapis.com/youtube/v3/videos';

function item(statistics: Record<string, string>) {
  return {
    items: [
      {
        id: 'abcDEF_ghi1',
        snippet: {
          channelId: 'UC_channel_1',
          publishedAt: '2026-12-01T03:04:05Z',
        },
        statistics,
      },
    ],
  };
}

function build(http: FakeHttpFetch) {
  return new RealYoutubeStatsAdapter({ http: http.fetch, apiKey: KEY });
}

describe('RealYoutubeStatsAdapter', () => {
  it('reads statistics and snippet in one request and turns number strings into integers', async () => {
    const http = new FakeHttpFetch().on('GET', VIDEOS_URL, () =>
      Response.json(
        item({ viewCount: '12345', likeCount: '67', commentCount: '8' }),
      ),
    );
    const stats = await build(http).readVideo('abcDEF_ghi1');
    expect(stats).toEqual({
      channelId: 'UC_channel_1',
      views: 12345,
      likes: 67,
      comments: 8,
      publishedAt: new Date('2026-12-01T03:04:05Z'),
    });
    const url = new URL(http.requests[0].url);
    expect(url.origin + url.pathname).toBe(VIDEOS_URL);
    expect(url.searchParams.get('part')).toBe('statistics,snippet');
    expect(url.searchParams.get('id')).toBe('abcDEF_ghi1');
    expect(url.searchParams.get('key')).toBe(KEY);
  });

  it('returns null likes and comments when the counts are hidden', async () => {
    const http = new FakeHttpFetch().on('GET', VIDEOS_URL, () =>
      Response.json(item({ viewCount: '5' })),
    );
    const stats = await build(http).readVideo('abcDEF_ghi1');
    expect(stats.views).toBe(5);
    expect(stats.likes).toBeNull();
    expect(stats.comments).toBeNull();
  });

  it('throws YoutubeVideoNotFoundError when items is empty', async () => {
    const http = new FakeHttpFetch().on('GET', VIDEOS_URL, () =>
      Response.json({ items: [] }),
    );
    await expect(build(http).readVideo('abcDEF_ghi1')).rejects.toBeInstanceOf(
      YoutubeVideoNotFoundError,
    );
  });

  it('throws YoutubeQuotaError on 403 quotaExceeded', async () => {
    const http = new FakeHttpFetch().on('GET', VIDEOS_URL, () =>
      Response.json(
        { error: { code: 403, errors: [{ reason: 'quotaExceeded' }] } },
        { status: 403 },
      ),
    );
    await expect(build(http).readVideo('abcDEF_ghi1')).rejects.toBeInstanceOf(
      YoutubeQuotaError,
    );
  });

  it('throws YoutubeQuotaError on a 500', async () => {
    const http = new FakeHttpFetch().on(
      'GET',
      VIDEOS_URL,
      () => new Response('boom', { status: 500 }),
    );
    await expect(build(http).readVideo('abcDEF_ghi1')).rejects.toBeInstanceOf(
      YoutubeQuotaError,
    );
  });

  it('does not treat other 403 reasons as a quota problem', async () => {
    const http = new FakeHttpFetch().on('GET', VIDEOS_URL, () =>
      Response.json(
        { error: { code: 403, errors: [{ reason: 'forbidden' }] } },
        { status: 403 },
      ),
    );
    const error = await build(http)
      .readVideo('abcDEF_ghi1')
      .catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(YoutubeQuotaError);
    expect(error).toBeInstanceOf(Error);
  });

  it('rejects a malformed video id without calling out', async () => {
    const http = new FakeHttpFetch();
    await expect(build(http).readVideo('short')).rejects.toBeInstanceOf(
      YoutubeVideoNotFoundError,
    );
    expect(http.requests).toHaveLength(0);
  });

  it('rejects a body without a view count as an invalid response', async () => {
    const http = new FakeHttpFetch().on('GET', VIDEOS_URL, () =>
      Response.json(item({ likeCount: '1' })),
    );
    await expect(build(http).readVideo('abcDEF_ghi1')).rejects.toThrow();
  });

  describe('api key secrecy', () => {
    const cases: Array<[string, (http: FakeHttpFetch) => FakeHttpFetch]> = [
      [
        'quota',
        (h) =>
          h.on('GET', VIDEOS_URL, () =>
            Response.json(
              { error: { errors: [{ reason: 'quotaExceeded' }] } },
              { status: 403 },
            ),
          ),
      ],
      [
        'server error',
        (h) =>
          h.on('GET', VIDEOS_URL, () => new Response('x', { status: 500 })),
      ],
      [
        'bad request',
        (h) =>
          h.on('GET', VIDEOS_URL, () => new Response('x', { status: 400 })),
      ],
      [
        'invalid body',
        (h) => h.on('GET', VIDEOS_URL, () => Response.json({ nope: true })),
      ],
      [
        'network failure',
        (h) =>
          h.on('GET', VIDEOS_URL, () => {
            throw new Error(`connect failed ${VIDEOS_URL}?key=${KEY}`);
          }),
      ],
    ];
    it.each(cases)(
      'never puts the key in the error for %s',
      async (_n, arm) => {
        const http = arm(new FakeHttpFetch());
        const error = await build(http)
          .readVideo('abcDEF_ghi1')
          .catch((e: unknown) => e);
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).not.toContain(KEY);
        expect(String(error)).not.toContain(KEY);
        expect(JSON.stringify(error)).not.toContain(KEY);
        expect((error as Error).cause).toBeUndefined();
      },
    );
  });
});
