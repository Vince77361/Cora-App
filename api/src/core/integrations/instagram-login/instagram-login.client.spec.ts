import { FakeClock } from '../../../../test/support/fake-clock';
import {
  FakeHttpFetch,
  type FakeHttpRequest,
} from '../../../../test/support/fake-http-fetch';
import { ExternalServiceError } from '../http/external-service-error';
import {
  SnsPersonalAccountError,
  SnsTokenExpiredError,
} from '../platform-metrics';
import {
  INSTAGRAM_MEDIA_PAGE_LIMIT,
  InstagramLoginClient,
} from './instagram-login.client';

const NOW = new Date('2026-12-12T00:00:00.000Z');
const SIXTY_DAYS_SECONDS = 5_184_000;
const GRAPH = 'https://graph.instagram.com/v27.0';
const CONFIG = {
  appId: 'app-id-1',
  appSecret: 'app-secret-1',
  redirectUri: 'https://api.cora.test/sns/oauth/instagram/callback',
};

function setup() {
  const http = new FakeHttpFetch();
  const client = new InstagramLoginClient({
    http: http.fetch,
    clock: new FakeClock(NOW),
    config: CONFIG,
  });
  return { http, client };
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

describe('InstagramLoginClient', () => {
  describe('authorizeUrl', () => {
    it('builds the authorize url with both scopes, state and force_reauth', () => {
      const { client } = setup();
      const raw = client.authorizeUrl('state-1');
      expect(raw.startsWith('https://www.instagram.com/oauth/authorize')).toBe(
        true,
      );
      const params = new URL(raw).searchParams;
      expect(params.get('client_id')).toBe('app-id-1');
      expect(params.get('redirect_uri')).toBe(CONFIG.redirectUri);
      expect(params.get('response_type')).toBe('code');
      expect(params.get('scope')).toBe(
        'instagram_business_basic,instagram_business_manage_insights',
      );
      expect(params.get('state')).toBe('state-1');
      expect(params.get('force_reauth')).toBe('true');
    });
  });

  describe('exchangeCode', () => {
    it('exchanges a code using form fields and accepts both wrapped and flat responses', async () => {
      for (const reply of [
        { data: [{ access_token: 'S', user_id: '1' }] },
        { access_token: 'S', user_id: '1' },
      ]) {
        const { http, client } = setup();
        http.on('POST', 'https://api.instagram.com/oauth/access_token', () =>
          json(reply),
        );
        await expect(client.exchangeCode('code-1')).resolves.toEqual({
          shortToken: 'S',
        });
        const form = new URLSearchParams(String(http.requests[0].body));
        expect(Object.fromEntries(form.entries())).toEqual({
          client_id: 'app-id-1',
          client_secret: 'app-secret-1',
          grant_type: 'authorization_code',
          redirect_uri: CONFIG.redirectUri,
          code: 'code-1',
        });
      }
    });

    it('turns the code exchange error shape into a rejected ExternalServiceError without the detail', async () => {
      const { http, client } = setup();
      http.on('POST', 'https://api.instagram.com/oauth/access_token', () =>
        json(
          {
            error_type: 'OAuthException',
            code: 400,
            error_message: 'Matching code was not found: code-1',
          },
          400,
        ),
      );
      const error = await client
        .exchangeCode('code-1')
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ExternalServiceError);
      expect(error).toMatchObject({ kind: 'REJECTED', status: 400 });
      expect((error as Error).message).not.toContain('code-1');
    });

    it('rejects a success response without an access token as INVALID_RESPONSE', async () => {
      const { http, client } = setup();
      http.on('POST', 'https://api.instagram.com/oauth/access_token', () =>
        json({ data: [] }),
      );
      await expect(client.exchangeCode('c')).rejects.toMatchObject({
        kind: 'INVALID_RESPONSE',
      });
    });
  });

  describe('token lifetime', () => {
    it('computes expiresAt from expires_in on long-lived exchange and refresh', async () => {
      const { http, client } = setup();
      http
        .on('GET', 'https://graph.instagram.com/access_token', () =>
          json({
            access_token: 'LONG',
            token_type: 'bearer',
            expires_in: SIXTY_DAYS_SECONDS,
          }),
        )
        .on('GET', 'https://graph.instagram.com/refresh_access_token', () =>
          json({
            access_token: 'LONGER',
            token_type: 'bearer',
            expires_in: SIXTY_DAYS_SECONDS,
          }),
        );
      const expected = new Date(NOW.getTime() + SIXTY_DAYS_SECONDS * 1000);
      await expect(client.exchangeLongLived('SHORT')).resolves.toEqual({
        accessToken: 'LONG',
        expiresAt: expected,
      });
      await expect(client.refresh('LONG')).resolves.toEqual({
        accessToken: 'LONGER',
        expiresAt: expected,
      });

      const exchange = new URL(http.requests[0].url).searchParams;
      expect(exchange.get('grant_type')).toBe('ig_exchange_token');
      expect(exchange.get('client_secret')).toBe('app-secret-1');
      expect(exchange.get('access_token')).toBe('SHORT');
      const refresh = new URL(http.requests[1].url).searchParams;
      expect(refresh.get('grant_type')).toBe('ig_refresh_token');
      expect(refresh.get('access_token')).toBe('LONG');
    });

    it('maps an expired token on refresh to SnsTokenExpiredError without the url in the message', async () => {
      const { http, client } = setup();
      http.on('GET', 'https://graph.instagram.com/refresh_access_token', () =>
        json({ error: { message: 'Session has expired', code: 190 } }, 400),
      );
      const error = await client
        .refresh('LONG-SECRET')
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SnsTokenExpiredError);
      expect(String(error)).not.toContain('LONG-SECRET');
    });
  });

  describe('me', () => {
    const profile = {
      user_id: '17841400000000000',
      username: 'cora_creator',
      account_type: 'Media_Creator',
      followers_count: 1234,
    };

    it('reads me fields from flat or data-wrapped responses', async () => {
      for (const reply of [profile, { data: [profile] }]) {
        const { http, client } = setup();
        http.on('GET', `${GRAPH}/me`, () => json(reply));
        await expect(client.me('T')).resolves.toEqual({
          userId: '17841400000000000',
          username: 'cora_creator',
          accountType: 'Media_Creator',
          followers: 1234,
        });
      }
    });

    it('returns null followers when the field is missing', async () => {
      const { http, client } = setup();
      http.on('GET', `${GRAPH}/me`, () =>
        json({ ...profile, followers_count: undefined }),
      );
      await expect(client.me('T')).resolves.toMatchObject({ followers: null });
    });

    it('accepts a business account and throws SnsPersonalAccountError for any other type', async () => {
      const business = setup();
      business.http.on('GET', `${GRAPH}/me`, () =>
        json({ ...profile, account_type: 'BUSINESS' }),
      );
      await expect(business.client.me('T')).resolves.toMatchObject({
        accountType: 'BUSINESS',
      });

      const personal = setup();
      personal.http.on('GET', `${GRAPH}/me`, () =>
        json({ ...profile, account_type: 'Personal' }),
      );
      await expect(personal.client.me('T')).rejects.toBeInstanceOf(
        SnsPersonalAccountError,
      );
    });
  });

  describe('findMediaByShortcode', () => {
    const page = (
      items: { id: string; shortcode?: string; permalink?: string }[],
      paging?: unknown,
    ) => json({ data: items, ...(paging ? { paging } : {}) });

    it('pages media via paging.next then cursors.after and matches shortcode or permalink', async () => {
      const { http, client } = setup();
      http.on('GET', `${GRAPH}/17841400000000000/media`, (req) => {
        const after = new URL(req.url).searchParams.get('after');
        if (after === null) {
          return page([{ id: 'm1', shortcode: 'AAA' }], {
            cursors: { after: 'CURSOR-1' },
            next: `${GRAPH}/17841400000000000/media?fields=x&limit=50&after=NEXT-1&access_token=LEAK`,
          });
        }
        if (after === 'NEXT-1') {
          return page([{ id: 'm2', shortcode: 'BBB' }], {
            cursors: { after: 'CURSOR-2' },
          });
        }
        return page(
          [
            {
              id: 'm3',
              permalink: 'https://www.instagram.com/reel/CCC_c-1/',
            },
          ],
          { cursors: { after: 'CURSOR-3' } },
        );
      });

      await expect(
        client.findMediaByShortcode('T', '17841400000000000', 'CCC_c-1'),
      ).resolves.toEqual({ id: 'm3' });
      const afters = http.requests.map((r: FakeHttpRequest) =>
        new URL(r.url).searchParams.get('after'),
      );
      expect(afters).toEqual([null, 'NEXT-1', 'CURSOR-2']);
      // paging.next에 토큰이 딸려 와도 쿼리로 다시 보내지 않는다.
      expect(http.requests.every((r) => !r.url.includes('access_token'))).toBe(
        true,
      );
      const first = new URL(http.requests[0].url).searchParams;
      expect(first.get('limit')).toBe('50');
      expect(first.get('fields')).toBe(
        'id,shortcode,permalink,media_type,timestamp',
      );
    });

    it('matches a shortcode found directly on a media item', async () => {
      const { http, client } = setup();
      http.on('GET', `${GRAPH}/u1/media`, () =>
        page([{ id: 'm1', shortcode: 'AAA' }]),
      );
      await expect(
        client.findMediaByShortcode('T', 'u1', 'AAA'),
      ).resolves.toEqual({ id: 'm1' });
    });

    it('returns null when the last page is empty', async () => {
      const { http, client } = setup();
      http.on('GET', `${GRAPH}/u1/media`, () => page([]));
      await expect(
        client.findMediaByShortcode('T', 'u1', 'AAA'),
      ).resolves.toBeNull();
      expect(http.requests).toHaveLength(1);
    });

    it('does not follow a paging.next that points to another host', async () => {
      const { http, client } = setup();
      http.on('GET', `${GRAPH}/u1/media`, () =>
        page([{ id: 'm1', shortcode: 'AAA' }], {
          next: 'https://evil.example/steal?after=x',
        }),
      );
      await expect(
        client.findMediaByShortcode('T', 'u1', 'ZZZ'),
      ).resolves.toBeNull();
      expect(http.requests).toHaveLength(1);
    });

    it('stops after the page limit', async () => {
      const { http, client } = setup();
      let n = 0;
      http.on('GET', `${GRAPH}/u1/media`, () => {
        n += 1;
        return page([{ id: `m${n}`, shortcode: `S${n}` }], {
          cursors: { after: `C${n}` },
          next: `${GRAPH}/u1/media?after=C${n}`,
        });
      });
      // 11쪽째에만 찾는 글이 있어도 10쪽에서 멈춘다.
      await expect(
        client.findMediaByShortcode('T', 'u1', 'S11'),
      ).resolves.toBeNull();
      expect(INSTAGRAM_MEDIA_PAGE_LIMIT).toBe(10);
      expect(http.requests).toHaveLength(10);
    });
  });

  describe('insights', () => {
    const metric = (name: string, value: number) => ({
      name,
      period: 'lifetime',
      values: [{ value }],
    });

    it('reads the metrics and renames nothing at this layer', async () => {
      const { http, client } = setup();
      http.on('GET', `${GRAPH}/m1/insights`, () =>
        json({
          data: [
            metric('views', 15320),
            metric('reach', 11040),
            metric('likes', 120),
            metric('comments', 8),
            metric('saved', 31),
            metric('shares', 12),
            metric('total_interactions', 171),
          ],
        }),
      );
      await expect(client.insights('T', 'm1')).resolves.toEqual({
        views: 15320,
        reach: 11040,
        likes: 120,
        comments: 8,
        saved: 31,
        shares: 12,
      });
      expect(new URL(http.requests[0].url).searchParams.get('metric')).toBe(
        'views,reach,likes,comments,saved,shares',
      );
    });

    it('returns null views when insights data is empty or views is missing', async () => {
      const empty = setup();
      empty.http.on('GET', `${GRAPH}/m1/insights`, () => json({ data: [] }));
      const none = await empty.client.insights('T', 'm1');
      expect(none).toEqual({});
      expect(none.views ?? null).toBeNull();

      const partial = setup();
      partial.http.on('GET', `${GRAPH}/m1/insights`, () =>
        json({ data: [metric('likes', 3), { name: 'views', values: [] }] }),
      );
      const result = await partial.client.insights('T', 'm1');
      expect(result).toEqual({ likes: 3 });
      expect(result.views ?? null).toBeNull();
    });
  });

  describe('graph calls', () => {
    it('sends the access token in the Authorization header, not the query, for graph calls', async () => {
      const { http, client } = setup();
      http
        .on('GET', `${GRAPH}/me`, () =>
          json({
            user_id: 'u1',
            username: 'u',
            account_type: 'Business',
          }),
        )
        .on('GET', `${GRAPH}/u1/media`, () =>
          json({ data: [{ id: 'm1', shortcode: 'AAA' }] }),
        )
        .on('GET', `${GRAPH}/m1/insights`, () => json({ data: [] }));
      await client.me('TOKEN-XYZ');
      await client.findMediaByShortcode('TOKEN-XYZ', 'u1', 'AAA');
      await client.insights('TOKEN-XYZ', 'm1');
      expect(http.requests).toHaveLength(3);
      for (const req of http.requests) {
        expect(req.url).not.toContain('access_token');
        expect(req.url).not.toContain('TOKEN-XYZ');
        expect(req.headers.authorization).toBe('Bearer TOKEN-XYZ');
      }
    });

    it('maps a graph error body to a port error and never leaks the token', async () => {
      const { http, client } = setup();
      http.on('GET', `${GRAPH}/me`, () =>
        json(
          { error: { message: 'bad token EAAC-TOKEN-123', code: 190 } },
          400,
        ),
      );
      const error = await client.me('EAAC-TOKEN-123').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SnsTokenExpiredError);
      expect(String(error)).not.toContain('EAAC-TOKEN-123');
    });

    it('maps a network failure to ExternalServiceError without the url', async () => {
      const { http, client } = setup();
      http.on('GET', `${GRAPH}/me`, () => {
        throw new TypeError('fetch failed EAAC-TOKEN-123');
      });
      const error = await client.me('EAAC-TOKEN-123').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ExternalServiceError);
      expect(error).toMatchObject({ kind: 'UNAVAILABLE' });
      expect(String(error)).not.toContain('EAAC-TOKEN-123');
    });
  });
});
