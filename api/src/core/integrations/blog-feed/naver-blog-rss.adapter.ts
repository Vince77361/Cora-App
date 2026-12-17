import { Logger } from '@nestjs/common';
import { Clock, SystemClock } from '../../common/clock';
import { AppError } from '../../common/errors/app-error';
import { startOfKstDay } from '../../common/kst';
import { parseSnsPostUrl } from '../platform-metrics';
import {
  assertBlogId,
  BlogFeed,
  BlogFeedError,
  BlogFeedPort,
  BlogFeedPost,
  BlogPostCheck,
  BlogRef,
} from './blog-feed.port';
import { sniffImage } from './image-sniff';
import {
  extractImageUrls,
  NAVER_BLOG_IMAGE_HOSTS,
  NAVER_RSS_HOST,
  parseAllowedImageUrl,
} from './naver-hosts';
import { parseNaverRss } from './naver-rss-parser';
import { safeGet, SafeGetError, SafeGetResult } from './safe-get';
import { isTistoryName, tistoryHostOf } from './tistory-hosts';

// 한도(설계 5-2.5). 헤더를 믿지 않고 실제로 읽은 바이트를 센다(safeGet). 재시도하지 않는다.
const RSS_MAX_BYTES = 1_000_000;
const RSS_TIMEOUT_MS = 5_000;
// 사진 업로드 규칙의 장당 한도(MAX_PHOTO_BYTES)와 같은 값. 다른 모듈의 내부 파일을 부르지 않으려고 여기 적는다.
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_TIMEOUT_MS = 10_000;
// 서버 전체 RSS 읽기 하루 한도(설계 5-2.5). 네이버가 막지 않게 우리 쪽에서 먼저 멈춘다.
const DEFAULT_DAILY_BUDGET = 2_000;

// 글 하나를 찾을 때 읽는 항목 수의 상한. 네이버 RSS는 약 50개를 주고, 크기 상한(RSS_MAX_BYTES)이 바깥 한도라 넉넉히 둔다.
const FIND_POST_ITEM_LIMIT = 200;

// 로그에 남기는 서비스 이름(블로그 아이디·주소는 남기지 않는다).
const NAVER_LABEL = '네이버 블로그';
const TISTORY_LABEL = '티스토리';

const RSS_HOSTS: ReadonlySet<string> = new Set([NAVER_RSS_HOST]);
const POST_HOSTS: ReadonlySet<string> = new Set([
  'blog.naver.com',
  'm.blog.naver.com',
]);

export type NaverBlogRssOptions = {
  safeGetFn?: typeof safeGet;
  clock?: Clock;
  dailyBudget?: number;
};

// 네이버 블로그 RSS를 읽는 어댑터(키 없음). 바깥 호출은 safeGet 한 곳으로만 하고, 주소는 아이디로만 만든다(설계 Ruling 25).
export class NaverBlogRssAdapter extends BlogFeedPort {
  private readonly logger = new Logger(NaverBlogRssAdapter.name);
  private readonly safeGetFn: typeof safeGet;
  private readonly clock: Clock;
  private readonly dailyBudget: number;
  // 한국 날짜별 RSS 호출 수. 서버 메모리라 서버를 여러 대로 늘리면 대수만큼 한도가 늘어난다(장소 검색과 같은 한계).
  // 네이버와 티스토리는 서로 다른 서버라 따로 센다(한쪽이 한도에 닿아도 다른 쪽 확인은 막히지 않는다).
  private counters: Record<
    BlogRef['platform'],
    { day: number; count: number; warned: boolean }
  > = {
    NAVER_BLOG: { day: -1, count: 0, warned: false },
    TISTORY: { day: -1, count: 0, warned: false },
  };

  constructor(options: NaverBlogRssOptions = {}) {
    super();
    this.safeGetFn = options.safeGetFn ?? safeGet;
    this.clock = options.clock ?? new SystemClock();
    this.dailyBudget = options.dailyBudget ?? DEFAULT_DAILY_BUDGET;
  }

