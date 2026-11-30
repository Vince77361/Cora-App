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
import {
  bidWeek,
  CANDIDATE_PAGE,
  expectedViews,
  isValidBudget,
  sortCandidates,
} from './bid-rules';
import { BidsRepository } from './bids.repository';
import { BidBudgetModel } from './dto/bid-budget.model';
import { BidCandidateModel } from './dto/bid-candidate.model';

// 빠른 입찰의 주간 예산·후보·넘김(입찰 설계 3·4장). 입찰 보내기와 결과는 Task 5가 여기에 더한다.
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
    const [visibleIds, open, summaries, principles] = await Promise.all([
      this.visibility.filterCreators(ids, {
        userId: store.ownerId,
        kind: 'STORE',
        industry: store.industry,
      }),
      this.collaborations.listOpenCreatorIds(store.ownerId, ids),
      this.creators.getSummaries(ids),
      this.principles.findMany(ids),
    ]);
    const visible = new Set(visibleIds);
    const ranked = sortCandidates(
      rows.flatMap((row) => {
        const summary = summaries.get(row.creatorId);
        if (
          !summary ||
          !visible.has(row.creatorId) ||
          open.has(row.creatorId)
        ) {
          return [];
        }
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
