import { randomUUID } from 'node:crypto';
import { prisma } from './setup-db';

describe('account_deletions table', () => {
  const userWithDeletion = async () => {
    const userId = randomUUID();
    await prisma.user.create({ data: { id: userId } });
    return userId;
  };

  it('stores a request with zero attempts and no error', async () => {
    const userId = await userWithDeletion();
    const row = await prisma.accountDeletion.create({
      data: {
        userId,
        status: 'REQUESTED',
        requestedAt: new Date('2026-12-06T03:00:00Z'),
      },
    });
    expect(row).toMatchObject({
      status: 'REQUESTED',
      attempts: 0,
      lastErrorCode: null,
      doneAt: null,
    });
  });

  it('allows one row per user', async () => {
    const userId = await userWithDeletion();
    const data = {
      userId,
      status: 'REQUESTED' as const,
      requestedAt: new Date('2026-12-06T03:00:00Z'),
    };
    await prisma.accountDeletion.create({ data });
    await expect(prisma.accountDeletion.create({ data })).rejects.toThrow(
      /Unique constraint/,
    );
  });

  it('refuses a row for a user that does not exist and keeps the user row from being hard-deleted', async () => {
    await expect(
      prisma.accountDeletion.create({
        data: {
          userId: randomUUID(),
          status: 'REQUESTED',
          requestedAt: new Date(),
        },
      }),
    ).rejects.toThrow();
    const userId = await userWithDeletion();
    await prisma.accountDeletion.create({
      data: { userId, status: 'REQUESTED', requestedAt: new Date() },
    });
    // 지우지 않고 deleted_at으로 표시하는 설계라 외래 키는 RESTRICT다.
    await expect(
      prisma.user.delete({ where: { id: userId } }),
    ).rejects.toThrow();
  });
});
