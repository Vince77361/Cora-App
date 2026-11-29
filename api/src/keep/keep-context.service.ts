import { Injectable } from '@nestjs/common';
import { CollaborationKind, IndustryCategory } from '@prisma/client';
import { BrandsService } from '../brands/brands.service';
import { CampaignsService } from '../campaigns/campaigns.service';
import { AppError } from '../common/errors/app-error';
import { CreatorsService } from '../creators/creators.service';
import { StoresService } from '../stores/stores.service';
import { VisibilityService } from '../visibility/visibility.service';
import { NextStepInput } from './keep-rules';
import { KeepRepository, partyKey } from './keep.repository';

// 보관함 줄과 회고가 같은 협업을 읽는 눈: 상대가 누구인지, 어떤 일이었는지, 다음 걸음을 낼 수 있는지.
export interface KeepCollaborationRef {
  id: string;
  kind: CollaborationKind;
  commissionerId: string;
  creatorId: string;
  storeId: string | null;
  campaignId: string | null;
}

export type KeepRole = 'STORE' | 'BRAND' | 'CREATOR';

export interface KeepContext {
  ownerRole: KeepRole;
  // 인사 글에 쓰는 내 이름: 가게 이름, 브랜드 이름, 크리에이터의 활동 이름.
  myName: string;
  counterpart: {
    userId: string;
    kind: KeepRole;
    name: string;
    photoUrl: string | null;
  };
  // 협업이 어떤 일이었는지 한 줄(캠페인 한 줄, 없으면 브랜드 이름, 가게 협업은 가게 이름). 대화방 머리와 같은 규칙이다.
  contextLabel: string;
  // 다음 걸음을 정하는 재료. withNextStep이 false면 null이다.
  step: NextStepInput | null;
}

interface Party {
  name: string;
  photoUrl: string | null;
}

// 다음 걸음 계산은 읽는 사람 기준이다: 차단이나 피하는 업종은 보는 사람마다 다르다. 한 번에 여러 협업을 읽어도
// 상대·가게·캠페인은 한 번씩만 읽는다(줄 수와 상관없이 쿼리 수가 거의 일정하다).
@Injectable()
export class KeepContextService {
  constructor(
    private readonly repository: KeepRepository,
    private readonly creators: CreatorsService,
    private readonly brands: BrandsService,
    private readonly stores: StoresService,
    private readonly campaigns: CampaignsService,
    private readonly visibility: VisibilityService,
  ) {}

