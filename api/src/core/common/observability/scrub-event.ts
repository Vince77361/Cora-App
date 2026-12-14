// Sentry로 나가는 이벤트에서 개인정보와 토큰을 거르는 순수 함수. SDK를 몰라도 되게 이벤트 모양만 본뜬 타입을 쓴다.
// (error-reporter.ts가 다시 내보낸다. SDK 어댑터가 이 파일만 불러 순환을 피하려고 따로 뒀다.)

import { maskPhoneNumbers } from '../phone-mask';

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
  server_name?: string;
  transaction?: string;
  extra?: unknown;
  contexts?: Record<string, unknown>;
  logentry?: { message?: string; params?: unknown; [key: string]: unknown };
  tags?: Record<string, unknown>;
  exception?: {
    values?: Array<{
      type?: string;
      value?: string;
      stacktrace?: { frames?: Array<Record<string, unknown>> };
    }>;
  };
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

// 이벤트의 contexts는 허용 목록이다. 기기(device)·클라우드 정보에는 호스트 이름이 실릴 수 있어 런타임·OS·추적 번호만 남긴다.
const ALLOWED_CONTEXTS = new Set(['runtime', 'os', 'trace']);

const JWT = /eyJ[\w-]{5,}\.[\w-]{5,}(?:\.[\w-]*)?/g;
const BEARER = /\bBearer\s+[\w.~+/=-]{8,}/gi;
const EMAIL =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// 블로그 독자가 누르는 추적 링크 경로(`/t/<code>`). 독자에게는 앱 로그인이 없어 code가 곧 링크의 열쇠이고(10자라 길이 규칙으로는 못 잡는다),
// 독자의 브라우저 정보(user-agent)는 설계상 남기지 않는 값이다. 그래서 이 경로의 이벤트는 code를 앞 4자만 남기고 user-agent를 지운다.
const TRACKING_CODE = /(\/t\/)([A-Za-z0-9]{4})[A-Za-z0-9]+/g;
const TRACKING_PATH = /\/t\//;

function maskTrackingCode(text: string): string {
  return text.replace(TRACKING_CODE, '$1$2…');
}

function isTrackingPath(value: unknown): boolean {
  return typeof value === 'string' && TRACKING_PATH.test(stripQuery(value));
}

// 오류 메시지와 이동 경로 글에는 DB 값·전화번호·토큰이 섞여 들어올 수 있어 한 번 더 가린다.
// 운영자 알림의 sanitizeAlertBody와 비슷하지만, 공용 층(core/common)이 연동 쪽 파일을 부르지 않도록 필요한 만큼만 따로 둔다.
// 전화번호 규칙만은 따로 두면 한쪽만 고쳐져 새므로 공용 함수(phone-mask)를 같이 쓴다.
function scrubText(text: string): string {
  return maskPhoneNumbers(
    maskTrackingCode(text)
      .replace(JWT, '[token]')
      .replace(BEARER, '[token]')
      .replace(EMAIL, '[email]'),
    '[phone]',
  );
}

// 경로 조각이 이보다 길면 값(기기 푸시 토큰 등)으로 보고 가린다. UUID(36자)와 보통의 경로 이름은 그대로 둔다.
// 40자 이하의 불투명한 값은 이 규칙으로는 못 잡는다(경로에 비밀 값을 싣지 않는 것이 먼저다).
const MAX_PATH_SEGMENT = 40;

// 경로(또는 `GET /path`, `https://호스트/path` 꼴)에서 긴 불투명 조각을 [id]로 바꾸고 글 가림도 돌린다.
export function scrubPath(path: string): string {
  return scrubText(
    path
      .split('/')
      .map((segment) => (segment.length > MAX_PATH_SEGMENT ? '[id]' : segment))
      .join('/'),
  );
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

  // 서버 이름은 호스트 이름이다. extra는 코드가 임의로 붙이는 자리라 어떤 값이 실릴지 알 수 없어 통째로 지운다
  // (필요해지면 그때 필요한 키만 허용한다).
  delete out.server_name;
  // 트랜잭션 이름은 `DELETE /devices/<토큰>`처럼 실제 경로로 정해질 수 있다.
  if (typeof out.transaction === 'string') {
    out.transaction = scrubPath(stripQuery(out.transaction));
  }
  delete out.extra;

  if (out.contexts) {
    out.contexts = Object.fromEntries(
      Object.entries(out.contexts).filter(([name]) =>
        ALLOWED_CONTEXTS.has(name),
      ),
    );
  }

  if (out.logentry) {
    // 자리 표시자에 들어갈 값(params)은 지우고 글만 거른다.
    const { params: _params, ...rest } = out.logentry;
    void _params;
    out.logentry =
      typeof rest.message === 'string'
        ? { ...rest, message: scrubText(rest.message) }
        : rest;
  }

  if (out.request) {
    const request = { ...out.request };
    delete request.query_string;
    delete request.cookies;
    delete request.data;
    // Sentry가 REMOTE_ADDR 같은 서버 환경 값(클라이언트 IP)을 싣는 자리.
    delete request.env;
    const tracking =
      isTrackingPath(request.url) || isTrackingPath(event.transaction);
    if (typeof request.url === 'string') {
      request.url = scrubPath(stripQuery(request.url));
    }
    if (request.headers) {
      request.headers = Object.fromEntries(
        Object.entries(request.headers).filter(
          ([name]) =>
            ALLOWED_HEADERS.has(name.toLowerCase()) &&
            !(tracking && name.toLowerCase() === 'user-agent'),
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
      values: out.exception.values.map((v) => {
        const scrubbed = {
          ...v,
          ...(typeof v.value === 'string' ? { value: scrubText(v.value) } : {}),
        };
        if (scrubbed.stacktrace?.frames) {
          // 프레임의 지역 변수(vars)에는 값이 그대로 실린다. SDK 설정으로도 끄지만 여기서도 지운다.
          scrubbed.stacktrace = {
            ...scrubbed.stacktrace,
            frames: scrubbed.stacktrace.frames.map((frame) => {
              const { vars: _vars, ...rest } = frame;
              void _vars;
              return rest;
            }),
          };
        }
        return scrubbed;
      }),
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
