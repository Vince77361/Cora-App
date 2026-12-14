import { Injectable } from '@nestjs/common';
import {
  Collaboration,
  CollaborationKind,
  EvidenceSource,
  Payout,
  Prisma,
  Refund,
  Settlement,
  SettlementConfirmer,
  SettlementStatus,
  ViewEvidence,
  ViewSnapshot,
} from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface NewSnapshot {
  collaborationId: string;
  dayIndex: number;
  views: number | null;
  // API로 읽은 보조 지표(SnsMetrics 직렬화). 캡처·옛 길로 읽은 날은 null이다.
  metrics?: Prisma.InputJsonValue | null;
  takenAt: Date;
}

// 되돌리기 신호. 값(result)을 실어 transaction이 그 값을 돌려주게 한다(결제 저장소와 같은 방식).
class Rollback<R> extends Error {
  constructor(readonly result: R) {
    super('rollback');
  }
}

// 정산 행. 확인 전(UNCONFIRMED)에는 settledAt·confirmedAt·confirmedBy가 비어 있고, 확인 완료 행은 모두 채운다.
export interface NewSettlement {
  collaborationId: string;
  finalViews: number | null;
  payoutAmount: number;
  refundAmount: number;
  fixedCashAmount: number;
  viewPayAmount: number;
  status: SettlementStatus;
  calculatedAt: Date;
  confirmDueAt: Date | null;
  settledAt: Date | null;
  confirmedAt: Date | null;
  confirmedBy: SettlementConfirmer | null;
  // 계산의 근거 자료. 주지 않으면 연결 계정에서 읽은 값(CONNECTED_ACCOUNT)이다.
  evidenceSource?: EvidenceSource;
}

export interface NewViewEvidence {
  collaborationId: string;
  filePath: string;
  statedViews: number;
  submittedById: string;
}

// 운영자가 조회수를 고쳐 이의를 처리할 때 정산 행에 덮어쓰는 계산 값.
export interface CorrectedCalculation {
  finalViews: number;
  payoutAmount: number;
  refundAmount: number;
  fixedCashAmount: number;
  viewPayAmount: number;
}

export interface NewPayout {
  collaborationId: string;
  amount: number;
  idempotencyKey: string;
  scheduledFor: Date;
}

export interface NewRefund {
  collaborationId: string;
  amount: number;
  idempotencyKey: string;
}

// 지급과 그 협업의 당사자. 브랜드 계약이면 송금이 끝난 뒤 브랜드에게도 알리므로 맡긴 쪽(commissionerId)과 종류를 함께 읽는다.
export type PayoutWithCreator = Payout & {
  creatorId: string;
  commissionerId: string;
  collaborationKind: CollaborationKind;
};

