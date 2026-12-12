import { Logger } from '@nestjs/common';
import { InstagramConnection } from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';
import { FeaturedPostsService } from '../../accounts/creators/featured-posts.service';
import {
  InstagramMediaPart,
  InstagramPort,
  InstagramPost,
} from '../../core/integrations/instagram/instagram.port';
import {
  SnsPersonalAccountError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
} from '../../core/integrations/platform-metrics';
import { ExternalServiceError } from '../../core/integrations/http/external-service-error';
import { UsersService } from '../../accounts/users/users.service';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeStoragePort } from '../../../test/support/fake-storage.port';
import type { SnsConnectionsService } from '../sns-metrics';
import { InstagramRepository } from './instagram.repository';
import { InstagramService } from './instagram.service';

const CREATOR = '11111111-1111-4111-8111-111111111111';
const T0 = new Date('2026-12-01T00:00:00.000Z');

// 서비스 규칙만 보려고 메모리에 저장하는 손 구현(거울 표). 거울을 쓰는 일은 SNS 연결 저장소가 하므로 시험이 직접 넣는다.
class FakeInstagramRepository extends InstagramRepository {
  readonly rows = new Map<string, InstagramConnection>();

  constructor() {
    super(null as never);
  }

  seed(
    creatorId: string,
    over: Partial<InstagramConnection> = {},
  ): InstagramConnection {
    const row: InstagramConnection = {
      id: `id-${creatorId}`,
      creatorId,
      handle: `h_${creatorId}`,
      followers: 100,
      tokenEnc: null,
      refreshedAt: T0,
      createdAt: T0,
      updatedAt: T0,
      deletedAt: null,
      ...over,
    };
    this.rows.set(creatorId, row);
    return row;
  }

  findByCreatorId(creatorId: string) {
    return Promise.resolve(this.rows.get(creatorId) ?? null);
  }

  remove(creatorId: string) {
    this.rows.delete(creatorId);
    return Promise.resolve();
  }

  listStaleFollowers(olderThan: Date) {
    return Promise.resolve(
      [...this.rows.values()].filter(
        (row) => row.deletedAt === null && row.refreshedAt < olderThan,
      ),
    );
  }

  readonly followerUpdates: { id: string; followers: number }[] = [];
  updateFollowers(id: string, followers: number, refreshedAt: Date) {
    this.followerUpdates.push({ id, followers });
    const row = [...this.rows.values()].find((r) => r.id === id);
    if (row) {
      row.followers = followers;
      row.refreshedAt = refreshedAt;
    }
    return Promise.resolve();
  }
}

class FakeUsers extends UsersService {
  role: 'CREATOR' | 'STORE' | null = 'CREATOR';
  constructor() {
    super(null as never);
  }
  getRole() {
    return Promise.resolve(this.role);
  }
}

// sns-metrics가 내놓는 인스타그램 토큰 열기의 손 구현. 크리에이터별로 정해 둔 토큰을 돌려주고, 없으면 null(연결 없음)이다.
// ACTIVE인 인스타그램 연결이 있는 크리에이터는 active에 둔다(재연결이 필요하거나 없으면 빠진다).
class FakeTokens {
  readonly byCreator = new Map<string, string>();
  readonly active = new Set<string>();
  readonly asked: string[] = [];
  readonly rejected: { creatorId: string; token: string }[] = [];
  openInstagramAccessToken(creatorId: string): Promise<string | null> {
    this.asked.push(creatorId);
    return Promise.resolve(this.byCreator.get(creatorId) ?? null);
  }
  activePlatforms(creatorId: string): Promise<ReadonlySet<string>> {
    return Promise.resolve(
      new Set(this.active.has(creatorId) ? ['INSTAGRAM'] : []),
    );
  }
  markInstagramTokenRejected(creatorId: string, token: string): Promise<void> {
    this.rejected.push({ creatorId, token });
    return Promise.resolve();
  }
}

