import { Inject, Injectable, Logger } from '@nestjs/common';
import { Collaboration, CollaborationStage } from '@prisma/client';
import { CollaborationsRepository } from '../../collaborations/collaborations.repository';
import { Clock } from '../../common/clock';
import { AppError } from '../../common/errors/app-error';
import { ContractsService } from '../../contracts/contracts.service';
import {
  DRAFTS_BUCKET,
  StoragePort,
} from '../../integrations/storage/storage.port';
import { TermsVersionModel } from '../../terms/dto/terms-version.model';
import {
  maxDraftVersions,
  pieceKindFor,
  validateManifest,
} from '../production-rules';
import type { PieceManifest } from '../production-rules';
import { GuidesService } from '../guides/guides.service';
import { CreateDraftVersionDto } from './dto/create-draft-version.dto';
import {
  DraftOverviewModel,
  DraftVersionSummaryModel,
} from './dto/draft-overview.model';
import { DraftUploadModel } from './dto/draft-upload.model';
import { draftPath, extensionFor } from './draft-paths';
import { DraftsRepository } from './drafts.repository';
import type { DraftWithParts } from './drafts.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 계약이 맺어지기 전(또는 맺어지지 못하고 끝난) 단계: 초안 화면이 아직 없다.
const BEFORE_CONTRACT: CollaborationStage[] = [
  'INQUIRY',
  'MATCHED',
  'NEGOTIATING',
  'AGREED',
  'DROPPED',
];
// 승인 뒤의 단계. 새 초안·댓글·광고 표시 변경이 모두 막힌다.
const AFTER_APPROVAL: CollaborationStage[] = [
  'APPROVED',
  'PUBLISHED',
  'SETTLED',
];
// 초안을 올릴 수 있는 단계: 기획 방향 검토 요청 뒤(GUIDED)와 검토 중(REVIEWING).
const UPLOADABLE: CollaborationStage[] = ['GUIDED', 'REVIEWING'];

export const NOT_FOUND_MESSAGE = '협업을 찾을 수 없어요.';
export const EXHAUSTED_MESSAGE =
  '합의한 수정 횟수를 다 썼어요. 더 고치려면 브랜드가 수정을 허용해야 해요.';
export const REVISION_PENDING_MESSAGE =
  '기획 방향을 다시 검토 요청한 뒤 초안을 올릴 수 있어요.';

// 파일 번호를 뽑는 난수의 주입 토큰. 시험이 고정된 값으로 바꿔 끼운다.
export const DRAFT_RANDOM = Symbol('DRAFT_RANDOM');

export interface DraftContext {
  collaboration: Collaboration;
  terms: TermsVersionModel;
  role: 'COMMISSIONER' | 'CREATOR';
}

// 초안 올리기와 보기. 올리기 쪽은 협업 행을 잠근 트랜잭션 안에서 단계·허용 수를 다시 확인하고,
// 저장소·토큰 같은 외부 호출은 트랜잭션 밖에서 한다.
@Injectable()
export class DraftsService {
  private readonly logger = new Logger(DraftsService.name);

  constructor(
    private readonly drafts: DraftsRepository,
    private readonly collaborations: CollaborationsRepository,
    private readonly contracts: ContractsService,
    private readonly guides: GuidesService,
    private readonly storage: StoragePort,
    private readonly clock: Clock,
    @Inject(DRAFT_RANDOM) private readonly random: () => number,
  ) {}

  async overview(
    userId: string,
    collaborationId: string,
  ): Promise<DraftOverviewModel> {
    const ctx = await this.contextOfCollaboration(userId, collaborationId);
    const { collaboration, terms, role } = ctx;
    const submitted = await this.drafts.listSubmitted(collaboration.id);
    const uploading =
      role === 'CREATOR'
        ? await this.drafts.findUploading(collaboration.id)
        : null;
    const max = maxDraftVersions(
      terms.revisionScope,
      collaboration.extraRevisionsAllowed,
    );
    const exhausted = submitted.length >= max;
    const pending = await this.guides.pendingRevision(collaboration.id);
    return {
      format: terms.format,
      pieces: terms.pieces,
      maxVersions: max,
      usedVersions: submitted.length,
      exhausted,
      canUpload:
        role === 'CREATOR' &&
        UPLOADABLE.includes(collaboration.stage) &&
        !pending &&
        !exhausted,
      canAllowExtra:
        role === 'COMMISSIONER' &&
        collaboration.stage === 'REVIEWING' &&
        exhausted,
      uploading: uploading
        ? {
            draftId: uploading.id,
            version: uploading.version,
            createdAt: uploading.createdAt.toISOString(),
          }
        : null,
      versions: submitted.map(toSummary),
    };
  }

