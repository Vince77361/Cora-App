import { Injectable } from '@nestjs/common';
import {
  PassReason,
  Prisma,
  SwipeDecision,
  SwipeTargetKind,
} from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { DecisionFields } from './discovery-rules';

// 결정 한 줄을 가리키는 키. 남은 결정(가게 넘김, 사장님의 크리에이터 결정)은 campaignId가 늘 null이다.
export interface DecisionKey {
  actorId: string;
  targetKind: SwipeTargetKind;
  targetId: string;
  campaignId: string | null;
}

// 결정(swipe_decisions)의 저장소. 트랜잭션 안의 읽기와 쓰기는 tx를 받는다.
// 쓰는 모든 곳이 updatedAt을 직접 받는다: @updatedAt은 벽시계라서 Clock과 어긋난다.
@Injectable()
export class DiscoveryRepository {
  constructor(private readonly prisma: PrismaService) {}

  private client(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(run);
  }

  // 같은 키의 결정을 한 줄로 세운다(트랜잭션이 끝날 때까지 잡는다).
  // 이게 없으면 같은 카드에 동시에 온 두 결정이 서로의 커밋 전 행을 못 봐서 결정 행이 둘 생길 수 있다.
  async lock(key: string, tx: Prisma.TransactionClient): Promise<void> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  findDecision(
    key: DecisionKey,
    tx?: Prisma.TransactionClient,
  ): Promise<SwipeDecision | null> {
    return this.client(tx).swipeDecision.findFirst({
      where: { ...key, deletedAt: null },
    });
  }

  createDecision(
    key: DecisionKey,
    data: DecisionFields,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<SwipeDecision> {
    return tx.swipeDecision.create({
      data: { ...key, ...data, createdAt: now, updatedAt: now },
    });
  }

  updateDecision(
    id: string,
    data: Partial<DecisionFields>,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<SwipeDecision> {
    return tx.swipeDecision.update({
      where: { id },
      data: { ...data, updatedAt: now },
    });
  }

  // 넘긴 이유는 새 결정이 아니라서 결정의 시각(updatedAt)을 그대로 둔다("마지막 결정" 판정이 밀리지 않게).
  // 되돌리기와 겹쳐 행이 먼저 지워졌으면 false다(P2025로 500이 되지 않게 updateMany로 쓴다).
  async setPassReason(
    id: string,
    reason: PassReason,
    keepUpdatedAt: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.swipeDecision.updateMany({
      where: { id, decision: 'PASS', deletedAt: null },
      data: { passReason: reason, updatedAt: keepUpdatedAt },
    });
    return count === 1;
  }

  // 오늘(한국 날짜 시작 시각 이후) 내가 가장 나중에 한 결정.
  findLastSince(
    actorId: string,
    since: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<SwipeDecision | null> {
    return this.client(tx).swipeDecision.findFirst({
      where: { actorId, deletedAt: null, updatedAt: { gte: since } },
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  // 되돌리기는 행 전체를 지운다. 넘긴 이유도 함께 사라진다.
  async deleteDecision(
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.swipeDecision.deleteMany({ where: { id } });
  }

  // 이 크리에이터에게 하트(LIKE)를 보낸 사장님들의 사용자 id. 사장님의 결정은 캠페인이 없다(campaign_id = null).
  // 넘김·저장은 읽지 않는다. 지워진(되돌린) 하트도 읽지 않는다.
  async listHeartActorIds(creatorId: string): Promise<string[]> {
    const rows = await this.prisma.swipeDecision.findMany({
      where: {
        targetKind: 'CREATOR',
        targetId: creatorId,
        campaignId: null,
        decision: 'LIKE',
        deletedAt: null,
      },
      select: { actorId: true },
    });
    return rows.map((row) => row.actorId);
  }

  // 내가 저장한(관심 + 보류) 결정, 최근 결정이 앞이다. 넘긴 것은 읽지 않는다.
  listSavedDecisions(
    actorId: string,
    targetKind: SwipeTargetKind,
  ): Promise<SwipeDecision[]> {
    return this.prisma.swipeDecision.findMany({
      where: {
        actorId,
        targetKind,
        decision: { in: ['LIKE', 'HOLD'] },
        deletedAt: null,
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
  }
}