  async readFeed(blogId: string): Promise<BlogFeed> {
    // 호출한 쪽이 검사했더라도 다시 본다. 이 값이 그대로 바깥 주소의 경로가 된다.
    assertBlogId(blogId);
    this.spendBudget('NAVER_BLOG');

    const url = new URL(`https://${NAVER_RSS_HOST}/${blogId}.xml`);
    const res = await this.get(url, 'RSS', blogId.length, {
      allowedHosts: RSS_HOSTS,
      maxBytes: RSS_MAX_BYTES,
      timeoutMs: RSS_TIMEOUT_MS,
      accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8',
    });

    let parsed: ReturnType<typeof parseNaverRss>;
    try {
      parsed = parseNaverRss(res.body.toString('utf8'));
    } catch (e) {
      const kind = e instanceof BlogFeedError ? e.kind : 'invalid';
      this.warn('RSS', `parse_${kind}`, blogId.length, res.body.length);
      throw new BlogFeedError('invalid');
    }

    const posts: BlogFeedPost[] = [];
    for (const item of parsed.items) {
      const link = postLinkOf(item.link, blogId);
      // 다른 블로그의 글 주소가 섞여 들어오면 그 항목은 버린다(가져온 사진의 출처가 남의 글이 되지 않게).
      if (link === null) continue;
      posts.push({
        title: item.title,
        link,
        publishedAt: dateOf(item.pubDate),
        imageUrls: extractImageUrls(item.descriptionHtml),
      });
    }
    return { channelDescription: parsed.channelDescription, posts };
  }

  // 그 블로그의 RSS 전체에서 글 하나를 찾는다(설계 5.3). 본문은 needle이 있는지만 보고 버리고 돌려주지 않는다.
  // 주소는 검증한 blogId·이름으로만 만들고, 글은 sns-post-url과 같은 해석기로 비교한다(제출 때 만든 postKey와 같은 정규화).
  async findPost(
    blog: BlogRef,
    postKey: string,
    needle: string | null,
  ): Promise<BlogPostCheck> {
    const target = this.rssTargetOf(blog, postKey);
    this.spendBudget(blog.platform);

    const res = await this.get(
      target.url,
      'RSS',
      blog.blogId.length,
      {
        allowedHosts: new Set([target.url.hostname]),
        maxBytes: RSS_MAX_BYTES,
        timeoutMs: RSS_TIMEOUT_MS,
        accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8',
      },
      target.label,
    );

    let parsed: ReturnType<typeof parseNaverRss>;
    try {
      parsed = parseNaverRss(res.body.toString('utf8'), FIND_POST_ITEM_LIMIT);
    } catch (e) {
      const kind = e instanceof BlogFeedError ? e.kind : 'invalid';
      this.warn(
        'RSS',
        `parse_${kind}`,
        blog.blogId.length,
        res.body.length,
        target.label,
      );
      throw new BlogFeedError('invalid');
    }

    for (const item of parsed.items) {
      const ref = parseSnsPostUrl(item.link);
      if (ref?.platform !== blog.platform || ref.postKey !== postKey) continue;
      return {
        found: true,
        publishedAt: dateOf(item.pubDate),
        // 네이버 RSS의 description은 약 350자에서 잘리고 링크(<a>)는 모두 벗겨져서(2026-12-17 실제 피드 22개 글로 확인)
        // 추적 링크가 본문에 있어도 보이지 않는다. 없다고 단정하면 사장님 화면에 잘못된 경고가 뜨므로 "확인 불가"(null)로 둔다.
        // 티스토리 RSS는 링크가 담긴 전체 본문을 주므로 그대로 찾는다. 추적 링크 code는 base62라 엔티티·인코딩 걱정이 없다.
        containsNeedle:
          blog.platform === 'NAVER_BLOG'
            ? null
            : needle !== null &&
              needle !== '' &&
              item.descriptionHtml.includes(needle),
      };
    }
    return { found: false, publishedAt: null, containsNeedle: false };
  }

  // 검증을 통과한 blogId·이름으로만 RSS 주소를 만든다. postKey의 블로그 부분이 blog와 다르면 호출 실수라 invalid다.
  private rssTargetOf(
    blog: BlogRef,
    postKey: string,
  ): { url: URL; label: string } {
    if (typeof postKey !== 'string' || !postKey.startsWith(`${blog.blogId}/`)) {
      throw new BlogFeedError('invalid');
    }
    if (blog.platform === 'NAVER_BLOG') {
      assertBlogId(blog.blogId);
      return {
        url: new URL(`https://${NAVER_RSS_HOST}/${blog.blogId}.xml`),
        label: NAVER_LABEL,
      };
    }
    if (blog.platform === 'TISTORY' && isTistoryName(blog.blogId)) {
      const host = tistoryHostOf(blog.blogId);
      if (host !== null) {
        return { url: new URL(`https://${host}/rss`), label: TISTORY_LABEL };
      }
    }
    throw new BlogFeedError('invalid');
  }

