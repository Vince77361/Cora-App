import { Injectable, Logger } from '@nestjs/common';
import { CollaborationStage, Prisma } from '@prisma/client';
import { Clock } from '../common/clock';
import { JobScheduler } from '../jobs/job-scheduler';
import { isEndStage, keepEntriesFor } from './keep-rules';
import { KeepRepository } from './keep.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
// 초안 파일은 협업이 끝난 뒤 이만큼 지나면 지운다. 댓글과 기록, 파일 번호는 남긴다.
export const DRAFT_CLEANUP_DAYS = 90;

export const draftCleanupJobKey = (collaborationId: string): string =>
  `draft-cleanup:${collaborationId}`;

// 협업이 끝나는 모든 길이 부르는 한 곳. 양쪽 보관함 줄을 규칙대로 만들고, 브랜드 계약의 초안 파일 정리 작업을 올린다.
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
    });
    await this.repository.insertEntries(
      plans.map((plan) => ({
        ...plan,
        collaborationId: row.id,
        endedAt: now,
      })),
      tx,
    );

    if (row.kind === 'BRAND_CONTRACT') {
      await this.scheduleDraftCleanup(row.id, now, tx);
    }
  }

  // 초안 파일 정리 작업을 끝난 날 + 90일에 올린다. 같은 키라 몇 번 불러도 한 번만 올라간다.
  // 작업을 올리지 못해도 협업을 끝내는 일(돈이 움직이는 트랜잭션)을 막지 않는다: 오류를 남기고 넘어간다.
  // 트랜잭션 안에서 부르면 커밋보다 먼저 올라가지만, 작업은 90일 뒤에 돌고 처리기가 끝난 협업인지 다시 본다.
  private async scheduleDraftCleanup(
    collaborationId: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    if (!(await this.repository.hasLiveDraft(collaborationId, tx))) return;
    try {
      await this.jobs.schedule(
        'draft-file-cleanup',
        { collaborationId },
        new Date(now.getTime() + DRAFT_CLEANUP_DAYS * DAY_MS),
        draftCleanupJobKey(collaborationId),
      );
    } catch (error) {
      this.logger.error(
        `초안 파일 정리 작업을 올리지 못했어요: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }
}
