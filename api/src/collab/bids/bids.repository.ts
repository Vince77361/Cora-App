import { Injectable } from '@nestjs/common';
import { OfferStatus, Prisma } from '@prisma/client';
import { FeaturedPostsService } from '../../accounts/creators/featured-posts.service';
import { PROPOSAL_POLICY } from '../../core/common/collaboration-policy';
import { countUnitOfTerms } from '../../core/common/count-unit';
import { PrismaService } from '../../core/prisma/prisma.service';
import { committedSum } from './bid-rules';

// 후보 쿼리가 돌려주는 재료. 가시성·끝나지 않은 협업은 서비스가 다른 모듈의 창구로 거른다.
export interface CandidateRow {
  creatorId: string;
  // 남에게 보이는 대표 게시물(지우지 않은 1~3번) 가운데 가장 늦게 올린 시각. 정렬의 셋째 기준이다.
  latestPostAt: Date;
}

// 한 크리에이터만 볼 때(입찰 저장)와 목록(후보 카드)이 같은 후보 쿼리를 쓰도록 거르는 조건을 고른다.
export interface CandidateFilter {
  // 이 크리에이터 한 사람만 본다.
  creatorId?: string;
  // 열린 오퍼가 있어도 남긴다. 입찰 저장은 열린 오퍼를 오퍼 모듈이 트랜잭션 안에서 409로 막으므로 여기서 404로 바꾸지 않는다.
  keepOpenOffers?: boolean;
}

// 그 주에 보낸 입찰 한 줄. 예산 셈(committedSum)과 결과 화면이 같은 행을 읽는다.
export interface WeekBidRow {
  offerId: string;
  creatorId: string;
  amount: number;
  status: OfferStatus;
  expiresAt: Date;
  declinedAt: Date | null;
  paymentDueAt: Date | null;
  sentAt: Date;
  // 협업에 승인된 결제가 하나라도 있으면 결제됨이다. 결제 뒤 환급·취소가 있어도 결제됨으로 남는다.
  paid: boolean;
  collaborationId: string | null;
  collaborationCancelled: boolean;
}

type Client = PrismaService | Prisma.TransactionClient;