// 정산·지급·환급과 조회수 스냅샷의 저장소. Prisma는 여기서만 쓴다.
@Injectable()
export class SettlementsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findSnapshot(
    collaborationId: string,
    dayIndex: number,
  ): Promise<ViewSnapshot | null> {
    return this.prisma.viewSnapshot.findFirst({
      where: { collaborationId, dayIndex, deletedAt: null },
    });
  }

  // 가장 최근(dayIndex가 큰) 순서로 돌려준다.
  latestSnapshots(
    collaborationId: string,
    take: number,
    tx?: Prisma.TransactionClient,
  ): Promise<ViewSnapshot[]> {
    return (tx ?? this.prisma).viewSnapshot.findMany({
      where: { collaborationId, deletedAt: null },
      orderBy: { dayIndex: 'desc' },
      take,
    });
  }

  // (collaborationId, dayIndex) 유일 제약이 같은 날의 두 번째 줄을 막는다. 예외 없이 건너뛴다.
  async createSnapshotIfAbsent(row: NewSnapshot): Promise<boolean> {
    const { count } = await this.prisma.viewSnapshot.createMany({
      // Json? 열에 null을 직접 쓰면 Prisma가 거절한다(DbNull·JsonNull 구분). undefined면 열을 비워 DB NULL이 된다.
      data: { ...row, metrics: row.metrics ?? undefined },
      skipDuplicates: true,
    });
    return count === 1;
  }

  // run 안에서 rollback(값)을 부르면 트랜잭션 전체를 되돌리고 그 값을 돌려준다. 던지면 되돌리고 그대로 던진다.
  async transaction<T, R>(
    run: (
      tx: Prisma.TransactionClient,
      rollback: (result: R) => never,
    ) => Promise<T>,
  ): Promise<T | R> {
    try {
      return await this.prisma.$transaction((tx) =>
        run(tx, (result: R): never => {
          throw new Rollback(result);
        }),
      );
    } catch (error) {
      if (error instanceof Rollback) return error.result as R;
      throw error;
    }
  }

  listSnapshots(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<ViewSnapshot[]> {
    return (tx ?? this.prisma).viewSnapshot.findMany({
      where: { collaborationId, deletedAt: null },
      orderBy: { dayIndex: 'asc' },
    });
  }

  // 협업마다 가장 최근에 읽은 조회수(읽지 못한 날은 건너뛴다). 협업 조회 화면이 쓴다.
  async latestViewsFor(ids: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (ids.length === 0) return map;
    const rows = await this.prisma.viewSnapshot.findMany({
      where: {
        collaborationId: { in: ids },
        views: { not: null },
        deletedAt: null,
      },
      orderBy: { dayIndex: 'desc' },
    });
    for (const row of rows) {
      if (row.views !== null && !map.has(row.collaborationId)) {
        map.set(row.collaborationId, row.views);
      }
    }
    return map;
  }

  async settlementsFor(ids: string[]): Promise<Map<string, Settlement>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.settlement.findMany({
      where: { collaborationId: { in: ids }, deletedAt: null },
    });
    return new Map(rows.map((row) => [row.collaborationId, row]));
  }

  // 협업마다 가장 최근에 만든 지급 한 줄.
  async latestPayoutsFor(ids: string[]): Promise<Map<string, Payout>> {
    const map = new Map<string, Payout>();
    if (ids.length === 0) return map;
    const rows = await this.prisma.payout.findMany({
      where: { collaborationId: { in: ids }, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    for (const row of rows) {
      if (!map.has(row.collaborationId)) map.set(row.collaborationId, row);
    }
    return map;
  }

  // 그 크리에이터가 받을(받은) 지급 전부. 정산 내역(지갑)이 읽는다.
  // 소프트 삭제된 협업의 지급은 내역 줄이 없으니 합에도 넣지 않는다(Ruling 23). 행은 그대로 둔다.
  listPayoutsForCreator(creatorId: string): Promise<Payout[]> {
    return this.prisma.payout.findMany({
      where: { deletedAt: null, collaboration: { creatorId, deletedAt: null } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  // 소프트 삭제된 협업의 정산은 없는 것과 같다: 자동 확인 작업이 집어 장부를 옮기지 않게 한다(Ruling 23).
  findSettlement(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Settlement | null> {
    return (tx ?? this.prisma).settlement.findFirst({
      where: {
        collaborationId,
        deletedAt: null,
        collaboration: { deletedAt: null },
      },
    });
  }

  // 정산 없이 끝난 협업: 환급(REFUNDED)이나 취소(CANCELLED)로 끝났고 살아 있는 정산 행이 없는 것.
  // 운영 명령 force-refund와 납품 불인정(resolve-delivery reject), 탈퇴 정리가 이렇게 끝낸다(정산 행을 만들지 않는다).
  // 열린 정산(UNCONFIRMED·DISPUTED)이 있는 협업은 단계가 무엇이든 여기에 들지 않는다: 이의로 그 수치를 다시 쓸 수 있다.
  private endedWithoutSettlement(): Prisma.CollaborationWhereInput {
    return {
      stage: { in: ['REFUNDED', 'CANCELLED'] },
      NOT: { settlement: { is: { deletedAt: null } } },
    };
  }

  // 30일 정리 대상. 다음 두 가지 가운데 하나이고, 아직 지울 것이 남은 협업이다.
  // (1) 정산이 확정(CONFIRMED)된 지 cutoff 이상 지난 협업.
  // (2) 정산 없이 끝난 협업(환급·취소)으로, 끝난 시각이 cutoff 이상 지난 것. 끝난 시각은 협업 행의 updatedAt이다:
  //     끝 단계로 옮기는 갱신(advance)이 이 열을 그 순간으로 바꾸고, 끝난 협업은 그 뒤에 이 행을 더 고치지 않는다.
  //     counting_ends_at은 측정 창의 끝일 뿐이라(환급은 창 안에서도 일어난다) 끝난 시각이 아니고, 스냅샷 takenAt은 환급 뒤에
  //     찍히지 않아 마지막 읽기 시각만 알려 준다. 나중에 다른 갱신이 끼면 updatedAt이 늦어져 정리가 미뤄질 뿐이라 안전한 쪽이다.
  // 아직 확정되지 않은 정산(UNCONFIRMED·DISPUTED)은 날짜와 상관없이 고르지 않는다. 이의가 30일을 넘긴 협업을 API로 다시 읽어
  // 갱신하거나 비우는 일은 아직 구현하지 않았다. 실제 YouTube 키를 켜기 전에 소유자가 정할 일이다(지금은 가짜 수치라 위반이 아니다).
  // 이미 비운 협업은 남은 것이 없어 다음 실행에서 빠진다(그래서 매일 돌려도 같은 협업을 다시 만지지 않는다).
  // youtube: 쇼츠(platform YOUTUBE)의 스냅샷 조회수·지표, 정산의 최종 조회수와 그에서 나온 배수가 남은 협업.
  // blog: 추적 링크의 클릭 행이 남은 협업(링크는 블로그 협업에만 있다).
  async retentionTargets(
    cutoff: Date,
  ): Promise<{ youtube: string[]; blog: string[] }> {
    const confirmedBefore: Prisma.CollaborationWhereInput = {
      settlement: {
        is: {
          status: 'CONFIRMED',
          deletedAt: null,
          confirmedAt: { lte: cutoff },
        },
      },
    };
    const endedBefore: Prisma.CollaborationWhereInput = {
      ...this.endedWithoutSettlement(),
      updatedAt: { lte: cutoff },
    };
    const due: Prisma.CollaborationWhereInput = {
      OR: [confirmedBefore, endedBefore],
    };
    const [youtube, blog] = await Promise.all([
      this.prisma.collaboration.findMany({
        where: {
          AND: [
            due,
            {
              platform: 'YOUTUBE',
              OR: [
                { settlement: { is: { finalViews: { not: null } } } },
                { settlement: { is: { multiplierTenths: { not: null } } } },
                { viewSnapshots: { some: { views: { not: null } } } },
                {
                  viewSnapshots: {
                    some: { metrics: { not: Prisma.DbNull } },
                  },
                },
              ],
            },
          ],
        },
        select: { id: true },
      }),
      this.prisma.collaboration.findMany({
        where: {
          AND: [due, { trackingLink: { is: { clicks: { some: {} } } } }],
        },
        select: { id: true },
      }),
    ]);
    return {
      youtube: youtube.map((row) => row.id),
      blog: blog.map((row) => row.id),
    };
  }

  // 쇼츠 협업의 유튜브 수치를 비운다. 스냅샷의 조회수·지표, 정산의 최종 조회수와 배수가 대상이다.
  // 지급액·환급액·수당 금액과 날 줄(dayIndex)은 우리 돈 기록이라 건드리지 않는다. 한 트랜잭션이라 반쯤 비워지지 않는다.
  // 평소 조회수(usualViews)는 가게 인스타그램 계정의 값이라 유튜브 수치가 아니므로 남긴다.
  async clearYoutubeStats(collaborationIds: string[]): Promise<number> {
    if (collaborationIds.length === 0) return 0;
    await this.prisma.$transaction(async (tx) => {
      await tx.viewSnapshot.updateMany({
        // 정산 줄과 같은 보호: 확정된 협업과 정산 없이 끝난 협업의 스냅샷만 비운다(확정 전 협업의 값은 이의로 다시 쓸 수 있다).
        where: {
          collaborationId: { in: collaborationIds },
          collaboration: {
            OR: [
              { settlement: { is: { status: 'CONFIRMED', deletedAt: null } } },
              this.endedWithoutSettlement(),
            ],
          },
        },
        data: { views: null, metrics: Prisma.DbNull },
      });
      await tx.settlement.updateMany({
        where: {
          collaborationId: { in: collaborationIds },
          status: 'CONFIRMED',
        },
        data: { finalViews: null, multiplierTenths: null },
      });
    });
    return collaborationIds.length;
  }

  // 평소 조회수 읽기의 결과를 한 번만 저장한다(usual_read_at이 비어 있을 때만 바꾼다). 졌으면 false다.
  // 읽지 못했거나 읽을 수 없는 협업은 usualViews와 multiplierTenths가 null이고 시각만 채운다.
  async saveUsualViews(
    settlementId: string,
    values: {
      usualViews: number | null;
      multiplierTenths: number | null;
      readAt: Date;
    },
  ): Promise<boolean> {
    const { count } = await this.prisma.settlement.updateMany({
      where: { id: settlementId, usualReadAt: null, deletedAt: null },
      data: {
        usualViews: values.usualViews,
        multiplierTenths: values.multiplierTenths,
        usualReadAt: values.readAt,
      },
    });
    return count === 1;
  }

  // 그 가게의 끝난(SETTLED) 가게 오퍼 협업의 정산 줄. since 이후에 정산된 것만이다(체험단 비교가 쓴다).
  listSettledForStore(
    storeId: string,
    since: Date,
  ): Promise<(Settlement & { collaboration: Collaboration })[]> {
    return this.prisma.settlement.findMany({
      where: {
        deletedAt: null,
        // 확인 완료된 정산만이다(확인 전 계산은 아직 쓴 돈이 아니다).
        status: 'CONFIRMED',
        settledAt: { gte: since },
        collaboration: {
          storeId,
          kind: 'STORE_OFFER',
          stage: 'SETTLED',
          deletedAt: null,
        },
      },
      include: { collaboration: true },
      orderBy: { settledAt: 'asc' },
    });
  }

  // 조회 자료 계산을 확인 완료로 바꾼다. from 상태일 때만 바뀌어(사장님 확인·자동 확인은 UNCONFIRMED, 이의 처리는 DISPUTED),
  // 사장님 확인과 자동 확인이 겹치거나 이의가 먼저 이겨도 하나만 이긴다.
  // 이 갱신이 정산 행을 잠근다: 정산 행을 건드리는 길은 "정산 행 → 협업" 순서로 잠근다(원장 판단 P3).
  // onlySource를 주면 그 자료 출처인 계산만 바꾼다(사장님·자동 확인은 연결 계정 자료만 확인한다).
  // corrected를 주면 운영자가 고친 조회수로 다시 계산한 값을 같이 쓴다(이의 처리).
  async confirmCalculation(
    collaborationId: string,
    by: SettlementConfirmer,
    at: Date,
    options: {
      from?: 'UNCONFIRMED' | 'DISPUTED';
      onlySource?: EvidenceSource | null;
      corrected?: CorrectedCalculation;
    },
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.settlement.updateMany({
      where: {
        collaborationId,
        status: options.from ?? 'UNCONFIRMED',
        deletedAt: null,
        ...(options.onlySource ? { evidenceSource: options.onlySource } : {}),
      },
      data: {
        status: 'CONFIRMED',
        confirmedAt: at,
        settledAt: at,
        confirmedBy: by,
        ...(options.corrected ?? {}),
      },
    });
    return count === 1;
  }

  // 이의를 받는다: 확인 전(UNCONFIRMED)인 계산만 DISPUTED로 바꾼다. 확인(사장님·자동)과 겹치면 하나만 이긴다.
  // 정산 행을 먼저 잠그므로 "정산 행 → 협업" 순서를 지킨다.
  async disputeCalculation(
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.settlement.updateMany({
      where: { collaborationId, status: 'UNCONFIRMED', deletedAt: null },
      data: { status: 'DISPUTED' },
    });
    return count === 1;
  }

  // 한 사람이 한 번(유일 제약). 이미 있으면 예외 없이 false다.
  async createDispute(
    row: { collaborationId: string; raisedById: string; reason: string },
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.settlementDispute.createMany({
      data: row,
      skipDuplicates: true,
    });
    return count === 1;
  }

  // 운영자가 이의를 처리했다고 남긴다(아직 처리되지 않은 이의만).
  async resolveDisputes(
    collaborationId: string,
    result: {
      resolution: 'UPHELD_AS_IS' | 'VIEWS_CORRECTED';
      resolvedViews: number | null;
      at: Date;
    },
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.settlementDispute.updateMany({
      where: { collaborationId, resolvedAt: null, deletedAt: null },
      data: {
        resolvedAt: result.at,
        resolution: result.resolution,
        resolvedViews: result.resolvedViews,
      },
    });
  }

  // 협업의 캡처. 협업당 한 장만 받는다(받는 쪽이 협업 행을 잠근 뒤 확인한다).
  findEvidence(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<ViewEvidence | null> {
    return (tx ?? this.prisma).viewEvidence.findFirst({
      where: { collaborationId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  createEvidence(
    row: NewViewEvidence,
    tx: Prisma.TransactionClient,
  ): Promise<ViewEvidence> {
    return tx.viewEvidence.create({ data: row });
  }

  // 운영자가 캡처를 확인했다고 표시한다(아직 확인되지 않은 캡처만).
  async confirmEvidence(
    collaborationId: string,
    operator: string,
    at: Date,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.viewEvidence.updateMany({
      where: { collaborationId, confirmedAt: null, deletedAt: null },
      data: { confirmedAt: at, confirmedBy: operator },
    });
  }

  // 계산을 만들기 전에 오퍼 → 협업 순으로 행을 잠근다(운영 명령·결제·오퍼와 같은 순서). 협업이 없으면 false다.
  // 정산 행이 아직 없을 때만 부르므로 "정산 행 → 협업" 순서와 부딪치지 않는다.
  async lockCollaboration(
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    await tx.$queryRaw`
      SELECT o.id FROM offers o
      JOIN collaborations c ON c.offer_id = o.id
      WHERE c.id = ${collaborationId}::uuid FOR UPDATE OF o`;
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM collaborations WHERE id = ${collaborationId}::uuid FOR UPDATE`;
    return rows.length > 0;
  }

  // 협업당 한 줄(유일 제약). 이미 있으면 예외 없이 false다(호출한 쪽 트랜잭션이 중단되지 않는다).
  async createSettlement(
    row: NewSettlement,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.settlement.createMany({
      data: row,
      skipDuplicates: true,
    });
    return count === 1;
  }

  // 중복 방지 키(유일 제약)가 같은 지급·환급의 두 번째 줄을 막는다. 이미 있으면 그대로 둔다.
  async createPayoutIfAbsent(
    row: NewPayout,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    await (tx ?? this.prisma).payout.createMany({
      data: row,
      skipDuplicates: true,
    });
  }

  async createRefundIfAbsent(
    row: NewRefund,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    await (tx ?? this.prisma).refund.createMany({
      data: row,
      skipDuplicates: true,
    });
  }

  findPayoutByKey(
    idempotencyKey: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Payout | null> {
    return (tx ?? this.prisma).payout.findFirst({
      where: { idempotencyKey, deletedAt: null },
    });
  }

  // 체결된 계약의 조건 사본(JSON). 정산이 읽는 보상은 이 사본뿐이다(브랜드 협업의 terms 칸은 비어 있다).
  // 계약 모듈이 정산 모듈을 import하므로 이 모듈이 계약 모듈을 쓸 수 없어 표를 직접 읽는다(협업 저장소가 오퍼 표를 읽는 것과 같다).
  async findConcludedContractSnapshot(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<unknown> {
    const row = await (tx ?? this.prisma).contract.findFirst({
      where: { collaborationId, status: 'CONCLUDED', deletedAt: null },
      select: { termsSnapshot: true },
    });
    return row?.termsSnapshot ?? null;
  }

  // 소프트 삭제된 협업의 지급은 없는 것과 같다: 송금 작업이 보내지 않는다(Ruling 23).
  async findPayoutWithCreator(id: string): Promise<PayoutWithCreator | null> {
    const row = await this.prisma.payout.findFirst({
      where: { id, deletedAt: null, collaboration: { deletedAt: null } },
      include: {
        collaboration: {
          select: { creatorId: true, commissionerId: true, kind: true },
        },
      },
    });
    if (!row) return null;
    const { collaboration, ...payout } = row;
    return {
      ...payout,
      creatorId: collaboration.creatorId,
      commissionerId: collaboration.commissionerId,
      collaborationKind: collaboration.kind,
    };
  }

  // 그 크리에이터에게 아직 나가지 않은 지급(대기, 실패)의 지급일. 회원 탈퇴가 받을 돈이 남았는지와 날짜를 본다.
  async listUnpaidPayoutDates(creatorId: string): Promise<Date[]> {
    const rows = await this.prisma.payout.findMany({
      where: {
        status: { in: ['PENDING', 'FAILED'] },
        deletedAt: null,
        collaboration: { creatorId, deletedAt: null },
      },
      select: { scheduledFor: true },
    });
    return rows.map((r) => r.scheduledFor);
  }

  // 그 크리에이터의 대기 중 지급 가운데 지급일이 before보다 이른 것. 소프트 삭제된 협업의 지급은 다시 예약하지 않는다(Ruling 23).
  listOverduePendingPayouts(
    creatorId: string,
    before: Date,
  ): Promise<Payout[]> {
    return this.prisma.payout.findMany({
      where: {
        status: 'PENDING',
        scheduledFor: { lt: before },
        deletedAt: null,
        collaboration: { creatorId, deletedAt: null },
      },
      orderBy: { scheduledFor: 'asc' },
    });
  }

  // 대기 중인 지급의 지급일만 옮긴다. 그사이 보내졌다면 0행이라 false다.
  async reschedulePayout(id: string, scheduledFor: Date): Promise<boolean> {
    const { count } = await this.prisma.payout.updateMany({
      where: { id, status: 'PENDING', deletedAt: null },
      data: { scheduledFor },
    });
    return count === 1;
  }

  // PENDING일 때만 바꾼다. 같은 작업이 두 번 돌아도 한 번만 바뀌고, 바뀐 행이 0이면 false다.
  async markPayoutDone(id: string, externalId: string): Promise<boolean> {
    const { count } = await this.prisma.payout.updateMany({
      where: { id, status: 'PENDING', deletedAt: null },
      data: { status: 'DONE', externalId },
    });
    return count === 1;
  }

  // 운영자가 실패한 지급을 다시 보내려고 대기로 되돌린다. FAILED가 아니면 0행이라 false다.
  async markPayoutPending(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await (tx ?? this.prisma).payout.updateMany({
      where: { id, status: 'FAILED', deletedAt: null },
      data: { status: 'PENDING' },
    });
    return count === 1;
  }

  async markPayoutFailed(id: string): Promise<boolean> {
    const { count } = await this.prisma.payout.updateMany({
      where: { id, status: 'PENDING', deletedAt: null },
      data: { status: 'FAILED' },
    });
    return count === 1;
  }

  findRefundByKey(
    idempotencyKey: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Refund | null> {
    return (tx ?? this.prisma).refund.findFirst({
      where: { idempotencyKey, deletedAt: null },
    });
  }

  // 소프트 삭제된 협업의 환급은 없는 것과 같다: 환급 작업이 PG로 보내지 않는다(Ruling 23).
  findRefundById(id: string): Promise<Refund | null> {
    return this.prisma.refund.findFirst({
      where: { id, deletedAt: null, collaboration: { deletedAt: null } },
    });
  }

  // 대기 중인 환급, 그리고 운영자가 다시 보내는 실패한 환급만 DONE으로 바꾼다. 이미 DONE이면 0행이다.
  async markRefundDone(id: string, externalId: string): Promise<boolean> {
    const { count } = await this.prisma.refund.updateMany({
      where: { id, status: { in: ['PENDING', 'FAILED'] }, deletedAt: null },
      data: { status: 'DONE', externalId },
    });
    return count === 1;
  }
}
