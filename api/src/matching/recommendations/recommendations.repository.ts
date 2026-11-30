import { Injectable } from '@nestjs/common';
import { Prisma, RecommendationScope, SwipeTargetKind } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { DecisionRow, OfferStateRow } from './candidate-rules';

export type StoredItem = {
  kind: 'CREATOR' | 'STORE';
  id: string;
};

// @db.Date 열은 UTC 자정의 Date로 오간다. day는 한국 날짜 'YYYY-MM-DD'다.
function dayDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

// 저장된 JSON은 우리가 쓴 것이지만 모양이 어긋난 줄은 버리고 읽는다(500이 되지 않게).
// 광고주 통합 전에 저장된 오늘 목록의 캠페인 항목도 여기서 버린다: 크리에이터의 덱에는 가게 카드만 나온다.
function parseItems(json: Prisma.JsonValue): StoredItem[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return [];
    }
    const { kind, id } = entry;
    if ((kind === 'CREATOR' || kind === 'STORE') && typeof id === 'string') {
      return [{ kind, id }];
    }
    return [];
  });
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

// 하루 추천 목록과, 추천이 읽어야 하는 넘김·오퍼·지원 기록의 조회. 쓰는 것은 하루 추천 목록뿐이다.
// 결정(swipe_decisions)을 쓰는 것은 5번 계획의 발견 모듈이다.
@Injectable()
export class RecommendationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 오늘 목록. 없으면 null. 지워진(deleted_at) 줄은 없는 것으로 본다.
  async findList(
    userId: string,
    scope: RecommendationScope,
    day: string,
  ): Promise<StoredItem[] | null> {
    const row = await this.prisma.dailyRecommendation.findFirst({
      where: { userId, scope, day: dayDate(day), deletedAt: null },
    });
    return row ? parseItems(row.items) : null;
  }

  // 같은 날 같은 목록은 부분 유니크 인덱스가 하나로 막는다. 두 요청이 동시에 만들면 먼저 들어간 목록이 남고,
  // 나중 요청은 위반(P2002) 대신 남은 목록을 돌려받아 같은 목록을 본다.
  async saveList(
    userId: string,
    scope: RecommendationScope,
    day: string,
    items: StoredItem[],
  ): Promise<StoredItem[]> {
    try {
      await this.prisma.dailyRecommendation.create({
        data: { userId, scope, day: dayDate(day), items },
      });
      return items;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return (await this.findList(userId, scope, day)) ?? items;
    }
  }

  // 내가 내린 결정 전부. 순수 규칙(candidate-rules)이 거른다.
  async listDecisions(
    actorId: string,
    targetKind: SwipeTargetKind,
  ): Promise<DecisionRow[]> {
    return this.prisma.swipeDecision.findMany({
      where: { actorId, targetKind, deletedAt: null },
      select: { targetId: true, decision: true, updatedAt: true },
    });
  }

  // 이 크리에이터의 오퍼 전부(상태 판단용). 열렸는지·기한이 지났는지는 시각이 필요해서 순수 규칙(candidate-rules)이 가린다.
  async listOfferStates(creatorId: string): Promise<OfferStateRow[]> {
    return this.prisma.offer.findMany({
      where: { creatorId, deletedAt: null },
      select: {
        storeId: true,
        initiatedBy: true,
        status: true,
        expiresAt: true,
        paymentDueAt: true,
        declinedAt: true,
        closedAt: true,
      },
    });
  }

  // 지금 살아 있는 지원(APPLIED, OFFERED)을 낸 가게. 오른쪽으로 밀어 지원한 가게는 다시 나오지 않는다.
  async listLiveApplicationStoreIds(creatorId: string): Promise<Set<string>> {
    const rows = await this.prisma.application.findMany({
      where: {
        creatorId,
        status: { in: ['APPLIED', 'OFFERED'] },
        deletedAt: null,
      },
      select: { storeId: true },
    });
    return new Set(rows.map((r) => r.storeId));
  }
}
