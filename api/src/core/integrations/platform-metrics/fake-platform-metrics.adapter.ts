import { Clock } from '../../common/clock';
import {
  PlatformMetricsPort,
  PostMetrics,
  SnsConnection,
  SnsMetricUnavailableError,
  SnsPostNotOwnedError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
} from './platform-metrics.port';
import { PostRef } from './sns-platform';
import { VIEW_DEFINITIONS } from './view-definitions';

const DAY_MS = 24 * 60 * 60 * 1000;
const VIEWS_PER_DAY = 600;
const RATE_LIMIT_RETRY_SECONDS = 60;

// 가짜 지표 읽기. 시나리오는 `${핸들} ${postKey}` 문자열(소문자로 바꿔 찾는다)에서 고른다.
// 틱톡 id는 숫자뿐이라 틱톡 시나리오는 핸들로 낸다.
//   expired → 토큰 만료, notmine → 내 게시물 아님(소유 확인은 거짓, 읽기는 SnsPostNotOwnedError), ratelimited → 호출 한도,
//   unavailable → 지표 없음, views-<숫자>·likes-<숫자> → 그 값.
// 우선순위: expired > 플랫폼 불일치·notmine > (읽기) ratelimited > unavailable.
// 만료는 재연결이 먼저 필요해서 가장 앞이고, 불일치는 다른 시나리오가 틀린 플랫폼에서 새지 않게 그다음이다.
export class FakePlatformMetricsAdapter extends PlatformMetricsPort {
  constructor(private readonly clock: Clock) {
    super();
  }

  verifyOwnership(connection: SnsConnection, ref: PostRef): Promise<boolean> {
    const scenario = scenarioOf(connection, ref);
    if (scenario.includes('expired')) {
      return Promise.reject(new SnsTokenExpiredError());
    }
    if (connection.platform !== ref.platform) return Promise.resolve(false);
    return Promise.resolve(!scenario.includes('notmine'));
  }

  readMetrics(
    connection: SnsConnection,
    ref: PostRef,
    options?: { submittedAt: Date },
  ): Promise<PostMetrics> {
    const scenario = scenarioOf(connection, ref);
    if (scenario.includes('expired')) {
      return Promise.reject(new SnsTokenExpiredError());
    }
    // 소유 확인 뒤 게시물이 지워졌거나 소유가 바뀐 경우도 같은 오류다. 플랫폼 불일치와 같은 단계에서 본다.
    if (connection.platform !== ref.platform || scenario.includes('notmine')) {
      return Promise.reject(new SnsPostNotOwnedError());
    }
    if (scenario.includes('ratelimited')) {
      return Promise.reject(new SnsRateLimitedError(RATE_LIMIT_RETRY_SECONDS));
    }
    if (scenario.includes('unavailable')) {
      return Promise.reject(new SnsMetricUnavailableError());
    }

    // 대표 지표 이름은 정의표 한 곳에서만 적는다(가짜와 실제가 어긋나지 않게).
    const viewsMetricName = VIEW_DEFINITIONS[connection.platform].metricName;
    if (viewsMetricName === null) {
      return Promise.reject(
        new Error(`no view metric defined for ${connection.platform}`),
      );
    }

    const now = this.clock.now();
    const views =
      numberAfter(scenario, 'views') ?? defaultViews(now, options?.submittedAt);
    const likes = numberAfter(scenario, 'likes') ?? Math.floor(views * 0.03);
    const percentOfLikes = (percent: number) =>
      Math.floor((likes * percent) / 100);

    const base = {
      views,
      viewsMetricName,
      likes,
      observedAt: now,
    };
    // 실제 API가 주는 보조 지표만 흉내 낸다. 틱톡 Display API에는 saves·reach가 없다.
    switch (connection.platform) {
      case 'INSTAGRAM':
        return Promise.resolve({
          ...base,
          comments: percentOfLikes(10),
          saves: percentOfLikes(20),
          shares: percentOfLikes(5),
          reach: Math.floor(views * 0.8),
        });
      case 'THREADS':
        return Promise.resolve({
          ...base,
          replies: percentOfLikes(10),
          reposts: percentOfLikes(5),
          quotes: percentOfLikes(2),
          shares: percentOfLikes(3),
        });
      case 'TIKTOK':
        return Promise.resolve({
          ...base,
          comments: percentOfLikes(10),
          shares: percentOfLikes(5),
        });
    }
  }
}

function scenarioOf(connection: SnsConnection, ref: PostRef): string {
  return `${connection.handle} ${ref.postKey}`.toLowerCase();
}

// 앞이 영숫자면 걸리지 않는다: `reviews-5`가 views-5로, `dislikes-3`이 likes-3으로 읽히면 안 된다.
function numberAfter(scenario: string, key: string): number | null {
  const match = new RegExp(`(?:^|[^a-z0-9])${key}-(\\d+)`).exec(scenario);
  return match ? Number(match[1]) : null;
}

// 제출 후 지난 날 수 × 하루 600회. submittedAt이 없으면 0일, 미래면 0으로 막는다.
function defaultViews(now: Date, submittedAt: Date | undefined): number {
  if (!submittedAt) return 0;
  const days = Math.floor((now.getTime() - submittedAt.getTime()) / DAY_MS);
  return VIEWS_PER_DAY * Math.max(0, days);
}
