import { Injectable, Logger } from '@nestjs/common';
import { Collaboration, CollaborationStage } from '@prisma/client';
import { BrandsService } from '../../brands/brands.service';
import { CampaignsService } from '../../campaigns/campaigns.service';
import { CollaborationsRepository } from '../../collaborations/collaborations.repository';
import { Clock } from '../../common/clock';
import { AppError } from '../../common/errors/app-error';
import { ContractsService } from '../../contracts/contracts.service';
import { CreatorsService } from '../../creators/creators.service';
import { ContentDraftPort } from '../../integrations/content-draft/content-draft.port';
import { NotificationsService } from '../../notifications/notifications.service';
import { PrinciplesService } from '../../principles/principles.service';
import { TermsVersionModel } from '../../terms/dto/terms-version.model';
import {
  brandDecides,
  creatorDecides,
  guideEditAllowed,
} from '../production-rules';
import { ProductionGuideModel } from './dto/production-guide.model';
import { revisionRequestAllowed, toGuideModel } from './guide-view';
import { GuidesRepository } from './guides.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NOT_EDITABLE = '기획 방향을 더 고칠 수 없어요.';
// 장면을 만들지 못했을 때(AI 장애) 크리에이터가 바로 고칠 수 있게 두는 평범한 세 장면.
const FALLBACK_SCENES = ['도입', '제품 사용', '마무리'];
// 계약이 맺어지기 전(또는 맺어지지 못하고 끝난) 단계: 가이드가 아직 없다.
const BEFORE_CONTRACT: CollaborationStage[] = [
  'INQUIRY',
  'MATCHED',
  'NEGOTIATING',
  'AGREED',
  'DROPPED',
];

interface Context {
  collaboration: Collaboration;
  terms: TermsVersionModel;
  role: ProductionGuideModel['myRole'];
}

// 기획 가이드: 크리에이터의 작업본(나만 보는 초안)과 브랜드에게 보이는 사본을 따로 두고,
// 검토 요청만 사본을 만들고 단계를 올린다. 모든 쓰기는 shareCount·단계에 건 조건부 갱신이고, 알림은 커밋 뒤 try/catch로 보낸다(3번 R22).
@Injectable()
export class GuidesService {
  private readonly logger = new Logger(GuidesService.name);

  constructor(
    private readonly guides: GuidesRepository,
    private readonly collaborations: CollaborationsRepository,
    private readonly contracts: ContractsService,
    private readonly campaigns: CampaignsService,
    private readonly principles: PrinciplesService,
    private readonly brands: BrandsService,
    private readonly creators: CreatorsService,
    private readonly drafts: ContentDraftPort,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
  ) {}

  async get(
    userId: string,
    collaborationId: string,
  ): Promise<ProductionGuideModel> {
    const ctx = await this.context(userId, collaborationId);
    let row = await this.guides.find(ctx.collaboration.id);
    // 크리에이터가 처음 읽을 때만 행을 만든다. 브랜드가 읽는 것은 행을 만들지도, 장면을 생성하지도 않는다.
    if (!row && ctx.role === 'CREATOR') {
      await this.ensureRow(ctx, true);
      row = await this.guides.find(ctx.collaboration.id);
    }
    return this.model(ctx, row);
  }

  // "나만 보는 초안 저장": 작업본과 저장 시각만 바꾼다. 횟수 제한이 없고 단계도 알림도 건드리지 않는다.
  async saveDraft(
    userId: string,
    collaborationId: string,
    scenes: string[],
  ): Promise<ProductionGuideModel> {
    const ctx = await this.context(userId, collaborationId);
    const seen = await this.assertEditable(ctx);
    await this.ensureRow(ctx, false);
    const saved = await this.guides.saveDraft(
      ctx.collaboration.id,
      seen,
      scenes,
      this.clock.now(),
    );
    if (!saved) throw new AppError('CONFLICT', NOT_EDITABLE);
    return this.model(ctx, await this.guides.find(ctx.collaboration.id));
  }

