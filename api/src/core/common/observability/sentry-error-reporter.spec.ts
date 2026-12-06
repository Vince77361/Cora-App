import {
  buildSentryOptions,
  SentryErrorReporter,
  type SentryLike,
  type SentryInitOptions,
  type SentryScopeLike,
  type SentrySdk,
} from './sentry-error-reporter';
import { runWithRequestContext } from '../request-context/request-context';
import { createErrorReporter, NoopErrorReporter } from './error-reporter';

// 손으로 쓴 가짜 Sentry 클라이언트: 네트워크로 나가지 않고 받은 호출만 기록한다.
class FakeSentry implements SentrySdk {
  inits: SentryInitOptions[] = [];
  captured: Array<{
    error: unknown;
    tags: Record<string, string>;
    user: { id: string } | null | undefined;
  }> = [];
  flushed: number[] = [];
  strictRejection = { name: 'OnUnhandledRejection', mode: 'strict' };
  initThrows = false;
  captureThrows = false;

  onUnhandledRejectionIntegration(options: { mode: 'strict' }): {
    name: string;
    mode: string;
  } {
    return { ...this.strictRejection, mode: options.mode };
  }

  init(options: SentryInitOptions): void {
    if (this.initThrows) throw new Error('bad dsn');
    this.inits.push(options);
  }

  // 진짜 SDK처럼 withScope 콜백 안에서 부른 captureException만 그 범위의 태그와 사용자를 받는다.
  private current: {
    tags: Record<string, string>;
    user: { id: string } | null | undefined;
  } = { tags: {}, user: undefined };

  withScope(callback: (scope: SentryScopeLike) => void): void {
    const state: typeof this.current = { tags: {}, user: undefined };
    this.current = state;
    callback({
      setTag: (key, value) => {
        state.tags[key] = value;
      },
      setUser: (u) => {
        state.user = u;
      },
    });
    this.current = { tags: {}, user: undefined };
  }

  captureException(error: unknown): string {
    if (this.captureThrows) throw new Error('sdk down');
    this.captured.push({ error, ...this.current });
    return 'event-id';
  }

  flush(timeoutMs: number): Promise<boolean> {
    this.flushed.push(timeoutMs);
    return Promise.resolve(true);
  }
}

const DSN = 'https://publickey@o1.ingest.sentry.io/4500';

describe('buildSentryOptions', () => {
  const options = buildSentryOptions(
    {
      NODE_ENV: 'production',
      SENTRY_DSN: DSN,
      DEPLOY_ENV: 'staging',
    },
    new FakeSentry(),
  );

  it('uses DEPLOY_ENV as the Sentry environment and falls back to NODE_ENV', () => {
    expect(options.environment).toBe('staging');
    expect(
      buildSentryOptions(
        { NODE_ENV: 'production', SENTRY_DSN: DSN },
        new FakeSentry(),
      ).environment,
    ).toBe('production');
  });

  it('turns tracing and profiling off by leaving their options unset', () => {
    // tracesSampleRate를 0으로라도 적으면 추적 장치가 켜진다. 적지 않아야 꺼진 상태다.
    for (const key of [
      'tracesSampleRate',
      'tracesSampler',
      'profilesSampleRate',
      'profileSessionSampleRate',
    ]) {
      expect(options).not.toHaveProperty(key);
    }
  });

  it('collects no user info, cookies, bodies, query params or local variables', () => {
    expect(options.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    });
    expect(options.includeServerName).toBe(false);
  });

  it('runs every event through scrubEvent with the current request id', () => {
    const dirty = {
      request: {
        headers: { authorization: 'Bearer abcdefgh12345678' },
        data: { phone: '01000001234' },
      },
      user: { id: 'u1', email: 'a@example.com' },
      server_name: 'cora-host-1',
      extra: { phone: '01000001234' },
    };
    const out = runWithRequestContext({ requestId: 'req-77' }, () =>
      options.beforeSend(dirty),
    ) as typeof dirty & { tags: Record<string, string> };
    const serialized = JSON.stringify(out);
    expect(serialized).not.toContain('Bearer');
    expect(serialized).not.toContain('01000001234');
    expect(serialized).not.toContain('a@example.com');
    expect(serialized).not.toContain('cora-host-1');
    expect(out.tags.requestId).toBe('req-77');
  });

  it('drops the console integration so log lines do not become breadcrumbs', () => {
    const names = ['Http', 'Console', 'OnUncaughtException'].map((name) => ({
      name,
    }));
    expect(options.integrations(names).map((i) => i.name)).toEqual([
      'Http',
      'OnUncaughtException',
    ]);
  });

  it('swaps the default unhandled-rejection integration for the strict one so Node still exits', () => {
    // 기본(warn)은 Node의 "처리 안 된 거부는 종료"를 꺼서, 시작에 실패한 서버가 포트도 없이 살아 남는다.
    const defaults = [
      { name: 'Http' },
      { name: 'OnUnhandledRejection', mode: 'warn' },
    ];
    const out = options.integrations(defaults) as Array<{
      name: string;
      mode?: string;
    }>;
    expect(out.map((i) => i.name)).toEqual(['Http', 'OnUnhandledRejection']);
    expect(out[1].mode).toBe('strict');
  });
});

