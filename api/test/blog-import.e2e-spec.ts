import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { BlogFeedPort } from '../src/core/integrations/blog-feed/blog-feed.port';
import { FakeBlogFeedAdapter } from '../src/core/integrations/blog-feed/fake-blog-feed.adapter';
import { StoragePort } from '../src/core/integrations/storage/storage.port';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeStoragePort } from './support/fake-storage.port';
import { OTHER, USER_A } from './support/fake-token-verifier';

const auth = { Authorization: 'Bearer user-a' };
const BLOG = 'min_closet';
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
// 사용자별 횟수 창·블로그별 캐시(10분)를 시험마다 비우려고 시계를 그보다 길게 옮긴다.
const PAST_WINDOW_MS = 11 * 60 * 1000;

interface VerificationBody {
  blogId: string;
  code: string;
  verified: boolean;
  verifiedAt: string | null;
}
interface CandidateBody {
  title: string;
  link: string;
  publishedAt: string | null;
  imageUrls: string[];
}
interface DraftBody {
  source: string;
  kind: string;
  mediaPath: string;
  thumbnailPath: string | null;
  caption: string | null;
  instagramMediaId: string | null;
  sourceUrl: string | null;
  photoUrl: string;
}
interface ImportBody {
  drafts: DraftBody[];
  failed: { imageUrl: string }[];
}
interface MyFeaturedBody {
  position: number;
  source: string;
  caption: string | null;
  sourceUrl: string | null;
}

