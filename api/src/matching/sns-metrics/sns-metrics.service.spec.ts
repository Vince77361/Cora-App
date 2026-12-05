import { Logger } from '@nestjs/common';
import { SecretBox } from '../../core/common/crypto/secret-box';
import {
  PlatformMetricsPort,
  PostMetrics,
  PostRef,
  SnsConnection,
  SnsMetricUnavailableError,
  SnsPostNotOwnedError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
} from '../../core/integrations/platform-metrics';
import { ConfigService } from '@nestjs/config';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeSnsConnectionsReader } from '../../../test/support/fake-sns-connections.reader';
import {
  FakeSnsConnectionsStore,
  StoredSnsConnection,
} from '../../../test/support/fake-sns-connections.store';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import { FakeSnsCallbackAdapter } from '../../core/integrations/platform-metrics/fake-sns-callback.adapter';
import { FakeSnsConnectAdapter } from '../../core/integrations/platform-metrics/fake-sns-connect.adapter';
import type { SnsTokenSet } from '../../core/integrations/platform-metrics';
import {
  ApiMetricPlatform,
  ConnectPlatform,
} from '../../core/integrations/platform-metrics';
import {
  ActiveSnsConnection,
  SnsConnectionsReader,
} from './sns-connections.reader';
import { SnsConnectionsService } from './sns-connections.service';
import { LiveSnsConnection } from './sns-connections.repository';
import { SnsMetricsService } from './sns-metrics.service';
import { SnsReadFailedError } from './view-read-errors';

const NOW = new Date('2026-11-23T03:00:00.000Z');
const SUBMITTED_AT = new Date('2026-11-20T03:00:00.000Z');
const TOKEN = 'ACCESS-TOKEN-SECRET-9f3a';
const CREATOR = '11111111-1111-4111-8111-111111111111';

const REF: PostRef = {
  platform: 'TIKTOK',
  postKey: '7300000000000000001',
  url: 'https://www.tiktok.com/@h/video/7300000000000000001',
};

// 손으로 쓴 포트. 받은 연결(복호화된 토큰 포함)을 기록하고, 시험이 정한 대로 답하거나 던진다.
class ScriptedMetricsPort extends PlatformMetricsPort {
  ownership: boolean | (() => boolean) = true;
  metrics: PostMetrics | (() => PostMetrics) = {
    views: 1234,
    viewsMetricName: 'view_count',
    likes: 50,
    comments: 5,
    observedAt: NOW,
  };
  readonly ownershipCalls: Array<{ connection: SnsConnection; ref: PostRef }> =
    [];
  readonly readCalls: Array<{
    connection: SnsConnection;
    ref: PostRef;
    options?: { submittedAt: Date };
  }> = [];

  verifyOwnership(connection: SnsConnection, ref: PostRef): Promise<boolean> {
    this.ownershipCalls.push({ connection: { ...connection }, ref });
    try {
      return Promise.resolve(
        typeof this.ownership === 'function'
          ? this.ownership()
          : this.ownership,
      );
    } catch (e) {
      return Promise.reject(e as Error);
    }
  }

  readMetrics(
    connection: SnsConnection,
    ref: PostRef,
    options?: { submittedAt: Date },
  ): Promise<PostMetrics> {
    this.readCalls.push({ connection: { ...connection }, ref, options });
    try {
      return Promise.resolve(
        typeof this.metrics === 'function' ? this.metrics() : this.metrics,
      );
    } catch (e) {
      return Promise.reject(e as Error);
    }
  }
}

const KEY = Buffer.alloc(32, 5).toString('base64');
const OTHER_KEY = Buffer.alloc(32, 6).toString('base64');

// 갱신·기록 호출만 세는 가짜. 갱신은 늘 "그대로 써도 된다"고 답한다(진짜 갱신은 아래 setupLive가 시험한다).
class StubConnections {
  ensureCalls: Array<{ id: string; force: boolean }> = [];
  reads: string[] = [];
  errors: Array<{ id: string; code: string }> = [];
  ensureResult: 'OK' | 'RECONNECT' = 'OK';

  ensureFresh(id: string, opts: { force?: boolean } = {}) {
    this.ensureCalls.push({ id, force: opts.force === true });
    return Promise.resolve(this.ensureResult);
  }
  recordRead(id: string) {
    this.reads.push(id);
    return Promise.resolve();
  }
  recordError(id: string, code: string) {
    this.errors.push({ id, code });
    return Promise.resolve();
  }
  marked: string[] = [];
  markedWith: Array<{
    accessTokenEnc: string | null;
    refreshTokenEnc: string | null;
  }> = [];
  markNeedsReconnect(
    id: string,
    expected: {
      accessTokenEnc: string | null;
      refreshTokenEnc: string | null;
    },
  ) {
    this.marked.push(id);
    this.markedWith.push(expected);
    return Promise.resolve();
  }
}

function setup(opts: { box?: SecretBox; open?: ConnectPlatform[] } = {}) {
  const box = opts.box ?? new SecretBox(KEY);
  const reader = new FakeSnsConnectionsReader();
  const port = new ScriptedMetricsPort();
  const clock = new FakeClock(NOW);
  const stub = new StubConnections();
  const service = new SnsMetricsService(
    reader,
    port,
    box,
    clock,
    SnsPlatformGate.of(opts.open ?? ['TIKTOK', 'THREADS']),
    stub as unknown as SnsConnectionsService,
  );
  const connect = (patch: Partial<ActiveSnsConnection> = {}) => {
    const row: ActiveSnsConnection = {
      id: 'conn-1',
      creatorId: CREATOR,
      platform: 'TIKTOK',
      externalAccountId: 'ext-1',
      handle: 'creator_handle',
      accessTokenEnc: new SecretBox(KEY).seal(TOKEN),
      accessExpiresAt: null,
      ...patch,
    };
    reader.add(row);
    return row;
  };
  return { service, reader, port, clock, box, connect, stub };
}

