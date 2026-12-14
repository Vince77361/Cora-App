import { ContentFormat } from '@prisma/client';

// 협업의 수당을 무엇으로 세는가. 조회수 수당의 틀(단가 × 횟수, 상한, 환급)을 그대로 쓰되
// 블로그 글은 조회수를 셀 수 없어 추적 링크 클릭 수로 센다(SNS 성과 자동 수집 설계).
export const COUNT_UNITS = ['VIEW', 'CLICK'] as const;
export type CountUnit = (typeof COUNT_UNITS)[number];

// 형식 → 세는 단위. 이 함수가 단위를 정하는 단 한 곳이라, 새 형식은 여기서만 정한다.
export function countUnitOf(format: ContentFormat): CountUnit {
  return format === 'BLOG' ? 'CLICK' : 'VIEW';
}

// 단가를 곱한 횟수를 나누는 수. 조회수 단가는 "1,000회당 원"이라 1000으로 나누고,
// 클릭 단가는 "1클릭당 원"이라 그대로 곱한다.
export function rateDivisorOf(unit: CountUnit): number {
  return unit === 'CLICK' ? 1 : 1000;
}

// 협업의 조건 사본(JSON)에서 세는 단위를 읽는다. 사본의 모양이 깨졌거나 옛 것이어도 던지지 않고 조회수(VIEW)로 본다:
// 정보를 걸러 내는 곳(입찰 평균, 스냅샷 보조 지표)이 쓴다. 돈을 계산하는 곳은 rewardOf로 읽고 읽지 못하면 멈춘다.
export function countUnitOfTerms(terms: unknown): CountUnit {
  if (typeof terms !== 'object' || terms === null) return 'VIEW';
  const format = (terms as { format?: unknown }).format;
  const known = (Object.values(ContentFormat) as unknown[]).includes(format);
  return known ? countUnitOf(format as ContentFormat) : 'VIEW';
}
