import { FakeClock } from '../../../../test/support/fake-clock';
import { FakeHttpFetch } from '../../../../test/support/fake-http-fetch';
import { instagramContract } from '../../../../test/support/port-contracts/instagram.contract';
import { AppError } from '../../common/errors/app-error';
import { SafeGetError, type safeGet } from '../blog-feed/safe-get';
import { SnsPersonalAccountError } from '../platform-metrics';
import { InstagramLoginClient } from './instagram-login.client';
import { InstagramPortfolioAdapter } from './instagram-portfolio.adapter';

const GRAPH = 'https://graph.instagram.com/v27.0';
const USER = '17841400000000000';
const CDN = 'https://scontent-ssn1-1.cdninstagram.com';

type SafeGetResult = Awaited<ReturnType<typeof safeGet>>;

function setup(
  download: (url: URL) => SafeGetResult | SafeGetError = () => ({
    status: 200,
    contentType: 'image/jpeg',
    body: Buffer.from('jpeg-bytes'),
  }),
) {
  const http = new FakeHttpFetch();
  const downloaded: string[] = [];
  const client = new InstagramLoginClient({
    http: http.fetch,
    clock: new FakeClock(new Date('2026-12-12T00:00:00.000Z')),
    config: {
      appId: 'app-id',
      appSecret: 'app-secret',
      redirectUri: 'https://api.cora.test/sns/oauth/instagram/callback',
    },
    safeGetFn: (url) => {
      downloaded.push(url.href);
      const result = download(url);
      return result instanceof SafeGetError
        ? Promise.reject(result)
        : Promise.resolve(result);
    },
  });
  const adapter = new InstagramPortfolioAdapter({ client });
  return { http, adapter, downloaded };
}

const me = (extra: Record<string, unknown> = {}) =>
  Response.json({
    user_id: USER,
    username: 'cora_creator',
    account_type: 'MEDIA_CREATOR',
    followers_count: 1234,
    ...extra,
  });