const collaboration = (
  patch: Partial<{
    platform: PostRef['platform'] | null;
    postKey: string | null;
    submittedUrl: string | null;
    submittedAt: Date | null;
  }> = {},
) => ({
  id: 'collab-1',
  creatorId: CREATOR,
  submittedAt: SUBMITTED_AT as Date | null,
  platform: 'TIKTOK' as PostRef['platform'] | null,
  postKey: REF.postKey as string | null,
  submittedUrl: REF.url as string | null,
  ...patch,
});

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (e) {
    return e;
  }
  throw new Error('expected a rejection');
}

// Logger의 모든 출력 메서드를 가로채 무엇이 찍혔는지 모은다.
let logged: string[] = [];
const LOGGER_METHODS = [
  'log',
  'error',
  'warn',
  'debug',
  'verbose',
  'fatal',
] as const;
const spies: jest.SpyInstance[] = [];

beforeEach(() => {
  logged = [];
  for (const method of LOGGER_METHODS) {
    spies.push(
      jest
        .spyOn(Logger.prototype, method)
        .mockImplementation((...args: unknown[]) => {
          logged.push(
            args
              .map((a) =>
                typeof a === 'string' ? a : JSON.stringify(a, errorReplacer),
              )
              .join(' '),
          );
        }),
    );
  }
});

afterEach(() => {
  for (const spy of spies.splice(0)) spy.mockRestore();
});

function errorReplacer(_key: string, value: unknown): unknown {
  return value instanceof Error
    ? { name: value.name, message: value.message, stack: value.stack }
    : value;
}

// 던진 오류의 모든 면(메시지·스택·cause·직렬화)과 로그 출력 어디에도 비밀 문자열이 없어야 한다.
function expectNoLeak(secret: string, error?: unknown) {
  expect(logged.join('\n')).not.toContain(secret);
  if (error instanceof Error) {
    expect(error.message).not.toContain(secret);
    expect(error.stack ?? '').not.toContain(secret);
    expect(
      JSON.stringify(error, Object.getOwnPropertyNames(error)),
    ).not.toContain(secret);
    expect(error.cause).toBeUndefined();
  }
}

