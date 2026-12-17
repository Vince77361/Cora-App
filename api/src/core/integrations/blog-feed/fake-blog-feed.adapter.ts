import { Clock, SystemClock } from '../../common/clock';
import {
  assertBlogId,
  BlogFeed,
  BlogFeedError,
  BlogFeedErrorKind,
  BlogFeedPort,
  BlogPostCheck,
  BlogRef,
  isBodyUnverifiable,
} from './blog-feed.port';
import { parseAllowedImageUrl } from './naver-hosts';
import { isTistoryName } from './tistory-hosts';

// 1×1 투명 PNG. 바깥에서 받지 않고 코드 안에 둔다(가짜 어댑터는 네트워크를 쓰지 않는다).
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const DEFAULT_DESCRIPTION = '견본 블로그 소개글이에요.';

// 아이디마다 같은 꼴의 글 3개. 사진 수를 0·2·4장으로 달리해 "사진 없는 글"과 여러 장 고르기를 손으로 볼 수 있게 한다.
const SAMPLE_POSTS = [
  {
    no: '224000000001',
    title: '견본 글 하나',
    at: '2026-11-20T10:00:00+09:00',
    images: 0,
  },
  {
    no: '224000000002',
    title: '견본 글 둘',
    at: '2026-11-18T10:00:00+09:00',
    images: 2,
  },
  {
    no: '224000000003',
    title: '견본 글 셋',
    at: '2026-11-15T10:00:00+09:00',
    images: 4,
  },
] as const;

// 가짜 블로그 RSS. 바깥 호출 없음. 본인 확인 시험은 setChannelDescription으로 소개글에 코드를 넣는다.
export class FakeBlogFeedAdapter extends BlogFeedPort {
  private readonly descriptions = new Map<string, string>();
  // 시험이 등록한 글(키: 플랫폼|postKey). 지운 글은 null이다.
  private readonly posts = new Map<
    string,
    { publishedAt: Date | null; body: string } | null
  >();
  private nextFailure: BlogFeedErrorKind | null = null;

  constructor(private readonly clock: Clock = new SystemClock()) {
    super();
  }

  // 시험용: 그 아이디 블로그의 소개글(채널 설명)을 바꾼다.
  setChannelDescription(blogId: string, text: string): void {
    this.descriptions.set(blogId, text);
  }

  // 시험용: 글 하나를 등록한다. body에 추적 링크 code가 있으면 containsNeedle이 true다.
  setPost(
    blog: BlogRef,
    postKey: string,
    post: { publishedAt: Date | null; body?: string },
  ): void {
    this.posts.set(postKeyOf(blog, postKey), {
      publishedAt: post.publishedAt,
      body: post.body ?? '',
    });
  }

  // 시험용: 글을 지운다(RSS에 없는 글).
  removePost(blog: BlogRef, postKey: string): void {
    this.posts.set(postKeyOf(blog, postKey), null);
  }

  // 시험용: 다음 한 번의 findPost를 그 분류로 실패시킨다(RSS 꺼짐·서버 오류 등).
  failNextWith(kind: BlogFeedErrorKind): void {
    this.nextFailure = kind;
  }

  // 등록하지 않은 글은 "지금 올린 글"이다: 개발 중에 손으로 제출해도 통과하게 하고, needle이 있으면 들어 있다고 본다.
  // 네이버는 실제 어댑터처럼 글을 찾으면 추적 링크 결과를 null("확인 불가")로 돌려준다(RSS 본문이 잘려 링크를 볼 수 없다, 2026-12-17).
  findPost(
    blog: BlogRef,
    postKey: string,
    needle: string | null,
  ): Promise<BlogPostCheck> {
    const valid =
      postKey.startsWith(`${blog.blogId}/`) &&
      (blog.platform === 'NAVER_BLOG'
        ? /^[a-z0-9_-]{4,20}$/.test(blog.blogId)
        : isTistoryName(blog.blogId));
    if (!valid) return Promise.reject(new BlogFeedError('invalid'));
    if (this.nextFailure !== null) {
      const kind = this.nextFailure;
      this.nextFailure = null;
      return Promise.reject(new BlogFeedError(kind));
    }
    const key = postKeyOf(blog, postKey);
    const unverifiable = isBodyUnverifiable(blog.platform);
    if (!this.posts.has(key)) {
      return Promise.resolve({
        found: true,
        publishedAt: this.clock.now(),
        containsNeedle: unverifiable ? null : needle !== null,
      });
    }
    const post = this.posts.get(key);
    if (!post) {
      return Promise.resolve({
        found: false,
        publishedAt: null,
        containsNeedle: false,
      });
    }
    return Promise.resolve({
      found: true,
      publishedAt: post.publishedAt,
      containsNeedle: unverifiable
        ? null
        : needle !== null && post.body.includes(needle),
    });
  }

  readFeed(blogId: string): Promise<BlogFeed> {
    try {
      assertBlogId(blogId);
    } catch {
      return Promise.reject(new BlogFeedError('invalid'));
    }
    return Promise.resolve({
      channelDescription: this.descriptions.get(blogId) ?? DEFAULT_DESCRIPTION,
      posts: SAMPLE_POSTS.map((post) => ({
        title: post.title,
        link: `https://blog.naver.com/${blogId}/${post.no}`,
        publishedAt: new Date(post.at),
        imageUrls: Array.from(
          { length: post.images },
          (_, i) =>
            `https://postfiles.pstatic.net/fake/${blogId}/${post.no}-${i + 1}.png`,
        ),
      })),
    });
  }

  fetchImage(
    url: string,
  ): Promise<{ bytes: Buffer; contentType: 'image/jpeg' | 'image/png' }> {
    if (parseAllowedImageUrl(url) === null) {
      return Promise.reject(new BlogFeedError('image_rejected'));
    }
    return Promise.resolve({
      bytes: Buffer.from(SAMPLE_PNG_BASE64, 'base64'),
      contentType: 'image/png',
    });
  }
}

function postKeyOf(blog: BlogRef, postKey: string): string {
  return `${blog.platform}|${postKey}`;
}
