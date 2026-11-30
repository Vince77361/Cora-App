import type { PlaceCandidate } from '../../core/integrations/place-search/place-search.port';
import type { StoreUpdateData } from './stores.repository';

// "네이버에서 가져옴" 표시의 칸 이름(설계 3장). 앱이 이 이름으로 칸 옆에 "네이버"를 보인다.
export type NaverFilledField =
  'name' | 'category' | 'industry' | 'address' | 'region';

// 사장님이 고친 칸이 가리키는 표시. 시·도, 구·군, 동네는 앱에서 한 칸("지역")으로 보여서 한 표시를 나눠 쓴다.
const FIELD_BY_EDIT: Record<string, NaverFilledField | undefined> = {
  name: 'name',
  category: 'category',
  industry: 'industry',
  address: 'address',
  neighborhood: 'region',
  regionSido: 'region',
  regionSigungu: 'region',
};

// 고친 칸의 표시를 뺀다. 사장님 입력이 된 칸을 계속 "네이버"라고 보이면 안 되기 때문이다.
// 같은 값으로 다시 저장해도 뺀다(사장님이 확인하고 확정한 값이므로).
export function removeFilledOnEdit(
  filled: string[],
  edited: StoreUpdateData,
): string[] {
  const dropped = new Set<string>();
  for (const [key, field] of Object.entries(FIELD_BY_EDIT)) {
    if (field && (edited as Record<string, unknown>)[key] !== undefined) {
      dropped.add(field);
    }
  }
  return filled.filter((field) => !dropped.has(field));
}

// 후보에서 실제로 값을 가져온 칸. 값이 없거나 추측하지 못한 칸은 사장님이 채울 칸이라 넣지 않는다.
export function filledFieldsFor(candidate: PlaceCandidate): NaverFilledField[] {
  const filled: NaverFilledField[] = ['name'];
  if (candidate.category) filled.push('category');
  if (candidate.industry !== null) filled.push('industry');
  filled.push('address');
  if (
    candidate.regionSido ||
    candidate.regionSigungu ||
    candidate.neighborhood
  ) {
    filled.push('region');
  }
  return filled;
}