describe('SnsMetricsService.verifyOwned', () => {
  it('returns no-connection when the creator has no active connection', async () => {
    const { service, port } = setup();
    await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe(
      'no-connection',
    );
    expect(port.ownershipCalls).toHaveLength(0);
  });

  it('looks the connection up by creator and the post platform', async () => {
    const { service, reader } = setup();
    await service.verifyOwned(CREATOR, REF);
    expect(reader.liveLookups).toEqual([
      { creatorId: CREATOR, platform: 'TIKTOK' },
    ]);
  });

  it('returns owned when the port confirms ownership, passing the opened token only to the port', async () => {
    const { service, port, connect } = setup();
    connect();
    await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe('owned');
    expect(port.ownershipCalls).toEqual([
      {
        connection: {
          platform: 'TIKTOK',
          externalAccountId: 'ext-1',
          handle: 'creator_handle',
          accessToken: TOKEN,
        },
        ref: REF,
      },
    ]);
  });

  it('returns not-owned when the port says the post is not on the account', async () => {
    const { service, port, connect } = setup();
    connect();
    port.ownership = false;
    await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe('not-owned');
  });

  it('treats a post-not-owned error from the port as not-owned', async () => {
    const { service, port, connect } = setup();
    connect();
    port.ownership = () => {
      throw new SnsPostNotOwnedError();
    };
    await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe('not-owned');
  });

  // 수정 1회차에서 일부러 바꾼 시험: 플랫폼이 토큰을 거절해도 연결은 있으므로 "연결 없음"이 아니라 "다시 연결"이다.
  it('treats a connection whose token the platform keeps rejecting as needs-reconnect', async () => {
    const { service, port, connect, stub } = setup();
    const row = connect();
    port.ownership = () => {
      throw new SnsTokenExpiredError();
    };
    await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe(
      'needs-reconnect',
    );
    expect(stub.ensureCalls).toEqual([
      { id: row.id, force: false },
      { id: row.id, force: true },
    ]);
    expect(stub.marked).toEqual([row.id]);
    // 표시는 거절된 토큰의 봉한 값과 함께 가야 그사이 바뀐 연결을 덮지 않는다.
    expect(stub.markedWith).toEqual([
      { accessTokenEnc: row.accessTokenEnc, refreshTokenEnc: null },
    ]);
  });

  // 수정 1회차에서 일부러 바꾼 시험: 갱신 뒤에도 만료인 연결은 "다시 연결"이다.
  it('treats a connection whose access token already expired as needs-reconnect without calling the platform', async () => {
    const { service, port, connect } = setup();
    connect({ accessExpiresAt: new Date(NOW.getTime() - 1) });
    await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe(
      'needs-reconnect',
    );
    expect(port.ownershipCalls).toHaveLength(0);
  });

  it('treats a token expiring exactly now as expired and one expiring a millisecond later as usable', async () => {
    const a = setup();
    a.connect({ accessExpiresAt: new Date(NOW.getTime()) });
    await expect(a.service.verifyOwned(CREATOR, REF)).resolves.toBe(
      'needs-reconnect',
    );
    const b = setup();
    b.connect({ accessExpiresAt: new Date(NOW.getTime() + 1) });
    await expect(b.service.verifyOwned(CREATOR, REF)).resolves.toBe('owned');
  });

  it('treats an active connection without a stored token as no-connection', async () => {
    const { service, port, connect } = setup();
    connect({ accessTokenEnc: null });
    await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe(
      'no-connection',
    );
    expect(port.ownershipCalls).toHaveLength(0);
  });

  it.each(['NAVER_BLOG', 'YOUTUBE', 'TISTORY'] as const)(
    'throws when the platform %s cannot be read by API (callers route with viaSnsMetrics first)',
    async (platform) => {
      const { service, reader } = setup();
      await expect(
        service.verifyOwned(CREATOR, { ...REF, platform }),
      ).rejects.toThrow(Error);
      expect(reader.lookups).toHaveLength(0);
      expect(reader.liveLookups).toHaveLength(0);
    },
  );

  it('throws SnsReadFailedError UNKNOWN, not no-connection, when the stored token is tampered with', async () => {
    const { service, port, connect } = setup();
    const row = connect();
    const parts = (row.accessTokenEnc as string).split(':');
    parts[3] = Buffer.from('tampered-body').toString('base64');
    row.accessTokenEnc = parts.join(':');
    const error = await rejection(service.verifyOwned(CREATOR, REF));
    expect(error).toBeInstanceOf(SnsReadFailedError);
    expect(error).toMatchObject({ kind: 'UNKNOWN' });
    expect(port.ownershipCalls).toHaveLength(0);
    expectNoLeak(TOKEN, error);
  });

  it('throws SnsReadFailedError UNKNOWN when the token was sealed with another key', async () => {
    const { service, connect } = setup();
    connect({ accessTokenEnc: new SecretBox(OTHER_KEY).seal(TOKEN) });
    const error = await rejection(service.verifyOwned(CREATOR, REF));
    expect(error).toMatchObject({ kind: 'UNKNOWN' });
    expectNoLeak(TOKEN, error);
  });

  it('throws SnsReadFailedError UNKNOWN when no token key is configured, without echoing the key setting message', async () => {
    const sealed = new SecretBox(KEY).seal(TOKEN);
    const { service, connect } = setup({ box: new SecretBox(undefined) });
    connect({ accessTokenEnc: sealed });
    const error = await rejection(service.verifyOwned(CREATOR, REF));
    expect(error).toBeInstanceOf(SnsReadFailedError);
    expect(error).toMatchObject({ kind: 'UNKNOWN' });
    // SecretBox의 AppError 메시지를 그대로 전파하지 않는다: 종류 이름만 남는다.
    expect((error as Error).message).toBe('UNKNOWN');
    expect((error as Error).message).not.toContain('PAYOUT_ACCOUNT_KEY');
    expectNoLeak(sealed, error);
  });

  it('rethrows a rate limit from the port as a retryable SnsReadFailedError', async () => {
    const { service, port, connect } = setup();
    connect();
    port.ownership = () => {
      throw new SnsRateLimitedError(30);
    };
    const error = await rejection(service.verifyOwned(CREATOR, REF));
    expect(error).toMatchObject({ kind: 'RATE_LIMITED' });
  });

  it('wraps an unexpected port error without carrying its message, even when it embeds the token', async () => {
    const { service, port, connect } = setup();
    connect();
    port.ownership = () => {
      throw new Error(
        `GET https://graph.example/me?access_token=${TOKEN} failed: ${TOKEN}`,
      );
    };
    const error = await rejection(service.verifyOwned(CREATOR, REF));
    expect(error).toBeInstanceOf(SnsReadFailedError);
    expect(error).toMatchObject({ kind: 'UNKNOWN' });
    expectNoLeak(TOKEN, error);
  });

  it('does not treat an unavailable-metric error during ownership as ownership', async () => {
    const { service, port, connect } = setup();
    connect();
    port.ownership = () => {
      throw new SnsMetricUnavailableError();
    };
    const error = await rejection(service.verifyOwned(CREATOR, REF));
    expect(error).toMatchObject({ kind: 'UNKNOWN' });
  });
});