  async fetchImage(
    url: string,
  ): Promise<{ bytes: Buffer; contentType: 'image/jpeg' | 'image/png' }> {
    // 허용 호스트가 아니면 부르지 않는다(safeGet도 막지만, 분류를 사진 거절로 맞춘다).
    const parsed = parseAllowedImageUrl(url);
    if (parsed === null) {
      this.warn('사진', 'host_not_allowed', url.length);
      throw new BlogFeedError('image_rejected');
    }
    const res = await this.get(parsed, '사진', url.length, {
      allowedHosts: NAVER_BLOG_IMAGE_HOSTS,
      maxBytes: IMAGE_MAX_BYTES,
      timeoutMs: IMAGE_TIMEOUT_MS,
      accept: 'image/jpeg, image/png',
    });
    // 응답의 Content-Type은 믿지 않는다. 파일 앞 바이트로 정한다.
    const contentType = sniffImage(res.body);
    if (contentType === null) {
      this.warn('사진', 'not_jpeg_or_png', url.length, res.body.length);
      throw new BlogFeedError('image_rejected');
    }
    return { bytes: res.body, contentType };
  }

  // safeGet을 부르고 실패를 분류로 바꾼다. 2xx가 아니면 404는 not_found, 나머지는 unavailable이다.
  private async get(
    url: URL,
    what: 'RSS' | '사진',
    inputLength: number,
    opts: Parameters<typeof safeGet>[1],
    label: string = NAVER_LABEL,
  ): Promise<SafeGetResult> {
    let res: SafeGetResult;
    try {
      res = await this.safeGetFn(url, opts);
    } catch (e) {
      // 원래 오류의 메시지에는 주소가 섞일 수 있어 분류만 남긴다.
      const kind = e instanceof SafeGetError ? e.kind : 'network';
      this.warn(what, kind, inputLength, undefined, label);
      throw new BlogFeedError(
        kind === 'too_large' ? 'too_large' : 'unavailable',
      );
    }
    if (res.status < 200 || res.status >= 300) {
      // 응답 본문은 읽지 않는다(아이디·글이 섞일 수 있다).
      this.warn(what, `status=${res.status}`, inputLength, undefined, label);
      throw new BlogFeedError(res.status === 404 ? 'not_found' : 'unavailable');
    }
    return res;
  }

  // 호출 전에 센다: 실패한 호출도 바깥 서버에는 요청이다.
  private spendBudget(platform: BlogRef['platform']): void {
    const counter = this.counters[platform];
    const day = startOfKstDay(this.clock.now()).getTime();
    if (counter.day !== day) {
      this.counters[platform] = { day, count: 0, warned: false };
    }
    const current = this.counters[platform];
    if (current.count >= this.dailyBudget) {
      // 한도에 닿은 뒤의 모든 시도마다 남기면 로그가 넘치므로 그날 한 번만 남긴다.
      if (!current.warned) {
        current.warned = true;
        this.logger.warn(
          `${platform === 'NAVER_BLOG' ? NAVER_LABEL : TISTORY_LABEL} RSS 하루 한도에 닿았어요.`,
        );
      }
      throw new AppError('RATE_LIMITED', '잠시 뒤에 다시 불러와 주세요.');
    }
    current.count += 1;
  }

  // 분류와 길이만 남긴다. 블로그 아이디·주소·본문은 남기지 않는다(설계 5-2.5 로그).
  private warn(
    what: 'RSS' | '사진',
    reason: string,
    inputLength: number,
    bodyLength?: number,
    label: string = NAVER_LABEL,
  ): void {
    const input =
      what === 'RSS' ? `아이디 ${inputLength}자` : `주소 ${inputLength}자`;
    const body = bodyLength === undefined ? '' : `, 본문 ${bodyLength}바이트`;
    this.logger.warn(`${label} ${what} 실패: ${reason} (${input}${body})`);
  }
}

// RSS의 글 주소가 이 블로그의 글(`/{아이디}/{숫자}`)일 때만 `https://blog.naver.com/{아이디}/{숫자}`로 맞춰 돌려준다.
// 네이버가 붙이는 추적용 쿼리(fromRss 등)는 버린다 — 나중에 가져오기 요청의 글 주소와 같은 꼴로 비교하려고.
function postLinkOf(link: string, blogId: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    !POST_HOSTS.has(url.hostname)
  ) {
    return null;
  }
  const match = /^\/([^/]+)\/(\d+)$/.exec(url.pathname);
  if (match === null || match[1] !== blogId) return null;
  return `https://blog.naver.com/${blogId}/${match[2]}`;
}

function dateOf(pubDate: string | null): Date | null {
  if (pubDate === null) return null;
  const date = new Date(pubDate);
  return Number.isNaN(date.getTime()) ? null : date;
}
