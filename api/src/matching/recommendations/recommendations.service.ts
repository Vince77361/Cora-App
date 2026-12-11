import { Injectable } from '@nestjs/common';
import { Store, UserRole } from '@prisma/client';
import { ApplicationsService } from '../../collab/applications/applications.service';
import { CollaborationsRepository } from '../../collab/collaborations/collaborations.repository';
import { Clock } from '../../core/common/clock';
import { creatorTags } from '../../core/common/creator-tags';
import { AppError } from '../../core/common/errors/app-error';
import { kstDateString, startOfKstDay } from '../../core/common/kst';
import { regionTier } from '../../core/common/regions';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { CreatorCardSource } from '../../accounts/creators/dto/creator-card-source';
import { PrinciplesModel } from '../../accounts/principles/dto/principles.model';
import { PrinciplesService } from '../../accounts/principles/principles.service';
import { StoreCardSource } from '../../accounts/stores/dto/store-card-source';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { VisibilityService } from '../../accounts/visibility/visibility.service';
import { DiscoveryService } from '../discovery/discovery.service';
import { toStoreCreatorCard } from './card-models';
import { storeHeadline, storeRewardLine } from './card-text';
import {
  DAILY_CARD_COUNT,
  decidedTargetIds,
  lapsedOfferStoreIds,
  openOfferStoreIds,
  PREVIEW_CARD_COUNT,
  rankCandidates,
  RankInput,
  settledTargetIds,
} from './candidate-rules';
import {
  PreviewCardModel,
  StoreCardModel,
} from './dto/recommendation-cards.model';
import {
  CampaignRecommendationsModel,
  PreviewCardsModel,
  StoreCreatorRecommendationsModel,
} from './dto/recommendations.model';
import { otherSido, regionMatch, storeScore } from './match-score';
import {
  RecommendationsRepository,
  StoredItem,
} from './recommendations.repository';
import {
  rankStoreCreators,
  StoreCreatorCandidate,
} from './store-creator-rules';

const STORE_TAGS = ['소상공인', '팔로워무관'];

type CreatorViewer = Parameters<VisibilityService['filterCreators']>[1];
type CreatorSummary = NonNullable<
  Awaited<ReturnType<CreatorsService['getSummary']>>
>;

@Injectable()
export class RecommendationsService {
  constructor(
    private readonly users: UsersService,
    private readonly creators: CreatorsService,
    private readonly stores: StoresService,
    private readonly principles: PrinciplesService,
    private readonly visibility: VisibilityService,
    private readonly collaborations: CollaborationsRepository,
    private readonly applications: ApplicationsService,
    private readonly discovery: DiscoveryService,
    private readonly repository: RecommendationsRepository,
    private readonly clock: Clock,
  ) {}

  // 사장님의 오늘 전체 둘러보기. 사장님에게는 캠페인이 없어 가게 하나에 목록 하나다.
  // 만든 목록은 그날 그대로 두고, 줄 때마다 다시 거른다(만든 뒤에 피하는 업종이 바뀌거나 대표 게시물을 지워도 바로 빠진다).
  // 내가 이미 하트·저장·넘김한 사람은 오늘 목록에서도 뺀다: 저장한 사람은 저장함에 있고, 되돌리면 같은 자리에 다시 나온다.
  async listStoreCreators(
    userId: string,
  ): Promise<StoreCreatorRecommendationsModel> {
    await this.assertRole(userId, 'STORE', '광고주 계정만 쓸 수 있어요.');
    const store = await this.stores.requireMyStore(userId);
    const now = this.clock.now();
    const day = kstDateString(now);
    const viewer: CreatorViewer = {
      userId: store.ownerId,
      kind: 'STORE',
      industry: store.industry,
    };

    const stored = await this.repository.findList(userId, 'STORE', day);
    const items =
      stored ??
      (await this.saveIfAny(
        userId,
        'STORE',
        day,
        await this.buildStoreCreatorList(store, viewer),
      ));

    const ids = items.map((item) => item.id);
    const [sources, summaries, principles, visibleIds, decisions] =
      await Promise.all([
        this.creators.findCardSources(ids),
        this.creators.getSummaries(ids),
        this.principles.findMany(ids),
        this.visibility.filterCreators(ids, viewer),
        this.repository.listDecisions(userId, 'CREATOR'),
      ]);
    const sourceById = new Map(sources.map((s) => [s.userId, s]));
    const visible = new Set(visibleIds);
    const decided = new Set(decisions.map((d) => d.targetId));
    const valid = ids.flatMap((id) => {
      const source = sourceById.get(id);
      const summary = summaries.get(id);
      return source && summary && source.posts.length > 0 && visible.has(id)
        ? [{ source, summary }]
        : [];
    });
    return {
      day,
      total: valid.length,
      cards: valid
        .filter(({ source }) => !decided.has(source.userId))
        .map(({ source, summary }) =>
          toStoreCreatorCard(
            source,
            summary,
            principles.get(source.userId) ?? null,
          ),
        ),
    };
  }

