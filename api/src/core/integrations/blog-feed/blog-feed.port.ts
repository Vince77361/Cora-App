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

// 글을 찾을 블로그. 티스토리는 blogId 자리에 블로그 이름(`{name}.tistory.com`의 name)이 들어간다.
export type BlogRef = {
  platform: 'NAVER_BLOG' | 'TISTORY';
  blogId: string;
};

// 네이버 RSS의 description은 약 350자에서 잘리고 링크(<a>)가 모두 벗겨져(2026-12-17 실제 피드 22개 글로 확인)
// 추적 링크가 본문에 있어도 보이지 않는다. 없다고 단정하면 사장님 화면에 잘못된 경고가 뜨므로 이 플랫폼은 "확인 불가"(null)로 둔다.
// 티스토리 RSS는 링크가 담긴 전체 본문을 준다. 실제·가짜 어댑터가 같은 규칙을 쓰도록 한곳에 둔다.
export function isBodyUnverifiable(platform: BlogRef['platform']): boolean {
  return platform === 'NAVER_BLOG';
}

// 글 하나를 찾은 결과. 본문은 담지 않는다(함수 안에서 needle이 있는지만 보고 버린다).
export type BlogPostCheck = {
  found: boolean;
  // 찾았어도 RSS에 날짜가 없거나 읽을 수 없으면 null이다.
  publishedAt: Date | null;
  // needle(추적 링크 code)이 글 본문에 있는가.
  // - 글을 못 찾았으면 false다.
  // - 글을 찾았고 본문을 믿고 볼 수 있는 플랫폼(티스토리)은 needle이 본문에 있으면 true, needle이 없거나 본문에 없으면 false다.
  // - 글을 찾았어도 본문을 믿고 볼 수 없는 플랫폼(네이버 블로그, isBodyUnverifiable)은 needle 유무와 상관없이 null("확인 불가")이다.
  //   null은 없다는 뜻이 아니다.
  containsNeedle: boolean | null;
};

// 블로그 RSS 포트. 구현체는 IntegrationsModule이 BLOG_FEED_ADAPTER 값으로 고른다.
export abstract class BlogFeedPort {
  // 그 아이디 블로그의 RSS를 읽는다. 최근 20개 글까지.
  abstract readFeed(blogId: string): Promise<BlogFeed>;
  // 그 블로그의 RSS 전체(네이버는 약 50개)에서 글 하나를 찾는다. postKey는 sns-post-url이 만든 값(`{blogId}/{글 번호}` 등)이다.
  // 본문은 이 함수 안에서 needle이 들어 있는지만 보고 돌려주지 않는다. 실패는 BlogFeedError(kind)로 던진다.
  abstract findPost(
    blog: BlogRef,
    postKey: string,
    needle: string | null,
  ): Promise<BlogPostCheck>;
  // 허용 호스트의 사진 한 장을 받는다. 형식은 응답 헤더가 아니라 파일 앞 바이트로 정한다.
  abstract fetchImage(
    url: string,
  ): Promise<{ bytes: Buffer; contentType: 'image/jpeg' | 'image/png' }>;
}
