import type { IndustryCategory } from '@prisma/client';

// 네이버 지역 검색 결과 한 곳을 앱이 쓰는 모양으로 정리한 것. 값을 믿을 수 없으면 틀린 값 대신 null이다.
export type PlaceCandidate = {
  // 같은 가게를 가리키는 안정 키(이름·주소로 계산, place-key.ts). 네이버 응답에 장소 고유 ID가 없어서 직접 만든다.
  placeKey: string;
  name: string;
  category: string | null;
  industry: IndustryCategory | null;
  address: string;
  neighborhood: string | null;
  regionSido: string | null;
  regionSigungu: string | null;
  branchLabel: string | null;
  latitude: number | null;
  longitude: number | null;
  // 숫자만 남긴 전화번호(core/common/phone-digits). 비어 있거나 쓸 수 없으면 null. 가게 연결 판정의 전화 신호로만 쓰고 앱에는 내지 않는다.
  telephone: string | null;
  mapLink: string;
};

// 검색에 실패했을 때 던진다(네이버 오류·시간 초과·한도·응답 이상 모두). 호출한 쪽이 사용자용 오류로 바꾼다.
// 원인(응답 본문, 키, 검색어)은 메시지에 넣지 않는다.
export class PlaceSearchError extends Error {
  constructor(message = '네이버에 연결하지 못했어요.') {
    super(message);
    this.name = 'PlaceSearchError';
  }
}

// 장소 검색 포트. 구현체는 IntegrationsModule이 PLACE_SEARCH_ADAPTER 값으로 고른다.
export abstract class PlaceSearchPort {
  // 가게 이름(과 동네)으로 후보를 찾는다. 최대 5건, 없으면 빈 목록이다.
  // 5건 상한과 placeKey 중복 제거는 구현체(네이버 어댑터)의 책임이다. toCandidate는 강제하지 않는다.
  abstract search(query: string, area?: string): Promise<PlaceCandidate[]>;
}