  // "브랜드에 검토 요청": 한 트랜잭션에서 사본을 만들고(shareCount 조건부 증가), 첫 요청이면 CONTRACTED → GUIDED로 올린다.
  async requestReview(
    userId: string,
    collaborationId: string,
    scenes: string[],
  ): Promise<ProductionGuideModel> {
    const ctx = await this.context(userId, collaborationId);
    const seen = await this.assertEditable(ctx);
    await this.ensureRow(ctx, false);
    const { collaboration } = ctx;
    const now = this.clock.now();
    await this.guides.transaction(async (tx) => {
      if (!(await this.guides.share(collaboration.id, seen, scenes, now, tx))) {
        throw new AppError('CONFLICT', NOT_EDITABLE);
      }
      // 다시 요청(GUIDED → GUIDED)은 단계를 바꾸지 않지만, 그사이 멈춤 같은 다른 전이가 없었는지 같은 조건부 갱신으로 확인한다.
      const from =
        collaboration.stage === 'CONTRACTED' ? 'CONTRACTED' : 'GUIDED';
      if (
        !(await this.collaborations.advance(
          collaboration.id,
          from,
          'GUIDED',
          {},
          tx,
        ))
      ) {
        throw new AppError('CONFLICT', NOT_EDITABLE);
      }
    });
    await this.notifyReviewRequested(collaboration, seen + 1);
    return this.model(
      { ...ctx, collaboration: { ...collaboration, stage: 'GUIDED' } },
      await this.guides.find(collaboration.id),
    );
  }

  // "방향 수정 요청": 브랜드만, 수정 범위가 GUIDE_1일 때 한 번.
  async requestRevision(
    userId: string,
    collaborationId: string,
  ): Promise<ProductionGuideModel> {
    const ctx = await this.context(userId, collaborationId);
    if (ctx.role !== 'COMMISSIONER') {
      throw new AppError(
        'FORBIDDEN',
        '브랜드만 기획 방향 수정을 요청할 수 있어요.',
      );
    }
    const { collaboration } = ctx;
    const row = await this.guides.find(collaboration.id);
    const allowed = revisionRequestAllowed(
      ctx.terms.revisionScope,
      collaboration.stage,
      row,
      row ? await this.guides.hasSubmittedDraft(collaboration.id) : false,
    );
    if (!allowed) {
      throw new AppError('CONFLICT', '기획 방향 수정을 요청할 수 없어요.');
    }
    await this.guides.transaction(async (tx) => {
      if (
        !(await this.guides.markRevisionRequested(
          collaboration.id,
          this.clock.now(),
          tx,
        ))
      ) {
        throw new AppError('CONFLICT', '기획 방향 수정을 요청할 수 없어요.');
      }
      if (
        !(await this.collaborations.advance(
          collaboration.id,
          'GUIDED',
          'GUIDED',
          {},
          tx,
        ))
      ) {
        throw new AppError('CONFLICT', '기획 방향 수정을 요청할 수 없어요.');
      }
    });
    await this.notifyRevisionRequested(collaboration);
    return this.model(ctx, await this.guides.find(collaboration.id));
  }

  // 방향 수정 요청이 걸려 있다(요청은 왔고 크리에이터가 아직 다시 검토 요청하지 않았다). 초안 올리기가 이 동안 막힌다(Task 5).
  async pendingRevision(collaborationId: string): Promise<boolean> {
    const row = await this.guides.find(collaborationId);
    return !!row && row.revisionRequestedAt !== null && row.shareCount === 1;
  }

  // 당사자·브랜드 계약만. 아니면 존재도 드러내지 않고 404. 계약 뒤의 단계가 아니면 409.
  private async context(
    userId: string,
    collaborationId: string,
  ): Promise<Context> {
    const collaboration = UUID.test(collaborationId)
      ? await this.collaborations.findById(collaborationId)
      : null;
    if (
      !collaboration ||
      collaboration.kind !== 'BRAND_CONTRACT' ||
      (collaboration.commissionerId !== userId &&
        collaboration.creatorId !== userId)
    ) {
      throw new AppError('NOT_FOUND', '협업을 찾을 수 없어요.');
    }
    const terms = BEFORE_CONTRACT.includes(collaboration.stage)
      ? null
      : await this.contracts.concludedTerms(collaboration.id);
    if (!terms) {
      throw new AppError(
        'CONFLICT',
        '계약이 맺어진 뒤에 기획 방향을 정리할 수 있어요.',
      );
    }
    return {
      collaboration,
      terms,
      role: collaboration.creatorId === userId ? 'CREATOR' : 'COMMISSIONER',
    };
  }