class FakeFeaturedPosts extends FeaturedPostsService {
  mediaIds = new Set<string>();
  // 신고로 숨겨진 채 남은 게시물의 인스타 id(지운 행 포함).
  heldIds = new Set<string>();
  constructor() {
    super(
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
    );
  }
  listInstagramMediaIds() {
    return Promise.resolve(this.mediaIds);
  }
  listHeldInstagramMediaIds() {
    return Promise.resolve(this.heldIds);
  }
}

const photo = (
  id: string,
  caption: string | null = '사진 글',
): InstagramPost => ({
  id,
  kind: 'PHOTO',
  caption,
  thumbnailUrl: `https://example.test/${id}.jpg`,
  durationSec: null,
  sizeBytes: null,
});
const video = (
  id: string,
  durationSec: number | null = 30,
  sizeBytes: number | null = 8 * 1024 * 1024,
): InstagramPost => ({
  id,
  kind: 'VIDEO',
  caption: '영상 글',
  thumbnailUrl: `https://example.test/${id}.jpg`,
  durationSec,
  sizeBytes,
});

// 게시물 목록과 파일을 정해 둔 대로 돌려주는 손 구현. 어떤 토큰으로 불렸는지 적어 둔다.
class ScriptedInstagram extends InstagramPort {
  posts: InstagramPost[] = [];
  readonly tokens: (string | null)[] = [];
  readonly fetched: { postId: string; part: InstagramMediaPart }[] = [];
  failOn: string | null = null;
  photoType = 'image/jpeg';
  // 영상 본체(MEDIA)가 돌려주는 형식.
  videoType = 'video/mp4';

  // 토큰별로 정해 둔 팔로워 수. 값이 Error면 그 토큰의 계정은 가져오기에 실패한다.
  followersByToken = new Map<string, number | Error>();
  fetchFollowers(token: string): Promise<number> {
    const value = this.followersByToken.get(token);
    if (value instanceof Error) return Promise.reject(value);
    return Promise.resolve(value ?? 1);
  }
  // 정해 두면 목록·파일 읽기가 이 오류로 실패한다(실제 어댑터가 던지는 포트 오류 흉내).
  listError: Error | null = null;
  fetchError: Error | null = null;
  listPosts(token: string | null): Promise<InstagramPost[]> {
    this.tokens.push(token);
    if (this.listError) return Promise.reject(this.listError);
    return Promise.resolve(this.posts);
  }
  fetchMedia(
    token: string | null,
    postId: string,
    part: InstagramMediaPart = 'MEDIA',
  ) {
    this.fetched.push({ postId, part });
    if (this.fetchError) return Promise.reject(this.fetchError);
    if (postId === this.failOn) return Promise.reject(new Error('network'));
    const isVideoBody =
      part === 'MEDIA' &&
      this.posts.find((post) => post.id === postId)?.kind === 'VIDEO';
    return Promise.resolve({
      bytes: Buffer.from(`${postId}-${part}`),
      contentType: isVideoBody ? this.videoType : this.photoType,
    });
  }
}

async function errorOf(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    return error as AppError;
  }
  throw new Error('오류가 나야 해요.');
}

