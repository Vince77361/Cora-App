import { Injectable } from '@nestjs/common';
import { DraftPieceKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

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
}
