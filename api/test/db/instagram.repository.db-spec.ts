import { InstagramRepository } from '../../src/matching/instagram/instagram.repository';
import { prisma } from './setup-db';

const A = '66666666-6666-4666-8666-666666666661';
const B = '66666666-6666-4666-8666-666666666662';
const C = '66666666-6666-4666-8666-666666666663';
const T0 = new Date('2026-12-01T00:00:00.000Z');
const LATER = new Date('2026-12-03T00:00:00.000Z');

describe('InstagramRepository', () => {
  const repo = new InstagramRepository(prisma as never);

  beforeEach(async () => {
    await prisma.user.createMany({
      data: [
        { id: A, role: 'CREATOR' },
        { id: B, role: 'CREATOR' },
        { id: C, role: 'CREATOR' },
      ],
    });
  });

  async function mirror(creatorId: string, handle: string): Promise<void> {
    await prisma.instagramConnection.create({
      data: { creatorId, handle, followers: 100, refreshedAt: T0 },
    });
  }

  async function snsConnection(
    creatorId: string,
    handle: string,
    status: 'ACTIVE' | 'NEEDS_RECONNECT',
  ): Promise<void> {
    await prisma.snsConnection.create({
      data: {
        creatorId,
        platform: 'INSTAGRAM',
        externalAccountId: `ig-${handle}`,
        handle,
        status,
        consentedAt: T0,
      },
    });
  }

  // 옮겨 온 옛 연결(NEEDS_RECONNECT)이나 연결 없는 거울 행은 토큰이 없어 읽을 수 없다. 고르면 매일 경고만 남는다.
  it('lists stale mirror rows only for creators with an active instagram sns connection', async () => {
    await mirror(A, 'active_one');
    await snsConnection(A, 'active_one', 'ACTIVE');
    await mirror(B, 'migrated_one');
    await snsConnection(B, 'migrated_one', 'NEEDS_RECONNECT');
    await mirror(C, 'mirror_only');

    const stale = await repo.listStaleFollowers(LATER);

    expect(stale.map((row) => row.creatorId)).toEqual([A]);
  });

  it('skips an active connection that is fresh or deleted', async () => {
    await mirror(A, 'active_one');
    await snsConnection(A, 'active_one', 'ACTIVE');
    await prisma.snsConnection.updateMany({
      where: { creatorId: A },
      data: { deletedAt: T0 },
    });

    expect(await repo.listStaleFollowers(LATER)).toEqual([]);
    expect(await repo.listStaleFollowers(T0)).toEqual([]);
  });
});