  async contextsFor(
    viewerId: string,
    refs: KeepCollaborationRef[],
    options: { withNextStep: boolean },
  ): Promise<Map<string, KeepContext>> {
    const contexts = new Map<string, KeepContext>();
    if (refs.length === 0) return contexts;
    const unique = (ids: (string | null)[]) => [
      ...new Set(ids.filter((id): id is string => id !== null)),
    ];
    const brandRefs = refs.filter((ref) => ref.kind === 'BRAND_CONTRACT');
    const storeRefs = refs.filter((ref) => ref.kind === 'STORE_OFFER');
    const storeIds = unique(storeRefs.map((ref) => ref.storeId));

    const [creators, brands, campaignRows, storeCards] = await Promise.all([
      this.creators.getSummaries(unique(refs.map((ref) => ref.creatorId))),
      this.brands.findProfiles(unique(brandRefs.map((r) => r.commissionerId))),
      this.campaigns.listWithBrand(unique(brandRefs.map((r) => r.campaignId))),
      Promise.all(storeIds.map((id) => this.stores.getPartyCard(id))),
    ]);
    const headlines = new Map(
      campaignRows.map((row) => [row.campaign.id, row.campaign.headline]),
    );
    const storeParties = new Map<string, Party>();
    storeCards.forEach((card, index) => {
      if (card) {
        storeParties.set(storeIds[index], {
          name: card.name,
          photoUrl: card.coverPhotoUrl,
        });
      }
    });

    const roleOf = (ref: KeepCollaborationRef): KeepRole =>
      ref.creatorId === viewerId
        ? 'CREATOR'
        : ref.kind === 'STORE_OFFER'
          ? 'STORE'
          : 'BRAND';
    const brandName = (userId: string) => brands.get(userId)?.name ?? '브랜드';
    const storeName = (ref: KeepCollaborationRef) =>
      (ref.storeId ? storeParties.get(ref.storeId)?.name : null) ?? '가게';

    const counterparts = new Map<string, KeepContext['counterpart']>();
    for (const ref of refs) {
      counterparts.set(
        ref.id,
        roleOf(ref) === 'CREATOR'
          ? ref.kind === 'BRAND_CONTRACT'
            ? {
                userId: ref.commissionerId,
                kind: 'BRAND',
                name: brandName(ref.commissionerId),
                photoUrl: brands.get(ref.commissionerId)?.photoUrl ?? null,
              }
            : {
                userId: ref.commissionerId,
                kind: 'STORE',
                name: storeName(ref),
                photoUrl:
                  (ref.storeId ? storeParties.get(ref.storeId) : undefined)
                    ?.photoUrl ?? null,
              }
          : {
              userId: ref.creatorId,
              kind: 'CREATOR',
              name: creators.get(ref.creatorId)?.displayName ?? '크리에이터',
              photoUrl: creators.get(ref.creatorId)?.photoUrl ?? null,
            },
      );
    }
    const steps = options.withNextStep
      ? await this.nextStepInputs(viewerId, refs, roleOf, counterparts)
      : null;

    for (const ref of refs) {
      const ownerRole = roleOf(ref);
      const myName =
        ownerRole === 'CREATOR'
          ? (creators.get(viewerId)?.displayName ?? '크리에이터')
          : ownerRole === 'BRAND'
            ? brandName(viewerId)
            : storeName(ref);
      const headline = ref.campaignId ? headlines.get(ref.campaignId) : null;
      contexts.set(ref.id, {
        ownerRole,
        myName,
        counterpart: counterparts.get(ref.id)!,
        contextLabel:
          ref.kind === 'BRAND_CONTRACT'
            ? (headline ??
              brands.get(ref.commissionerId)?.name ??
              '브랜드 협업')
            : storeName(ref),
        step: steps?.get(ref.id) ?? null,
      });
    }
    return contexts;
  }

