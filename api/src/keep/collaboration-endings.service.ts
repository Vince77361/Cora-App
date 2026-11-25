import { Injectable, Logger } from '@nestjs/common';
import { CollaborationStage, Prisma } from '@prisma/client';
import { Clock } from '../common/clock';
import { DRAFT_CLEANUP_DAYS, isEndStage } from '../common/collaboration-end';
import { JobScheduler } from '../jobs/job-scheduler';
import { keepEntriesFor } from './keep-rules';
import { KeepRepository } from './keep.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

export const draftCleanupJobKey = (collaborationId: string): string =>
  `draft-cleanup:${collaborationId}`;

// 협업이 끝나는 모든 길이 부르는 한 곳. 양쪽 보관함 줄을 규칙대로 만든다(onEnded, 종료 트랜잭션 안).
// 브랜드 계약의 초안 파일 정리 작업은 커밋 뒤에 따로 올린다(scheduleDraftCleanupAfterEnd).
@Injectable()
export class CollaborationEndingsService {
  private readonly logger = new Logger(CollaborationEndingsService.name);

  constructor(
    private readonly repository: KeepRepository,
    private readonly jobs: JobScheduler,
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

  // 초안 파일 정리 작업을 지금 + 90일에 올린다. 브랜드 계약의 종료가 커밋된 뒤에, 트랜잭션 밖에서 부른다.
  // onEnded 안(돈이 움직이는 트랜잭션)에서 올리지 않는 이유: Redis(BullMQ)가 느리면 5초 제한을 넘겨 정산 전체가 롤백되고,
  // 롤백되면 끝나지 않은 협업의 파일을 90일 뒤에 지우는 고아 작업이 남는다.
  // 지금도 끝 단계인 브랜드 계약이고 정리할 초안 파일이 있을 수 있을 때(올리는 중·제출한 판본, 또는 파일 행이 남은 판본)만 올린다. 같은 키라 몇 번 불러도 한 번만 올라간다.
  // 올리지 못해도 던지지 않는다(돈 길을 막지 않는다): 오류 이름만 남기고 넘어간다. 작업이 도는 날 처리기가 끝난 지 90일인지 다시 본다.
  async scheduleDraftCleanupAfterEnd(collaborationId: string): Promise<void> {
    try {
      const row = await this.repository.findCollaboration(collaborationId);
      if (
        !row ||
        row.kind !== 'BRAND_CONTRACT' ||
        !isEndStage(row.kind, row.stage)
      ) {
        return;
      }
      if (!(await this.repository.hasLiveDraft(collaborationId))) return;
      await this.jobs.schedule(
        'draft-file-cleanup',
        { collaborationId },
        new Date(this.clock.now().getTime() + DRAFT_CLEANUP_DAYS * DAY_MS),
        draftCleanupJobKey(collaborationId),
      );
    } catch (error) {
      this.logger.error(
        `초안 파일 정리 작업을 올리지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }
}
