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
  // 이미 요청한 사용자는 아무것도 바꾸지 않고 있던 기록을 돌려준다(동시에 두 번 눌러도 한 건). created는 이번에 새로 만들었는가다.
  request(
    userId: string,
    now: Date,
  ): Promise<{ row: AccountDeletion; created: boolean }> {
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
      const existing = await tx.accountDeletion.findUnique({
        where: { userId },
      });
      if (existing) return { row: existing, created: false };
      const row = await tx.accountDeletion.create({
        data: { userId, status: 'REQUESTED', requestedAt: now },
      });
      return { row, created: true };
    });
  }

  // 접수 직후의 재확인에서 막는 사유가 나왔을 때 접수를 되돌린다. 아직 작업이 시작되지 않은(attempts 0, REQUESTED) 기록만
  // 지운다: 정리가 시작된 뒤에는 되돌릴 수 없으므로 아무것도 바꾸지 않고 false를 돌려준다.
  // 같은 사용자의 요청이 동시에 두 번 와서 다른 요청이 이미 되돌렸다면 기록이 없다. 그것도 "되돌려졌다"(true)다.
  //
  // 되돌리면 행을 `deleted_at`으로 표시하지 않고 물리적으로 지운다. 지우는 대상은 REQUESTED이고 attempts가 0인 행뿐이라
  // 정리된 것이 아무것도 없는 접수이고, user_id가 유일 키라서 행이 남아 있으면 나중에 다시 탈퇴를 요청할 수 없기 때문이다.
  // "접수했다가 되돌림"의 흔적은 보안 로그에 남는다.
  cancelRequest(userId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.accountDeletion.deleteMany({
        where: { userId, status: 'REQUESTED', attempts: 0 },
      });
      if (count === 1) {
        await tx.user.updateMany({
          where: { id: userId },
          data: { deletedAt: null },
        });
        return true;
      }
      return (
        (await tx.accountDeletion.findUnique({ where: { userId } })) === null
      );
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
