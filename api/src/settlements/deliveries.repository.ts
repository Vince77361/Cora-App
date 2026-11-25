import { Injectable } from '@nestjs/common';
import {
  DeliveryConfirmation,
  Prisma,
  SettlementConfirmer,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// 납품 확인 행(delivery_confirmations)의 저장소. Prisma는 여기서만 쓴다.
// 행은 협업마다 하나이고, 잠금 순서는 협업 → 확인 행이다(행을 바꾸는 호출은 협업 행을 먼저 잠근 트랜잭션 안에서 한다).
@Injectable()
export class DeliveriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  find(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DeliveryConfirmation | null> {
    return (tx ?? this.prisma).deliveryConfirmation.findFirst({
      where: { collaborationId, deletedAt: null },
    });
  }

  // 링크 제출 트랜잭션 안에서 대기(PENDING) 행을 만든다. 유일 제약이 둘째 행을 막는다: 이미 있으면 던져 제출을 되돌린다
  // (같은 협업에 남은 행이 있다면 어긋난 상태이므로 조용히 넘기지 않는다).
  async createPending(
    collaborationId: string,
    confirmDueAt: Date,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.deliveryConfirmation.create({
      data: { collaborationId, status: 'PENDING', confirmDueAt },
    });
  }

  // 대기(PENDING) → 확인(CONFIRMED)을 조건부로 바꾼다. 사장님 확인과 자동 확인이 겹쳐도 하나만 1행을 바꾼다.
  async confirmPending(
    collaborationId: string,
    by: SettlementConfirmer,
    at: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.deliveryConfirmation.updateMany({
      where: { collaborationId, status: 'PENDING', deletedAt: null },
      data: { status: 'CONFIRMED', confirmedAt: at, confirmedBy: by },
    });
    return count === 1;
  }

  // 제출을 되돌릴 때 행을 지운다. 소프트 삭제하면 유일 제약이 다시 제출하는 길을 막으므로 지운다(행이 없어도 오류가 아니다).
  async remove(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    await (tx ?? this.prisma).deliveryConfirmation.deleteMany({
      where: { collaborationId },
    });
  }
}
