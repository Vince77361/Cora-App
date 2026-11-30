// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.
import { Injectable } from '@nestjs/common';
import {
  CommentPositionKind,
  DraftComment,
  DraftPieceKind,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';

const WITH_PARTS = {
  pieces: {
    orderBy: { pieceIndex: 'asc' },
    include: { files: { orderBy: { ordinal: 'asc' } } },
  },
  approval: true,
} satisfies Prisma.DraftVersionInclude;

export type DraftWithParts = Prisma.DraftVersionGetPayload<{
  include: typeof WITH_PARTS;
}>;

export interface NewDraftFile {
  ordinal: number;
  path: string;
  contentType: string;
  sizeBytes: number;
}

export interface NewDraftPiece {
  pieceIndex: number;
  kind: DraftPieceKind;
  bodyText: string | null;
  durationSec: number | null;
  files: NewDraftFile[];
}

export interface NewDraftVersion {
  collaborationId: string;
  version: number;
  pieces: NewDraftPiece[];
}

// 초안 판본(draft_versions)과 그 편·파일·확인 기록 표. 쓰기는 모두 조건부 갱신이고, 바뀐 행이 0이면 false를 돌려 서비스가 409로 바꾼다.
@Injectable()
export class DraftsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private client(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(run);
  }

  findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DraftWithParts | null> {
    return this.client(tx).draftVersion.findUnique({
      where: { id },
      include: WITH_PARTS,
    });
  }

  // 제출을 마친 판본 수. 올라가는 중이거나 버려진 판본은 세지 않는다.
  countSubmitted(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    return this.client(tx).draftVersion.count({
      where: { collaborationId, status: 'SUBMITTED' },
    });
  }

  // 제출을 마친 판본, 최신이 먼저.
  listSubmitted(collaborationId: string): Promise<DraftWithParts[]> {
    return this.prisma.draftVersion.findMany({
      where: { collaborationId, status: 'SUBMITTED' },
      orderBy: { version: 'desc' },
      include: WITH_PARTS,
    });
  }

  // 올라가는 중인 판본은 협업마다 하나뿐이다(부분 유니크 인덱스).
  findUploading(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DraftWithParts | null> {
    return this.client(tx).draftVersion.findFirst({
      where: { collaborationId, status: 'UPLOADING' },
      include: WITH_PARTS,
    });
  }

  // 올라가는 중인 판본이 있으면 버려진 것으로 바꾸고, 저장소에서 지울 파일 경로를 돌려준다.
  async abandonUploading(
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<string[]> {
    const uploading = await this.findUploading(collaborationId, tx);
    if (!uploading) return [];
    const { count } = await tx.draftVersion.updateMany({
      where: { id: uploading.id, status: 'UPLOADING' },
      data: { status: 'ABANDONED' },
    });
    if (count !== 1) return [];
    return uploading.pieces.flatMap((p) => p.files.map((f) => f.path));
  }

  async markAbandoned(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await this.client(tx).draftVersion.updateMany({
      where: { id, status: 'UPLOADING' },
      data: { status: 'ABANDONED' },
    });
    return count === 1;
  }

  // 편의 collaborationId는 판본의 값을 그대로 복사한다. 파일 번호의 협업 안 유일 조건이 이 값에 기대는데
  // DB가 두 값이 같음을 보장하지 않으므로, 편을 만드는 길은 이 함수 하나뿐이고 다른 값을 받지 않는다.
  createVersion(
    input: NewDraftVersion,
    tx: Prisma.TransactionClient,
  ): Promise<DraftWithParts> {
    return tx.draftVersion.create({
      data: {
        collaborationId: input.collaborationId,
        version: input.version,
        status: 'UPLOADING',
        pieces: {
          create: input.pieces.map((piece) => ({
            collaborationId: input.collaborationId,
            pieceIndex: piece.pieceIndex,
            kind: piece.kind,
            bodyText: piece.bodyText,
            durationSec: piece.durationSec,
            files: { create: piece.files },
          })),
        },
      },
      include: WITH_PARTS,
    });
  }

  // 올라가는 중인 판본을 제출됨으로 바꾼다. 같은 판본을 두 번 마치려는 요청 중 하나만 1행을 바꾼다.
  async markSubmitted(
    id: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.draftVersion.updateMany({
      where: { id, status: 'UPLOADING' },
      data: { status: 'SUBMITTED', submittedAt: now },
    });
    return count === 1;
  }

  // 그 협업에서 이미 쓴 파일 번호(버려진 판본의 편은 번호가 없다).
  async takenFileCodes(
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<Set<string>> {
    const rows = await tx.draftPiece.findMany({
      where: { collaborationId, fileCode: { not: null } },
      select: { fileCode: true },
    });
    return new Set(rows.flatMap((r) => (r.fileCode ? [r.fileCode] : [])));
  }

  async setFileCode(
    pieceId: string,
    code: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.draftPiece.update({
      where: { id: pieceId },
      data: { fileCode: code },
    });
  }

  // 광고 표시 확인과 게시 승인 기록의 빈 행. 판본마다 하나다(유니크).
  async createApproval(
    draftVersionId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.draftApproval.create({ data: { draftVersionId } });
  }

  // 협업의 가장 최근 제출 판본. 제출된 판본이 없으면 null. 승인·댓글은 "이 판본이 아직 최신인가"를 이것으로 본다.
  async latestSubmitted(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<{ id: string; version: number } | null> {
    return this.client(tx).draftVersion.findFirst({
      where: { collaborationId, status: 'SUBMITTED' },
      orderBy: { version: 'desc' },
      select: { id: true, version: true },
    });
  }

  // 댓글을 편, 위치, 작성 시각 순으로. 본문 댓글(위치 없음)은 같은 편의 사진·초 댓글보다 앞에 둔다.
  listComments(draftVersionId: string): Promise<DraftComment[]> {
    return this.prisma.draftComment.findMany({
      where: { draftVersionId },
      orderBy: [
        { pieceIndex: 'asc' },
        { position: { sort: 'asc', nulls: 'first' } },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
  }

  createComment(
    input: {
      draftVersionId: string;
      pieceIndex: number;
      authorId: string;
      positionKind: CommentPositionKind;
      position: number | null;
      text: string;
    },
    tx: Prisma.TransactionClient,
  ): Promise<DraftComment> {
    return tx.draftComment.create({ data: input });
  }

  // 브랜드가 반응했다(댓글, 광고 표시 확인, 수정 허용). 제출 3일 뒤의 반응 알림이 이 시각을 본다.
  async touchBrandActivity(
    draftVersionId: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.draftApproval.updateMany({
      where: { draftVersionId },
      data: { lastBrandActivityAt: now },
    });
  }

  // 게시 승인. 양쪽이 광고 표시를 확인했고 아직 승인 전인 행만 바뀐다(아니면 0행이라 false).
  // 승인한 판본의 파일 번호를 사본으로 남기고, 승인도 브랜드의 반응이라 lastBrandActivityAt을 함께 채운다.
  async approve(
    draftVersionId: string,
    now: Date,
    fileCodes: string[],
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.draftApproval.updateMany({
      where: {
        draftVersionId,
        creatorAdConfirmedAt: { not: null },
        brandAdConfirmedAt: { not: null },
        approvedAt: null,
      },
      data: {
        approvedAt: now,
        approvedFileCodes: fileCodes,
        lastBrandActivityAt: now,
      },
    });
    return count === 1;
  }

  // 내 쪽 광고 표시 확인을 채우거나 지운다(at이 null이면 지움). 게시 승인 전에만 바뀐다: 승인된 행은 0행이라 false.
  // 브랜드의 확인은 반응이기도 해서 lastBrandActivityAt도 함께 채운다.
  async setAdConfirmation(
    draftVersionId: string,
    role: 'COMMISSIONER' | 'CREATOR',
    at: Date | null,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.draftApproval.updateMany({
      where: { draftVersionId, approvedAt: null },
      data:
        role === 'CREATOR'
          ? { creatorAdConfirmedAt: at }
          : { brandAdConfirmedAt: at, lastBrandActivityAt: now },
    });
    return count === 1;
  }

  // 이 번호보다 앞선 제출 판본의 id. 새 판본이 제출되면 이전 판본의 반응 알림 작업을 취소하는 데 쓴다.
  async submittedIdsBefore(
    collaborationId: string,
    version: number,
    tx: Prisma.TransactionClient,
  ): Promise<string[]> {
    const rows = await tx.draftVersion.findMany({
      where: { collaborationId, status: 'SUBMITTED', version: { lt: version } },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  // 협업이 끝난 시각: 끝낼 때 만든 보관함 줄의 endedAt(양쪽 줄이 같은 값이다). 줄이 없으면 null.
  // 보관함 표를 이 저장소가 직접 읽는다(보관함 모듈이 제작 모듈을 쓰지 않도록, 기존 R10 방식).
  async endedAtOf(collaborationId: string): Promise<Date | null> {
    const row = await this.prisma.keepEntry.findFirst({
      where: { collaborationId },
      orderBy: { endedAt: 'asc' },
      select: { endedAt: true },
    });
    return row?.endedAt ?? null;
  }

  // 아직 파일을 지우지 않은 판본과 그 파일 경로(올리는 중·버려진 판본 포함: 남은 조각도 함께 지운다). 파일이 없는 판본은 뺀다.
  async listUnpurgedFiles(
    collaborationId: string,
  ): Promise<{ id: string; paths: string[] }[]> {
    const rows = await this.prisma.draftVersion.findMany({
      where: { collaborationId, filesPurgedAt: null },
      orderBy: { version: 'asc' },
      select: {
        id: true,
        pieces: { select: { files: { select: { path: true } } } },
      },
    });
    return rows
      .map((row) => ({
        id: row.id,
        paths: row.pieces.flatMap((p) => p.files.map((f) => f.path)),
      }))
      .filter((row) => row.paths.length > 0);
  }

  // 지운 판본에 시각을 찍는다. 이미 찍힌 판본은 건드리지 않는다(다시 돌아도 처음 시각이 남는다).
  async markPurged(id: string, now: Date): Promise<boolean> {
    const { count } = await this.prisma.draftVersion.updateMany({
      where: { id, filesPurgedAt: null },
      data: { filesPurgedAt: now },
    });
    return count === 1;
  }
}
