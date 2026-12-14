import { CountUnit } from '../../core/common/count-unit';
import {
  AnomalyFlag,
  CLICK_ANOMALY_POLICY,
  detectViewAnomalies,
  PostMetrics,
  primaryClicksOf,
  primaryViewsOf,
  SNS_PLATFORMS,
  SnsPlatform,
} from '../../core/integrations/platform-metrics';

// view_snapshots.metrics(JSON)의 모양(1단계 설계 6장). 대표 조회수(열)와 시각(takenAt 열)은 중복해서 넣지 않는다.
export interface SnapshotMetrics {
  v: 1;
  platform: SnsPlatform;
  viewsMetricName: string;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  reach?: number;
  replies?: number;
  reposts?: number;
  quotes?: number;
  clicks?: number;
  anomalies: AnomalyFlag[];
}

const COUNT_KEYS = [
  'likes',
  'comments',
  'shares',
  'saves',
  'reach',
  'replies',
  'reposts',
  'quotes',
  'clicks',
] as const;
type CountKey = (typeof COUNT_KEYS)[number];

// AnomalyFlag에 새 값이 생기면 이 표가 컴파일 오류로 알려 준다(알려진 플래그를 거르는 데 쓴다).
const KNOWN_FLAGS: Record<AnomalyFlag, true> = {
  SPIKE_VS_USUAL: true,
  LOW_ENGAGEMENT: true,
  DAILY_JUMP: true,
  VIEWS_DECREASED: true,
};

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

// 스냅샷에 저장할 보조 지표와 이상치. 정산을 막지 않는 것이 목적이라 이상치 계산이 던져도 삼킨다.
// usualViews는 넣지 않는다: 스냅샷 시점에는 알 수 없는 값이고 SPIKE_VS_USUAL은 정산 계산 시점에 붙는다.
// unit이 CLICK(블로그)이면 대표 값은 우리가 센 클릭이고 하루 급증 문턱도 클릭용(10배·300회)이다. 안 주면 조회수다.
export function buildSnapshotMetrics(
  platform: SnsPlatform,
  metrics: PostMetrics,
  input: { previousViews: number | null; unit?: CountUnit },
): SnapshotMetrics {
  const built: SnapshotMetrics = {
    v: 1,
    platform,
    viewsMetricName: metrics.viewsMetricName,
    anomalies: [],
  };
  // 플랫폼이 주지 않은 키는 넣지 않는다(undefined는 JSON에서 사라져 "있었는데 없는" 값처럼 보인다).
  // 음수·소수는 잘못 읽은 값이라 보조 지표에도 남기지 않는다.
  for (const key of COUNT_KEYS) {
    const value = metrics[key];
    if (isCount(value)) built[key] = value;
  }
  const byClick = input.unit === 'CLICK';
  const views = byClick
    ? primaryClicksOf(metrics)
    : primaryViewsOf(platform, metrics);
  if (views !== null) {
    try {
      built.anomalies = detectViewAnomalies(
        {
          views,
          likes: built.likes,
          previousViews: input.previousViews,
        },
        byClick ? CLICK_ANOMALY_POLICY : undefined,
      );
    } catch {
      built.anomalies = [];
    }
  }
  return built;
}

// 저장된 JSON을 읽는다. 모르는 버전이나 잘못된 모양이면 null이고 오류를 던지지 않는다(옛·깨진 행이 화면을 막지 않게).
export function parseSnapshotMetrics(json: unknown): SnapshotMetrics | null {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    return null;
  }
  const raw = json as Record<string, unknown>;
  if (raw.v !== 1) return null;
  const platform = SNS_PLATFORMS.find((p) => p === raw.platform);
  if (platform === undefined) return null;
  if (typeof raw.viewsMetricName !== 'string') return null;
  if (!Array.isArray(raw.anomalies)) return null;

  const parsed: SnapshotMetrics = {
    v: 1,
    platform,
    viewsMetricName: raw.viewsMetricName,
    anomalies: [],
  };
  for (const key of COUNT_KEYS satisfies readonly CountKey[]) {
    const value = raw[key];
    if (isCount(value)) parsed[key] = value;
  }
  const flags = (raw.anomalies as unknown[]).filter(
    (flag): flag is AnomalyFlag =>
      typeof flag === 'string' && Object.hasOwn(KNOWN_FLAGS, flag),
  );
  parsed.anomalies = [...new Set(flags)];
  return parsed;
}
