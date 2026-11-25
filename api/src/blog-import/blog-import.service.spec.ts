import { UserRole } from '@prisma/client';
import { AppError } from '../common/errors/app-error';
import {
  BlogFeed,
  BlogFeedError,
  BlogFeedErrorKind,
  BlogFeedPort,
} from '../integrations/blog-feed/blog-feed.port';
import { FakeBlogFeedAdapter } from '../integrations/blog-feed/fake-blog-feed.adapter';
import { UsersService } from '../users/users.service';
import { FakeClock } from '../../test/support/fake-clock';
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
    return new BlogImportService(repo, users, port, clock);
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
