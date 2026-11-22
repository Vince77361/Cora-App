import { Inject, Injectable, Logger } from '@nestjs/common';
import { Collaboration, CollaborationStage, Prisma } from '@prisma/client';
import { CollaborationsRepository } from '../../collaborations/collaborations.repository';
import { Clock } from '../../common/clock';
import { AppError } from '../../common/errors/app-error';
import { ContractsService } from '../../contracts/contracts.service';
import { CreatorsService } from '../../creators/creators.service';
import { JobScheduler } from '../../jobs/job-scheduler';
import { NotificationsService } from '../../notifications/notifications.service';
import {
  DRAFTS_BUCKET,
  StoragePort,
} from '../../integrations/storage/storage.port';
import { TermsVersionModel } from '../../terms/dto/terms-version.model';
import {
  maxDraftVersions,
  newFileCode,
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
import { DraftVersionModel } from './dto/draft-version.model';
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

export const NOT_UPLOADED_MESSAGE = '아직 다 올라가지 않았어요.';
export const DRAFT_DONE_MESSAGE = '이미 제출했거나 취소한 초안이에요.';
export const BRAND_REMINDER_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
// 서명 읽기 주소는 1시간만 쓸 수 있다.
export const READ_URL_TTL_SEC = 3600;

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
    private readonly creators: CreatorsService,
    private readonly notifications: NotificationsService,
    private readonly jobs: JobScheduler,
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

  // 제출을 마친다. 저장소의 실제 파일을 확인한 뒤, 한 트랜잭션에서 제출됨으로 바꾸고 파일 번호를 붙이고 단계를 올린다.
  async complete(userId: string, draftId: string): Promise<DraftVersionModel> {
    const found = await this.contextOfDraft(userId, draftId);
    this.assertCreator(found.role);
    const { draft, collaboration, terms } = found;
    if (draft.status !== 'UPLOADING') {
      throw new AppError('CONFLICT', DRAFT_DONE_MESSAGE);
    }
    this.assertUploadable(collaboration.stage);
    await this.assertNoPendingRevision(collaboration.id);
    await this.assertUploaded(draft);

    // 파일 번호가 겹쳐 유니크 위반이 나면 번호를 새로 뽑아 처음부터 다시 한다. 협업 행을 잠가 두어 보통은 겹치지 않는다.
    let submitted: DraftWithParts | null = null;
    let previousIds: string[] = [];
    for (let attempt = 1; submitted === null; attempt += 1) {
      try {
        const done = await this.drafts.transaction((tx) =>
          this.submit(draft, terms, collaboration.id, tx),
        );
        submitted = done.row;
        previousIds = done.previousIds;
      } catch (error) {
        if (attempt >= 3 || !isUniqueViolation(error)) throw error;
      }
    }
    await this.afterSubmitted(submitted, collaboration, previousIds);
    return this.versionModel(submitted, {
      sign: true,
      tolerateSigningFailure: true,
    });
  }

  // 당사자만 볼 수 있고 제출된 판본만이다. 주소는 당사자임을 확인한 뒤에만 서명한다.
  async getVersion(
    userId: string,
    draftId: string,
  ): Promise<DraftVersionModel> {
    const { draft } = await this.contextOfDraft(userId, draftId);
    if (draft.status !== 'SUBMITTED') {
      throw new AppError('NOT_FOUND', '초안을 찾을 수 없어요.');
    }
    return this.versionModel(draft, { sign: true });
  }

  private async submit(
    draft: DraftWithParts,
    terms: TermsVersionModel,
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ row: DraftWithParts; previousIds: string[] }> {
    // 같은 협업의 올리기·완료·승인이 한 줄로 선다. 단계와 허용 수는 이 잠금 안에서 다시 읽는다.
    await this.collaborations.lock(collaborationId, tx);
    const fresh = await this.collaborations.findById(collaborationId, tx);
    if (!fresh) throw new AppError('NOT_FOUND', NOT_FOUND_MESSAGE);
    this.assertUploadable(fresh.stage);
    if (!(await this.drafts.markSubmitted(draft.id, this.clock.now(), tx))) {
      throw new AppError('CONFLICT', DRAFT_DONE_MESSAGE);
    }
    const count = await this.drafts.countSubmitted(collaborationId, tx);
    const max = maxDraftVersions(
      terms.revisionScope,
      fresh.extraRevisionsAllowed,
    );
    if (count > max) throw new AppError('CONFLICT', EXHAUSTED_MESSAGE);
    // 첫 판본이면 GUIDED → REVIEWING. 아니면 REVIEWING → REVIEWING으로, 그사이 승인 같은 다른 전이가 없었는지만 확인한다.
    if (
      !(await this.collaborations.advance(
        collaborationId,
        fresh.stage,
        'REVIEWING',
        {},
        tx,
      ))
    ) {
      throw new AppError('CONFLICT', '지금은 초안을 올릴 수 없어요.');
    }
    // 단계를 건드린 뒤에 다시 읽는다: 방향 수정 요청이 먼저 커밋됐다면 여기서 보이고, 나중이면 그쪽의 조건부 갱신이 0행이 된다.
    await this.assertNoPendingRevision(collaborationId);

    const taken = await this.drafts.takenFileCodes(collaborationId, tx);
    for (const piece of draft.pieces) {
      const code = newFileCode(this.random, taken);
      taken.add(code);
      await this.drafts.setFileCode(piece.id, code, tx);
    }
    await this.drafts.createApproval(draft.id, tx);
    const previousIds = await this.drafts.submittedIdsBefore(
      collaborationId,
      draft.version,
      tx,
    );
    const row = await this.drafts.findById(draft.id, tx);
    return { row: row!, previousIds };
  }

  // 저장소가 가진 실제 크기·형식이 선언과 같은지 본다. 선언만 믿으면 300MB를 넘는 파일을 막을 수 없다.
  private async assertUploaded(draft: DraftWithParts): Promise<void> {
    for (const piece of draft.pieces) {
      for (const file of piece.files) {
        const stat = await this.storage.stat(DRAFTS_BUCKET, file.path);
        if (
          !stat ||
          stat.sizeBytes !== file.sizeBytes ||
          baseType(stat.contentType) !== file.contentType
        ) {
          throw new AppError('CONFLICT', NOT_UPLOADED_MESSAGE);
        }
      }
    }
  }

  // 커밋 뒤의 일: 브랜드 알림, 반응 알림 작업, 이전 판본의 작업 취소. 어느 것이 실패해도 이미 제출은 끝났다(3번 R22).
  private async afterSubmitted(
    draft: DraftWithParts,
    collaboration: Collaboration,
    previousIds: string[],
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
        kind: 'DRAFT_SUBMITTED',
        actor,
        params: { version: draft.version },
        target: { kind: 'DRAFT_REVIEW', id: draft.id },
        dedupeKey: `draft-submitted:${draft.id}`,
      });
    } catch (error) {
      this.logger.warn(
        `초안 제출 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    try {
      await this.jobs.schedule(
        'draft-brand-reminder',
        { collaborationId: collaboration.id, draftId: draft.id },
        new Date(
          (draft.submittedAt ?? this.clock.now()).getTime() +
            BRAND_REMINDER_DAYS * DAY_MS,
        ),
        reactJobKey(draft.id),
      );
      for (const id of previousIds) await this.jobs.cancel(reactJobKey(id));
    } catch (error) {
      this.logger.warn(
        `초안 반응 알림 작업을 올리거나 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 판본 응답. 파일 읽기 주소는 sign일 때만 1시간짜리로 서명한다. 댓글·확인·승인 버튼은 Task 6이 채우기 전까지 비어 있거나 false다.
  private async versionModel(
    draft: DraftWithParts,
    options: { sign: boolean; tolerateSigningFailure?: boolean },
  ): Promise<DraftVersionModel> {
    const purged = draft.filesPurgedAt !== null;
    let urls: Map<string, string | null>;
    let expires: Date | null = null;
    try {
      urls = await this.signAll(draft, options.sign && !purged);
      if (options.sign && !purged) {
        expires = new Date(
          this.clock.now().getTime() + READ_URL_TTL_SEC * 1000,
        );
      }
    } catch (error) {
      if (!options.tolerateSigningFailure) throw error;
      // 제출은 이미 커밋됐다. 주소를 만들지 못해도 응답은 주소 없이 돌려주고, 화면이 다시 읽으면 된다.
      this.logger.warn(
        `초안 읽기 주소를 만들지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      urls = new Map();
    }
    const latest = await this.drafts.latestSubmittedVersion(
      draft.collaborationId,
    );
    const approval = draft.approval;
    return {
      id: draft.id,
      version: draft.version,
      submittedAt: (draft.submittedAt ?? draft.createdAt).toISOString(),
      filesPurged: purged,
      urlsExpireAt: urls.size > 0 && expires ? expires.toISOString() : null,
      pieces: draft.pieces.map((piece) => {
        const files = piece.files;
        const url = (path: string) => urls.get(path) ?? null;
        return {
          pieceIndex: piece.pieceIndex,
          fileCode: piece.fileCode ?? '',
          kind: piece.kind,
          video:
            piece.kind === 'VIDEO'
              ? {
                  url: files[0] ? url(files[0].path) : null,
                  durationSec: piece.durationSec ?? 0,
                }
              : null,
          images: piece.kind === 'VIDEO' ? [] : files.map((f) => url(f.path)),
          bodyText: piece.bodyText,
        };
      }),
      comments: [],
      approval: {
        creatorAdConfirmed: !!approval?.creatorAdConfirmedAt,
        brandAdConfirmed: !!approval?.brandAdConfirmedAt,
        approvedAt: approval?.approvedAt?.toISOString() ?? null,
        approvedFileCodes: approval?.approvedFileCodes ?? [],
      },
      isLatest: latest === draft.version,
      canComment: false,
      canConfirmAd: false,
      canApprove: false,
    };
  }

  private async signAll(
    draft: DraftWithParts,
    sign: boolean,
  ): Promise<Map<string, string | null>> {
    const urls = new Map<string, string | null>();
    if (!sign) return urls;
    const paths = draft.pieces.flatMap((p) => p.files.map((f) => f.path));
    const signed = await Promise.all(
      paths.map((path) =>
        this.storage.signedReadUrl(DRAFTS_BUCKET, path, READ_URL_TTL_SEC),
      ),
    );
    paths.forEach((path, i) => urls.set(path, signed[i]));
    return urls;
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
      throw new AppError('CONFLICT', DRAFT_DONE_MESSAGE);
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
      throw new AppError('CONFLICT', DRAFT_DONE_MESSAGE);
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

const reactJobKey = (draftId: string): string => `draft-react:${draftId}`;

// 저장소가 돌려주는 형식에 ;charset 같은 덧말이 붙어도 같은 형식으로 본다.
function baseType(contentType: string): string {
  return contentType.split(';')[0].trim().toLowerCase();
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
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
