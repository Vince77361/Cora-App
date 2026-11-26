import { Injectable } from '@nestjs/common';
import {
  CollaborationKind,
  CollaborationStage,
  DeliveryStatus,
  EvidenceSource,
  OpsAuditLog,
  Prisma,
  ReportReason,
  ReportTargetKind,
  SettlementStatus,
  TransferStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// 관리자 웹 읽기 화면(설계 2026-11-25 관리자 웹 4장 W3~W6·W8)의 읽기 전용 질의. Prisma는 여기서만 쓴다.
// 다른 모듈의 저장소를 부르지 않고 표를 직접 읽는다(OpsRepository가 show를 위해 여러 표를 읽는 것과 같은 방식).
// 쓰기는 하지 않는다. 전화번호·이메일·계좌·주소 열은 select하지 않는다(응답에 실수로 섞이지 않게 읽지도 않는다).

export interface PageCursor {
  at: Date;
  id: string;
}

// 목록 줄에 필요한 협업 값. 제목은 가게 이름(가게 오퍼) 또는 캠페인·브랜드 이름(브랜드 계약)에서 만든다.
export interface CollaborationRecord {
  id: string;
  kind: CollaborationKind;
  stage: CollaborationStage;
  haltedReason: string | null;
  submitDueAt: Date | null;
  countingEndsAt: Date | null;
  updatedAt: Date;
  offerId: string | null;
  storeName: string | null;
  campaignHeadline: string | null;
  brandName: string | null;
  // 납품 확인 행(가게 오퍼). 없으면 null.
  delivery: { status: DeliveryStatus; confirmDueAt: Date } | null;
  // 보관을 시작시킨 승인 결제의 보관액. 없으면 null.
  escrowAmount: number | null;
}

export interface CollaborationPageQuery {
  // null이면 모든 단계.
  stages: CollaborationStage[] | null;
  // 소문자 uuid 앞부분. 형식은 DTO가 이미 확인했다(16진수와 '-'만).
  idPrefix: string | null;
  after: PageCursor | null;
  take: number;
}

export interface ReportRecord {
  id: string;
  createdAt: Date;
  targetKind: ReportTargetKind;
  reason: ReportReason;
  detail: string | null;
  // 대화방 신고면 그 방의 협업. 제안 단계의 오퍼 방, 사용자 신고는 null.
  collaborationId: string | null;
  // 대화방 신고면 그 방 id(사람 정보가 아니다). 제안 단계 방은 협업이 없어 이 id로만 대화 보기(W7)에 닿는다(Ruling A11 개정).
  conversationId: string | null;
}

// 협업 제목을 만들 값. 정산·지급·환급 줄이 함께 싣는다.
export interface TitleSource {
  kind: CollaborationKind;
  storeName: string | null;
  campaignHeadline: string | null;
  brandName: string | null;
}

export interface SettlementRecord extends TitleSource {
  id: string;
  collaborationId: string;
  status: SettlementStatus;
  evidenceSource: EvidenceSource;
  payoutAmount: number;
  refundAmount: number;
  confirmDueAt: Date | null;
  createdAt: Date;
}

export interface TransferRecord extends TitleSource {
  id: string;
  collaborationId: string;
  status: TransferStatus;
  amount: number;
  // 지급만 있다(환급은 null).
  scheduledFor: Date | null;
  createdAt: Date;
}

export interface Counted<T> {
  count: number;
  items: T[];
}

const TITLE_SELECT = {
  kind: true,
  store: { select: { name: true } },
  campaign: { select: { headline: true } },
  commissioner: { select: { brandProfile: { select: { name: true } } } },
} satisfies Prisma.CollaborationSelect;

const COLLABORATION_SELECT = {
  ...TITLE_SELECT,
  id: true,
  stage: true,
  haltedReason: true,
  submitDueAt: true,
  countingEndsAt: true,
  updatedAt: true,
  offerId: true,
  fundedAt: true,
  deliveryConfirmation: {
    select: { status: true, confirmDueAt: true, deletedAt: true },
  },
  // 보관을 시작시킨 결제를 고르려고 PG 거래가 있는 승인 결제를 오래된 순으로 읽는다(PaymentsRepository.mapFundingPayments와 같은 조건).
  payments: {
    where: {
      status: 'APPROVED',
      pgTransactionId: { not: null },
      deletedAt: null,
    },
    select: { amountEscrow: true, approvedAt: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.CollaborationSelect;

const REPORT_SELECT = {
  id: true,
  createdAt: true,
  targetKind: true,
  targetId: true,
  reason: true,
  detail: true,
} satisfies Prisma.ReportSelect;
type ReportRow = Prisma.ReportGetPayload<{ select: typeof REPORT_SELECT }>;

const AUDIT_SELECT = {
  id: true,
  createdAt: true,
  command: true,
  collaborationId: true,
  operator: true,
  reason: true,
} satisfies Prisma.OpsAuditLogSelect;
export type AuditRecord = Pick<
  OpsAuditLog,
  'id' | 'createdAt' | 'command' | 'collaborationId' | 'operator' | 'reason'
>;

type TitleRow = Prisma.CollaborationGetPayload<{ select: typeof TITLE_SELECT }>;
type CollaborationRow = Prisma.CollaborationGetPayload<{
  select: typeof COLLABORATION_SELECT;
}>;

function titleSourceOf(row: TitleRow): TitleSource {
  return {
    kind: row.kind,
    storeName: row.store?.name ?? null,
    campaignHeadline: row.campaign?.headline ?? null,
    brandName: row.commissioner.brandProfile?.name ?? null,
  };
}

function toCollaborationRecord(row: CollaborationRow): CollaborationRecord {
  // 승인 시각이 보관 시작 시각과 같은 결제만 보관액의 근거다. 못 찾으면 null이다: 협업에 반영되지 못한 승인 결제
  // (refund-payment 대상)의 금액을 보관액처럼 보이지 않게 가장 오래된 승인 결제로 물러서지 않는다.
  const funding = row.payments.find(
    (p) =>
      p.approvedAt !== null &&
      row.fundedAt !== null &&
      p.approvedAt.getTime() === row.fundedAt.getTime(),
  );
  const delivery = row.deliveryConfirmation;
  return {
    ...titleSourceOf(row),
    id: row.id,
    stage: row.stage,
    haltedReason: row.haltedReason,
    submitDueAt: row.submitDueAt,
    countingEndsAt: row.countingEndsAt,
    updatedAt: row.updatedAt,
    offerId: row.offerId,
    delivery:
      delivery && delivery.deletedAt === null
        ? { status: delivery.status, confirmDueAt: delivery.confirmDueAt }
        : null,
    escrowAmount: funding?.amountEscrow ?? null,
  };
}

// (created_at, id) 내림차순 페이지의 "이 커서 다음" 조건. 같은 시각이면 id로 가른다.
// 신고·감사 기록의 where(ReportWhereInput, OpsAuditLogWhereInput)에 그대로 펼쳐 넣을 수 있는 모양이다.
interface CreatedBefore {
  OR?: [{ createdAt: { lt: Date } }, { createdAt: Date; id: { lt: string } }];
}

function createdBefore(after: PageCursor | null): CreatedBefore {
  if (!after) return {};
  return {
    OR: [
      { createdAt: { lt: after.at } },
      { createdAt: after.at, id: { lt: after.id } },
    ],
  };
}

@Injectable()
export class AdminReadRepository {
  constructor(private readonly prisma: PrismaService) {}

  // id 앞부분 검색은 uuid 열을 글자로 바꿔 LIKE로 본다(Prisma 필터로는 uuid 앞부분 일치를 못 쓴다).
  // 그래서 이 쪽의 id만 직접 SQL로 고르고, 줄의 값은 아래 Prisma 질의로 읽는다.
  async collaborationPage(
    query: CollaborationPageQuery,
  ): Promise<CollaborationRecord[]> {
    const where: Prisma.Sql[] = [Prisma.sql`deleted_at IS NULL`];
    if (query.stages) {
      if (query.stages.length === 0) return [];
      where.push(Prisma.sql`stage::text IN (${Prisma.join(query.stages)})`);
    }
    if (query.idPrefix) {
      where.push(Prisma.sql`id::text LIKE ${`${query.idPrefix}%`}`);
    }
    if (query.after) {
      where.push(
        Prisma.sql`(updated_at, id) < (${query.after.at.toISOString()}::timestamptz, ${query.after.id}::uuid)`,
      );
    }
    const ids = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id::text AS id FROM collaborations
      WHERE ${Prisma.join(where, ' AND ')}
      ORDER BY updated_at DESC, id DESC
      LIMIT ${query.take}`;
    return this.collaborationsByIds(ids.map((r) => r.id));
  }

  async collaboration(id: string): Promise<CollaborationRecord | null> {
    const row = await this.prisma.collaboration.findFirst({
      where: { id, deletedAt: null },
      select: COLLABORATION_SELECT,
    });
    return row ? toCollaborationRecord(row) : null;
  }

  // 멈춘 협업. 납품 이의(사유 DELIVERY_DISPUTED)는 따로 센다: disputed가 true면 그것만, false면 그것을 뺀 나머지.
  // 사유가 NULL인 멈춤도 "나머지"에 든다(NOT (사유 = X)는 NULL을 빼므로 OR로 적는다).
  async haltedCollaborations(
    disputeReason: string,
    disputed: boolean,
    take: number,
  ): Promise<Counted<CollaborationRecord>> {
    const where: Prisma.CollaborationWhereInput = {
      stage: 'HALTED',
      deletedAt: null,
      ...(disputed
        ? { haltedReason: disputeReason }
        : {
            OR: [
              { haltedReason: null },
              { haltedReason: { not: disputeReason } },
            ],
          }),
    };
    const [count, rows] = await Promise.all([
      this.prisma.collaboration.count({ where }),
      this.prisma.collaboration.findMany({
        where,
        select: COLLABORATION_SELECT,
        // 오래 멈춘 것부터(처리할 일 목록).
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        take,
      }),
    ]);
    return { count, items: rows.map(toCollaborationRecord) };
  }

  async openReports(take: number): Promise<Counted<ReportRecord>> {
    const where: Prisma.ReportWhereInput = {
      resolvedAt: null,
      deletedAt: null,
    };
    const [count, rows] = await Promise.all([
      this.prisma.report.count({ where }),
      this.prisma.report.findMany({
        where,
        select: REPORT_SELECT,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take,
      }),
    ]);
    return { count, items: await this.withCollaborations(rows) };
  }

  // 신고 목록(최근부터). resolved가 true면 처리된 것, false면 미처리.
  async reportPage(query: {
    resolved: boolean;
    after: PageCursor | null;
    take: number;
  }): Promise<ReportRecord[]> {
    const rows = await this.prisma.report.findMany({
      where: {
        deletedAt: null,
        resolvedAt: query.resolved ? { not: null } : null,
        ...createdBefore(query.after),
      },
      select: REPORT_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.take,
    });
    return this.withCollaborations(rows);
  }

  async settlements(
    where: { status: SettlementStatus; evidenceSource?: EvidenceSource },
    take: number,
  ): Promise<Counted<SettlementRecord>> {
    const filter: Prisma.SettlementWhereInput = { ...where, deletedAt: null };
    const [count, rows] = await Promise.all([
      this.prisma.settlement.count({ where: filter }),
      this.prisma.settlement.findMany({
        where: filter,
        select: {
          id: true,
          collaborationId: true,
          status: true,
          evidenceSource: true,
          payoutAmount: true,
          refundAmount: true,
          confirmDueAt: true,
          createdAt: true,
          collaboration: { select: TITLE_SELECT },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take,
      }),
    ]);
    return {
      count,
      items: rows.map(({ collaboration, ...s }) => ({
        ...s,
        ...titleSourceOf(collaboration),
      })),
    };
  }

  // 실패한 지급과 지급일이 지났는데 아직 대기인 지급.
  async payoutsToRetry(
    now: Date,
    take: number,
  ): Promise<Counted<TransferRecord>> {
    const where: Prisma.PayoutWhereInput = {
      deletedAt: null,
      OR: [
        { status: 'FAILED' },
        { status: 'PENDING', scheduledFor: { lt: now } },
      ],
    };
    const [count, rows] = await Promise.all([
      this.prisma.payout.count({ where }),
      this.prisma.payout.findMany({
        where,
        select: {
          id: true,
          collaborationId: true,
          status: true,
          amount: true,
          scheduledFor: true,
          createdAt: true,
          collaboration: { select: TITLE_SELECT },
        },
        orderBy: [{ scheduledFor: 'asc' }, { id: 'asc' }],
        take,
      }),
    ]);
    return {
      count,
      items: rows.map(({ collaboration, ...p }) => ({
        ...p,
        ...titleSourceOf(collaboration),
      })),
    };
  }

  async refundsToRetry(take: number): Promise<Counted<TransferRecord>> {
    const where: Prisma.RefundWhereInput = {
      deletedAt: null,
      status: { in: ['PENDING', 'FAILED'] },
    };
    const [count, rows] = await Promise.all([
      this.prisma.refund.count({ where }),
      this.prisma.refund.findMany({
        where,
        select: {
          id: true,
          collaborationId: true,
          status: true,
          amount: true,
          createdAt: true,
          collaboration: { select: TITLE_SELECT },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take,
      }),
    ]);
    return {
      count,
      items: rows.map(({ collaboration, ...r }) => ({
        ...r,
        scheduledFor: null,
        ...titleSourceOf(collaboration),
      })),
    };
  }

  // 감사 기록(최근부터). detail(JSON)은 읽지 않는다: 명령마다 모양이 달라 무엇이 들었는지 이 화면이 보장할 수 없다.
  auditPage(query: {
    after: PageCursor | null;
    take: number;
  }): Promise<AuditRecord[]> {
    return this.prisma.opsAuditLog.findMany({
      where: { deletedAt: null, ...createdBefore(query.after) },
      select: AUDIT_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.take,
    });
  }

  auditOfCollaboration(
    collaborationId: string,
    take: number,
  ): Promise<AuditRecord[]> {
    return this.prisma.opsAuditLog.findMany({
      where: { collaborationId, deletedAt: null },
      select: AUDIT_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take,
    });
  }

  // 협업의 정산 이의 사유(사용자가 쓴 글). show 출력에서 VIEWER에게 가릴 글을 찾는 데만 쓴다.
  async disputeReasonsOf(collaborationId: string): Promise<string[]> {
    const rows = await this.prisma.settlementDispute.findMany({
      where: { collaborationId, deletedAt: null },
      select: { reason: true },
    });
    return rows.map((r) => r.reason);
  }

  // 협업의 대화방. 협업 방이거나, 수락된 오퍼 방이면 협업이 같은 방에 붙는다(둘 다 찾는다).
  async conversationOf(
    collaborationId: string,
    offerId: string | null,
  ): Promise<string | null> {
    const room = await this.prisma.conversation.findFirst({
      where: {
        deletedAt: null,
        OR: [{ collaborationId }, ...(offerId === null ? [] : [{ offerId }])],
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    return room?.id ?? null;
  }

  // 관리자 웹이 이 대화방을 읽고 운영팀 메시지를 보낼 수 있는가(설계 6.2, R13). 아래 중 하나면 참이다.
  // - 그 방에 걸린 신고, 또는 방의 두 사람(conversation_members, 설계 6.3 K2) 중 한 사람에게 걸린 신고(처리 여부 무관)
  // - 방의 협업이 HALTED
  // - 방의 협업의 정산이 DISPUTED
  // 방의 협업은 방의 collaboration_id, 또는 같은 오퍼로 생긴 협업이다(수락된 오퍼 방, K1). 제안 단계의 오퍼 방은 협업이 없어
  // 신고로만 열린다(K5). 없는 방·지워진 방은 거짓이다(있는지 드러내지 않게 부르는 쪽이 같은 403으로 답한다).
  // (가) 묶음이 방과 협업의 연결이나 신고 대상 종류를 바꾸면 이 질의만 고친다(K1·K5).
  async canMediate(conversationId: string): Promise<boolean> {
    const room = await this.prisma.conversation.findFirst({
      where: { id: conversationId, deletedAt: null },
      select: {
        collaborationId: true,
        offerId: true,
        // 방을 나간 사람의 행(deleted_at)도 그 방의 사람이다: 신고된 뒤 나갔어도 중재할 수 있게 거르지 않는다.
        members: { select: { userId: true } },
      },
    });
    if (!room) return false;
    const reports = await this.prisma.report.count({
      where: {
        deletedAt: null,
        OR: [
          { targetKind: 'CONVERSATION', targetId: conversationId },
          {
            targetKind: 'USER',
            targetId: { in: room.members.map((m) => m.userId) },
          },
        ],
      },
    });
    if (reports > 0) return true;
    const owners: Prisma.CollaborationWhereInput[] = [
      ...(room.collaborationId === null ? [] : [{ id: room.collaborationId }]),
      ...(room.offerId === null ? [] : [{ offerId: room.offerId }]),
    ];
    if (owners.length === 0) return false;
    const troubled = await this.prisma.collaboration.count({
      where: {
        // 지운 협업은 멈춤·이의가 남아 있어도 방을 열지 않는다(열람 조건을 넓히지 않게, 최종 검토 M1).
        deletedAt: null,
        OR: owners,
        AND: {
          OR: [
            { stage: 'HALTED' },
            {
              settlement: { is: { status: 'DISPUTED', deletedAt: null } },
            },
          ],
        },
      },
    });
    return troubled > 0;
  }

  private async collaborationsByIds(
    ids: string[],
  ): Promise<CollaborationRecord[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.collaboration.findMany({
      where: { id: { in: ids } },
      select: COLLABORATION_SELECT,
    });
    const byId = new Map(rows.map((r) => [r.id, toCollaborationRecord(r)]));
    return ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [row] : [];
    });
  }

  // 대화방 신고의 협업을 한 번에 찾는다. 사용자 신고는 어느 협업(방)인지 정할 수 없어 둘 다 null이다.
  private async withCollaborations(rows: ReportRow[]): Promise<ReportRecord[]> {
    const roomIds = rows
      .filter((r) => r.targetKind === 'CONVERSATION')
      .map((r) => r.targetId);
    const rooms =
      roomIds.length === 0
        ? []
        : await this.prisma.conversation.findMany({
            where: { id: { in: roomIds } },
            select: { id: true, collaborationId: true },
          });
    const collaborationOf = new Map(
      rooms.map((r) => [r.id, r.collaborationId]),
    );
    return rows.map(({ targetId, ...r }) => ({
      ...r,
      collaborationId:
        r.targetKind === 'CONVERSATION'
          ? (collaborationOf.get(targetId) ?? null)
          : null,
      conversationId: r.targetKind === 'CONVERSATION' ? targetId : null,
    }));
  }
}
