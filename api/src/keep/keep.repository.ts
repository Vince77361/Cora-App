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

// 끝난 단계. 이 단계의 협업은 "끝나지 않은 협업"으로 세지 않는다.
const END_STAGES: CollaborationStage[] = [
  'SETTLED',
  'REFUNDED',
  'CANCELLED',
  'DROPPED',
];

// 맡기는 쪽(사장님·브랜드)과 크리에이터 두 사람. 협업·오퍼·지원이 모두 이 두 사람 사이의 것이다.
export interface PartyPair {
  commissionerId: string;
  creatorId: string;
}

export const partyKey = (pair: PartyPair): string =>
  `${pair.commissionerId}:${pair.creatorId}`;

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

  // 두 사람 사이에 아직 끝나지 않은 일이 있는 쌍(partyKey)을 돌려준다: 끝나지 않은 협업, 답을 기다리는 오퍼(SENT),
  // 답을 기다리는 지원(APPLIED). "다음 걸음"을 보여 줄지 정하는 데 쓰고, 읽기만 한다.
  // 오퍼·지원·가게는 다른 모듈의 표라 이 저장소가 직접 읽는다(R10).
  async openRelations(pairs: PartyPair[]): Promise<Set<string>> {
    const unique = [
      ...new Map(pairs.map((pair) => [partyKey(pair), pair])).values(),
    ];
    if (unique.length === 0) return new Set();
    const storeSide = unique.map((p) => ({
      creatorId: p.creatorId,
      store: { ownerId: p.commissionerId },
    }));
    const [collaborations, offers, applications] = await Promise.all([
      this.prisma.collaboration.findMany({
        where: {
          deletedAt: null,
          stage: { notIn: END_STAGES },
          OR: unique.map((p) => ({
            commissionerId: p.commissionerId,
            creatorId: p.creatorId,
          })),
        },
        select: { commissionerId: true, creatorId: true },
      }),
      this.prisma.offer.findMany({
        where: { deletedAt: null, status: 'SENT', OR: storeSide },
        select: { creatorId: true, store: { select: { ownerId: true } } },
      }),
      this.prisma.application.findMany({
        where: { deletedAt: null, status: 'APPLIED', OR: storeSide },
        select: { creatorId: true, store: { select: { ownerId: true } } },
      }),
    ]);
    const open = new Set<string>();
    for (const row of collaborations) open.add(partyKey(row));
    for (const row of [...offers, ...applications]) {
      open.add(
        partyKey({
          commissionerId: row.store.ownerId,
          creatorId: row.creatorId,
        }),
      );
    }
    return open;
  }
}
