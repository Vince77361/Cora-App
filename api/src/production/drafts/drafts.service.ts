import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  Collaboration,
  CollaborationStage,
  DraftComment,
  Prisma,
} from '@prisma/client';
import { BrandsService } from '../../brands/brands.service';
import { draftBrandReminderRunAt } from '../../collaborations/collaboration-jobs';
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
  commentAnchorLabel,
  maxDraftVersions,
  newFileCode,
  pieceKindFor,
  validateAnchor,
  validateManifest,
} from '../production-rules';
import type { PieceManifest } from '../production-rules';
import { GuidesService } from '../guides/guides.service';
import { CreateDraftCommentDto } from './dto/create-draft-comment.dto';
import { CreateDraftVersionDto } from './dto/create-draft-version.dto';
import { DraftCommentModel } from './dto/draft-comment.model';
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
// 서명 읽기 주소는 1시간만 쓸 수 있다.
export const READ_URL_TTL_SEC = 3600;

export const NOT_FOUND_MESSAGE = '협업을 찾을 수 없어요.';
export const DRAFT_NOT_FOUND_MESSAGE = '초안을 찾을 수 없어요.';
export const COMMENT_TOO_LONG_MESSAGE = '300자까지 남길 수 있어요.';
// 코드 포인트 기준이다: 보통 이모지는 한 글자지만 가족·국기 같은 결합 이모지는 여러 글자로 센다.
export const MAX_COMMENT_CHARS = 300;
export const COMMENT_BAD_CHAR_MESSAGE = '댓글에 쓸 수 없는 글자가 들어 있어요.';
// 줄바꿈(\n \r)과 탭을 뺀 제어 문자. NUL이 섞이면 Postgres 저장에서 500이 되므로 400으로 먼저 막는다.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
// 판본이 최신이 아니거나 게시가 승인된 뒤에 댓글·광고 표시 확인을 막는 문구. 승인 전의 다른 단계는 공통 문구다.
const REVIEW_REFUSALS = {
  comment: {
    approved: '게시가 승인된 뒤에는 댓글을 남길 수 없어요.',
    stale: '이전 판본에는 댓글을 남길 수 없어요.',
  },
  adDisclosure: {
    approved: '게시가 승인된 뒤에는 광고 표시 확인을 바꿀 수 없어요.',
    stale: '이전 판본의 광고 표시 확인은 바꿀 수 없어요.',
  },
  approve: {
    approved: '이미 게시를 승인했어요.',
    stale: (latest: { id: string; version: number }) =>
      new AppError('STALE_VERSION', '이전 판본이라 승인할 수 없어요', {
        latestVersion: latest.version,
        latestDraftId: latest.id,
      }),
  },
} as const;
export const AD_NOT_CONFIRMED_MESSAGE =
  '양쪽이 광고 표시를 확인해야 게시를 승인할 수 있어요.';