  // 크리에이터의 오늘 가게 추천. 저장된 목록에 남은 옛 캠페인 항목은 저장소가 읽을 때 버린다.
  async listCampaigns(userId: string): Promise<CampaignRecommendationsModel> {
    await this.assertRole(userId, 'CREATOR', '크리에이터 계정만 쓸 수 있어요.');
    const now = this.clock.now();
    const day = kstDateString(now);
    const [mine, principles] = await Promise.all([
      this.creators.getSummary(userId),
      this.principles.find(userId),
    ]);

    const stored = await this.repository.findList(userId, 'CREATOR', day);
    const items =
      stored ??
      (await this.saveIfAny(
        userId,
        'CREATOR',
        day,
        await this.buildStoreList(userId, mine, principles, now),
      ));

    const storeIds = idsOf(items, 'STORE');
    const [storeRows, storeDecisions, offerStates, liveApplicationStores] =
      await Promise.all([
        this.stores.findPublishedCards(storeIds, userId),
        this.repository.listDecisions(userId, 'STORE'),
        this.repository.listOfferStates(userId),
        this.repository.listLiveApplicationStoreIds(userId),
      ]);
    // 가게는 findPublishedCards가 이미 거른다(보이지 않는 가게는 빠진다).
    const storeById = new Map(storeRows.map((s) => [s.summary.id, s]));
    const startOfToday = startOfKstDay(now);
    // 오늘 목록이 만들어진 뒤에 지원했거나 오퍼가 오간 가게도 이미 관계가 생긴 것이라 바로 뺀다.
    const relatedStores = new Set([
      ...openOfferStoreIds(offerStates, now),
      ...liveApplicationStores,
    ]);
    const decidedStores = decidedTargetIds(storeDecisions, startOfToday);

    const valid: { decided: boolean; card: StoreCardModel }[] = [];
    for (const item of items) {
      if (item.kind === 'STORE') {
        const source = storeById.get(item.id);
        if (!source) continue;
        valid.push({
          decided: decidedStores.has(item.id) || relatedStores.has(item.id),
          card: toStoreCard(source, mine),
        });
      }
    }
    return {
      day,
      total: valid.length,
      cards: valid.filter((v) => !v.decided).map((v) => v.card),
    };
  }

  // 역할이 없는 사용자에게 보여 주는 읽기 전용 카드. 저장하지 않고 조회할 때마다 계산한다.
  // 보는 사람의 업종을 알 수 없어 피하는 업종 필터를 쓸 수 없으므로, 피하는 업종을 하나라도 고른 크리에이터는 내보내지 않는다.
  async listPreview(userId: string): Promise<PreviewCardsModel> {
    if ((await this.users.getRole(userId)) !== null) {
      throw new AppError('FORBIDDEN', '역할을 고르기 전에만 둘러볼 수 있어요.');
    }
    const pool = await this.creators.listCardSources();
    const principles = await this.principles.findMany(
      pool.map((c) => c.userId),
    );
    const cards = pool
      .flatMap((source) => {
        const p = principles.get(source.userId);
        return p && p.blockedIndustries.length === 0 ? [{ source, p }] : [];
      })
      .slice(0, PREVIEW_CARD_COUNT)
      .map(({ source, p }) => toPreviewCard(source, p));
    return { total: cards.length, cards };
  }

  // 추천할 사람이 한 명도 없으면 목록을 저장하지 않는다: 하루 동안 빈 목록에 묶이지 않고 새로 생긴 상대가 바로 나온다.
  private async saveIfAny(
    userId: string,
    scope: 'CREATOR' | 'STORE',
    day: string,
    items: StoredItem[],
  ): Promise<StoredItem[]> {
    if (items.length === 0) return [];
    return this.repository.saveList(userId, scope, day, items);
  }

