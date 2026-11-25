import { Injectable } from '@nestjs/common';
import { CollaborationsRepository } from '../../collaborations/collaborations.repository';
import type { JobPayload } from '../../jobs/job-scheduler';
import { NotificationsService } from '../../notifications/notifications.service';
import { DraftsRepository } from '../drafts/drafts.repository';
import { collaborationIdOf } from './draft-job-payload';

// 제작 시작일에서 14일이 지난 날 10:00(한국 시간)에 도는 작업. 아직 초안을 올리지 않은 크리에이터에게 알리기만 한다:
// 단계를 바꾸지 않고, 조건이 이미 달라졌으면(초안 제출, 다른 단계, 가게 협업) 조용히 넘어간다.
// 같은 작업이 다시 돌거나 운영 재개로 다시 올라와도 알림은 협업마다 한 번이다(중복 방지 키).
@Injectable()
export class DraftDueReminderHandler {
  constructor(
    private readonly collaborations: CollaborationsRepository,
    private readonly drafts: DraftsRepository,
    private readonly notifications: NotificationsService,
  ) {}

  async run(payload: JobPayload): Promise<void> {
    const id = collaborationIdOf(payload);
    const collaboration = await this.collaborations.findById(id);
    if (!collaboration || collaboration.kind !== 'BRAND_CONTRACT') return;
    if (
      collaboration.stage !== 'CONTRACTED' &&
      collaboration.stage !== 'GUIDED'
    ) {
      return;
    }
    if ((await this.drafts.countSubmitted(id)) > 0) return;
    await this.notifications.notify({
      userId: collaboration.creatorId,
      role: 'CREATOR',
      kind: 'DRAFT_DUE_REMINDER',
      // CONTRACTED는 기획 가이드(13)로. GUIDED는 13이 "검토 요청한 방향" 읽기 전용이라 올리기로 가는 길이 없으므로,
      // 협업 목적지로 보내 앱이 협업 진행(07, `초안 올리기`)을 열게 한다(새 알림 목적지 없이 있는 것만 쓴다).
      target:
        collaboration.stage === 'GUIDED'
          ? { kind: 'COLLABORATION', id }
          : { kind: 'GUIDE', id },
      dedupeKey: `draft-due:${id}`,
    });
  }
}
