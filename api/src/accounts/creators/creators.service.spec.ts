import { randomUUID } from 'node:crypto';
import { CreatorSeries, FeeBand, UserRole } from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';
import { UploadRateLimiter } from '../../core/uploads/upload-rate-limiter';
import { UploadsService } from '../../core/uploads/uploads.service';
import { PrinciplesService } from '../principles/principles.service';
import { UsersService } from '../users/users.service';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeWindowCounterStore } from '../../../test/support/fake-window-counter-store';
import { FakeChannelBindingsRepository } from '../../../test/support/fake-channel-bindings.repository';
import { FakeFeaturedPostsRepository } from '../../../test/support/fake-featured-posts.repository';
import { FakeStoragePort } from '../../../test/support/fake-storage.port';
import type { UpsertCreatorProfileDto } from './dto/upsert-creator-profile.dto';
import { CreatorsRepository } from './creators.repository';
import type {
  CreatorCardRow,
  CreatorProfileData,
  CreatorProfilePatch,
  CreatorSeriesData,
  CreatorProfileRow,
} from './creators.repository';
import { CreatorsService } from './creators.service';
import { FeaturedPostsService } from './featured-posts.service';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const PHOTO = `creators/${USER}/33333333-3333-4333-8333-333333333333.jpg`;

// 서비스 규칙만 보려고 메모리에 저장하는 손 구현.
class FakeCreatorsRepository extends CreatorsRepository {
  readonly rows = new Map<string, CreatorProfileRow>();
  // 연결 정보는 프로필 행 밖(instagram_connections)에 있어 따로 둔다.
  readonly connections = new Map<
    string,
    { handle: string; followers: number | null }
  >();

  constructor() {
    super(null as never);
  }

  // 프로필 행은 남았지만 계정(users.deleted_at)이 탈퇴한 사용자.
  readonly deletedAccounts = new Set<string>();

  findReachableByUserId(userId: string): Promise<CreatorProfileRow | null> {
    return this.deletedAccounts.has(userId)
      ? Promise.resolve(null)
      : this.findActiveByUserId(userId);
  }

  findActiveByUserId(userId: string): Promise<CreatorProfileRow | null> {
    const row = this.rows.get(userId);
    return Promise.resolve(
      row && !row.deletedAt
        ? { ...row, instagram: this.connections.get(userId) ?? null }
        : null,
    );
  }

  // 한 번의 읽기로 센다(목록이 줄마다 읽지 않는지 보려고).
  batchReads = 0;

  async findActiveByUserIds(userIds: string[]): Promise<CreatorProfileRow[]> {
    this.batchReads += 1;
    const rows = await Promise.all(
      userIds.map((id) => this.findActiveByUserId(id)),
    );
    return rows.flatMap((row) => (row ? [row] : []));
  }

