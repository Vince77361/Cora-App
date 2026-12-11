import { Logger, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ThrottlerException,
  type ThrottlerLimitDetail,
} from '@nestjs/throttler';
import { runWithRequestContext } from '../request-context/request-context';
import {
  IpRateLimitGuard,
  RateLimitLogGate,
  UserRateLimitGuard,
} from './rate-limit';

function contextOf(req: object): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

const detail = (key: string) => ({
  limit: 3,
  ttl: 60_000,
  key,
  tracker: 'tracker-should-not-be-logged',
  totalHits: 4,
  timeToExpire: 30,
  isBlocked: true,
  timeToBlockExpire: 30,
});

function guardOf(Guard: typeof IpRateLimitGuard | typeof UserRateLimitGuard) {
  return new Guard(
    { throttlers: [] },
    {} as never,
    new Reflector(),
  ) as unknown as {
    throwThrottlingException(
      context: ExecutionContext,
      limitDetail: ThrottlerLimitDetail,
    ): Promise<void>;
  };
}

describe('RateLimitLogGate', () => {
  it('lets the same key through once a minute', () => {
    let now = 1_000;
    const gate = new RateLimitLogGate(() => now);
    expect(gate.shouldLog('ip:a')).toBe(true);
    expect(gate.shouldLog('ip:a')).toBe(false);
    now += 59_000;
    expect(gate.shouldLog('ip:a')).toBe(false);
    now += 1_000;
    expect(gate.shouldLog('ip:a')).toBe(true);
  });

  it('caps the lines of one minute even when every key is new', () => {
    let now = 1_000;
    const gate = new RateLimitLogGate(() => now);
    let passed = 0;
    for (let i = 0; i < 500; i++) if (gate.shouldLog(`ip:${i}`)) passed += 1;
    expect(passed).toBe(60);
    now += 60_000;
    expect(gate.shouldLog('ip:next')).toBe(true);
  });

  it('keeps its memory bounded under a key flood', () => {
    let now = 1_000;
    const gate = new RateLimitLogGate(() => now);
    for (let minute = 0; minute < 400; minute++) {
      for (let i = 0; i < 60; i++) gate.shouldLog(`ip:${minute}:${i}`);
      now += 60_000;
    }
    // 오래된 키는 지나갔으므로 새 키는 다시 통과한다(터지지 않고 계속 동작).
    expect(gate.shouldLog('ip:fresh')).toBe(true);
  });
});

describe('rate limit guards 429 log', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  const lines = () =>
    (warn.mock.calls as unknown[][]).map((c) => c[0] as string);

  it('logs RATE_LIMITED with the route template and the limit name, without user id or ip, and still throws', async () => {
    const req = {
      method: 'GET',
      path: '/stores/9b1c0000-0000-0000-0000-000000000001',
      route: { path: '/stores/:id' },
      user: { userId: 'user-secret-id' },
      ip: '203.0.113.7',
    };
    const guard = guardOf(UserRateLimitGuard);
    await runWithRequestContext(
      { requestId: 'req-12345678', ip: '203.0.113.7' },
      async () => {
        await expect(
          guard.throwThrottlingException(
            contextOf(req),
            detail('user:user:user-secret-id'),
          ),
        ).rejects.toBeInstanceOf(ThrottlerException);
      },
    );
    expect(lines()).toHaveLength(1);
    const out = JSON.parse(lines()[0]) as Record<string, unknown>;
    expect(out).toMatchObject({
      event: 'RATE_LIMITED',
      level: 'warn',
      result: 'DENIED',
      reason: 'user',
      target: 'GET /stores/:id',
      requestId: 'req-12345678',
    });
    expect(out.ip).toBeUndefined();
    expect(out.userId).toBeUndefined();
    const raw = lines()[0];
    for (const forbidden of [
      '203.0.113.7',
      'user-secret-id',
      '9b1c0000',
      'tracker-should-not-be-logged',
    ]) {
      expect(raw).not.toContain(forbidden);
    }
  });

  it('names the ip limit for the ip guard and writes only the method when the route template is unknown', async () => {
    const guard = guardOf(IpRateLimitGuard);
    await expect(
      guard.throwThrottlingException(
        contextOf({ method: 'POST', path: '/x/secret-token' }),
        detail('ip:203.0.113.7'),
      ),
    ).rejects.toBeInstanceOf(ThrottlerException);
    const out = JSON.parse(lines()[0]) as Record<string, unknown>;
    expect(out).toMatchObject({ reason: 'ip', target: 'POST -' });
    expect(lines()[0]).not.toContain('secret-token');
  });

  it('writes one line per key per minute so a flood does not fill the log, but every request still gets 429', async () => {
    const guard = guardOf(IpRateLimitGuard);
    const req = { method: 'GET', route: { path: '/me' } };
    for (let i = 0; i < 20; i++) {
      await expect(
        guard.throwThrottlingException(contextOf(req), detail('ip:same')),
      ).rejects.toBeInstanceOf(ThrottlerException);
    }
    expect(lines()).toHaveLength(1);
  });

  it('still answers 429 when writing the log fails', async () => {
    warn.mockImplementation(() => {
      throw new Error('log down');
    });
    const guard = guardOf(IpRateLimitGuard);
    await expect(
      guard.throwThrottlingException(
        contextOf({ method: 'GET', route: { path: '/me' } }),
        detail('ip:x'),
      ),
    ).rejects.toBeInstanceOf(ThrottlerException);
  });
});
