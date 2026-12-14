import { PostMetrics } from './platform-metrics.port';
import { SnsPlatform } from './sns-platform';

export interface ViewDefinition {
  // 보상 입력으로 쓰는 API 지표 이름. 자동으로 읽을 수 없는 플랫폼은 null.
  metricName: string | null;
  autoReadable: boolean;
  // 광고(유료) 조회가 섞이는지. 모르면 null.
  includesPaid: boolean | null;
  // 사람이 읽는 짧은 정의(운영자·소유자용 주석. 화면 문구가 아니다).
  summary: string;
}

// 플랫폼마다 "조회수"의 뜻이 달라서(설계 3.1) 보상에 쓰는 대표 지표와 그 약점을 한곳에 적어 둔다.
// 플랫폼이 정의를 바꾸면 이 표와 스냅샷의 viewsMetricName으로 추적한다.
export const VIEW_DEFINITIONS: Record<SnsPlatform, ViewDefinition> = {
  INSTAGRAM: {
    metricName: 'views',
    autoReadable: true,
    includesPaid: false,
    summary: '인스타그램에서 미디어가 재생된 총 횟수(유기적). 개발 중 지표.',
  },
  THREADS: {
    metricName: 'views',
    autoReadable: true,
    includesPaid: null,
    summary:
      '게시물이 재생되거나 표시된 횟수. 글은 노출에 가깝다. 개발 중 지표.',
  },
  TIKTOK: {
    metricName: 'view_count',
    autoReadable: true,
    includesPaid: null,
    summary: '영상의 조회수. 몇 초 이상인지·중복 제거 여부는 문서에 없다.',
  },
  NAVER_BLOG: {
    metricName: null,
    autoReadable: false,
    includesPaid: null,
    summary:
      '글별 누적 조회수(페이지 열람 횟수). 공식 API가 없어 캡처 증빙으로만 받는다.',
  },
  YOUTUBE: {
    metricName: 'viewCount',
    autoReadable: true,
    includesPaid: null,
    summary:
      '유튜브 영상의 공개 조회수(statistics.viewCount). 쇼츠는 연결 없이 영상 id로 매일 읽는다.',
  },
  TISTORY: {
    metricName: null,
    autoReadable: false,
    includesPaid: null,
    summary: '이 계획 밖(지금 그대로).',
  },
};

// view_snapshots.views가 int4라 저장할 수 있는 최댓값이다. 틱톡 view_count는 int64라 이보다 클 수 있고,
// 그 값을 그대로 넘기면 저장 단계에서 실패해 "읽지 못한 날"로 남지 않으므로 여기서 없음(null)으로 막는다.
const MAX_VIEWS = 2_147_483_647;

// 보상 계산의 입력이 되는 대표 조회수. 자동으로 읽는 플랫폼이 아니거나 값이 안전한 정수가 아니거나
// 저장 범위를 넘으면 null이다: 잘못된 값을 0이나 반올림으로 바꾸면 정산 금액이 틀려지므로 "없음"으로 남긴다.
export function primaryViewsOf(
  platform: SnsPlatform,
  metrics: Pick<PostMetrics, 'views'>,
): number | null {
  if (!VIEW_DEFINITIONS[platform].autoReadable) return null;
  const views = metrics.views;
  if (views === null || !Number.isSafeInteger(views)) return null;
  if (views < 0 || views > MAX_VIEWS) return null;
  return views;
}

// 클릭이 보상 단위인 글(블로그)의 대표 값. 플랫폼 표(VIEW_DEFINITIONS)는 블로그를 자동으로 읽을 수 없다고 적어
// primaryViewsOf가 늘 null이므로, 클릭은 추적 링크에서 우리가 센 값(metrics.views)을 그대로 믿고 같은 범위 검사만 한다.
export function primaryClicksOf(
  metrics: Pick<PostMetrics, 'views'>,
): number | null {
  const clicks = metrics.views;
  if (clicks === null || !Number.isSafeInteger(clicks)) return null;
  if (clicks < 0 || clicks > MAX_VIEWS) return null;
  return clicks;
}
