// 공통 모델 4장의 시·도 고정 목록. 순서도 그대로 쓴다(앱의 선택 목록 순서).
export const SIDO_LIST = [
  '서울특별시',
  '부산광역시',
  '대구광역시',
  '인천광역시',
  '광주광역시',
  '대전광역시',
  '울산광역시',
  '세종특별자치시',
  '경기도',
  '강원특별자치도',
  '충청북도',
  '충청남도',
  '전북특별자치도',
  '전라남도',
  '경상북도',
  '경상남도',
  '제주특별자치도',
] as const;

export type Sido = (typeof SIDO_LIST)[number];

// 지역 정렬 묶음: 구·군까지 같으면 0, 시·도만 같거나 전국 크리에이터면 1, 그 밖(가게에 지역이 없을 때 포함)은 2.
// 지역은 거르지 않고 순서에만 쓴다(공통 모델 4장).
// 전국 크리에이터는 어디든 다닐 수 있다고 밝혔으니 먼 사람보다 앞이고, 같은 구·군(지역 팔로워)보다는 뒤다.
// 가게에 시·도가 없으면 전국이어도 위치를 모르므로 모두 2다.
export function regionTier(
  store: { regionSido: string | null; regionSigungu: string | null },
  creator: {
    regionSido: string | null;
    regionSigungu: string | null;
    nationwide: boolean;
  },
): 0 | 1 | 2 {
  if (!store.regionSido) return 2;
  if (creator.nationwide) return 1;
  // 시·도가 없는 크리에이터는 같음 비교에서 빠진다: null끼리 "같다"가 되지 않게 한다.
  if (!creator.regionSido || creator.regionSido !== store.regionSido) {
    return 2;
  }
  return store.regionSigungu !== null &&
    creator.regionSigungu === store.regionSigungu
    ? 0
    : 1;
}