describe('blog import', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let feed: FakeBlogFeedAdapter;
  let storage: FakeStoragePort;
  let clock: FakeClock;

  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;
  const listPosts = () =>
    request(server).get('/creators/me/blog/posts').set(auth);
  const importPhotos = (body: object) =>
    request(server).post('/creators/me/blog/posts/import').set(auth).send(body);

  async function saveProfileWithBlog(blogId: string): Promise<void> {
    await request(server)
      .patch('/me/role')
      .set(auth)
      .send({ role: 'CREATOR' })
      .expect(200);
    await request(server)
      .put('/creators/me')
      .set(auth)
      .send({ displayName: '민지', naverBlogId: blogId, ...REGION })
      .expect(200);
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    // NODE_ENV=test는 BLOG_FEED_ADAPTER=fake(setup-env.ts) — 바깥 호출 없음.
    feed = app.get<FakeBlogFeedAdapter>(BlogFeedPort);
    expect(feed).toBeInstanceOf(FakeBlogFeedAdapter);
    storage = app.get<FakeStoragePort>(StoragePort);
    clock = app.get<FakeClock>(Clock);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.advance(PAST_WINDOW_MS);
    // 가짜 저장소는 앱과 함께 살아 있으므로 시험마다 올린 기록을 비운다.
    storage.uploaded.length = 0;
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    await app.close();
    await prisma.$disconnect();
  });

  it('verifies lists imports and saves a blog photo as a featured post with the fake adapter', async () => {
    await saveProfileWithBlog(BLOG);

    // 확인 전에는 목록을 보여 주지 않는다.
    const early = await listPosts().expect(403);
    expect(messageOf(early)).toBe('블로그 본인 확인을 먼저 해 주세요.');

    const started = await request(server)
      .post('/creators/me/blog/verification')
      .set(auth)
      .expect(200);
    const { code } = started.body as VerificationBody;
    feed.setChannelDescription(BLOG, `성수동 맛집 기록 ${code}`);
    const checked = await request(server)
      .post('/creators/me/blog/verification/check')
      .set(auth)
      .expect(200);
    expect((checked.body as VerificationBody).verified).toBe(true);

    const listed = await listPosts().expect(200);
    const posts = listed.body as CandidateBody[];
    expect(posts.map((p) => [p.title, p.imageUrls.length])).toEqual([
      ['견본 글 하나', 0],
      ['견본 글 둘', 2],
      ['견본 글 셋', 4],
    ]);
    expect(posts[1].link).toBe(`https://blog.naver.com/${BLOG}/224000000002`);
    expect(posts[1].publishedAt).toBe('2026-11-18T01:00:00.000Z');
    // 목록은 아무것도 저장하지 않는다.
    expect(storage.uploaded).toEqual([]);
    expect(await prisma.featuredPost.count()).toBe(0);

    // 체크 없이 보내면 거절.
    const pick = { postLink: posts[1].link, imageUrl: posts[1].imageUrls[1] };
    const noRights = await importPhotos({
      items: [pick],
      rightsConfirmed: false,
    }).expect(400);
    expect(codeOf(noRights)).toBe('VALIDATION_FAILED');
    // 목록에 없는 사진 주소(허용 호스트라도)는 거절.
    await importPhotos({
      items: [{ ...pick, imageUrl: `${pick.imageUrl}x` }],
      rightsConfirmed: true,
    }).expect(404);
    expect(storage.uploaded).toEqual([]);

    const imported = await importPhotos({
      items: [pick],
      rightsConfirmed: true,
    }).expect(200);
    const { drafts, failed } = imported.body as ImportBody;
    expect(failed).toEqual([]);
    expect(drafts).toHaveLength(1);
    const draft = drafts[0];
    expect(draft).toMatchObject({
      source: 'NAVER_BLOG',
      kind: 'PHOTO',
      thumbnailPath: null,
      caption: '견본 글 둘',
      instagramMediaId: null,
      sourceUrl: posts[1].link,
    });
    expect(draft.mediaPath).toMatch(
      new RegExp(`^featured-posts/${USER_A}/[0-9a-f-]{36}\\.png$`),
    );
    expect(storage.uploaded.map((u) => u.path)).toEqual([draft.mediaPath]);

    // 앱이 하는 대로 초안을 그대로 저장한다.
    const saved = await request(server)
      .put('/creators/me/featured-posts')
      .set(auth)
      .send({
        items: [
          {
            source: draft.source,
            kind: draft.kind,
            mediaPath: draft.mediaPath,
            thumbnailPath: draft.thumbnailPath,
            caption: draft.caption,
            instagramMediaId: draft.instagramMediaId,
            sourceUrl: draft.sourceUrl,
          },
        ],
      })
      .expect(200);
    expect(saved.body as MyFeaturedBody[]).toMatchObject([
      {
        position: 1,
        source: 'NAVER_BLOG',
        caption: '견본 글 둘',
        sourceUrl: posts[1].link,
      },
    ]);
    const row = await prisma.featuredPost.findFirstOrThrow({
      where: { creatorId: USER_A },
    });
    expect([row.source, row.sourceUrl]).toEqual(['NAVER_BLOG', posts[1].link]);
  });

  it('rejects listing for another creator blog id that is not verified', async () => {
    // 다른 크리에이터가 이 블로그를 본인 확인해 두었다.
    await prisma.user.create({ data: { id: OTHER, role: 'CREATOR' } });
    await prisma.creatorProfile.create({
      data: {
        userId: OTHER,
        displayName: '진짜 주인',
        regionSido: REGION.regionSido,
        regionSigungu: REGION.regionSigungu,
        naverBlogId: BLOG,
        naverBlogVerifyCode: 'CORA-ABCDEF',
        naverBlogVerifiedAt: new Date('2026-11-20T00:00:00Z'),
      },
    });
    // 나는 같은 아이디를 적기만 했다(확인 안 됨).
    await saveProfileWithBlog(BLOG);
    const readFeed = jest.spyOn(feed, 'readFeed');
    const fetchImage = jest.spyOn(feed, 'fetchImage');

    const listed = await listPosts().expect(403);
    expect(codeOf(listed)).toBe('FORBIDDEN');
    expect(messageOf(listed)).toBe('블로그 본인 확인을 먼저 해 주세요.');
    const imported = await importPhotos({
      items: [
        {
          postLink: `https://blog.naver.com/${BLOG}/224000000002`,
          imageUrl: `https://postfiles.pstatic.net/fake/${BLOG}/224000000002-1.png`,
        },
      ],
      rightsConfirmed: true,
    }).expect(403);
    expect(codeOf(imported)).toBe('FORBIDDEN');

    expect(readFeed).not.toHaveBeenCalled();
    expect(fetchImage).not.toHaveBeenCalled();
    expect(storage.uploaded).toEqual([]);
  });
});
