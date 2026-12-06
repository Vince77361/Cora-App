// 서버 오류를 한곳(Sentry, 소유자 결정 8)으로 모으되 개인정보와 토큰이 실리지 않게 하는 얇은 층.
// Sentry SDK(@sentry/nestjs)는 아직 설치하지 않았다(R24). 그래서 지금은 SDK 없이 되는 것만 만든다:
// 보고 창구(ErrorReporter), DSN이 없을 때 쓰는 아무것도 안 하는 구현, SDK의 beforeSend에 그대로 꽂을 scrubEvent.
// 이 파일은 DI 포트가 아니라 한 프로세스에 하나인 인프라다(예외 필터를 `new`로 만들기 때문에 Nest 주입을 거치지 않는다),
// 그리고 `*_ADAPTER`(fake|real) 스위치가 아니라 SENTRY_DSN 유무로 켜진다.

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
}

export class NoopErrorReporter implements ErrorReporter {
  report(): void {
    // SENTRY_DSN이 비어 있는 개발·시험에서 쓴다.
  }
}

// ---- 개인정보 거르기 ----

// Sentry 이벤트 중 우리가 만지는 부분만 본뜬 모양. 실제 Event 타입은 SDK를 설치할 때 이 모양에 맞춘다.
export interface ScrubbableEvent {
  message?: string;
  request?: {
    method?: string;
    url?: string;
    query_string?: unknown;
    headers?: Record<string, string>;
    cookies?: unknown;
    data?: unknown;
    [key: string]: unknown;
  };
  user?: Record<string, unknown>;
  tags?: Record<string, unknown>;
  exception?: { values?: Array<{ type?: string; value?: string }> };
  breadcrumbs?: Array<{
    message?: string;
    data?: unknown;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

// 헤더는 막는 목록이 아니라 허용 목록이다. 막는 목록은 새 헤더(x-forwarded-for, cf-connecting-ip, referer의 쿼리 등)가
// 생길 때마다 새는 구멍이 되므로, 디버깅에 필요한 것만 남기고 나머지는 모두 지운다.
const ALLOWED_HEADERS = new Set([
  'user-agent',
  'content-type',
  'content-length',
  'accept',
  'x-request-id',
]);

const JWT = /eyJ[\w-]{5,}\.[\w-]{5,}(?:\.[\w-]*)?/g;
const BEARER = /\bBearer\s+[\w.~+/=-]{8,}/gi;
const EMAIL =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// 010-0000-0000, 01000000000, +82 10-0000-0000 꼴. 앞뒤가 숫자인 더 긴 숫자열의 일부는 건드리지 않는다.
const PHONE =
  /(?<![\w-])(?:\+82[-.\s]?0?1[016789]|01[016789])[-.\s]?\d{3,4}[-.\s]?\d{4}(?![\w-])/g;

// 오류 메시지와 이동 경로 글에는 DB 값·전화번호·토큰이 섞여 들어올 수 있어 한 번 더 가린다.
// 운영자 알림의 sanitizeAlertBody와 비슷하지만, 공용 층(core/common)이 연동 쪽 파일을 부르지 않도록 필요한 만큼만 따로 둔다.
function scrubText(text: string): string {
  return text
    .replace(JWT, '[token]')
    .replace(BEARER, '[token]')
    .replace(EMAIL, '[email]')
    .replace(PHONE, '[phone]');
}

function stripQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

// Sentry의 beforeSend에 그대로 넘길 순수 함수. 받은 이벤트를 바꾸지 않고 거른 사본을 돌려준다.
// 요청 본문·쿼리·쿠키는 통째로 지우고(어떤 값이 개인정보인지 가려내려 하지 않는다), 사용자는 ID만 남긴다.
export function scrubEvent<T extends ScrubbableEvent>(
  event: T,
  options: { requestId?: string } = {},
): T {
  const out: ScrubbableEvent = { ...event };

  if (typeof out.message === 'string') out.message = scrubText(out.message);

  if (out.request) {
    const request = { ...out.request };
    delete request.query_string;
    delete request.cookies;
    delete request.data;
    // Sentry가 REMOTE_ADDR 같은 서버 환경 값(클라이언트 IP)을 싣는 자리.
    delete request.env;
    if (typeof request.url === 'string') request.url = stripQuery(request.url);
    if (request.headers) {
      request.headers = Object.fromEntries(
        Object.entries(request.headers).filter(([name]) =>
          ALLOWED_HEADERS.has(name.toLowerCase()),
        ),
      );
    }
    out.request = request;
  }

  if (out.user) {
    // ID(UUID)는 어느 사용자의 일인지 찾는 데 필요하고 그것만으로는 사람을 알 수 없다. 나머지(이메일·전화·IP·이름)는 지운다.
    out.user = typeof out.user.id === 'string' ? { id: out.user.id } : {};
  }

  if (options.requestId !== undefined) {
    out.tags = { ...out.tags, requestId: options.requestId };
  }

  if (out.exception?.values) {
    out.exception = {
      ...out.exception,
      values: out.exception.values.map((v) =>
        typeof v.value === 'string' ? { ...v, value: scrubText(v.value) } : v,
      ),
    };
  }

  if (out.breadcrumbs) {
    out.breadcrumbs = out.breadcrumbs.map((crumb) => {
      // 이동 경로의 data에는 요청 주소(쿼리 포함)와 응답 조각이 실린다. 글만 남기고 가려서 보낸다.
      const { data: _data, ...rest } = crumb;
      void _data;
      return typeof rest.message === 'string'
        ? { ...rest, message: scrubText(rest.message) }
        : rest;
    });
  }

  return out as T;
}

// ---- 만들기와 시작 때 안내 ----

interface ReporterEnv {
  NODE_ENV: string;
  SENTRY_DSN?: string;
}

// Sentry SDK를 붙이기 전이라 DSN이 있어도 보내지 않는다(아래 시작 경고가 그 사실을 알린다).
// SDK를 붙일 때 DSN이 있는 경우의 분기만 이 함수에 더하면 필터·setupApp은 바꿀 것이 없다.
export function createErrorReporter(env: ReporterEnv): ErrorReporter {
  void env;
  return new NoopErrorReporter();
}

const NOT_INSTALLED_WARNING =
  'SENTRY_DSN이 있지만 Sentry SDK가 아직 설치되지 않아 오류를 보내지 않아요.';

// main.ts가 시작할 때 부른다. 막지는 않는다: 스테이징도 NODE_ENV=production이라, 소유자가 DSN을 주기 전에도 배포가 떠야 한다.
// 가짜 연동(assertNoFakesInProduction)과 달리 오류 추적이 없어도 서비스는 정상 동작하므로 경고로 둔다. DSN 값은 싣지 않는다.
export function errorReporterStartupWarnings(env: ReporterEnv): string[] {
  if (env.NODE_ENV !== 'production') {
    return env.SENTRY_DSN ? [NOT_INSTALLED_WARNING] : [];
  }
  if (!env.SENTRY_DSN) {
    return [
      'SENTRY_DSN이 비어 있어요: 운영 서버의 오류가 어디에도 모이지 않아요. 출시 전에 채워 주세요.',
    ];
  }
  return [NOT_INSTALLED_WARNING];
}
