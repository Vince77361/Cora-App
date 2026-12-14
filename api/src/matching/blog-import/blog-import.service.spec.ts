import { UserRole } from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';
import { FeaturedPostsService } from '../../accounts/creators/featured-posts.service';
import {
  BlogFeed,
  BlogFeedError,
  BlogFeedErrorKind,
  BlogFeedPort,
  BlogFeedPost,
} from '../../core/integrations/blog-feed/blog-feed.port';
import { FakeBlogFeedAdapter } from '../../core/integrations/blog-feed/fake-blog-feed.adapter';
import { UsersService } from '../../accounts/users/users.service';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeFeaturedPostsRepository } from '../../../test/support/fake-featured-posts.repository';
import { FakeStoragePort } from '../../../test/support/fake-storage.port';
import { BlogImportLimits, LIMIT_WINDOW_MS } from './blog-import-limits';
import {
  BlogImportRepository,
  BlogVerificationState,
} from './blog-import.repository';
import { BlogImportService } from './blog-import.service';

const USER = '11111111-1111-4111-8111-111111111111';
const BLOG = 'min_closet';
const NOW = new Date('2026-11-26T03:00:00.000Z');

// 서비스 규칙만 보려고 메모리에 저장하는 손 구현. 조건부 쓰기(아이디·코드가 그대로일 때만)도 흉내 낸다.
class FakeBlogImportRepository extends BlogImportRepository {
  readonly states = new Map<string, BlogVerificationState>();
  // 쓰기를 부른 횟수(목록이 DB에 아무것도 쓰지 않는지 본다).
  writes = 0;

  constructor() {
    super(null as never);
  }

  findState(userId: string): Promise<BlogVerificationState | null> {
    const state = this.states.get(userId);
    return Promise.resolve(state ? { ...state } : null);
  }

  saveCodeIfMissing(
    userId: string,
    blogId: string,
    code: string,
  ): Promise<void> {
    this.writes += 1;
    const state = this.states.get(userId);
    if (state && state.naverBlogId === blogId && !state.naverBlogVerifyCode) {
      state.naverBlogVerifyCode = code;
    }
    return Promise.resolve();
  }

  markVerified(
    userId: string,
    blogId: string,
    code: string,
    at: Date,
  ): Promise<boolean> {
    this.writes += 1;
    const state = this.states.get(userId);
    if (
      !state ||
      state.naverBlogId !== blogId ||
      state.naverBlogVerifyCode !== code
    ) {
      return Promise.resolve(false);
    }
    state.naverBlogVerifiedAt = at;
    return Promise.resolve(true);
  }
}

class FakeUsersService extends UsersService {
  role: UserRole | null = 'CREATOR';

  constructor() {
    super(null as never);
  }

  getRole(): Promise<UserRole | null> {
    return Promise.resolve(this.role);
  }
}

// 읽을 때마다 정한 분류로 실패하는 블로그 RSS. 부른 횟수를 센다.
class FakeFailingBlogFeed extends BlogFeedPort {
  calls = 0;

  constructor(private readonly failure: Error) {
    super();
  }

  readFeed(): Promise<BlogFeed> {
    this.calls += 1;
    return Promise.reject(this.failure);
  }

  // 사진 가져오기는 글 찾기(제출 확인)를 쓰지 않는다.
  findPost(): Promise<never> {
    return Promise.reject(new BlogFeedError('invalid'));
  }

  fetchImage(): Promise<{ bytes: Buffer; contentType: 'image/png' }> {
    return Promise.reject(new BlogFeedError('image_rejected'));
  }
}

// 부른 횟수를 세는 가짜 RSS(역할 검사가 바깥 호출 전에 막는지 본다).
class CountingBlogFeed extends FakeBlogFeedAdapter {
  calls = 0;

  readFeed(blogId: string): Promise<BlogFeed> {
    this.calls += 1;
    return super.readFeed(blogId);
  }
}

