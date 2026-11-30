import { Injectable } from '@nestjs/common';
import type { JobPayload } from '../../../core/jobs/job-scheduler';
import { DeliveriesService } from '../deliveries.service';
import { collaborationIdOf } from './collaboration-job-payload';

// 링크 제출 48시간 뒤, 사장님이 납품을 확인하지 않은 협업을 자동으로 확인하는 작업. 오류는 그대로 던져 큐가 다시 시도하게 한다:
// 확인 행이 대기이고 기한이 지났고 협업이 집계 중일 때만 확인하고, 그 밖에는 아무 일도 하지 않는다(이미 확인했거나 이의가 걸렸거나 멈춘 협업).
@Injectable()
export class DeliveryAutoConfirmHandler {
  constructor(private readonly deliveries: DeliveriesService) {}

  async run(payload: JobPayload): Promise<void> {
    await this.deliveries.autoConfirm(collaborationIdOf(payload));
  }
}
