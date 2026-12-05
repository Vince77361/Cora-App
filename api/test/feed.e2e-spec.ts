import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { IndustryCategory, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { seedBidCreator, SeedBidCreatorInput } from './helpers/bids';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { USER_A } from './support/fake-token-verifier';

// user-a는 광고주, user-b는 크리에이터다. 다른 크리에이터는 DB에 바로 만든다.
const authA = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
const NOW = new Date('2026-12-04T01:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

interface Reel {
  postId: string;
  kind: 'VIDEO' | 'PHOTO';
  videoUrl: string | null;
  posterUrl: string;
  durationSec: number | null;
  caption: string | null;
  creator: {
    creatorId: string;
    displayName: string;
    photoUrl: string | null;
    followers: number | null;
  };
}
interface ReelsPage {
  items: Reel[];
  nextCursor: string | null;
}

describe('reels feed', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let counter = 0;

  const reels = (cursor?: string, auth = authA) =>
    request(server)
      .get('/feed/reels')
      .query(cursor ? { cursor } : {})
      .set(auth);
  const page = async (cursor?: string) =>
    (await reels(cursor).expect(200)).body as ReelsPage;
  const view = (postId: string, auth = authA) =>
    request(server).post('/feed/reels/views').set(auth).send({ postId });
  const ids = (p: ReelsPage) => p.items.map((r) => r.postId);
  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;

  async function makeStore(industry: IndustryCategory = 'FOOD_CAFE') {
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
        regionSido: '서울특별시',
        regionSigungu: '마포구',
        defaultFormat: 'REELS',
        publishedAt: new Date('2026-11-01T00:00:00Z'),
      },
    });
  }

  // 올린 지 daysOld일 된 사진 대표 게시물 하나를 가진 크리에이터. 게시물 id를 돌려준다.
  async function seedCreator(
    daysOld: number,
    over: Partial<SeedBidCreatorInput> = {},
  ): Promise<{ creatorId: string; postId: string }> {
    counter += 1;
    const creatorId = await seedBidCreator(prisma, {
      name: `크리에이터${counter}`,
      // 시각이 같은 게시물이 없도록 번호만큼 어긋나게 한다.
      posts: [{ createdAt: new Date(NOW.getTime() - daysOld * DAY - counter) }],
      ...over,
    });
    const post = await prisma.featuredPost.findFirstOrThrow({
      where: { creatorId, position: 1 },
    });
    return { creatorId, postId: post.id };
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(NOW);
    counter = 0;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('refuses a creator', async () => {
    await request(server)
      .patch('/me/role')
      .set(authB)
      .send({ role: 'CREATOR' })
      .expect(200);

    const list = await reels(undefined, authB).expect(403);
    const record = await view(randomUUID(), authB).expect(403);

    expect(codeOf(list)).toBe('FORBIDDEN');
    expect(codeOf(record)).toBe('FORBIDDEN');
  });

  it('rejects requests with no token, no store and a garbled cursor', async () => {
    await request(server).get('/feed/reels').expect(401);
    await request(server).post('/feed/reels/views').send({}).expect(401);
    await request(server)
      .patch('/me/role')
      .set(authA)
      .send({ role: 'STORE' })
      .expect(200);
    expect(codeOf(await reels().expect(404))).toBe('NOT_FOUND');

    await makeStore();
    expect(codeOf(await reels('garbled').expect(400))).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('answers 400, not 500, to a forged cursor with a huge cycle', async () => {
    await makeStore();
    await seedCreator(10);
    const forged = Buffer.from(
      JSON.stringify({
        cycle: 10_000_000_000,
        anchor: NOW.toISOString(),
        offset: 0,
      }),
    ).toString('base64url');

    expect(codeOf(await reels(forged).expect(400))).toBe('VALIDATION_FAILED');
  });

  it('returns ten reels and a cursor, then the next ten without repeats', async () => {
    await makeStore();
    for (let i = 0; i < 25; i += 1) await seedCreator(10 + i);

    const first = await page();
    const second = await page(first.nextCursor ?? undefined);
    const third = await page(second.nextCursor ?? undefined);

    expect(first.items).toHaveLength(10);
    expect(first.nextCursor).not.toBeNull();
    expect(second.items).toHaveLength(10);
    expect(third.items).toHaveLength(5);
    expect(third.nextCursor).toBeNull();
    const all = [...ids(first), ...ids(second), ...ids(third)];
    expect(new Set(all).size).toBe(25);
  });

  it('skips posts I have already viewed in this cycle', async () => {
    await makeStore();
    const seeded = [];
    for (let i = 0; i < 12; i += 1) seeded.push(await seedCreator(10 + i));
    const [a, b] = seeded;

    await view(a.postId).expect(204);
    // 같은 순환에서 같은 게시물을 또 보내도 한 번만 센다.
    await view(a.postId).expect(204);
    await view(b.postId).expect(204);
    const result = await page();

    expect(await prisma.feedView.count({ where: { postId: a.postId } })).toBe(
      1,
    );
    expect(result.items).toHaveLength(10);
    expect(ids(result)).not.toContain(a.postId);
    expect(ids(result)).not.toContain(b.postId);
    expect(result.nextCursor).toBeNull();
  });

  it('starts a new cycle once everything has been viewed', async () => {
    await makeStore();
    const seeded = [];
    for (let i = 0; i < 3; i += 1) seeded.push(await seedCreator(10 + i));
    for (const post of seeded) await view(post.postId).expect(204);

    const again = await page();

    expect(again.items).toHaveLength(3);
    expect(
      await prisma.feedState.findUniqueOrThrow({ where: { viewerId: USER_A } }),
    ).toMatchObject({ cycle: 1 });
    // 새 순환의 본 기록은 번호 1로 쌓이고, 옛 순환 기록은 그대로다.
    await view(seeded[0].postId).expect(204);
    const cycles = await prisma.feedView.findMany({
      where: { postId: seeded[0].postId },
      orderBy: { cycle: 'asc' },
    });
    expect(cycles.map((v) => v.cycle)).toEqual([0, 1]);
    expect(ids(await page())).toHaveLength(2);
  });

  it('raises the cycle only once when two requests race', async () => {
    await makeStore();
    const seeded = [];
    for (let i = 0; i < 3; i += 1) seeded.push(await seedCreator(10 + i));
    for (const post of seeded) await view(post.postId).expect(204);

    const [one, two] = await Promise.all([reels(), reels()]);

    expect(one.status).toBe(200);
    expect(two.status).toBe(200);
    const state = await prisma.feedState.findUniqueOrThrow({
      where: { viewerId: USER_A },
    });
    expect(state.cycle).toBe(1);
  });

  it('keeps the order stable across pages when a new post arrives in between', async () => {
    await makeStore();
    for (let i = 0; i < 15; i += 1) await seedCreator(10 + i);
    const first = await page();
    const cursor = first.nextCursor ?? undefined;
    // 첫 요청 뒤에 올라온 게시물: 같은 커서로 이어 읽는 두 번째 쪽에는 나오지 않는다.
    clock.set(new Date(NOW.getTime() + 60_000));
    const late = await seedCreator(0, {
      posts: [{ createdAt: new Date(NOW.getTime() + 30_000) }],
    });
    // 첫 쪽 게시물을 본 기록도 anchor 뒤에 쌓이므로 두 번째 쪽 순서를 바꾸지 않는다.
    for (const id of ids(first)) await view(id).expect(204);

    const second = await page(cursor);
    const fresh = await page();

    expect(second.items).toHaveLength(5);
    expect(ids(second)).not.toContain(late.postId);
    expect(second.nextCursor).toBeNull();
    // 커서 없이 새로 읽으면 늦게 올라온 게시물(새 콘텐츠)이 나온다.
    expect(fresh.items.map((r) => r.postId)).toContain(late.postId);
  });

  it('puts posts in my industry first and a fresh post after every five', async () => {
    await makeStore('FOOD_CAFE');
    for (let i = 0; i < 6; i += 1) {
      await seedCreator(10 + i, { principles: { fields: ['BEAUTY'] } });
    }
    const mine = await seedCreator(60, {
      principles: { fields: ['FOOD_CAFE'] },
    });
    const fresh = await seedCreator(1, { principles: { fields: ['BEAUTY'] } });

    const result = await page();

    expect(ids(result)[0]).toBe(mine.postId);
    expect(ids(result)[5]).toBe(fresh.postId);
  });

  it('leaves out a creator I have an unfinished collaboration with', async () => {
    await makeStore();
    const working = await seedCreator(10);
    const settled = await seedCreator(11);
    const other = await seedCreator(12);
    const collab = (creatorId: string, stage: 'FUNDED' | 'SETTLED') =>
      prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage,
          commissionerId: USER_A,
          creatorId,
          terms: {},
          settlementMethod: 'NONE',
        },
      });
    await collab(working.creatorId, 'FUNDED');
    await collab(settled.creatorId, 'SETTLED');

    const result = await page();

    // 끝난 협업은 빼지 않는다. 일하는 중인 사이만 뺀다.
    expect(ids(result).sort()).toEqual([settled.postId, other.postId].sort());
    expect(codeOf(await view(working.postId).expect(404))).toBe('NOT_FOUND');
  });

  it('leaves out a creator who avoids my industry and a hidden post', async () => {
    await makeStore('FOOD_CAFE');
    const visible = await seedCreator(10);
    const avoids = await seedCreator(11, {
      principles: { fields: [], blockedIndustries: ['FOOD_CAFE'] },
    });
    const hiddenOnly = await seedCreator(12, { posts: [{ hidden: true }] });
    const deletedOnly = await seedCreator(13, { posts: [{ deleted: true }] });
    const fourth = await seedCreator(14, {
      posts: [{}, {}, {}, { createdAt: new Date(NOW.getTime() - 20 * DAY) }],
    });
    const fourthPost = await prisma.featuredPost.findFirstOrThrow({
      where: { creatorId: fourth.creatorId, position: 4 },
    });

    const result = await page();

    expect(ids(result)).toContain(visible.postId);
    expect(ids(result)).not.toContain(avoids.postId);
    expect(ids(result)).not.toContain(hiddenOnly.postId);
    expect(ids(result)).not.toContain(deletedOnly.postId);
    // 한도(3개) 밖 네 번째 게시물은 남에게 보이지 않는다.
    expect(ids(result)).not.toContain(fourthPost.id);
    expect(ids(result)).toContain(fourth.postId);
    for (const post of [avoids, hiddenOnly, deletedOnly]) {
      expect(codeOf(await view(post.postId).expect(404))).toBe('NOT_FOUND');
    }
    expect(codeOf(await view(randomUUID()).expect(404))).toBe('NOT_FOUND');
  });

  it('drops posts of a creator who switched role to STORE (and one who left)', async () => {
    await makeStore();
    const visible = await seedCreator(10);
    const switched = await seedCreator(11);
    const left = await seedCreator(12);
    await prisma.user.update({
      where: { id: switched.creatorId },
      data: { role: 'STORE' },
    });
    await prisma.user.update({
      where: { id: left.creatorId },
      data: { deletedAt: NOW },
    });

    const result = await page();

    expect(ids(result)).toEqual([visible.postId]);
    // 보기 기록도 받지 않는다(카드·입찰 후보와 같은 기준).
    for (const post of [switched, left]) {
      expect(codeOf(await view(post.postId).expect(404))).toBe('NOT_FOUND');
    }
    expect(await prisma.feedView.count()).toBe(0);
  });

  it('serves an instagram video without a video file as a photo', async () => {
    await makeStore();
    const legacy = await seedCreator(10, {
      posts: [{ kind: 'VIDEO', thumbnailPath: 'featured-posts/x/thumb.jpg' }],
      followers: 2100,
    });
    const real = await seedCreator(11, { instagram: false });
    await prisma.featuredPost.update({
      where: { id: real.postId },
      data: {
        kind: 'VIDEO',
        videoPath: `featured-videos/${real.creatorId}/a.mp4`,
        thumbnailPath: `featured-posts/${real.creatorId}/poster.jpg`,
        durationSec: 42,
      },
    });
    const deletedConnection = await seedCreator(12, { followers: 999 });
    await prisma.instagramConnection.update({
      where: { creatorId: deletedConnection.creatorId },
      data: { deletedAt: new Date('2026-11-20T00:00:00Z') },
    });

    const result = await page();
    const byId = new Map(result.items.map((r) => [r.postId, r]));

    expect(byId.get(legacy.postId)).toMatchObject({
      kind: 'PHOTO',
      videoUrl: null,
      durationSec: null,
      posterUrl: 'https://fake-storage.test/public/featured-posts/x/thumb.jpg',
      creator: { followers: 2100 },
    });
    expect(byId.get(real.postId)).toMatchObject({
      kind: 'VIDEO',
      videoUrl: `https://fake-storage.test/public/portfolio/featured-videos/${real.creatorId}/a.mp4`,
      durationSec: 42,
      posterUrl: `https://fake-storage.test/public/featured-posts/${real.creatorId}/poster.jpg`,
      creator: { followers: null },
    });
    expect(byId.get(deletedConnection.postId)?.creator.followers).toBeNull();
    expect(byId.get(legacy.postId)?.creator.displayName).toBe('크리에이터1');
  });
});
