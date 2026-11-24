import { CollaborationKind, CollaborationStage } from '@prisma/client';

// 협업이 끝났는지와 끝난 뒤의 보관 기간. 보관함(keep)과 제작(production)이 함께 쓰는 값이라 어느 한 모듈의 내부가 아닌 common에 둔다.

// 초안 파일은 협업이 끝난 뒤 이만큼 지나면 지운다. 댓글과 기록, 파일 번호는 남긴다.
export const DRAFT_CLEANUP_DAYS = 90;

// kind는 쓰지 않는다. 끝 단계 넷은 종류와 무관하지만 호출하는 쪽이 줄 규칙(keepEntriesFor)과 같은 모양으로 부르게 맞춘 시그니처다.
export function isEndStage(
  _kind: CollaborationKind,
  stage: CollaborationStage,
): boolean {
  return (
    stage === 'SETTLED' ||
    stage === 'DROPPED' ||
    stage === 'CANCELLED' ||
    stage === 'REFUNDED'
  );
}
