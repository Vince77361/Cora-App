import {
  assertBlogId,
  BlogFeed,
  BlogFeedError,
  BlogFeedPort,
} from './blog-feed.port';
import { parseAllowedImageUrl } from './naver-hosts';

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

  // 시험용: 그 아이디 블로그의 소개글(채널 설명)을 바꾼다.
  setChannelDescription(blogId: string, text: string): void {
    this.descriptions.set(blogId, text);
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
