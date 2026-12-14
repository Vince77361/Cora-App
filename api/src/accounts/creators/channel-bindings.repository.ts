import { Injectable } from '@nestjs/common';
import { CreatorChannelBinding, Prisma, SnsPlatform } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

export type ChannelBindingRow = CreatorChannelBinding;

// 유튜브 채널처럼 토큰 없이 "계정 id만" 묶는 연결. 살아 있는 행(deleted_at IS NULL)만 본다.
// 같은 채널을 두 사람이, 한 사람이 같은 플랫폼에 둘을 묶는 일은 부분 유일 인덱스가 막는다.
@Injectable()
export class ChannelBindingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findLiveByCreator(
    creatorId: string,
    platform: SnsPlatform,
  ): Promise<ChannelBindingRow | null> {
    return this.prisma.creatorChannelBinding.findFirst({
      where: { creatorId, platform, deletedAt: null },
    });
  }

  findLiveByExternalId(
    platform: SnsPlatform,
    externalId: string,
  ): Promise<ChannelBindingRow | null> {
    return this.prisma.creatorChannelBinding.findFirst({
      where: { platform, externalId, deletedAt: null },
    });
  }

  // 부분 유일 인덱스에 지면(동시에 같은 채널·같은 사람이 먼저 묶음) CONFLICT다.
  // 읽고 쓰는 사이에 끼어든 쓰기를 막는 건 이 인덱스뿐이라, 호출한 쪽은 CONFLICT면 다시 읽어 판정한다.
  async create(
    creatorId: string,
    platform: SnsPlatform,
    externalId: string,
  ): Promise<'CREATED' | 'CONFLICT'> {
    try {
      await this.prisma.creatorChannelBinding.create({
        data: { creatorId, platform, externalId },
      });
      return 'CREATED';
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return 'CONFLICT';
      }
      throw error;
    }
  }

  // 지우는 것은 soft delete다(행을 남겨 두고 인덱스에서만 빠진다).
  // tx를 주면 그 트랜잭션 안에서 지운다(운영 명령이 감사 기록과 함께 한 번에 커밋하려고).
  async softDelete(
    creatorId: string,
    platform: SnsPlatform,
    at: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await (
      tx ?? this.prisma
    ).creatorChannelBinding.updateMany({
      where: { creatorId, platform, deletedAt: null },
      data: { deletedAt: at },
    });
    return count > 0;
  }

  // 탈퇴한 크리에이터의 묶음을 행째 지운다(soft delete가 아니다). 처리방침의 "탈퇴 시 삭제"를 지키려는 것이고,
  // 채널 id(external_id)가 행에 남지 않아야 진짜 주인이 다른 계정으로 같은 채널을 다시 묶을 수 있다.
  // 이미 soft delete된 행(운영 명령이 푼 것)도 함께 지운다: 여전히 그 사람의 채널 id를 들고 있기 때문이다.
  async deleteAllOfCreator(creatorId: string): Promise<number> {
    const { count } = await this.prisma.creatorChannelBinding.deleteMany({
      where: { creatorId },
    });
    return count;
  }
}