  // 설계 5.3: 대표 게시물이 1개 이상이고, 피하는 업종·차단이 아니고, 끝나지 않은 협업이 없고, 내가 결정하지 않은 사람.
  // 협업 원칙이 없어도 나온다. 순서는 지원한 사람 → 같은 구·군 → 같은 시·도 → 그 밖(store-creator-rules).
  private async buildStoreCreatorList(
    store: Store,
    viewer: CreatorViewer,
  ): Promise<StoredItem[]> {
    const pool = (await this.creators.listCardSources()).filter(
      (source) => source.posts.length > 0,
    );
    const poolIds = pool.map((c) => c.userId);
    const [visibleIds, summaries, decisions, open, applicants] =
      await Promise.all([
        this.visibility.filterCreators(poolIds, viewer),
        this.creators.getSummaries(poolIds),
        this.repository.listDecisions(store.ownerId, 'CREATOR'),
        this.collaborations.listOpenCreatorIds(store.ownerId, poolIds),
        this.applications.listLiveCreatorIds(store.id),
      ]);
    const visible = new Set(visibleIds);
    const decided = new Set(decisions.map((d) => d.targetId));
    const candidates = pool.flatMap((source): StoreCreatorCandidate[] => {
      const summary = summaries.get(source.userId);
      if (
        !summary ||
        !visible.has(source.userId) ||
        decided.has(source.userId) ||
        open.has(source.userId)
      ) {
        return [];
      }
      return [
        {
          id: source.userId,
          applied: applicants.has(source.userId),
          tier: regionTier(store, summary),
          joinedAt: source.joinedAt.getTime(),
        },
      ];
    });
    return rankStoreCreators(candidates, DAILY_CARD_COUNT).map((c) => ({
      kind: 'CREATOR',
      id: c.id,
    }));
  }

  // 크리에이터의 오늘 가게 후보: 넘기거나 지원한 가게, 끝나지 않은 협업·열린 오퍼가 있는 가게는 빼고,
  // 기한이 지나 닫힌 오퍼의 가게와 사장님이 나에게 하트를 보낸 가게는 앞에 올린다(설계 5.4).
  // 앞에 올리는 것뿐이라 응답에는 하트 표시가 없다: 크리에이터에게는 미리 알리지 않는다.
  // 이 목록은 그날 처음 열 때 만들어 저장하므로(하루 고정), 그 뒤에 온 하트는 다음 날 목록부터 반영된다.
  private async buildStoreList(
    userId: string,
    mine: CreatorSummary | null,
    principles: PrinciplesModel | null,
    now: Date,
  ): Promise<StoredItem[]> {
    const storeRows = await this.stores.listPublishedCards(userId);
    const [
      storeDecisions,
      openCommissioners,
      offerStates,
      liveApplicationStores,
      heartingOwners,
    ] = await Promise.all([
      this.repository.listDecisions(userId, 'STORE'),
      this.collaborations.listOpenCommissionerIds(
        userId,
        storeRows.map((s) => s.ownerId),
      ),
      this.repository.listOfferStates(userId),
      this.repository.listLiveApplicationStoreIds(userId),
      this.discovery.listOwnersWhoHearted(userId),
    ]);
    const settledStores = settledTargetIds(storeDecisions);
    const openOfferStores = openOfferStoreIds(offerStates, now);
    const lapsedOfferStores = lapsedOfferStoreIds(offerStates, now);

    const candidates: (RankInput & StoredItem)[] = [];
    for (const source of storeRows) {
      const store = source.summary;
      if (
        settledStores.has(store.id) ||
        openCommissioners.has(source.ownerId) ||
        openOfferStores.has(store.id) ||
        liveApplicationStores.has(store.id)
      ) {
        continue;
      }
      candidates.push({
        kind: 'STORE',
        id: store.id,
        // 후보는 공개된 가게이고 사장님의 이용이 정지되지 않은 것만이라(listPublishedCards), 정지된 사장님의 하트는 올리지 않는다.
        boosted:
          lapsedOfferStores.has(store.id) || heartingOwners.has(source.ownerId),
        score: storeScore(
          principles,
          store,
          mine
            ? regionMatch(store, mine)
            : { sameSido: false, sameSigungu: false },
        ),
        recency: source.publishedAt?.getTime() ?? 0,
      });
    }
    return rankCandidates(candidates, DAILY_CARD_COUNT).map(({ kind, id }) => ({
      kind,
      id,
    }));
  }

  private async assertRole(
    userId: string,
    role: UserRole,
    message: string,
  ): Promise<void> {
    if ((await this.users.getRole(userId)) !== role) {
      throw new AppError('FORBIDDEN', message);
    }
  }
}

function idsOf(items: StoredItem[], kind: StoredItem['kind']): string[] {
  return items.filter((item) => item.kind === kind).map((item) => item.id);
}

function toStoreCard(
  source: StoreCardSource,
  mine: CreatorSummary | null,
): StoreCardModel {
  const store = source.summary;
  return {
    kind: 'STORE',
    store,
    headline: storeHeadline({
      intro: source.intro,
      recruitLine: source.recruitLine,
      industry: store.industry,
    }),
    tags: STORE_TAGS,
    otherSido: mine ? otherSido(store, mine) : null,
    rewardLine: storeRewardLine(store.defaultTerms),
  };
}

function toPreviewCard(
  source: CreatorCardSource,
  p: PrinciplesModel,
): PreviewCardModel {
  return {
    creatorId: source.userId,
    displayName: source.displayName,
    headline: source.headline,
    photoUrl: source.photoUrl,
    feeBand: p.feeBand,
    tags: creatorTags(source.customTags, p),
  };
}
