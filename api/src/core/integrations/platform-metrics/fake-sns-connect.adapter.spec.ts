import { FakeClock } from '../../../../test/support/fake-clock';
import { FakeSnsConnectAdapter } from './fake-sns-connect.adapter';
import {
  SnsPersonalAccountError,
  SnsTokenExpiredError,
} from './platform-metrics.port';
import { SnsConnectPort, SnsTokenSet } from './sns-connect.port';

const NOW = new Date('2026-11-08T05:00:00.000Z');
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

describe('FakeSnsConnectAdapter', () => {
  let clock: FakeClock;
  let adapter: SnsConnectPort;

  beforeEach(() => {
    clock = new FakeClock(NOW);
    adapter = new FakeSnsConnectAdapter(clock);
  });

  describe('beginConnect', () => {
    it.each([
      ['INSTAGRAM', 'instagram'],
      ['THREADS', 'threads'],
      ['TIKTOK', 'tiktok'],
    ] as const)('builds a fake connect url for %s', async (platform, lower) => {
      const { connectUrl } = await adapter.beginConnect(platform, 'creator-1', {
        state: 'state-1',
      });
      const url = new URL(connectUrl);
      expect(`${url.origin}${url.pathname}`).toBe(
        `https://fake.cora.invalid/connect/${lower}`,
      );
      expect(url.searchParams.get('creator')).toBe('creator-1');
      expect(url.searchParams.get('state')).toBe('state-1');
      expect(url.searchParams.has('code_challenge')).toBe(false);
    });

    it('encodes the state and the code challenge into the connect url', async () => {
      // state는 점·밑줄·하이픈을 품고, 예약 문자가 섞여도 한 값으로 돌아와야 한다.
      const state = 'eyJhIjoxfQ.sig-_&x=1 y';
      const { connectUrl } = await adapter.beginConnect('TIKTOK', 'creator-1', {
        state,
        codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      });
      const url = new URL(connectUrl);
      expect(url.searchParams.get('state')).toBe(state);
      expect(url.searchParams.get('code_challenge')).toBe(
        'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      );
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.searchParams.get('creator')).toBe('creator-1');
    });
  });

  describe('completeConnect', () => {
    it('uses the code as the handle for instagram with a 60 day access token and no refresh token', async () => {
      const result = await adapter.completeConnect('INSTAGRAM', 'creator-1', {
        code: 'haru_cup',
      });
      expect(result.externalAccountId).toBe('fake-instagram-haru_cup');
      expect(result.handle).toBe('haru_cup');
      expect(result.followers).toBe(0);
      expect(result.token).toEqual({
        accessToken: 'fake:haru_cup',
        refreshToken: null,
        accessExpiresAt: new Date(NOW.getTime() + 60 * DAY_MS),
        refreshExpiresAt: null,
      });
      expect(result.scopes).toEqual([
        'instagram_business_basic',
        'instagram_business_manage_insights',
      ]);
    });

    it('gives threads a 60 day access token and the threads scopes', async () => {
      const result = await adapter.completeConnect('THREADS', 'creator-1', {
        code: 'haru_cup',
      });
      expect(result.externalAccountId).toBe('fake-threads-haru_cup');
      expect(result.followers).toBeNull();
      expect(result.token).toEqual({
        accessToken: 'fake:haru_cup',
        refreshToken: null,
        accessExpiresAt: new Date(NOW.getTime() + 60 * DAY_MS),
        refreshExpiresAt: null,
      });
      expect(result.scopes).toEqual([
        'threads_basic',
        'threads_manage_insights',
      ]);
    });

    it('gives tiktok a 24 hour access token, a refresh token valid 365 days and the tiktok scopes', async () => {
      const result = await adapter.completeConnect('TIKTOK', 'creator-1', {
        code: 'haru_cup',
      });
      expect(result.externalAccountId).toBe('fake-tiktok-haru_cup');
      expect(result.followers).toBeNull();
      expect(result.handle).toBe('haru_cup');
      expect(result.token).toEqual({
        accessToken: 'fake:haru_cup',
        refreshToken: 'fakerefresh:haru_cup',
        accessExpiresAt: new Date(NOW.getTime() + 24 * HOUR_MS),
        refreshExpiresAt: new Date(NOW.getTime() + 365 * DAY_MS),
      });
      expect(result.scopes).toEqual(['user.info.basic', 'video.list']);
    });

    it('throws SnsPersonalAccountError for an instagram personal account', async () => {
      await expect(
        adapter.completeConnect('INSTAGRAM', 'creator-1', {
          code: 'personal_me',
        }),
      ).rejects.toBeInstanceOf(SnsPersonalAccountError);
    });

    it('does not apply the personal scenario to other platforms', async () => {
      await expect(
        adapter.completeConnect('THREADS', 'creator-1', {
          code: 'personal_me',
        }),
      ).resolves.toMatchObject({ handle: 'personal_me' });
      await expect(
        adapter.completeConnect('TIKTOK', 'creator-1', { code: 'personal_me' }),
      ).resolves.toMatchObject({ handle: 'personal_me' });
    });
  });

  describe('refresh', () => {
    it('extends an instagram token by 60 days from now and keeps it without a refresh token', async () => {
      const issued = (
        await adapter.completeConnect('INSTAGRAM', 'creator-1', {
          code: 'haru_cup',
        })
      ).token;
      clock.advance(30 * DAY_MS);
      const refreshed = await adapter.refresh('INSTAGRAM', issued);
      expect(refreshed.refreshToken).toBeNull();
      expect(refreshed.refreshExpiresAt).toBeNull();
      expect(refreshed.accessExpiresAt).toEqual(
        new Date(clock.now().getTime() + 60 * DAY_MS),
      );
    });

    it('extends a threads token by 60 days from now', async () => {
      const issued = (
        await adapter.completeConnect('THREADS', 'creator-1', {
          code: 'haru_cup',
        })
      ).token;
      clock.advance(10 * DAY_MS);
      const refreshed = await adapter.refresh('THREADS', issued);
      expect(refreshed.accessExpiresAt).toEqual(
        new Date(clock.now().getTime() + 60 * DAY_MS),
      );
    });

    it('hands tiktok a new refresh token different from the old one', async () => {
      const issued = (
        await adapter.completeConnect('TIKTOK', 'creator-1', {
          code: 'haru_cup',
        })
      ).token;
      clock.advance(23 * HOUR_MS);
      const first = await adapter.refresh('TIKTOK', issued);
      expect(first.refreshToken).not.toBeNull();
      expect(first.refreshToken).not.toBe(issued.refreshToken);
      expect(first.accessExpiresAt).toEqual(
        new Date(clock.now().getTime() + 24 * HOUR_MS),
      );
      expect(first.refreshExpiresAt).toEqual(
        new Date(clock.now().getTime() + 365 * DAY_MS),
      );
      // 같은 시각에 다시 갱신해도 직전 값과 달라야 한다(옛 것은 즉시 무효).
      const second = await adapter.refresh('TIKTOK', first);
      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(second.refreshToken).not.toBe(issued.refreshToken);
    });

    it('changes the tiktok access token on every refresh so an unsaved new token fails a test', async () => {
      const issued = (
        await adapter.completeConnect('TIKTOK', 'creator-1', {
          code: 'haru_cup',
        })
      ).token;
      const first = await adapter.refresh('TIKTOK', issued);
      expect(first.accessToken).not.toBe(issued.accessToken);
      const second = await adapter.refresh('TIKTOK', first);
      expect(second.accessToken).not.toBe(first.accessToken);
      expect(second.accessToken).not.toBe(issued.accessToken);
    });

    it('keeps the instagram and threads access token on refresh', async () => {
      for (const platform of ['INSTAGRAM', 'THREADS'] as const) {
        const issued = (
          await adapter.completeConnect(platform, 'creator-1', {
            code: 'haru_cup',
          })
        ).token;
        const refreshed = await adapter.refresh(platform, issued);
        expect(refreshed.accessToken).toBe(issued.accessToken);
      }
    });

    it('throws SnsTokenExpiredError when the access token contains expired', async () => {
      const token: SnsTokenSet = {
        accessToken: 'fake:expired_user',
        refreshToken: 'fakerefresh:expired_user',
        accessExpiresAt: NOW,
        refreshExpiresAt: NOW,
      };
      await expect(adapter.refresh('TIKTOK', token)).rejects.toBeInstanceOf(
        SnsTokenExpiredError,
      );
      await expect(
        adapter.refresh('INSTAGRAM', { ...token, refreshToken: null }),
      ).rejects.toBeInstanceOf(SnsTokenExpiredError);
    });

    it('throws SnsTokenExpiredError for a tiktok token without a refresh token', async () => {
      await expect(
        adapter.refresh('TIKTOK', {
          accessToken: 'fake:haru_cup',
          refreshToken: null,
          accessExpiresAt: NOW,
          refreshExpiresAt: null,
        }),
      ).rejects.toBeInstanceOf(SnsTokenExpiredError);
    });
  });

  describe('revoke', () => {
    it.each(['INSTAGRAM', 'THREADS', 'TIKTOK'] as const)(
      'always succeeds for %s',
      async (platform) => {
        const { token } = await adapter.completeConnect(platform, 'creator-1', {
          code: 'haru_cup',
        });
        await expect(adapter.revoke(platform, token)).resolves.toBeUndefined();
        await expect(
          adapter.revoke(platform, { ...token, accessToken: 'fake:expired' }),
        ).resolves.toBeUndefined();
      },
    );
  });
});
