import { loadEnv } from '../../config/env';
import {
  createErrorReporter,
  errorReporterStartupWarnings,
  NoopErrorReporter,
  scrubEvent,
  type ScrubbableEvent,
} from './error-reporter';

const baseEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://u:p@localhost:6543/db',
  DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
  SUPABASE_URL: 'https://example.supabase.co',
  PUSH_ADAPTER: 'fake',
  STORE_LINK_ADAPTER: 'fake',
};

function dirtyEvent(): ScrubbableEvent {
  return {
    message: '문자 발송 실패: 010-0000-1234',
    request: {
      method: 'POST',
      url: 'https://api.example.com/stores/search?q=카페&phone=01000001234',
      query_string: 'q=카페&phone=01000001234',
      headers: {
        Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig',
        cookie: 'sid=abc',
        'X-Api-Key': 'k',
        'user-agent': 'cora-app/1.0',
        'x-request-id': 'req-1',
        'X-Forwarded-For': '203.0.113.9, 10.0.0.1',
        Forwarded: 'for=203.0.113.9',
        'X-Real-IP': '203.0.113.9',
        'CF-Connecting-IP': '203.0.113.9',
        'True-Client-IP': '203.0.113.9',
        Referer: 'https://app.example.com/otp?phone=01000001234',
      },
      env: { REMOTE_ADDR: '203.0.113.9' },
      cookies: { sid: 'abc' },
      data: { phone: '010-0000-1234', message: '안녕하세요' },
    },
    user: {
      id: 'user-uuid-1',
      email: 'a@example.com',
      phone: '01000001234',
      ip_address: '203.0.113.5',
      username: '홍길동',
    },
    tags: { feature: 'offers' },
    exception: {
      values: [{ type: 'Error', value: 'send to a@example.com failed' }],
    },
    breadcrumbs: [
      {
        message: 'GET /me Bearer abcdefgh12345678',
        data: { url: '/me?token=zzz' },
      },
    ],
  };
}