// 'YYYY-MM-DD'(한국 날짜)를 DATE 열에 넣는 값으로. DATE는 시간대가 없어 UTC 0시로 넣어야 날짜가 그대로 남는다.
function dateOf(weekStart: string): Date {
  return new Date(`${weekStart}T00:00:00.000Z`);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

// 빠른 입찰의 주간 예산·넘김 표와, 예산·후보 판단에 필요한 오퍼·협업·대표 게시물의 읽기.
// 다른 모듈의 표도 읽기만 한다(쓰는 것은 bid_budgets, bid_passes뿐이다).
@Injectable()
export class BidsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 입찰 저장(예산 잠금 → 쓴 금액 → 열린 오퍼 확인 → 오퍼·판본 → 방·시스템 줄)과 예산 바꾸기가 쓰는 트랜잭션.
  // 원격 DB에서는 왕복이 많아 Prisma 기본 한도(대기 2초, 실행 5초)를 넘겨 500이 났다. 운영 명령·차단과 같은 한도를 둔다.
  transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(run, { maxWait: 10_000, timeout: 30_000 });
  }

  // 그 주에 보낸 입찰 가운데 아직 돈이 나갈 수 있는 것의 금액 합(설계 3장 표). 판단은 committedSum이 한다.
  async committedAmount(
    storeId: string,
    week: { start: Date; end: Date },
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    return committedSum(await this.weekBids(storeId, week, tx), now);
  }

  // 그 주(보낸 시각 기준)에 이 광고주가 보낸 입찰, 최근에 보낸 순.
  async weekBids(
    storeId: string,
    week: { start: Date; end: Date },
    tx?: Prisma.TransactionClient,
  ): Promise<WeekBidRow[]> {
    const client: Client = tx ?? this.prisma;
    const rows = await client.offer.findMany({
      where: {
        storeId,
        kind: 'BID',
        deletedAt: null,
        createdAt: { gte: week.start, lt: week.end },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        creatorId: true,
        status: true,
        expiresAt: true,
        declinedAt: true,
        paymentDueAt: true,
        bidAmount: true,
        createdAt: true,
        collaboration: {
          select: {
            id: true,
            stage: true,
            deletedAt: true,
            payments: {
              where: { status: 'APPROVED', deletedAt: null },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
    return rows.map((row) => {
      const collaboration = row.collaboration;
      return {
        offerId: row.id,
        creatorId: row.creatorId,
        amount: row.bidAmount ?? 0,
        status: row.status,
        expiresAt: row.expiresAt,
        declinedAt: row.declinedAt,
        paymentDueAt: row.paymentDueAt,
        sentAt: row.createdAt,
        paid: (collaboration?.payments.length ?? 0) > 0,
        // 지운 협업은 화면에서 열 수 없어 id를 주지 않는다. 예산 셈은 지운 것과 상관없이 단계와 결제로 본다.
        collaborationId:
          collaboration && collaboration.deletedAt === null
            ? collaboration.id
            : null,
        collaborationCancelled: collaboration?.stage === 'CANCELLED',
      };
    });
  }

  // 그 주에 보낸 입찰의 수(상태와 상관없이).
  sentCount(
    storeId: string,
    week: { start: Date; end: Date },
  ): Promise<number> {
    return this.prisma.offer.count({
      where: {
        storeId,
        kind: 'BID',
        deletedAt: null,
        createdAt: { gte: week.start, lt: week.end },
      },
    });
  }

  findBudget(
    storeId: string,
    weekStart: string,
    tx?: Prisma.TransactionClient,
  ): Promise<{ amount: number } | null> {
    const client: Client = tx ?? this.prisma;
    return client.bidBudget.findUnique({
      where: { storeId_weekStart: { storeId, weekStart: dateOf(weekStart) } },
      select: { amount: true },
    });
  }

  async upsertBudget(
    storeId: string,
    weekStart: string,
    amount: number,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client: Client = tx ?? this.prisma;
    const week = dateOf(weekStart);
    await client.bidBudget.upsert({
      where: { storeId_weekStart: { storeId, weekStart: week } },
      create: { storeId, weekStart: week, amount },
      update: { amount },
    });
  }

  // 이번 주 예산 행을 트랜잭션이 끝날 때까지 잠근다. 같은 광고주의 입찰·예산 바꾸기가 한 줄로 서서
  // 쓴 금액을 읽고 판단하는 사이에 다른 쪽이 끼어들지 못한다(설계 3장 동시성). 행이 없으면 null.
  async lockBudget(
    storeId: string,
    weekStart: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ amount: number } | null> {
    const rows = await tx.$queryRaw<{ amount: number }[]>`
      SELECT amount FROM bid_budgets
      WHERE store_id = ${storeId}::uuid AND week_start = ${weekStart}::date
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  // 같은 주에 같은 사람을 다시 넘기면 유일 제약에 걸리는데, 결과가 같으니 무시한다.
  async addPass(
    storeId: string,
    creatorId: string,
    weekStart: string,
  ): Promise<void> {
    try {
      await this.prisma.bidPass.create({
        data: { storeId, creatorId, weekStart: dateOf(weekStart) },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }

  // 입찰 후보(설계 4장의 1·2·4·6번): 활동 중인 크리에이터 가운데 남에게 보이는 대표 게시물이 있고, 인스타그램이 연결돼 있고,
  // 이 광고주와 읽을 때 열린 오퍼가 없고, 이번 주에 넘기지 않은 사람. 광고주 본인은 뺀다.
  // 열린 오퍼는 만료 작업을 기다리지 않고 지금 시각으로 판단한다. 되돌리기 30초 안의 거절도 열린 것으로 본다:
  // 그때 입찰하면 오퍼 쪽이 409로 막으므로 카드를 보여 주지 않는다.
  // 입찰 저장도 같은 쿼리로 한 사람을 본다(filter): 후보 조건이 두 곳에서 따로 자라지 않게 한다.
  candidateRows(
    storeId: string,
    ownerId: string,
    weekStart: string,
    now: Date,
    filter: CandidateFilter = {},
  ): Promise<CandidateRow[]> {
    // 시각은 ISO 문자열로 넘겨 timestamptz로 바꾼다: 세션 시간대에 따라 해석이 달라지지 않게 한다.
    const at = now.toISOString();
    const undoSince = new Date(
      now.getTime() - PROPOSAL_POLICY.declineUndoSeconds * 1000,
    ).toISOString();
    const onlyCreator = filter.creatorId
      ? Prisma.sql`AND cp.user_id = ${filter.creatorId}::uuid`
      : Prisma.empty;
    const noOpenOffer = filter.keepOpenOffers
      ? Prisma.empty
      : Prisma.sql`
        AND NOT EXISTS (
          SELECT 1 FROM offers o
          WHERE o.store_id = ${storeId}::uuid
            AND o.creator_id = cp.user_id
            AND o.deleted_at IS NULL
            AND (
              (o.status = 'SENT' AND o.expires_at > ${at}::timestamptz)
              OR (o.status = 'ACCEPTED' AND o.closed_at IS NULL
                  AND o.payment_due_at > ${at}::timestamptz)
              OR (o.status = 'DECLINED' AND o.declined_at > ${undoSince}::timestamptz)
            )
        )`;
    return this.prisma.$queryRaw<CandidateRow[]>`
      SELECT cp.user_id AS "creatorId", max(fp.created_at) AS "latestPostAt"
      FROM creator_profiles cp
      JOIN users u ON u.id = cp.user_id
      JOIN featured_posts fp
        ON fp.creator_id = cp.user_id
       AND fp.deleted_at IS NULL
       AND fp.hidden_at IS NULL
       AND fp.position <= ${FeaturedPostsService.MAX_POSTS}::int
      JOIN instagram_connections ic
        ON ic.creator_id = cp.user_id AND ic.deleted_at IS NULL
      WHERE cp.deleted_at IS NULL
        AND u.role = 'CREATOR'
        AND u.deleted_at IS NULL
        AND u.suspended_at IS NULL
        AND cp.user_id <> ${ownerId}::uuid
        ${onlyCreator}
        ${noOpenOffer}
        AND NOT EXISTS (
          SELECT 1 FROM bid_passes bp
          WHERE bp.store_id = ${storeId}::uuid
            AND bp.creator_id = cp.user_id
            AND bp.week_start = ${weekStart}::date
        )
      GROUP BY cp.user_id`;
  }

  // 크리에이터마다 정산이 끝난(SETTLED) 협업의 최종 조회수(어느 광고주든). 최종 조회수가 없는 정산은 뺀다(설계 B9).
  // 블로그 정산은 뺀다: 그 값은 조회수가 아니라 클릭 수라 "예상 조회수"의 평균에 섞이면 크게 어긋난다.
  async settledViews(creatorIds: string[]): Promise<Map<string, number[]>> {
    const result = new Map<string, number[]>();
    if (creatorIds.length === 0) return result;
    const rows = await this.prisma.settlement.findMany({
      where: {
        deletedAt: null,
        finalViews: { not: null },
        collaboration: {
          creatorId: { in: creatorIds },
          stage: 'SETTLED',
          deletedAt: null,
        },
      },
      select: {
        finalViews: true,
        collaboration: { select: { creatorId: true, terms: true } },
      },
    });
    for (const row of rows) {
      if (row.finalViews === null) continue;
      if (countUnitOfTerms(row.collaboration.terms) === 'CLICK') continue;
      const list = result.get(row.collaboration.creatorId) ?? [];
      list.push(row.finalViews);
      result.set(row.collaboration.creatorId, list);
    }
    return result;
  }
}