describe('SnsMetricsService.readViews', () => {
  it('returns the views and the supporting metrics for a readable post', async () => {
    const { service, port, connect } = setup();
    connect();
    const outcome = await service.readViews(collaboration(), {
      finalAttempt: false,
    });
    expect(outcome).toEqual({
      kind: 'VIEWS',
      views: 1234,
      metrics: port.metrics,
    });
    expect(outcome).toMatchObject({
      metrics: { likes: 50, comments: 5 },
    });
    expect(port.readCalls).toEqual([
      {
        connection: {
          platform: 'TIKTOK',
          externalAccountId: 'ext-1',
          handle: 'creator_handle',
          accessToken: TOKEN,
        },
        ref: REF,
        options: { submittedAt: SUBMITTED_AT },
      },
    ]);
  });

  it('looks up the connection of the collaboration creator on the post platform', async () => {
    const { service, reader, connect } = setup();
    connect();
    await service.readViews(collaboration(), { finalAttempt: false });
    // 갱신 뒤 토큰이 바뀌었을 수 있어 한 번 더 읽으므로 조회가 두 번이다. 둘 다 같은 크리에이터·플랫폼이다.
    expect(reader.lookups).toEqual([
      { creatorId: CREATOR, platform: 'TIKTOK' },
      { creatorId: CREATOR, platform: 'TIKTOK' },
    ]);
  });

  it('reads the post from the stored platform and key when there is no submitted url', async () => {
    const { service, port, connect } = setup();
    connect();
    await service.readViews(collaboration({ submittedUrl: null }), {
      finalAttempt: false,
    });
    expect(port.readCalls[0].ref).toEqual({
      platform: 'TIKTOK',
      postKey: REF.postKey,
      url: '',
    });
  });

  it('passes no submittedAt option when the collaboration has none', async () => {
    const { service, port, connect } = setup();
    connect();
    await service.readViews(collaboration({ submittedAt: null }), {
      finalAttempt: false,
    });
    expect(port.readCalls[0].options).toBeUndefined();
  });

  it('returns NO_VALUE when the platform has no primary views value yet', async () => {
    const { service, port, connect } = setup();
    connect();
    port.metrics = {
      views: null,
      viewsMetricName: 'view_count',
      observedAt: NOW,
    };
    await expect(
      service.readViews(collaboration(), { finalAttempt: false }),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'NO_VALUE' });
  });

  it('returns NO_VALUE when the collaboration has no resolvable post', async () => {
    const { service, port, reader, connect } = setup();
    connect();
    await expect(
      service.readViews(
        collaboration({ platform: null, postKey: null, submittedUrl: null }),
        { finalAttempt: false },
      ),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'NO_VALUE' });
    expect(reader.lookups).toHaveLength(0);
    expect(port.readCalls).toHaveLength(0);
  });

  it('returns NO_CONNECTION when the creator has no active connection', async () => {
    const { service, port } = setup();
    await expect(
      service.readViews(collaboration(), { finalAttempt: false }),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'NO_CONNECTION' });
    expect(port.readCalls).toHaveLength(0);
  });

  it('returns NO_CONNECTION for an active connection without a stored token', async () => {
    const { service, port, connect } = setup();
    connect({ accessTokenEnc: null });
    await expect(
      service.readViews(collaboration(), { finalAttempt: false }),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'NO_CONNECTION' });
    expect(port.readCalls).toHaveLength(0);
  });

  it('returns TOKEN_EXPIRED without calling the platform when the access token is past its expiry', async () => {
    const { service, port, connect } = setup();
    connect({ accessExpiresAt: new Date(NOW.getTime()) });
    await expect(
      service.readViews(collaboration(), { finalAttempt: false }),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'TOKEN_EXPIRED' });
    expect(port.readCalls).toHaveLength(0);
  });

  it('throws when the post platform cannot be read by API', async () => {
    const { service, reader } = setup();
    await expect(
      service.readViews(
        collaboration({
          platform: 'NAVER_BLOG',
          postKey: 'abc/123',
          submittedUrl: 'https://blog.naver.com/abc/123',
        }),
        { finalAttempt: false },
      ),
    ).rejects.toThrow(Error);
    expect(reader.lookups).toHaveLength(0);
  });

  describe('error mapping', () => {
    it.each([false, true])(
      'maps an unavailable metric to UNAVAILABLE (finalAttempt=%s)',
      async (finalAttempt) => {
        const { service, port, connect } = setup();
        connect();
        port.metrics = () => {
          throw new SnsMetricUnavailableError();
        };
        await expect(
          service.readViews(collaboration(), { finalAttempt }),
        ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'UNAVAILABLE' });
      },
    );

    it.each([false, true])(
      'maps a token the platform rejected to TOKEN_EXPIRED (finalAttempt=%s)',
      async (finalAttempt) => {
        const { service, port, connect } = setup();
        connect();
        port.metrics = () => {
          throw new SnsTokenExpiredError();
        };
        await expect(
          service.readViews(collaboration(), { finalAttempt }),
        ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'TOKEN_EXPIRED' });
      },
    );

    it.each([false, true])(
      'maps a post that is no longer owned to NOT_OWNED (finalAttempt=%s)',
      async (finalAttempt) => {
        const { service, port, connect } = setup();
        connect();
        port.metrics = () => {
          throw new SnsPostNotOwnedError();
        };
        await expect(
          service.readViews(collaboration(), { finalAttempt }),
        ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'NOT_OWNED' });
      },
    );

    it('rethrows a rate limit as a retryable SnsReadFailedError before the final attempt', async () => {
      const { service, port, connect } = setup();
      connect();
      port.metrics = () => {
        throw new SnsRateLimitedError(60);
      };
      const error = await rejection(
        service.readViews(collaboration(), { finalAttempt: false }),
      );
      expect(error).toBeInstanceOf(SnsReadFailedError);
      expect(error).toMatchObject({ kind: 'RATE_LIMITED' });
    });

    it('records a rate limit on the final attempt as an unreadable day', async () => {
      const { service, port, connect } = setup();
      connect();
      port.metrics = () => {
        throw new SnsRateLimitedError(60);
      };
      await expect(
        service.readViews(collaboration(), { finalAttempt: true }),
      ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'RATE_LIMITED_FINAL' });
    });

    it('rethrows an unexpected error as a retryable SnsReadFailedError before the final attempt', async () => {
      const { service, port, connect } = setup();
      connect();
      port.metrics = () => {
        throw new Error('boom');
      };
      const error = await rejection(
        service.readViews(collaboration(), { finalAttempt: false }),
      );
      expect(error).toBeInstanceOf(SnsReadFailedError);
      expect(error).toMatchObject({ kind: 'UNKNOWN' });
    });

    it('records an unexpected error on the final attempt as NO_VALUE', async () => {
      const { service, port, connect } = setup();
      connect();
      port.metrics = () => {
        throw new Error('boom');
      };
      await expect(
        service.readViews(collaboration(), { finalAttempt: true }),
      ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'NO_VALUE' });
    });
  });

  describe('decryption failures', () => {
    it('throws SnsReadFailedError UNKNOWN instead of NO_CONNECTION when the token cannot be opened and retries remain', async () => {
      const { service, port, connect } = setup();
      connect({ accessTokenEnc: new SecretBox(OTHER_KEY).seal(TOKEN) });
      // 재시도가 남았으면 던져 큐가 다시 시도하게 한다(설정 오류가 재시도 실패 로그로 드러난다).
      const error = await rejection(
        service.readViews(collaboration(), { finalAttempt: false }),
      );
      expect(error).toBeInstanceOf(SnsReadFailedError);
      expect(error).toMatchObject({ kind: 'UNKNOWN' });
      expectNoLeak(TOKEN, error);
      expect(port.readCalls).toHaveLength(0);
    });

    it('returns UNREADABLE NO_VALUE on the final attempt when the token cannot be opened, without leaking the token', async () => {
      const sealed = new SecretBox(OTHER_KEY).seal(TOKEN);
      const { service, port, connect } = setup();
      connect({ accessTokenEnc: sealed });
      // 마지막 시도에서 던지면 그날 스냅샷이 비어 정산이 막히므로 못 읽은 날로 돌려주고, 오류 로그로 드러낸다.
      const outcome = await service.readViews(collaboration(), {
        finalAttempt: true,
      });
      expect(outcome).toEqual({ kind: 'UNREADABLE', reason: 'NO_VALUE' });
      expect(port.readCalls).toHaveLength(0);
      expect(logged.some((line) => line.includes('kind=UNKNOWN'))).toBe(true);
      for (const secret of [TOKEN, sealed, KEY, OTHER_KEY]) {
        expectNoLeak(secret);
        expect(JSON.stringify(outcome)).not.toContain(secret);
      }
    });

    it('throws SnsReadFailedError UNKNOWN when no token key is configured and does not forward the key message', async () => {
      const sealed = new SecretBox(KEY).seal(TOKEN);
      const { service, connect } = setup({ box: new SecretBox('') });
      connect({ accessTokenEnc: sealed });
      const error = await rejection(
        service.readViews(collaboration(), { finalAttempt: false }),
      );
      expect(error).toMatchObject({ kind: 'UNKNOWN' });
      expect((error as Error).message).toBe('UNKNOWN');
      expectNoLeak(sealed, error);
    });
  });

  describe('token secrecy', () => {
    const leakyErrors: Array<[string, () => never]> = [
      [
        'a generic error with the token in its message',
        () => {
          throw new Error(
            `GET /v2/video/list?access_token=${TOKEN} 500 ${TOKEN}`,
          );
        },
      ],
      [
        'a rate limit error with the token in its message',
        () => {
          throw new SnsRateLimitedError(10, `limited for ${TOKEN}`);
        },
      ],
      [
        'an unavailable error with the token in its message',
        () => {
          throw new SnsMetricUnavailableError(`no metric for ${TOKEN}`);
        },
      ],
      [
        'a token expired error with the token in its message',
        () => {
          throw new SnsTokenExpiredError(`expired ${TOKEN}`);
        },
      ],
      [
        'a not owned error with the token in its message',
        () => {
          throw new SnsPostNotOwnedError(`not yours ${TOKEN}`);
        },
      ],
      [
        'an error carrying the token in cause',
        () => {
          throw new Error('wrapped', { cause: new Error(TOKEN) });
        },
      ],
    ];

    it.each(leakyErrors)(
      'keeps the token out of thrown errors and logs for %s',
      async (_label, thrower) => {
        for (const finalAttempt of [false, true]) {
          const { service, port, connect } = setup();
          connect();
          port.metrics = thrower;
          let thrown: unknown;
          let returned: unknown;
          try {
            returned = await service.readViews(collaboration(), {
              finalAttempt,
            });
          } catch (e) {
            thrown = e;
          }
          expectNoLeak(TOKEN, thrown);
          expect(JSON.stringify(returned ?? null)).not.toContain(TOKEN);
          expect(JSON.stringify(thrown ?? null)).not.toContain(TOKEN);
        }
      },
    );

    it.each(leakyErrors)(
      'keeps the token out of thrown errors and logs for %s during verifyOwned',
      async (_label, thrower) => {
        const { service, port, connect } = setup();
        connect();
        port.ownership = thrower;
        let thrown: unknown;
        try {
          await service.verifyOwned(CREATOR, REF);
        } catch (e) {
          thrown = e;
        }
        expectNoLeak(TOKEN, thrown);
      },
    );

    it('does not put the token in the returned metrics', async () => {
      const { service, connect } = setup();
      connect();
      const outcome = await service.readViews(collaboration(), {
        finalAttempt: false,
      });
      expect(JSON.stringify(outcome)).not.toContain(TOKEN);
    });

    it('logs only kinds, the platform and the collaboration id when a read is mapped to unreadable', async () => {
      const { service, port, connect } = setup();
      connect();
      port.metrics = () => {
        throw new SnsTokenExpiredError(`expired ${TOKEN}`);
      };
      await service.readViews(collaboration(), { finalAttempt: false });
      const text = logged.join('\n');
      expect(text).toContain('TOKEN_EXPIRED');
      expect(text).toContain('TIKTOK');
      expect(text).toContain('collab-1');
      expect(text).not.toContain(TOKEN);
    });
  });
});

