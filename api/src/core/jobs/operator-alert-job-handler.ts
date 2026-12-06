import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { OPERATOR_ALERT_SENDER } from '../integrations/operator-alert/operator-alert-sender';
import { OperatorAlertPort } from '../integrations/operator-alert/operator-alert.port';
import { JobHandlerRegistry } from './job-handler-registry';
import type { JobPayload, OperatorAlertJobPayload } from './job-scheduler';

// operator-alert 작업을 실제 발송 구현(메일)에 넘긴다. 발송이 실패하면 그대로 던져서 큐가 다시 시도한다(최대 3번 다시 시도, 총 4번).
// 다시 실행돼도 같은 결과여야 하므로 알림마다 정해진 alertId를 멱등 키로 넘긴다: 첫 시도가 응답만 놓친 경우에도 메일은 한 통이다.
@Injectable()
export class OperatorAlertJobHandler implements OnModuleInit {
  constructor(
    private readonly registry: JobHandlerRegistry,
    @Inject(OPERATOR_ALERT_SENDER) private readonly sender: OperatorAlertPort,
  ) {}

  onModuleInit(): void {
    this.registry.register('operator-alert', (payload) => this.run(payload));
  }

  async run(payload: JobPayload): Promise<void> {
    const { subject, body, alertId } =
      payload as Partial<OperatorAlertJobPayload>;
    // 큐에서 읽은 값이라 모양을 믿지 않는다. 모양이 틀린 작업은 다시 해도 같으니 오류로 끝낸다.
    if (
      typeof subject !== 'string' ||
      typeof body !== 'string' ||
      typeof alertId !== 'string'
    ) {
      throw new Error('operator-alert 작업의 payload 모양이 올바르지 않아요.');
    }
    await this.sender.alert({ subject, body, idempotencyKey: alertId });
  }
}
