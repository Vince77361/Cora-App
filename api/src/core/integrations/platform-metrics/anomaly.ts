// 이상치 표시(설계 3.2). 정보로만 쓰고 자동으로 막지 않는다 — 조회수 부풀리기의 1차 방어는 상한(perViewCap)이고
// 이 표시는 운영자 화면 알림을 돕는 보조다. 값은 제안이며 소유자·운영 경험으로 조정한다. 바뀌면 이 줄만 고친다.
export const ANOMALY_POLICY = {
  // 평소 조회수의 몇 배부터 의심하는가.
  spikeMultiplier: 10,
  // 좋아요 비율은 조회수가 이만큼은 돼야 의미가 있다(표본이 작으면 흔들린다).
  lowEngagementMinViews: 1000,
  lowEngagementRatio: 0.002,
  // 하루 사이 몇 배·최소 몇 회부터 급증으로 보는가.
  dailyJumpMultiplier: 10,
  dailyJumpMinViews: 5000,
} as const;

// 클릭(블로그 추적 링크)의 하루 급증 문턱. 클릭은 조회수보다 규모가 작아 더 낮게 잡는다: 하루 10배·최소 300회.
// 임시값이라 운영 경험으로 조정한다. 조회수 문턱(ANOMALY_POLICY)은 그대로 둔다.
export const CLICK_ANOMALY_POLICY = {
  dailyJumpMultiplier: 10,
  dailyJumpMinViews: 300,
} as const;

export type AnomalyFlag =
  'SPIKE_VS_USUAL' | 'LOW_ENGAGEMENT' | 'DAILY_JUMP' | 'VIEWS_DECREASED';

// 비율 임계값을 정수로 바꿔 비교하려는 배율. 0.002 같은 값을 소수 여섯 자리까지 정확히 다룬다.
const RATIO_SCALE = 1_000_000;

function assertCount(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
}

// 값이 있으면(null·undefined 아님) 정수 검사를 하고 숫자로 돌려준다.
function optionalCount(name: string, value: number | null | undefined) {
  if (value === null || value === undefined) return null;
  assertCount(name, value);
  return value;
}

// 하루 급증 문턱은 단위마다 다르다(클릭은 조회수보다 규모가 작아 더 낮게 잡는다). 안 주면 ANOMALY_POLICY를 쓴다.
export interface DailyJumpPolicy {
  dailyJumpMultiplier: number;
  dailyJumpMinViews: number;
}

// 반환 순서는 AnomalyFlag 선언 순서이고 중복이 없다.
// 비교는 부동소수 오차를 피하려고 곱셈으로 한다(나눗셈 비율을 쓰지 않는다).
export function detectViewAnomalies(
  input: {
    views: number;
    likes?: number | null;
    usualViews?: number | null;
    previousViews?: number | null;
  },
  policy: DailyJumpPolicy = ANOMALY_POLICY,
): AnomalyFlag[] {
  assertCount('views', input.views);
  const { views } = input;
  const likes = optionalCount('likes', input.likes);
  const usualViews = optionalCount('usualViews', input.usualViews);
  const previousViews = optionalCount('previousViews', input.previousViews);

  const flags: AnomalyFlag[] = [];

  if (
    usualViews !== null &&
    usualViews > 0 &&
    views >= usualViews * ANOMALY_POLICY.spikeMultiplier
  ) {
    flags.push('SPIKE_VS_USUAL');
  }

  // likes / views < ratio  ⇔  likes × SCALE < views × (ratio × SCALE)
  if (
    likes !== null &&
    views >= ANOMALY_POLICY.lowEngagementMinViews &&
    likes * RATIO_SCALE <
      views * Math.round(ANOMALY_POLICY.lowEngagementRatio * RATIO_SCALE)
  ) {
    flags.push('LOW_ENGAGEMENT');
  }

  if (
    previousViews !== null &&
    previousViews > 0 &&
    views >= policy.dailyJumpMinViews &&
    views >= previousViews * policy.dailyJumpMultiplier
  ) {
    flags.push('DAILY_JUMP');
  }

  // 누적 조회수는 줄지 않는다. 줄었다면 읽기 오류거나 게시물이 지워졌다 다시 올라온 것이다.
  if (previousViews !== null && views < previousViews) {
    flags.push('VIEWS_DECREASED');
  }

  return flags;
}
