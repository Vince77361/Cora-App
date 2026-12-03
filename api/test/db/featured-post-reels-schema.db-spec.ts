import { prisma } from './setup-db';

const CREATOR = '88888888-8888-4888-8888-888888888881';
const VIEWER = '88888888-8888-4888-8888-888888888882';

let photoPostId: string;
let videoPostId: string;

function post(over: Record<string, unknown> = {}) {
  return {
    creatorId: CREATOR,
    position: 1,
    source: 'GALLERY' as const,
    kind: 'PHOTO' as const,
    mediaPath: `featured-posts/${CREATOR}/a.jpg`,
    caption: '한 줄',
    ...over,
  };
}

beforeEach(async () => {
  // 각 테스트 전에 setup-db가 모든 테이블을 비우므로 기준 데이터를 여기서 다시 만든다.
  await prisma.user.createMany({
    data: [
      { id: CREATOR, role: 'CREATOR' },
      { id: VIEWER, role: 'STORE' },
    ],
  });
  photoPostId = (await prisma.featuredPost.create({ data: post() })).id;
  videoPostId = (
    await prisma.featuredPost.create({
      data: post({
        position: 2,
        kind: 'VIDEO',
        mediaPath: `featured-posts/${CREATOR}/b.jpg`,
        videoPath: `featured-videos/${CREATOR}/b.mp4`,
        durationSec: 30,
      }),
    })
  ).id;
});

describe('featured post video columns', () => {
  it('rejects a video path on a photo post', async () => {
    await expect(
      prisma.featuredPost.update({
        where: { id: photoPostId },
        data: { videoPath: `featured-videos/${CREATOR}/x.mp4` },
      }),
    ).rejects.toThrow(/featured_posts_video_path_kind_check/);
  });

  it('rejects a duration over 60 seconds', async () => {
    await expect(
      prisma.featuredPost.update({
        where: { id: videoPostId },
        data: { durationSec: 61 },
      }),
    ).rejects.toThrow(/featured_posts_duration_sec_check/);
  });

  it('rejects a duration under 1 second', async () => {
    await expect(
      prisma.featuredPost.update({
        where: { id: videoPostId },
        data: { durationSec: 0 },
      }),
    ).rejects.toThrow(/featured_posts_duration_sec_check/);
  });

  it('accepts a video post with a 60 second video and a hidden time', async () => {
    const hiddenAt = new Date('2026-12-04T00:00:00.000Z');
    const row = await prisma.featuredPost.update({
      where: { id: videoPostId },
      data: { durationSec: 60, hiddenAt },
    });
    expect(row.durationSec).toBe(60);
    expect(row.hiddenAt?.toISOString()).toBe(hiddenAt.toISOString());
  });
});

describe('reels feed tables', () => {
  it('keeps one feed view per viewer, post and cycle', async () => {
    await prisma.feedView.create({
      data: { viewerId: VIEWER, postId: videoPostId, cycle: 0 },
    });
    await expect(
      prisma.feedView.create({
        data: { viewerId: VIEWER, postId: videoPostId, cycle: 0 },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    // 다음 바퀴에는 같은 글을 다시 쌓을 수 있다.
    await expect(
      prisma.feedView.create({
        data: { viewerId: VIEWER, postId: videoPostId, cycle: 1 },
      }),
    ).resolves.toMatchObject({ cycle: 1 });
  });

  it('keeps one feed state per viewer starting at cycle 0', async () => {
    const state = await prisma.feedState.create({
      data: { viewerId: VIEWER },
    });
    expect(state.cycle).toBe(0);
    await expect(
      prisma.feedState.create({ data: { viewerId: VIEWER } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});

describe('featured post reports', () => {
  it('accepts the featured post report target and the new reasons', async () => {
    const copyright = await prisma.report.create({
      data: {
        reporterId: VIEWER,
        targetKind: 'FEATURED_POST',
        targetId: videoPostId,
        reason: 'COPYRIGHT',
      },
    });
    const inappropriate = await prisma.report.create({
      data: {
        reporterId: VIEWER,
        targetKind: 'FEATURED_POST',
        targetId: photoPostId,
        reason: 'INAPPROPRIATE_CONTENT',
      },
    });
    expect(copyright.reason).toBe('COPYRIGHT');
    expect(inappropriate.reason).toBe('INAPPROPRIATE_CONTENT');
  });

  it('keeps one report per reporter and featured post', async () => {
    const data = {
      reporterId: VIEWER,
      targetKind: 'FEATURED_POST' as const,
      targetId: videoPostId,
      reason: 'SPAM' as const,
    };
    await prisma.report.create({ data });
    await expect(prisma.report.create({ data })).rejects.toMatchObject({
      code: 'P2002',
    });
  });
});

describe('row level security on the new tables', () => {
  it('has row level security enabled on feed_views and feed_states', async () => {
    const rows = await prisma.$queryRaw<
      { relname: string; relrowsecurity: boolean }[]
    >`
      SELECT c.relname, c.relrowsecurity
      FROM pg_class c
      WHERE c.relnamespace = current_schema()::regnamespace
        AND c.relname IN ('feed_views', 'feed_states')
      ORDER BY c.relname`;
    expect(rows).toEqual([
      { relname: 'feed_states', relrowsecurity: true },
      { relname: 'feed_views', relrowsecurity: true },
    ]);
  });
});
