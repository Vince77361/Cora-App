import { Injectable } from '@nestjs/common';
import { OfferKind, Payment, PaymentMethod, Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface NewPayment {
  collaborationId: string;
  amountEscrow: number;
  amountFee: number;
  feeRate: number;
  method: PaymentMethod;
  requestedAt: Date;
}

// 되돌리기 신호. 값(result)을 실어 transaction이 그 값을 돌려주게 한다.
class Rollback<R> extends Error {
  constructor(readonly result: R) {
    super('rollback');
  }
}

// 결제 조회와 상태 변경은 모두 여기를 거친다. 상태 변경은 조건부 갱신(승인은 WHERE status IN (PENDING, CANCELLED), 실패는 PENDING만)이라
// 같은 통지가 동시에 여러 번 와도 한 번만 바뀌고, 바뀐 행이 0이면 false를 돌려 서비스가 "이미 처리됨"으로 본다.
@Injectable()
export class PaymentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<Payment | null> {
    return this.prisma.payment.findFirst({ where: { id, deletedAt: null } });
  }

  // 협업을 만든 오퍼의 종류. 수수료율을 고를 때 쓴다(입찰 설계 B4: 협업 종류는 늘 STORE_OFFER라 오퍼로 가린다).
  // 오퍼 없는 협업(옛 데이터)은 보통 오퍼로 본다.
  async offerKindOf(collaborationId: string): Promise<OfferKind> {
    const row = await this.prisma.collaboration.findUnique({
      where: { id: collaborationId },
      select: { offer: { select: { kind: true } } },
    });
    return row?.offer?.kind ?? 'STANDARD';
  }

  // 협업의 보관을 시작시킨 결제. 승인 트랜잭션이 결제의 승인 시각과 협업의 fundedAt에 같은 시각(now)을 쓰므로,
  // 승인된 결제 가운데 approvedAt이 협업의 fundedAt과 같은 것이 정확히 그 결제다.
  // 뒤늦게 승인돼 협업에 반영되지 못한 결제(끝난 협업, 이중 결제)는 다른 시각에 승인되므로 섞이지 않는다.
  async findFundingPayment(collaborationId: string): Promise<Payment | null> {
    return (
      (await this.mapFundingPayments([collaborationId])).get(collaborationId) ??
      null
    );
  }

  // 협업 여러 개의 보관을 시작시킨 결제(위와 같은 기준)를 한 번에. 키는 협업 id다.
  async mapFundingPayments(ids: string[]): Promise<Map<string, Payment>> {
    const map = new Map<string, Payment>();
    if (ids.length === 0) return map;
    const rows = await this.prisma.payment.findMany({
      where: {
        collaborationId: { in: ids },
        status: 'APPROVED',
        pgTransactionId: { not: null },
        deletedAt: null,
      },
      include: { collaboration: { select: { fundedAt: true } } },
      orderBy: { createdAt: 'asc' },
    });
    for (const { collaboration, ...payment } of rows) {
      if (
        payment.approvedAt &&
        collaboration.fundedAt &&
        payment.approvedAt.getTime() === collaboration.fundedAt.getTime() &&
        !map.has(payment.collaborationId)
      ) {
        map.set(payment.collaborationId, payment);
      }
    }
    return map;
  }

  // 같은 협업의 대기 중 결제를 취소로 바꾸고 새 결제를 만든다. 호출한 쪽의 트랜잭션 안에서 하므로 대기 결제가 둘이 되지 않는다.
  // 진행 중인 결제(60분 안)는 호출한 쪽이 먼저 409로 막으므로, 여기서 취소되는 것은 60분이 지나 만료된 대기 결제뿐이다.
  // 협업 행은 잠그지 않는다: 승인 트랜잭션이 오퍼 → 결제 → 협업 순으로 잡으므로 여기서 협업을 먼저 잡으면 교착이 난다.
  // 호출한 쪽이 먼저 오퍼 행을 잠가(오퍼 → 결제) 동시에 만드는 요청을 한 줄로 세운다.
  async replacePending(
    input: NewPayment,
    tx: Prisma.TransactionClient,
  ): Promise<Payment> {
    await tx.payment.updateMany({
      where: {
        collaborationId: input.collaborationId,
        status: 'PENDING',
        deletedAt: null,
      },
      data: { status: 'CANCELLED' },
    });
    return tx.payment.create({ data: input });
  }

  // 협업의 대기·취소 결제 행을 id 순서로 잠근다(트랜잭션이 끝날 때까지). 승인이 결제 → 협업 순으로 잡으므로,
  // 결제를 만들면서 협업도 다시 읽는 쪽(가게 결제 생성)이 이것을 먼저 부르면 서로 기다리지 않는다.
  async lockOpenPayments(
    collaborationId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.$queryRaw`
      SELECT id FROM payments
      WHERE collaboration_id = ${collaborationId}::uuid AND deleted_at IS NULL
        AND status IN ('PENDING', 'CANCELLED')
      ORDER BY id FOR UPDATE`;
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

  // 대기 중이거나, 새 결제에 밀려 취소된 결제(결제창을 닫았다가 다시 결제한 뒤 첫 결제창의 승인이 뒤늦게 온 경우)만 승인으로 바꾼다.
  // 실패한 결제와 이미 승인된 결제는 0행이다.
  async markApproved(
    id: string,
    pgTransactionId: string,
    approvedAt: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await (tx ?? this.prisma).payment.updateMany({
      where: {
        id,
        status: { in: ['PENDING', 'CANCELLED'] },
        deletedAt: null,
      },
      data: { status: 'APPROVED', pgTransactionId, approvedAt },
    });
    return count === 1;
  }

  async markFailed(id: string): Promise<boolean> {
    const { count } = await this.prisma.payment.updateMany({
      where: { id, status: 'PENDING', deletedAt: null },
      data: { status: 'FAILED' },
    });
    return count === 1;
  }
}
