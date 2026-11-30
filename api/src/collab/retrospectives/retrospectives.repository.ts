import { Injectable } from '@nestjs/common';
import { KeepEntry, RetroChip, Retrospective } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface RetrospectiveValues {
  goodPoints: RetroChip[];
  changePoints: RetroChip[];
  nextAvailableFrom: Date | null;
  nextHopeFee: number | null;
  wantAgain: boolean;
}

// 회고의 저장소. 회고는 쓴 사람의 것이라 조회는 늘 작성자 id를 건다(남의 회고는 읽을 길이 없다).
// 내 보관함 줄은 이 모듈의 표가 아니지만 회고를 저장할 때 같은 트랜잭션에서 값을 덮어써야 해서 여기서 직접 쓴다(R10).
@Injectable()
export class RetrospectivesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findMine(
    collaborationId: string,
    authorId: string,
  ): Promise<Retrospective | null> {
    return this.prisma.retrospective.findUnique({
      where: { collaborationId_authorId: { collaborationId, authorId } },
    });
  }

  // 지난 날짜 검사에서 "이미 저장된 값"을 가려내려고 읽는다.
  findMyKeepEntry(
    collaborationId: string,
    ownerId: string,
  ): Promise<KeepEntry | null> {
    return this.prisma.keepEntry.findUnique({
      where: { ownerId_collaborationId: { ownerId, collaborationId } },
    });
  }

  // 회고를 저장(없으면 만들고 있으면 바꾼다)하고 내 보관함 줄의 가능한 날·희망 제작비·다시 만날지를 회고 값으로 덮어쓴다. 한 트랜잭션이다.
  // 보관함 줄이 없는 옛 협업(줄 만들기가 생기기 전에 끝난 것, 백필 없음)은 회고만 저장된다.
  // updatedAt은 호출한 쪽의 시계를 쓴다(@updatedAt은 벽시계라서 Clock과 어긋난다).
  save(input: {
    collaborationId: string;
    authorId: string;
    values: RetrospectiveValues;
    now: Date;
  }): Promise<Retrospective> {
    const { collaborationId, authorId, values, now } = input;
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.retrospective.upsert({
        where: { collaborationId_authorId: { collaborationId, authorId } },
        create: {
          collaborationId,
          authorId,
          ...values,
          createdAt: now,
          updatedAt: now,
        },
        update: { ...values, updatedAt: now },
      });
      await tx.keepEntry.updateMany({
        where: { ownerId: authorId, collaborationId },
        data: {
          availableFrom: values.nextAvailableFrom,
          hopeFee: values.nextHopeFee,
          wantAgain: values.wantAgain,
          updatedAt: now,
        },
      });
      return row;
    });
  }
}
