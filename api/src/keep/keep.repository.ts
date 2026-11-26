import { Injectable } from '@nestjs/common';
import {
  CollaborationKind,
  CollaborationStage,
  ConversationStatus,
  DeliveryStatus,
  DropReason,
  KeepDropReason,
  KeepEntry,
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

// 보관함 줄과 그 협업의 당사자·가게·캠페인(상대와 맥락을 읽는 데 필요한 칸만).
export type KeepEntryWithCollaboration = KeepEntry & {
  collaboration: {
    id: string;
    kind: CollaborationKind;
    commissionerId: string;
    creatorId: string;
    storeId: string | null;
    campaignId: string | null;
  };
};

const WITH_COLLABORATION = {
  collaboration: {
    select: {
      id: true,
      kind: true,
      commissionerId: true,
      creatorId: true,
      storeId: true,
      campaignId: true,
    },
  },
} as const;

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
  // 납품 확인 행의 상태. 행이 없으면 null이다(보관함 사유 규칙 R19가 읽는다).
  deliveryStatus: DeliveryStatus | null;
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

  async findCollaboration(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<EndedCollaborationRow | null> {
    const row = await this.client(tx).collaboration.findFirst({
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
        deliveryConfirmation: { select: { status: true, deletedAt: true } },
      },
    });
    if (!row) return null;
    const { deliveryConfirmation, ...rest } = row;
    return {
      ...rest,
      deliveryStatus: deliveryConfirmation?.deletedAt
        ? null
        : (deliveryConfirmation?.status ?? null),
    };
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

  // 정리할 초안 파일이 남아 있을 수 있는가: 올리는 중이거나 제출을 마친 초안이 있거나, 상태와 무관하게 파일 행이 있는 판본이 있다.
  // 버려진 판본도 파일 지우기가 Storage 오류로 실패했거나 옛 토큰으로 끝까지 올라갔다면 파일이 남는다(그 행이 경로 기록이다).
  // 초안 표는 제작 모듈의 것이라 이 저장소가 직접 센다(R10). DraftVersionStatus에 파일이 남는 새 상태가 생겨도 파일 행으로 잡힌다.
  async hasLiveDraft(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const count = await this.client(tx).draftVersion.count({
      where: {
        collaborationId,
        OR: [
          { status: { in: ['SUBMITTED', 'UPLOADING'] } },
          { pieces: { some: { files: { some: {} } } } },
        ],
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

  // 내 줄 전부. 끝난 지 최근인 것부터(같은 시각이면 id 순).
  listForOwner(ownerId: string): Promise<KeepEntryWithCollaboration[]> {
    return this.prisma.keepEntry.findMany({
      where: { ownerId, collaboration: { deletedAt: null } },
      include: WITH_COLLABORATION,
      orderBy: [{ endedAt: 'desc' }, { id: 'asc' }],
    });
  }

  // 내 줄 하나. 남의 줄이거나 없으면 null이다(주인 id를 걸어 읽는다).
  findOwned(
    ownerId: string,
    id: string,
  ): Promise<KeepEntryWithCollaboration | null> {
    return this.prisma.keepEntry.findFirst({
      where: { id, ownerId, collaboration: { deletedAt: null } },
      include: WITH_COLLABORATION,
    });
  }

  // 전체 탭에 보이는 줄의 수: 이번만 할래요(want_again = false)를 고른 완료 줄만 뺀다. NULL은 센다.
  countAll(ownerId: string): Promise<number> {
    return this.prisma.keepEntry.count({
      where: {
        ownerId,
        collaboration: { deletedAt: null },
        OR: [{ kind: 'DROPPED' }, { wantAgain: null }, { wantAgain: true }],
      },
    });
  }

  // 보낸 칸만 바꾼다(null이면 비운다). 주인 id를 함께 걸어 남의 줄은 바뀌지 않는다.
  async updateValues(
    id: string,
    ownerId: string,
    patch: { availableFrom?: Date | null; hopeFee?: number | null },
    now: Date,
  ): Promise<void> {
    await this.prisma.keepEntry.updateMany({
      where: { id, ownerId },
      data: { ...patch, updatedAt: now },
    });
  }

  // 내가 회고를 남긴 협업. 회고 표는 다른 모듈의 것이라 직접 읽고, 작성자 id를 건다(상대의 회고는 읽지 않는다).
  async retrospectiveIds(
    authorId: string,
    collaborationIds: string[],
  ): Promise<Set<string>> {
    const rows = await this.prisma.retrospective.findMany({
      where: { authorId, collaborationId: { in: collaborationIds } },
      select: { collaborationId: true },
    });
    return new Set(rows.map((row) => row.collaborationId));
  }

  // 체결된 계약이 있는 협업("계약 보기"를 열 수 있다).
  async concludedContractIds(collaborationIds: string[]): Promise<Set<string>> {
    const rows = await this.prisma.contract.findMany({
      where: {
        collaborationId: { in: collaborationIds },
        status: 'CONCLUDED',
        deletedAt: null,
      },
      select: { collaborationId: true },
    });
    return new Set(rows.map((row) => row.collaborationId));
  }

  // 협업마다 대화방(id와 상태). 방이 없는 협업은 맵에 없다. 대화방 표는 다른 모듈의 것이라 직접 읽는다(R10).
  async rooms(
    collaborationIds: string[],
  ): Promise<Map<string, { id: string; status: ConversationStatus }>> {
    const rows = await this.prisma.conversation.findMany({
      where: { collaborationId: { in: collaborationIds }, deletedAt: null },
      select: { id: true, collaborationId: true, status: true },
    });
    // 협업 id로 찾았으니 null은 없다. 오퍼 방이 생겨 칸이 null 허용이 되어 타입을 좁히려고 거른다.
    return new Map(
      rows.flatMap((row) =>
        row.collaborationId
          ? [[row.collaborationId, { id: row.id, status: row.status }] as const]
          : [],
      ),
    );
  }

  // 인사 글 만들기의 하루 횟수를 확보한다. 한도(사용자당 하루)는 그 사람의 모든 줄의 오늘 횟수를 더해서 센다.
  // 한 사람의 줄을 모두 잠근 트랜잭션 안에서 "합이 한도 미만일 때만" 이 줄의 횟수를 올리므로, 같은 사람의 요청이
  // 줄이 달라도 동시에 와서 한도를 넘지 못한다. 다른 날(today는 한국 날짜 YYYY-MM-DD)이면 이 줄은 1로 시작한다.
  // 한도를 넘었으면(바뀐 행 0) false다.
  async claimGreeting(
    ownerId: string,
    id: string,
    today: string,
    now: Date,
    limit: number,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM keep_entries WHERE owner_id = ${ownerId}::uuid
        ORDER BY id FOR UPDATE`;
      const rows = await tx.$queryRaw<{ id: string }[]>`
        UPDATE keep_entries
        SET greetings_on_day = CASE
              WHEN greeting_day = ${today}::date THEN greetings_on_day + 1
              ELSE 1
            END,
            greeting_day = ${today}::date,
            updated_at = ${now}::timestamptz
        WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid
          AND (SELECT COALESCE(SUM(greetings_on_day), 0)
               FROM keep_entries
               WHERE owner_id = ${ownerId}::uuid
                 AND greeting_day = ${today}::date) < ${limit}
        RETURNING id`;
      return rows.length === 1;
    });
  }

  // 글을 만들지 못했을 때 확보한 횟수를 돌려준다(오늘 확보한 횟수가 있을 때만).
  async releaseGreeting(
    id: string,
    ownerId: string,
    today: string,
    now: Date,
  ): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE keep_entries
      SET greetings_on_day = greetings_on_day - 1, updated_at = ${now}::timestamptz
      WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid
        AND greeting_day = ${today}::date AND greetings_on_day > 0`;
  }
}
