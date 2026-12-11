import { Injectable } from '@nestjs/common';
import { Prisma, User, UserRole } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  // 동시에 두 번 호출돼도 행이 하나만 생기도록 upsert를 쓴다. 이미 있으면 바꾸지 않는다.
  upsert(id: string): Promise<User> {
    return this.prisma.user.upsert({
      where: { id },
      create: { id },
      update: {},
    });
  }

  updateRole(id: string, role: UserRole): Promise<User> {
    return this.prisma.user.update({ where: { id }, data: { role } });
  }

  // 이용 정지(운영 명령 suspend-user). 탈퇴한 사용자는 없는 것이다. 이미 정지돼 있으면 시각을 바꾸지 않는다(멱등).
  // 조건을 UPDATE 문장 안에 두어 같은 명령이 겹쳐도 시각이 한 번만 쓰인다.
  async suspend(
    userId: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<'SUSPENDED' | 'ALREADY' | 'NOT_FOUND'> {
    const user = await tx.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { suspendedAt: true },
    });
    if (!user) return 'NOT_FOUND';
    if (user.suspendedAt !== null) return 'ALREADY';
    const { count } = await tx.user.updateMany({
      where: { id: userId, deletedAt: null, suspendedAt: null },
      data: { suspendedAt: now },
    });
    return count === 1 ? 'SUSPENDED' : 'ALREADY';
  }

  // 이용 정지 해제(운영 명령 unsuspend-user). 정지돼 있지 않으면 아무것도 바꾸지 않는다(멱등).
  async unsuspend(
    userId: string,
    tx: Prisma.TransactionClient,
  ): Promise<'RESUMED' | 'NOT_SUSPENDED' | 'NOT_FOUND'> {
    const user = await tx.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { suspendedAt: true },
    });
    if (!user) return 'NOT_FOUND';
    if (user.suspendedAt === null) return 'NOT_SUSPENDED';
    const { count } = await tx.user.updateMany({
      where: { id: userId, deletedAt: null, suspendedAt: { not: null } },
      data: { suspendedAt: null },
    });
    return count === 1 ? 'RESUMED' : 'NOT_SUSPENDED';
  }
}
