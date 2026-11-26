import { CollaborationKind, CollaborationStage } from '@prisma/client';

// 협업 목록(W4)과 처리할 일의 협업 묶음(W3) 한 줄. 사람의 이름·연락처는 싣지 않는다(제목은 가게·캠페인 이름).
// 시각은 ISO 문자열이다.
export class CollaborationRowModel {
  id!: string;
  kind!: CollaborationKind;
  stage!: CollaborationStage;
  // 단계의 한국어 이름. 납품 확인 대기(집계 중 + 확인 행 PENDING)면 " · 납품 확인 대기"가 붙는다.
  stageLabel!: string;
  // 가게 이름(가게 오퍼) 또는 캠페인 제목·브랜드 이름(브랜드 계약).
  title!: string;
  // 보관을 시작시킨 승인 결제의 보관액(원). 결제 전이거나 낼 돈이 없는 협업은 null.
  escrowAmount!: number | null;
  // 제출 기한 → 집계 중이면 집계 끝 → 납품 확인 대기면 확인 기한. 끝났거나 멈춘 협업은 null.
  dueAt!: string | null;
  updatedAt!: string;
}

export class CollaborationPageModel {
  items!: CollaborationRowModel[];
  // 다음 쪽이 없으면 null.
  nextCursor!: string | null;
}
