import { ReportReason, ReportTargetKind } from '@prisma/client';

// 신고 목록(W6) 한 줄. 신고한 사람·신고된 사람의 id는 싣지 않는다.
export class ReportRowModel {
  id!: string;
  createdAt!: string;
  targetKind!: ReportTargetKind;
  reason!: ReportReason;
  // 대화방 신고면 그 방의 협업(제안 단계의 오퍼 방은 null). 사용자 신고는 null.
  collaborationId!: string | null;
  // 대화방 신고면 그 방 id, 아니면 null. 사람 정보가 아니라 모든 역할에 주고, 대화 보기 링크는 웹이 OPERATOR 이상에만 그린다
  // (Ruling A11 개정: 제안 단계 방 신고는 협업이 없어 이 id로만 W7에 닿는다).
  conversationId!: string | null;
  // 신고자가 쓴 글. OPERATOR 이상에게만 주고(설계 3.10), 연락처 모양은 가린다. VIEWER에게는 null.
  detail!: string | null;
}

export class ReportPageModel {
  items!: ReportRowModel[];
  nextCursor!: string | null;
}