describe('InstagramPortfolioAdapter', () => {
  it('listPosts maps IMAGE/VIDEO/CAROUSEL_ALBUM to PHOTO/VIDEO (carousel first child), drops posts without media_url, durationSec null', async () => {
    const { http, adapter } = setup();
    http
      .on('GET', `${GRAPH}/me`, () => me())
      .on('GET', `${GRAPH}/${USER}/media`, () =>
        Response.json({
          data: [
            {
              id: 'p1',
              media_type: 'IMAGE',
              caption: '성수동 카페\n두 번째 줄',
              media_url: `${CDN}/p1.jpg?sig=a`,
            },
            {
              id: 'v1',
              media_type: 'VIDEO',
              media_url: `${CDN}/v1.mp4?sig=b`,
              thumbnail_url: `${CDN}/v1.jpg?sig=c`,
            },
            {
              id: 'album',
              media_type: 'CAROUSEL_ALBUM',
              children: {
                data: [
                  { media_type: 'IMAGE', media_url: `${CDN}/first.jpg?sig=d` },
                  { media_type: 'IMAGE', media_url: `${CDN}/second.jpg` },
                ],
              },
            },
            // 저작권 음원 영상은 media_url이 빠진다.
            {
              id: 'muted',
              media_type: 'VIDEO',
              thumbnail_url: `${CDN}/muted.jpg`,
            },
          ],
        }),
      );

    const posts = await adapter.listPosts('TOKEN');

    expect(posts).toEqual([
      {
        id: 'p1',
        kind: 'PHOTO',
        caption: '성수동 카페\n두 번째 줄',
        thumbnailUrl: `${CDN}/p1.jpg?sig=a`,
        durationSec: null,
        sizeBytes: null,
      },
      {
        id: 'v1',
        kind: 'VIDEO',
        caption: null,
        thumbnailUrl: `${CDN}/v1.jpg?sig=c`,
        durationSec: null,
        sizeBytes: null,
      },
      {
        id: 'album',
        kind: 'PHOTO',
        caption: null,
        thumbnailUrl: `${CDN}/first.jpg?sig=d`,
        durationSec: null,
        sizeBytes: null,
      },
    ]);
    // 미디어 조회의 {ig-user-id}는 /me의 user_id다. 최근 30건만 읽는다.
    const mediaRequest = http.requests[1];
    expect(new URL(mediaRequest.url).searchParams.get('limit')).toBe('30');
    expect(mediaRequest.headers.authorization).toBe('Bearer TOKEN');
  });

  it('listPosts and fetchMedia need a token', async () => {
    const { adapter } = setup();
    await expect(adapter.listPosts(null)).rejects.toBeInstanceOf(AppError);
    await expect(adapter.fetchMedia(null, 'p1')).rejects.toBeInstanceOf(
      AppError,
    );
  });

  it('listPosts passes a personal account error through', async () => {
    const { http, adapter } = setup();
    http.on('GET', `${GRAPH}/me`, () => me({ account_type: 'PERSONAL' }));
    await expect(adapter.listPosts('TOKEN')).rejects.toBeInstanceOf(
      SnsPersonalAccountError,
    );
  });

  it('fetchFollowers reads followers_count', async () => {
    const { http, adapter } = setup();
    http.on('GET', `${GRAPH}/me`, () => me());
    await expect(adapter.fetchFollowers('TOKEN')).resolves.toBe(1234);
    expect(http.requests[0].headers.authorization).toBe('Bearer TOKEN');
  });

  it('fetchFollowers fails with INVALID_RESPONSE when followers_count is missing', async () => {
    const { http, adapter } = setup();
    http.on('GET', `${GRAPH}/me`, () => {
      const body = {
        user_id: USER,
        username: 'cora_creator',
        account_type: 'BUSINESS',
      };
      return Response.json(body);
    });
    await expect(adapter.fetchFollowers('TOKEN')).rejects.toMatchObject({
      kind: 'INVALID_RESPONSE',
    });
  });

  it('fetchMedia downloads the media or the thumbnail url of the post with a fresh lookup', async () => {
    const { http, adapter, downloaded } = setup((url) => ({
      status: 200,
      contentType: url.pathname.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg',
      body: Buffer.from(url.pathname),
    }));
    http.on('GET', `${GRAPH}/v1`, () =>
      Response.json({
        id: 'v1',
        media_type: 'VIDEO',
        media_url: `${CDN}/v1.mp4?sig=b`,
        thumbnail_url: `${CDN}/v1.jpg?sig=c`,
      }),
    );

    const video = await adapter.fetchMedia('TOKEN', 'v1', 'MEDIA');
    const frame = await adapter.fetchMedia('TOKEN', 'v1', 'THUMBNAIL');
    const defaulted = await adapter.fetchMedia('TOKEN', 'v1');

    expect(video).toEqual({
      bytes: Buffer.from('/v1.mp4'),
      contentType: 'video/mp4',
    });
    expect(frame.contentType).toBe('image/jpeg');
    expect(defaulted.contentType).toBe('video/mp4');
    expect(downloaded).toEqual([
      `${CDN}/v1.mp4?sig=b`,
      `${CDN}/v1.jpg?sig=c`,
      `${CDN}/v1.mp4?sig=b`,
    ]);
  });

  it('fetchMedia fails with INVALID_RESPONSE when the post has no usable media url', async () => {
    const { http, adapter, downloaded } = setup();
    http.on('GET', `${GRAPH}/gone`, () =>
      Response.json({ id: 'gone', media_type: 'VIDEO' }),
    );
    await expect(adapter.fetchMedia('TOKEN', 'gone')).rejects.toMatchObject({
      kind: 'INVALID_RESPONSE',
    });
    expect(downloaded).toEqual([]);
  });

  it('fetchMedia only downloads https from *.cdninstagram.com or *.fbcdn.net and does not follow redirects', async () => {
    for (const mediaUrl of [
      'http://scontent.cdninstagram.com/a.jpg',
      'https://example.com/a.jpg',
      'https://scontent.cdninstagram.com.evil.example/a.jpg',
      'https://169.254.169.254/latest/meta-data',
    ]) {
      const { http, adapter, downloaded } = setup();
      http.on('GET', `${GRAPH}/p1`, () =>
        Response.json({ id: 'p1', media_type: 'IMAGE', media_url: mediaUrl }),
      );
      await expect(adapter.fetchMedia('TOKEN', 'p1')).rejects.toMatchObject({
        kind: 'INVALID_RESPONSE',
      });
      expect(downloaded).toEqual([]);
    }
    for (const host of ['scontent.cdninstagram.com', 'scontent.xx.fbcdn.net']) {
      const { http, adapter, downloaded } = setup();
      http.on('GET', `${GRAPH}/p1`, () =>
        Response.json({
          id: 'p1',
          media_type: 'IMAGE',
          media_url: `https://${host}/a.jpg`,
        }),
      );
      await adapter.fetchMedia('TOKEN', 'p1');
      expect(downloaded).toEqual([`https://${host}/a.jpg`]);
    }
    // 리다이렉트 응답은 따라가지 않고 실패로 끝난다.
    const redirected = setup(() => new SafeGetError('redirect'));
    redirected.http.on('GET', `${GRAPH}/p1`, () =>
      Response.json({
        id: 'p1',
        media_type: 'IMAGE',
        media_url: `${CDN}/a.jpg`,
      }),
    );
    await expect(
      redirected.adapter.fetchMedia('TOKEN', 'p1'),
    ).rejects.toMatchObject({ kind: 'INVALID_RESPONSE' });
  });

  it('fetchMedia rejects bodies over 100MB and unexpected content types', async () => {
    const tooLarge = setup(() => new SafeGetError('too_large'));
    const wrongType = setup(() => ({
      status: 200,
      contentType: 'text/html',
      body: Buffer.from('<html>'),
    }));
    for (const { http, adapter } of [tooLarge, wrongType]) {
      http.on('GET', `${GRAPH}/p1`, () =>
        Response.json({
          id: 'p1',
          media_type: 'IMAGE',
          media_url: `${CDN}/a.jpg?sig=SECRETSIG`,
        }),
      );
      const error = await adapter
        .fetchMedia('TOKEN', 'p1')
        .catch((e: unknown) => e);
      expect(error).toMatchObject({ kind: 'INVALID_RESPONSE' });
      // 서명이 든 주소와 토큰은 오류에 실리지 않는다.
      expect(String(error)).not.toContain('SECRETSIG');
      expect(String(error)).not.toContain('TOKEN');
    }
  });
});

describe('InstagramPortfolioAdapter port contract', () => {
  instagramContract(() => {
    const { http, adapter } = setup();
    http
      .on('GET', `${GRAPH}/me`, () => me())
      .on('GET', `${GRAPH}/${USER}/media`, () =>
        Response.json({
          data: [
            {
              id: 'v1',
              media_type: 'VIDEO',
              media_url: `${CDN}/v1.mp4`,
              thumbnail_url: `${CDN}/v1.jpg`,
            },
          ],
        }),
      )
      .on('GET', `${GRAPH}/v1`, () =>
        Response.json({
          id: 'v1',
          media_type: 'VIDEO',
          media_url: `${CDN}/v1.mp4`,
          thumbnail_url: `${CDN}/v1.jpg`,
        }),
      );
    return Promise.resolve({ port: adapter, token: 'TOKEN', followers: 1234 });
  });
});