  // 크리에이터만, 그리고 지금 고칠 수 있을 때만. 읽은 shareCount를 돌려줘 쓰기의 기대값으로 쓴다.
  private async assertEditable(ctx: Context): Promise<number> {
    if (ctx.role !== 'CREATOR') {
      throw new AppError(
        'FORBIDDEN',
        '크리에이터만 기획 방향을 정리할 수 있어요.',
      );
    }
    const row = await this.guides.find(ctx.collaboration.id);
    const g = {
      shareCount: row?.shareCount ?? 0,
      revisionRequestedAt: row?.revisionRequestedAt ?? null,
    };
    if (!guideEditAllowed(g, ctx.collaboration.stage)) {
      throw new AppError('CONFLICT', NOT_EDITABLE);
    }
    return g.shareCount;
  }

  private async model(
    ctx: Context,
    row: Awaited<ReturnType<GuidesRepository['find']>>,
  ): Promise<ProductionGuideModel> {
    const { collaboration, terms, role } = ctx;
    return toGuideModel({
      collaborationId: collaboration.id,
      title: terms.title,
      termsVersion: terms.version,
      role,
      stage: collaboration.stage,
      revisionScope: terms.revisionScope,
      row,
      fresh: row
        ? { brandDecides: [], creatorDecides: [] }
        : await this.columns(collaboration),
      hasSubmittedDraft:
        role === 'COMMISSIONER' && row
          ? await this.guides.hasSubmittedDraft(collaboration.id)
          : false,
    });
  }

  // 두 열: 캠페인의 꼭 담을 것 + 고정 두 줄, 크리에이터의 협업 원칙 + 고정 두 줄.
  private async columns(collaboration: Collaboration) {
    const campaign = collaboration.campaignId
      ? await this.campaigns.getById(collaboration.campaignId)
      : null;
    const principles = await this.principles.find(collaboration.creatorId);
    return {
      brandDecides: brandDecides(campaign?.mustInclude ?? []),
      creatorDecides: creatorDecides(principles),
    };
  }

  // 행이 없으면 만든다. 동시에 둘이 만들어도 유니크 + skipDuplicates로 하나만 남는다.
  // generate가 true일 때만 장면을 생성한다(처음 읽기). 쓰기 길은 본문이 곧 작업본이라 생성하지 않는다.
  private async ensureRow(ctx: Context, generate: boolean): Promise<void> {
    const { collaboration, terms } = ctx;
    if (await this.guides.find(collaboration.id)) return;
    const cols = await this.columns(collaboration);
    let scenes: string[] = [];
    if (generate) {
      const brand = await this.brands.getActor(collaboration.commissionerId);
      try {
        scenes = await this.drafts.generateGuideScenes({
          title: terms.title,
          format: terms.format,
          brandName: brand?.name ?? '브랜드',
          mustInclude: cols.brandDecides.slice(0, -2),
        });
      } catch (error) {
        // 외부 AI 장애는 읽기를 막지 않는다. 이름만 남긴다.
        this.logger.warn(
          `장면을 만들지 못해 기본 장면을 써요: ${error instanceof Error ? error.name : 'unknown'}`,
        );
        scenes = [...FALLBACK_SCENES];
      }
    }
    await this.guides.createIfAbsent({
      collaborationId: collaboration.id,
      termsVersion: terms.version,
      brandDecides: cols.brandDecides,
      creatorDecides: cols.creatorDecides,
      scenes,
    });
  }

  private async notifyReviewRequested(
    collaboration: Collaboration,
    shareCount: number,
  ): Promise<void> {
    try {
      const actor = (await this.creators.getActor(collaboration.creatorId)) ?? {
        userId: collaboration.creatorId,
        name: '크리에이터',
        photoPath: null,
      };
      await this.notifications.notify({
        userId: collaboration.commissionerId,
        role: 'BRAND',
        kind: 'GUIDE_REVIEW_REQUESTED',
        actor,
        target: { kind: 'GUIDE', id: collaboration.id },
        dedupeKey: `guide-review:${collaboration.id}:${shareCount}`,
      });
    } catch (error) {
      this.logger.warn(
        `기획 방향 검토 요청 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  private async notifyRevisionRequested(
    collaboration: Collaboration,
  ): Promise<void> {
    try {
      const actor = (await this.brands.getActor(
        collaboration.commissionerId,
      )) ?? {
        userId: collaboration.commissionerId,
        name: '브랜드',
        photoPath: null,
      };
      await this.notifications.notify({
        userId: collaboration.creatorId,
        role: 'CREATOR',
        kind: 'GUIDE_REVISION_REQUESTED',
        actor,
        target: { kind: 'GUIDE', id: collaboration.id },
        dedupeKey: `guide-revision:${collaboration.id}`,
      });
    } catch (error) {
      this.logger.warn(
        `기획 방향 수정 요청 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }
}