  // 협업마다 "다음 걸음"을 정할 재료. 상대가 보이는지(차단·피하는 업종·공개 여부), 진행 중인 캠페인, 끝나지 않은 일을 읽는다.
  private async nextStepInputs(
    viewerId: string,
    refs: KeepCollaborationRef[],
    roleOf: (ref: KeepCollaborationRef) => KeepRole,
    counterparts: Map<string, KeepContext['counterpart']>,
  ): Promise<Map<string, NextStepInput>> {
    const roles = new Set(refs.map(roleOf));
    const unique = (ids: (string | null)[]) => [
      ...new Set(ids.filter((id): id is string => id !== null)),
    ];

    // 내 쪽: 사장님은 내 가게(업종), 브랜드는 내 프로필(업종)과 진행 중인 캠페인.
    const myStore = roles.has('STORE') ? await this.myStore(viewerId) : null;
    const myBrand = roles.has('BRAND')
      ? ((await this.brands.findProfiles([viewerId])).get(viewerId) ?? null)
      : null;
    const myActiveCampaignId = roles.has('BRAND')
      ? ((await this.campaigns.findActiveByBrand(viewerId))?.id ?? null)
      : null;

    // 맡기는 쪽이 크리에이터를 볼 수 있는가.
    const creatorIds = unique(
      refs.filter((ref) => roleOf(ref) !== 'CREATOR').map((r) => r.creatorId),
    );
    const visibleCreators = new Set<string>();
    if (creatorIds.length > 0) {
      const asStore =
        myStore &&
        (await this.visibility.filterCreators(creatorIds, {
          userId: viewerId,
          kind: 'STORE',
          industry: myStore,
        }));
      // 가시성 규칙은 보는 쪽의 종류를 가리지 않는다(업종과 차단만 본다).
      const asBrand =
        myBrand &&
        (await this.visibility.filterCreators(creatorIds, {
          userId: viewerId,
          kind: 'STORE',
          industry: myBrand.industry,
        }));
      for (const id of asStore ?? []) visibleCreators.add(`STORE:${id}`);
      for (const id of asBrand ?? []) visibleCreators.add(`BRAND:${id}`);
    }

    // 크리에이터 쪽: 상대 가게는 공개돼 있어야 하고, 상대 브랜드는 진행 중인 캠페인이 있어야 한다.
    const creatorRefs = refs.filter((ref) => roleOf(ref) === 'CREATOR');
    const storeIds = unique(creatorRefs.map((ref) => ref.storeId));
    const brandIds = unique(
      creatorRefs
        .filter((ref) => ref.kind === 'BRAND_CONTRACT')
        .map((ref) => ref.commissionerId),
    );
    const [cards, brandProfiles, activeCampaigns] = await Promise.all([
      Promise.all(storeIds.map((id) => this.stores.getOfferCard(id))),
      this.brands.findProfiles(brandIds),
      Promise.all(brandIds.map((id) => this.campaigns.findActiveByBrand(id))),
    ]);
    const publishedStores = new Map<
      string,
      { ownerId: string; industry: IndustryCategory }
    >();
    cards.forEach((card, index) => {
      if (card) {
        publishedStores.set(storeIds[index], {
          ownerId: card.ownerId,
          industry: card.summary.industry,
        });
      }
    });
    const theirActive = new Map<string, string>();
    activeCampaigns.forEach((campaign, index) => {
      if (campaign) theirActive.set(brandIds[index], campaign.id);
    });
    const commissioners = [
      ...[...publishedStores.values()].map((store) => ({
        ownerId: store.ownerId,
        industry: store.industry,
      })),
      ...[...brandProfiles.entries()].map(([ownerId, profile]) => ({
        ownerId,
        industry: profile.industry,
      })),
    ];
    const visibleCommissioners = new Set(
      (await this.visibility.filterCommissioners(commissioners, viewerId)).map(
        (target) => target.ownerId,
      ),
    );

    const open = await this.repository.openRelations(
      refs.map((ref) => ({
        commissionerId: ref.commissionerId,
        creatorId: ref.creatorId,
      })),
    );

    const inputs = new Map<string, NextStepInput>();
    for (const ref of refs) {
      const ownerRole = roleOf(ref);
      const store = ref.storeId ? publishedStores.get(ref.storeId) : undefined;
      const visible =
        ownerRole === 'CREATOR'
          ? visibleCommissioners.has(ref.commissionerId) &&
            (ref.kind === 'BRAND_CONTRACT' || store !== undefined)
          : visibleCreators.has(`${ownerRole}:${ref.creatorId}`);
      inputs.set(ref.id, {
        ownerRole,
        counterpartKind: counterparts.get(ref.id)!.kind,
        counterpartId: counterparts.get(ref.id)!.userId,
        myActiveCampaignId,
        theirActiveCampaignId:
          ownerRole === 'CREATOR' && ref.kind === 'BRAND_CONTRACT'
            ? (theirActive.get(ref.commissionerId) ?? null)
            : null,
        entryCampaignId: ref.campaignId,
        theirPublishedStoreId:
          ownerRole === 'CREATOR' && ref.kind === 'STORE_OFFER' && store
            ? ref.storeId
            : null,
        visible,
        hasOpenRelation: open.has(partyKey(ref)),
      });
    }
    return inputs;
  }

  // 내 가게의 업종. 가게가 없으면(등록 전, 역할을 바꾼 뒤) null이라 아무도 보이지 않는 것으로 본다.
  private async myStore(userId: string): Promise<IndustryCategory | null> {
    try {
      return (await this.stores.requireMyStore(userId)).industry;
    } catch (error) {
      if (error instanceof AppError && error.code === 'NOT_FOUND') return null;
      throw error;
    }
  }
}
