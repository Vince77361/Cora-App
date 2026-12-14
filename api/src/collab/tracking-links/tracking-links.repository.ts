import { Injectable } from '@nestjs/common';
import type { CollaborationStage, TrackingLink } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

// 누르는 사람이 보는 길(GET /t/:code)이 필요한 만큼만 읽는다.
export type TrackingLinkLookup = {
  id: string;
  collaborationId: string;
  destinationUrl: string;
  collaboration: {
    stage: CollaborationStage;
    submittedAt: Date | null;
    countingEndsAt: Date | null;
  };
};

@Injectable()
export class TrackingLinksRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 지워진 협업의 링크는 없는 것으로 본다.
  findByCode(code: string): Promise<TrackingLinkLookup | null> {
    return this.prisma.trackingLink.findFirst({
      where: { code, collaboration: { deletedAt: null } },
      select: {
        id: true,
        collaborationId: true,
        destinationUrl: true,
        collaboration: {
          select: { stage: true, submittedAt: true, countingEndsAt: true },
        },
      },
    });
  }

  findByCollaboration(collaborationId: string): Promise<TrackingLink | null> {
    return this.prisma.trackingLink.findUnique({ where: { collaborationId } });
  }

  // 협업 하나에 링크 하나(collaboration_id 유일)이고 code도 유일이다. 둘 중 어느 쪽이 겹쳐도 던지지 않고 false로 알린다.
  // 어느 쪽인지는 부르는 쪽이 findByCollaboration으로 가른다.
  async create(input: {
    collaborationId: string;
    code: string;
    destinationUrl: string;
    createdAt: Date;
  }): Promise<boolean> {
    const result = await this.prisma.trackingLink.createMany({
      data: [input],
      skipDuplicates: true,
    });
    return result.count === 1;
  }

  // (링크, 날, 지문)이 이미 있으면 넣지 않고 false다. 같은 기기의 같은 날 반복 클릭을 DB가 한 번으로 만든다.
  async insertClick(input: {
    trackingLinkId: string;
    day: Date;
    fingerprint: string;
    createdAt: Date;
  }): Promise<boolean> {
    const result = await this.prisma.trackingClick.createMany({
      data: [input],
      skipDuplicates: true,
    });
    return result.count === 1;
  }

  // 그 협업의 클릭 중 until까지(포함) 센 것의 수.
  countClicks(collaborationId: string, until: Date): Promise<number> {
    return this.prisma.trackingClick.count({
      where: {
        trackingLink: { collaborationId },
        createdAt: { lte: until },
      },
    });
  }

  async deleteClicks(collaborationIds: string[]): Promise<number> {
    if (collaborationIds.length === 0) return 0;
    const result = await this.prisma.trackingClick.deleteMany({
      where: { trackingLink: { collaborationId: { in: collaborationIds } } },
    });
    return result.count;
  }
}