  // 새 판본을 만든다. 이미 올라가는 중인 판본이 있으면 버리고(파일도 지운다) 새로 시작한다.
  async create(
    userId: string,
    collaborationId: string,
    dto: CreateDraftVersionDto,
  ): Promise<DraftUploadModel> {
    const ctx = await this.contextOfCollaboration(userId, collaborationId);
    this.assertCreator(ctx.role);
    this.assertUploadable(ctx.collaboration.stage);
    await this.assertNoPendingRevision(ctx.collaboration.id);
    const manifest = dto.pieces as PieceManifest[];
    validateManifest(ctx.terms.format, ctx.terms.pieces, manifest);
    const kind = pieceKindFor(ctx.terms.format);

    const { created, abandonedPaths } = await this.drafts.transaction(
      async (tx) => {
        // 같은 협업의 올리기·완료·승인이 한 줄로 서게 한다. 허용 수와 판본 번호는 이 잠금 안에서 정한다.
        await this.collaborations.lock(ctx.collaboration.id, tx);
        const fresh = await this.collaborations.findById(
          ctx.collaboration.id,
          tx,
        );
        if (!fresh) throw new AppError('NOT_FOUND', NOT_FOUND_MESSAGE);
        this.assertUploadable(fresh.stage);
        const submitted = await this.drafts.countSubmitted(fresh.id, tx);
        const max = maxDraftVersions(
          ctx.terms.revisionScope,
          fresh.extraRevisionsAllowed,
        );
        if (submitted >= max) throw new AppError('CONFLICT', EXHAUSTED_MESSAGE);
        const abandoned = await this.drafts.abandonUploading(fresh.id, tx);
        // 판본 번호는 제출을 마친 수 + 1이라, 버려진 판본이 번호를 건너뛰게 하지 않는다.
        const version = submitted + 1;
        const row = await this.drafts.createVersion(
          {
            collaborationId: fresh.id,
            version,
            pieces: manifest.map((piece) => ({
              pieceIndex: piece.pieceIndex,
              kind,
              bodyText: kind === 'BLOG' ? (piece.bodyText ?? null) : null,
              durationSec:
                kind === 'VIDEO' ? (piece.durationSec ?? null) : null,
              files: piece.files.map((file, i) => ({
                ordinal: i + 1,
                path: draftPath(
                  fresh.id,
                  version,
                  piece.pieceIndex,
                  i + 1,
                  extensionFor(file.contentType),
                ),
                contentType: file.contentType,
                sizeBytes: file.sizeBytes,
              })),
            })),
          },
          tx,
        );
        return { created: row, abandonedPaths: abandoned };
      },
    );
    await this.removeFiles(abandonedPaths);
    return this.uploadsOf(created);
  }

  // 토큰이 만료된 뒤 이어 올리기를 다시 시작할 때 새 토큰을 준다.
  async reissueTokens(
    userId: string,
    draftId: string,
  ): Promise<DraftUploadModel> {
    const { draft } = await this.ownUploading(userId, draftId);
    return this.uploadsOf(draft);
  }

  async abandon(userId: string, draftId: string): Promise<void> {
    const { draft } = await this.ownUploading(userId, draftId);
    if (!(await this.drafts.markAbandoned(draft.id))) {
      throw new AppError('CONFLICT', '이미 제출했거나 취소한 초안이에요.');
    }
    await this.removeFiles(
      draft.pieces.flatMap((p) => p.files.map((f) => f.path)),
    );
  }

  // 당사자·브랜드 계약만. 아니면 존재도 드러내지 않고 404. 계약이 맺어지기 전이면 409.
  protected async contextOfCollaboration(
    userId: string,
    collaborationId: string,
  ): Promise<DraftContext> {
    const collaboration = UUID.test(collaborationId)
      ? await this.collaborations.findById(collaborationId)
      : null;
    return this.contextOf(userId, collaboration);
  }

