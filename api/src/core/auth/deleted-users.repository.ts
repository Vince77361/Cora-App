import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DeletedUsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 기본 키 조회 한 번이다. 행이 아직 없는 사용자(첫 로그인)는 탈퇴하지 않은 것이다.
  async isDeleted(userId: string): Promise<boolean> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { deletedAt: true },
    });
    return row?.deletedAt != null;
  }
}
