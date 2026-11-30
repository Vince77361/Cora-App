import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { BidsRepository } from './bids.repository';

// 트랜잭션에 넘기는 시간 한도만 본다. 잠금·쿼리는 db 시험과 e2e가 본다.
class FakePrisma {
  calls: { maxWait?: number; timeout?: number }[] = [];

  $transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: { maxWait?: number; timeout?: number },
  ): Promise<T> {
    this.calls.push(options ?? {});
    return run({} as Prisma.TransactionClient);
  }
}

describe('BidsRepository.transaction', () => {
  it('gives the bid and budget transaction the remote database time limits', async () => {
    const prisma = new FakePrisma();
    const repository = new BidsRepository(prisma as unknown as PrismaService);

    await expect(
      repository.transaction(() => Promise.resolve(7)),
    ).resolves.toBe(7);
    expect(prisma.calls).toEqual([{ maxWait: 10_000, timeout: 30_000 }]);
  });
});
