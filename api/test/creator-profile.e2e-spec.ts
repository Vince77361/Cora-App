import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { IndustryCategory, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { USER_A } from './support/fake-token-verifier';

// user-a는 사장님이다. 크리에이터는 DB에 바로 만든다.
const authA = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
const SEOUL = '서울특별시';
const KEYS = [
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
].sort();

interface Profile {
  creatorId: string;
  displayName: string;
  photoUrl: string | null;
  instagramHandle: string | null;
  followers: number | null;
  contentFocus: string | null;
  nationwide: boolean;
  regionSido: string | null;
  regionSigungu: string | null;
  tags: string[];
  bio: string | null;
  blogUrl: string | null;
  posts: { position: number; hidden: boolean }[];
}

describe('creator public profile (사장님이 보는 프로필)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;

  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;
  const open = (id: string, auth = authA) =>
    request(server).get(`/creators/${id}/profile`).set(auth);

  // user-a를 사장님으로 만들고 공개된 가게를 DB에 만든다.
  async function makeStore(
    industry: IndustryCategory = 'FOOD_CAFE',
  ): Promise<void> {
    await request(server)
      .patch('/me/role')
      .set(authA)
      .send({ role: 'STORE' })
      .expect(200);
    await prisma.store.create({
      data: {
        ownerId: USER_A,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '한그릇 라멘',
        industry,
        regionSido: SEOUL,
        regionSigungu: '마포구',
        defaultFormat: 'REELS',
        publishedAt: new Date('2026-11-01T00:00:00Z'),
      },
    });
  }

  async function seedCreator(
    o: {
      blocked?: IndustryCategory[];
      principles?: boolean;
      posts?: number;
      nationwide?: boolean;
      bio?: string | null;
      naverBlogId?: string | null;
      followers?: number;
      customTags?: string[];
    } = {},
  ): Promise<string> {
    const userId = randomUUID();
    await prisma.user.create({ data: { id: userId, role: 'CREATOR' } });
    await prisma.creatorProfile.create({
      data: {
        userId,
        displayName: '모카',
        contentFocus: '맛집 릴스',
        instagramHandle: 'moca_reels',
        nationwide: o.nationwide ?? false,
        regionSido: o.nationwide ? null : SEOUL,
        regionSigungu: o.nationwide ? null : '성동구',
        bio: o.bio === undefined ? '성수동 맛집을 찍어요.' : o.bio,
        naverBlogId: o.naverBlogId === undefined ? 'moca_blog' : o.naverBlogId,
        customTags: o.customTags ?? [],
      },
    });
    for (let position = 1; position <= (o.posts ?? 2); position += 1) {
      await prisma.featuredPost.create({
        data: {
          creatorId: userId,
          position,
          source: 'GALLERY',
          kind: 'PHOTO',
          mediaPath: `featured-posts/${userId}/${position}.jpg`,
          caption: `게시물 ${position}`,
        },
      });
    }
    if (o.followers !== undefined) {
      await prisma.instagramConnection.create({
        data: {
          creatorId: userId,
          handle: 'moca_reels',
          followers: o.followers,
          refreshedAt: new Date('2026-11-01T00:00:00Z'),
        },
      });
    }
    if (o.principles !== false) {
      await prisma.creatorPrinciples.create({
        data: {
          creatorId: userId,
          fields: [],
          blockedIndustries: o.blocked ?? [],
          faceOk: false,
          scriptOk: true,
          honestReview: true,
          feeBand: 'W300K',
          trialDays: 'D7',
        },
      });
    }
    return userId;
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token', async () => {
    await request(server).get(`/creators/${randomUUID()}/profile`).expect(401);
  });

  it('returns the public profile for a store owner', async () => {
    await makeStore();
    const creator = await seedCreator({ followers: 2100 });

    const res = await open(creator).expect(200);

    expect(res.body).toMatchObject({
      creatorId: creator,
      displayName: '모카',
      instagramHandle: 'moca_reels',
      followers: 2100,
      contentFocus: '맛집 릴스',
      nationwide: false,
      regionSido: SEOUL,
      regionSigungu: '성동구',
      tags: ['얼굴출연없음', '솔직후기'],
      bio: '성수동 맛집을 찍어요.',
      blogUrl: 'https://m.blog.naver.com/moca_blog',
    });
    const body = res.body as Profile;
    expect(body.photoUrl).toBeNull();
    expect(body.posts.map((p) => p.position)).toEqual([1, 2]);
  });

  it('shows the same tags on the public creator profile', async () => {
    await makeStore();
    const creator = await seedCreator({ customTags: ['데일리룩'] });

    const res = await open(creator).expect(200);

    expect((res.body as Profile).tags).toEqual([
      '데일리룩',
      '얼굴출연없음',
      '솔직후기',
    ]);
  });

  it('has no performance fields in the response', async () => {
    await makeStore();
    const creator = await seedCreator();

    const res = await open(creator).expect(200);

    expect(Object.keys(res.body as object).sort()).toEqual(KEYS);
  });

  it('shows a creator without principles to a store owner with empty tags', async () => {
    await makeStore();
    const creator = await seedCreator({ principles: false });

    const res = await open(creator).expect(200);

    expect((res.body as Profile).tags).toEqual([]);
  });

  it('builds blogUrl from the blog id and leaves it null without one', async () => {
    await makeStore();
    const withBlog = await seedCreator({ naverBlogId: 'my-blog_1' });
    const without = await seedCreator({ naverBlogId: null, bio: null });

    expect(((await open(withBlog)).body as Profile).blogUrl).toBe(
      'https://m.blog.naver.com/my-blog_1',
    );
    const bare = (await open(without).expect(200)).body as Profile;
    expect(bare.blogUrl).toBeNull();
    expect(bare.bio).toBeNull();
  });

  it('limits posts to three for a creator who still has four', async () => {
    await makeStore();
    const creator = await seedCreator({ posts: 4 });

    const res = await open(creator).expect(200);

    const posts = (res.body as Profile).posts;
    expect(posts.map((p) => p.position)).toEqual([1, 2, 3]);
    expect(posts.every((p) => !p.hidden)).toBe(true);
  });

  it('shows a nationwide creator with no region', async () => {
    await makeStore();
    const creator = await seedCreator({ nationwide: true });

    const res = await open(creator).expect(200);

    expect(res.body).toMatchObject({
      nationwide: true,
      regionSido: null,
      regionSigungu: null,
    });
  });

  it('ignores my pass decision', async () => {
    await makeStore();
    const creator = await seedCreator();
    await prisma.swipeDecision.create({
      data: {
        actorId: USER_A,
        targetKind: 'CREATOR',
        targetId: creator,
        campaignId: null,
        decision: 'PASS',
      },
    });

    await open(creator).expect(200);
    // 프로필을 열어도 내 결정은 그대로다(읽기만 한다).
    expect(await prisma.swipeDecision.count()).toBe(1);
  });

  it('returns 404 for a creator who avoids the store industry', async () => {
    await makeStore('ALCOHOL');
    const creator = await seedCreator({ blocked: ['ALCOHOL'] });

    const res = await open(creator).expect(404);

    expect(codeOf(res)).toBe('NOT_FOUND');
    expect(messageOf(res)).toBe('크리에이터를 찾을 수 없어요.');
  });

  it('returns 404 when blocked either way', async () => {
    await makeStore();
    const blockedByMe = await seedCreator();
    const blockedMe = await seedCreator();
    await prisma.block.createMany({
      data: [
        { blockerId: USER_A, blockedId: blockedByMe },
        { blockerId: blockedMe, blockedId: USER_A },
      ],
    });

    await open(blockedByMe).expect(404);
    await open(blockedMe).expect(404);
  });

  it('returns 404 for my own id, an unknown id and a deleted profile, the same as for a hidden one', async () => {
    await makeStore();
    const deleted = await seedCreator();
    await prisma.creatorProfile.update({
      where: { userId: deleted },
      data: { deletedAt: new Date() },
    });
    // 내 계정에 크리에이터 프로필 행이 있어도 나는 보이지 않는다.
    await prisma.creatorProfile.create({
      data: { userId: USER_A, displayName: '나', ...{ regionSido: SEOUL } },
    });

    const own = await open(USER_A).expect(404);
    const unknown = await open(randomUUID()).expect(404);
    await open(deleted).expect(404);

    expect(own.body).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'NOT_FOUND' }) as unknown,
      }),
    );
    expect(messageOf(own)).toBe(messageOf(unknown));
  });

  it('returns 400 for an id that is not a uuid', async () => {
    await makeStore();

    await open('not-a-uuid').expect(400);
  });

  it('returns 403 for a user without a role and for a creator', async () => {
    const creator = await seedCreator();
    // 역할을 고르지 않은 계정(광고주 통합으로 역할이 비워진 옛 브랜드 계정도 같다).
    await request(server)
      .get('/me')
      .set(authA)
      .expect(200, { id: USER_A, role: null });
    await request(server)
      .patch('/me/role')
      .set(authB)
      .send({ role: 'CREATOR' })
      .expect(200);

    const noRole = await open(creator).expect(403);
    const creatorRole = await open(creator, authB).expect(403);

    expect(codeOf(noRole)).toBe('FORBIDDEN');
    expect(messageOf(noRole)).toBe('광고주 계정만 볼 수 있어요.');
    expect(codeOf(creatorRole)).toBe('FORBIDDEN');
  });
});
