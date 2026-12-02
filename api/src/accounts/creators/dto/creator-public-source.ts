import type { FeaturedPostModel } from './featured-post.model';

// 다른 모듈(추천)이 사장님에게 보여 주는 크리에이터 공개 프로필을 만들 때 쓰는 재료. 응답 모델이 아니라서 문서에 나가지 않는다.
// 공개한 것만 담는다: 완료 협업 수·조회수·정산·좋아요 같은 집계값은 이 재료에 아예 없다(설계 Ruling 8).
export interface CreatorPublicSource {
  userId: string;
  displayName: string;
  photoUrl: string | null;
  instagramHandle: string | null;
  followers: number | null;
  contentFocus: string | null;
  nationwide: boolean;
  regionSido: string | null;
  regionSigungu: string | null;
  // 크리에이터가 직접 단 꼬리표(최대 3개). 공개 프로필의 꼬리표에서 원칙 꼬리표 앞에 나온다.
  customTags: string[];
  bio: string | null;
  // 서버가 블로그 아이디로 만든 주소(https://m.blog.naver.com/{아이디}). 아이디가 없으면 null.
  blogUrl: string | null;
  // 대표 게시물 최대 3개(차례대로). 한도를 넘는 옛 게시물은 남에게 나가지 않는다.
  posts: FeaturedPostModel[];
}