// 진짜 SnsConnectionsService와 손으로 쓴 저장소로 갱신·기록까지 이어서 시험한다.
class StoreBackedReader extends SnsConnectionsReader {
  constructor(private readonly store: FakeSnsConnectionsStore) {
    super();
  }
  findActive(creatorId: string, platform: ApiMetricPlatform) {
    const row = this.store.rows.find(
      (r) =>
        r.creatorId === creatorId &&
        r.platform === platform &&
        r.status === 'ACTIVE' &&
        r.deletedAt === null,
    );
    return Promise.resolve<ActiveSnsConnection | null>(
      row === undefined
        ? null
        : {
            id: row.id,
            creatorId: row.creatorId,
            platform,
            externalAccountId: row.externalAccountId,
            handle: row.handle,
            accessTokenEnc: row.accessTokenEnc,
            accessExpiresAt: row.accessExpiresAt,
          },
    );
  }
  findLive(
    creatorId: string,
    platform: ConnectPlatform,
  ): Promise<LiveSnsConnection | null> {
    return this.store.findLive(creatorId, platform);
  }
}

class RefreshableConnect extends FakeSnsConnectAdapter {
  refreshCount = 0;
  refreshError: unknown = null;

  override refresh(platform: ApiMetricPlatform, token: SnsTokenSet) {
    this.refreshCount += 1;
    if (this.refreshError !== null) {
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject(this.refreshError);
    }
    return super.refresh(platform, token);
  }
}

