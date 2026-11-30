import { Injectable } from '@nestjs/common';
import { Store } from '@prisma/client';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { CreatorSummaryModel } from '../../accounts/creators/dto/creator-profile.model';
import { FeaturedPostsService } from '../../accounts/creators/featured-posts.service';
import { PrinciplesService } from '../../accounts/principles/principles.service';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { VisibilityService } from '../../accounts/visibility/visibility.service';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { regionTier } from '../../core/common/regions';
import { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { SentOfferModel } from '../offers/dto/sent-offer.model';
import { viewForStore } from '../offers/offer-rules';
import { OffersService } from '../offers/offers.service';
import {
  bidWeek,
  CANDIDATE_PAGE,
  committedSum,
  expectedViews,
  isValidBidAmount,
  isValidBudget,
  sortCandidates,
} from './bid-rules';
import { BidsRepository, CandidateRow } from './bids.repository';
import { BidBudgetModel } from './dto/bid-budget.model';
import { BidCandidateModel } from './dto/bid-candidate.model';
import { BidResultModel } from './dto/bid-result.model';
import { BidResultsModel } from './dto/bid-results.model';

// 빠른 입찰의 주간 예산·후보·넘김·보내기·결과(입찰 설계 3·4·5.4·6장).
// 모든 동작은 광고주(STORE)만, 가게가 공개된(PUBLISHED) 뒤에만 쓴다. 오류 코드와 문구는 보통 오퍼 보내기와 같다.
@Injectable()
export class BidsService {
  constructor(
    private readonly users: UsersService,
    private readonly stores: StoresService,
    private readonly creators: CreatorsService,
    private readonly featuredPosts: FeaturedPostsService,
    private readonly principles: PrinciplesService,
    private readonly visibility: VisibilityService,
    private readonly collaborations: CollaborationsRepository,
    private readonly offers: OffersService,
    private readonly repository: BidsRepository,
    private readonly clock: Clock,
  ) {}

  async getBudget(userId: string): Promise<BidBudgetModel> {
    const store = await this.requirePublishedStore(userId);
    const now = this.clock.now();
    const week = bidWeek(now);
    const [budget, used, sentCount] = await Promise.all([
      this.repository.findBudget(store.id, week.weekStart),
      this.repository.committedAmount(store.id, week, now),
      this.repository.sentCount(store.id, week),
    ]);
    return toBudgetModel(
      week.weekStart,
      budget?.amount ?? null,
      used,
      sentCount,
    );
  }

  // 이번 주 예산을 만들거나 바꾼다. 이미 쓴 금액보다 적게는 안 된다.
  // 예산 행을 잠근 트랜잭션 안에서 쓴 금액을 읽는다: 입찰 저장도 같은 행을 잠그므로, 쓴 금액을 읽은 뒤 끼어든 입찰이
  // 낮춘 예산을 넘기지 못한다. 행이 아직 없으면 이번 주에 보낸 입찰도 없다(입찰은 예산이 있어야 보낸다).
  async setBudget(userId: string, amount: number): Promise<BidBudgetModel> {
    const store = await this.requirePublishedStore(userId);
    if (!isValidBudget(amount)) {
      // [제안] 설계에 400 문구가 없어 범위와 단위를 그대로 알려 준다.
      throw new AppError(
        'VALIDATION_FAILED',
        '예산은 30,000원부터 10,000,000원까지 10,000원 단위로 정해 주세요.',
      );
    }
    const now = this.clock.now();
    const week = bidWeek(now);
    const used = await this.repository.transaction(async (tx) => {
      await this.repository.lockBudget(store.id, week.weekStart, tx);
      const committed = await this.repository.committedAmount(
        store.id,
        week,
        now,
        tx,
      );
      if (amount < committed) {
        throw new AppError(
          'CONFLICT',
          '이번 주에 이미 쓴 금액보다 적게 정할 수 없어요.',
        );
      }
      await this.repository.upsertBudget(store.id, week.weekStart, amount, tx);
      return committed;
    });
    const sentCount = await this.repository.sentCount(store.id, week);
    return toBudgetModel(week.weekStart, amount, used, sentCount);
  }

  // 이번 주 입찰 후보(설계 4장). 대표 게시물·인스타그램·열린 오퍼·넘김은 저장소가 한 번에 거르고,
  // 가시성(본인·차단·피하는 업종)과 끝나지 않은 협업은 그 모듈의 창구로 거른다. 한 번에 최대 20명.
  async listCandidates(
    userId: string,
    first?: string,
  ): Promise<BidCandidateModel[]> {
    const store = await this.requirePublishedStore(userId);
    const now = this.clock.now();
    const week = bidWeek(now);
    const rows = await this.repository.candidateRows(
      store.id,
      store.ownerId,
      week.weekStart,
      now,
    );
    const ids = rows.map((r) => r.creatorId);
    const [eligible, summaries, principles] = await Promise.all([
      this.eligibleIds(store, rows),
      this.creators.getSummaries(ids),
      this.principles.findMany(ids),
    ]);
    const ranked = sortCandidates(
      rows.flatMap((row) => {
        const summary = summaries.get(row.creatorId);
        if (!summary || !eligible.has(row.creatorId)) return [];
        const fields = principles.get(row.creatorId)?.fields ?? [];
        return [
          {
            ...row,
            summary,
            field: fields[0] ?? null,
            tier: regionTier(store, summary),
            fieldMatch: fields.includes(store.industry),
          },
        ];
      }),
      first,
    ).slice(0, CANDIDATE_PAGE);

    const pageIds = ranked.map((c) => c.creatorId);
    const [posts, views] = await Promise.all([
      this.featuredPosts.listForCreators(pageIds),
      this.repository.settledViews(pageIds),
    ]);
    return ranked.flatMap((c) => {
      // 카드 첫 장은 대표 게시물 1번이다. 후보를 읽은 뒤 게시물을 모두 지웠으면 카드를 만들 수 없어 뺀다.
      const cover = posts.get(c.creatorId)?.[0];
      if (!cover) return [];
      return [
        {
          creatorId: c.creatorId,
          displayName: c.summary.displayName,
          coverUrl: cover.photoUrl,
          coverKind: cover.kind,
          field: c.field,
          contentFocus: c.summary.contentFocus,
          followers: c.summary.followers,
          expectedViews: expectedViews({
            settledViews: views.get(c.creatorId) ?? [],
            followers: c.summary.followers,
          }),
          otherSido: otherSidoOf(store, c.summary),
        },
      ];
    });
  }

  // 이번 주에 이 크리에이터를 후보에서 뺀다. 다음 주에는 다시 나온다. 없는 크리에이터는 404다.
  async pass(userId: string, creatorId: string): Promise<void> {
    const store = await this.requirePublishedStore(userId);
    if (!(await this.creators.getSummary(creatorId))) {
      throw new AppError('NOT_FOUND', '크리에이터를 찾을 수 없어요.');
    }
    const week = bidWeek(this.clock.now());
    await this.repository.addPass(store.id, creatorId, week.weekStart);
  }

  // 입찰을 보낸다(설계 6장). 검사 순서: 역할 403 → 공개 전 409 → 금액 400 → 이번 주 예산 없음 409 → 후보 아님 404
  // → 예산 행을 잠근 트랜잭션에서 남은 예산 확인(409) → 오퍼 만들기(열린 오퍼면 409) → 커밋 뒤 방 알림·기한 작업·알림.
  async placeBid(
    userId: string,
    creatorId: string,
    amount: number,
  ): Promise<SentOfferModel> {
    const store = await this.requirePublishedStore(userId);
    if (!isValidBidAmount(amount)) {
      // [제안] 설계에 400 문구가 없어 고를 수 있는 금액을 그대로 알려 준다.
      throw new AppError(
        'VALIDATION_FAILED',
        '입찰 금액은 3만 원, 5만 원, 10만 원 가운데 골라 주세요.',
      );
    }
    const now = this.clock.now();
    const week = bidWeek(now);
    if (!(await this.repository.findBudget(store.id, week.weekStart))) {
      throw this.budgetMissing();
    }
    // 기한 지난 오퍼를 먼저 만료로 저장한다(오퍼 모듈이 자기 트랜잭션으로 커밋한다). 예산 잠금 트랜잭션 안에서 하면
    // 잠금을 쥔 채 연결을 하나 더 잡게 된다. 후보 검사보다 앞에 두는 것은, 결제 기한이 지난 수락은 정리가 그 협업을
    // 취소해야 "끝나지 않은 협업"에서 빠지기 때문이다(아니면 만료 작업이 돌 때까지 404).
    await this.offers.settleOpenBetween(store.id, creatorId, now);
    if (!(await this.isCandidate(store, creatorId, week.weekStart, now))) {
      throw new AppError('NOT_FOUND', '크리에이터를 찾을 수 없어요.');
    }
    // 같은 광고주의 입찰·예산 바꾸기는 이번 주 예산 행 잠금으로 한 줄로 선다. 쓴 금액은 잠근 뒤에 읽어야
    // 동시에 온 두 입찰이 같은 남은 예산을 보지 않는다. 잠금 순서는 예산 행 → (createBidOffer 안의) 두 사람 쌍이고,
    // 그 사이에 다른 행을 잠그지 않는다.
    const created = await this.repository.transaction(async (tx) => {
      const budget = await this.repository.lockBudget(
        store.id,
        week.weekStart,
        tx,
      );
      // 예산 행은 지우지 않지만, 읽은 뒤 사라졌다면 처음 입찰과 같게 예산을 먼저 정하게 한다.
      if (!budget) throw this.budgetMissing();
      const used = await this.repository.committedAmount(
        store.id,
        week,
        now,
        tx,
      );
      if (used + amount > budget.amount) {
        throw new AppError('CONFLICT', '남은 예산이 부족해요.', {
          reason: 'BUDGET_EXCEEDED',
          remaining: Math.max(0, budget.amount - used),
        });
      }
      return this.offers.createBidOffer(
        { userId, store, creatorId, amount, now },
        tx,
      );
    });
    return this.offers.afterBidCreated(userId, store, created.id, created.line);
  }

  // 이번 주 입찰 결과(B7). 보낸 시각이 이번 주인 입찰만, 최근에 보낸 순. 상태는 읽는 시각으로 정한다(만료 작업을 기다리지 않는다).
  async listResults(userId: string): Promise<BidResultsModel> {
    const store = await this.requirePublishedStore(userId);
    const now = this.clock.now();
    const week = bidWeek(now);
    const [budget, rows] = await Promise.all([
      this.repository.findBudget(store.id, week.weekStart),
      this.repository.weekBids(store.id, week),
    ]);
    const summaries = await this.creators.getSummaries([
      ...new Set(rows.map((r) => r.creatorId)),
    ]);
    const bids: BidResultModel[] = rows.flatMap((row) => {
      const creator = summaries.get(row.creatorId);
      // 프로필이 지워진 크리에이터는 보여 줄 것이 없어 뺀다(보낸 오퍼 목록과 같다). 숫자도 보이는 줄로만 센다.
      if (!creator) return [];
      return [
        {
          offerId: row.offerId,
          creator,
          amount: row.amount,
          view: viewForStore(row, now),
          paid: row.paid,
          collaborationId: row.collaborationId,
          respondDueAt: row.expiresAt.toISOString(),
          sentAt: row.sentAt.toISOString(),
        },
      ];
    });
    const count = (view: BidResultModel['view']) =>
      bids.filter((b) => b.view === view).length;
    return {
      weekStart: week.weekStart,
      budget: budget?.amount ?? null,
      // 예산 화면(GET /bids/budget)의 used와 같은 규칙이다. 프로필을 지운 크리에이터의 입찰도 돈은 묶이므로 센다.
      used: committedSum(rows, now),
      counts: {
        accepted: count('ACCEPTED'),
        waiting: count('WAITING'),
        declined: count('DECLINED'),
      },
      bids,
    };
  }

  // 한 크리에이터가 지금 입찰 후보인지(설계 4장). 후보 목록과 같은 쿼리·같은 거르기를 쓴다.
  // 열린 오퍼만은 거르지 않는다: 오퍼 모듈이 트랜잭션 안에서 409 '이미 보낸 오퍼가 있어요.'로 막는다(설계 6장).
  private async isCandidate(
    store: Store,
    creatorId: string,
    weekStart: string,
    now: Date,
  ): Promise<boolean> {
    const rows = await this.repository.candidateRows(
      store.id,
      store.ownerId,
      weekStart,
      now,
      { creatorId, keepOpenOffers: true },
    );
    const eligible = await this.eligibleIds(store, rows);
    return eligible.has(creatorId);
  }

  // 후보 쿼리 결과에서 가시성(본인·차단·피하는 업종)과 이 광고주와 끝나지 않은 협업을 그 모듈의 창구로 거른다.
  private async eligibleIds(
    store: Store,
    rows: CandidateRow[],
  ): Promise<Set<string>> {
    const ids = rows.map((r) => r.creatorId);
    if (ids.length === 0) return new Set();
    const [visibleIds, open] = await Promise.all([
      this.visibility.filterCreators(ids, {
        userId: store.ownerId,
        kind: 'STORE',
        industry: store.industry,
      }),
      this.collaborations.listOpenCreatorIds(store.ownerId, ids),
    ]);
    return new Set(visibleIds.filter((id) => !open.has(id)));
  }

  private budgetMissing(): AppError {
    return new AppError('CONFLICT', '이번 주 예산을 먼저 정해 주세요.', {
      reason: 'BUDGET_MISSING',
    });
  }

  // 보통 오퍼 보내기(OffersService.send)와 같은 순서·코드·문구: 역할 403 → 가게 없음 404 → 공개 전 409.
  private async requirePublishedStore(userId: string): Promise<Store> {
    if ((await this.users.getRole(userId)) !== 'STORE') {
      throw new AppError('FORBIDDEN', '광고주 계정만 쓸 수 있어요.');
    }
    const store = await this.stores.requireMyStore(userId);
    if (store.status !== 'PUBLISHED') {
      throw new AppError('CONFLICT', '가게를 먼저 공개해 주세요.');
    }
    return store;
  }
}

function toBudgetModel(
  weekStart: string,
  amount: number | null,
  used: number,
  sentCount: number,
): BidBudgetModel {
  return {
    weekStart,
    amount,
    used,
    // 정상이라면 쓴 금액이 예산을 넘지 않지만, 넘은 기록이 있어도 음수를 보여 주지 않는다.
    remaining: amount === null ? null : Math.max(0, amount - used),
    sentCount,
  };
}

// 카드의 "다른 시·도" 표시는 크리에이터의 시·도다(광고주가 보는 카드라서). 전국이거나 시·도를 모르면 표시하지 않는다.
function otherSidoOf(
  store: { regionSido: string | null },
  creator: Pick<CreatorSummaryModel, 'regionSido' | 'nationwide'>,
): string | null {
  if (creator.nationwide || !creator.regionSido) return null;
  return creator.regionSido !== store.regionSido ? creator.regionSido : null;
}
