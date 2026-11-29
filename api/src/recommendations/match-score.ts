import type {
  FeeBand,
  IndustryCategory,
  ProductTrialDays,
} from '@prisma/client';

// 겹침 점수는 모두 순수 함수다. 서비스와 카드 모델이 같은 규칙을 쓴다.
// 점수는 순서를 정하는 데만 쓴다.

// 크리에이터의 협업 원칙 가운데 점수가 보는 것(PrinciplesModel이 그대로 들어간다).
export interface Principles {
  fields: IndustryCategory[];
  faceOk: boolean;
  scriptOk: boolean;
  feeBand: FeeBand;
  trialDays: ProductTrialDays;
}

export type MatchReason = 'FIELD' | 'FACE' | 'SCRIPT' | 'FEE' | 'TRIAL';

export interface RegionMatch {
  sameSigungu: boolean;
  sameSido: boolean;
}

// 가게와 크리에이터의 활동 지역을 견준다. 구·군이 같아도 시·도가 같아야 한다(다른 시·도에도 같은 구 이름이 있다).
// 전국 크리에이터는 가게에 시·도가 있으면 같은 시·도로 보지만 같은 구·군은 아니다(지역 팔로워 신호는 동네 사람 몫).
export function regionMatch(
  store: { regionSido: string | null; regionSigungu: string | null },
  creator: {
    regionSido: string | null;
    regionSigungu: string | null;
    nationwide: boolean;
  },
): RegionMatch {
  if (creator.nationwide) {
    return { sameSido: store.regionSido !== null, sameSigungu: false };
  }
  // 가게 지역이 없고 크리에이터 시·도도 null이어도 같다고 보지 않는다.
  const sameSido =
    store.regionSido !== null && store.regionSido === creator.regionSido;
  return {
    sameSido,
    sameSigungu:
      sameSido &&
      creator.regionSigungu !== null &&
      store.regionSigungu === creator.regionSigungu,
  };
}

// 가게 카드의 "다른 시·도" 표지. 내 지역이 아니라는 경고라서 어디든 다니는 전국 크리에이터에게는 붙이지 않는다.
export function otherSido(
  store: { regionSido: string | null },
  creator: { regionSido: string | null; nationwide: boolean },
): string | null {
  if (creator.nationwide || !store.regionSido) return null;
  return store.regionSido !== creator.regionSido ? store.regionSido : null;
}

// 가게 점수: 분야가 맞으면 1, 같은 구·군 2, 같은 시·도 1. 구·군이 같으면 시·도 점수는 따로 더하지 않는다.
// 협업 원칙이 없으면 분야는 맞춰 볼 수 없다.
export function storeScore(
  p: Pick<Principles, 'fields'> | null,
  s: { industry: IndustryCategory },
  region: RegionMatch,
): number {
  const field = p?.fields.includes(s.industry) ? 1 : 0;
  const place = region.sameSigungu ? 2 : region.sameSido ? 1 : 0;
  return field + place;
}
