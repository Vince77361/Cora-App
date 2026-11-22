import { Injectable } from '@nestjs/common';
import {
  CollaborationKind,
  CollaborationStage,
  DropReason,
  KeepDropReason,
  KeepKind,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// 끝난 협업의 줄을 만드는 데 필요한 칸만 읽는다.
export interface EndedCollaborationRow {
  id: string;
  kind: CollaborationKind;
  stage: CollaborationStage;
  fundedAt: Date | null;
  commissionerId: string;
  creatorId: string;
  dropReason: DropReason | null;
  droppedById: string | null;
  stageBeforeHalt: CollaborationStage | null;
}

export interface NewKeepEntry {
  ownerId: string;
  counterpartId: string;
  collaborationId: string;
  kind: KeepKind;
  dropReason: KeepDropReason | null;
  endedAt: Date;
}

// 보관함 줄의 저장소. 협업 행은 이 모듈 밖의 모듈(collaborations)을 import하지 않으려고 여기서 직접 읽는다(읽기만 한다).
@Injectable()
export class KeepRepository {
  constructor(private readonly prisma: PrismaService) {}

  private client(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  findCollaboration(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<EndedCollaborationRow | null> {
    return this.client(tx).collaboration.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        kind: true,
        stage: true,
        fundedAt: true,
        commissionerId: true,
        creatorId: true,
        dropReason: true,
        droppedById: true,
        stageBeforeHalt: true,
      },
    });
  }

  // INSERT ... ON CONFLICT DO NOTHING으로 넣는다(skipDuplicates). 같은 (소유자, 협업) 줄이 이미 있으면 건드리지 않는다.
  // 유일 제약 위반을 예외로 받으면 호출한 쪽(협업을 끝내는) 트랜잭션이 통째로 중단되므로 예외가 나지 않는 방식이어야 한다.
  // 실제로 들어간 줄 수를 돌려준다.
  async insertEntries(
    entries: NewKeepEntry[],
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    if (entries.length === 0) return 0;
    const { count } = await this.client(tx).keepEntry.createMany({
      data: entries,
      skipDuplicates: true,
    });
    return count;
  }

  // 올리는 중이거나 제출을 마친 초안이 있는가(버려진 초안은 파일이 남지 않으니 센 것이 아니다).
  async hasLiveDraft(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const count = await this.client(tx).draftVersion.count({
      where: {
        collaborationId,
        status: { in: ['SUBMITTED', 'UPLOADING'] },
      },
    });
    return count > 0;
  }
}
