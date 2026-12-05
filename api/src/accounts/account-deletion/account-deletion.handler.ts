import { Injectable } from '@nestjs/common';
import type { JobPayload, JobRunContext } from '../../core/jobs/job-scheduler';
import { AccountDeletionService } from './account-deletion.service';

// account-deletion 작업의 처리기. 오류는 그대로 던져 큐가 늘어나는 간격으로 다시 시도하게 한다.
@Injectable()
export class AccountDeletionHandler {
  constructor(private readonly deletion: AccountDeletionService) {}

  run(payload: JobPayload, context?: JobRunContext): Promise<void> {
    if ('userId' in payload && typeof payload.userId === 'string') {
      return this.deletion.run(payload.userId, context);
    }
    // 잘못 등록된 작업이 조용히 사라지지 않고 큐에 실패로 남게 한다.
    return Promise.reject(new Error('작업에 userId가 없어요.'));
  }
}
