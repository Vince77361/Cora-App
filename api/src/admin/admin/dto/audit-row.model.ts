// 감사 기록(W8)과 협업 상세의 감사 기록 한 줄. detail(JSON)은 싣지 않는다.
export class AuditRowModel {
  id!: string;
  createdAt!: string;
  command!: string;
  collaborationId!: string | null;
  // 실행자: 웹이면 "web:<아이디>", 명령줄이면 --operator 값.
  operator!: string;
  reason!: string;
}

export class AuditPageModel {
  items!: AuditRowModel[];
  nextCursor!: string | null;
}
