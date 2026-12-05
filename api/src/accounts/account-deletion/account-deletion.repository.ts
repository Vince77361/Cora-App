import { Injectable } from '@nestjs/common';
import { AccountDeletion, AccountDeletionStatus } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

// 사용자 행은 지우지 않는다. 장부·계약·동의 기록이 RESTRICT로 가리키기 때문이고, 탈퇴는 users.deleted_at으로 표시한다.
@Injectable()
export class AccountDeletionRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByUserId(userId: string): Promise<AccountDeletion | null> {
    return this.prisma.accountDeletion.findUnique({ where: { userId } });
  }

  // 한 트랜잭션: 사용자 행(없으면 만든다)에 탈퇴 시각을 채우고 진행 기록을 REQUESTED로 만든다.
  // 이미 요청한 사용자는 아무것도 바꾸지 않고 있던 기록을 돌려준다(동시에 두 번 눌러도 한 건).
  request(userId: string, now: Date): Promise<AccountDeletion> {
    return this.prisma.$transaction(async (tx) => {
      await tx.user.upsert({
        where: { id: userId },
        create: { id: userId, deletedAt: now },
        update: {},
      });
      await tx.user.updateMany({
        where: { id: userId, deletedAt: null },
        data: { deletedAt: now },
      });
      return tx.accountDeletion.upsert({
        where: { userId },
        create: { userId, status: 'REQUESTED', requestedAt: now },
        update: {},
      });
    });
  }

  // 정리 작업이 한 번 시작됐다.
  markStarted(userId: string, now: Date): Promise<AccountDeletion> {
    return this.prisma.accountDeletion.update({
      where: { userId },
      data: { attempts: { increment: 1 }, updatedAt: now },
    });
  }

  async setStatus(
    userId: string,
    status: AccountDeletionStatus,
    now: Date,
    fields: { lastErrorCode?: string | null; doneAt?: Date } = {},
  ): Promise<void> {
    await this.prisma.accountDeletion.update({
      where: { userId },
      data: { status, updatedAt: now, ...fields },
    });
  }

  async recordFailure(
    userId: string,
    lastErrorCode: string,
    now: Date,
  ): Promise<void> {
    await this.prisma.accountDeletion.update({
      where: { userId },
      data: { lastErrorCode, updatedAt: now },
    });
  }

  // 운영 명령 resume-deletion: 멈춘(BLOCKED) 것만 다시 REQUESTED로 돌린다. 감사 기록과 한 트랜잭션이라 tx를 받는다.
  async reopenBlocked(
    userId: string,
    now: Date,
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
  ): Promise<boolean> {
    const { count } = await tx.accountDeletion.updateMany({
      where: { userId, status: 'BLOCKED' },
      data: { status: 'REQUESTED', lastErrorCode: null, updatedAt: now },
    });
    return count === 1;
  }
}
