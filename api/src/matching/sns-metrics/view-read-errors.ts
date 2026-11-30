import {
  ApiMetricPlatform,
  PostMetrics,
  primaryViewsOf,
  SnsMetricUnavailableError,
  SnsPostNotOwnedError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
} from '../../core/integrations/platform-metrics';

export type SnsReadFailedKind = 'RATE_LIMITED' | 'UNKNOWN';

// 원래 오류의 name은 로그에 종류를 남기려고만 담는다. 이름 자리에 토큰 같은 값이 들어간 오류를 막으려고
// 클래스 이름 모양(대문자로 시작하고 Error·Exception으로 끝남)일 때만 받는다. 영숫자뿐인 토큰도 이 접미사 때문에 걸러진다.
const SAFE_NAME = /^[A-Z][A-Za-z0-9]{0,47}(Error|Exception)$/;

// 큐가 다시 시도하게 던지는 오류. 스케줄러가 e.message를 그대로 로그에 남기므로 메시지는 종류 이름뿐이다:
// 원래 오류의 메시지에는 URL 쿼리(access_token=)나 응답 본문이 들어 있을 수 있다. cause도 달지 않는다.
export class SnsReadFailedError extends Error {
  readonly originalName?: string;

  constructor(
    readonly kind: SnsReadFailedKind,
    originalName?: string,
  ) {
    super(kind);
    this.name = 'SnsReadFailedError';
    if (originalName !== undefined && SAFE_NAME.test(originalName)) {
      this.originalName = originalName;
    }
  }
}

export type ViewReadOutcome =
  | { kind: 'VIEWS'; views: number; metrics: PostMetrics }
  | {
      kind: 'UNREADABLE';
      reason:
        | 'NO_VALUE'
        | 'UNAVAILABLE'
        | 'TOKEN_EXPIRED'
        | 'NOT_OWNED'
        | 'NO_CONNECTION'
        | 'RATE_LIMITED_FINAL';
    };

function unreadable(
  reason: Extract<ViewReadOutcome, { kind: 'UNREADABLE' }>['reason'],
): ViewReadOutcome {
  return { kind: 'UNREADABLE', reason };
}

// 번들·직렬화를 거쳐 instanceof가 깨져도 포트 오류를 알아보도록 name도 본다(포트 오류가 name을 클래스 이름으로 둔다).
function isError(error: unknown, type: { name: string }): boolean {
  if (typeof error !== 'object' || error === null) return false;
  return (
    error instanceof (type as new (...args: never[]) => Error) ||
    (error as { name?: unknown }).name === type.name
  );
}

// 로그용 종류 이름. 기본 Error는 name이 "Error"뿐이라 하위 클래스면 클래스 이름을 쓴다.
function nameOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const name = (error as { name?: unknown }).name;
  if (typeof name !== 'string') return undefined;
  if (name !== 'Error') return name;
  const ctorName = (error as { constructor?: { name?: unknown } }).constructor
    ?.name;
  return typeof ctorName === 'string' ? ctorName : name;
}

// 포트가 던진 오류를 "그날 못 읽음"으로 바꾸거나, 큐가 다시 시도하도록 SnsReadFailedError로 던진다(1단계 설계 4장).
// 속도 제한의 retryAfterSeconds는 쓰지 않는다: 하루 1회 작업이라 지연 재시도를 더하지 않고 고정 백오프에 맡긴다.
export function mapReadFailure(
  error: unknown,
  ctx: { finalAttempt: boolean },
): ViewReadOutcome {
  if (isError(error, SnsMetricUnavailableError))
    return unreadable('UNAVAILABLE');
  if (isError(error, SnsTokenExpiredError)) return unreadable('TOKEN_EXPIRED');
  if (isError(error, SnsPostNotOwnedError)) return unreadable('NOT_OWNED');
  if (isError(error, SnsRateLimitedError)) {
    // 마지막 시도에서 더 던져도 날이 비므로 읽지 못한 날로 기록한다(옛 readViews와 같은 규칙).
    if (ctx.finalAttempt) return unreadable('RATE_LIMITED_FINAL');
    throw new SnsReadFailedError('RATE_LIMITED', nameOf(error));
  }
  if (ctx.finalAttempt) return unreadable('NO_VALUE');
  throw new SnsReadFailedError('UNKNOWN', nameOf(error));
}

// 플랫폼이 준 지표에서 보상 입력(대표 조회수)을 꺼낸다. 값이 없거나 저장할 수 없는 값이면 0으로 두지 않고 NO_VALUE다.
export function outcomeOfMetrics(
  platform: ApiMetricPlatform,
  metrics: PostMetrics,
): ViewReadOutcome {
  const views = primaryViewsOf(platform, metrics);
  if (views === null) return unreadable('NO_VALUE');
  return { kind: 'VIEWS', views, metrics };
}
