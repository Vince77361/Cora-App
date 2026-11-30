// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.
import { Injectable } from '@nestjs/common';
import { Prisma, ProductionGuide } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';

export interface NewGuide {
  collaborationId: string;
  termsVersion: number;
  brandDecides: string[];
  creatorDecides: string[];
  scenes: string[];
}

// 기획 가이드(production_guides) 표. 쓰기는 모두 shareCount를 기대값으로 건 조건부 갱신이다:
// 같은 요청이 동시에 와도 한 번만 바뀌고, 바뀐 행이 0이면 false를 돌려 서비스가 409로 바꾼다.
@Injectable()
export class GuidesRepository {
  constructor(private readonly prisma: PrismaService) {}

  private client(tx?: Prisma.TransactionClient) {
    return tx ?? this.prisma;
  }

  transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(run);
  }

  find(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<ProductionGuide | null> {
    return this.client(tx).productionGuide.findUnique({
      where: { collaborationId },
    });
  }

  // 협업마다 행은 하나뿐이다(유니크). 동시에 두 요청이 만들려 해도 하나만 만들어지고 나머지는 조용히 넘어간다.
  async createIfAbsent(data: NewGuide): Promise<void> {
    await this.prisma.productionGuide.createMany({
      data: [data],
      skipDuplicates: true,
    });
  }

  // 나만 보는 초안 저장: 작업본과 저장 시각만 바꾼다. 사본·횟수는 건드리지 않는다.
  async saveDraft(
    collaborationId: string,
    expectedShareCount: number,
    scenes: string[],
    now: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.productionGuide.updateMany({
      where: { collaborationId, shareCount: expectedShareCount },
      data: { scenes, draftSavedAt: now },
    });
    return count === 1;
  }

  // 브랜드에 검토 요청: 작업본을 사본으로 만들고 횟수를 하나 올린다. 방향 수정 요청 시각은 그대로 둔다.
  async share(
    collaborationId: string,
    expectedShareCount: number,
    scenes: string[],
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.productionGuide.updateMany({
      where: { collaborationId, shareCount: expectedShareCount },
      data: {
        scenes,
        sharedScenes: scenes,
        sharedAt: now,
        shareCount: { increment: 1 },
      },
    });
    return count === 1;
  }

  // 방향 수정 요청은 검토 요청을 한 번 받은 뒤 한 번만이다.
  async markRevisionRequested(
    collaborationId: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const { count } = await tx.productionGuide.updateMany({
      where: { collaborationId, shareCount: 1, revisionRequestedAt: null },
      data: { revisionRequestedAt: now },
    });
    return count === 1;
  }

  // 같은 모듈의 초안 표(draft_versions)를 읽기만 한다: 초안이 제출된 뒤에는 방향 수정을 요청할 수 없다.
  async hasSubmittedDraft(collaborationId: string): Promise<boolean> {
    const count = await this.prisma.draftVersion.count({
      where: { collaborationId, status: 'SUBMITTED' },
    });
    return count > 0;
  }
}