  protected async contextOf(
    userId: string,
    collaboration: Collaboration | null,
  ): Promise<DraftContext> {
    if (
      !collaboration ||
      collaboration.kind !== 'BRAND_CONTRACT' ||
      (collaboration.commissionerId !== userId &&
        collaboration.creatorId !== userId)
    ) {
      throw new AppError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    const terms = BEFORE_CONTRACT.includes(collaboration.stage)
      ? null
      : await this.contracts.concludedTerms(collaboration.id);
    if (!terms) {
      throw new AppError(
        'CONFLICT',
        '계약이 맺어진 뒤에 초안을 올릴 수 있어요.',
      );
    }
    return {
      collaboration,
      terms,
      role: collaboration.creatorId === userId ? 'CREATOR' : 'COMMISSIONER',
    };
  }

  // 초안 id로 들어오는 길: 판본 → 협업 → 당사자 확인. 당사자가 아니면 판본이 있는지도 알리지 않는다.
  protected async contextOfDraft(
    userId: string,
    draftId: string,
  ): Promise<{ draft: DraftWithParts } & DraftContext> {
    const draft = UUID.test(draftId)
      ? await this.drafts.findById(draftId)
      : null;
    const collaboration = draft
      ? await this.collaborations.findById(draft.collaborationId)
      : null;
    const ctx = await this.contextOf(userId, collaboration);
    return { ...ctx, draft: draft! };
  }

  private async ownUploading(userId: string, draftId: string) {
    const found = await this.contextOfDraft(userId, draftId);
    this.assertCreator(found.role);
    if (found.draft.status !== 'UPLOADING') {
      throw new AppError('CONFLICT', '이미 제출했거나 취소한 초안이에요.');
    }
    return found;
  }

  protected assertCreator(role: DraftContext['role']): void {
    if (role !== 'CREATOR') {
      throw new AppError('FORBIDDEN', '크리에이터만 초안을 올릴 수 있어요.');
    }
  }

  protected assertUploadable(stage: CollaborationStage): void {
    if (stage === 'CONTRACTED') {
      throw new AppError(
        'CONFLICT',
        '기획 방향을 브랜드에 먼저 검토 요청해 주세요.',
      );
    }
    if (AFTER_APPROVAL.includes(stage)) {
      throw new AppError(
        'CONFLICT',
        '게시가 승인된 뒤에는 초안을 올릴 수 없어요.',
      );
    }
    if (!UPLOADABLE.includes(stage)) {
      throw new AppError('CONFLICT', '지금은 초안을 올릴 수 없어요.');
    }
  }

  protected async assertNoPendingRevision(
    collaborationId: string,
  ): Promise<void> {
    if (await this.guides.pendingRevision(collaborationId)) {
      throw new AppError('CONFLICT', REVISION_PENDING_MESSAGE);
    }
  }

  // 파일마다 이어 올리기 토큰을 발급한다. 토큰은 응답에만 싣고 로그에 남기지 않는다.
  private async uploadsOf(draft: DraftWithParts): Promise<DraftUploadModel> {
    const files = draft.pieces.flatMap((p) => p.files);
    const uploads = await Promise.all(
      files.map(async (file) => {
        const target = await this.storage.createResumableUpload(
          DRAFTS_BUCKET,
          file.path,
          file.contentType,
        );
        return {
          fileId: file.id,
          path: file.path,
          endpoint: target.endpoint,
          token: target.token,
          expiresAt: target.expiresAt.toISOString(),
        };
      }),
    );
    return { draftId: draft.id, version: draft.version, uploads };
  }

  // 버려진 판본의 파일 정리. 실패해도 요청은 성공이고, 남은 파일은 협업이 끝난 뒤 정리 작업이 지운다.
  protected async removeFiles(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    try {
      await this.storage.remove(DRAFTS_BUCKET, paths);
    } catch (error) {
      this.logger.warn(
        `버려진 초안 파일을 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }
}

export function toSummary(draft: DraftWithParts): DraftVersionSummaryModel {
  return {
    id: draft.id,
    version: draft.version,
    submittedAt: (draft.submittedAt ?? draft.createdAt).toISOString(),
    approvedAt: draft.approval?.approvedAt?.toISOString() ?? null,
    fileCodes: draft.pieces.flatMap((p) => (p.fileCode ? [p.fileCode] : [])),
  };
}