class RecordFailingStore extends FakeSnsConnectionsStore {
  override recordRead(): Promise<void> {
    return Promise.reject(new Error(`db down ${TOKEN}`));
  }
}

const REFRESH_TOKEN = 'REFRESH-TOKEN-SECRET-77c1';
const HOUR = 60 * 60 * 1000;

function setupLive(opts: { store?: FakeSnsConnectionsStore } = {}) {
  const clock = new FakeClock(NOW);
  const box = new SecretBox(KEY);
  const store = opts.store ?? new FakeSnsConnectionsStore();
  const connect = new RefreshableConnect(clock);
  const port = new ScriptedMetricsPort();
  const connectionsService = new SnsConnectionsService(
    store,
    connect,
    new FakeSnsCallbackAdapter(),
    {} as never,
    {} as never,
    box,
    SnsPlatformGate.of(['TIKTOK', 'THREADS']),
    { get: () => undefined } as unknown as ConfigService,
    clock,
  );
  const service = new SnsMetricsService(
    new StoreBackedReader(store),
    port,
    box,
    clock,
    SnsPlatformGate.of(['TIKTOK', 'THREADS']),
    connectionsService,
  );
  const seed = (
    patch: Partial<StoredSnsConnection> = {},
  ): StoredSnsConnection =>
    store.seed({
      creatorId: CREATOR,
      platform: 'TIKTOK',
      handle: 'creator_handle',
      accessTokenEnc: box.seal(TOKEN),
      refreshTokenEnc: box.seal(REFRESH_TOKEN),
      accessExpiresAt: new Date(NOW.getTime() + 20 * HOUR),
      refreshExpiresAt: new Date(NOW.getTime() + 300 * 24 * HOUR),
      ...patch,
    });
  return { service, store, connect, port, clock, box, seed };
}

