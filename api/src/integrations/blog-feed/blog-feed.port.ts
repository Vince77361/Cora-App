// 블로그 글 하나. 본문 HTML·텍스트는 담지 않는다(설계 5-2.5: 목록에는 제목·발행일·글 주소·사진 주소만).
export type BlogFeedPost = {
  title: string;
  // `https://blog.naver.com/{아이디}/{글 번호}` 꼴로 맞춘 글 주소. 같은 블로그의 글만 남는다.
  link: string;
  publishedAt: Date | null;
  // https이고 허용 호스트인 사진 주소만, 글마다 최대 10장.
  imageUrls: string[];
};

export type BlogFeed = {
  // 본인 확인 코드를 찾는 곳(채널 설명 = 블로그 소개글).
  channelDescription: string;
  posts: BlogFeedPost[];
};

export type BlogFeedErrorKind =
  'not_found' | 'unavailable' | 'too_large' | 'invalid' | 'image_rejected';

// 블로그 RSS·사진 읽기 실패의 분류. 사용자용 오류로 바꾸는 일은 서비스가 한다.
// 메시지에는 분류만 넣는다 — 아이디·주소·본문이 오류 메시지를 타고 로그로 새면 안 된다.
export class BlogFeedError extends Error {
  constructor(readonly kind: BlogFeedErrorKind) {
    super(`블로그 읽기 실패: ${kind}`);
    this.name = 'BlogFeedError';
  }
}

// 사용자가 적는 네이버 블로그 아이디의 꼴(설계 Ruling 25). 이 값만으로 바깥 주소를 만들므로
// 점·슬래시·물음표 같은 글자가 들어갈 틈이 없어야 한다.
export const BLOG_ID_PATTERN = /^[a-z0-9_-]{4,20}$/;

// 포트 단에서 아이디를 다시 본다. 호출한 쪽(서비스·DTO)이 검사했더라도 어댑터가 믿지 않는다.
export function assertBlogId(blogId: string): void {
  if (typeof blogId !== 'string' || !BLOG_ID_PATTERN.test(blogId)) {
    throw new BlogFeedError('invalid');
  }
}

// 블로그 RSS 포트. 구현체는 IntegrationsModule이 BLOG_FEED_ADAPTER 값으로 고른다.
export abstract class BlogFeedPort {
  // 그 아이디 블로그의 RSS를 읽는다. 최근 20개 글까지.
  abstract readFeed(blogId: string): Promise<BlogFeed>;
  // 허용 호스트의 사진 한 장을 받는다. 형식은 응답 헤더가 아니라 파일 앞 바이트로 정한다.
  abstract fetchImage(
    url: string,
  ): Promise<{ bytes: Buffer; contentType: 'image/jpeg' | 'image/png' }>;
}
