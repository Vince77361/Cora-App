import { Injectable } from '@nestjs/common';
import { CollaborationsRepository } from '../../collaborations/collaborations.repository';
import { CreatorsService } from '../../creators/creators.service';
import type { JobPayload } from '../../jobs/job-scheduler';
import { NotificationsService } from '../../notifications/notifications.service';
import { DraftsRepository } from '../drafts/drafts.repository';
import { collaborationIdOf, draftIdOf } from './draft-job-payload';

// 초안을 제출한 날에서 3일이 지난 날 10:00(한국 시간)에 도는 작업. 브랜드가 아직 반응하지 않았을 때만 알린다:
// 검토 중(REVIEWING)이고, 이 판본이 아직 최신이고, 게시 승인 전이고, 제출 뒤에 브랜드의 반응(댓글·광고 표시 확인·수정 허용)이 없어야 한다.
// 단계를 바꾸지 않는다. 조건이 달라졌으면 조용히 넘어가고, 다시 돌아도 알림은 판본마다 한 번이다(중복 방지 키).
@Injectable()
export class DraftBrandReminderHandler {
  constructor(
    private readonly collaborations: CollaborationsRepository,
    private readonly drafts: DraftsRepository,
    private readonly creators: CreatorsService,
    private readonly notifications: NotificationsService,
  ) {}

  async run(payload: JobPayload): Promise<void> {
    const collaborationId = collaborationIdOf(payload);
    const draftId = draftIdOf(payload);
    const collaboration = await this.collaborations.findById(collaborationId);
    if (!collaboration || collaboration.kind !== 'BRAND_CONTRACT') return;
    if (collaboration.stage !== 'REVIEWING') return;

    const draft = await this.drafts.findById(draftId);
    if (
      !draft ||
      draft.collaborationId !== collaborationId ||
      draft.status !== 'SUBMITTED' ||
      !draft.submittedAt
    ) {
      return;
    }
    const latest = await this.drafts.latestSubmitted(collaborationId);
    if (latest?.id !== draft.id) return;
    if (draft.approval?.approvedAt) return;
    const reacted = draft.approval?.lastBrandActivityAt;
    if (reacted && reacted.getTime() >= draft.submittedAt.getTime()) return;

    const actor = (await this.creators.getActor(collaboration.creatorId)) ?? {
      userId: collaboration.creatorId,
      name: '크리에이터',
      photoPath: null,
    };
    await this.notifications.notify({
      userId: collaboration.commissionerId,
      role: 'BRAND',
      kind: 'DRAFT_BRAND_REMINDER',
      actor,
      params: { version: draft.version },
      target: { kind: 'DRAFT_REVIEW', id: draft.id },
      dedupeKey: `draft-reminder:${draft.id}`,
    });
  }
}