  listForCards(ids?: string[]): Promise<CreatorCardRow[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter((r) => !r.deletedAt && (!ids || ids.includes(r.userId)))
        .map((row) => {
          const profile: Partial<CreatorProfileRow> = { ...row };
          delete profile.instagram;
          return { ...(profile as CreatorCardRow), joinedAt: row.createdAt };
        }),
    );
  }

  upsert(userId: string, data: CreatorProfileData): Promise<CreatorProfileRow> {
    const now = new Date();
    const before = this.rows.get(userId);
    const row: CreatorProfileRow = {
      id: before?.id ?? `id-${userId}`,
      userId,
      // 옛 카드 열은 저장 요청이 건드리지 않는다.
      cardHeadline: before?.cardHeadline ?? null,
      cardPhotoPath: before?.cardPhotoPath ?? null,
      // 꼬리표와 작업 재개일은 프로필 저장 요청이 건드리지 않는다.
      customTags: before?.customTags ?? [],
      availableFrom: before?.availableFrom ?? null,
      // 본인 확인 열은 저장 요청이 지우라고 할 때(data에 null로 올 때)만 바뀐다.
      naverBlogVerifyCode: before?.naverBlogVerifyCode ?? null,
      naverBlogVerifiedAt: before?.naverBlogVerifiedAt ?? null,
      ...data,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      instagram: null,
    };
    this.rows.set(userId, row);
    return this.findActiveByUserId(userId) as Promise<CreatorProfileRow>;
  }

  patch(
    userId: string,
    data: CreatorProfilePatch,
  ): Promise<CreatorProfileRow | null> {
    const before = this.rows.get(userId);
    if (!before || before.deletedAt) return Promise.resolve(null);
    this.rows.set(userId, { ...before, ...data });
    return this.findActiveByUserId(userId);
  }

  findConnectedHandle(userId: string): Promise<string | null> {
    return Promise.resolve(this.connections.get(userId)?.handle ?? null);
  }

  readonly series: CreatorSeries[] = [];

  listSeries(creatorId: string): Promise<CreatorSeries[]> {
    return Promise.resolve(
      this.series.filter((s) => s.creatorId === creatorId),
    );
  }

  findSeries(creatorId: string, id: string): Promise<CreatorSeries | null> {
    return Promise.resolve(
      this.series.find((s) => s.id === id && s.creatorId === creatorId) ?? null,
    );
  }

  createSeries(
    creatorId: string,
    data: CreatorSeriesData,
    max: number,
  ): Promise<CreatorSeries | null> {
    if (this.series.filter((s) => s.creatorId === creatorId).length >= max) {
      return Promise.resolve(null);
    }
    const now = new Date();
    const row: CreatorSeries = {
      id: randomUUID(),
      creatorId,
      ...data,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.series.push(row);
    return Promise.resolve(row);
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

// 협업 원칙은 서비스 규칙에 필요한 만큼만(읽기와 희망 보상대 바꾸기) 메모리에 둔다.
class FakePrinciplesService extends PrinciplesService {
  stored: Awaited<ReturnType<PrinciplesService['find']>> = null;

  constructor() {
    super(null as never, null as never);
  }

  find() {
    return Promise.resolve(this.stored);
  }

  updateFeeBand(_creatorId: string, band: FeeBand) {
    if (!this.stored) return Promise.reject(new Error('no principles'));
    this.stored = { ...this.stored, feeBand: band };
    return Promise.resolve(this.stored);
  }
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (e) {
    return (e as AppError).code;
  }
  return undefined;
}

describe('CreatorsService', () => {
  let repo: FakeCreatorsRepository;
  let users: FakeUsersService;
  let featuredRepo: FakeFeaturedPostsRepository;
  let featured: FeaturedPostsService;
  let storage: FakeStoragePort;
  let principles: FakePrinciplesService;
  let clock: FakeClock;
  let bindings: FakeChannelBindingsRepository;
  let service: CreatorsService;
  const input: UpsertCreatorProfileDto = {
    displayName: '민지',
    regionSido: '서울특별시',
  };

  beforeEach(() => {
    repo = new FakeCreatorsRepository();
    users = new FakeUsersService();
    storage = new FakeStoragePort();
    const uploads = new UploadsService(
      users,
      storage,
      new UploadRateLimiter(new FakeWindowCounterStore(), new FakeClock()),
    );
    featuredRepo = new FakeFeaturedPostsRepository();
    featured = new FeaturedPostsService(
      featuredRepo,
      users,
      uploads,
      storage,
      new FakeClock(),
    );
    principles = new FakePrinciplesService();
    clock = new FakeClock();
    bindings = new FakeChannelBindingsRepository();
    service = new CreatorsService(
      repo,
      users,
      uploads,
      storage,
      featured,
      principles,
      clock,
      bindings,
      featuredRepo,
    );
  });

  it('returns null for a missing profile and for a soft-deleted one', async () => {
    expect(await service.getSummary(USER)).toBeNull();
    await service.upsertMine(USER, input);
    repo.rows.set(USER, { ...repo.rows.get(USER)!, deletedAt: new Date() });
    expect(await service.getSummary(USER)).toBeNull();
  });

  it('still reads the summary of a creator whose account was deleted but hides them from the reachable read', async () => {
    await service.upsertMine(USER, input);
    expect(await service.getReachableSummary(USER)).toMatchObject({
      userId: USER,
    });

    repo.deletedAccounts.add(USER);
    // 상대 화면 읽기는 탈퇴한 사람도 그대로 읽고, 새 오퍼·입찰·하트의 받는 사람 확인만 null이다.
    expect(await service.getSummary(USER)).not.toBeNull();
    expect(await service.getReachableSummary(USER)).toBeNull();
  });

  it('reads many summaries in one read and leaves out missing and deleted profiles', async () => {
    const other = '44444444-4444-4444-8444-444444444444';
    const gone = '55555555-5555-4555-8555-555555555555';
    await service.upsertMine(USER, input);
    await service.upsertMine(other, { ...input, displayName: '하나' });
    await service.upsertMine(gone, { ...input, displayName: '지움' });
    repo.rows.set(gone, { ...repo.rows.get(gone)!, deletedAt: new Date() });

    const found = await service.getSummaries([USER, other, gone, 'nobody']);
    expect(repo.batchReads).toBe(1);
    expect([...found.keys()].sort()).toEqual([USER, other].sort());
    expect(found.get(other)?.displayName).toBe('하나');
    // 한 명씩 읽는 getSummary와 같은 모양이다.
    expect(found.get(USER)).toEqual(await service.getSummary(USER));
  });

  it('replaces the whole profile and turns missing or blank optionals into null', async () => {
    await service.upsertMine(USER, {
      ...input,
      contentFocus: '카페',
      instagramHandle: 'min.closet',
      regionSigungu: '마포구',
      photoPath: PHOTO,
    });
    const saved = await service.upsertMine(USER, {
      ...input,
      contentFocus: '   ',
      regionSigungu: '',
    });
    expect(saved).toEqual({
      userId: USER,
      displayName: '민지',
      contentFocus: null,
      instagramHandle: null,
      photoUrl: null,
      regionSido: '서울특별시',
      regionSigungu: null,
      nationwide: false,
      bio: null,
      naverBlogId: null,
      instagramConnected: false,
      followers: null,
      cardHeadline: null,
      cardPhotoUrl: null,
      customTags: [],
      principleTags: [],
      availableFrom: null,
      feeBand: null,
    });
  });

  it('saves a nationwide creator with no sido or sigungu', async () => {
    const saved = await service.upsertMine(USER, {
      displayName: '민지',
      nationwide: true,
    });
    expect(saved).toMatchObject({
      nationwide: true,
      regionSido: null,
      regionSigungu: null,
    });
    expect(repo.rows.get(USER)).toMatchObject({
      nationwide: true,
      regionSido: null,
      regionSigungu: null,
    });
    // 전국에서 시·도로 고쳐 저장하면 전국 표시가 꺼진다.
    const back = await service.upsertMine(USER, input);
    expect(back).toMatchObject({ nationwide: false, regionSido: '서울특별시' });
  });

  it('rejects sido together with nationwide', async () => {
    expect(
      await codeOf(service.upsertMine(USER, { ...input, nationwide: true })),
    ).toBe('VALIDATION_FAILED');
    expect(
      await codeOf(
        service.upsertMine(USER, {
          displayName: '민지',
          nationwide: true,
          regionSigungu: '성동구',
        }),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(repo.rows.size).toBe(0);
  });

  it('still requires sido when not nationwide', async () => {
    expect(
      await codeOf(service.upsertMine(USER, { displayName: '민지' })),
    ).toBe('VALIDATION_FAILED');
    expect(
      await codeOf(
        service.upsertMine(USER, { displayName: '민지', nationwide: false }),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(repo.rows.size).toBe(0);
  });

  it('stores the sigungu trimmed and blank as null', async () => {
    const trimmed = await service.upsertMine(USER, {
      ...input,
      regionSigungu: '  성동구  ',
    });
    expect(trimmed.regionSigungu).toBe('성동구');
    const blank = await service.upsertMine(USER, {
      ...input,
      regionSigungu: '   ',
    });
    expect(blank.regionSigungu).toBeNull();
  });

  it('returns nationwide bio and blog id in the profile model', async () => {
    const saved = await service.upsertMine(USER, {
      displayName: '민지',
      nationwide: true,
      bio: '  릴스 2년차예요  ',
      naverBlogId: ' Min_Closet ',
    });
    expect(saved).toMatchObject({
      nationwide: true,
      regionSido: null,
      bio: '릴스 2년차예요',
      naverBlogId: 'min_closet',
    });
    expect(await service.getMine(USER)).toMatchObject({
      nationwide: true,
      bio: '릴스 2년차예요',
      naverBlogId: 'min_closet',
    });
    // 빈 값은 null로 저장된다.
    const cleared = await service.upsertMine(USER, {
      ...input,
      bio: ' ',
      naverBlogId: '',
    });
    expect(cleared).toMatchObject({ bio: null, naverBlogId: null });
  });

  it('clears verification when the blog id changes', async () => {
    const verifiedAt = new Date('2026-11-26T03:00:00.000Z');
    const verify = (): void => {
      const row = repo.rows.get(USER)!;
      repo.rows.set(USER, {
        ...row,
        naverBlogVerifyCode: 'CORA-AB23CD',
        naverBlogVerifiedAt: verifiedAt,
      });
    };
    const verification = () => {
      const row = repo.rows.get(USER)!;
      return [row.naverBlogVerifyCode, row.naverBlogVerifiedAt];
    };
    await service.upsertMine(USER, { ...input, naverBlogId: 'min_closet' });
    verify();

    // 같은 아이디(대소문자·공백만 다른 것 포함)로 다시 저장하면 확인이 남는다.
    await service.upsertMine(USER, { ...input, naverBlogId: ' Min_Closet ' });
    expect(verification()).toEqual(['CORA-AB23CD', verifiedAt]);

    // 아이디가 바뀌면 둘 다 지운다.
    await service.upsertMine(USER, { ...input, naverBlogId: 'other_blog' });
    expect(verification()).toEqual([null, null]);

    // 아이디를 지워도(null) 둘 다 지운다.
    verify();
    await service.upsertMine(USER, { ...input, naverBlogId: '' });
    expect(verification()).toEqual([null, null]);
  });

  it('rejects a bio with a phone number or a bad blog id and saves nothing', async () => {
    expect(
      await codeOf(
        service.upsertMine(USER, { ...input, bio: '010-1234-5678' }),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      await codeOf(service.upsertMine(USER, { ...input, naverBlogId: 'a.b' })),
    ).toBe('VALIDATION_FAILED');
    expect(repo.rows.size).toBe(0);
  });

  it('trims text and strips one leading @ from the instagram handle', async () => {
    const saved = await service.upsertMine(USER, {
      ...input,
      displayName: '  민지  ',
      instagramHandle: ' @min.closet ',
    });
    expect(saved.displayName).toBe('민지');
    expect(saved.instagramHandle).toBe('min.closet');
  });

  it('builds the photo url from the stored path', async () => {
    const saved = await service.upsertMine(USER, {
      ...input,
      photoPath: PHOTO,
    });
    expect(saved.photoUrl).toBe(`https://fake-storage.test/public/${PHOTO}`);
    expect((await service.getSummary(USER))?.photoUrl).toBe(saved.photoUrl);
  });

  it('rejects a photo path under another user id and saves nothing', async () => {
    const path = PHOTO.replace(USER, OTHER);
    expect(
      await codeOf(service.upsertMine(USER, { ...input, photoPath: path })),
    ).toBe('FORBIDDEN');
    expect(repo.rows.size).toBe(0);
  });

  it('ignores the legacy card fields in the profile save', async () => {
    const saved = await service.upsertMine(USER, {
      ...input,
      cardHeadline: '  카페 릴스 전문 ',
      cardPhotoPath: `creator-cards/${USER}/44444444-4444-4444-8444-444444444444.jpg`,
    });
    expect(saved.cardHeadline).toBeNull();
    expect(saved.cardPhotoUrl).toBeNull();
    // 내 폴더가 아닌 경로가 와도 읽지 않으니 거절하지도 않는다.
    await expect(
      service.upsertMine(USER, { ...input, cardPhotoPath: PHOTO }),
    ).resolves.toBeDefined();
  });

  async function addPosts(userId: string, captions: string[]): Promise<void> {
    const items = [];
    for (const caption of captions) {
      const path = `featured-posts/${userId}/${randomUUID()}.jpg`;
      await storage.createUploadUrl(path);
      items.push({
        source: 'GALLERY' as const,
        kind: 'PHOTO' as const,
        mediaPath: path,
        caption,
      });
    }
    await featured.replaceMine(userId, items);
  }

  it('returns the first post as the card copy', async () => {
    await service.upsertMine(USER, { ...input, photoPath: PHOTO });
    await addPosts(USER, ['카페 릴스 전문', '두 번째']);
    const first = featuredRepo.rows.find((r) => r.position === 1)!;
    expect(await service.getCardCopy(USER)).toEqual({
      headline: '카페 릴스 전문',
      photoPath: first.mediaPath,
    });
    // 썸네일이 있으면 카드 사진은 썸네일이다.
    first.thumbnailPath = `featured-posts/${USER}/${randomUUID()}.jpg`;
    expect((await service.getCardCopy(USER))?.photoPath).toBe(
      first.thumbnailPath,
    );
    // 응답의 옛 이름 두 칸도 1번 게시물에서 채운다.
    const profile = await service.getMine(USER);
    expect(profile.cardHeadline).toBe('카페 릴스 전문');
    expect(profile.cardPhotoUrl).toBe(
      `https://fake-storage.test/public/${first.thumbnailPath}`,
    );
    expect(await service.getCardCopy(OTHER)).toBeNull();
  });

  it('falls back to the profile photo when there is no post', async () => {
    await service.upsertMine(USER, { ...input, photoPath: PHOTO });
    expect(await service.getCardCopy(USER)).toEqual({
      headline: null,
      photoPath: null,
    });
    const [card] = await service.findCardSources([USER]);
    expect(card.headline).toBeNull();
    expect(card.posts).toEqual([]);
    expect(card.photoUrl).toBe(`https://fake-storage.test/public/${PHOTO}`);

    await addPosts(USER, ['카페 릴스 전문']);
    const [withPost] = await service.findCardSources([USER]);
    expect(withPost.headline).toBe('카페 릴스 전문');
    expect(withPost.posts).toHaveLength(1);
    expect(withPost.photoUrl).toBe(withPost.posts[0].photoUrl);
  });

  it('shows only the first three posts on cards for a creator who still has four', async () => {
    await service.upsertMine(USER, { ...input, photoPath: PHOTO });
    // 한도가 줄기 전에 네 개를 저장한 사람: 4번째 행은 남아 있지만 카드 재료에는 나가지 않는다.
    for (let position = 1; position <= 4; position += 1) {
      featuredRepo.rows.push({
        id: randomUUID(),
        creatorId: USER,
        position,
        source: 'GALLERY',
        kind: 'PHOTO',
        mediaPath: `featured-posts/${USER}/${position}.jpg`,
        thumbnailPath: null,
        videoPath: null,
        durationSec: null,
        hiddenAt: null,
        caption: `게시물 ${position}`,
        instagramMediaId: null,
        sourceUrl: null,
        createdAt: new Date(),
        deletedAt: null,
      });
    }
    const [card] = await service.findCardSources([USER]);
    expect(card.posts.map((p) => p.position)).toEqual([1, 2, 3]);
    expect(card.headline).toBe('게시물 1');
  });

  it('gives the public profile source with followers, bio, blog id and at most three posts', async () => {
    // 연결한 계정이 있으면 프로필 저장이 그 아이디를 따른다.
    repo.connections.set(USER, { handle: 'haru', followers: 2100 });
    await service.upsertMine(USER, {
      ...input,
      photoPath: PHOTO,
      contentFocus: '맛집 릴스',
      bio: '성수동 맛집을 찍어요.',
      naverBlogId: 'min_closet',
    });
    for (let position = 1; position <= 4; position += 1) {
      featuredRepo.rows.push({
        id: randomUUID(),
        creatorId: USER,
        position,
        source: 'GALLERY',
        kind: 'PHOTO',
        mediaPath: `featured-posts/${USER}/${position}.jpg`,
        thumbnailPath: null,
        videoPath: null,
        durationSec: null,
        hiddenAt: null,
        caption: `게시물 ${position}`,
        instagramMediaId: null,
        sourceUrl: null,
        createdAt: new Date(),
        deletedAt: null,
      });
    }

    const source = await service.getPublicProfile(USER);

    expect(source).toMatchObject({
      userId: USER,
      displayName: '민지',
      photoUrl: `https://fake-storage.test/public/${PHOTO}`,
      instagramHandle: 'haru',
      followers: 2100,
      contentFocus: '맛집 릴스',
      nationwide: false,
      regionSido: '서울특별시',
      bio: '성수동 맛집을 찍어요.',
      blogUrl: 'https://m.blog.naver.com/min_closet',
    });
    expect(source?.posts.map((p) => p.position)).toEqual([1, 2, 3]);
  });

  it('gives no public profile source for a missing or deleted profile', async () => {
    expect(await service.getPublicProfile(USER)).toBeNull();
    await service.upsertMine(USER, input);
    repo.rows.set(USER, { ...repo.rows.get(USER)!, deletedAt: new Date() });
    expect(await service.getPublicProfile(USER)).toBeNull();
  });

  it('requires the CREATOR role for reading and writing', async () => {
    users.role = 'STORE';
    expect(await codeOf(service.getMine(USER))).toBe('FORBIDDEN');
    expect(await codeOf(service.upsertMine(USER, input))).toBe('FORBIDDEN');
    users.role = null;
    expect(await codeOf(service.upsertMine(USER, input))).toBe('FORBIDDEN');
    expect(repo.rows.size).toBe(0);
  });

  it('throws NOT_FOUND from getMine before a profile exists', async () => {
    expect(await codeOf(service.getMine(USER))).toBe('NOT_FOUND');
  });

  it('exposes only summary fields from getSummary', async () => {
    await service.upsertMine(USER, { ...input, instagramHandle: 'min' });
    expect(Object.keys((await service.getSummary(USER))!).sort()).toEqual([
      'contentFocus',
      'displayName',
      'followers',
      'instagramConnected',
      'nationwide',
      'photoUrl',
      'regionSido',
      'regionSigungu',
      'userId',
    ]);
  });

  it('shows the connection and followers in the summary and the profile', async () => {
    await service.upsertMine(USER, input);
    expect(await service.getSummary(USER)).toMatchObject({
      instagramConnected: false,
      followers: null,
    });
    repo.connections.set(USER, { handle: 'haru', followers: 2100 });
    expect(await service.getSummary(USER)).toMatchObject({
      instagramConnected: true,
      followers: 2100,
    });
    // 연결한 크리에이터가 프로필을 고쳐도 연결 표시는 그대로다.
    expect(await service.upsertMine(USER, input)).toMatchObject({
      instagramConnected: true,
      followers: 2100,
    });
    repo.connections.set(USER, { handle: 'haru', followers: null });
    expect(await service.getMine(USER)).toMatchObject({
      instagramConnected: true,
      followers: null,
    });
  });

  it('keeps the connected handle on every profile save, whatever the input says', async () => {
    repo.connections.set(USER, { handle: 'haru', followers: 2100 });
    // 연결을 먼저 하고 프로필을 처음 만들 때도 연결된 아이디가 들어간다.
    const created = await service.upsertMine(USER, {
      ...input,
      instagramHandle: 'typed',
    });
    expect(created.instagramHandle).toBe('haru');
    // 전체 교체(PUT)에서 아이디를 빼도, 다른 아이디를 적어도 그대로다.
    expect((await service.upsertMine(USER, input)).instagramHandle).toBe(
      'haru',
    );
    expect(
      (await service.upsertMine(USER, { ...input, instagramHandle: '@other' }))
        .instagramHandle,
    ).toBe('haru');
  });

  it('uses the typed handle when nothing is connected', async () => {
    const saved = await service.upsertMine(USER, {
      ...input,
      instagramHandle: 'typed',
    });
    expect(saved.instagramHandle).toBe('typed');
  });

  it('requireProfile returns the profile or throws CONFLICT', async () => {
    let error: AppError | undefined;
    try {
      await service.requireProfile(USER);
    } catch (e) {
      error = e as AppError;
    }
    expect(error?.code).toBe('CONFLICT');
    expect(error?.message).toBe('크리에이터 프로필을 먼저 만들어 주세요.');
    await service.upsertMine(USER, input);
    expect((await service.requireProfile(USER)).displayName).toBe('민지');
  });

  describe('series', () => {
    it('turns a blank note into null and trims the name', async () => {
      const created = await service.createMySeries(USER, {
        name: '  오늘의 한 컵  ',
        format: 'REELS',
        note: '   ',
      });
      expect(created).toMatchObject({
        name: '오늘의 한 컵',
        format: 'REELS',
        note: null,
      });
    });

    it('refuses a sixth series but lets another creator make their own', async () => {
      for (let i = 0; i < 5; i += 1) {
        await service.createMySeries(USER, {
          name: `시리즈 ${i}`,
          format: 'REELS',
        });
      }
      expect(
        await codeOf(
          service.createMySeries(USER, { name: '여섯째', format: 'REELS' }),
        ),
      ).toBe('CONFLICT');
      await service.createMySeries(OTHER, {
        name: '다른 사람',
        format: 'BLOG',
      });
      expect(await service.listMySeries(USER)).toHaveLength(5);
    });

    it('finds only my own series and treats a malformed id as missing', async () => {
      const mine = await service.createMySeries(USER, {
        name: '내 것',
        format: 'REELS',
      });
      expect((await service.requireMySeries(USER, mine.id)).name).toBe('내 것');
      expect(await codeOf(service.requireMySeries(OTHER, mine.id))).toBe(
        'NOT_FOUND',
      );
      expect(await codeOf(service.requireMySeries(USER, 'not-a-uuid'))).toBe(
        'NOT_FOUND',
      );
    });

    it('only lets a creator account use series', async () => {
      users.role = 'STORE';
      expect(await codeOf(service.listMySeries(USER))).toBe('FORBIDDEN');
    });
  });

  describe('patchMine', () => {
    const stored = {
      fields: ['FOOD_CAFE' as const],
      blockedIndustries: [],
      faceOk: true,
      scriptOk: true,
      honestReview: false,
      feeBand: 'W200K' as const,
      trialDays: 'D7' as const,
    };

    it('changes only the sent fields and builds the profile tags from the principles', async () => {
      await service.upsertMine(USER, { ...input, bio: '카페를 찍어요.' });
      principles.stored = stored;

      const patched = await service.patchMine(USER, {
        customTags: ['#데일리룩', ' 데일리룩 '],
      });

      expect(patched).toMatchObject({
        displayName: '민지',
        bio: '카페를 찍어요.',
        customTags: ['데일리룩'],
        principleTags: ['맛집'],
        feeBand: 'W200K',
      });
    });

    it('turns null into a cleared bio and a cleared date but leaves an unsent field alone', async () => {
      await service.upsertMine(USER, { ...input, bio: '카페를 찍어요.' });
      await service.patchMine(USER, { availableFrom: '2026-11-20' });

      const cleared = await service.patchMine(USER, { bio: null });
      expect(cleared).toMatchObject({ bio: null, availableFrom: '2026-11-20' });
      const both = await service.patchMine(USER, { availableFrom: null });
      expect(both.availableFrom).toBeNull();
    });

    it('reads the available-from date against the Korean calendar day', async () => {
      await service.upsertMine(USER, input);
      // UTC로는 11월 10일 16시지만 한국은 11월 11일 01시다: 11일은 오늘이다.
      clock.set(new Date('2026-11-10T16:00:00.000Z'));

      expect(
        (await service.patchMine(USER, { availableFrom: '2026-11-11' }))
          .availableFrom,
      ).toBe('2026-11-11');
      expect(
        await codeOf(service.patchMine(USER, { availableFrom: '2026-11-10' })),
      ).toBe('VALIDATION_FAILED');
    });

    it('saves nothing when the fee band is sent without principles', async () => {
      await service.upsertMine(USER, { ...input, bio: '그대로' });

      expect(
        await codeOf(
          service.patchMine(USER, { bio: '바뀜', feeBand: 'W300K' }),
        ),
      ).toBe('CONFLICT');
      expect(repo.rows.get(USER)?.bio).toBe('그대로');
    });

    it('saves nothing when one field is invalid', async () => {
      await service.upsertMine(USER, { ...input, bio: '그대로' });

      expect(
        await codeOf(
          service.patchMine(USER, { bio: '바뀜', customTags: ['a b'] }),
        ),
      ).toBe('VALIDATION_FAILED');
      expect(repo.rows.get(USER)?.bio).toBe('그대로');
    });

    it('writes the fee band through the principles', async () => {
      await service.upsertMine(USER, input);
      principles.stored = stored;

      const patched = await service.patchMine(USER, { feeBand: 'W500K_PLUS' });

      expect(patched.feeBand).toBe('W500K_PLUS');
      expect(principles.stored?.feeBand).toBe('W500K_PLUS');
    });

    it('rejects a photo path of another user', async () => {
      await service.upsertMine(USER, input);

      expect(
        await codeOf(
          service.patchMine(USER, { photoPath: PHOTO.replace(USER, OTHER) }),
        ),
      ).toBe('FORBIDDEN');
    });

    it('refuses a store account and a creator without a profile', async () => {
      expect(await codeOf(service.patchMine(USER, { bio: '소개' }))).toBe(
        'CONFLICT',
      );
      users.role = 'STORE';
      expect(await codeOf(service.patchMine(USER, { bio: '소개' }))).toBe(
        'FORBIDDEN',
      );
    });
  });
});

describe('CreatorsService channel bindings', () => {
  const CHANNEL = 'UC_channel_aaaa';
  let bindings: FakeChannelBindingsRepository;
  let featuredRepo: FakeFeaturedPostsRepository;
  let clock: FakeClock;
  let service: CreatorsService;

  beforeEach(() => {
    bindings = new FakeChannelBindingsRepository();
    featuredRepo = new FakeFeaturedPostsRepository();
    clock = new FakeClock();
    service = new CreatorsService(
      new FakeCreatorsRepository(),
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      clock,
      bindings,
      featuredRepo,
    );
  });

  it('binds the first channel a creator submits', async () => {
    expect(await service.bindOrMatchChannel(USER, 'YOUTUBE', CHANNEL)).toBe(
      'BOUND',
    );
    expect(bindings.rows).toHaveLength(1);
  });

  it('matches the same channel on the next submission without a new row', async () => {
    await service.bindOrMatchChannel(USER, 'YOUTUBE', CHANNEL);
    expect(await service.bindOrMatchChannel(USER, 'YOUTUBE', CHANNEL)).toBe(
      'MATCHED',
    );
    expect(bindings.rows).toHaveLength(1);
  });

  it('reports MISMATCH for another channel when the creator already has one', async () => {
    await service.bindOrMatchChannel(USER, 'YOUTUBE', CHANNEL);
    expect(await service.bindOrMatchChannel(USER, 'YOUTUBE', 'UC_other')).toBe(
      'MISMATCH',
    );
    expect(bindings.rows).toHaveLength(1);
  });

  it('reports TAKEN when another creator already uses the channel', async () => {
    await service.bindOrMatchChannel(OTHER, 'YOUTUBE', CHANNEL);
    expect(await service.bindOrMatchChannel(USER, 'YOUTUBE', CHANNEL)).toBe(
      'TAKEN',
    );
    expect(bindings.rows).toHaveLength(1);
  });

  it('decides again from the winner when a concurrent first submission wins the same channel', async () => {
    bindings.beforeCreate = () => bindings.add(OTHER, 'YOUTUBE', CHANNEL);
    expect(await service.bindOrMatchChannel(USER, 'YOUTUBE', CHANNEL)).toBe(
      'TAKEN',
    );
  });

  it('matches when the concurrent winner is the same creator with the same channel', async () => {
    bindings.beforeCreate = () => bindings.add(USER, 'YOUTUBE', CHANNEL);
    expect(await service.bindOrMatchChannel(USER, 'YOUTUBE', CHANNEL)).toBe(
      'MATCHED',
    );
  });

  it('reports MISMATCH when the concurrent winner is the same creator with another channel', async () => {
    bindings.beforeCreate = () => bindings.add(USER, 'YOUTUBE', 'UC_other');
    expect(await service.bindOrMatchChannel(USER, 'YOUTUBE', CHANNEL)).toBe(
      'MISMATCH',
    );
  });

  it('unbinds the channel and lets the creator or anyone else bind again', async () => {
    await service.bindOrMatchChannel(USER, 'YOUTUBE', CHANNEL);
    expect(await service.unbindChannel(USER, 'YOUTUBE')).toBe(true);
    expect(await service.unbindChannel(USER, 'YOUTUBE')).toBe(false);
    expect(await service.bindOrMatchChannel(OTHER, 'YOUTUBE', CHANNEL)).toBe(
      'BOUND',
    );
  });

  it('wraps the verified naver blog id lookup', async () => {
    expect(await service.verifiedNaverBlogId(USER)).toBeNull();
    featuredRepo.verifiedBlogIds.set(USER, 'haru');
    expect(await service.verifiedNaverBlogId(USER)).toBe('haru');
  });
});
