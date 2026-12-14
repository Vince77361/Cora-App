import { ApiMetricPlatform, PostRef } from './sns-platform';

// 지표를 읽을 때 쓰는 연결 한 개. 토큰은 호출하는 쪽이 복호화해서 준다(포트는 저장소를 모른다).
export interface SnsConnection {
  platform: ApiMetricPlatform;
  externalAccountId: string;
  handle: string;
  accessToken: string;
}

export interface PostMetrics {
  // 보상 계산의 입력인 대표 조회수. 읽지 못했거나 값이 아직 없으면 null(0으로 두지 않는다 —
  // 플랫폼은 없는 데이터를 0이 아니라 빈 값으로 준다).
  views: number | null;
  // 이 views가 플랫폼 API의 어느 지표인지. 플랫폼이 정의를 바꿨을 때 추적하려고 남긴다:
  // 인스타 'views', 스레드 'views', 틱톡 'view_count'.
  viewsMetricName: string;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  reach?: number;
  replies?: number;
  reposts?: number;
  quotes?: number;
  // 블로그 추적 링크 클릭 수. 클릭이 보상 단위인 글은 views에도 같은 값을 넣어 대표 값으로 쓴다.
  clicks?: number;
  observedAt: Date;
}

// 오류 종류(설계 5.2). 호출하는 쪽의 처리가 갈리므로 클래스를 나눈다.
// 모두 Error 하위이고 name을 클래스 이름으로 둔다(instanceof가 번들·직렬화를 거쳐도 이름으로 알아보게).

// 인스타그램 개인 계정이라 연결할 수 없다. 서비스가 안내 문장과 409로 바꾼다.
export class SnsPersonalAccountError extends Error {
  constructor(message = 'personal sns account') {
    super(message);
    this.name = 'SnsPersonalAccountError';
  }
}

// 토큰이 만료·철회됐다. 서비스가 재연결을 요청하고 읽기를 멈추며 캡처 경로로 안내한다.
export class SnsTokenExpiredError extends Error {
  constructor(message = 'sns token expired') {
    super(message);
    this.name = 'SnsTokenExpiredError';
  }
}

// 플랫폼이 호출 한도를 넘었다고 답했다. 작업 큐가 retryAfterSeconds 뒤에 다시 시도한다(모르면 null).
export class SnsRateLimitedError extends Error {
  constructor(
    readonly retryAfterSeconds: number | null,
    message = 'sns rate limited',
  ) {
    super(message);
    this.name = 'SnsRateLimitedError';
  }
}

// 지표가 아직 없다. 그날 스냅샷의 조회수는 null로 남긴다.
export class SnsMetricUnavailableError extends Error {
  constructor(message = 'sns metric unavailable') {
    super(message);
    this.name = 'SnsMetricUnavailableError';
  }
}

// 연결 계정의 게시물이 아니다.
export class SnsPostNotOwnedError extends Error {
  constructor(message = 'sns post not owned by the connected account') {
    super(message);
    this.name = 'SnsPostNotOwnedError';
  }
}

// 연결 계정으로 게시물의 소유 확인과 지표 읽기를 하는 포트. 구현체는 환경 값으로 고른다.
export abstract class PlatformMetricsPort {
  // 연결 계정의 게시물 목록·단건에서 ref.postKey를 찾는다(설계 5.4).
  // connection.platform과 ref.platform이 다르면 거짓이고, 못 찾아도 거짓이다.
  abstract verifyOwnership(
    connection: SnsConnection,
    ref: PostRef,
  ): Promise<boolean>;

  // submittedAt은 가짜 구현이 "제출 후 지난 날 수"를 계산하는 데 쓴다. 실제 구현은 무시한다.
  abstract readMetrics(
    connection: SnsConnection,
    ref: PostRef,
    options?: { submittedAt: Date },
  ): Promise<PostMetrics>;
}
