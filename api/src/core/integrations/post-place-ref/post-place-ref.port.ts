import type { InstagramPost } from '../instagram/instagram.port';

export type PlaceRefSource =
  'NAVER_PLACE' | 'KAKAO_PLACE' | 'GOOGLE_PLACE' | 'INSTAGRAM_LOCATION';

// 글 하나에서 뽑은 장소 정보 한 덩어리. 지도 카드마다 하나, 카드가 없으면 본문에서 뽑은 것 하나.
// matching의 PlaceRefLike에 source·externalId를 더한 모양이다. core가 matching을 import하지 않도록 여기에 따로 정의하고, 구조가 맞으면 그대로 넘긴다.
export type PlaceRef = {
  source: PlaceRefSource | null; // ID가 없으면 null
  externalId: string | null;
  name: string | null;
  roadAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  mentionedHandles: string[]; // 인스타 캡션 @아이디·사용자 태그(소문자)
};

// 인스타 갈래의 위치 칸은 Graph API 확인(Task 21) 뒤에 더해진다.
export type PostToRead =
  | { platform: 'NAVER_BLOG' | 'TISTORY'; url: string }
  | { platform: 'INSTAGRAM'; post: InstagramPost };

export class PostPlaceRefError extends Error {
  constructor(readonly kind: 'not_found' | 'unavailable' | 'invalid') {
    // 주소·본문을 메시지에 넣지 않는다. 로그에 그대로 남을 수 있어서다.
    super(`post place ref ${kind}`);
    this.name = 'PostPlaceRefError';
  }
}

// 글에서 장소 정보를 읽는 포트. 구현체는 IntegrationsModule이 POST_PLACE_REF_ADAPTER 값으로 고른다.
export abstract class PostPlaceRefPort {
  // 글에서 장소 정보를 뽑는다. 아무것도 못 뽑으면 빈 목록이다(오류 아님).
  abstract extract(post: PostToRead): Promise<PlaceRef[]>;
  // 네이버 지도 링크(단축 주소 포함)에서 플레이스 ID를 뽑는다. 꼴이 다르면 null.
  abstract naverPlaceIdOf(mapLink: string): Promise<string | null>;
  // 네이버 지도 링크가 가리키는 장소의 이름·도로명 주소·좌표·전화를 돌려준다(설계 4.1, Ruling P18).
  // 읽지 못하면 null이고, 가져오다 실패하면 PostPlaceRefError다. 실제 구현은 Task 18.
  abstract placeOf(mapLink: string): Promise<PlaceRef | null>;
}
