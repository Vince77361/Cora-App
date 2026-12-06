import { ArgumentsHost, HttpException, Logger } from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { AppError, ErrorCode, STATUS_BY_CODE } from './app-error';
import type {
  ErrorReportContext,
  ErrorReporter,
} from '../observability/error-reporter';

// 손으로 쓴 가짜 보고 창구: 받은 보고를 모아 둔다. throws를 켜면 보고가 실패하는 경우를 흉내 낸다.
class FakeErrorReporter implements ErrorReporter {
  reports: Array<{ error: unknown; context: ErrorReportContext }> = [];
  throws = false;
  report(error: unknown, context: ErrorReportContext): void {
    if (this.throws) throw new Error('sentry down');
    this.reports.push({ error, context });
  }
}

// 손으로 쓴 가짜 응답: status와 json 본문만 기록한다.
class FakeResponse {
  statusCode = 0;
  body: unknown = null;
  headers: Record<string, string> = {};
  getHeader(name: string): string | undefined {
    return this.headers[name];
  }
  status(code: number): this {
    this.statusCode = code;
    return this;
  }
  json(body: unknown): this {
    this.body = body;
    return this;
  }
}

function hostOf(
  res: FakeResponse,
  req: Record<string, unknown> = { method: 'GET', path: '/x' },
): ArgumentsHost {
  return {
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => req,
    }),
  } as unknown as ArgumentsHost;
}

