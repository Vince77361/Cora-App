import {
  SnsMetricUnavailableError,
  SnsPostNotOwnedError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
  PostMetrics,
} from '../../core/integrations/platform-metrics';
import {
  mapReadFailure,
  outcomeOfMetrics,
  SnsReadFailedError,
} from './view-read-errors';

const metrics = (patch: Partial<PostMetrics> = {}): PostMetrics => ({
  views: 100,
  viewsMetricName: 'view_count',
  observedAt: new Date('2026-11-23T00:00:00.000Z'),
  ...patch,
});

function thrownBy(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected a throw');
}

describe('mapReadFailure', () => {
  it.each([false, true])(
    'maps an unavailable metric to UNAVAILABLE (finalAttempt=%s)',
    (finalAttempt) => {
      expect(
        mapReadFailure(new SnsMetricUnavailableError(), { finalAttempt }),
      ).toEqual({ kind: 'UNREADABLE', reason: 'UNAVAILABLE' });
    },
  );

  it.each([false, true])(
    'maps an expired token to TOKEN_EXPIRED without retrying (finalAttempt=%s)',
    (finalAttempt) => {
      expect(
        mapReadFailure(new SnsTokenExpiredError(), { finalAttempt }),
      ).toEqual({ kind: 'UNREADABLE', reason: 'TOKEN_EXPIRED' });
    },
  );

  it.each([false, true])(
    'maps a post that is not owned to NOT_OWNED (finalAttempt=%s)',
    (finalAttempt) => {
      expect(
        mapReadFailure(new SnsPostNotOwnedError(), { finalAttempt }),
      ).toEqual({ kind: 'UNREADABLE', reason: 'NOT_OWNED' });
    },
  );

  it('rethrows a rate limit as a retryable failure with the default backoff when it is not the final attempt', () => {
    const error = thrownBy(() =>
      mapReadFailure(new SnsRateLimitedError(60), { finalAttempt: false }),
    );
    expect(error).toBeInstanceOf(SnsReadFailedError);
    expect((error as SnsReadFailedError).kind).toBe('RATE_LIMITED');
  });

  it('records a rate limit on the final attempt as RATE_LIMITED_FINAL', () => {
    expect(
      mapReadFailure(new SnsRateLimitedError(null), { finalAttempt: true }),
    ).toEqual({ kind: 'UNREADABLE', reason: 'RATE_LIMITED_FINAL' });
  });

  it('rethrows an unexpected error as UNKNOWN when it is not the final attempt', () => {
    const error = thrownBy(() =>
      mapReadFailure(new Error('boom'), { finalAttempt: false }),
    );
    expect(error).toBeInstanceOf(SnsReadFailedError);
    expect((error as SnsReadFailedError).kind).toBe('UNKNOWN');
  });

  it('records an unexpected error on the final attempt as NO_VALUE', () => {
    expect(mapReadFailure(new Error('boom'), { finalAttempt: true })).toEqual({
      kind: 'UNREADABLE',
      reason: 'NO_VALUE',
    });
  });

  it('treats a non-Error throwable like an unexpected error', () => {
    expect(mapReadFailure('oops', { finalAttempt: true })).toEqual({
      kind: 'UNREADABLE',
      reason: 'NO_VALUE',
    });
    const error = thrownBy(() =>
      mapReadFailure({ message: 'x' }, { finalAttempt: false }),
    );
    expect((error as SnsReadFailedError).kind).toBe('UNKNOWN');
  });

  it('never puts the original message, cause or stack content into the thrown error', () => {
    const secret = 'access_token=SECRET&body={"error":"leak"}';
    const original = new Error(
      `GET https://graph.example.com/me?${secret} failed`,
    );
    const rateLimited = new SnsRateLimitedError(
      30,
      `429 for https://x.test/?${secret}`,
    );
    for (const cause of [original, rateLimited]) {
      const error = thrownBy(() =>
        mapReadFailure(cause, { finalAttempt: false }),
      ) as SnsReadFailedError;
      expect(error).toBeInstanceOf(SnsReadFailedError);
      expect(error.message).toBe(error.kind);
      expect(error.cause).toBeUndefined();
      const dump = [
        error.message,
        error.stack ?? '',
        String(error),
        JSON.stringify(error, Object.getOwnPropertyNames(error)),
      ].join('\n');
      expect(dump).not.toContain('SECRET');
      expect(dump).not.toContain('access_token');
      expect(dump).not.toContain('graph.example.com');
      expect(dump).not.toContain('leak');
    }
  });

  it('keeps only a plain class name of the original error for logs', () => {
    class GraphApiError extends Error {}
    const named = thrownBy(() =>
      mapReadFailure(new GraphApiError('token=SECRET'), {
        finalAttempt: false,
      }),
    ) as SnsReadFailedError;
    expect(named.originalName).toBe('GraphApiError');

    // 이름 자리에 토큰이 든 경우: 기호가 든 것과 영숫자뿐인 것 모두 버려져야 한다.
    for (const tokenName of [
      'access_token=SECRET',
      'ya29SECRETtoken0123456789',
    ]) {
      const sneaky = new Error('x');
      sneaky.name = tokenName;
      const sanitized = thrownBy(() =>
        mapReadFailure(sneaky, { finalAttempt: false }),
      ) as SnsReadFailedError;
      expect(sanitized.originalName).toBeUndefined();
      expect(JSON.stringify(sanitized)).not.toContain('SECRET');
    }
  });

  it('recognizes platform errors by name when instanceof is lost', () => {
    const lost = new Error('different bundle');
    lost.name = 'SnsTokenExpiredError';
    expect(mapReadFailure(lost, { finalAttempt: false })).toEqual({
      kind: 'UNREADABLE',
      reason: 'TOKEN_EXPIRED',
    });
  });
});

describe('outcomeOfMetrics', () => {
  it('returns the primary views with the metrics', () => {
    const m = metrics({ views: 1234 });
    expect(outcomeOfMetrics('TIKTOK', m)).toEqual({
      kind: 'VIEWS',
      views: 1234,
      metrics: m,
    });
  });

  it('keeps a real zero as zero', () => {
    expect(outcomeOfMetrics('INSTAGRAM', metrics({ views: 0 }))).toMatchObject({
      kind: 'VIEWS',
      views: 0,
    });
  });

  it.each([
    ['null', null],
    ['negative', -1],
    ['fractional', 1.5],
    ['over the int4 range', 2_147_483_648],
  ])('reports NO_VALUE for %s views', (_label, views) => {
    expect(outcomeOfMetrics('THREADS', metrics({ views }))).toEqual({
      kind: 'UNREADABLE',
      reason: 'NO_VALUE',
    });
  });
});