describe('scrubEvent', () => {
  it('strips authorization headers, query strings and bodies from reported events', () => {
    const out = scrubEvent(dirtyEvent(), { requestId: 'req-42' });

    const headers = out.request?.headers ?? {};
    expect(Object.keys(headers).map((k) => k.toLowerCase())).not.toEqual(
      expect.arrayContaining(['authorization']),
    );
    expect(Object.keys(headers).map((k) => k.toLowerCase())).not.toContain(
      'cookie',
    );
    expect(Object.keys(headers).map((k) => k.toLowerCase())).not.toContain(
      'x-api-key',
    );
    expect(headers['user-agent']).toBe('cora-app/1.0');
    expect(headers['x-request-id']).toBe('req-1');
    // 허용 목록 밖의 헤더(IP가 든 것, referer)는 모두 사라진다.
    expect(Object.keys(headers).sort()).toEqual(['user-agent', 'x-request-id']);
    expect(out.request).not.toHaveProperty('env');
    expect(out.request).not.toHaveProperty('query_string');
    expect(out.request).not.toHaveProperty('data');
    expect(out.request).not.toHaveProperty('cookies');
    expect(out.request?.url).toBe('https://api.example.com/stores/search');
    expect(out.user).toEqual({ id: 'user-uuid-1' });
    expect(out.tags).toEqual({ feature: 'offers', requestId: 'req-42' });
    const serialized = JSON.stringify(out);
    for (const secret of [
      'Bearer',
      'eyJ',
      '01000001234',
      '010-0000-1234',
      'a@example.com',
      '203.0.113.5',
      '203.0.113.9',
      'otp?phone',
      'sid=abc',
      '카페',
      '안녕하세요',
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it('masks phone number variants in the message and exception text the same way as operator alerts', () => {
    const out = scrubEvent({
      message:
        '문자 실패 010 - 0000 - 0001 / (010) 0000-0002 / +82 10 0000 0003',
      exception: { values: [{ type: 'Error', value: 'to 02 - 123 - 4567' }] },
    });
    expect(out.message).toBe('문자 실패 [phone] / [phone] / [phone]');
    expect(out.exception?.values?.[0].value).toBe('to [phone]');
  });

  it('keeps dates and amounts in the message', () => {
    const message = '2026-12-11 결제 1,234,567원 실패';
    expect(scrubEvent({ message }).message).toBe(message);
  });

  it('does not mutate the event it was given', () => {
    const event = dirtyEvent();
    const before = JSON.stringify(event);
    scrubEvent(event);
    expect(JSON.stringify(event)).toBe(before);
  });

  it('keeps an existing requestId tag when none is passed', () => {
    const out = scrubEvent({ tags: { requestId: 'from-scope' } });
    expect(out.tags).toEqual({ requestId: 'from-scope' });
  });

  it('handles an event with nothing to scrub', () => {
    expect(scrubEvent({})).toEqual({});
  });

  it('drops server_name and extra, keeps only safe contexts, and scrubs logentry and frame vars', () => {
    const out = scrubEvent({
      server_name: 'cora-host-1',
      extra: { phone: '01000001234' },
      contexts: {
        runtime: { name: 'node', version: 'v26' },
        os: { name: 'Linux' },
        trace: { trace_id: 'abc' },
        device: { name: 'cora-host-1', boot_time: 'x' },
        cloud_resource: { 'cloud.region': 'asia-northeast3' },
      },
      logentry: {
        message: 'sms to 010-0000-1234 failed (%s)',
        params: ['a@example.com'],
      },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'x',
            stacktrace: {
              frames: [{ function: 'send', vars: { phone: '01000001234' } }],
            },
          },
        ],
      },
    });
    expect(out).not.toHaveProperty('server_name');
    expect(out).not.toHaveProperty('extra');
    expect(Object.keys(out.contexts ?? {}).sort()).toEqual([
      'os',
      'runtime',
      'trace',
    ]);
    expect(out.logentry).toEqual({ message: 'sms to [phone] failed (%s)' });
    const serialized = JSON.stringify(out);
    expect(serialized).not.toContain('01000001234');
    expect(serialized).not.toContain('010-0000-1234');
    expect(serialized).not.toContain('a@example.com');
    expect(serialized).not.toContain('cora-host-1');
    expect(serialized).toContain('send');
  });

  it('masks long opaque path segments in request.url and transaction but keeps UUIDs', () => {
    // 기기 푸시 토큰이 DELETE /devices/:token의 경로에 실려 나가는 경우.
    const token = 'dXNlci1kZXZpY2U6QVBBOTFi'.repeat(7);
    expect(token.length).toBeGreaterThan(150);
    const uuid = '3f2b8c1e-5d4a-4e6b-9a7c-1b2d3e4f5a6b';
    const out = scrubEvent({
      request: { url: `https://api.example.com/devices/${token}?x=1` },
      transaction: `DELETE /devices/${token}`,
    });
    expect(out.request?.url).toBe('https://api.example.com/devices/[id]');
    expect(out.transaction).toBe('DELETE /devices/[id]');
    expect(JSON.stringify(out)).not.toContain(token.slice(0, 40));

    const kept = scrubEvent({
      request: { url: `https://api.example.com/offers/${uuid}` },
      transaction: `GET /offers/${uuid}`,
    });
    expect(kept.request?.url).toContain(uuid);
    expect(kept.transaction).toContain(uuid);
  });

  it('drops the query string even when it is an object', () => {
    const out = scrubEvent({
      request: { query_string: { phone: '1' } as unknown as string },
    });
    expect(out.request).not.toHaveProperty('query_string');
  });
});

describe('scrubEvent for the public tracking link path', () => {
  const code = 'aB3dE5gH7j';
  const event = () => ({
    message: `GET /t/${code} failed`,
    transaction: `GET /t/${code}`,
    request: {
      method: 'GET',
      url: `https://api.cora.example/t/${code}?utm=1`,
      headers: {
        'user-agent': 'Mozilla/5.0 (iPhone)',
        accept: 'text/html',
        'x-request-id': 'req-1',
      },
    },
    breadcrumbs: [{ message: `redirect /t/${code}` }],
    exception: {
      values: [{ type: 'Error', value: `lookup failed for /t/${code}` }],
    },
  });

  it('drops the user-agent header and keeps only the first 4 characters of the code', () => {
    const out = scrubEvent(event());
    expect(out.request?.headers).not.toHaveProperty('user-agent');
    expect(out.request?.headers).toHaveProperty('x-request-id');
    expect(out.request?.url).toBe('https://api.cora.example/t/aB3d…');
    expect(out.transaction).toBe('GET /t/aB3d…');
    expect(JSON.stringify(out)).not.toContain(code);
  });

  it('keeps the user-agent for every other path', () => {
    const out = scrubEvent({
      transaction: 'GET /offers',
      request: {
        url: 'https://api.cora.example/offers',
        headers: { 'user-agent': 'cora-app/1.0' },
      },
    });
    expect(out.request?.headers?.['user-agent']).toBe('cora-app/1.0');
  });
});

describe('createErrorReporter', () => {
  it('returns a no-op reporter that never throws when no DSN is set', () => {
    const reporter = createErrorReporter(loadEnv(baseEnv));
    expect(reporter).toBeInstanceOf(NoopErrorReporter);
    expect(() =>
      reporter.report(new Error('x'), { requestId: 'r' }),
    ).not.toThrow();
  });
});

describe('errorReporterStartupWarnings', () => {
  it('is silent outside production without a DSN', () => {
    expect(errorReporterStartupWarnings(loadEnv(baseEnv))).toEqual([]);
  });

  it('only warns on staging when SENTRY_DSN is empty, without blocking startup', () => {
    const warnings = errorReporterStartupWarnings({
      NODE_ENV: 'production',
      DEPLOY_ENV: 'staging',
      SENTRY_DSN: undefined,
    });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('SENTRY_DSN');
    expect(warnings[0]).toContain('스테이징');
  });

  it('is silent when a DSN is configured', () => {
    expect(
      errorReporterStartupWarnings({
        NODE_ENV: 'production',
        DEPLOY_ENV: 'production',
        SENTRY_DSN: 'https://publickey@o1.ingest.sentry.io/123',
      }),
    ).toEqual([]);
  });
});
