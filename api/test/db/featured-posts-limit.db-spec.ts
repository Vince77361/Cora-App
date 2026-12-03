import { FeaturedPostsRepository } from '../../src/accounts/creators/featured-posts.repository';
import type { PrismaService } from '../../src/core/prisma/prisma.service';
import { FakeClock } from '../support/fake-clock';
import { prisma } from './setup-db';

const CREATOR = '77777777-7777-4777-8777-777777777781';
const CREATOR_2 = '77777777-7777-4777-8777-777777777782';

const repo = () =>
  new FeaturedPostsRepository(prisma as unknown as PrismaService);

function row(creatorId: string, position: number) {
  return {
    creatorId,
    position,
    source: 'GALLERY' as const,
    kind: 'PHOTO' as const,
    mediaPath: `featured-posts/${creatorId}/${position}.jpg`,
    caption: `게시물 ${position}`,
  };
}

beforeEach(async () => {
  await prisma.user.createMany({
    data: [
      { id: CREATOR, role: 'CREATOR' },
      { id: CREATOR_2, role: 'CREATOR' },
    ],
  });
});

// 한도를 4에서 3으로 줄여도 이미 네 개를 가진 사람의 행은 지우지 않는다(마이그레이션 없음).
describe('featured posts limit of three', () => {
  it('does not delete the fourth post of an existing creator', async () => {
    await prisma.featuredPost.createMany({
      data: [1, 2, 3, 4].map((p) => row(CREATOR, p)),
    });

    // 남에게 가는 읽기(카드 재료)는 1~3번만 읽는다.
    const forCards = await repo().listLiveForCreators([CREATOR, CREATOR_2]);
    expect(forCards.map((r) => r.position)).toEqual([1, 2, 3]);

    // 본인 목록은 살아 있는 행 전부다.
    const mine = await repo().listLive(CREATOR);
    expect(mine.map((r) => r.position)).toEqual([1, 2, 3, 4]);
    expect(
      await prisma.featuredPost.count({ where: { deletedAt: null } }),
    ).toBe(4);
  });

  it('reads the first three per creator when several creators are asked at once', async () => {
    await prisma.featuredPost.createMany({
      data: [
        ...[1, 2, 3, 4].map((p) => row(CREATOR, p)),
        ...[1, 2].map((p) => row(CREATOR_2, p)),
      ],
    });
    const rows = await repo().listLiveForCreators([CREATOR, CREATOR_2]);
    expect(rows.map((r) => [r.creatorId, r.position])).toEqual([
      [CREATOR, 1],
      [CREATOR, 2],
      [CREATOR, 3],
      [CREATOR_2, 1],
      [CREATOR_2, 2],
    ]);
  });

  it('lets a creator with four posts save three and drops the fourth', async () => {
    await prisma.featuredPost.createMany({
      data: [1, 2, 3, 4].map((p) => row(CREATOR, p)),
    });
    const live = await repo().listLive(CREATOR);
    const saved = await repo().replace(
      CREATOR,
      live.slice(0, 3).map((r) => ({ keepId: r.id })),
      new FakeClock(new Date('2026-11-25T00:00:00Z')).now(),
    );
    expect(Array.isArray(saved) && saved.map((r) => r.position)).toEqual([
      1, 2, 3,
    ]);
    // 빠진 4번째는 지워진 표시만 붙고 행은 남는다.
    expect(await prisma.featuredPost.count()).toBe(4);
  });
});
