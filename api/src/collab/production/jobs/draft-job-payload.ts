// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.
import type { JobPayload } from '../../../core/jobs/job-scheduler';

// 작업 payload에서 협업 id·판본 id를 꺼낸다. 없으면 던져서, 잘못 등록된 작업이 조용히 사라지지 않고 큐에 실패로 남게 한다.
export function collaborationIdOf(payload: JobPayload): string {
  if (
    'collaborationId' in payload &&
    typeof payload.collaborationId === 'string'
  ) {
    return payload.collaborationId;
  }
  throw new Error('작업에 collaborationId가 없어요.');
}

export function draftIdOf(payload: JobPayload): string {
  if ('draftId' in payload && typeof payload.draftId === 'string') {
    return payload.draftId;
  }
  throw new Error('작업에 draftId가 없어요.');
}