describe('AllExceptionsFilter', () => {
  let error: jest.SpyInstance;
  beforeEach(() => {
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => error.mockRestore());

  it('logs an INTERNAL AppError so an outage is visible', () => {
    const res = new FakeResponse();
    new AllExceptionsFilter().catch(
      new AppError('INTERNAL', '서버 오류가 발생했어요.'),
      hostOf(res),
    );
    expect(res.statusCode).toBe(500);
    expect(error).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(error.mock.calls);
    expect(logged).toContain('INTERNAL');
    expect(logged).not.toContain('Bearer');
  });

  it('falls back to the X-Request-Id response header when there is no request context', () => {
    // 요청 ID 미들웨어가 헤더는 적었지만 비동기 문맥 밖에서 난 오류(예: 본문 파서)도 같은 ID로 이어 본다.
    const res = new FakeResponse();
    res.headers['X-Request-Id'] = 'abc12345-header';
    new AllExceptionsFilter().catch(
      new AppError('UNAUTHENTICATED', '로그인이 필요해요.'),
      hostOf(res),
    );
    expect(
      (res.body as { error: { requestId?: string } }).error.requestId,
    ).toBe('abc12345-header');
  });

  it('does not log expected client errors', () => {
    const res = new FakeResponse();
    new AllExceptionsFilter().catch(
      new AppError('UNAUTHENTICATED', '로그인이 필요해요.'),
      hostOf(res),
    );
    expect(res.statusCode).toBe(401);
    expect(error).not.toHaveBeenCalled();
  });

  function run(exception: unknown): FakeResponse {
    const res = new FakeResponse();
    new AllExceptionsFilter().catch(exception, hostOf(res));
    return res;
  }
  function codeOf(res: FakeResponse): string {
    return (res.body as { error: { code: string } }).error.code;
  }

  it('maps an AppError RATE_LIMITED to 429', () => {
    const res = run(new AppError('RATE_LIMITED', '잠시 뒤에 다시 해 주세요.'));
    expect(res.statusCode).toBe(429);
    expect(res.body).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: '잠시 뒤에 다시 해 주세요.',
        details: null,
      },
    });
    expect(error).not.toHaveBeenCalled();
  });

  it('maps UNAVAILABLE to 503', () => {
    const res = run(
      new AppError(
        'UNAVAILABLE',
        '지금은 게시물을 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요.',
      ),
    );
    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: 'UNAVAILABLE',
        message:
          '지금은 게시물을 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요.',
        details: null,
      },
    });
    // 일시 오류는 크리에이터에게 알려 주는 정상 응답이라 서버 오류 로그를 남기지 않는다.
    expect(error).not.toHaveBeenCalled();
  });

  it('maps an HttpException 429 to RATE_LIMITED', () => {
    // 나중 계획의 ThrottlerException이 HttpException 429라 500으로 나가면 안 된다.
    const res = run(
      new HttpException('ThrottlerException: Too Many Requests', 429),
    );
    expect(res.statusCode).toBe(429);
    expect(codeOf(res)).toBe('RATE_LIMITED');
    // 영어 원문 대신 화면에 보여 줄 고정 문구를 쓴다.
    expect(JSON.stringify(res.body)).not.toContain('Throttler');
    expect(error).not.toHaveBeenCalled();
  });

  it('keeps the status of an exposed body-parser 413', () => {
    const res = run(
      Object.assign(new Error('request entity too large'), {
        status: 413,
        statusCode: 413,
        expose: true,
        type: 'entity.too.large',
      }),
    );
    expect(res.statusCode).toBe(413);
    expect(codeOf(res)).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(res.body)).not.toContain('entity');
    expect(error).not.toHaveBeenCalled();
  });

  it('returns 400 VALIDATION_FAILED for an exposed parse error', () => {
    const res = run(
      Object.assign(new SyntaxError('Unexpected token } in JSON'), {
        status: 400,
        expose: true,
      }),
    );
    expect(res.statusCode).toBe(400);
    expect(codeOf(res)).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(res.body)).not.toContain('token');
  });

  it('maps an unmapped HttpException 4xx without turning it into 500', () => {
    for (const status of [405, 415, 422]) {
      const res = run(new HttpException('nope', status));
      expect(res.statusCode).toBe(status);
      expect(codeOf(res)).toBe('VALIDATION_FAILED');
    }
    expect(error).not.toHaveBeenCalled();
  });

  it('keeps a 5xx HttpException status and hides its message', () => {
    const res = run(new HttpException('db down at 10.0.0.1', 503));
    expect(res.statusCode).toBe(503);
    expect(codeOf(res)).toBe('INTERNAL');
    expect(JSON.stringify(res.body)).not.toContain('10.0.0.1');
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('treats an error that is not exposed as INTERNAL even with a 4xx status', () => {
    const res = run(Object.assign(new Error('secret'), { status: 400 }));
    expect(res.statusCode).toBe(500);
    expect(codeOf(res)).toBe('INTERNAL');
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });

  it('treats an exposed error with a 5xx status as INTERNAL', () => {
    const res = run(
      Object.assign(new Error('x'), { status: 502, expose: true }),
    );
    expect(res.statusCode).toBe(500);
    expect(codeOf(res)).toBe('INTERNAL');
  });

  it('maps every error code to the documented status', () => {
    const table: Record<ErrorCode, number> = {
      VALIDATION_FAILED: 400,
      UNAUTHENTICATED: 401,
      WEBHOOK_REJECTED: 401,
      FORBIDDEN: 403,
      NOT_FOUND: 404,
      CONFLICT: 409,
      STALE_VERSION: 409,
      RATE_LIMITED: 429,
      UNAVAILABLE: 503,
      INTERNAL: 500,
    };
    expect(STATUS_BY_CODE).toEqual(table);
  });

  describe('error reporting', () => {
    function runWith(
      reporter: FakeErrorReporter,
      exception: unknown,
    ): FakeResponse {
      const res = new FakeResponse();
      new AllExceptionsFilter(reporter).catch(exception, hostOf(res));
      return res;
    }

    it('does not report 4xx app errors', () => {
      const reporter = new FakeErrorReporter();
      const codes: ErrorCode[] = [
        'VALIDATION_FAILED',
        'UNAUTHENTICATED',
        'WEBHOOK_REJECTED',
        'FORBIDDEN',
        'NOT_FOUND',
        'CONFLICT',
        'STALE_VERSION',
        'RATE_LIMITED',
      ];
      for (const code of codes) runWith(reporter, new AppError(code, 'x'));
      runWith(reporter, new HttpException('nope', 422));
      runWith(
        reporter,
        Object.assign(new Error('bad json'), { status: 400, expose: true }),
      );
      expect(reporter.reports).toEqual([]);
    });

    it('does not report a transient UNAVAILABLE reply', () => {
      const reporter = new FakeErrorReporter();
      runWith(
        reporter,
        new AppError('UNAVAILABLE', '잠시 뒤 다시 시도해 주세요.'),
      );
      expect(reporter.reports).toEqual([]);
    });

    it('reports an INTERNAL AppError, a 5xx HttpException and an unknown error with the request id', () => {
      const reporter = new FakeErrorReporter();
      const internal = new AppError('INTERNAL', '서버 오류가 발생했어요.');
      const http = new HttpException('db down', 503);
      const unknown = new Error('boom');
      const res = new FakeResponse();
      res.headers['X-Request-Id'] = 'ignored-for-context';
      for (const e of [internal, http, unknown]) {
        new AllExceptionsFilter(reporter).catch(e, hostOf(res));
      }
      expect(reporter.reports.map((r) => r.error)).toEqual([
        internal,
        http,
        unknown,
      ]);
      expect(reporter.reports.map((r) => r.context.status)).toEqual([
        500, 503, 500,
      ]);
      expect(reporter.reports[0].context).toMatchObject({
        method: 'GET',
        path: '/x',
      });
    });

    it('reports the route template instead of a path that may carry a device token', () => {
      const reporter = new FakeErrorReporter();
      const token = 'a'.repeat(150);
      new AllExceptionsFilter(reporter).catch(
        new Error('boom'),
        hostOf(new FakeResponse(), {
          method: 'DELETE',
          path: `/devices/${token}`,
          route: { path: '/devices/:token' },
        }),
      );
      expect(reporter.reports[0].context.path).toBe('/devices/:token');
      expect(JSON.stringify(reporter.reports)).not.toContain(token);
    });

    it('falls back to the plain path when there is no matched route', () => {
      const reporter = new FakeErrorReporter();
      new AllExceptionsFilter(reporter).catch(
        new Error('boom'),
        hostOf(new FakeResponse(), { method: 'GET', path: '/nowhere' }),
      );
      expect(reporter.reports[0].context.path).toBe('/nowhere');
    });

    it('still answers with the fixed 500 when the reporter throws', () => {
      const reporter = new FakeErrorReporter();
      reporter.throws = true;
      const res = runWith(reporter, new Error('boom'));
      expect(res.statusCode).toBe(500);
      expect(codeOf(res)).toBe('INTERNAL');
      expect(JSON.stringify(res.body)).not.toContain('sentry');
    });
  });
});
