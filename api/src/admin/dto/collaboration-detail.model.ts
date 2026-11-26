import { AuditRowModel } from './audit-row.model';
import { CollaborationRowModel } from './collaboration-row.model';

// 협업 상세(W5).
export class CollaborationDetailModel {
  row!: CollaborationRowModel;
  // 멈춘 협업의 멈춤 사유. 웹이 납품 이의(DELIVERY_DISPUTED) 버튼을 그릴지 정한다. 멈추지 않았으면 null.
  haltedReason!: string | null;
  // 운영 명령 show의 출력 그대로(읽기 전용).
  showLines!: string[];
  // 이 협업의 감사 기록(최근 20).
  audit!: AuditRowModel[];
  // 이 협업의 대화방(W7 링크). 없으면 null.
  conversationId!: string | null;
}