describe('SentryErrorReporter', () => {
  it('tags the route with opaque path segments masked', () => {
    const sentry = new FakeSentry();
    const token = 'f'.repeat(150);
    new SentryErrorReporter(sentry).report(new Error('x'), {
      method: 'DELETE',
      path: `/devices/${token}`,
    });
    expect(sentry.captured[0].tags.route).toBe('DELETE /devices/[id]');
  });

  it('captures the error with the request id, route and status as tags and only the user id', () => {
    const sentry = new FakeSentry();
    const error = new Error('boom');
    new SentryErrorReporter(sentry).report(error, {
      requestId: 'req-1',
      method: 'POST',
      path: '/offers',
      status: 500,
      userId: 'user-1',
    });
    expect(sentry.captured).toHaveLength(1);
    expect(sentry.captured[0].error).toBe(error);
    expect(sentry.captured[0].tags).toEqual({
      requestId: 'req-1',
      route: 'POST /offers',
      status: '500',
    });
    expect(sentry.captured[0].user).toEqual({ id: 'user-1' });
  });

  it('leaves out tags and user it was not given', () => {
    const sentry = new FakeSentry();
    new SentryErrorReporter(sentry).report(new Error('x'), {});
    expect(sentry.captured[0].tags).toEqual({});
    expect(sentry.captured[0].user).toBeUndefined();
  });

  it('never throws when the SDK fails', () => {
    const sentry = new FakeSentry();
    sentry.captureThrows = true;
    expect(() =>
      new SentryErrorReporter(sentry).report(new Error('x'), {}),
    ).not.toThrow();
  });

  it('flushes pending events with the given timeout', async () => {
    const sentry = new FakeSentry();
    await new SentryErrorReporter(sentry).flush(2000);
    expect(sentry.flushed).toEqual([2000]);
  });

  it('swallows a flush failure', async () => {
    const failing: SentryLike = {
      withScope: () => undefined,
      captureException: () => '',
      flush: () => Promise.reject(new Error('network')),
    };
    await expect(
      new SentryErrorReporter(failing).flush(10),
    ).resolves.toBeUndefined();
  });
});

describe('createErrorReporter with the SDK', () => {
  it('stays a no-op and never loads the SDK when SENTRY_DSN is empty', () => {
    const loadSdk = jest.fn();
    const reporter = createErrorReporter(
      { NODE_ENV: 'production' },
      { loadSdk },
    );
    expect(reporter).toBeInstanceOf(NoopErrorReporter);
    expect(loadSdk).not.toHaveBeenCalled();
  });

  it('initialises the SDK once and returns a Sentry reporter when SENTRY_DSN is set', () => {
    const sentry = new FakeSentry();
    const reporter = createErrorReporter(
      { NODE_ENV: 'production', SENTRY_DSN: DSN },
      { loadSdk: () => sentry },
    );
    expect(reporter).toBeInstanceOf(SentryErrorReporter);
    expect(sentry.inits).toHaveLength(1);
    expect(sentry.inits[0].dsn).toBe(DSN);
  });

  it('falls back to a no-op, without echoing the DSN, when the SDK cannot start on staging', () => {
    const sentry = new FakeSentry();
    sentry.initThrows = true;
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    const reporter = createErrorReporter(
      { NODE_ENV: 'production', DEPLOY_ENV: 'staging', SENTRY_DSN: DSN },
      { loadSdk: () => sentry },
    );
    expect(reporter).toBeInstanceOf(NoopErrorReporter);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('publickey');
    warn.mockRestore();
  });

  it('refuses to start production when the SDK cannot start, without echoing the DSN', () => {
    const sentry = new FakeSentry();
    sentry.initThrows = true;
    let message = '';
    try {
      createErrorReporter(
        { NODE_ENV: 'production', DEPLOY_ENV: 'production', SENTRY_DSN: DSN },
        { loadSdk: () => sentry },
      );
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('SENTRY_DSN');
    expect(message).not.toContain('publickey');
  });
});
