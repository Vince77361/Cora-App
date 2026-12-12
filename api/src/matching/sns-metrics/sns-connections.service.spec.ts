import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import {
  FakeSnsConnectionsStore,
  StoredSnsConnection,
} from '../../../test/support/fake-sns-connections.store';
import { UsersService } from '../../accounts/users/users.service';
import { CollaborationsRepository } from '../../collab/collaborations/collaborations.repository';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import { SecretBox } from '../../core/common/crypto/secret-box';
import { AppError } from '../../core/common/errors/app-error';
import { FakeSnsCallbackAdapter } from '../../core/integrations/platform-metrics/fake-sns-callback.adapter';
import { FakeSnsConnectAdapter } from '../../core/integrations/platform-metrics/fake-sns-connect.adapter';
import {
  ApiMetricPlatform,
  ConnectPlatform,
  SnsRateLimitedError,
  SnsTokenExpiredError,
} from '../../core/integrations/platform-metrics';
import type { SnsTokenSet } from '../../core/integrations/platform-metrics';
import {
  createOAuthState,
  pkceChallengeFor,
  pkceVerifierFor,
  verifyOAuthState,
} from './oauth-state';
import { SnsConnectionsService } from './sns-connections.service';
import { SnsReadFailedError } from './view-read-errors';

const KEY = Buffer.alloc(32, 9);
const KEY_BASE64 = KEY.toString('base64');
const NOW = new Date('2026-12-05T03:00:00.000Z');
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const A = 'creator-a';
const B = 'creator-b';
const STORE_OWNER = 'store-owner';

const RESTART = '연결을 다시 시작해 주세요.';
const CLOSED = '아직 연결할 수 없는 플랫폼이에요.';
const TAKEN = '이미 다른 크리에이터가 연결한 계정이에요.';
const SWITCH_BLOCKED =
  '진행 중인 협업이 있어 지금은 다른 계정으로 바꿀 수 없어요.';
const DISCONNECT_BLOCKED =
  '진행 중인 협업이 있어 지금은 연동을 해제할 수 없어요.';

// 포트를 감싸 어떤 값으로 불렀는지 남긴다(진짜 동작은 가짜 어댑터가 한다).
class SpyConnect extends FakeSnsConnectAdapter {
  begins: Array<{ state: string; codeChallenge?: string }> = [];
  completes: Array<{ code: string; codeVerifier?: string }> = [];
  refreshes: Array<{ platform: string; token: SnsTokenSet }> = [];
  revokes: Array<{ platform: string; token: SnsTokenSet }> = [];
  refreshHook: (() => void) | null = null;
  refreshError: unknown = null;
  // 다음 refresh 호출 하나를 이 약속이 풀릴 때까지 붙잡아 둔다(이긴 쪽의 저장이 늦는 경쟁을 만든다).
  // 오류는 붙잡기 전에 정해져, 이후에 바꾼 refreshError는 붙잡힌 호출에 닿지 않는다.
  refreshGate: Promise<void> | null = null;
  revokeError: unknown = null;

  override beginConnect(
    platform: ApiMetricPlatform,
    creatorId: string,
    params: { state: string; codeChallenge?: string },
  ) {
    this.begins.push(params);
    return super.beginConnect(platform, creatorId, params);
  }

  override completeConnect(
    platform: ApiMetricPlatform,
    creatorId: string,
    params: { code: string; codeVerifier?: string },
  ) {
    this.completes.push(params);
    return super.completeConnect(platform, creatorId, params);
  }

  override async refresh(platform: ApiMetricPlatform, token: SnsTokenSet) {
    this.refreshes.push({ platform, token });
    this.refreshHook?.();
    const error = this.refreshError;
    const gate = this.refreshGate;
    this.refreshGate = null;
    if (gate !== null) await gate;
    if (error !== null) {
      // 일부러 Error가 아닌 값도 던진다(누출 시험).
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw error;
    }
    return super.refresh(platform, token);
  }

  override revoke(platform?: ApiMetricPlatform, token?: SnsTokenSet) {
    if (platform && token) this.revokes.push({ platform, token });
    if (this.revokeError !== null) {
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject(this.revokeError);
    }
    return super.revoke();
  }
}

interface CollabRow {
  kind: 'STORE_OFFER' | 'BRAND_CONTRACT';
  stage: string;
  terms: { format: string };
}

function setup(
  opts: {
    enabled?: string[];
    configKey?: string | null;
    boxKey?: string | undefined;
    baseUrl?: string;
    connect?: SpyConnect;
    store?: FakeSnsConnectionsStore;
    collabs?: Record<string, CollabRow[]>;
  } = {},
) {
  const clock = new FakeClock(NOW);
  const store = opts.store ?? new FakeSnsConnectionsStore();
  const connect = opts.connect ?? new SpyConnect(clock);
  const box = new SecretBox('boxKey' in opts ? opts.boxKey : KEY_BASE64);
  const roles: Record<string, UserRole> = {
    [A]: 'CREATOR',
    [B]: 'CREATOR',
    [STORE_OWNER]: 'STORE',
  };
  const users = {
    getRole: (id: string) => Promise.resolve(roles[id] ?? null),
  } as unknown as UsersService;
  const collabs = opts.collabs ?? {};
  const collaborations = {
    listStagesWithTermsForCreator: (id: string) =>
      Promise.resolve(collabs[id] ?? []),
  } as unknown as CollaborationsRepository;
  const values: Record<string, unknown> = {
    SNS_TOKEN_KEY: opts.configKey === null ? undefined : KEY_BASE64,
    API_PUBLIC_BASE_URL: opts.baseUrl,
  };
  const config = { get: (k: string) => values[k] } as unknown as ConfigService;
  const service = new SnsConnectionsService(
    store,
    connect,
    new FakeSnsCallbackAdapter(),
    users,
    collaborations,
    box,
    SnsPlatformGate.of(opts.enabled ?? ['TIKTOK', 'THREADS']),
    config,
    clock,
  );
  return { service, store, connect, box, clock, collabs };
}

function stateOf(connectUrl: string): string {
  const state = new URL(connectUrl).searchParams.get('state');
  if (state === null) throw new Error('no state in url');
  return state;
}

// begin으로 받은 state를 그대로 완료에 넘겨, 실제 흐름과 같은 길로 연결한다.
async function connectAccount(
  ctx: ReturnType<typeof setup>,
  userId: string,
  platform: ConnectPlatform,
  code: string,
) {
  const { connectUrl } = await ctx.service.begin(userId, platform);
  return ctx.service.complete(userId, platform, {
    code,
    state: stateOf(connectUrl),
  });
}

async function expectAppError(
  promise: Promise<unknown>,
  code: AppError['code'],
  message: string,
) {
  await expect(promise).rejects.toMatchObject({ code, message });
}

// 협업 한 줄. terms는 형식만 있으면 readTerms가 읽는다.
function collab(format: string, stage: string): CollabRow {
  return { kind: 'STORE_OFFER', stage, terms: { format } };
}

function seedTokens(
  ctx: ReturnType<typeof setup>,
  row: Partial<StoredSnsConnection> &
    Pick<StoredSnsConnection, 'creatorId' | 'platform'>,
  tokens: { access: string; refresh: string | null },
): StoredSnsConnection {
  return ctx.store.seed({
    accessTokenEnc: ctx.box.seal(tokens.access),
    refreshTokenEnc:
      tokens.refresh === null ? null : ctx.box.seal(tokens.refresh),
    ...row,
  });
}

// 거절된 토큰으로 읽어 둔 봉한 값(재연결 표시는 이 값이 그대로일 때만 한다).
const SEALED = { accessTokenEnc: 'sealed-a', refreshTokenEnc: 'sealed-r' };

const signed = { 'x-fake-sns-signature': 'fake-signed' };
function callbackBody(externalAccountId: string) {
  return {
    rawBody: JSON.stringify({ externalAccountId }),
    headers: signed,
  };
}

