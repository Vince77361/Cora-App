import { Prisma, Store, UserRole } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { CreatorSummaryModel } from '../../accounts/creators/dto/creator-profile.model';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { VisibilityService } from '../../accounts/visibility/visibility.service';
import { AppError } from '../../core/common/errors/app-error';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { SentOfferModel } from '../offers/dto/sent-offer.model';
import { OffersService } from '../offers/offers.service';
import { BidsRepository, CandidateRow, WeekBidRow } from './bids.repository';
import { BidsService } from './bids.service';

const OWNER = '00000000-0000-4000-8000-000000000001';
const STORE_ID = '00000000-0000-4000-8000-0000000000aa';
// 한국 시간 2026-12-01(화) 09:00. 이번 주는 2026-11-30에 시작한다.
const NOW = new Date('2026-12-01T00:00:00.000Z');
const CREATOR = '00000000-0000-4000-8000-0000000000c1';
const SECOND = 1000;
const DAY = 24 * 60 * 60 * SECOND;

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
// 부른 차례는 log에 남긴다: 입찰 저장이 예산 잠금 → 쓴 금액 → 오퍼 만들기 순서인지 본다.
class FakeBidsRepository extends BidsRepository {
  budgets = new Map<string, number>();
  used = 0;
  sent = 0;
  committedReads = 0;
  budgetReads = 0;
  candidates: CandidateRow[] = [];
  candidateReads = 0;
  bids: WeekBidRow[] = [];
  log: string[] = [];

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
    this.log.push('committed');
    return Promise.resolve(this.used);
  }

  candidateRows(): Promise<CandidateRow[]> {
    this.candidateReads += 1;
    return Promise.resolve(this.candidates);
  }

  weekBids(): Promise<WeekBidRow[]> {
    return Promise.resolve(this.bids);
  }

  sentCount(): Promise<number> {
    return Promise.resolve(this.sent);
  }

  findBudget(
    storeId: string,
    weekStart: string,
  ): Promise<{ amount: number } | null> {
    this.budgetReads += 1;
    const amount = this.budgets.get(`${storeId}:${weekStart}`);
    return Promise.resolve(amount === undefined ? null : { amount });
  }

  lockBudget(
    storeId: string,
    weekStart: string,
  ): Promise<{ amount: number } | null> {
    this.log.push('lock');
    const amount = this.budgets.get(`${storeId}:${weekStart}`);
    return Promise.resolve(amount === undefined ? null : { amount });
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

// 오퍼 모듈의 입찰 창구. 만들기는 log에 차례를 남기고, 받은 tx를 그대로 기억한다.
class FakeOffers {
  constructor(private readonly log: string[]) {}
  created = 0;

  settleOpenBetween(): Promise<void> {
    this.log.push('settle');
    return Promise.resolve();
  }

  createBidOffer(input: { amount: number }) {
    this.log.push('create');
    this.created += 1;
    return Promise.resolve({
      id: 'offer-1',
      expiresAt: new Date(NOW.getTime() + 2 * DAY),
      line: null,
      amount: input.amount,
    });
  }

  afterBidCreated(
    userId: string,
    store: Store,
    offerId: string,
  ): Promise<SentOfferModel> {
    this.log.push('after');
    return Promise.resolve({ id: offerId } as SentOfferModel);
  }
}

class FakeVisibility {
  hidden = new Set<string>();
  filterCreators(ids: string[]): Promise<string[]> {
    return Promise.resolve(ids.filter((id) => !this.hidden.has(id)));
  }
}

class FakeCollaborations {
  open = new Set<string>();
  listOpenCreatorIds(_: string, ids: string[]): Promise<Set<string>> {
    return Promise.resolve(new Set(ids.filter((id) => this.open.has(id))));
  }
}

class FakeCreators {
  getSummaries(ids: string[]): Promise<Map<string, CreatorSummaryModel>> {
    return Promise.resolve(
      new Map(
        ids.map((id) => [
          id,
          { userId: id, displayName: `이름 ${id}` } as CreatorSummaryModel,
        ]),
      ),
    );
  }
}

describe('BidsService', () => {
  let users: FakeUsers;
  let stores: FakeStores;
  let repository: FakeBidsRepository;
  let offers: FakeOffers;
  let visibility: FakeVisibility;
  let collaborations: FakeCollaborations;
  let service: BidsService;

  beforeEach(() => {
    users = new FakeUsers();
    stores = new FakeStores();
    repository = new FakeBidsRepository();
    offers = new FakeOffers(repository.log);
    visibility = new FakeVisibility();
    collaborations = new FakeCollaborations();
    service = new BidsService(
      users as unknown as UsersService,
      stores as unknown as StoresService,
      new FakeCreators() as unknown as CreatorsService,
      null as never,
      null as never,
      visibility as unknown as VisibilityService,
      collaborations as unknown as CollaborationsRepository,
      offers as unknown as OffersService,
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

  describe('placing a bid', () => {
    const WEEK_KEY = `${STORE_ID}:2026-11-30`;
    beforeEach(() => {
      repository.budgets.set(WEEK_KEY, 500000);
      repository.candidates = [
        { creatorId: CREATOR, latestPostAt: new Date('2026-11-20') },
      ];
    });

    it('refuses a non-store account before checking the amount', async () => {
      users.role = 'CREATOR';
      const error = await failure(service.placeBid(OWNER, CREATOR, 40000));
      expect(error.code).toBe('FORBIDDEN');
      expect(stores.reads).toBe(0);
    });

    it('checks the amount before looking for this week budget', async () => {
      const error = await failure(service.placeBid(OWNER, CREATOR, 40000));
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(repository.budgetReads).toBe(0);
    });

    it('asks for a budget before checking the creator', async () => {
      repository.budgets.clear();
      const error = await failure(service.placeBid(OWNER, CREATOR, 50000));
      expect(error).toMatchObject({
        code: 'CONFLICT',
        message: '이번 주 예산을 먼저 정해 주세요.',
        details: { reason: 'BUDGET_MISSING' },
      });
      expect(repository.candidateReads).toBe(0);
      expect(repository.log).toEqual([]);
    });

    it('returns 404 for a creator who is not a candidate without touching the budget lock', async () => {
      for (const hide of [
        () => (repository.candidates = []),
        () => visibility.hidden.add(CREATOR),
        () => collaborations.open.add(CREATOR),
      ]) {
        repository.candidates = [
          { creatorId: CREATOR, latestPostAt: new Date('2026-11-20') },
        ];
        visibility.hidden.clear();
        collaborations.open.clear();
        repository.log.length = 0;
        hide();
        const error = await failure(service.placeBid(OWNER, CREATOR, 50000));
        expect(error).toMatchObject({
          code: 'NOT_FOUND',
          message: '크리에이터를 찾을 수 없어요.',
        });
        expect(repository.log).not.toContain('lock');
      }
      expect(offers.created).toBe(0);
    });

    it('refuses a bid over the remaining budget and says what is left', async () => {
      repository.used = 470000;
      const error = await failure(service.placeBid(OWNER, CREATOR, 50000));
      expect(error).toMatchObject({
        code: 'CONFLICT',
        message: '남은 예산이 부족해요.',
        details: { reason: 'BUDGET_EXCEEDED', remaining: 30000 },
      });
      expect(offers.created).toBe(0);
    });

    it('lets a bid use exactly what is left', async () => {
      repository.used = 450000;
      await expect(
        service.placeBid(OWNER, CREATOR, 50000),
      ).resolves.toMatchObject({ id: 'offer-1' });
    });

    it('settles old offers first, then locks the budget, reads what is used and creates the offer, and announces after', async () => {
      await service.placeBid(OWNER, CREATOR, 50000);
      expect(repository.log).toEqual([
        'settle',
        'lock',
        'committed',
        'create',
        'after',
      ]);
    });
  });

  describe('reading results', () => {
    const bid = (over: Partial<WeekBidRow>): WeekBidRow => ({
      offerId: 'o',
      creatorId: 'c',
      amount: 30000,
      status: 'SENT',
      expiresAt: new Date(NOW.getTime() + DAY),
      declinedAt: null,
      paymentDueAt: null,
      sentAt: new Date(NOW.getTime() - DAY),
      paid: false,
      collaborationId: null,
      collaborationCancelled: false,
      ...over,
    });

    it('counts paid bids as accepted and an undoable decline as waiting', async () => {
      repository.budgets.set(`${STORE_ID}:2026-11-30`, 300000);
      repository.bids = [
        bid({ offerId: 'undoable', status: 'DECLINED', declinedAt: NOW }),
        bid({
          offerId: 'declined',
          status: 'DECLINED',
          declinedAt: new Date(NOW.getTime() - 31 * SECOND),
        }),
        bid({ offerId: 'expired', expiresAt: NOW }),
        bid({
          offerId: 'paid',
          status: 'ACCEPTED',
          paid: true,
          // 결제가 승인되면 결제 기한을 지운다(clearPaymentDue).
          paymentDueAt: null,
          collaborationId: 'collab-paid',
        }),
        bid({
          offerId: 'accepted',
          amount: 50000,
          status: 'ACCEPTED',
          paymentDueAt: new Date(NOW.getTime() + DAY),
          collaborationId: 'collab-unpaid',
        }),
      ];
      const result = await service.listResults(OWNER);
      expect(result).toMatchObject({
        weekStart: '2026-11-30',
        budget: 300000,
        used: 110000,
        counts: { accepted: 2, waiting: 1, declined: 1 },
      });
      expect(result.bids.map((b) => [b.offerId, b.view, b.paid])).toEqual([
        ['undoable', 'WAITING', false],
        ['declined', 'DECLINED', false],
        ['expired', 'EXPIRED', false],
        ['paid', 'ACCEPTED', true],
        ['accepted', 'ACCEPTED', false],
      ]);
    });

    it('applies the same role and store checks to results', async () => {
      users.role = 'CREATOR';
      expect((await failure(service.listResults(OWNER))).code).toBe(
        'FORBIDDEN',
      );
      users.role = 'STORE';
      stores.status = 'DRAFT';
      expect((await failure(service.listResults(OWNER))).code).toBe('CONFLICT');
    });
  });
});
