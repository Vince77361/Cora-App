import {
  EvidenceSource,
  SettlementStatus,
  TransferStatus,
} from '@prisma/client';
import { CollaborationRowModel } from './collaboration-row.model';
import { ReportRowModel } from './report-row.model';

// 처리할 일(W3)의 정산 줄.
export class SettlementTodoModel {
  id!: string;
  collaborationId!: string;
  title!: string;
  status!: SettlementStatus;
  evidenceSource!: EvidenceSource;
  payoutAmount!: number;
  refundAmount!: number;
  // 확인 전 정산의 자동 확인 시각.
  confirmDueAt!: string | null;
  createdAt!: string;
}

// 처리할 일(W3)의 지급·환급 줄.
export class TransferTodoModel {
  id!: string;
  collaborationId!: string;
  title!: string;
  status!: TransferStatus;
  amount!: number;
  // 지급일(지급만). 환급은 null.
  scheduledFor!: string | null;
  createdAt!: string;
}

// 묶음 하나: 전체 건수와 앞의 최대 20줄(오래 기다린 것부터).
export interface TodoGroup<T> {
  count: number;
  items: T[];
}

// 처리할 일(설계 4장 W3)의 일곱 묶음. 납품 이의는 멈춘 협업 묶음에서 빼고 따로 센다.
export class TodoModel {
  haltedCollaborations!: TodoGroup<CollaborationRowModel>;
  deliveryDisputes!: TodoGroup<CollaborationRowModel>;
  openReports!: TodoGroup<ReportRowModel>;
  disputedSettlements!: TodoGroup<SettlementTodoModel>;
  unconfirmedCaptureSettlements!: TodoGroup<SettlementTodoModel>;
  payoutsToRetry!: TodoGroup<TransferTodoModel>;
  refundsToRetry!: TodoGroup<TransferTodoModel>;
}
