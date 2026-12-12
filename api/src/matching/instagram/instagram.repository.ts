import { Injectable } from '@nestjs/common';
import { InstagramConnection } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

@Injectable()
export class InstagramRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 지워진(deleted_at) 행은 없는 것으로 본다.
  findByCreatorId(creatorId: string): Promise<InstagramConnection | null> {
    return this.prisma.instagramConnection.findFirst({
      where: { creatorId, deletedAt: null },
    });
  }

  // 팔로워 수를 새로 읽을 연결: 지우지 않았고 마지막 갱신이 olderThan보다 앞선 것. 가장 오래된 것부터 읽는다.
  // 토큰은 SNS 연결에만 있어서 인스타그램 SNS 연결이 ACTIVE인 크리에이터만 고른다. 옮겨 온 옛 연결(NEEDS_RECONNECT)까지
  // 고르면 읽지도 못하고 매일 경고만 남긴다(다시 연결하면 다음 날부터 다시 고른다).
  listStaleFollowers(olderThan: Date): Promise<InstagramConnection[]> {
    return this.prisma.instagramConnection.findMany({
      where: {
        deletedAt: null,
        refreshedAt: { lt: olderThan },
        creator: {
          snsConnections: {
            some: { platform: 'INSTAGRAM', status: 'ACTIVE', deletedAt: null },
          },
        },
      },
      orderBy: { refreshedAt: 'asc' },
    });
  }

  // 읽은 뒤 연결이 풀렸을 수 있어 updateMany로 쓴다(없는 줄이면 아무 일도 하지 않는다).
  async updateFollowers(
    id: string,
    followers: number,
    refreshedAt: Date,
  ): Promise<void> {
    await this.prisma.instagramConnection.updateMany({
      where: { id, deletedAt: null },
      data: { followers, refreshedAt },
    });
  }

  // 연결을 풀면 토큰까지 지운다. 줄을 남겨 두면 아이디 유일 제약이 그 아이디를 계속 막는다.
  async remove(creatorId: string): Promise<void> {
    await this.prisma.instagramConnection.deleteMany({ where: { creatorId } });
  }
}
