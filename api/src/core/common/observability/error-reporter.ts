// 서버 오류를 한곳(Sentry, 소유자 결정 8)으로 모으되 개인정보와 토큰이 실리지 않게 하는 얇은 층.
// 보고 창구(ErrorReporter), DSN이 없을 때 쓰는 아무것도 안 하는 구현, DSN이 있을 때 쓰는 Sentry 구현
// (sentry-error-reporter.ts), SDK로 나가는 이벤트를 거르는 scrubEvent(scrub-event.ts)로 나뉜다.
// 이 파일은 DI 포트가 아니라 한 프로세스에 하나인 인프라다(예외 필터를 `new`로 만들기 때문에 Nest 주입을 거치지 않는다),
// 그리고 `*_ADAPTER`(fake|real) 스위치가 아니라 SENTRY_DSN 유무로 켜진다.
import {
  buildSentryOptions,
  loadSentrySdk,
  SentryErrorReporter,
  type SentrySdk,
} from './sentry-error-reporter';

export interface ErrorReportContext {
  // 응답 헤더 X-Request-Id와 같은 값. Sentry 이벤트의 requestId 태그로 달려 서버 로그와 이어 본다.
  requestId?: string;
  method?: string;
  // 쿼리 문자열을 뺀 경로만.
  path?: string;
  status?: number;
  // 로그인한 사용자의 ID(UUID). 이메일·전화번호는 싣지 않는다.
  userId?: string;
}

export interface ErrorReporter {
  // 호출한 쪽의 응답을 바꾸지 않도록 구현은 던지지 않고 기다리지도 않는다.
  report(error: unknown, context: ErrorReportContext): void;
  // 종료 직전에 아직 못 보낸 보고를 내보낸다. 실패해도 던지지 않는다. 보낼 것이 없는 구현은 생략한다.
  flush?(timeoutMs: number): Promise<void>;
}

export class NoopErrorReporter implements ErrorReporter {
  report(): void {
    // SENTRY_DSN이 비어 있는 개발·시험에서 쓴다.
  }
}

export { scrubEvent, type ScrubbableEvent } from './scrub-event';

// ---- 만들기와 시작 때 안내 ----

interface ReporterEnv {
  NODE_ENV: string;
  // 스테이징·운영을 가르는 유일한 기준. Sentry의 environment 태그이기도 하다.
  DEPLOY_ENV?: string;
  SENTRY_DSN?: string;
}

// DSN이 없으면 SDK를 불러오지도 않고 아무것도 안 하는 구현을 준다(개발·시험·스테이징). 있으면 SDK를 한 번 시작해 Sentry 구현을 준다.
// SDK를 시작하다 실패하면(SDK 오류 등) 운영(DEPLOY_ENV=production)은 오류가 어디에도 모이지 않은 채 뜨지 않도록 시작을 거부한다.
// 그 밖의 환경은 서버를 죽이지 않고 오류 추적만 끈 채 한 줄 남긴다. DSN 값은 싣지 않는다.
// 시험은 loadSdk로 손으로 쓴 가짜를 넣는다(네트워크로 나가지 않게).
export function createErrorReporter(
  env: ReporterEnv,
  deps: { loadSdk?: () => SentrySdk } = {},
): ErrorReporter {
  if (!env.SENTRY_DSN) return new NoopErrorReporter();
  try {
    const sdk = (deps.loadSdk ?? loadSentrySdk)();
    sdk.init(buildSentryOptions(env, sdk));
    return new SentryErrorReporter(sdk);
  } catch {
    if (env.DEPLOY_ENV === 'production') {
      throw new Error(
        'Sentry를 시작하지 못해 운영 서버를 시작하지 않아요. SENTRY_DSN을 확인해 주세요.',
      );
    }
    console.warn(
      'Sentry를 시작하지 못해 오류를 보내지 않아요. SENTRY_DSN 모양을 확인해 주세요.',
    );
    return new NoopErrorReporter();
  }
}

// main.ts가 시작할 때 부른다. 운영(DEPLOY_ENV=production)에서 DSN이 비면 loadEnv가 이미 시작을 거부하므로, 여기까지 오는 건 DSN 없이 뜨는 스테이징이다.
// 스테이징은 소유자가 DSN을 주기 전에도 배포가 떠야 해서 막지 않고 경고만 남긴다. DSN 값은 싣지 않는다.
export function errorReporterStartupWarnings(env: ReporterEnv): string[] {
  if (env.NODE_ENV === 'production' && !env.SENTRY_DSN) {
    return [
      env.DEPLOY_ENV === 'production'
        ? 'SENTRY_DSN이 비어 있어요: 운영 서버의 오류가 어디에도 모이지 않아요.'
        : 'SENTRY_DSN이 비어 있어요: 스테이징의 오류가 어디에도 모이지 않아요. 확인이 필요하면 채워 주세요.',
    ];
  }
  return [];
}
