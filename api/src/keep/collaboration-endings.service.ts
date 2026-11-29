import { Injectable } from '@nestjs/common';
import { CollaborationStage, Prisma } from '@prisma/client';
import { Clock } from '../common/clock';
import { isEndStage } from '../common/collaboration-end';
import { keepEntriesFor } from './keep-rules';
import { KeepRepository } from './keep.repository';

// 협업이 끝나는 모든 길이 부르는 한 곳. 양쪽 보관함 줄을 규칙대로 만든다(onEnded, 종료 트랜잭션 안).
@Injectable()
export class CollaborationEndingsService {
  constructor(
    private readonly repository: KeepRepository,
    private readonly clock: Clock,
  ) {}

  // 협업을 읽어 끝난 단계가 아니면 아무것도 하지 않는다. 끝났으면 규칙(keepEntriesFor)이 정한 줄을 넣고,
  // 같은 협업에 몇 번 불려도 결과가 같다(이미 있는 줄은 건드리지 않는다).
  // 종료 전이와 같은 트랜잭션 안에서 부른다: 줄을 못 만들면 던지고, 그러면 종료도 함께 되돌아가
  // "끝났는데 보관함 줄이 없는" 협업이 남지 않는다(호출한 쪽이 트랜잭션을 준 경우).
  //
  // stageBefore: 끝내기 직전의 단계. 그만두기(drop)는 협업의 stageBeforeHalt를 채우지 않으므로, 문의(INQUIRY)에서 그만둔 것을
  // 가려내려면(줄을 만들지 않는다) 부르는 쪽이 직전 단계를 넘겨야 한다. 안 넘기면 협업 행의 stageBeforeHalt를 쓴다.
  async onEnded(
    collaborationId: string,
    tx?: Prisma.TransactionClient,
    stageBefore?: CollaborationStage | null,
  ): Promise<void> {
    const row = await this.repository.findCollaboration(collaborationId, tx);
    if (!row || !isEndStage(row.kind, row.stage)) return;
    const now = this.clock.now();

    const plans = keepEntriesFor({
      kind: row.kind,
      stage: row.stage,
      fundedAt: row.fundedAt,
      commissionerId: row.commissionerId,
      creatorId: row.creatorId,
      dropReason: row.dropReason,
      droppedById: row.droppedById,
      stageBeforeHalt: stageBefore ?? row.stageBeforeHalt,
      deliveryStatus: row.deliveryStatus,
    });
    await this.repository.insertEntries(
      plans.map((plan) => ({
        ...plan,
        collaborationId: row.id,
        endedAt: now,
      })),
      tx,
    );
  }
}
