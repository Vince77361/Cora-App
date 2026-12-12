// 인스타그램 게시물 한 개. 여러 장짜리 게시물은 첫 장만 담는다(공통 모델 16장).
export interface InstagramPost {
  id: string;
  kind: 'PHOTO' | 'VIDEO';
  // 게시물 글 전체. 대표 게시물의 한 줄은 서비스가 첫 줄을 40자로 잘라 쓴다.
  caption: string | null;
  // 격자에 보일 그림의 공개 주소.
  thumbnailUrl: string;
  // 영상일 때만 값이 있다. 모르면 null.
  durationSec: number | null;
  sizeBytes: number | null;
}

// 가져올 파일의 어느 쪽인가: 사진·영상 본체(MEDIA), 또는 영상의 첫 화면 그림(THUMBNAIL). 영상 게시물은 둘 다 받는다.
export type InstagramMediaPart = 'MEDIA' | 'THUMBNAIL';

// 연동한 크리에이터의 인스타그램 팔로워·게시물·파일 읽기 포트. 구현체는 INSTAGRAM_ADAPTER 값으로 고른다.
// 연결과 해제는 SnsConnectPort가 맡는다(3단계). token은 서비스가 연결에서 열어 넘겨 주고, 없으면 null이다.
export abstract class InstagramPort {
  abstract fetchFollowers(token: string): Promise<number>;

  abstract listPosts(token: string | null): Promise<InstagramPost[]>;

  // 게시물 파일을 받는다. 영상의 첫 화면 그림은 part를 THUMBNAIL로 불러 따로 받는다.
  abstract fetchMedia(
    token: string | null,
    postId: string,
    part?: InstagramMediaPart,
  ): Promise<{ bytes: Buffer; contentType: string }>;
}
