import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { securityLog } from '../logging/security-log';
import {
  NoopErrorReporter,
  type ErrorReporter,
} from '../observability/error-reporter';
import { currentRequestId } from '../request-context/request-context';
import { AppError, ErrorCode, STATUS_BY_CODE } from './app-error';

export const INTERNAL_MESSAGE = '서버 오류가 발생했어요.';

function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return 'VALIDATION_FAILED';
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 429:
      return 'RATE_LIMITED';
    default:
      // 매핑에 없는 4xx(405, 413, 415 등)는 호출자의 요청이 잘못된 것이므로 요청 값 오류로 묶는다.
      // 상태 코드는 바꾸지 않는다. 5xx만 서버 오류다.
      return status >= 400 && status < 500 ? 'VALIDATION_FAILED' : 'INTERNAL';
  }
}

export const RATE_LIMITED_MESSAGE =
  '요청이 너무 많아요. 잠시 뒤에 다시 시도해 주세요.';
export const MALFORMED_REQUEST_MESSAGE = '요청 형식이 올바르지 않아요.';
export const PAYLOAD_TOO_LARGE_MESSAGE = '요청이 너무 커요.';
export const BAD_REQUEST_MESSAGE = '요청을 처리할 수 없어요.';

// body-parser(깨진 JSON, 너무 큰 본문)가 던지는 http-errors는 HttpException이 아니지만
// status와 expose: true를 가진다. 호출자 잘못이므로 원래 4xx 상태를 지켜서 내보낸다.
function exposedClientStatus(exception: unknown): number | null {
  if (typeof exception !== 'object' || exception === null) return null;
  const e = exception as { status?: unknown; expose?: unknown };
  if (e.expose !== true) return null;
  return typeof e.status === 'number' && e.status >= 400 && e.status < 500
    ? e.status
    : null;
}

function messageForExposed(status: number): string {
  if (status === 400) return MALFORMED_REQUEST_MESSAGE;
  if (status === 413) return PAYLOAD_TOO_LARGE_MESSAGE;
  return BAD_REQUEST_MESSAGE;
}

function messageOf(exception: HttpException): string {
  const body = exception.getResponse();
  if (typeof body === 'string') return body;
  const message = (body as { message?: unknown }).message;
  if (typeof message === 'string') return message;
  return exception.message;
}

function routeTemplate(req: Request): string | undefined {
  const route: unknown = (req as { route?: unknown }).route;
  if (typeof route !== 'object' || route === null) return undefined;
  const path = (route as { path?: unknown }).path;
  return typeof path === 'string' ? path : undefined;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  // 오류 추적 창구. 기본은 아무것도 안 하는 구현이라 주지 않아도(시험·DSN 없는 환경) 동작이 같다.
  constructor(
    private readonly reporter: ErrorReporter = new NoopErrorReporter(),
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request & { user?: { userId: string } }>();

    if (exception instanceof AppError) {
      // INTERNAL은 서버 쪽 장애(예: 키 묶음 조회 실패)라 로그가 없으면 보이지 않는다.
      // AppError의 메시지는 화면에 보여 줄 고정 문구라 토큰이나 개인정보가 없다.
      if (exception.code === 'INTERNAL') {
        this.logger.error(
          `[${currentRequestId() ?? '-'}] AppError INTERNAL: ${exception.message}`,
          exception.stack,
        );
        this.report(exception, req, 500);
      }
      this.send(
        req,
        res,
        STATUS_BY_CODE[exception.code],
        exception.code,
        exception.message,
        exception.details,
      );
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = codeForStatus(status);
      // 5xx는 내부 메시지를 숨기고 로그에만 남긴다.
      if (code === 'INTERNAL') {
        this.logger.error(
          `[${currentRequestId() ?? '-'}] ${exception.message}`,
          exception.stack,
        );
        this.report(exception, req, status >= 500 ? status : 500);
        this.send(
          req,
          res,
          status >= 500 ? status : 500,
          'INTERNAL',
          INTERNAL_MESSAGE,
          null,
        );
        return;
      }
      const message =
        code === 'RATE_LIMITED' ? RATE_LIMITED_MESSAGE : messageOf(exception);
      this.send(req, res, status, code, message, null);
      return;
    }

    const exposedStatus = exposedClientStatus(exception);
    if (exposedStatus !== null) {
      this.send(
        req,
        res,
        exposedStatus,
        codeForStatus(exposedStatus),
        messageForExposed(exposedStatus),
        null,
      );
      return;
    }

    // 알 수 없는 오류의 원문은 서버 로그에만 남기고 응답에는 고정 문구만 쓴다.
    this.logger.error(
      `[${currentRequestId() ?? '-'}] ${exception instanceof Error ? exception.message : String(exception)}`,
      exception instanceof Error ? exception.stack : undefined,
    );
    this.report(exception, req, 500);
    this.send(req, res, 500, 'INTERNAL', INTERNAL_MESSAGE, null);
  }

  // 서버 쪽 장애(5xx)만 보낸다. 4xx는 호출자의 잘못이거나 정상 흐름(로그인 필요, 값 오류)이라 보내면 소음만 는다.
  // 보고가 실패해도(SDK 오류 등) 사용자에게 가는 응답은 그대로여야 하므로 여기서 삼킨다.
  private report(
    error: unknown,
    req: Request & { user?: { userId: string } },
    status: number,
  ): void {
    try {
      this.reporter.report(error, {
        requestId: currentRequestId(),
        method: req.method,
        // 쿼리 문자열에는 값이 실릴 수 있어 경로만 쓰고, 경로에 토큰이 실릴 수 있어(DELETE /devices/:token)
        // 가능하면 실제 경로 대신 경로 틀(/devices/:token)을 쓴다.
        path: routeTemplate(req) ?? req.path,
        status,
        userId: req.user?.userId,
      });
    } catch {
      // 보고 실패는 오류를 또 만들지 않는다(이미 로그에는 원래 오류가 남았다).
    }
  }

  private send(
    req: Request & { user?: { userId: string } },
    res: Response,
    status: number,
    code: ErrorCode,
    message: string,
    details: unknown,
  ): void {
    // 권한 없음은 어느 경로에서 났든(서비스의 AppError, 가드의 HttpException) 여기서 한 번만 남긴다.
    // 쿼리 문자열에는 값이 실릴 수 있어 경로만 쓴다.
    if (status === 403) {
      securityLog('FORBIDDEN', {
        userId: req.user?.userId,
        target: `${req.method} ${req.path}`,
        result: 'DENIED',
      });
    }
    // 요청 ID 미들웨어가 헤더에 먼저 적었으므로 문맥이 없는 곳(미들웨어보다 앞에서 난 오류)에서도 헤더 값으로 이어 본다.
    const header = res.getHeader('X-Request-Id');
    res.status(status).json({
      // requestId는 응답 헤더 X-Request-Id와 같은 값이다. 앱이 이 값을 로그에 남겨 서버 로그와 이어 본다.
      error: {
        code,
        message,
        details: details ?? null,
        requestId:
          currentRequestId() ??
          (typeof header === 'string' ? header : undefined),
      },
    });
  }
}