export const ALLOWANCE_LEFT_MESSAGE = '아직 올릴 수 있는 횟수가 남아 있어요.';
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
    private readonly brands: BrandsService,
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
    // 응답은 방금 올라간 단계(REVIEWING)로 계산한다. 위에서 읽은 협업은 그 전 단계다.
    return this.versionModel(
      submitted,
      {
        userId,
        role: found.role,
        collaboration: { ...collaboration, stage: 'REVIEWING' },
      },
      { sign: true, tolerateSigningFailure: true },
    );
  }

  // 당사자만 볼 수 있고 제출된 판본만이다. 주소는 당사자임을 확인한 뒤에만 서명한다.
  async getVersion(
    userId: string,
    draftId: string,
  ): Promise<DraftVersionModel> {
    const found = await this.submittedContextOfDraft(userId, draftId);
    return this.versionModel(found.draft, viewerOf(userId, found), {
      sign: true,
    });
  }

  // 댓글 한 개를 남긴다. 양쪽 모두 쓸 수 있고, 최신 판본이 검토 중일 때만이다.
  // 협업 행을 잠근 안에서 최신·단계를 다시 확인해, 그사이 새 판본이 제출되거나 승인되면 409가 된다.
  async comment(
    userId: string,
    draftId: string,
    dto: CreateDraftCommentDto,
  ): Promise<DraftCommentModel> {
    const found = await this.submittedContextOfDraft(userId, draftId);
    const { draft, collaboration, role } = found;
    const text = dto.text.trim();
    if (text.length === 0) {
      throw new AppError('VALIDATION_FAILED', '댓글을 입력해 주세요.');
    }
    if (CONTROL_CHARS.test(text)) {
      throw new AppError('VALIDATION_FAILED', COMMENT_BAD_CHAR_MESSAGE);
    }
    if (Array.from(text).length > MAX_COMMENT_CHARS) {
      throw new AppError('VALIDATION_FAILED', COMMENT_TOO_LONG_MESSAGE);
    }
    const piece = draft.pieces.find((p) => p.pieceIndex === dto.pieceIndex);
    if (!piece) {
      throw new AppError('VALIDATION_FAILED', '댓글을 남길 수 없는 위치예요.');
    }
    const position = dto.position ?? null;
    validateAnchor(
      {
        kind: piece.kind,
        durationSec: piece.durationSec,
        imageCount: piece.files.length,
      },
      { positionKind: dto.positionKind, position },
    );

    const created = await this.drafts.transaction(async (tx) => {
      await this.lockReviewable(
        draft,
        collaboration.id,
        REVIEW_REFUSALS.comment,
        tx,
      );
      const row = await this.drafts.createComment(
        {
          draftVersionId: draft.id,
          pieceIndex: dto.pieceIndex,
          authorId: userId,
          positionKind: dto.positionKind,
          position,
          text,
        },
        tx,
      );
      if (role === 'COMMISSIONER') {
        await this.drafts.touchBrandActivity(draft.id, this.clock.now(), tx);
      }
      return row;
    });
    await this.notifyCommented(
      collaboration,
      role,
      draft.id,
      created,
      commentAnchorLabel(piece.kind, created.positionKind, created.position),
    );
    const names = await this.authorNames(collaboration);
    return toCommentModel(created, userId, names);
  }

  // 내 쪽 "광고 표시를 확인했어요"를 켜거나 끈다. 상대의 확인은 건드리지 않고, 게시 승인 전 최신 판본에서만 바뀐다.
  async setAdDisclosure(
    userId: string,
    draftId: string,
    confirmed: boolean,
  ): Promise<DraftVersionModel> {
    const found = await this.submittedContextOfDraft(userId, draftId);
    const { draft, collaboration, role } = found;
    await this.drafts.transaction(async (tx) => {
      await this.lockReviewable(
        draft,
        collaboration.id,
        REVIEW_REFUSALS.adDisclosure,
        tx,
      );
      const now = this.clock.now();
      const changed = await this.drafts.setAdConfirmation(
        draft.id,
        role,
        confirmed ? now : null,
        now,
        tx,
      );
      // 승인된 행은 바뀌지 않는다(0행).
      if (!changed) {
        throw new AppError('CONFLICT', REVIEW_REFUSALS.adDisclosure.approved);
      }
    });
    return this.renderFresh(userId, draftId);
  }

  // 브랜드가 이 판본(v{n})의 게시를 승인한다. 양쪽이 광고 표시를 확인했을 때만이고, 보고 있던 판본이 아직 최신이어야 한다.
  // 협업 행을 잠근 한 트랜잭션에서 승인 기록·최신 여부·단계 전이(REVIEWING → APPROVED)를 함께 하므로,
  // 같은 때 들어온 새 판본 제출과는 어느 쪽이 먼저든 한쪽만 이긴다(진 쪽은 409).
  async approve(
    userId: string,
    draftId: string,
    version: number,
  ): Promise<DraftVersionModel> {
    const found = await this.submittedContextOfDraft(userId, draftId);
    const { draft, collaboration, role } = found;
    this.assertCommissioner(role, '브랜드만 게시를 승인할 수 있어요.');
    if (version !== draft.version) {
      throw new AppError('VALIDATION_FAILED', '판본 번호가 맞지 않아요.');
    }
    await this.drafts.transaction(async (tx) => {
      await this.lockReviewable(
        draft,
        collaboration.id,
        REVIEW_REFUSALS.approve,
        tx,
      );
      const current = await this.drafts.findById(draft.id, tx);
      const codes = (current?.pieces ?? []).map((p) => p.fileCode ?? '');
      const approved = await this.drafts.approve(
        draft.id,
        this.clock.now(),
        codes,
        tx,
      );
      if (!approved) {
        throw new AppError(
          'CONFLICT',
          current?.approval?.approvedAt
            ? REVIEW_REFUSALS.approve.approved
            : AD_NOT_CONFIRMED_MESSAGE,
        );
      }
      // 승인 기록을 바꾼 뒤에도 이 판본이 최신인지 한 번 더 본다(잠금 안이라 보통은 같다).
      const latest = await this.drafts.latestSubmitted(collaboration.id, tx);
      if (latest && latest.id !== draft.id) {
        throw REVIEW_REFUSALS.approve.stale(latest);
      }
      if (
        !(await this.collaborations.advance(
          collaboration.id,
          'REVIEWING',
          'APPROVED',
          {},
          tx,
        ))
      ) {
        throw new AppError('CONFLICT', '지금은 게시를 승인할 수 없어요.');
      }
    });
    await this.afterApproved(collaboration, draft);
    return this.renderFresh(userId, draftId);
  }

  // 허용한 수정 횟수를 다 쓴 검토 중인 협업에서, 브랜드가 크리에이터에게 한 번 더 올리게 한다.
  async allowExtra(
    userId: string,
    collaborationId: string,
  ): Promise<DraftOverviewModel> {
    const { collaboration, terms, role } = await this.contextOfCollaboration(
      userId,
      collaborationId,
    );
    this.assertCommissioner(role, '브랜드만 수정을 허용할 수 있어요.');
    const done = await this.drafts.transaction(async (tx) => {
      await this.collaborations.lock(collaboration.id, tx);
      const fresh = await this.collaborations.findById(collaboration.id, tx);
      if (!fresh) throw new AppError('NOT_FOUND', NOT_FOUND_MESSAGE);
      if (fresh.stage !== 'REVIEWING') {
        throw new AppError('CONFLICT', '지금은 수정을 허용할 수 없어요.');
      }
      const submitted = await this.drafts.countSubmitted(fresh.id, tx);
      const max = maxDraftVersions(
        terms.revisionScope,
        fresh.extraRevisionsAllowed,
      );
      if (submitted < max) {
        throw new AppError('CONFLICT', ALLOWANCE_LEFT_MESSAGE);
      }
      // 읽은 값과 같을 때만 하나 늘린다: 두 요청이 같은 값을 읽어도 하나만 1행을 바꾼다.
      if (
        !(await this.collaborations.allowExtraRevision(
          fresh.id,
          fresh.extraRevisionsAllowed,
          tx,
        ))
      ) {
        throw new AppError('CONFLICT', '이미 처리된 요청이에요.');
      }
      const latest = await this.drafts.latestSubmitted(fresh.id, tx);
      if (latest) {
        await this.drafts.touchBrandActivity(latest.id, this.clock.now(), tx);
      }
      return { latest, allowed: fresh.extraRevisionsAllowed + 1 };
    });
    await this.notifyExtraAllowed(collaboration, done.latest?.id, done.allowed);
    return this.overview(userId, collaborationId);
  }

  // 운영이 멈춘 협업을 검토 중(REVIEWING)으로 다시 열었을 때 브랜드 반응 알림을 다시 올린다.
  // 멈춘 동안 알림 시각이 지나면 처리기가 건너뛰어 작업이 끝나 버리므로, 최신 제출 판본의 작업을 같은 키로 다시 올린다.
  // 시각이 이미 지났으면 바로 돈다. 반응이 있었거나 최신이 아니면 처리기가 알아서 건너뛰고, 알림은 판본마다 한 번이다.
  async rescheduleBrandReminder(collaborationId: string): Promise<void> {
    const latest = await this.drafts.latestSubmitted(collaborationId);
    if (!latest) return;
    const draft = await this.drafts.findById(latest.id);
    if (!draft?.submittedAt) return;
    const now = this.clock.now();
    const runAt = draftBrandReminderRunAt(draft.submittedAt);
    await this.jobs.schedule(
      'draft-brand-reminder',
      { collaborationId, draftId: draft.id },
      new Date(Math.max(now.getTime(), runAt.getTime())),
      reactJobKey(draft.id),
    );
  }

  // 승인 뒤의 일: 반응 알림 작업 취소와 크리에이터 알림. 이미 커밋됐으니 어느 쪽이 실패해도 승인은 그대로다(3번 R22).
  private async afterApproved(
    collaboration: Collaboration,
    draft: DraftWithParts,
  ): Promise<void> {
    try {
      await this.jobs.cancel(reactJobKey(draft.id));
    } catch (error) {
      this.logger.warn(
        `초안 반응 알림 작업을 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    try {
      await this.notifications.notify({
        userId: collaboration.creatorId,
        role: 'CREATOR',
        kind: 'DRAFT_APPROVED',
        params: { version: draft.version },
        target: { kind: 'DRAFT_REVIEW', id: draft.id },
        dedupeKey: `draft-approved:${draft.id}`,
      });
    } catch (error) {
      this.logger.warn(
        `게시 승인 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  private async notifyExtraAllowed(
    collaboration: Collaboration,
    latestDraftId: string | undefined,
    allowed: number,
  ): Promise<void> {
    // 제출된 판본이 없으면 알림이 열 화면이 없다. 협업 id를 판본 id 자리에 싣지 않고 건너뛴다.
    if (!latestDraftId) return;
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
        kind: 'DRAFT_EXTRA_ALLOWED',
        actor,
        target: { kind: 'DRAFT_REVIEW', id: latestDraftId },
        dedupeKey: `draft-extra:${collaboration.id}:${allowed}`,
      });
    } catch (error) {
      this.logger.warn(
        `수정 허용 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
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
        if (!(await this.isFullyUploaded(file))) {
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
        // 제출 3일 뒤 날짜의 한국 시간 10:00(방해 금지 시간에 걸려 사라지지 않게). 지난 시각이면 바로 돈다.
        draftBrandReminderRunAt(draft.submittedAt ?? this.clock.now()),
        reactJobKey(draft.id),
      );
    } catch (error) {
      this.logger.warn(
        `초안 반응 알림 작업을 올리지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    // 이전 판본의 작업 취소는 새 작업 등록과 무관하다. 등록이 실패해도 건너뛰지 않는다.
    try {
      for (const id of previousIds) await this.jobs.cancel(reactJobKey(id));
    } catch (error) {
      this.logger.warn(
        `이전 초안의 반응 알림 작업을 지우지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 판본 응답. 파일 읽기 주소는 sign일 때만 1시간짜리로 서명한다. 버튼 칸(댓글·확인·승인)은 보는 사람의 역할과
  // 최신 여부·협업 단계로 정한다. 서버가 다시 확인하므로 이 값은 화면이 버튼을 켜고 끄는 안내일 뿐이다.
  private async versionModel(
    draft: DraftWithParts,
    viewer: Viewer,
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
    const latest = await this.drafts.latestSubmitted(draft.collaborationId);
    const approval = draft.approval;
    const comments = await this.drafts.listComments(draft.id);
    const names =
      comments.length > 0 ? await this.authorNames(viewer.collaboration) : null;
    const isLatest = latest?.id === draft.id;
    // 최신 판본이 검토 중이고 게시 승인 전일 때만 댓글과 광고 표시 확인을 바꿀 수 있다.
    const open =
      isLatest &&
      viewer.collaboration.stage === 'REVIEWING' &&
      !approval?.approvedAt;
    const bothConfirmed =
      !!approval?.creatorAdConfirmedAt && !!approval?.brandAdConfirmedAt;
    return {
      id: draft.id,
      collaborationId: draft.collaborationId,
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
      comments: names
        ? comments.map((c) => toCommentModel(c, viewer.userId, names))
        : [],
      approval: {
        creatorAdConfirmed: !!approval?.creatorAdConfirmedAt,
        brandAdConfirmed: !!approval?.brandAdConfirmedAt,
        approvedAt: approval?.approvedAt?.toISOString() ?? null,
        approvedFileCodes: approval?.approvedFileCodes ?? [],
      },
      isLatest,
      canComment: open,
      canConfirmAd: open,
      canApprove: open && viewer.role === 'COMMISSIONER' && bothConfirmed,
    };
  }

  // 댓글 쓴 사람의 활동 이름. 프로필이 지워졌으면 역할 이름으로 대신한다.
  private async authorNames(collaboration: Collaboration): Promise<Authors> {
    const [brand, creator] = await Promise.all([
      this.brands.getActor(collaboration.commissionerId),
      this.creators.getActor(collaboration.creatorId),
    ]);
    return {
      brandId: collaboration.commissionerId,
      names: new Map([
        [collaboration.commissionerId, brand?.name ?? '브랜드'],
        [collaboration.creatorId, creator?.name ?? '크리에이터'],
      ]),
    };
  }

  // 댓글을 받은 상대에게 알린다. 알림이 실패해도 댓글은 이미 남았다(3번 R22). 로그에는 오류 이름만 남기고 댓글 글은 남기지 않는다.
  private async notifyCommented(
    collaboration: Collaboration,
    writerRole: DraftContext['role'],
    draftId: string,
    comment: DraftComment,
    where: string,
  ): Promise<void> {
    try {
      const toBrand = writerRole === 'CREATOR';
      await this.notifications.notify({
        userId: toBrand
          ? collaboration.commissionerId
          : collaboration.creatorId,
        role: toBrand ? 'BRAND' : 'CREATOR',
        kind: 'DRAFT_COMMENTED',
        params: { where },
        target: { kind: 'DRAFT_REVIEW', id: draftId },
        dedupeKey: `draft-comment:${comment.id}`,
      });
    } catch (error) {
      this.logger.warn(
        `초안 댓글 알림을 남기지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  // 협업 행을 잠그고, 이 판본이 아직 최신이고 협업이 검토 중인지 다시 확인한다(트랜잭션 안에서만 부른다).
  // 새 판본 제출·게시 승인도 같은 잠금을 잡으므로, 어느 쪽이 먼저든 한쪽만 통과한다.
  private async lockReviewable(
    draft: DraftWithParts,
    collaborationId: string,
    refusals: {
      approved: string;
      stale: string | ((latest: { id: string; version: number }) => AppError);
    },
    tx: Prisma.TransactionClient,
  ): Promise<Collaboration> {
    await this.collaborations.lock(collaborationId, tx);
    const fresh = await this.collaborations.findById(collaborationId, tx);
    if (!fresh) throw new AppError('NOT_FOUND', NOT_FOUND_MESSAGE);
    if (AFTER_APPROVAL.includes(fresh.stage)) {
      throw new AppError('CONFLICT', refusals.approved);
    }
    if (fresh.stage !== 'REVIEWING') {
      throw new AppError('CONFLICT', '지금은 초안을 검토할 수 없어요.');
    }
    const latest = await this.drafts.latestSubmitted(collaborationId, tx);
    if (latest?.id !== draft.id) {
      if (latest && typeof refusals.stale === 'function') {
        throw refusals.stale(latest);
      }
      throw new AppError(
        'CONFLICT',
        typeof refusals.stale === 'string'
          ? refusals.stale
          : '이전 판본이에요.',
      );
    }
    return fresh;
  }

  // 바뀐 뒤의 판본을 다시 읽어 응답으로 돌려준다. 이미 커밋된 일이라 주소 서명이 실패해도 주소만 비운다.
  private async renderFresh(
    userId: string,
    draftId: string,
  ): Promise<DraftVersionModel> {
    const found = await this.submittedContextOfDraft(userId, draftId);
    return this.versionModel(found.draft, viewerOf(userId, found), {
      sign: true,
      tolerateSigningFailure: true,
    });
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
    const { draft, collaboration } = await this.ownUploading(userId, draftId);
    // 승인 뒤나 방향 수정 요청 중에는 마칠 수 없는 판본이라 새 토큰을 내주지 않는다. 버리는 길(abandon)은 막지 않는다.
    this.assertUploadable(collaboration.stage);
    await this.assertNoPendingRevision(collaboration.id);
    return this.uploadsOf(draft, true);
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

  // 제출된 판본만 보고 고치는 길(읽기·댓글·광고 표시·승인). 올라가는 중이거나 버려진 판본은 당사자에게도 없는 것으로 답한다.
  protected async submittedContextOfDraft(
    userId: string,
    draftId: string,
  ): Promise<{ draft: DraftWithParts } & DraftContext> {
    const found = await this.contextOfDraft(userId, draftId);
    if (found.draft.status !== 'SUBMITTED') {
      throw new AppError('NOT_FOUND', DRAFT_NOT_FOUND_MESSAGE);
    }
    return found;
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

  protected assertCommissioner(
    role: DraftContext['role'],
    message: string,
  ): void {
    if (role !== 'COMMISSIONER') throw new AppError('FORBIDDEN', message);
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
  // skipUploaded(토큰 재발급)면 저장소가 선언한 크기·형식 그대로 가진 파일은 토큰을 주지 않고 uploadedFileIds로 알린다:
  // Storage는 이미 있는 객체에 서명 업로드 주소를 만들어 주지 않고(중복 오류), 그 파일은 다시 올릴 필요도 없다.
  // 크기나 형식이 다른 객체는 "올라감"으로 치지 않는다(300MB 방어선은 complete의 검사가 그대로 지킨다).
  private async uploadsOf(
    draft: DraftWithParts,
    skipUploaded = false,
  ): Promise<DraftUploadModel> {
    const files = draft.pieces.flatMap((p) => p.files);
    const entries = await Promise.all(
      files.map(async (file) => {
        if (skipUploaded && (await this.isFullyUploaded(file))) {
          return { fileId: file.id, upload: null };
        }
        const target = await this.storage.createResumableUpload(
          DRAFTS_BUCKET,
          file.path,
          file.contentType,
        );
        return {
          fileId: file.id,
          upload: {
            fileId: file.id,
            path: file.path,
            endpoint: target.endpoint,
            token: target.token,
            expiresAt: target.expiresAt.toISOString(),
          },
        };
      }),
    );
    return {
      draftId: draft.id,
      version: draft.version,
      uploads: entries.flatMap((e) => (e.upload ? [e.upload] : [])),
      uploadedFileIds: entries.filter((e) => !e.upload).map((e) => e.fileId),
    };
  }

  // complete가 보는 것과 같은 기준: 저장소의 실제 크기가 선언과 같고 형식이 같다.
  private async isFullyUploaded(file: {
    path: string;
    sizeBytes: number;
    contentType: string;
  }): Promise<boolean> {
    const stat = await this.storage.stat(DRAFTS_BUCKET, file.path);
    return (
      stat !== null &&
      stat.sizeBytes === file.sizeBytes &&
      baseType(stat.contentType) === file.contentType
    );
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

// 판본 응답을 계산할 때 보는 사람과 그 순간의 협업.
interface Viewer {
  userId: string;
  role: DraftContext['role'];
  collaboration: Collaboration;
}

const viewerOf = (userId: string, found: DraftContext): Viewer => ({
  userId,
  role: found.role,
  collaboration: found.collaboration,
});

// 댓글을 쓴 두 당사자: 브랜드 id와 id별 활동 이름.
interface Authors {
  brandId: string;
  names: Map<string, string>;
}

function toCommentModel(
  row: DraftComment,
  viewerId: string,
  authors: Authors,
): DraftCommentModel {
  const fromBrand = row.authorId === authors.brandId;
  return {
    id: row.id,
    pieceIndex: row.pieceIndex,
    positionKind: row.positionKind,
    position: row.position,
    authorRole: fromBrand ? 'COMMISSIONER' : 'CREATOR',
    authorName: authors.names.get(row.authorId) ?? '상대',
    mine: row.authorId === viewerId,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
  };
}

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
