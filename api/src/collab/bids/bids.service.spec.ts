import { Prisma, Store, UserRole } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { AppError } from '../../core/common/errors/app-error';
import { BidsRepository } from './bids.repository';
import { BidsService } from './bids.service';

const OWNER = '00000000-0000-4000-8000-000000000001';
const STORE_ID = '00000000-0000-4000-8000-0000000000aa';
// 한국 시간 2026-12-01(화) 09:00. 이번 주는 2026-11-30에 시작한다.
const NOW = new Date('2026-12-01T00:00:00.000Z');

class FakeUsers {
  role: UserRole | null = 'STORE';
  getRole(): Promise<UserRole | null> {
    return Promise.resolve(this.role);
  }
}

class FakeStores {
  status: Store['status'] = 'PUBLISHED';
  reads = 0;
  requireMyStore(): Promise<Store> {
    this.reads += 1;
    return Promise.resolve({
      id: STORE_ID,
      ownerId: OWNER,
      status: this.status,
    } as Store);
  }
}

// 예산 행과 쓴 금액을 메모리에 둔다. 잠금과 유일 제약은 db 시험이 본다.
class FakeBidsRepository extends BidsRepository {
  budgets = new Map<string, number>();
  used = 0;
  sent = 0;
  committedReads = 0;

  constructor() {
    super(null as never);
  }

  transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return run(null as never);
  }

  committedAmount(): Promise<number> {
    this.committedReads += 1;
    return Promise.resolve(this.used);
  }

  sentCount(): Promise<number> {
    return Promise.resolve(this.sent);
  }

  findBudget(
    storeId: string,
    weekStart: string,
  ): Promise<{ amount: number } | null> {
    const amount = this.budgets.get(`${storeId}:${weekStart}`);
    return Promise.resolve(amount === undefined ? null : { amount });
  }

  lockBudget(
    storeId: string,
    weekStart: string,
  ): Promise<{ amount: number } | null> {
    return this.findBudget(storeId, weekStart);
  }

  upsertBudget(
    storeId: string,
    weekStart: string,
    amount: number,
  ): Promise<void> {
    this.budgets.set(`${storeId}:${weekStart}`, amount);
    return Promise.resolve();
  }
}

describe('BidsService', () => {
  let users: FakeUsers;
  let stores: FakeStores;
  let repository: FakeBidsRepository;
  let service: BidsService;

  beforeEach(() => {
    users = new FakeUsers();
    stores = new FakeStores();
    repository = new FakeBidsRepository();
    service = new BidsService(
      users as unknown as UsersService,
      stores as unknown as StoresService,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      repository,
      new FakeClock(NOW),
    );
  });

  const failure = async (run: Promise<unknown>) => {
    const error = await run.then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  };

  it('refuses a non-store account before reading the store', async () => {
    users.role = 'CREATOR';
    const error = await failure(service.setBudget(OWNER, 20000));
    expect(error.code).toBe('FORBIDDEN');
    expect(stores.reads).toBe(0);
  });

  it('refuses an unpublished store before checking the amount', async () => {
    stores.status = 'DRAFT';
    const error = await failure(service.setBudget(OWNER, 20000));
    expect(error).toMatchObject({
      code: 'CONFLICT',
      message: '가게를 먼저 공개해 주세요.',
    });
  });

  it('checks the amount before reading what is already used', async () => {
    repository.used = 500000;
    const error = await failure(service.setBudget(OWNER, 35000));
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(repository.committedReads).toBe(0);
  });

  it('refuses a budget below what is already used', async () => {
    repository.used = 200000;
    const error = await failure(service.setBudget(OWNER, 150000));
    expect(error).toMatchObject({
      code: 'CONFLICT',
      message: '이번 주에 이미 쓴 금액보다 적게 정할 수 없어요.',
    });
    expect(repository.budgets.size).toBe(0);
  });

  it('saves the budget for this week and reports what is left', async () => {
    repository.used = 200000;
    repository.sent = 2;
    await expect(service.setBudget(OWNER, 300000)).resolves.toEqual({
      weekStart: '2026-11-30',
      amount: 300000,
      used: 200000,
      remaining: 100000,
      sentCount: 2,
    });
    expect(repository.budgets.get(`${STORE_ID}:2026-11-30`)).toBe(300000);
  });

  it('reports no budget and nothing left when the week has none', async () => {
    await expect(service.getBudget(OWNER)).resolves.toEqual({
      weekStart: '2026-11-30',
      amount: null,
      used: 0,
      remaining: null,
      sentCount: 0,
    });
  });

  it('applies the same role and store checks to reading the budget', async () => {
    users.role = 'CREATOR';
    expect((await failure(service.getBudget(OWNER))).code).toBe('FORBIDDEN');
    users.role = 'STORE';
    stores.status = 'DRAFT';
    expect((await failure(service.getBudget(OWNER))).code).toBe('CONFLICT');
  });
});
