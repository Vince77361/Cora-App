import { Injectable } from '@nestjs/common';
import {
  Collaboration,
  Conversation,
  ConversationStatus,
  DeliveryConfirmation,
  Message,
  OpsAuditLog,
  Payment,
  Payout,
  Prisma,
  Refund,
  Settlement,
  SettlementDispute,
  ViewEvidence,
} from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface NewAuditRow {
  command: string;
  collaborationId: string | null;
  operator: string;
  // 관리자 웹에서 실행했으면 그 운영자 계정 id, 명령줄 실행이면 null(설계 2026-11-25 관리자 웹 5.1).
  // 필수 칸으로 두어 감사 기록을 쓰는 곳마다 빠뜨리지 않게 한다.
  operatorId: string | null;
  reason: string;
  detail: Prisma.InputJsonValue;
  createdAt: Date;
}

export interface CollaborationSnapshot {
  collaboration: Collaboration;
  payments: Payment[];
  payouts: Payout[];
  refunds: Refund[];
  settlement: Settlement | null;
  evidences: ViewEvidence[];
  disputes: SettlementDispute[];
  audits: OpsAuditLog[];
  // 납품 확인 행(가게 오퍼). 없으면 null이다.
  delivery: DeliveryConfirmation | null;
  // 블로그 협업의 추적 링크. 없으면 null이다. 코드는 링크의 비밀 값이라 show가 앞 4자만 보여 준다.
  // clicks는 지금 남아 있는 클릭 행 수다(같은 기기는 하루 한 번). 30일 정리 뒤에는 0이 된다.
  // latestSnapshotClicks는 가장 최근 스냅샷의 누적 클릭 수다(정리 뒤에도 남는다). 스냅샷이 아직 없으면 null이다.
  trackingLink: {
    code: string;
    clicks: number;
    latestSnapshotClicks: number | null;
  } | null;
  // 쇼츠 협업의 크리에이터에게 지금 묶인 유튜브 채널 id. 묶인 것이 없거나 쇼츠가 아니면 null이다.
  youtubeChannelId: string | null;
}

// 운영 명령의 감사 기록과 트랜잭션, 읽기 전용 조회(show). Prisma는 여기서만 쓴다.
// show는 결제·지급·환급·정산을 한 번에 읽어야 해서 이 저장소가 읽기만 한다(쓰기는 각 모듈의 서비스를 거친다).
// clear-creator-text가 지울 열. 블로그 아이디를 지우면 그 블로그의 본인 확인(코드·시각)도 함께 지운다(설계 5-2.3):
// 확인이 남으면 운영자가 지운 블로그의 사진을 다시 가져올 수 있다. 시험이 같은 목록을 쓰도록 내보낸다.
export function creatorTextClearData(
  field: 'bio' | 'blog',
): Prisma.CreatorProfileUpdateManyMutationInput {
  return field === 'bio'
    ? { bio: null }
    : {
        naverBlogId: null,
        naverBlogVerifyCode: null,
        naverBlogVerifiedAt: null,
      };
}

