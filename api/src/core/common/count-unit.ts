import { ContentFormat } from '@prisma/client';

// 협업의 수당을 무엇으로 세는가. 조회수 수당의 틀(단가 × 횟수, 상한, 환급)을 그대로 쓰되
// 블로그 글은 조회수를 셀 수 없어 추적 링크 클릭 수로 센다(SNS 성과 자동 수집 설계).
export type CountUnit = 'VIEW' | 'CLICK';

// 형식 → 세는 단위. 이 함수가 단위를 정하는 단 한 곳이라, 새 형식은 여기서만 정한다.
export function countUnitOf(format: ContentFormat): CountUnit {
  return format === 'BLOG' ? 'CLICK' : 'VIEW';
}

// 단가를 곱한 횟수를 나누는 수. 조회수 단가는 "1,000회당 원"이라 1000으로 나누고,
// 클릭 단가는 "1클릭당 원"이라 그대로 곱한다.
export function rateDivisorOf(unit: CountUnit): number {
  return unit === 'CLICK' ? 1 : 1000;
}
