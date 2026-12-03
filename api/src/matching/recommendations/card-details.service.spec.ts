import { Store } from '@prisma/client';
import { FakeVisibility } from '../../../test/support/fake-visibility';
import { AppError } from '../../core/common/errors/app-error';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { CreatorPublicSource } from '../../accounts/creators/dto/creator-public-source';
import { FeaturedPostModel } from '../../accounts/creators/dto/featured-post.model';
import { PrinciplesModel } from '../../accounts/principles/dto/principles.model';
import { PrinciplesService } from '../../accounts/principles/principles.service';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { CardDetailsService } from './card-details.service';

const OWNER = '00000000-0000-4000-8000-000000000001';
const CREATOR = '00000000-0000-4000-8000-000000000002';

const store = { id: 's1', ownerId: OWNER, industry: 'FOOD_CAFE' } as Store;

function post(position: number): FeaturedPostModel {
  return {
    id: `post-${position}`,
    position,
    source: 'GALLERY',
    kind: 'PHOTO',
    photoUrl: `https://cdn.test/${position}.jpg`,
    mediaUrl: `https://cdn.test/${position}.jpg`,
    videoUrl: null,
    durationSec: null,
    caption: `한 줄 ${position}`,
    instagramMediaId: null,
    hidden: false,
    underReview: false,
  };
}

function source(over: Partial<CreatorPublicSource> = {}): CreatorPublicSource {
  return {
    userId: CREATOR,
    displayName: '모카',
    photoUrl: 'https://cdn.test/profile.jpg',
    instagramHandle: 'moca',
    followers: 1200,
    contentFocus: '맛집 릴스',
    nationwide: false,
    regionSido: '서울특별시',
    regionSigungu: '성동구',
    customTags: [],
    bio: '성수동 맛집을 찍어요.',
    blogUrl: 'https://m.blog.naver.com/moca_blog',
    posts: [post(1), post(2), post(3)],
    ...over,
  };
}

const principles = {
  faceOk: false,
  scriptOk: true,
  honestReview: true,
  fields: ['FOOD_CAFE'],
} as unknown as PrinciplesModel;

interface World {
  service: CardDetailsService;
  visibility: FakeVisibility;
  role: { current: string | null };
  profiles: Map<string, CreatorPublicSource>;
  principles: Map<string, PrinciplesModel>;
}

function world(): World {
  const visibility = new FakeVisibility();
  const role: { current: string | null } = { current: 'STORE' };
  const profiles = new Map<string, CreatorPublicSource>([[CREATOR, source()]]);
  const found = new Map<string, PrinciplesModel>([[CREATOR, principles]]);
  const users = {
    getRole: () => Promise.resolve(role.current),
  } as unknown as UsersService;
  const stores = {
    requireMyStore: () => Promise.resolve(store),
  } as unknown as StoresService;
  const creators = {
    getPublicProfile: (id: string) => Promise.resolve(profiles.get(id) ?? null),
  } as unknown as CreatorsService;
  const principleService = {
    find: (id: string) => Promise.resolve(found.get(id) ?? null),
  } as unknown as PrinciplesService;
  const service = new CardDetailsService(
    users,
    stores,
    creators,
    principleService,
    visibility,
  );
  return { service, visibility, role, profiles, principles: found };
}

const PERFORMANCE_WORDS = [
  'collaboration',
  'view',
  'settle',
  'like',
  'earn',
  'best',
];