describe('SnsConnectionsService', () => {
  describe('begin', () => {
    it('begins a TikTok connect with a signed state and a PKCE challenge', async () => {
      const ctx = setup();
      const { connectUrl } = await ctx.service.begin(A, 'TIKTOK');
      const params = ctx.connect.begins[0];
      expect(connectUrl).toContain('/connect/tiktok');
      expect(verifyOAuthState(KEY, params.state, NOW)).toEqual({
        ok: true,
        payload: { creatorId: A, platform: 'TIKTOK' },
      });
      expect(params.codeChallenge).toBe(
        pkceChallengeFor(pkceVerifierFor(KEY, params.state)),
      );
    });

    it('begins a Threads connect without a PKCE challenge', async () => {
      const ctx = setup();
      await ctx.service.begin(A, 'THREADS');
      const params = ctx.connect.begins[0];
      expect(verifyOAuthState(KEY, params.state, NOW)).toMatchObject({
        ok: true,
        payload: { creatorId: A, platform: 'THREADS' },
      });
      expect(params.codeChallenge).toBeUndefined();
    });

    it('refuses to begin while the platform is closed', async () => {
      const ctx = setup({ enabled: ['THREADS'] });
      await expectAppError(ctx.service.begin(A, 'TIKTOK'), 'CONFLICT', CLOSED);
      expect(ctx.connect.begins).toHaveLength(0);
    });

    it('wraps a platform failure on begin in a fixed message and logs only the kind', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        const ctx = setup();
        // 포트가 토큰·주소가 든 값을 던져도 밖으로 나가지 않는다(이름 자리에 값을 넣은 객체).
        ctx.connect.beginConnect = () =>
          Promise.reject(
            Object.assign(
              new Error('https://secret.example/?client_secret=shh'),
              {
                name: 'client_secret=shh',
              },
            ),
          );
        await expectAppError(
          ctx.service.begin(A, 'TIKTOK'),
          'INTERNAL',
          'SNS 연결 설정이 아직 끝나지 않았어요.',
        );
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0][0])).toContain('platform=TIKTOK');
        expect(String(warn.mock.calls[0][0])).not.toContain('secret');
      } finally {
        warn.mockRestore();
      }
    });

    it('refuses a non-creator', async () => {
      const ctx = setup();
      await expectAppError(
        ctx.service.begin(STORE_OWNER, 'TIKTOK'),
        'FORBIDDEN',
        '크리에이터 계정만 쓸 수 있어요.',
      );
    });

    it('fails with a setup error and logs only the kind when the token key is missing', async () => {
      const error = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      try {
        const ctx = setup({ configKey: null, boxKey: undefined });
        await expectAppError(
          ctx.service.begin(A, 'TIKTOK'),
          'INTERNAL',
          'SNS 연결 설정이 아직 끝나지 않았어요.',
        );
        expect(error).toHaveBeenCalled();
      } finally {
        error.mockRestore();
      }
    });
  });

  describe('complete', () => {
    it('completes a connection and stores sealed tokens', async () => {
      const ctx = setup();
      const summary = await connectAccount(ctx, A, 'TIKTOK', 'Haru');
      expect(summary).toEqual({
        platform: 'TIKTOK',
        handle: 'haru',
        status: 'ACTIVE',
        connectedAt: NOW,
      });
      const row = ctx.store.rows[0];
      expect(row.accessTokenEnc).not.toBe('fake:Haru');
      expect(ctx.box.open(row.accessTokenEnc as string)).toBe('fake:Haru');
      expect(ctx.box.open(row.refreshTokenEnc as string)).toBe(
        'fakerefresh:Haru',
      );
      expect(row.consentedAt).toEqual(NOW);
      expect(row.scopes).toEqual(['user.info.basic', 'video.list']);
    });

    it('lowercases the handle and drops a leading @', async () => {
      const ctx = setup();
      const summary = await connectAccount(ctx, A, 'THREADS', ' @Haru.Kim_1 ');
      expect(summary.handle).toBe('haru.kim_1');
      expect(ctx.store.rows[0].handle).toBe('haru.kim_1');
    });

    it('rejects a handle with characters outside letters, digits, dots and underscores', async () => {
      const ctx = setup();
      await expectAppError(
        connectAccount(ctx, A, 'THREADS', 'ha ru'),
        'VALIDATION_FAILED',
        '계정 아이디는 영문, 숫자, 점, 밑줄만 쓸 수 있어요.',
      );
      expect(ctx.store.rows).toHaveLength(0);
    });

    it('rejects a state issued to another creator', async () => {
      const ctx = setup();
      const { connectUrl } = await ctx.service.begin(B, 'TIKTOK');
      await expectAppError(
        ctx.service.complete(A, 'TIKTOK', {
          code: 'x',
          state: stateOf(connectUrl),
        }),
        'VALIDATION_FAILED',
        RESTART,
      );
      expect(ctx.connect.completes).toHaveLength(0);
    });

    it('rejects a state issued for another platform', async () => {
      const ctx = setup();
      const { connectUrl } = await ctx.service.begin(A, 'TIKTOK');
      await expectAppError(
        ctx.service.complete(A, 'THREADS', {
          code: 'x',
          state: stateOf(connectUrl),
        }),
        'VALIDATION_FAILED',
        RESTART,
      );
    });

    it('rejects an expired state', async () => {
      const ctx = setup();
      const { connectUrl } = await ctx.service.begin(A, 'TIKTOK');
      ctx.clock.advance(11 * MIN);
      await expectAppError(
        ctx.service.complete(A, 'TIKTOK', {
          code: 'x',
          state: stateOf(connectUrl),
        }),
        'VALIDATION_FAILED',
        RESTART,
      );
    });

    it('rejects a state that was not signed by the server', async () => {
      const ctx = setup();
      const forged = createOAuthState(
        Buffer.alloc(32, 1),
        { creatorId: A, platform: 'TIKTOK' },
        NOW,
      );
      await expectAppError(
        ctx.service.complete(A, 'TIKTOK', { code: 'x', state: forged }),
        'VALIDATION_FAILED',
        RESTART,
      );
    });

    it('refuses to complete while the platform is closed', async () => {
      const ctx = setup({ enabled: ['THREADS'] });
      const state = createOAuthState(
        KEY,
        { creatorId: A, platform: 'TIKTOK' },
        NOW,
      );
      await expectAppError(
        ctx.service.complete(A, 'TIKTOK', { code: 'x', state }),
        'CONFLICT',
        CLOSED,
      );
    });

    it('passes the PKCE verifier derived from the state to TikTok only', async () => {
      const ctx = setup();
      const tiktok = await ctx.service.begin(A, 'TIKTOK');
      const tiktokState = stateOf(tiktok.connectUrl);
      await ctx.service.complete(A, 'TIKTOK', {
        code: '  haru  ',
        state: tiktokState,
      });
      const threads = await ctx.service.begin(A, 'THREADS');
      await ctx.service.complete(A, 'THREADS', {
        code: 'haru',
        state: stateOf(threads.connectUrl),
      });
      expect(ctx.connect.completes).toEqual([
        { code: 'haru', codeVerifier: pkceVerifierFor(KEY, tiktokState) },
        { code: 'haru', codeVerifier: undefined },
      ]);
    });

    it('turns a platform failure into a restart message without leaking its detail', async () => {
      const ctx = setup();
      ctx.connect.completeConnect = () =>
        Promise.reject(new Error('code=secret-code access_token=fake:secret'));
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await expectAppError(
          connectAccount(ctx, A, 'TIKTOK', 'haru'),
          'VALIDATION_FAILED',
          RESTART,
        );
        expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
      } finally {
        warn.mockRestore();
      }
    });

    it('rejects an account another creator is connected to', async () => {
      const ctx = setup();
      await connectAccount(ctx, A, 'TIKTOK', 'shared');
      await expectAppError(
        connectAccount(ctx, B, 'TIKTOK', 'shared'),
        'CONFLICT',
        TAKEN,
      );
      expect(ctx.store.rows).toHaveLength(1);
    });

    it('maps a lost unique race on the account to the same conflict', async () => {
      const store = new FakeSnsConnectionsStore();
      // 검사 직후 다른 크리에이터가 먼저 저장한 경우: 검사는 비어 보이지만 upsert가 충돌한다.
      store.findLiveByAccount = () => Promise.resolve(null);
      const ctx = setup({ store });
      store.seed({
        creatorId: A,
        platform: 'TIKTOK',
        externalAccountId: 'fake-tiktok-shared',
      });
      await expectAppError(
        connectAccount(ctx, B, 'TIKTOK', 'shared'),
        'CONFLICT',
        TAKEN,
      );
    });

    it('lets a creator take over an account whose earlier connection was revoked', async () => {
      const ctx = setup();
      await connectAccount(ctx, A, 'TIKTOK', 'shared');
      await ctx.service.disconnect(A, 'TIKTOK');
      const summary = await connectAccount(ctx, B, 'TIKTOK', 'shared');
      expect(summary.handle).toBe('shared');
      expect(
        ctx.store.rows
          .filter((r) => r.status === 'ACTIVE')
          .map((r) => r.creatorId),
      ).toEqual([B]);
    });

    it('blocks switching to another account while a TikTok collaboration holds money', async () => {
      const ctx = setup({
        collabs: { [A]: [collab('TIKTOK_VIDEO', 'COUNTING')] },
      });
      await connectAccount(ctx, A, 'TIKTOK', 'one');
      await expectAppError(
        connectAccount(ctx, A, 'TIKTOK', 'two'),
        'CONFLICT',
        SWITCH_BLOCKED,
      );
      expect(ctx.store.rows[0].handle).toBe('one');
    });

    it('blocks switching while a TikTok collaboration awaits payment', async () => {
      const ctx = setup({
        collabs: { [A]: [collab('TIKTOK_VIDEO', 'AWAITING_PAYMENT')] },
      });
      await connectAccount(ctx, A, 'TIKTOK', 'one');
      await expectAppError(
        connectAccount(ctx, A, 'TIKTOK', 'two'),
        'CONFLICT',
        SWITCH_BLOCKED,
      );
    });

    it('allows reconnecting the same account while a collaboration holds money', async () => {
      const ctx = setup({
        collabs: { [A]: [collab('TIKTOK_VIDEO', 'COUNTING')] },
      });
      await connectAccount(ctx, A, 'TIKTOK', 'one');
      const firstToken = ctx.store.rows[0].accessTokenEnc;
      await expect(
        connectAccount(ctx, A, 'TIKTOK', 'one'),
      ).resolves.toMatchObject({ handle: 'one' });
      expect(ctx.store.rows).toHaveLength(1);
      expect(ctx.store.rows[0].accessTokenEnc).not.toBe(firstToken);
    });

    it('ignores collaborations of other formats and finished ones when checking progress', async () => {
      const ctx = setup({
        collabs: {
          [A]: [
            collab('THREADS_POST', 'COUNTING'),
            collab('REELS', 'COUNTING'),
            collab('BLOG', 'FUNDED'),
            collab('TIKTOK_VIDEO', 'SETTLED'),
          ],
        },
      });
      await connectAccount(ctx, A, 'TIKTOK', 'one');
      await expect(
        connectAccount(ctx, A, 'TIKTOK', 'two'),
      ).resolves.toMatchObject({ handle: 'two' });
    });

    it('does not check progress when the earlier connection was revoked', async () => {
      const ctx = setup();
      await connectAccount(ctx, A, 'TIKTOK', 'one');
      await ctx.service.disconnect(A, 'TIKTOK');
      ctx.collabs[A] = [collab('TIKTOK_VIDEO', 'COUNTING')];
      await expect(
        connectAccount(ctx, A, 'TIKTOK', 'two'),
      ).resolves.toMatchObject({ handle: 'two' });
    });
  });

  describe('revokeAllForDeletedUser', () => {
    it('revokes every connection of the deleted user even when the platform revoke fails and leaves others alone', async () => {
      const ctx = setup();
      await connectAccount(ctx, A, 'TIKTOK', 'haru');
      await connectAccount(ctx, A, 'THREADS', 'haru2');
      await connectAccount(ctx, B, 'TIKTOK', 'other');
      ctx.connect.revokeError = new Error('platform down');
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await ctx.service.revokeAllForDeletedUser(A);
        // 다시 불러도 같은 결과다.
        await ctx.service.revokeAllForDeletedUser(A);
      } finally {
        warn.mockRestore();
      }
      const mine = ctx.store.rows.filter((r) => r.creatorId === A);
      expect(mine).toHaveLength(2);
      for (const row of mine) {
        expect(row).toMatchObject({
          status: 'REVOKED',
          accessTokenEnc: null,
          refreshTokenEnc: null,
          lastErrorCode: 'USER_DELETED',
        });
      }
      const other = ctx.store.rows.find((r) => r.creatorId === B);
      expect(other?.status).toBe('ACTIVE');
      expect(other?.accessTokenEnc).not.toBeNull();
    });
  });

  describe('disconnect', () => {
    it('disconnects by clearing tokens and marking REVOKED even when the platform revoke fails', async () => {
      const ctx = setup();
      await connectAccount(ctx, A, 'TIKTOK', 'haru');
      ctx.connect.revokeError = new Error('platform down');
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await ctx.service.disconnect(A, 'TIKTOK');
      } finally {
        warn.mockRestore();
      }
      const row = ctx.store.rows[0];
      expect(row).toMatchObject({
        status: 'REVOKED',
        accessTokenEnc: null,
        refreshTokenEnc: null,
        accessExpiresAt: null,
        refreshExpiresAt: null,
        lastErrorCode: 'USER_DISCONNECTED',
        deletedAt: null,
      });
      // 플랫폼에는 열어 본 토큰으로 해제를 요청했다.
      expect(ctx.connect.revokes[0].token.accessToken).toBe('fake:haru');
      expect(ctx.connect.revokes[0].token.refreshToken).toBe(
        'fakerefresh:haru',
      );
    });

    it('treats an unreadable terms snapshot as another platform and logs only the kind', async () => {
      const ctx = setup({
        collabs: {
          [A]: [
            {
              kind: 'STORE_OFFER',
              stage: 'AWAITING_PAYMENT',
              terms: { secretNote: 'do-not-log' } as unknown as {
                format: string;
              },
            },
          ],
        },
      });
      await connectAccount(ctx, A, 'TIKTOK', 'haru');
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await ctx.service.disconnect(A, 'TIKTOK');
        const lines = warn.mock.calls.map((c) => String(c[0]));
        const termsLines = lines.filter((l) => l.includes('TERMS_UNREADABLE'));
        expect(termsLines).toHaveLength(1);
        expect(termsLines[0]).not.toContain('do-not-log');
      } finally {
        warn.mockRestore();
      }
      expect(ctx.store.rows[0].status).toBe('REVOKED');
    });

    it('still clears the connection when the sealed token cannot be opened', async () => {
      const ctx = setup();
      const row = ctx.store.seed({
        creatorId: A,
        platform: 'THREADS',
        accessTokenEnc: 'not-sealed',
      });
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await ctx.service.disconnect(A, 'THREADS');
      } finally {
        warn.mockRestore();
      }
      expect(ctx.connect.revokes).toHaveLength(0);
      expect(ctx.store.get(row.id).status).toBe('REVOKED');
    });

    it('refuses to disconnect while a TikTok collaboration awaits payment', async () => {
      const ctx = setup({
        collabs: { [A]: [collab('TIKTOK_VIDEO', 'AWAITING_PAYMENT')] },
      });
      await connectAccount(ctx, A, 'TIKTOK', 'haru');
      await expectAppError(
        ctx.service.disconnect(A, 'TIKTOK'),
        'CONFLICT',
        DISCONNECT_BLOCKED,
      );
      expect(ctx.store.rows[0].status).toBe('ACTIVE');
    });

    it('returns 404 when there is no live connection', async () => {
      const ctx = setup();
      await expectAppError(
        ctx.service.disconnect(A, 'TIKTOK'),
        'NOT_FOUND',
        '연결된 계정이 없어요.',
      );
      await connectAccount(ctx, A, 'TIKTOK', 'haru');
      await ctx.service.disconnect(A, 'TIKTOK');
      await expectAppError(
        ctx.service.disconnect(A, 'TIKTOK'),
        'NOT_FOUND',
        '연결된 계정이 없어요.',
      );
    });

    it('works while the platform gate is closed, and refuses a non-creator', async () => {
      const ctx = setup();
      await connectAccount(ctx, A, 'TIKTOK', 'haru');
      const closed = setup({ enabled: [], store: ctx.store });
      await expect(
        closed.service.disconnect(A, 'TIKTOK'),
      ).resolves.toBeUndefined();
      await expectAppError(
        ctx.service.disconnect(STORE_OWNER, 'TIKTOK'),
        'FORBIDDEN',
        '크리에이터 계정만 쓸 수 있어요.',
      );
    });
  });

  describe('listMine and activePlatforms', () => {
    it('listMine hides revoked connections and token fields', async () => {
      const ctx = setup();
      await connectAccount(ctx, A, 'TIKTOK', 'haru');
      await connectAccount(ctx, A, 'THREADS', 'haru2');
      await ctx.service.disconnect(A, 'THREADS');
      await connectAccount(ctx, B, 'THREADS', 'other');
      expect(await ctx.service.listMine(A)).toEqual([
        {
          platform: 'TIKTOK',
          handle: 'haru',
          status: 'ACTIVE',
          connectedAt: NOW,
        },
      ]);
    });

    it('listMine keeps a connection that needs reconnecting and ignores the gate', async () => {
      const ctx = setup({ enabled: [] });
      ctx.store.seed({
        creatorId: A,
        platform: 'THREADS',
        handle: 'threader',
        status: 'NEEDS_RECONNECT',
      });
      const list = await ctx.service.listMine(A);
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({
        platform: 'THREADS',
        status: 'NEEDS_RECONNECT',
      });
      expect(Object.keys(list[0]).sort()).toEqual([
        'connectedAt',
        'handle',
        'platform',
        'status',
      ]);
    });

    it('activePlatforms counts only ACTIVE connections', async () => {
      const ctx = setup();
      ctx.store.seed({ creatorId: A, platform: 'TIKTOK' });
      ctx.store.seed({
        creatorId: A,
        platform: 'THREADS',
        status: 'NEEDS_RECONNECT',
      });
      expect([...(await ctx.service.activePlatforms(A))]).toEqual(['TIKTOK']);
      expect((await ctx.service.activePlatforms(B)).size).toBe(0);
    });
  });

  describe('ensureFresh', () => {
    it('does not refresh a token that is far from expiry', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + 20 * HOUR),
        },
        { access: 'acc', refresh: 'ref' },
      );
      await expect(ctx.service.ensureFresh(row.id)).resolves.toBe('OK');
      expect(ctx.connect.refreshes).toHaveLength(0);
    });

    it('refreshes a TikTok token within two hours of expiry and stores the new pair', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + HOUR),
          refreshExpiresAt: new Date(NOW.getTime() + 300 * DAY),
        },
        { access: 'acc', refresh: 'ref' },
      );
      await expect(ctx.service.ensureFresh(row.id)).resolves.toBe('OK');
      const saved = ctx.store.get(row.id);
      expect(ctx.box.open(saved.accessTokenEnc as string)).toBe('acc#1');
      expect(ctx.box.open(saved.refreshTokenEnc as string)).toBe('ref#1');
      expect(saved.accessExpiresAt).toEqual(new Date(NOW.getTime() + DAY));
      expect(saved.refreshExpiresAt).toEqual(
        new Date(NOW.getTime() + 365 * DAY),
      );
      expect(saved.status).toBe('ACTIVE');
      // 포트에는 열어 본 토큰이 간다.
      expect(ctx.connect.refreshes[0].token.refreshToken).toBe('ref');
    });

    it('refreshes a Threads token only within seven days', async () => {
      const ctx = setup();
      const far = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'THREADS',
          accessExpiresAt: new Date(NOW.getTime() + 8 * DAY),
        },
        { access: 'long', refresh: null },
      );
      const near = seedTokens(
        ctx,
        {
          creatorId: B,
          platform: 'THREADS',
          accessExpiresAt: new Date(NOW.getTime() + 6 * DAY),
        },
        { access: 'long2', refresh: null },
      );
      await ctx.service.ensureFresh(far.id);
      expect(ctx.connect.refreshes).toHaveLength(0);
      await expect(ctx.service.ensureFresh(near.id)).resolves.toBe('OK');
      expect(ctx.connect.refreshes).toHaveLength(1);
      const saved = ctx.store.get(near.id);
      expect(ctx.box.open(saved.accessTokenEnc as string)).toBe('long2');
      expect(saved.refreshTokenEnc).toBeNull();
      expect(saved.accessExpiresAt).toEqual(new Date(NOW.getTime() + 60 * DAY));
    });

    it('refreshes outside the window when forced', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + 20 * HOUR),
        },
        { access: 'acc', refresh: 'ref' },
      );
      await ctx.service.ensureFresh(row.id, { force: true });
      expect(ctx.connect.refreshes).toHaveLength(1);
    });

    it('treats an expired-refresh error as a lost race when the stored token already changed', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + HOUR),
        },
        { access: 'acc', refresh: 'ref' },
      );
      // 우리가 옛 refresh token으로 부르는 사이 다른 작업이 새 토큰을 저장했다. 옛 토큰은 이미 무효라 만료 오류가 온다.
      ctx.connect.refreshError = new SnsTokenExpiredError();
      ctx.connect.refreshHook = () => {
        const stored = ctx.store.get(row.id);
        stored.accessTokenEnc = ctx.box.seal('acc-newer');
        stored.refreshTokenEnc = ctx.box.seal('ref-newer');
      };
      await expect(ctx.service.ensureFresh(row.id)).resolves.toBe('OK');
      const saved = ctx.store.get(row.id);
      expect(saved.status).toBe('ACTIVE');
      expect(saved.lastErrorCode).toBeNull();
      expect(ctx.box.open(saved.accessTokenEnc as string)).toBe('acc-newer');
    });

    it('marks NEEDS_RECONNECT when the refresh token is rejected and nothing changed', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + HOUR),
        },
        { access: 'acc-expired', refresh: 'ref' },
      );
      await expect(ctx.service.ensureFresh(row.id)).resolves.toBe('RECONNECT');
      expect(ctx.store.get(row.id)).toMatchObject({
        status: 'NEEDS_RECONNECT',
        lastErrorCode: 'TOKEN_EXPIRED',
      });
      // 이미 재연결이 필요한 연결은 포트를 부르지 않는다.
      ctx.connect.refreshes.length = 0;
      await expect(
        ctx.service.ensureFresh(row.id, { force: true }),
      ).resolves.toBe('RECONNECT');
      expect(ctx.connect.refreshes).toHaveLength(0);
    });

    it('restores ACTIVE when the race winner saves after the loser marked NEEDS_RECONNECT', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + HOUR),
        },
        { access: 'acc', refresh: 'ref' },
      );
      // 이긴 쪽은 플랫폼이 새 토큰을 준 뒤 DB에 저장하기 직전에 멈춰 있다.
      let release: () => void = () => undefined;
      ctx.connect.refreshGate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const winner = ctx.service.ensureFresh(row.id);
      await new Promise((resolve) => setImmediate(resolve));
      expect(ctx.connect.refreshes).toHaveLength(1);
      // 진 쪽은 같은 옛 토큰으로 불러 만료 오류를 받는다. 저장된 토큰이 그대로라 재연결 필요로 찍는다.
      ctx.connect.refreshError = new SnsTokenExpiredError();
      await expect(ctx.service.ensureFresh(row.id)).resolves.toBe('RECONNECT');
      expect(ctx.store.get(row.id).status).toBe('NEEDS_RECONNECT');

      release();
      await expect(winner).resolves.toBe('OK');
      const saved = ctx.store.get(row.id);
      expect(saved.status).toBe('ACTIVE');
      expect(saved.lastErrorCode).toBeNull();
      expect(ctx.box.open(saved.accessTokenEnc as string)).not.toBe('acc');
      expect(ctx.box.open(saved.refreshTokenEnc as string)).not.toBe('ref');
    });

    it('does not mark NEEDS_RECONNECT when the creator reconnected while a refresh was failing', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + HOUR),
        },
        { access: 'acc', refresh: 'ref' },
      );
      ctx.connect.refreshError = new SnsTokenExpiredError();
      // 다시 읽은 직후, 표시하기 전에 크리에이터가 재연결해 같은 행이 새 토큰으로 ACTIVE가 된다.
      const findLiveById = ctx.store.findLiveById.bind(ctx.store);
      let reads = 0;
      ctx.store.findLiveById = async (id: string) => {
        const snapshot = await findLiveById(id);
        reads += 1;
        if (reads === 2) {
          Object.assign(ctx.store.get(id), {
            accessTokenEnc: ctx.box.seal('acc-reconnected'),
            refreshTokenEnc: ctx.box.seal('ref-reconnected'),
            status: 'ACTIVE',
            lastErrorCode: null,
          });
        }
        return snapshot;
      };
      await expect(ctx.service.ensureFresh(row.id)).resolves.toBe('OK');
      const saved = ctx.store.get(row.id);
      expect(saved.status).toBe('ACTIVE');
      expect(saved.lastErrorCode).toBeNull();
      expect(ctx.box.open(saved.accessTokenEnc as string)).toBe(
        'acc-reconnected',
      );
    });

    it('keeps ACTIVE and records RATE_LIMITED when refresh is rate limited', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + HOUR),
        },
        { access: 'acc', refresh: 'ref' },
      );
      ctx.connect.refreshError = new SnsRateLimitedError(30);
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await expect(ctx.service.ensureFresh(row.id)).resolves.toBe('OK');
      } finally {
        warn.mockRestore();
      }
      expect(ctx.store.get(row.id)).toMatchObject({
        status: 'ACTIVE',
        lastErrorCode: 'RATE_LIMITED',
      });
    });

    it('throws SnsReadFailedError when refresh fails temporarily and the access token already expired', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() - MIN),
        },
        { access: 'acc', refresh: 'ref' },
      );
      ctx.connect.refreshError = new Error('boom access_token=fake:secret');
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        const failure: unknown = await ctx.service
          .ensureFresh(row.id)
          .catch((e: unknown) => e);
        expect(failure).toBeInstanceOf(SnsReadFailedError);
        expect((failure as SnsReadFailedError).kind).toBe('UNKNOWN');
        expect((failure as SnsReadFailedError).message).not.toContain('secret');
      } finally {
        warn.mockRestore();
      }
      expect(ctx.store.get(row.id)).toMatchObject({
        status: 'ACTIVE',
        lastErrorCode: 'UNKNOWN',
      });
    });

    it('fails with the rate limited kind when the access token expired and refresh is rate limited', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() - MIN),
        },
        { access: 'acc', refresh: 'ref' },
      );
      ctx.connect.refreshError = new SnsRateLimitedError(null);
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await expect(ctx.service.ensureFresh(row.id)).rejects.toMatchObject({
          kind: 'RATE_LIMITED',
        });
      } finally {
        warn.mockRestore();
      }
    });

    it('compares only the access token when the platform has no refresh token', async () => {
      const ctx = setup();
      const near = new Date(NOW.getTime() + DAY);
      const raced = seedTokens(
        ctx,
        { creatorId: A, platform: 'THREADS', accessExpiresAt: near },
        { access: 'long', refresh: null },
      );
      const stale = seedTokens(
        ctx,
        { creatorId: B, platform: 'THREADS', accessExpiresAt: near },
        { access: 'long-b', refresh: null },
      );
      ctx.connect.refreshError = new SnsTokenExpiredError();
      // 다른 작업이 access만 바꿔 저장했다(refresh는 둘 다 null): 이것만으로 경쟁에서 졌다고 판정해야 한다.
      ctx.connect.refreshHook = () => {
        ctx.store.get(raced.id).accessTokenEnc = ctx.box.seal('long-newer');
        ctx.connect.refreshHook = null;
      };
      await expect(ctx.service.ensureFresh(raced.id)).resolves.toBe('OK');
      expect(ctx.store.get(raced.id).status).toBe('ACTIVE');
      await expect(ctx.service.ensureFresh(stale.id)).resolves.toBe(
        'RECONNECT',
      );
      expect(ctx.store.get(stale.id).status).toBe('NEEDS_RECONNECT');
    });

    it('keeps the tokens another job saved when it loses the save race after a successful refresh', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + HOUR),
        },
        { access: 'acc', refresh: 'ref' },
      );
      ctx.connect.refreshHook = () => {
        const stored = ctx.store.get(row.id);
        stored.accessTokenEnc = ctx.box.seal('acc-newer');
        stored.refreshTokenEnc = ctx.box.seal('ref-newer');
      };
      await expect(ctx.service.ensureFresh(row.id)).resolves.toBe('OK');
      const saved = ctx.store.get(row.id);
      expect(ctx.box.open(saved.accessTokenEnc as string)).toBe('acc-newer');
      expect(ctx.box.open(saved.refreshTokenEnc as string)).toBe('ref-newer');
    });

    it('reports RECONNECT for a missing connection without calling the platform', async () => {
      const ctx = setup();
      await expect(ctx.service.ensureFresh('nope')).resolves.toBe('RECONNECT');
      expect(ctx.connect.refreshes).toHaveLength(0);
    });

    it('throws SnsReadFailedError and logs only the kind when the token cannot be opened', async () => {
      const ctx = setup();
      const row = ctx.store.seed({
        creatorId: A,
        platform: 'TIKTOK',
        accessTokenEnc: 'not-sealed',
        accessExpiresAt: new Date(NOW.getTime() + HOUR),
      });
      const error = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      try {
        await expect(ctx.service.ensureFresh(row.id)).rejects.toMatchObject({
          kind: 'UNKNOWN',
        });
        expect(error).toHaveBeenCalled();
        expect(JSON.stringify(error.mock.calls)).not.toContain('not-sealed');
      } finally {
        error.mockRestore();
      }
    });
  });

  describe('refreshDue', () => {
    it('refreshes connections inside the windows, including a TikTok refresh token expiring within thirty days', async () => {
      const ctx = setup();
      const nearRefresh = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + 20 * HOUR),
          refreshExpiresAt: new Date(NOW.getTime() + 10 * DAY),
        },
        { access: 'acc', refresh: 'ref' },
      );
      const farRefresh = seedTokens(
        ctx,
        {
          creatorId: B,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + 20 * HOUR),
          refreshExpiresAt: new Date(NOW.getTime() + 100 * DAY),
        },
        { access: 'acc-b', refresh: 'ref-b' },
      );
      const threads = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'THREADS',
          accessExpiresAt: new Date(NOW.getTime() + 3 * DAY),
        },
        { access: 'long', refresh: null },
      );
      await ctx.service.refreshDue();
      const opened = (id: string) =>
        ctx.box.open(ctx.store.get(id).accessTokenEnc as string);
      expect(opened(nearRefresh.id)).toBe('acc#1');
      expect(opened(farRefresh.id)).toBe('acc-b');
      expect(ctx.connect.refreshes.map((r) => r.platform).sort()).toEqual([
        'THREADS',
        'TIKTOK',
      ]);
      expect(ctx.store.get(threads.id).accessExpiresAt).toEqual(
        new Date(NOW.getTime() + 60 * DAY),
      );
    });

    it('refreshDue continues after one connection fails', async () => {
      const ctx = setup();
      const broken = ctx.store.seed({
        creatorId: A,
        platform: 'TIKTOK',
        accessTokenEnc: 'not-sealed',
        accessExpiresAt: new Date(NOW.getTime() + HOUR),
      });
      const good = seedTokens(
        ctx,
        {
          creatorId: B,
          platform: 'TIKTOK',
          accessExpiresAt: new Date(NOW.getTime() + HOUR),
        },
        { access: 'acc', refresh: 'ref' },
      );
      const error = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await expect(ctx.service.refreshDue()).resolves.toBeUndefined();
      } finally {
        error.mockRestore();
        warn.mockRestore();
      }
      expect(ctx.store.get(broken.id).accessTokenEnc).toBe('not-sealed');
      expect(
        ctx.box.open(ctx.store.get(good.id).accessTokenEnc as string),
      ).toBe('acc#1');
    });

    it('skips connections that need reconnecting', async () => {
      const ctx = setup();
      ctx.store.seed({
        creatorId: A,
        platform: 'TIKTOK',
        status: 'NEEDS_RECONNECT',
        accessExpiresAt: new Date(NOW.getTime() - HOUR),
      });
      await ctx.service.refreshDue();
      expect(ctx.connect.refreshes).toHaveLength(0);
    });
  });

  describe('recordRead and recordError', () => {
    it('records the read time and the error kind', async () => {
      const ctx = setup();
      const row = ctx.store.seed({
        creatorId: A,
        platform: 'TIKTOK',
        lastErrorCode: 'NOT_OWNED',
      });
      await ctx.service.recordError(row.id, 'NO_VALUE');
      expect(ctx.store.get(row.id).lastErrorCode).toBe('NO_VALUE');
      await ctx.service.recordRead(row.id);
      expect(ctx.store.get(row.id)).toMatchObject({
        lastReadAt: NOW,
        lastErrorCode: null,
      });
    });

    it('swallows a write failure so settlement is not blocked', async () => {
      const store = new FakeSnsConnectionsStore();
      store.recordRead = () => Promise.reject(new Error('db down'));
      store.recordError = () => Promise.reject(new Error('db down'));
      const ctx = setup({ store });
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await expect(ctx.service.recordRead('x')).resolves.toBeUndefined();
        await expect(
          ctx.service.recordError('x', 'NO_VALUE'),
        ).resolves.toBeUndefined();
        expect(warn).toHaveBeenCalledTimes(2);
      } finally {
        warn.mockRestore();
      }
    });
  });

  describe('markNeedsReconnect', () => {
    it('marks the connection NEEDS_RECONNECT with the TOKEN_EXPIRED code', async () => {
      const ctx = setup();
      const row = ctx.store.seed({
        creatorId: A,
        platform: 'TIKTOK',
        ...SEALED,
      });
      await ctx.service.markNeedsReconnect(row.id, SEALED);
      expect(ctx.store.get(row.id)).toMatchObject({
        status: 'NEEDS_RECONNECT',
        lastErrorCode: 'TOKEN_EXPIRED',
      });
    });

    it('leaves the connection alone when the stored tokens are no longer the ones that were rejected', async () => {
      const ctx = setup();
      const row = ctx.store.seed({
        creatorId: A,
        platform: 'TIKTOK',
        accessTokenEnc: 'sealed-new-a',
        refreshTokenEnc: 'sealed-new-r',
      });
      await ctx.service.markNeedsReconnect(row.id, SEALED);
      expect(ctx.store.get(row.id)).toMatchObject({
        status: 'ACTIVE',
        lastErrorCode: null,
      });
    });

    it('swallows a write failure and logs only the kind', async () => {
      const store = new FakeSnsConnectionsStore();
      store.markNeedsReconnectIfUnchanged = () =>
        Promise.reject(new Error('db down'));
      const ctx = setup({ store });
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await expect(
          ctx.service.markNeedsReconnect('x', SEALED),
        ).resolves.toBeUndefined();
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0][0])).not.toContain('db down');
      } finally {
        warn.mockRestore();
      }
    });
  });

  describe('callbacks', () => {
    it('revokes the connection on a verified deauthorize callback', async () => {
      const ctx = setup();
      const row = seedTokens(
        ctx,
        { creatorId: A, platform: 'THREADS', externalAccountId: 'th-1' },
        { access: 'long', refresh: null },
      );
      const result = await ctx.service.handleCallback(
        'THREADS',
        'DEAUTHORIZE',
        callbackBody('th-1'),
      );
      expect(result).toEqual({ ok: true, deletion: null });
      expect(ctx.store.get(row.id)).toMatchObject({
        status: 'REVOKED',
        accessTokenEnc: null,
        lastErrorCode: 'PLATFORM_DEAUTHORIZED',
        deletedAt: null,
      });
      expect(ctx.store.deletionRequests).toHaveLength(0);
    });

    it('soft-deletes and records a completed deletion request on a data deletion callback', async () => {
      const ctx = setup({ baseUrl: 'https://api.cora.test' });
      const row = seedTokens(
        ctx,
        { creatorId: A, platform: 'THREADS', externalAccountId: 'th-1' },
        { access: 'long', refresh: null },
      );
      const result = await ctx.service.handleCallback(
        'THREADS',
        'DATA_DELETION',
        callbackBody('th-1'),
      );
      expect(result.ok).toBe(true);
      const deletion = (
        result as {
          ok: true;
          deletion: { url: string; confirmationCode: string };
        }
      ).deletion;
      expect(deletion.confirmationCode).toMatch(/^[0-9a-f]{32}$/);
      expect(deletion.url).toBe(
        `https://api.cora.test/sns/data-deletion/${deletion.confirmationCode}`,
      );
      expect(ctx.store.get(row.id)).toMatchObject({
        status: 'REVOKED',
        lastErrorCode: 'DATA_DELETION',
        deletedAt: NOW,
        accessTokenEnc: null,
      });
      expect(ctx.store.deletionRequests).toEqual([
        {
          platform: 'THREADS',
          externalAccountId: 'th-1',
          confirmationCode: deletion.confirmationCode,
          completedAt: NOW,
        },
      ]);
      await expect(
        ctx.service.deletionStatus(deletion.confirmationCode),
      ).resolves.toBe('COMPLETED');
    });

    it('soft-deletes an earlier revoked connection of the same account on a data deletion callback', async () => {
      const ctx = setup();
      // 다른 크리에이터가 먼저 연결했다가 해제한 행(토큰은 이미 비었지만 계정 아이디와 핸들이 남아 있다).
      const earlier = ctx.store.seed({
        creatorId: B,
        platform: 'THREADS',
        externalAccountId: 'th-1',
        handle: 'old_owner',
        status: 'REVOKED',
        lastErrorCode: 'USER_DISCONNECTED',
      });
      const other = ctx.store.seed({
        creatorId: B,
        platform: 'TIKTOK',
        externalAccountId: 'th-1',
        status: 'REVOKED',
      });
      const live = seedTokens(
        ctx,
        { creatorId: A, platform: 'THREADS', externalAccountId: 'th-1' },
        { access: 'long', refresh: null },
      );
      await ctx.service.handleCallback(
        'THREADS',
        'DATA_DELETION',
        callbackBody('th-1'),
      );
      expect(ctx.store.get(earlier.id)).toMatchObject({
        status: 'REVOKED',
        deletedAt: NOW,
      });
      expect(ctx.store.get(live.id)).toMatchObject({
        status: 'REVOKED',
        deletedAt: NOW,
        accessTokenEnc: null,
      });
      // 다른 플랫폼의 같은 아이디는 건드리지 않는다.
      expect(ctx.store.get(other.id).deletedAt).toBeNull();
    });

    it('leaves rows already deleted untouched on a data deletion callback', async () => {
      const ctx = setup();
      const earlierTime = new Date(NOW.getTime() - DAY);
      const gone = ctx.store.seed({
        creatorId: B,
        platform: 'THREADS',
        externalAccountId: 'th-1',
        status: 'REVOKED',
        deletedAt: earlierTime,
      });
      await ctx.service.handleCallback(
        'THREADS',
        'DATA_DELETION',
        callbackBody('th-1'),
      );
      expect(ctx.store.get(gone.id).deletedAt).toEqual(earlierTime);
    });

    it('does not delete revoked rows on a deauthorize callback', async () => {
      const ctx = setup();
      const earlier = ctx.store.seed({
        creatorId: B,
        platform: 'THREADS',
        externalAccountId: 'th-1',
        status: 'REVOKED',
      });
      await ctx.service.handleCallback(
        'THREADS',
        'DEAUTHORIZE',
        callbackBody('th-1'),
      );
      expect(ctx.store.get(earlier.id).deletedAt).toBeNull();
    });

    it('answers a data deletion callback for an unknown account without revealing it', async () => {
      const ctx = setup();
      const known = await ctx.service.handleCallback(
        'THREADS',
        'DATA_DELETION',
        callbackBody('nobody'),
      );
      expect(known).toMatchObject({ ok: true });
      expect(
        (known as { deletion: { url: string } | null }).deletion?.url,
      ).toMatch(/^\/sns\/data-deletion\/[0-9a-f]{32}$/);
      expect(ctx.store.deletionRequests).toHaveLength(1);
    });

    it('answers a deauthorize callback for an unknown account with the same ok', async () => {
      const ctx = setup();
      await expect(
        ctx.service.handleCallback(
          'TIKTOK',
          'DEAUTHORIZE',
          callbackBody('nobody'),
        ),
      ).resolves.toEqual({ ok: true, deletion: null });
    });

    it('logs one NO_MATCH warning with only the platform and kind when a verified callback matches no connection', async () => {
      const ctx = setup();
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await ctx.service.handleCallback(
          'TIKTOK',
          'DEAUTHORIZE',
          callbackBody('nobody-777'),
        );
        await ctx.service.handleCallback(
          'THREADS',
          'DATA_DELETION',
          callbackBody('nobody-888'),
        );
        expect(warn).toHaveBeenCalledTimes(2);
        const [first, second] = warn.mock.calls.map(([m]) => String(m));
        expect(first).toContain('platform=TIKTOK');
        expect(first).toContain('kind=NO_MATCH');
        expect(second).toContain('platform=THREADS');
        expect(second).toContain('kind=NO_MATCH');
        // 계정 id는 남기지 않는다.
        expect(JSON.stringify(warn.mock.calls)).not.toContain('nobody');
      } finally {
        warn.mockRestore();
      }
    });

    it('does not warn when a verified callback matches a connection', async () => {
      const ctx = setup();
      seedTokens(
        ctx,
        { creatorId: A, platform: 'THREADS', externalAccountId: 'th-1' },
        { access: 'long', refresh: null },
      );
      seedTokens(
        ctx,
        { creatorId: B, platform: 'TIKTOK', externalAccountId: 'tt-1' },
        { access: 'long', refresh: 'r' },
      );
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        await ctx.service.handleCallback(
          'THREADS',
          'DATA_DELETION',
          callbackBody('th-1'),
        );
        await ctx.service.handleCallback(
          'TIKTOK',
          'DEAUTHORIZE',
          callbackBody('tt-1'),
        );
        expect(warn).not.toHaveBeenCalled();
      } finally {
        warn.mockRestore();
      }
    });

    it('returns ok false for an unverified callback', async () => {
      const ctx = setup();
      const row = ctx.store.seed({
        creatorId: A,
        platform: 'THREADS',
        externalAccountId: 'th-1',
      });
      await expect(
        ctx.service.handleCallback('THREADS', 'DATA_DELETION', {
          rawBody: JSON.stringify({ externalAccountId: 'th-1' }),
          headers: {},
        }),
      ).resolves.toEqual({ ok: false });
      expect(ctx.store.get(row.id).status).toBe('ACTIVE');
      expect(ctx.store.deletionRequests).toHaveLength(0);
    });

    it('reports deletion status by confirmation code', async () => {
      const ctx = setup();
      ctx.store.deletionRequests.push(
        {
          platform: 'THREADS',
          externalAccountId: 'a',
          confirmationCode: 'done',
          completedAt: NOW,
        },
        {
          platform: 'THREADS',
          externalAccountId: 'b',
          confirmationCode: 'waiting',
          completedAt: null,
        },
      );
      await expect(ctx.service.deletionStatus('done')).resolves.toBe(
        'COMPLETED',
      );
      await expect(ctx.service.deletionStatus('waiting')).resolves.toBe(
        'PENDING',
      );
      await expect(ctx.service.deletionStatus('unknown')).resolves.toBeNull();
    });
  });

  describe('token secrecy', () => {
    it('never puts tokens in results, logs, console output or thrown errors', async () => {
      const seen: unknown[] = [];
      const logger = (
        ['log', 'warn', 'error', 'debug', 'verbose'] as const
      ).map((m) =>
        jest.spyOn(Logger.prototype, m).mockImplementation((...args) => {
          seen.push(args);
        }),
      );
      const consoles = (['log', 'info', 'warn', 'error', 'debug'] as const).map(
        (m) =>
          jest.spyOn(console, m).mockImplementation((...args: unknown[]) => {
            seen.push(args);
          }),
      );
      const record = (value: unknown) => seen.push(describeValue(value));
      const attempt = async (fn: () => Promise<unknown>) => {
        try {
          record(await fn());
        } catch (error) {
          record(error);
        }
      };
      try {
        const ctx = setup();
        // 플랫폼이 토큰이 든 문자열(Error가 아닌 값)을 던진다.
        const leaky = 'fake:secret-token';
        ctx.connect.refreshError = leaky;
        ctx.connect.revokeError = leaky;

        // 플랫폼이 토큰을 돌려주는 연결 완료. 토큰 값이 결과·로그 어디에도 나오면 안 된다.
        ctx.connect.completeConnect = () =>
          Promise.resolve({
            externalAccountId: 'ext-1',
            handle: 'haru',
            followers: null,
            token: {
              accessToken: leaky,
              refreshToken: 'fakerefresh:secret-token',
              accessExpiresAt: new Date(NOW.getTime() + DAY),
              refreshExpiresAt: new Date(NOW.getTime() + 365 * DAY),
            },
            scopes: [],
          });
        await attempt(() => connectAccount(ctx, A, 'TIKTOK', 'whatever'));
        await attempt(() => ctx.service.listMine(A));
        const row = ctx.store.rows[0];
        await attempt(() => ctx.service.ensureFresh(row.id, { force: true }));
        row.accessExpiresAt = new Date(NOW.getTime() - MIN);
        await attempt(() => ctx.service.ensureFresh(row.id, { force: true }));
        await attempt(() => ctx.service.refreshDue());
        await attempt(() =>
          ctx.service.handleCallback(
            'TIKTOK',
            'DEAUTHORIZE',
            callbackBody('ext-1'),
          ),
        );
        // 다시 연결해 해제 경로(포트 revoke가 토큰 문자열을 던진다)도 지난다.
        await attempt(() => connectAccount(ctx, A, 'TIKTOK', 'whatever'));
        await attempt(() => ctx.service.disconnect(A, 'TIKTOK'));
        // 완료 때 포트가 토큰 문자열을 던지는 경우.
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        ctx.connect.completeConnect = () => Promise.reject(leaky);
        await attempt(() => connectAccount(ctx, B, 'TIKTOK', 'whatever'));
        // 열 수 없는 토큰.
        ctx.store.seed({
          creatorId: B,
          platform: 'THREADS',
          accessTokenEnc: 'secret-token',
          accessExpiresAt: new Date(NOW.getTime() + HOUR),
        });
        await attempt(() => ctx.service.refreshDue());
        await attempt(() => ctx.service.listMine(B));
        record(ctx.store.rows.map((r) => ({ ...r, accessTokenEnc: null })));
      } finally {
        [...logger, ...consoles].forEach((spy) => spy.mockRestore());
      }
      expect(seen.length).toBeGreaterThan(0);
      expect(JSON.stringify(seen)).not.toContain('secret-token');
    });
  });

  describe('instagram', () => {
    const PERSONAL =
      '개인 계정은 연동할 수 없어요. 인스타그램 앱에서 프로페셔널 계정으로 바꾼 뒤 다시 연동해 주세요.';
    const ALL = ['INSTAGRAM', 'TIKTOK', 'THREADS'];

    it('connects instagram and hands the followers to the store for the mirror', async () => {
      const ctx = setup({ enabled: ALL });
      const summary = await connectAccount(ctx, A, 'INSTAGRAM', 'Haru');
      expect(summary).toMatchObject({ platform: 'INSTAGRAM', handle: 'haru' });
      const row = ctx.store.rows[0];
      expect(ctx.store.followersOf(row.id)).toBe(0);
      expect(ctx.box.open(row.accessTokenEnc as string)).toBe('fake:Haru');
    });

    it('hands no followers to the store for a platform without them', async () => {
      const ctx = setup({ enabled: ALL });
      await connectAccount(ctx, A, 'TIKTOK', 'haru');
      expect(ctx.store.followersOf(ctx.store.rows[0].id)).toBeNull();
    });

    it('rejects a personal account with the personal account message (409)', async () => {
      const ctx = setup({ enabled: ALL });
      await expectAppError(
        connectAccount(ctx, A, 'INSTAGRAM', 'personal_haru'),
        'CONFLICT',
        PERSONAL,
      );
      expect(ctx.store.rows).toHaveLength(0);
    });

    it('lets a creator with a migrated legacy row reconnect the same handle while a reels collaboration holds money', async () => {
      const ctx = setup({
        enabled: ALL,
        collabs: { [A]: [collab('REELS', 'COUNTING')] },
      });
      ctx.store.seed({
        creatorId: A,
        platform: 'INSTAGRAM',
        externalAccountId: 'legacy:haru',
        handle: 'haru',
        status: 'NEEDS_RECONNECT',
        lastErrorCode: 'LEGACY_MIGRATED',
      });
      await expect(
        connectAccount(ctx, A, 'INSTAGRAM', 'haru'),
      ).resolves.toMatchObject({ handle: 'haru', status: 'ACTIVE' });
      expect(ctx.store.rows).toHaveLength(1);
      expect(ctx.store.rows[0].externalAccountId).toBe('fake-instagram-haru');
    });

    it('blocks switching a migrated legacy row to another handle while a reels collaboration holds money', async () => {
      const ctx = setup({
        enabled: ALL,
        collabs: { [A]: [collab('REELS', 'COUNTING')] },
      });
      ctx.store.seed({
        creatorId: A,
        platform: 'INSTAGRAM',
        externalAccountId: 'legacy:haru',
        handle: 'haru',
        status: 'NEEDS_RECONNECT',
      });
      await expectAppError(
        connectAccount(ctx, A, 'INSTAGRAM', 'other'),
        'CONFLICT',
        SWITCH_BLOCKED,
      );
    });

    it('refuses to disconnect instagram while a reels collaboration awaits payment, even without per-view pay', async () => {
      const ctx = setup({ enabled: ALL });
      await connectAccount(ctx, A, 'INSTAGRAM', 'haru');
      ctx.collabs[A] = [collab('REELS', 'AWAITING_PAYMENT')];
      await expectAppError(
        ctx.service.disconnect(A, 'INSTAGRAM'),
        'CONFLICT',
        DISCONNECT_BLOCKED,
      );
    });

    it('refreshes an Instagram token only within seven days', async () => {
      const ctx = setup({ enabled: ALL });
      const near = seedTokens(
        ctx,
        {
          creatorId: A,
          platform: 'INSTAGRAM',
          accessExpiresAt: new Date(NOW.getTime() + 6 * DAY),
        },
        { access: 'ig-near', refresh: null },
      );
      const far = seedTokens(
        ctx,
        {
          creatorId: B,
          platform: 'INSTAGRAM',
          accessExpiresAt: new Date(NOW.getTime() + 8 * DAY),
        },
        { access: 'ig-far', refresh: null },
      );
      await ctx.service.refreshDue();
      expect(ctx.connect.refreshes.map((r) => r.platform)).toEqual([
        'INSTAGRAM',
      ]);
      expect(ctx.store.get(near.id).accessExpiresAt).toEqual(
        new Date(NOW.getTime() + 60 * DAY),
      );
      expect(ctx.store.get(far.id).accessExpiresAt).toEqual(
        new Date(NOW.getTime() + 8 * DAY),
      );
    });

    describe('markInstagramTokenRejected', () => {
      it('leaves a connection whose token changed since it was read', async () => {
        const ctx = setup({ enabled: ALL });
        const row = seedTokens(
          ctx,
          { creatorId: A, platform: 'INSTAGRAM' },
          { access: 'new-token', refresh: null },
        );
        // 그사이 갱신·재연결로 토큰이 바뀌었으면 멀쩡한 연결이다.
        await ctx.service.markInstagramTokenRejected(A, 'old-token');
        expect(ctx.store.get(row.id).status).toBe('ACTIVE');
      });

      it('does nothing without a live instagram connection or for another platform', async () => {
        const ctx = setup({ enabled: ALL });
        await expect(
          ctx.service.markInstagramTokenRejected(A, 'ig-token'),
        ).resolves.toBeUndefined();
        const threads = seedTokens(
          ctx,
          { creatorId: B, platform: 'THREADS' },
          { access: 'ig-token', refresh: null },
        );
        await ctx.service.markInstagramTokenRejected(B, 'ig-token');
        expect(ctx.store.get(threads.id).status).toBe('ACTIVE');
      });
    });

    describe('openInstagramAccessToken', () => {
      it('opens the token of an ACTIVE instagram connection', async () => {
        const ctx = setup({ enabled: ALL });
        await connectAccount(ctx, A, 'INSTAGRAM', 'haru');
        await expect(ctx.service.openInstagramAccessToken(A)).resolves.toBe(
          'fake:haru',
        );
      });

      it('refreshes a token close to expiry before opening it', async () => {
        const ctx = setup({ enabled: ALL });
        const row = seedTokens(
          ctx,
          {
            creatorId: A,
            platform: 'INSTAGRAM',
            accessExpiresAt: new Date(NOW.getTime() + DAY),
          },
          { access: 'ig-token', refresh: null },
        );
        await expect(ctx.service.openInstagramAccessToken(A)).resolves.toBe(
          'ig-token',
        );
        expect(ctx.connect.refreshes).toHaveLength(1);
        expect(ctx.store.get(row.id).accessExpiresAt).toEqual(
          new Date(NOW.getTime() + 60 * DAY),
        );
      });

      it('returns null without a connection, for a connection that needs reconnecting, and for another platform', async () => {
        const ctx = setup({ enabled: ALL });
        await expect(
          ctx.service.openInstagramAccessToken(A),
        ).resolves.toBeNull();
        seedTokens(
          ctx,
          { creatorId: A, platform: 'INSTAGRAM', status: 'NEEDS_RECONNECT' },
          { access: 'ig-token', refresh: null },
        );
        await expect(
          ctx.service.openInstagramAccessToken(A),
        ).resolves.toBeNull();
        seedTokens(
          ctx,
          { creatorId: B, platform: 'THREADS' },
          { access: 'threads-token', refresh: null },
        );
        await expect(
          ctx.service.openInstagramAccessToken(B),
        ).resolves.toBeNull();
      });

      it('returns null after the portfolio marks the token rejected', async () => {
        const ctx = setup({ enabled: ALL });
        const row = seedTokens(
          ctx,
          { creatorId: A, platform: 'INSTAGRAM' },
          { access: 'ig-token', refresh: null },
        );
        await ctx.service.markInstagramTokenRejected(A, 'ig-token');
        expect(ctx.store.get(row.id).status).toBe('NEEDS_RECONNECT');
        await expect(
          ctx.service.openInstagramAccessToken(A),
        ).resolves.toBeNull();
      });

      it('returns null and logs only the kind when the token cannot be opened', async () => {
        const ctx = setup({ enabled: ALL });
        ctx.store.seed({
          creatorId: A,
          platform: 'INSTAGRAM',
          accessTokenEnc: 'not-a-sealed-value',
        });
        const warn = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        try {
          await expect(
            ctx.service.openInstagramAccessToken(A),
          ).resolves.toBeNull();
          expect(warn).toHaveBeenCalled();
          for (const [message] of warn.mock.calls) {
            expect(String(message)).not.toContain('not-a-sealed-value');
          }
        } finally {
          warn.mockRestore();
        }
      });
    });
  });
});

// 오류는 message·stack·직접 가진 값까지 모두 문자열로 풀어 검사 대상에 넣는다.
function describeValue(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
      own: Object.fromEntries(
        Object.getOwnPropertyNames(value).map((k) => [
          k,
          (value as unknown as Record<string, unknown>)[k],
        ]),
      ),
    };
  }
  return value;
}
