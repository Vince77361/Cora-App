// Sentry SDK(@sentry/nestjs)를 ErrorReporter 뒤에 붙이는 어댑터. SDK를 직접 부르는 곳은 이 파일의 loadSentrySdk 하나뿐이고,
// 나머지는 SentryLike·SentrySdk 모양만 본다. 그래서 시험은 손으로 쓴 가짜를 넣고 네트워크로는 아무것도 나가지 않는다.
import { currentRequestId } from '../request-context/request-context';
import type { ErrorReportContext, ErrorReporter } from './error-reporter';
import { scrubEvent, scrubPath, type ScrubbableEvent } from './scrub-event';

// SDK의 Scope 중 우리가 쓰는 부분.
export interface SentryScopeLike {
  setTag(key: string, value: string): void;
  setUser(user: { id: string } | null): void;
}

// SDK 모듈 중 보고에 쓰는 부분.
export interface SentryLike {
  withScope(callback: (scope: SentryScopeLike) => void): void;
  captureException(error: unknown): string;
  flush(timeoutMs: number): Promise<boolean>;
}

export interface SentrySdk extends SentryLike {
  init(options: SentryInitOptions): void;
  // 처리되지 않은 Promise 거부 통합의 만들기. strict로 만들어 기본(warn) 통합과 바꿔 끼운다.
  onUnhandledRejectionIntegration(options: { mode: 'strict' }): IntegrationLike;
}

interface IntegrationLike {
  name: string;
}

// Sentry.init에 넘길 옵션 중 우리가 정하는 것만. SDK의 NodeOptions와 모양이 달라 loadSentrySdk에서 한 번 맞춘다.
export interface SentryInitOptions {
  dsn: string;
  environment: string;
  includeServerName: boolean;
  dataCollection: Record<string, unknown>;
  beforeSend: (event: ScrubbableEvent) => ScrubbableEvent;
  integrations: (defaults: IntegrationLike[]) => IntegrationLike[];
}

// 디버깅에 필요한 요청 헤더만 허용 목록으로 둔다(scrubEvent의 허용 목록과 같다).
const ALLOWED_REQUEST_HEADERS = [
  'user-agent',
  'content-type',
  'content-length',
  'accept',
  'x-request-id',
];

// SDK 11부터 sendDefaultPii 대신 dataCollection으로 수집 범위를 정한다. 기본값이 대부분 "모두 수집"이라 전부 꺼 둔다.
// tracesSampleRate·profile* 옵션은 일부러 적지 않는다: 0으로라도 적으면 성능 추적 장치가 켜지고, 적지 않으면 꺼진 상태다.
export function buildSentryOptions(
  env: {
    NODE_ENV: string;
    SENTRY_DSN?: string;
    SENTRY_ENVIRONMENT?: string;
  },
  sdk: Pick<SentrySdk, 'onUnhandledRejectionIntegration'>,
): SentryInitOptions {
  return {
    dsn: env.SENTRY_DSN ?? '',
    // 스테이징도 NODE_ENV=production이라 구분이 필요하면 SENTRY_ENVIRONMENT를 쓴다. 환경 구분 방식은 R26 결정을 기다린다.
    environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
    includeServerName: false,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { allow: ALLOWED_REQUEST_HEADERS },
        response: false,
      },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      // 스택 줄 주변의 소스 코드 조각도 보내지 않는다(빌드된 JS라 읽기에도 도움이 적다).
      frameContextLines: 0,
    },
    // 이 함수가 Sentry로 나가는 마지막 관문이다. 요청 ID는 보내는 순간의 요청 문맥에서 읽는다.
    beforeSend: (event) => scrubEvent(event, { requestId: currentRequestId() }),
    // 콘솔 출력(Nest 로그)이 이동 경로로 쌓이면 로그 한 줄마다 값이 섞여 들어갈 수 있어 뺀다.
    // 처리되지 않은 Promise 거부는 strict로 바꿔 끼운다. SDK 기본(warn)은 Node의 "처리 안 된 거부는 예외로 올려 종료"를 꺼서,
    // 시작에 실패한 서버(Redis 연결, 포트 사용 중)가 포트도 없이 살아 남는다. strict는 보고한 뒤 Node 기본처럼 끝낸다.
    integrations: (defaults) =>
      defaults
        .filter((i) => i.name !== 'Console')
        .map((i) =>
          i.name === 'OnUnhandledRejection'
            ? sdk.onUnhandledRejectionIntegration({ mode: 'strict' })
            : i,
        ),
  };
}

export class SentryErrorReporter implements ErrorReporter {
  constructor(private readonly sentry: SentryLike) {}

  report(error: unknown, context: ErrorReportContext): void {
    try {
      this.sentry.withScope((scope) => {
        if (context.requestId) scope.setTag('requestId', context.requestId);
        if (context.method && context.path) {
          // 경로에 기기 토큰 같은 긴 값이 실릴 수 있어(DELETE /devices/:token) 가린 경로를 쓴다.
          scope.setTag('route', `${context.method} ${scrubPath(context.path)}`);
        }
        if (context.status !== undefined) {
          scope.setTag('status', String(context.status));
        }
        // 사용자는 ID만 싣는다. 이메일·전화번호·IP는 싣지 않는다.
        if (context.userId) scope.setUser({ id: context.userId });
        this.sentry.captureException(error);
      });
    } catch {
      // 보고가 실패해도 사용자에게 가는 응답과 원래 오류 로그는 그대로여야 한다.
    }
  }

  async flush(timeoutMs: number): Promise<void> {
    try {
      await this.sentry.flush(timeoutMs);
    } catch {
      // 종료를 막지 않는다.
    }
  }
}

// 실제 SDK는 DSN이 있을 때만 불러온다(DSN이 없는 시험·개발은 SDK 모듈을 읽지도 않는다).
export function loadSentrySdk(): SentrySdk {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sdk = require('@sentry/nestjs') as typeof import('@sentry/nestjs');
  return {
    // 우리 옵션 모양과 SDK의 NodeOptions는 이벤트 타입이 달라 여기서 한 번 맞춘다(필드 이름은 같다).
    init: (options) => {
      sdk.init(options as unknown as Parameters<typeof sdk.init>[0]);
    },
    withScope: (callback) => {
      sdk.withScope((scope) => callback(scope));
    },
    captureException: (error) => sdk.captureException(error),
    onUnhandledRejectionIntegration: (options) =>
      sdk.onUnhandledRejectionIntegration(options),
    flush: (timeoutMs) => sdk.flush(timeoutMs),
  };
}