// 검사에 쓰는 실제 대표 게시물 서비스(메모리 저장소)와 가짜 Storage를 끼워 서비스를 만든다.
function newService(
  repo: BlogImportRepository,
  users: UsersService,
  port: BlogFeedPort,
  clock: FakeClock,
  extra: {
    featuredRepo?: FakeFeaturedPostsRepository;
    storage?: FakeStoragePort;
    limits?: BlogImportLimits;
  } = {},
): BlogImportService {
  const storage = extra.storage ?? new FakeStoragePort(clock);
  const featured = new FeaturedPostsService(
    extra.featuredRepo ?? new FakeFeaturedPostsRepository(),
    users,
    null as never,
    storage,
    clock,
  );
  return new BlogImportService(
    repo,
    users,
    port,
    featured,
    storage,
    extra.limits ?? new BlogImportLimits(clock),
    clock,
  );
}

async function failureOf(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (e) {
    return e as AppError;
  }
  throw new Error('expected a failure');
}

describe('BlogImportService verification', () => {
  let repo: FakeBlogImportRepository;
  let users: FakeUsersService;
  let feed: CountingBlogFeed;
  let clock: FakeClock;
  let service: BlogImportService;

  function withProfile(naverBlogId: string | null): void {
    repo.states.set(USER, {
      naverBlogId,
      naverBlogVerifyCode: null,
      naverBlogVerifiedAt: null,
    });
  }

  function serviceWith(port: BlogFeedPort): BlogImportService {
    return newService(repo, users, port, clock);
  }

  beforeEach(() => {
    repo = new FakeBlogImportRepository();
    users = new FakeUsersService();
    feed = new CountingBlogFeed();
    clock = new FakeClock(NOW);
    service = serviceWith(feed);
  });

  it('issues the same code twice', async () => {
    withProfile(BLOG);

    const first = await service.startVerification(USER);
    const second = await service.startVerification(USER);

    expect(first).toEqual({
      blogId: BLOG,
      code: expect.stringMatching(/^CORA-[A-Z2-9]{6}$/) as unknown,
      verified: false,
      verifiedAt: null,
    });
    expect(second.code).toBe(first.code);
    expect(repo.states.get(USER)?.naverBlogVerifyCode).toBe(first.code);
    // 코드 발급은 RSS를 읽지 않는다.
    expect(feed.calls).toBe(0);
  });

  it('refuses to issue a code without a blog id', async () => {
    withProfile(null);
    const noBlog = await failureOf(service.startVerification(USER));
    expect(noBlog.code).toBe('CONFLICT');
    expect(noBlog.message).toBe(
      '먼저 프로필에서 네이버 블로그 아이디를 적어 주세요.',
    );
    expect(repo.states.get(USER)?.naverBlogVerifyCode).toBeNull();

    // 프로필이 없어도, 확인하기를 먼저 눌러도 같은 문구다.
    repo.states.clear();
    expect((await failureOf(service.startVerification(USER))).message).toBe(
      '먼저 프로필에서 네이버 블로그 아이디를 적어 주세요.',
    );
    expect((await failureOf(service.checkVerification(USER))).code).toBe(
      'CONFLICT',
    );
    expect(feed.calls).toBe(0);
  });

  it('marks the blog verified when the rss description has the code', async () => {
    withProfile(BLOG);
    const { code } = await service.startVerification(USER);
    feed.setChannelDescription(BLOG, `동네 맛집 기록 ${code.toLowerCase()}`);

    const checked = await service.checkVerification(USER);

    expect(checked).toEqual({
      blogId: BLOG,
      code,
      verified: true,
      verifiedAt: NOW.toISOString(),
    });
    expect(repo.states.get(USER)?.naverBlogVerifiedAt).toEqual(NOW);
    expect(feed.calls).toBe(1);
    // 확인된 뒤 코드 발급을 다시 불러도 같은 코드와 확인 상태다.
    expect(await service.startVerification(USER)).toEqual(checked);
  });

  it('answers not verified without failing when the code is missing', async () => {
    withProfile(BLOG);
    const { code } = await service.startVerification(USER);
    feed.setChannelDescription(BLOG, '소개글에 아직 코드가 없어요');

    const checked = await service.checkVerification(USER);

    expect(checked).toEqual({
      blogId: BLOG,
      code,
      verified: false,
      verifiedAt: null,
    });
    expect(repo.states.get(USER)?.naverBlogVerifiedAt).toBeNull();
    // 캐시를 쓰지 않는다: 다시 누르면 다시 읽는다.
    await service.checkVerification(USER);
    expect(feed.calls).toBe(2);
  });

  // 확인을 여러 번 누른 끝에 통과하면 곧바로 가져오기 화면이 목록을 연다. 확인이 방금 읽은 피드를 목록 캐시에 넣어
  // 그 화면이 같은 예산(10분 5번)을 또 쓰지 않게 한다(확인 자체는 캐시를 읽지 않는다).
  it('lists posts from the feed read by a successful check without reading again', async () => {
    withProfile(BLOG);
    const { code } = await service.startVerification(USER);
    for (let i = 0; i < 4; i += 1) {
      expect((await service.checkVerification(USER)).verified).toBe(false);
    }
    feed.setChannelDescription(BLOG, `동네 맛집 기록 ${code}`);
    expect((await service.checkVerification(USER)).verified).toBe(true);
    expect(feed.calls).toBe(5);

    const posts = await service.listPosts(USER);

    expect(posts.length).toBeGreaterThan(0);
    expect(feed.calls).toBe(5);
  });

  it('does not mark verified when the blog id changed while reading', async () => {
    withProfile(BLOG);
    const { code } = await service.startVerification(USER);
    feed.setChannelDescription(BLOG, code);
    // RSS를 읽는 사이 크리에이터가 아이디를 바꿔 확인 열이 지워진 상황.
    const racing = new (class extends FakeBlogFeedAdapter {
      async readFeed(blogId: string): Promise<BlogFeed> {
        const result = await feed.readFeed(blogId);
        repo.states.set(USER, {
          naverBlogId: 'other_blog',
          naverBlogVerifyCode: null,
          naverBlogVerifiedAt: null,
        });
        return result;
      }
    })();

    const checked = await serviceWith(racing).checkVerification(USER);

    // 새 아이디의 코드로 답한다(확인 안 됨).
    expect(checked).toMatchObject({ blogId: 'other_blog', verified: false });
    expect(checked.code).toMatch(/^CORA-/);
    expect(repo.states.get(USER)?.naverBlogVerifiedAt).toBeNull();
  });

  it('gives a code for the new blog id when the id changes while issuing', async () => {
    withProfile(BLOG);
    // 읽은 뒤 코드를 쓰기 직전에 크리에이터가 아이디를 바꾼 상황(그 저장이 확인 열을 지웠다).
    const save = repo.saveCodeIfMissing.bind(repo);
    let changed = false;
    repo.saveCodeIfMissing = (userId, blogId, code) => {
      if (!changed) {
        changed = true;
        repo.states.set(USER, {
          naverBlogId: 'other_blog',
          naverBlogVerifyCode: null,
          naverBlogVerifiedAt: null,
        });
      }
      return save(userId, blogId, code);
    };

    const started = await service.startVerification(USER);

    expect(started).toMatchObject({ blogId: 'other_blog', verified: false });
    expect(started.code).toMatch(/^CORA-[A-Z2-9]{6}$/);
    expect(repo.states.get(USER)?.naverBlogVerifyCode).toBe(started.code);
  });

  it('returns 403 for store and brand roles', async () => {
    withProfile(BLOG);
    for (const role of ['STORE', 'BRAND'] as const) {
      users.role = role;
      const start = await failureOf(service.startVerification(USER));
      const check = await failureOf(service.checkVerification(USER));
      expect([start.code, check.code]).toEqual(['FORBIDDEN', 'FORBIDDEN']);
    }
    expect(repo.states.get(USER)?.naverBlogVerifyCode).toBeNull();
    expect(feed.calls).toBe(0);
  });

  it('turns rss failures into the user texts', async () => {
    const cases: [BlogFeedErrorKind, string, string][] = [
      [
        'not_found',
        'CONFLICT',
        '블로그를 찾지 못했어요. 아이디를 확인해 주세요.',
      ],
      [
        'unavailable',
        'INTERNAL',
        '네이버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      ],
      [
        'too_large',
        'INTERNAL',
        '네이버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      ],
      [
        'invalid',
        'INTERNAL',
        '네이버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      ],
    ];
    for (const [kind, code, message] of cases) {
      withProfile(BLOG);
      await service.startVerification(USER);
      const failing = serviceWith(
        new FakeFailingBlogFeed(new BlogFeedError(kind)),
      );
      const error = await failureOf(failing.checkVerification(USER));
      expect(error).toBeInstanceOf(AppError);
      expect([error.code, error.message]).toEqual([code, message]);
      // 오류 문구에 블로그 아이디가 새지 않는다.
      expect(error.message).not.toContain(BLOG);
    }
    // 하루 예산(RATE_LIMITED)은 어댑터 문구 그대로 올린다.
    const limited = new AppError(
      'RATE_LIMITED',
      '잠시 뒤에 다시 불러와 주세요.',
    );
    expect(
      await failureOf(
        serviceWith(new FakeFailingBlogFeed(limited)).checkVerification(USER),
      ),
    ).toBe(limited);
    expect(repo.states.get(USER)?.naverBlogVerifiedAt).toBeNull();
  });
});

// 정한 글 목록을 돌려주고, 사진 주소별로 정한 응답(바이트·형식 또는 실패)을 주는 가짜 RSS. 부른 횟수와 받은 주소를 센다.
class ScriptedBlogFeed extends BlogFeedPort {
  reads = 0;
  readonly fetched: string[] = [];
  posts: BlogFeedPost[] = [];
  readonly images = new Map<
    string,
    { bytes: Buffer; contentType: 'image/jpeg' | 'image/png' } | Error
  >();

  readFeed(): Promise<BlogFeed> {
    this.reads += 1;
    return Promise.resolve({
      channelDescription: '',
      posts: this.posts.map((p) => ({ ...p, imageUrls: [...p.imageUrls] })),
    });
  }

  // 사진 가져오기는 글 찾기(제출 확인)를 쓰지 않는다.
  findPost(): Promise<never> {
    return Promise.reject(new BlogFeedError('invalid'));
  }

  fetchImage(
    url: string,
  ): Promise<{ bytes: Buffer; contentType: 'image/jpeg' | 'image/png' }> {
    this.fetched.push(url);
    const found = this.images.get(url);
    if (!found) return Promise.reject(new BlogFeedError('image_rejected'));
    if (found instanceof Error) return Promise.reject(found);
    return Promise.resolve(found);
  }
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);
const GIF = Buffer.from('GIF89a-not-a-jpeg');

function postLink(no: number): string {
  return `https://blog.naver.com/${BLOG}/${224000000000 + no}`;
}
function imageUrl(no: number, k: number): string {
  return `https://postfiles.pstatic.net/${BLOG}/${no}-${k}.jpg`;
}
function post(no: number, images: number, title = `글 ${no}`): BlogFeedPost {
  return {
    title,
    link: postLink(no),
    publishedAt: new Date(
      `2026-11-${String(no % 28 || 1).padStart(2, '0')}T01:00:00.000Z`,
    ),
    imageUrls: Array.from({ length: images }, (_, i) => imageUrl(no, i + 1)),
  };
}

describe('BlogImportService posts and import', () => {
  let repo: FakeBlogImportRepository;
  let users: FakeUsersService;
  let feed: ScriptedBlogFeed;
  let clock: FakeClock;
  let featuredRepo: FakeFeaturedPostsRepository;
  let storage: FakeStoragePort;
  let limits: BlogImportLimits;
  let service: BlogImportService;

  function verified(blogId = BLOG): void {
    repo.states.set(USER, {
      naverBlogId: blogId,
      naverBlogVerifyCode: 'CORA-ABCDEF',
      naverBlogVerifiedAt: NOW,
    });
  }

  // 이미 저장된 대표 게시물(사진첩) n개.
  function withFeaturedPosts(n: number): void {
    for (let i = 1; i <= n; i += 1) {
      featuredRepo.rows.push({
        id: `00000000-0000-4000-8000-00000000000${i}`,
        creatorId: USER,
        position: i,
        createdAt: NOW,
        deletedAt: null,
        source: 'GALLERY',
        kind: 'PHOTO',
        mediaPath: `featured-posts/${USER}/saved-${i}.jpg`,
        thumbnailPath: null,
        videoPath: null,
        durationSec: null,
        hiddenAt: null,
        caption: `저장된 ${i}`,
        instagramMediaId: null,
        sourceUrl: null,
      });
    }
  }

  const pick = (no: number, k: number) => ({
    postLink: postLink(no),
    imageUrl: imageUrl(no, k),
  });
  const importOf = (items: { postLink: string; imageUrl: string }[]) =>
    service.importPhotos(USER, { items, rightsConfirmed: true });

  beforeEach(() => {
    repo = new FakeBlogImportRepository();
    users = new FakeUsersService();
    feed = new ScriptedBlogFeed();
    clock = new FakeClock(NOW);
    featuredRepo = new FakeFeaturedPostsRepository();
    storage = new FakeStoragePort(clock);
    limits = new BlogImportLimits(clock);
    service = newService(repo, users, feed, clock, {
      featuredRepo,
      storage,
      limits,
    });
    feed.posts = [post(1, 2), post(2, 0), post(3, 1)];
    feed.images.set(imageUrl(1, 1), { bytes: JPEG, contentType: 'image/jpeg' });
    feed.images.set(imageUrl(1, 2), { bytes: PNG, contentType: 'image/png' });
    feed.images.set(imageUrl(3, 1), { bytes: JPEG, contentType: 'image/jpeg' });
  });

  it('lists twenty posts with images for a verified blog', async () => {
    verified();
    feed.posts = Array.from({ length: 25 }, (_, i) => post(i + 1, 12));
    feed.posts[1] = post(2, 0);

    const listed = await service.listPosts(USER);

    expect(listed).toHaveLength(20);
    expect(listed[0]).toEqual({
      title: '글 1',
      link: postLink(1),
      publishedAt: feed.posts[0].publishedAt?.toISOString(),
      imageUrls: Array.from({ length: 10 }, (_, i) => imageUrl(1, i + 1)),
    });
    // 사진이 없는 글도 목록에 남는다(앱이 "사진이 없는 글이에요"를 보인다).
    expect(listed[1].imageUrls).toEqual([]);
    expect(listed.every((p) => p.imageUrls.length <= 10)).toBe(true);
  });

  it('returns canonical post links without the rss query string', async () => {
    verified();
    feed.posts = [
      { ...post(1, 1), link: `${postLink(1)}?fromRss=true&trackingCode=rss` },
      { ...post(2, 1), link: `https://m.blog.naver.com/${BLOG}/224000000002` },
      // 다른 블로그의 글은 목록에서 뺀다.
      {
        ...post(3, 1),
        link: 'https://blog.naver.com/someone_else/224000000003',
      },
    ];

    const listed = await service.listPosts(USER);

    expect(listed.map((p) => p.link)).toEqual([postLink(1), postLink(2)]);
  });

  it('returns 403 for an unverified blog', async () => {
    repo.states.set(USER, {
      naverBlogId: BLOG,
      naverBlogVerifyCode: 'CORA-ABCDEF',
      naverBlogVerifiedAt: null,
    });
    const list = await failureOf(service.listPosts(USER));
    const imported = await failureOf(importOf([pick(1, 1)]));

    for (const error of [list, imported]) {
      expect([error.code, error.message]).toEqual([
        'FORBIDDEN',
        '블로그 본인 확인을 먼저 해 주세요.',
      ]);
    }
    // 프로필이 없거나 아이디가 없어도 같다.
    repo.states.clear();
    expect((await failureOf(service.listPosts(USER))).code).toBe('FORBIDDEN');
    expect(feed.reads).toBe(0);
    expect(feed.fetched).toEqual([]);
  });

  it('returns 403 for store and brand roles when listing and importing', async () => {
    verified();
    for (const role of ['STORE', 'BRAND'] as const) {
      users.role = role;
      expect((await failureOf(service.listPosts(USER))).code).toBe('FORBIDDEN');
      expect((await failureOf(importOf([pick(1, 1)]))).code).toBe('FORBIDDEN');
    }
    expect(feed.reads).toBe(0);
  });

  it('writes nothing to the database or storage when listing', async () => {
    verified();
    await service.listPosts(USER);
    expect(repo.writes).toBe(0);
    expect(featuredRepo.rows).toEqual([]);
    expect(storage.uploaded).toEqual([]);
    expect(feed.fetched).toEqual([]);
  });

  it('serves the same blog from cache within ten minutes', async () => {
    verified();
    const first = await service.listPosts(USER);
    feed.posts = [post(9, 1)];
    clock.advance(LIMIT_WINDOW_MS - 1);

    expect(await service.listPosts(USER)).toEqual(first);
    expect(feed.reads).toBe(1);
  });

  it('reads again after the cache expires', async () => {
    verified();
    await service.listPosts(USER);
    feed.posts = [post(9, 1)];
    clock.advance(LIMIT_WINDOW_MS);

    const again = await service.listPosts(USER);

    expect(again.map((p) => p.title)).toEqual(['글 9']);
    expect(feed.reads).toBe(2);
  });

  it('limits rss reads to five per user in ten minutes', async () => {
    verified();
    // 목록은 캐시가 받아 주므로 RSS를 매번 읽는 확인(check)으로 예산을 쓴다. 둘은 같은 예산이다.
    repo.states.set(USER, {
      naverBlogId: BLOG,
      naverBlogVerifyCode: 'CORA-ABCDEF',
      naverBlogVerifiedAt: null,
    });
    for (let i = 0; i < 5; i += 1) {
      expect((await service.checkVerification(USER)).verified).toBe(false);
    }
    const sixth = await failureOf(service.checkVerification(USER));
    expect([sixth.code, sixth.message]).toEqual([
      'RATE_LIMITED',
      '잠시 뒤에 다시 불러와 주세요.',
    ]);
    expect(feed.reads).toBe(5);

    // 확인된 뒤 목록(캐시 없음)도 같은 예산에서 나간다.
    verified();
    expect((await failureOf(service.listPosts(USER))).code).toBe(
      'RATE_LIMITED',
    );
    expect(feed.reads).toBe(5);

    clock.advance(LIMIT_WINDOW_MS + 1);
    expect(await service.listPosts(USER)).toHaveLength(3);
    expect(feed.reads).toBe(6);
  });

  it('counts verification checks and list reads in the same budget', async () => {
    verified();
    await service.listPosts(USER);
    repo.states.set(USER, {
      naverBlogId: BLOG,
      naverBlogVerifyCode: 'CORA-ABCDEF',
      naverBlogVerifiedAt: null,
    });
    for (let i = 0; i < 4; i += 1) await service.checkVerification(USER);
    expect((await failureOf(service.checkVerification(USER))).code).toBe(
      'RATE_LIMITED',
    );
    expect(feed.reads).toBe(5);
  });

  it('does not spend the read budget when the blog is already verified', async () => {
    verified();
    for (let i = 0; i < 7; i += 1) {
      expect((await service.checkVerification(USER)).verified).toBe(true);
    }
    expect(feed.reads).toBe(0);
    await service.listPosts(USER);
    expect(feed.reads).toBe(1);
  });

  it('limits imports to three per user in ten minutes', async () => {
    verified();
    await service.listPosts(USER);
    // 한 장씩 세 번 가져오면 네 번째는 횟수로 막힌다.
    for (let i = 0; i < 3; i += 1) {
      expect((await importOf([pick(1, 1)])).drafts).toHaveLength(1);
    }
    const fourth = await failureOf(importOf([pick(1, 1)]));
    expect([fourth.code, fourth.message]).toEqual([
      'RATE_LIMITED',
      '잠시 뒤에 다시 불러와 주세요.',
    ]);
    expect(feed.fetched).toHaveLength(3);

    clock.advance(LIMIT_WINDOW_MS + 1);
    expect((await importOf([pick(1, 1)])).drafts).toHaveLength(1);
  });

  it('rejects import without rights confirmation', async () => {
    verified();
    for (const rights of [false, undefined, 'true', 1]) {
      const error = await failureOf(
        service.importPhotos(USER, {
          items: [pick(1, 1)],
          rightsConfirmed: rights as boolean,
        }),
      );
      expect([error.code, error.message]).toEqual([
        'VALIDATION_FAILED',
        '내가 찍었거나 써도 되는 사진인지 확인해 주세요.',
      ]);
    }
    expect(feed.reads).toBe(0);
    expect(storage.uploaded).toEqual([]);
  });

  it('rejects an image url that was not in the feed', async () => {
    verified();
    const cases = [
      // 허용 호스트지만 그 글에 없는 사진.
      { postLink: postLink(1), imageUrl: imageUrl(1, 9) },
      // 다른 글의 사진.
      { postLink: postLink(1), imageUrl: imageUrl(3, 1) },
      // 목록에 없는 글.
      { postLink: postLink(7), imageUrl: imageUrl(7, 1) },
    ];
    for (const item of cases) {
      const error = await failureOf(importOf([item]));
      expect([error.code, error.message]).toEqual([
        'NOT_FOUND',
        '블로그에서 찾을 수 없는 사진이에요. 목록을 다시 불러와 주세요.',
      ]);
    }
    // 한 장이라도 목록에 없으면 아무것도 받지 않는다.
    expect((await failureOf(importOf([pick(1, 1), pick(1, 9)]))).code).toBe(
      'NOT_FOUND',
    );
    expect(feed.fetched).toEqual([]);
    expect(storage.uploaded).toEqual([]);
    // 목록은 한 번만 읽고 캐시에서 쓴다.
    expect(feed.reads).toBe(1);
  });

  it('rejects a post link from another blog', async () => {
    verified();
    for (const link of [
      'https://blog.naver.com/someone_else/224000000001',
      'https://evil.example/min_closet/224000000001',
      'http://blog.naver.com/min_closet/224000000001',
      'not a url',
    ]) {
      const error = await failureOf(
        importOf([{ postLink: link, imageUrl: imageUrl(1, 1) }]),
      );
      expect(error.code).toBe('NOT_FOUND');
    }
    expect(feed.fetched).toEqual([]);
  });

  // 서버는 저장된 개수로 남은 칸을 세지 않는다(Ruling P13). 교체는 칸이 찬 상태에서 일어나고,
  // 실제 한도는 저장(PUT)이 지킨다 — 인스타 가져오기와 같다.
  it('replaces one photo when three posts are saved', async () => {
    verified();
    withFeaturedPosts(3);

    const result = await importOf([pick(1, 1)]);

    expect(result.drafts).toHaveLength(1);
    expect(result.failed).toEqual([]);
    expect(feed.fetched).toEqual([imageUrl(1, 1)]);
  });

  it('imports when a hidden fourth post exists', async () => {
    verified();
    withFeaturedPosts(4);

    const result = await importOf([pick(1, 2), pick(3, 1)]);

    expect(result.drafts).toHaveLength(2);
    expect(storage.uploaded).toHaveLength(2);
  });

  it('rejects the same photo twice in one import', async () => {
    verified();
    const error = await failureOf(importOf([pick(1, 1), pick(1, 1)]));
    expect([error.code, error.message]).toEqual([
      'VALIDATION_FAILED',
      '같은 게시물을 두 번 넣을 수 없어요.',
    ]);
    expect(feed.fetched).toEqual([]);
  });

  it('copies only the picked photos under the creator featured-posts path', async () => {
    verified();
    await service.listPosts(USER);

    const result = await importOf([pick(1, 2), pick(3, 1)]);

    expect(feed.fetched).toEqual([imageUrl(1, 2), imageUrl(3, 1)]);
    expect(storage.uploaded.map((u) => u.contentType)).toEqual([
      'image/png',
      'image/jpeg',
    ]);
    const paths = storage.uploaded.map((u) => u.path);
    expect(paths[0]).toMatch(
      new RegExp(`^featured-posts/${USER}/[0-9a-f-]{36}\\.png$`),
    );
    expect(paths[1]).toMatch(
      new RegExp(`^featured-posts/${USER}/[0-9a-f-]{36}\\.jpg$`),
    );
    expect(storage.uploaded[0].bytes.equals(PNG)).toBe(true);
    expect(result.drafts.map((d) => d.mediaPath)).toEqual(paths);
    expect(result.failed).toEqual([]);
    // 가져오기는 대표 게시물을 저장하지 않는다(앱이 PUT으로 저장).
    expect(featuredRepo.rows).toEqual([]);
    // 목록에서 읽은 캐시를 쓴다.
    expect(feed.reads).toBe(1);
  });

  it('returns drafts with NAVER_BLOG source and the post title as caption', async () => {
    verified();
    feed.posts = [
      {
        ...post(1, 1, '성수동 카페 투어\n둘째 줄은 버린다'),
        link: `${postLink(1)}?fromRss=true&trackingCode=rss`,
      },
    ];

    const { drafts } = await importOf([pick(1, 1)]);

    expect(drafts).toEqual([
      {
        source: 'NAVER_BLOG',
        kind: 'PHOTO',
        mediaPath: storage.uploaded[0].path,
        thumbnailPath: null,
        videoPath: null,
        durationSec: null,
        caption: '성수동 카페 투어',
        instagramMediaId: null,
        // 질의가 붙은 RSS 글 주소도 저장 규칙이 받는 꼴로 다시 만든다.
        sourceUrl: postLink(1),
        photoUrl: storage.publicUrl(storage.uploaded[0].path),
      },
    ]);
  });

  it('accepts the canonical link for a feed link with a query string', async () => {
    verified();
    feed.posts = [
      { ...post(1, 1), link: `${postLink(1)}?fromRss=true&trackingCode=rss` },
    ];
    // 앱은 목록이 준 꼴(질의 없음)이나 모바일 주소로 보낼 수 있다.
    const mobile = `https://m.blog.naver.com/${BLOG}/224000000001`;
    const { drafts } = await importOf([
      { postLink: mobile, imageUrl: imageUrl(1, 1) },
    ]);
    expect(drafts[0].sourceUrl).toBe(postLink(1));
  });

  it('reports a failed photo and still imports the others', async () => {
    verified();
    feed.images.set(imageUrl(1, 1), new BlogFeedError('unavailable'));

    const result = await importOf([pick(1, 1), pick(1, 2), pick(3, 1)]);

    expect(result.failed).toEqual([{ imageUrl: imageUrl(1, 1) }]);
    expect(result.drafts).toHaveLength(2);
    expect(storage.uploaded).toHaveLength(2);
    expect(feed.fetched).toHaveLength(3);
  });

  it('rejects a gif disguised as image/jpeg', async () => {
    verified();
    feed.images.set(imageUrl(1, 1), { bytes: GIF, contentType: 'image/jpeg' });
    // 5MB를 넘는 파일도 그 사진만 실패다(어댑터가 막더라도 서비스가 다시 본다).
    feed.images.set(imageUrl(1, 2), {
      bytes: Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]),
      contentType: 'image/png',
    });

    const result = await importOf([pick(1, 1), pick(1, 2), pick(3, 1)]);

    expect(result.failed).toEqual([
      { imageUrl: imageUrl(1, 1) },
      { imageUrl: imageUrl(1, 2) },
    ]);
    expect(storage.uploaded.map((u) => u.contentType)).toEqual(['image/jpeg']);
  });

  it('reads the feed again for import when the cache has expired', async () => {
    verified();
    await service.listPosts(USER);
    clock.advance(LIMIT_WINDOW_MS + 1);

    await importOf([pick(1, 1)]);

    expect(feed.reads).toBe(2);
  });
});
