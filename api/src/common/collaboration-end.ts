import { CollaborationKind, CollaborationStage } from '@prisma/client';

// 협업이 끝났는지. 보관함(keep)과 보관함 점검 스크립트가 함께 쓰는 값이라 어느 한 모듈의 내부가 아닌 common에 둔다.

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