describe('InstagramService', () => {
  let repo: FakeInstagramRepository;
  let users: FakeUsers;
  let tokens: FakeTokens;
  let clock: FakeClock;
  let storage: FakeStoragePort;
  let featured: FakeFeaturedPosts;
  let service: InstagramService;

  function build(
    port: InstagramPort = new ScriptedInstagram(),
  ): InstagramService {
    return new InstagramService(
      repo,
      port,
      users,
      tokens as unknown as SnsConnectionsService,
      clock,
      storage,
      featured,
    );
  }

  beforeEach(() => {
    repo = new FakeInstagramRepository();
    users = new FakeUsers();
    tokens = new FakeTokens();
    clock = new FakeClock(T0);
    storage = new FakeStoragePort();
    featured = new FakeFeaturedPosts();
    service = build();
  });

  it('reads the connection from the mirror table', async () => {
    expect(await service.getConnection(CREATOR)).toBeNull();
    repo.seed(CREATOR, { handle: 'haru_cafe', followers: 2100 });
    expect(await service.getConnection(CREATOR)).toEqual({
      handle: 'haru_cafe',
      followers: 2100,
    });
  });

  it('throws NOT_FOUND from getMine before connecting', async () => {
    expect((await errorOf(service.getMine(CREATOR))).code).toBe('NOT_FOUND');
    repo.seed(CREATOR, { handle: 'haru_cafe', followers: 2100 });
    tokens.active.add(CREATOR);
    expect(await service.getMine(CREATOR)).toEqual({
      handle: 'haru_cafe',
      followers: 2100,
    });
  });

  it('throws NOT_FOUND from getMine while the instagram sns connection is not active, even with a mirror row', async () => {
    // 옮겨 온 옛 연결이나 토큰이 거절된 연결: 거울은 남지만 연결 화면이 "연동하기"를 보여야 다시 연결할 수 있다.
    repo.seed(CREATOR, { handle: 'haru_cafe', followers: 2100 });
    expect((await errorOf(service.getMine(CREATOR))).code).toBe('NOT_FOUND');
    // 다른 모듈이 읽는 거울 값은 그대로다(설정 카드·프로필 표시).
    expect(await service.getConnection(CREATOR)).toEqual({
      handle: 'haru_cafe',
      followers: 2100,
    });
  });

  it('allows only creators to read the connection', async () => {
    users.role = 'STORE';
    expect((await errorOf(service.getMine(CREATOR))).code).toBe('FORBIDDEN');
  });

  describe('instagram posts', () => {
    let port: ScriptedInstagram;

    beforeEach(() => {
      port = new ScriptedInstagram();
      port.posts = [photo('p1'), video('v1'), photo('p2'), video('v2')];
      service = build(port);
      repo.seed(CREATOR, { handle: 'haru_cafe' });
      tokens.byCreator.set(CREATOR, 'tok');
    });

    it('lists the posts of the connected account with the token from the sns connection', async () => {
      const posts = await service.listPosts(CREATOR);
      expect(posts.map((p) => p.id)).toEqual(['p1', 'v1', 'p2', 'v2']);
      expect(posts[1]).toEqual({
        id: 'v1',
        kind: 'VIDEO',
        caption: '영상 글',
        thumbnailUrl: 'https://example.test/v1.jpg',
        durationSec: 30,
        sizeBytes: 8 * 1024 * 1024,
      });
      expect(port.tokens).toEqual(['tok']);
      expect(tokens.asked).toEqual([CREATOR]);
    });

    it('returns 404 when the sns connection has no usable token, even with a mirror row', async () => {
      tokens.byCreator.delete(CREATOR);
      expect((await errorOf(service.listPosts(CREATOR))).code).toBe(
        'NOT_FOUND',
      );
      expect(port.tokens).toEqual([]);
    });

    it("copies a photo post into storage under the creator's folder", async () => {
      const [draft] = await service.importPosts(CREATOR, ['p1']);
      expect(draft).toMatchObject({
        source: 'INSTAGRAM',
        kind: 'PHOTO',
        thumbnailPath: null,
        caption: '사진 글',
        instagramMediaId: 'p1',
      });
      expect(draft.mediaPath).toMatch(
        new RegExp(`^featured-posts/${CREATOR}/[0-9a-f-]{36}\\.jpg$`),
      );
      expect(storage.uploaded).toHaveLength(1);
      expect(storage.uploaded[0]).toMatchObject({
        path: draft.mediaPath,
        contentType: 'image/jpeg',
      });
      expect(storage.uploaded[0].bytes.toString()).toBe('p1-MEDIA');
      expect(draft.photoUrl).toBe(storage.publicUrl(draft.mediaPath));
    });

    it('copies the instagram video file into the portfolio bucket', async () => {
      const [draft] = await service.importPosts(CREATOR, ['v1']);
      expect(draft).toMatchObject({
        source: 'INSTAGRAM',
        kind: 'VIDEO',
        caption: '영상 글',
        instagramMediaId: 'v1',
        durationSec: 30,
      });
      // 첫 화면 그림은 지금처럼 photos 버킷에 두고 mediaPath와 thumbnailPath가 그 그림을 가리킨다.
      expect(draft.mediaPath).toMatch(
        new RegExp(`^featured-posts/${CREATOR}/[0-9a-f-]{36}\\.jpg$`),
      );
      expect(draft.thumbnailPath).toBe(draft.mediaPath);
      expect(draft.videoPath).toMatch(
        new RegExp(`^featured-videos/${CREATOR}/[0-9a-f-]{36}\\.mp4$`),
      );
      expect(port.fetched).toEqual([
        { postId: 'v1', part: 'THUMBNAIL' },
        { postId: 'v1', part: 'MEDIA' },
      ]);
      expect(
        storage.uploaded.map((u) => [u.bucket, u.path, u.contentType]),
      ).toEqual([
        ['photos', draft.mediaPath, 'image/jpeg'],
        ['portfolio', draft.videoPath, 'video/mp4'],
      ]);
      expect(storage.uploaded[1].bytes.toString()).toBe('v1-MEDIA');
      expect(draft.photoUrl).toBe(storage.publicUrl(draft.mediaPath));
    });

    it('gives a photo draft no video path or duration', async () => {
      const [draft] = await service.importPosts(CREATOR, ['p1']);
      expect(draft.videoPath).toBeNull();
      expect(draft.durationSec).toBeNull();
    });

    it('refuses a video file that is not mp4 without uploading anything', async () => {
      port.videoType = 'video/quicktime';
      const error = await errorOf(service.importPosts(CREATOR, ['v1']));
      expect(error.code).toBe('CONFLICT');
      expect(storage.uploaded).toHaveLength(0);
    });

    it('fetches both parts of a video before uploading so a failed fetch leaves no file', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      port.failOn = 'v1';
      const error = await errorOf(service.importPosts(CREATOR, ['v1']));
      expect(error.code).toBe('INTERNAL');
      expect(storage.uploaded).toHaveLength(0);
      warn.mockRestore();
    });

    it('keeps the order of the picked posts', async () => {
      const drafts = await service.importPosts(CREATOR, ['v2', 'p2']);
      expect(drafts.map((d) => d.instagramMediaId)).toEqual(['v2', 'p2']);
    });

    it('cuts the caption to its first line of at most 40 characters', async () => {
      port.posts = [
        photo('long', `${'가'.repeat(50)}\n둘째 줄`),
        photo('blank', null),
        photo('lines', '\n  첫 줄이에요  \n둘째 줄'),
      ];
      const drafts = await service.importPosts(CREATOR, [
        'long',
        'blank',
        'lines',
      ]);
      expect(drafts.map((d) => d.caption)).toEqual([
        '가'.repeat(40),
        null,
        '첫 줄이에요',
      ]);
    });

    it.each([
      ['over 60 seconds', video('long', 61)],
      ['over 100MB', video('big', 30, 100 * 1024 * 1024 + 1)],
    ])('refuses a video %s without copying anything', async (_name, post) => {
      port.posts = [photo('p1'), post];
      const error = await errorOf(
        service.importPosts(CREATOR, ['p1', post.id]),
      );
      expect(error.code).toBe('CONFLICT');
      expect(error.message).toBe('60초가 넘는 영상은 가져올 수 없어요.');
      expect(storage.uploaded).toHaveLength(0);
      expect(port.fetched).toHaveLength(0);
    });

    it('accepts a video of exactly 60 seconds and 100MB', async () => {
      port.posts = [video('edge', 60, 100 * 1024 * 1024)];
      await expect(
        service.importPosts(CREATOR, ['edge']),
      ).resolves.toHaveLength(1);
    });

    it('returns 404 for a post id that is not in the connected account', async () => {
      const error = await errorOf(service.importPosts(CREATOR, ['p1', 'nope']));
      expect(error.code).toBe('NOT_FOUND');
      expect(storage.uploaded).toHaveLength(0);
    });

    it('returns 409 for a post that is already a featured post', async () => {
      featured.mediaIds = new Set(['p2']);
      const error = await errorOf(service.importPosts(CREATOR, ['p1', 'p2']));
      expect(error.code).toBe('CONFLICT');
      expect(storage.uploaded).toHaveLength(0);
    });

    it('refuses a post whose featured post is hidden before copying any file', async () => {
      featured.heldIds = new Set(['p2']);
      const error = await errorOf(service.importPosts(CREATOR, ['p1', 'p2']));
      expect(error.code).toBe('CONFLICT');
      expect(error.message).toBe('확인 중인 콘텐츠는 다시 올릴 수 없어요.');
      expect(storage.uploaded).toHaveLength(0);
      expect(port.fetched).toHaveLength(0);
    });

    it('refuses a file type that cannot be a featured post', async () => {
      port.photoType = 'image/webp';
      const error = await errorOf(service.importPosts(CREATOR, ['p1']));
      expect(error.code).toBe('CONFLICT');
      expect(storage.uploaded).toHaveLength(0);
    });

    it('fails the whole import when a later copy fails and leaves the earlier file as an orphan', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      port.failOn = 'p2';
      const error = await errorOf(service.importPosts(CREATOR, ['p1', 'p2']));
      expect(error.code).toBe('INTERNAL');
      expect(storage.uploaded).toHaveLength(1);
      warn.mockRestore();
    });

    describe('instagram failures', () => {
      const RECONNECT = '인스타그램 계정을 다시 연결해 주세요.';
      const PERSONAL =
        '개인 계정은 연동할 수 없어요. 인스타그램 앱에서 프로페셔널 계정으로 바꾼 뒤 다시 연동해 주세요.';
      const UNAVAILABLE =
        '지금은 게시물을 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요.';
      let warn: jest.SpyInstance;

      beforeEach(() => {
        warn = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
      });
      afterEach(() => warn.mockRestore());

      it('asks to reconnect and marks the connection when instagram rejects the token while listing or importing', async () => {
        port.listError = new SnsTokenExpiredError();
        for (const call of [
          () => service.listPosts(CREATOR),
          () => service.importPosts(CREATOR, ['p1']),
        ]) {
          const error = await errorOf(call());
          expect(error).toBeInstanceOf(AppError);
          expect(error.code).toBe('CONFLICT');
          expect(error.message).toBe(RECONNECT);
        }
        // 거절된 토큰 값을 넘겨, 그사이 갱신·재연결된 연결은 표시하지 않게 한다.
        expect(tokens.rejected).toEqual([
          { creatorId: CREATOR, token: 'tok' },
          { creatorId: CREATOR, token: 'tok' },
        ]);
      });

      it('asks to reconnect and marks the connection when instagram rejects the token while copying a file', async () => {
        port.fetchError = new SnsTokenExpiredError();
        const error = await errorOf(service.importPosts(CREATOR, ['p1']));
        expect(error.code).toBe('CONFLICT');
        expect(error.message).toBe(RECONNECT);
        expect(tokens.rejected).toEqual([{ creatorId: CREATOR, token: 'tok' }]);
        expect(storage.uploaded).toHaveLength(0);
      });

      it('answers a personal account with the personal account message', async () => {
        port.listError = new SnsPersonalAccountError();
        const error = await errorOf(service.listPosts(CREATOR));
        expect(error.code).toBe('CONFLICT');
        expect(error.message).toBe(PERSONAL);
        expect(tokens.rejected).toEqual([]);
      });

      it('answers rate limits and instagram failures with 503 and a fixed message', async () => {
        for (const failure of [
          new SnsRateLimitedError(60),
          new ExternalServiceError('instagram', 'REJECTED', 400),
          new ExternalServiceError('instagram', 'UNAVAILABLE'),
          new Error('network tok'),
        ]) {
          port.listError = failure;
          const error = await errorOf(service.listPosts(CREATOR));
          expect(error).toBeInstanceOf(AppError);
          expect(error.code).toBe('UNAVAILABLE');
          expect(error.message).toBe(UNAVAILABLE);
          const imported = await errorOf(service.importPosts(CREATOR, ['p1']));
          expect(imported.code).toBe('UNAVAILABLE');
        }
        expect(tokens.rejected).toEqual([]);
        // 로그에는 오류 종류만 남고 토큰은 남지 않는다.
        expect(JSON.stringify(warn.mock.calls)).not.toContain('network tok');
      });
    });

    it('does not list or import without a connection', async () => {
      tokens.byCreator.delete(CREATOR);
      repo.rows.delete(CREATOR);
      expect((await errorOf(service.listPosts(CREATOR))).code).toBe(
        'NOT_FOUND',
      );
      expect((await errorOf(service.importPosts(CREATOR, ['p1']))).code).toBe(
        'NOT_FOUND',
      );
      expect(storage.uploaded).toHaveLength(0);
    });

    it('allows only creators to list or import', async () => {
      users.role = 'STORE';
      expect((await errorOf(service.listPosts(CREATOR))).code).toBe(
        'FORBIDDEN',
      );
      expect((await errorOf(service.importPosts(CREATOR, ['p1']))).code).toBe(
        'FORBIDDEN',
      );
    });
  });
  describe('refreshStaleFollowers', () => {
    const HOUR = 60 * 60 * 1000;
    let port: ScriptedInstagram;
    let svc: InstagramService;

    // 크리에이터마다 거울 한 줄과 SNS 연결 토큰 'tok-<id>'를 정한다. token이 null이면 쓸 수 있는 연결이 없다.
    function connect(
      creatorId: string,
      refreshedAt: Date,
      options: { token?: string | null; followers?: number } = {},
    ) {
      const token =
        options.token === undefined ? `tok-${creatorId}` : options.token;
      repo.seed(creatorId, {
        followers: options.followers ?? 100,
        refreshedAt,
      });
      if (token !== null) tokens.byCreator.set(creatorId, token);
    }

    beforeEach(() => {
      port = new ScriptedInstagram();
      clock = new FakeClock(new Date(T0.getTime() + 100 * HOUR));
      svc = build(port);
    });

    it('refreshes followers older than 20 hours and skips fresh ones', async () => {
      const now = clock.now();
      connect('old', new Date(now.getTime() - 21 * HOUR));
      connect('fresh', new Date(now.getTime() - 19 * HOUR));
      port.followersByToken.set('tok-old', 555);
      port.followersByToken.set('tok-fresh', 999);

      await svc.refreshStaleFollowers();

      expect(repo.rows.get('old')!.followers).toBe(555);
      expect(repo.rows.get('old')!.refreshedAt).toEqual(now);
      expect(repo.rows.get('fresh')!.followers).toBe(100);
      expect(repo.followerUpdates.map((u) => u.id)).toEqual(['id-old']);
    });

    it('keeps the old value when one account fails and continues', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const stale = new Date(clock.now().getTime() - 30 * HOUR);
      connect('bad', stale);
      connect('good', stale);
      port.followersByToken.set('tok-bad', new Error('rate limited tok-bad'));
      port.followersByToken.set('tok-good', 777);

      await svc.refreshStaleFollowers();

      expect(repo.rows.get('bad')!.followers).toBe(100);
      expect(repo.rows.get('bad')!.refreshedAt).toEqual(stale);
      expect(repo.rows.get('good')!.followers).toBe(777);
      // 경고에는 연결 id만 남긴다(토큰·아이디·오류 본문은 남기지 않는다).
      const logged = JSON.stringify(warn.mock.calls);
      expect(logged).toContain('id-bad');
      expect(logged).not.toContain('tok-bad');
      expect(logged).not.toContain('h_bad');
      warn.mockRestore();
    });

    it('skips a mirror row without a usable sns connection and continues', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const stale = new Date(clock.now().getTime() - 30 * HOUR);
      connect('none', stale, { token: null });
      connect('good', stale);
      port.followersByToken.set('tok-good', 321);

      await svc.refreshStaleFollowers();

      expect(repo.rows.get('none')!.followers).toBe(100);
      expect(repo.rows.get('good')!.followers).toBe(321);
      expect(JSON.stringify(warn.mock.calls)).toContain('id-none');
      warn.mockRestore();
    });
  });
});