@Injectable()
export class OpsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 원격 DB라 기본 5초로는 장부와 단계를 함께 쓰는 명령이 모자랄 수 있다.
  transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(run, { maxWait: 10_000, timeout: 30_000 });
  }

  // 협업 행을 잠가 같은 협업에 대한 명령·정산·장부 쓰기를 한 줄로 세운다. 협업이 없으면 false다.
  // 잠금 순서는 정산 행 → 오퍼 → 협업이다. 조회 자료 확인(확인·이의)이 정산 행을 먼저 잠그고 협업으로 가므로, 정산 행이 있으면
  // 같은 순서로 먼저 잠근다(거꾸로 잡으면 서로 기다린다). 끝 단계로 옮길 때 연결된 오퍼도 닫으므로 오퍼를 먼저 잠그는 길(결제 승인, 판본 수락)과도 맞춘다.
  async lockCollaboration(
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    await tx.$queryRaw`
      SELECT id FROM settlements WHERE collaboration_id = ${collaborationId}::uuid FOR UPDATE`;
    await tx.$queryRaw`
      SELECT o.id FROM offers o
      JOIN collaborations c ON c.offer_id = o.id
      WHERE c.id = ${collaborationId}::uuid FOR UPDATE OF o`;
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM collaborations WHERE id = ${collaborationId}::uuid FOR UPDATE`;
    return rows.length > 0;
  }

  async writeAudit(row: NewAuditRow, tx: Prisma.TransactionClient) {
    await tx.opsAuditLog.create({ data: row });
  }

  // 대화방과 최근 메시지(번호 오름차순). 운영자가 신고를 확인할 때 읽는다. 읽은 사실의 감사 기록과 같은 트랜잭션에서 부른다.
  // 방의 두 사람은 참가자(conversation_members)에서 읽는다: 제안 단계의 오퍼 방은 협업이 없다(설계 2026-11-25 8.1 K2).
  // 누가 크리에이터인지는 방의 협업, 없으면 오퍼에서 읽는다. 다른 한 사람이 맡긴 쪽이다.
  async readConversation(
    conversationId: string,
    limit: number,
    tx: Prisma.TransactionClient,
  ): Promise<{
    conversation: Conversation;
    memberIds: string[];
    creatorId: string | null;
    messages: Message[];
  } | null> {
    const conversation = await tx.conversation.findFirst({
      where: { id: conversationId, deletedAt: null },
      include: {
        members: { where: { deletedAt: null }, select: { userId: true } },
        collaboration: { select: { creatorId: true } },
        offer: { select: { creatorId: true } },
      },
    });
    if (!conversation) return null;
    const { members, collaboration, offer, ...room } = conversation;
    const latest = await tx.message.findMany({
      where: { conversationId, deletedAt: null },
      orderBy: { seq: 'desc' },
      take: limit,
    });
    return {
      conversation: room,
      memberIds: members.map((m) => m.userId),
      creatorId: collaboration?.creatorId ?? offer?.creatorId ?? null,
      messages: latest.reverse(),
    };
  }

  // 신고가 가리키는 대화방의 협업(감사 기록의 협업 칸). 사용자 신고나 방이 없으면 null이다.
  async collaborationIdOfConversation(
    conversationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<string | null> {
    const room = await tx.conversation.findFirst({
      where: { id: conversationId, deletedAt: null },
      select: { collaborationId: true },
    });
    return room?.collaborationId ?? null;
  }

  // 운영팀 메시지를 넣기 전에 방 행을 잠그고 상태를 읽는다. 잠근 채로 상태를 보고 안내 줄을 넣어야, 그사이 차단으로 닫힌 방에
  // 줄이 들어가지 않는다(안내 줄 쓰기 자체는 열린 방 조건을 보지 않는다). 지워진 방은 없는 것이라 null이다.
  async lockConversation(
    conversationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{
    status: ConversationStatus;
    collaborationId: string | null;
  } | null> {
    const rows = await tx.$queryRaw<
      { status: ConversationStatus; collaboration_id: string | null }[]
    >`
      SELECT status, collaboration_id FROM conversations
      WHERE id = ${conversationId}::uuid AND deleted_at IS NULL
      FOR UPDATE`;
    const row = rows[0];
    return row
      ? { status: row.status, collaborationId: row.collaboration_id }
      : null;
  }

  // 크리에이터 프로필의 소개 또는 블로그 아이디를 null로 쓴다. 지워진 프로필은 없는 것이라 null을 돌려준다.
  // 운영 명령이 사용자가 쓴 글을 지우는 유일한 길이라 열 이름을 인자로 받지 않고 둘 중 하나로 고정한다.
  async clearCreatorText(
    userId: string,
    field: 'bio' | 'blog',
    tx: Prisma.TransactionClient,
  ): Promise<{ hadValue: boolean } | null> {
    const row = await tx.creatorProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { bio: true, naverBlogId: true },
    });
    if (!row) return null;
    await tx.creatorProfile.updateMany({
      where: { userId, deletedAt: null },
      data: creatorTextClearData(field),
    });
    return {
      hadValue: (field === 'bio' ? row.bio : row.naverBlogId) !== null,
    };
  }

  async snapshot(
    collaborationId: string,
  ): Promise<CollaborationSnapshot | null> {
    const row = await this.prisma.collaboration.findFirst({
      where: { id: collaborationId, deletedAt: null },
      include: {
        payments: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
        payouts: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
        refunds: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
        settlement: true,
        deliveryConfirmation: true,
        viewEvidences: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
        },
        disputes: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
        trackingLink: {
          select: { code: true, _count: { select: { clicks: true } } },
        },
        // 블로그는 스냅샷의 조회수 자리에 그날까지의 누적 클릭 수가 들어 있다. 가장 최근 값 하나만 읽는다.
        viewSnapshots: {
          where: { deletedAt: null, views: { not: null } },
          orderBy: { dayIndex: 'desc' },
          take: 1,
          select: { views: true },
        },
        opsAuditLogs: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });
    if (!row) return null;
    const {
      payments,
      payouts,
      refunds,
      settlement,
      deliveryConfirmation,
      viewEvidences: evidences,
      disputes,
      trackingLink,
      viewSnapshots: latestSnapshot,
      opsAuditLogs: audits,
      ...collaboration
    } = row;
    const binding =
      collaboration.platform === 'YOUTUBE'
        ? await this.prisma.creatorChannelBinding.findFirst({
            where: {
              creatorId: collaboration.creatorId,
              platform: 'YOUTUBE',
              deletedAt: null,
            },
            select: { externalId: true },
          })
        : null;
    return {
      collaboration,
      payments,
      payouts,
      refunds,
      settlement: settlement?.deletedAt ? null : settlement,
      evidences,
      disputes,
      audits,
      delivery: deliveryConfirmation?.deletedAt ? null : deliveryConfirmation,
      trackingLink: trackingLink
        ? {
            code: trackingLink.code,
            clicks: trackingLink._count.clicks,
            latestSnapshotClicks: latestSnapshot[0]?.views ?? null,
          }
        : null,
      youtubeChannelId: binding?.externalId ?? null,
    };
  }
}