describe('SnsMetricsService with token refresh and read records', () => {
  it('returns NO_CONNECTION without calling the platform when the platform gate is closed', async () => {
    const { service, port, reader, connect, stub } = setup({
      open: ['THREADS'],
    });
    connect();
    await expect(
      service.readViews(collaboration(), { finalAttempt: false }),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'NO_CONNECTION' });
    // 플랫폼도 저장소도 건드리지 않는다: 읽기도, 갱신도, 기록도 없다.
    expect(port.readCalls).toHaveLength(0);
    expect(reader.lookups).toHaveLength(0);
    expect(stub.ensureCalls).toHaveLength(0);
    expect(stub.reads).toHaveLength(0);
    expect(stub.errors).toHaveLength(0);
  });

  it('refreshes a TikTok token before reading when it is close to expiry', async () => {
    const { service, port, connect, seed } = setupLive();
    seed({ accessExpiresAt: new Date(NOW.getTime() + HOUR) });
    const outcome = await service.readViews(collaboration(), {
      finalAttempt: false,
    });
    expect(outcome.kind).toBe('VIEWS');
    expect(connect.refreshCount).toBe(1);
    // 갱신으로 바뀐 새 토큰으로 읽는다.
    expect(port.readCalls).toHaveLength(1);
    expect(port.readCalls[0].connection.accessToken).toBe(`${TOKEN}#1`);
  });

  it('does not refresh a token that is not close to expiry', async () => {
    const { service, port, connect, seed } = setupLive();
    seed();
    await service.readViews(collaboration(), { finalAttempt: false });
    expect(connect.refreshCount).toBe(0);
    expect(port.readCalls[0].connection.accessToken).toBe(TOKEN);
  });

  it('retries the read once after a token-expired error and a successful refresh', async () => {
    const { service, port, connect, seed, store } = setupLive();
    const row = seed();
    port.metrics = () => {
      // 첫 읽기만 토큰이 거절된다.
      if (port.readCalls.length === 1) throw new SnsTokenExpiredError();
      return {
        views: 77,
        viewsMetricName: 'view_count',
        observedAt: NOW,
      };
    };
    const outcome = await service.readViews(collaboration(), {
      finalAttempt: false,
    });
    expect(outcome).toMatchObject({ kind: 'VIEWS', views: 77 });
    expect(connect.refreshCount).toBe(1);
    expect(port.readCalls.map((c) => c.connection.accessToken)).toEqual([
      TOKEN,
      `${TOKEN}#1`,
    ]);
    expect(store.get(row.id).status).toBe('ACTIVE');
  });

  it('returns TOKEN_EXPIRED after one retry when the platform still rejects the refreshed token', async () => {
    const { service, port, connect, seed, store } = setupLive();
    const row = seed();
    port.metrics = () => {
      throw new SnsTokenExpiredError();
    };
    await expect(
      service.readViews(collaboration(), { finalAttempt: false }),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'TOKEN_EXPIRED' });
    // 더 돌지 않는다: 강제 갱신 한 번, 읽기 두 번.
    expect(connect.refreshCount).toBe(1);
    expect(port.readCalls).toHaveLength(2);
    // 갱신한 토큰도 거절이면 다시 연결해야 한다(설계 Ruling 14).
    expect(store.get(row.id).status).toBe('NEEDS_RECONNECT');
    expect(store.get(row.id).lastErrorCode).toBe('TOKEN_EXPIRED');
  });

  it('returns TOKEN_EXPIRED and leaves NEEDS_RECONNECT when refresh is rejected', async () => {
    const { service, port, connect, seed, store } = setupLive();
    const row = seed();
    port.metrics = () => {
      throw new SnsTokenExpiredError();
    };
    connect.refreshError = new SnsTokenExpiredError();
    await expect(
      service.readViews(collaboration(), { finalAttempt: false }),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'TOKEN_EXPIRED' });
    expect(store.get(row.id).status).toBe('NEEDS_RECONNECT');
    expect(port.readCalls).toHaveLength(1);
  });

  it('returns TOKEN_EXPIRED without reading when the proactive refresh is rejected', async () => {
    const { service, port, connect, seed, store } = setupLive();
    const row = seed({ accessExpiresAt: new Date(NOW.getTime() + HOUR) });
    connect.refreshError = new SnsTokenExpiredError();
    await expect(
      service.readViews(collaboration(), { finalAttempt: false }),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'TOKEN_EXPIRED' });
    expect(port.readCalls).toHaveLength(0);
    expect(store.get(row.id).status).toBe('NEEDS_RECONNECT');
  });

  it('records lastReadAt after a successful read', async () => {
    const { service, seed, store } = setupLive();
    const row = seed({ lastErrorCode: 'RATE_LIMITED' });
    await service.readViews(collaboration(), { finalAttempt: false });
    expect(store.get(row.id).lastReadAt).toEqual(NOW);
    expect(store.get(row.id).lastErrorCode).toBeNull();
  });

  it('records the reason after an unreadable read', async () => {
    const { service, port, seed, store } = setupLive();
    const row = seed();
    port.metrics = () => {
      throw new SnsPostNotOwnedError();
    };
    await service.readViews(collaboration(), { finalAttempt: false });
    expect(store.get(row.id).lastErrorCode).toBe('NOT_OWNED');
    expect(store.get(row.id).lastReadAt).toBeNull();
  });

  it('does not record anything when there is no connection to record on', async () => {
    const { service, store } = setupLive();
    await expect(
      service.readViews(collaboration(), { finalAttempt: false }),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'NO_CONNECTION' });
    expect(store.rows).toHaveLength(0);
  });

  it('still returns the views when recording the read fails', async () => {
    const { service, seed, store } = setupLive({
      store: new RecordFailingStore(),
    });
    const row = seed();
    const outcome = await service.readViews(collaboration(), {
      finalAttempt: false,
    });
    expect(outcome).toMatchObject({ kind: 'VIEWS', views: 1234 });
    expect(store.get(row.id).lastReadAt).toBeNull();
    expectNoLeak(TOKEN);
  });

  it('returns NO_VALUE on the final attempt when refresh fails temporarily', async () => {
    const { service, port, connect, seed, store } = setupLive();
    const row = seed({ accessExpiresAt: new Date(NOW.getTime() - 1000) });
    connect.refreshError = new Error(`boom ${TOKEN} ${REFRESH_TOKEN}`);
    await expect(
      service.readViews(collaboration(), { finalAttempt: true }),
    ).resolves.toEqual({ kind: 'UNREADABLE', reason: 'NO_VALUE' });
    expect(port.readCalls).toHaveLength(0);
    // 갱신이 남긴 더 구체적인 오류 종류를 NO_VALUE로 덮어쓰지 않는다.
    expect(store.get(row.id).lastErrorCode).toBe('UNKNOWN');
    expectNoLeak(TOKEN);
    expectNoLeak(REFRESH_TOKEN);
  });

  it('throws SnsReadFailedError before the final attempt when refresh fails temporarily', async () => {
    const { service, connect, seed } = setupLive();
    seed({ accessExpiresAt: new Date(NOW.getTime() - 1000) });
    connect.refreshError = new SnsRateLimitedError(30);
    const error = await rejection(
      service.readViews(collaboration(), { finalAttempt: false }),
    );
    expect(error).toBeInstanceOf(SnsReadFailedError);
    expect(error).toMatchObject({ kind: 'RATE_LIMITED' });
  });

  it('reads with the current token when a temporary refresh failure leaves a still-valid token', async () => {
    const { service, port, connect, seed } = setupLive();
    seed({ accessExpiresAt: new Date(NOW.getTime() + HOUR) });
    connect.refreshError = new Error('boom');
    const outcome = await service.readViews(collaboration(), {
      finalAttempt: false,
    });
    expect(outcome.kind).toBe('VIEWS');
    expect(port.readCalls[0].connection.accessToken).toBe(TOKEN);
  });

  it('keeps the tokens out of results and logs when a refresh fails with a leaky error', async () => {
    const { service, connect, seed } = setupLive();
    seed({ accessExpiresAt: new Date(NOW.getTime() + HOUR) });
    connect.refreshError = new Error(
      `POST /token?refresh_token=${REFRESH_TOKEN} access_token=${TOKEN}`,
    );
    const outcome = await service.readViews(collaboration(), {
      finalAttempt: false,
    });
    expect(JSON.stringify(outcome)).not.toContain(TOKEN);
    expectNoLeak(TOKEN);
    expectNoLeak(REFRESH_TOKEN);
  });

  describe('verifyOwned', () => {
    it('verifyOwned returns needs-reconnect for a NEEDS_RECONNECT connection', async () => {
      const { service, port, connect, seed } = setupLive();
      seed({ status: 'NEEDS_RECONNECT' });
      await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe(
        'needs-reconnect',
      );
      expect(port.ownershipCalls).toHaveLength(0);
      expect(connect.refreshCount).toBe(0);
    });

    it('verifyOwned returns needs-reconnect when refresh is rejected', async () => {
      const { service, port, connect, seed, store } = setupLive();
      const row = seed({ accessExpiresAt: new Date(NOW.getTime() + HOUR) });
      connect.refreshError = new SnsTokenExpiredError();
      await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe(
        'needs-reconnect',
      );
      expect(port.ownershipCalls).toHaveLength(0);
      expect(store.get(row.id).status).toBe('NEEDS_RECONNECT');
    });

    it('verifyOwned returns needs-reconnect when the platform keeps rejecting the token after a forced refresh', async () => {
      const { service, port, connect, seed, store } = setupLive();
      const row = seed();
      port.ownership = () => {
        throw new SnsTokenExpiredError();
      };
      await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe(
        'needs-reconnect',
      );
      expect(connect.refreshCount).toBe(1);
      expect(port.ownershipCalls).toHaveLength(2);
      expect(store.get(row.id).status).toBe('NEEDS_RECONNECT');
      expect(store.get(row.id).lastErrorCode).toBe('TOKEN_EXPIRED');
    });

    it('verifyOwned retries the ownership check once after a token-expired error and a successful refresh', async () => {
      const { service, port, connect, seed, store } = setupLive();
      const row = seed();
      port.ownership = () => {
        // 첫 확인만 토큰이 거절된다.
        if (port.ownershipCalls.length === 1) throw new SnsTokenExpiredError();
        return true;
      };
      await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe('owned');
      expect(connect.refreshCount).toBe(1);
      expect(port.ownershipCalls.map((c) => c.connection.accessToken)).toEqual([
        TOKEN,
        `${TOKEN}#1`,
      ]);
      expect(store.get(row.id).status).toBe('ACTIVE');
    });

    it('verifyOwned returns needs-reconnect without a retry when the forced refresh is rejected', async () => {
      const { service, port, connect, seed, store } = setupLive();
      const row = seed();
      port.ownership = () => {
        throw new SnsTokenExpiredError();
      };
      connect.refreshError = new SnsTokenExpiredError();
      await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe(
        'needs-reconnect',
      );
      expect(port.ownershipCalls).toHaveLength(1);
      expect(store.get(row.id).status).toBe('NEEDS_RECONNECT');
    });

    it('verifyOwned returns no-connection when the creator has no connection', async () => {
      const { service } = setupLive();
      await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe(
        'no-connection',
      );
    });

    it('verifyOwned refreshes before checking ownership', async () => {
      const { service, port, connect, seed } = setupLive();
      seed({ accessExpiresAt: new Date(NOW.getTime() + HOUR) });
      await expect(service.verifyOwned(CREATOR, REF)).resolves.toBe('owned');
      expect(connect.refreshCount).toBe(1);
      expect(port.ownershipCalls[0].connection.accessToken).toBe(`${TOKEN}#1`);
    });

    it('verifyOwned throws SnsReadFailedError when the token is expired and refresh fails temporarily', async () => {
      const { service, port, connect, seed } = setupLive();
      seed({ accessExpiresAt: new Date(NOW.getTime() - 1000) });
      connect.refreshError = new Error('boom');
      const error = await rejection(service.verifyOwned(CREATOR, REF));
      expect(error).toBeInstanceOf(SnsReadFailedError);
      expect(port.ownershipCalls).toHaveLength(0);
    });

    it('logs only the kind when ownership is denied', async () => {
      const { service, seed } = setupLive();
      seed({ status: 'NEEDS_RECONNECT' });
      await service.verifyOwned(CREATOR, REF);
      const text = logged.join('\n');
      expect(text).toContain('NEEDS_RECONNECT');
      expect(text).toContain('TIKTOK');
      expect(text).not.toContain(TOKEN);
    });
  });
});
