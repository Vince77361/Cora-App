import { FakeClock } from '../../../../test/support/fake-clock';
import { FakeHttpFetch } from '../../../../test/support/fake-http-fetch';
import { SnsConnectPort } from '../platform-metrics';
import { InstagramConnectAdapter } from './instagram-connect.adapter';
import { InstagramLoginClient } from './instagram-login.client';

const NOW = new Date('2026-12-12T00:00:00.000Z');
const GRAPH = 'https://graph.instagram.com';
const SIXTY_DAYS_MS = 5_184_000 * 1000;

function setup() {
  const http = new FakeHttpFetch();
  const client = new InstagramLoginClient({
    http: http.fetch,
    clock: new FakeClock(NOW),
    config: { appId: 'app', appSecret: 'secret', redirectUri: 'https://x/cb' },
  });
  // 포트 타입으로 받아 호출 모양을 포트 기준으로 시험한다.
  const adapter: SnsConnectPort = new InstagramConnectAdapter({ client });
  return { http, adapter };
}

describe('InstagramConnectAdapter', () => {
  it('beginConnect returns the authorize url with the given state', async () => {
    const { adapter } = setup();
    const { connectUrl } = await adapter.beginConnect('INSTAGRAM', 'c1', {
      state: 'state-1',
    });
    const url = new URL(connectUrl);
    expect(url.origin + url.pathname).toBe(
      'https://www.instagram.com/oauth/authorize',
    );
    expect(url.searchParams.get('state')).toBe('state-1');
  });

  it('completeConnect exchanges code, upgrades to long-lived and returns me.userId as externalAccountId with followers and scopes', async () => {
    const { http, adapter } = setup();
    http
      .on('POST', 'https://api.instagram.com/oauth/access_token', () =>
        Response.json({ data: [{ access_token: 'SHORT' }] }),
      )
      .on('GET', `${GRAPH}/access_token`, () =>
        Response.json({ access_token: 'LONG', expires_in: 5_184_000 }),
      )
      .on('GET', `${GRAPH}/v27.0/me`, () =>
        Response.json({
          user_id: '17841400000000000',
          username: 'cora_creator',
          account_type: 'Media_Creator',
          followers_count: 1234,
        }),
      );
    const result = await adapter.completeConnect('INSTAGRAM', 'c1', {
      code: 'code-1',
    });
    expect(result).toEqual({
      externalAccountId: '17841400000000000',
      handle: 'cora_creator',
      followers: 1234,
      token: {
        accessToken: 'LONG',
        refreshToken: null,
        accessExpiresAt: new Date(NOW.getTime() + SIXTY_DAYS_MS),
        refreshExpiresAt: null,
      },
      scopes: [
        'instagram_business_basic',
        'instagram_business_manage_insights',
      ],
    });
    // 프로필은 짧은 토큰이 아니라 긴 토큰으로 읽는다.
    expect(http.requests[2].headers.authorization).toBe('Bearer LONG');
  });

  it('refresh returns a new token set', async () => {
    const { http, adapter } = setup();
    http.on('GET', `${GRAPH}/refresh_access_token`, () =>
      Response.json({ access_token: 'NEW', expires_in: 5_184_000 }),
    );
    await expect(
      adapter.refresh('INSTAGRAM', {
        accessToken: 'OLD',
        refreshToken: null,
        accessExpiresAt: null,
        refreshExpiresAt: null,
      }),
    ).resolves.toEqual({
      accessToken: 'NEW',
      refreshToken: null,
      accessExpiresAt: new Date(NOW.getTime() + SIXTY_DAYS_MS),
      refreshExpiresAt: null,
    });
  });

  it('revoke resolves without calling the network', async () => {
    const { http, adapter } = setup();
    await expect(
      adapter.revoke('INSTAGRAM', {
        accessToken: 'T',
        refreshToken: null,
        accessExpiresAt: null,
        refreshExpiresAt: null,
      }),
    ).resolves.toBeUndefined();
    expect(http.requests).toHaveLength(0);
  });

  it('rejects every method for a non-instagram platform', async () => {
    const { adapter } = setup();
    const token = {
      accessToken: 'T',
      refreshToken: null,
      accessExpiresAt: null,
      refreshExpiresAt: null,
    };
    const message = 'instagram adapter got TIKTOK';
    await expect(
      adapter.beginConnect('TIKTOK', 'c1', { state: 's' }),
    ).rejects.toThrow(message);
    await expect(
      adapter.completeConnect('TIKTOK', 'c1', { code: 'c' }),
    ).rejects.toThrow(message);
    await expect(adapter.refresh('TIKTOK', token)).rejects.toThrow(message);
    await expect(adapter.revoke('TIKTOK', token)).rejects.toThrow(message);
  });
});