describe('CardDetailsService.getCreatorProfile', () => {
  it('returns the public profile for a store owner', async () => {
    const w = world();

    const profile = await w.service.getCreatorProfile(OWNER, CREATOR);

    expect(profile).toEqual({
      creatorId: CREATOR,
      displayName: '모카',
      photoUrl: 'https://cdn.test/profile.jpg',
      instagramHandle: 'moca',
      followers: 1200,
      contentFocus: '맛집 릴스',
      nationwide: false,
      regionSido: '서울특별시',
      regionSigungu: '성동구',
      tags: ['맛집', '얼굴출연없음', '솔직후기'],
      bio: '성수동 맛집을 찍어요.',
      blogUrl: 'https://m.blog.naver.com/moca_blog',
      posts: [post(1), post(2), post(3)],
    });
  });

  it('puts custom tags before principle tags on the profile', async () => {
    const w = world();
    w.profiles.set(CREATOR, source({ customTags: ['데일리룩'] }));

    const profile = await w.service.getCreatorProfile(OWNER, CREATOR);

    expect(profile.tags).toEqual([
      '데일리룩',
      '맛집',
      '얼굴출연없음',
      '솔직후기',
    ]);
  });

  it('shows only custom tags when the creator has no principles', async () => {
    const w = world();
    w.profiles.set(CREATOR, source({ customTags: ['데일리룩'] }));
    w.principles.clear();

    const profile = await w.service.getCreatorProfile(OWNER, CREATOR);

    expect(profile.tags).toEqual(['데일리룩']);
  });

  it('has no performance fields in the response', async () => {
    const w = world();

    const profile = await w.service.getCreatorProfile(OWNER, CREATOR);

    // 키 목록을 못 박는다: 집계값은 크리에이터 동의 규칙이 먼저라 새 키가 몰래 늘면 여기서 걸린다.
    expect(Object.keys(profile).sort()).toEqual(
      [
        'bio',
        'blogUrl',
        'contentFocus',
        'creatorId',
        'displayName',
        'followers',
        'instagramHandle',
        'nationwide',
        'photoUrl',
        'posts',
        'regionSido',
        'regionSigungu',
        'tags',
      ].sort(),
    );
    for (const key of Object.keys(profile)) {
      for (const word of PERFORMANCE_WORDS) {
        expect(key.toLowerCase()).not.toContain(word);
      }
    }
  });

  it('shows a creator without principles to a store owner with empty tags', async () => {
    const w = world();
    w.principles.clear();

    const profile = await w.service.getCreatorProfile(OWNER, CREATOR);

    expect(profile.tags).toEqual([]);
    expect(profile.displayName).toBe('모카');
  });

  it('builds blogUrl from the blog id and leaves it null without one', async () => {
    const w = world();
    expect((await w.service.getCreatorProfile(OWNER, CREATOR)).blogUrl).toBe(
      'https://m.blog.naver.com/moca_blog',
    );

    w.profiles.set(CREATOR, source({ blogUrl: null, bio: null }));
    const bare = await w.service.getCreatorProfile(OWNER, CREATOR);

    expect(bare.blogUrl).toBeNull();
    expect(bare.bio).toBeNull();
  });

  it('shows a nationwide creator with no region', async () => {
    const w = world();
    w.profiles.set(
      CREATOR,
      source({ nationwide: true, regionSido: null, regionSigungu: null }),
    );

    const profile = await w.service.getCreatorProfile(OWNER, CREATOR);

    expect(profile).toMatchObject({
      nationwide: true,
      regionSido: null,
      regionSigungu: null,
    });
  });

  it('returns 403 for brand and creator roles', async () => {
    const w = world();
    for (const role of ['BRAND', 'CREATOR', null]) {
      w.role.current = role;
      await expect(
        w.service.getCreatorProfile(OWNER, CREATOR),
      ).rejects.toMatchObject({
        code: 'FORBIDDEN',
        message: '광고주 계정만 볼 수 있어요.',
      });
    }
  });

  it('returns 404 for a creator who avoids the store industry', async () => {
    const w = world();
    w.visibility.hiddenCreators.add(CREATOR);

    await expect(
      w.service.getCreatorProfile(OWNER, CREATOR),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: '크리에이터를 찾을 수 없어요.',
    });
  });

  it('returns 404 when the creator has no profile or the id is not a uuid', async () => {
    const w = world();

    await expect(
      w.service.getCreatorProfile(
        OWNER,
        '00000000-0000-4000-8000-0000000000ff',
      ),
    ).rejects.toBeInstanceOf(AppError);
    await expect(
      w.service.getCreatorProfile(OWNER, 'not-a-uuid'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('ignores my pass decision', async () => {
    // 프로필 조회는 내 결정(넘김 등)을 읽지 않는다(설계 Ruling 18): 서비스가 결정 저장소를 받지 않는다.
    const w = world();

    await expect(
      w.service.getCreatorProfile(OWNER, CREATOR),
    ).resolves.toMatchObject({ creatorId: CREATOR });
  });
});
