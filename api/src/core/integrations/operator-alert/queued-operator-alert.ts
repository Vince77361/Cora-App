import { randomUUID } from 'node:crypto';
import { Clock } from '../../common/clock';
import type { JobScheduler } from '../../jobs/job-scheduler';
import { OperatorAlertPort } from './operator-alert.port';
import { sanitizeAlertBody, sanitizeAlertSubject } from './sanitize-alert-body';

// 호출하는 쪽이 보는 운영자 알림 입구(real일 때). 메일을 직접 보내지 않고 가린 알림을 operator-alert 작업으로 큐에 올린 뒤 돌아온다.
// 그래서 메일 서비스가 죽어도 신고·정산 같은 호출자는 실패하지 않고, 재시도(최대 3번)는 큐가 한다.
// 큐에 올라가는 payload는 Redis에 머물므로 올리기 전에 가린다. 큐에 올리는 데 실패하면(Redis 장애) 던진다: 호출한 쪽이 이미 로그로 남기게 되어 있다.
export class QueuedOperatorAlert extends OperatorAlertPort {
  constructor(
    // JobsModule이 IntegrationsModule을 import하므로 여기서 JobScheduler를 바로 주입하면 모듈이 서로를 물고 돈다.
    // 처음 알릴 때 꺼내 쓰도록 함수로 받는다.
    private readonly scheduler: () => JobScheduler,
    private readonly clock: Clock,
  ) {
    super();
  }

  async alert(input: { subject: string; body: string }): Promise<void> {
    // 알림마다 키가 다르다(같은 제목·본문이 두 번 와도 두 건이다). 이 키가 메일 서비스의 멱등 키로도 쓰인다.
    const alertId = randomUUID();
    await this.scheduler().schedule(
      'operator-alert',
      {
        subject: sanitizeAlertSubject(input.subject),
        body: sanitizeAlertBody(input.body),
        alertId,
      },
      this.clock.now(),
      `operator-alert:${alertId}`,
    );
  }
}
