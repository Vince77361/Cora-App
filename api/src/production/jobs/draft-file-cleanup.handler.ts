import { Injectable, Logger } from '@nestjs/common';
import { CollaborationsRepository } from '../../collaborations/collaborations.repository';
import { Clock } from '../../common/clock';
import {
  DRAFTS_BUCKET,
  StoragePort,
} from '../../integrations/storage/storage.port';
import { JobScheduler } from '../../jobs/job-scheduler';
import type { JobPayload } from '../../jobs/job-scheduler';
import { DRAFT_CLEANUP_DAYS } from '../../keep/collaboration-endings.service';
import { isEndStage } from '../../keep/keep-rules';
import { DraftsRepository } from '../drafts/drafts.repository';
import { collaborationIdOf } from './draft-job-payload';

const DAY_MS = 24 * 60 * 60 * 1000;

// 협업이 끝난 지 90일이 지나면 초안 파일을 지우는 작업. 댓글, 확인 기록, 판본·파일 행은 남기고(파일 번호와 경로 기록),
// 지운 판본에는 filesPurgedAt을 찍어 화면이 "보관 기간이 지나 초안 파일을 지웠어요"를 보이게 한다.
//
// 작업은 협업을 끝내는 트랜잭션이 커밋된 뒤에 올라가므로(CollaborationEndingsService.scheduleDraftCleanupAfterEnd) 보통 고아가 되지 않지만,
// 방어로 돌 때마다 직접 다시 확인한다:
// 브랜드 계약이고, 끝 단계이고, 끝난 지 90일이 지났을 때만 지운다. 아니면 파일을 건드리지 않는다.
// 끝난 시각은 끝낼 때 만든 보관함 줄의 endedAt이다(끝낼 때 한 번만 정해지고 이후에 바뀌지 않는다. 협업 행의 updatedAt은 끝난 뒤에도 바뀔 수 있다).
// 몇 번 돌아도 같다: 이미 지운 판본(filesPurgedAt이 있는)은 다시 건드리지 않고, 저장소는 없는 파일을 오류로 치지 않는다.
@Injectable()
export class DraftFileCleanupHandler {
  private readonly logger = new Logger(DraftFileCleanupHandler.name);

  constructor(
    private readonly collaborations: CollaborationsRepository,
    private readonly drafts: DraftsRepository,
    private readonly storage: StoragePort,
    private readonly jobs: JobScheduler,
    private readonly clock: Clock,
  ) {}

  async run(payload: JobPayload): Promise<void> {
    const id = collaborationIdOf(payload);
    const collaboration = await this.collaborations.findById(id);
    if (!collaboration || collaboration.kind !== 'BRAND_CONTRACT') return;
    if (!isEndStage(collaboration.kind, collaboration.stage)) return;

    const endedAt = await this.drafts.endedAtOf(id);
    if (!endedAt) {
      // 끝난 시각을 알 수 없으면 지우지 않는다(잘못 지우는 것보다 남기는 편이 안전하다).
      this.logger.warn(
        `끝난 시각을 알 수 없어 초안 파일을 지우지 않았어요: ${id}`,
      );
      return;
    }
    const purgeAt = new Date(endedAt.getTime() + DRAFT_CLEANUP_DAYS * DAY_MS);
    const now = this.clock.now();
    if (now.getTime() < purgeAt.getTime()) {
      // 롤백된 끝남이 남긴 작업이 실제로 끝난 협업보다 먼저 돈 경우다. 처음 올린 작업은 이미 쓰였으니 90일째 날에 다시 돌 작업을
      // 다른 키로 올린다(같은 키는 지금 도는 작업이 쥐고 있어 새로 올라가지 않는다). 키에 시각이 들어 있어 몇 번 돌아도 한 건이다.
      await this.jobs.schedule(
        'draft-file-cleanup',
        { collaborationId: id },
        purgeAt,
        `draft-cleanup:${id}:${purgeAt.getTime()}`,
      );
      return;
    }

    for (const version of await this.drafts.listUnpurgedFiles(id)) {
      // 파일을 먼저 지우고 나서 찍는다: 지우다 실패하면 던져 큐가 다시 시도하고, 찍은 뒤에 죽어도 다시 돌 때 건너뛴다.
      await this.storage.remove(DRAFTS_BUCKET, version.paths);
      await this.drafts.markPurged(version.id, now);
    }
  }
}
