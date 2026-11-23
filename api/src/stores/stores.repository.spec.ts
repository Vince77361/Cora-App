import { Prisma } from '@prisma/client';
import { PlaceTakenError, StoresRepository } from './stores.repository';

const NOW = new Date('2026-11-23T03:00:00.000Z');

function uniqueViolation(
  target: unknown,
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('unique', {
    code: 'P2002',
    clientVersion: 'test',
    meta: target === undefined ? undefined : { target },
  });
}

// 공개 갱신이 던지는 오류만 보려고 updateMany를 손으로 바꾼 가짜 PrismaService.
function repoFailingWith(error: Error): StoresRepository {
  const prisma = {
    store: {
      updateMany: () => Promise.reject(error),
      findUniqueOrThrow: () => Promise.reject(new Error('must not be reached')),
    },
  };
  return new StoresRepository(prisma as never);
}

describe('StoresRepository.publish error translation', () => {
  it('turns a unique violation on naver_place_key into PlaceTakenError', async () => {
    const repo = repoFailingWith(uniqueViolation(['naver_place_key']));
    await expect(repo.publish('store-id', NOW)).rejects.toBeInstanceOf(
      PlaceTakenError,
    );
  });

  it('turns a unique violation reported by index name into PlaceTakenError', async () => {
    const repo = repoFailingWith(
      uniqueViolation('stores_naver_place_key_published_key'),
    );
    await expect(repo.publish('store-id', NOW)).rejects.toBeInstanceOf(
      PlaceTakenError,
    );
  });

  it('treats a unique violation without a target as the place key one', async () => {
    const repo = repoFailingWith(uniqueViolation(undefined));
    await expect(repo.publish('store-id', NOW)).rejects.toBeInstanceOf(
      PlaceTakenError,
    );
  });

  it('rethrows a unique violation on another column as it is', async () => {
    const error = uniqueViolation(['slug']);
    await expect(repoFailingWith(error).publish('store-id', NOW)).rejects.toBe(
      error,
    );
  });

  it('rethrows other errors as they are', async () => {
    const error = new Error('db down');
    await expect(repoFailingWith(error).publish('store-id', NOW)).rejects.toBe(
      error,
    );
  });
});
