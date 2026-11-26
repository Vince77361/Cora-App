import { Injectable } from '@nestjs/common';
import { CollaborationStage } from '@prisma/client';
import { COLLABORATION_DONE_STAGES } from '../collaborations/collaboration-stage';
import { Clock } from '../common/clock';
import { AppError } from '../common/errors/app-error';
import { parseOpsArgs } from '../ops/ops-args';
import { OpsRunner } from '../ops/ops.runner';
import { DELIVERY_DISPUTED_HALT_REASON } from '../settlements/job-keys';
import {
  AdminReadRepository,
  AuditRecord,
  CollaborationRecord,
  PageCursor,
  ReportRecord,
  SettlementRecord,
  TitleSource,
  TransferRecord,
} from './admin-read.repository';
import type { AdminOperator } from './admin-session.guard';
import { AuditPageModel, AuditRowModel } from './dto/audit-row.model';
import { CollaborationDetailModel } from './dto/collaboration-detail.model';
import {
  CollaborationPageModel,
  CollaborationRowModel,
} from './dto/collaboration-row.model';
import {
  AuditListQueryDto,
  CollaborationListQueryDto,
  ReportListQueryDto,
  StageFilter,
} from './dto/list-query.dto';
import { ReportPageModel, ReportRowModel } from './dto/report-row.model';
import {
  SettlementTodoModel,
  TodoGroup,
  TodoModel,
  TransferTodoModel,
} from './dto/todo.model';

// 쪽 크기(설계 4장: 협업 50개, 감사 기록 최근 100줄). 신고는 협업 목록과 같게 둔다.
const COLLABORATION_PAGE = 50;
const REPORT_PAGE = 50;
const AUDIT_PAGE = 100;
// 처리할 일 묶음마다 보여 줄 줄 수와 협업 상세의 감사 기록 줄 수.
const TODO_ITEMS = 20;
const DETAIL_AUDIT = 20;

// 단계의 한국어 이름(설계 4장 W4 "단계(한국어 이름)" [제안]). 서버에 같은 표가 없어(앱의 단계 문구는 화면 문장이다) 관리자 웹용으로 여기에 둔다.
// Record라서 단계가 늘면 컴파일이 이 표를 고치라고 알린다.
const STAGE_LABELS: Record<CollaborationStage, string> = {
  AWAITING_PAYMENT: '결제 대기',
  FUNDED: '제출 대기',
  COUNTING: '집계 중',
  SETTLED: '정산 완료',
  REFUNDED: '환급 완료',
  CANCELLED: '취소',
  INQUIRY: '문의',
  MATCHED: '서로 관심',
  NEGOTIATING: '협의 중',
  AGREED: '합의',
  CONTRACTED: '계약 체결',
  GUIDED: '가이드 전달',
  REVIEWING: '초안 검토',
  APPROVED: '초안 승인',
  PUBLISHED: '게시·집계 중',
  DROPPED: '그만둠',
  HALTED: '멈춤',
};
// 새 단계를 만들지 않고 이름 옆에 덧붙인다(설계 4장 W4, (가) 묶음 설계 4장).
const DELIVERY_PENDING_SUFFIX = ' · 납품 확인 대기';

// 납품 확인 대기: 단계는 COUNTING 그대로이고 확인 행이 PENDING이다.
function awaitsDelivery(r: CollaborationRecord): boolean {
  return r.stage === 'COUNTING' && r.delivery?.status === 'PENDING';
}

export function stageLabelOf(r: CollaborationRecord): string {
  return (
    STAGE_LABELS[r.stage] + (awaitsDelivery(r) ? DELIVERY_PENDING_SUFFIX : '')
  );
}

// 목록의 기한 칸(설계 4장 W4). 납품 확인 대기면 확인 기한이 먼저다: 제공 혜택만 협업은 집계 끝 시각이 없어 이 칸이 비면 안 된다.
// 집계 중(가게 COUNTING, 브랜드 PUBLISHED)이면 집계 끝, 그 앞 단계는 제출 기한. 끝났거나 멈춘 협업은 지금 걸린 기한이 없다.
export function dueAtOf(r: CollaborationRecord): Date | null {
  if (awaitsDelivery(r)) return r.delivery!.confirmDueAt;
  if (r.stage === 'HALTED' || COLLABORATION_DONE_STAGES.includes(r.stage)) {
    return null;
  }
  if (r.stage === 'COUNTING' || r.stage === 'PUBLISHED') {
    return r.countingEndsAt;
  }
  return r.submitDueAt;
}

// 단계 필터 → 단계 목록. null은 거르지 않음이다.
export function stagesOf(filter: StageFilter): CollaborationStage[] | null {
  switch (filter) {
    case 'all':
      return null;
    case 'halted':
      return ['HALTED'];
    case 'ended':
      return [...COLLABORATION_DONE_STAGES];
    case 'active':
      return Object.values(CollaborationStage).filter(
        (s) => s !== 'HALTED' && !COLLABORATION_DONE_STAGES.includes(s),
      );
  }
}

function titleOf(s: TitleSource): string {
  return s.kind === 'STORE_OFFER'
    ? (s.storeName ?? '가게')
    : (s.campaignHeadline ?? s.brandName ?? '브랜드 협업');
}

const CURSOR_SHAPE =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

// 커서는 마지막 줄의 (시각, id)를 base64url로 감싼 것이다. 웹은 받은 그대로 돌려주기만 한다.
export function encodeCursor(c: PageCursor): string {
  return Buffer.from(`${c.at.toISOString()}|${c.id}`, 'utf8').toString(
    'base64url',
  );
}

// 틀린 커서는 질의에 닿기 전에 400이다(잘못된 시각·id로 SQL 오류가 나지 않게).
export function decodeCursor(raw: string): PageCursor {
  const match = CURSOR_SHAPE.exec(
    Buffer.from(raw, 'base64url').toString('utf8'),
  );
  const at = match ? new Date(match[1]) : null;
  if (!match || !at || Number.isNaN(at.getTime())) {
    throw new AppError('VALIDATION_FAILED', '목록 위치를 확인해 주세요.');
  }
  return { at, id: match[2] };
}

const cursorOf = (raw: string | undefined): PageCursor | null =>
  raw === undefined ? null : decodeCursor(raw);

// 다음 쪽이 있는지 알려고 한 줄 더 읽고, 넘치면 잘라 마지막 줄로 커서를 만든다.
function pageOf<T>(
  rows: T[],
  size: number,
  keyOf: (row: T) => PageCursor,
): { rows: T[]; nextCursor: string | null } {
  if (rows.length <= size) return { rows, nextCursor: null };
  const kept = rows.slice(0, size);
  return { rows: kept, nextCursor: encodeCursor(keyOf(kept[size - 1])) };
}

// 신고자가 쓴 글의 연락처 모양(이메일, 9자리 이상 이어진 숫자 = 전화번호·계좌번호)을 가린다.
// 관리자 화면에도 전화번호·이메일·계좌를 내지 않는다는 설계 4장 원칙 때문이다. 가린 자리는 남겨 연락처가 적혀 있었다는 사실은 보인다.
// 크리에이터 소개의 연락처 검사(creator-text-rules)와 같은 모양을 쓰지만, 그쪽은 거절이고 여기는 가림이라 따로 둔다.
// 끝의 최상위 도메인은 글자만 본다(뒤따르는 쉼표·마침표까지 가리지 않게).
const EMAIL_LIKE = /[^\s@]+@[^\s@]+\.[A-Za-z]{2,}/g;
// 괄호도 구분자로 본다: (010) 1234-5678 같은 모양이 둘로 끊겨 빠지지 않게(앞 여는 괄호까지 가린다).
const DIGIT_RUN = /\(?\d(?:[-\s.()]*\d)*/g;
const CONTACT_MIN_DIGITS = 9;
const MASK = '[연락처 가림]';

export function maskContacts(text: string): string {
  return text
    .replace(EMAIL_LIKE, MASK)
    .replace(DIGIT_RUN, (run) =>
      run.replace(/\D/g, '').length >= CONTACT_MIN_DIGITS ? MASK : run,
    );
}

// 사용자가 쓴 자유 글(신고자 글, 정산 이의 사유)은 OPERATOR 이상만 본다(설계 3.10, 검토 Ruling A12).
function canReadUserText(operator: AdminOperator): boolean {
  return operator.role === 'OPERATOR' || operator.role === 'ADMIN';
}

export const HIDDEN_TEXT = '(운영자만 볼 수 있어요)';

// show 출력에서 정해진 글(정산 이의 사유)을 글자 그대로 찾아 바꾼다. 연락처 모양으로 가리면 uuid 조각·시각까지 망가지므로
// DB에서 읽은 사유 원문만 바꾼다. CLI의 show 출력(ops-format)은 그대로 둔다. 긴 글부터 바꿔 짧은 사유가 긴 사유의 일부를 먼저 지우지 않게 한다.
export function hideTexts(lines: string[], texts: string[]): string[] {
  const targets = [...new Set(texts.filter((t) => t.length > 0))].sort(
    (a, b) => b.length - a.length,
  );
  if (targets.length === 0) return lines;
  return lines.map((line) =>
    targets.reduce((acc, t) => acc.split(t).join(HIDDEN_TEXT), line),
  );
}

// 관리자 웹 읽기 화면(설계 2026-11-25 관리자 웹 4장 W3~W6·W8). 모두 읽기 전용이고 감사 기록을 남기지 않는다(설계 3.10: 목록 읽기는 남기지 않는다).
// 사람은 이름·연락처를 싣지 않고 가게·캠페인 이름만 쓴다.
@Injectable()
export class AdminReadService {
  constructor(
    private readonly repository: AdminReadRepository,
    private readonly runner: OpsRunner,
    private readonly clock: Clock,
  ) {}

  async todo(operator: AdminOperator): Promise<TodoModel> {
    const [halted, disputes, reports, disputed, capture, payouts, refunds] =
      await Promise.all([
        this.repository.haltedCollaborations(
          DELIVERY_DISPUTED_HALT_REASON,
          false,
          TODO_ITEMS,
        ),
        this.repository.haltedCollaborations(
          DELIVERY_DISPUTED_HALT_REASON,
          true,
          TODO_ITEMS,
        ),
        this.repository.openReports(TODO_ITEMS),
        this.repository.settlements({ status: 'DISPUTED' }, TODO_ITEMS),
        this.repository.settlements(
          { status: 'UNCONFIRMED', evidenceSource: 'CAPTURE' },
          TODO_ITEMS,
        ),
        this.repository.payoutsToRetry(this.clock.now(), TODO_ITEMS),
        this.repository.refundsToRetry(TODO_ITEMS),
      ]);
    const group = <R, M>(g: TodoGroup<R>, map: (r: R) => M): TodoGroup<M> => ({
      count: g.count,
      items: g.items.map(map),
    });
    return {
      haltedCollaborations: group(halted, (r) => this.toRow(r)),
      deliveryDisputes: group(disputes, (r) => this.toRow(r)),
      openReports: group(reports, (r) => this.toReport(r, operator)),
      disputedSettlements: group(disputed, (s) => this.toSettlement(s)),
      unconfirmedCaptureSettlements: group(capture, (s) =>
        this.toSettlement(s),
      ),
      payoutsToRetry: group(payouts, (t) => this.toTransfer(t)),
      refundsToRetry: group(refunds, (t) => this.toTransfer(t)),
    };
  }

  async collaborations(
    query: CollaborationListQueryDto,
  ): Promise<CollaborationPageModel> {
    const records = await this.repository.collaborationPage({
      stages: stagesOf(query.stage ?? 'all'),
      idPrefix: query.q ? query.q.toLowerCase() : null,
      after: cursorOf(query.cursor),
      take: COLLABORATION_PAGE + 1,
    });
    const page = pageOf(records, COLLABORATION_PAGE, (r) => ({
      at: r.updatedAt,
      id: r.id,
    }));
    return {
      items: page.rows.map((r) => this.toRow(r)),
      nextCursor: page.nextCursor,
    };
  }

  // show는 운영 명령을 그대로 부른다(같은 출력을 두 번 만들지 않는다). show는 읽기 전용이라 감사 기록이 없다.
  async collaboration(
    id: string,
    operator: AdminOperator,
  ): Promise<CollaborationDetailModel> {
    const record = await this.repository.collaboration(id);
    if (!record) throw new AppError('NOT_FOUND', '협업을 찾을 수 없어요.');
    const parsed = parseOpsArgs(['show', `--collaboration=${id}`]);
    if (!parsed.ok) {
      // id는 컨트롤러가 uuid로 확인했으므로 여기 오면 프로그래밍 실수다.
      throw new Error(`show 명령을 만들지 못했어요: ${parsed.error}`);
    }
    const [show, audit, conversationId] = await Promise.all([
      this.runner.execute(parsed.command),
      this.repository.auditOfCollaboration(id, DETAIL_AUDIT),
      this.repository.conversationOf(id, record.offerId),
    ]);
    // 가릴 사유는 show **뒤에** 읽는다. 함께 읽으면 그 사이 들어온 이의 사유가 show에는 실리고 가릴 목록에서는 빠진다.
    const disputeReasons = canReadUserText(operator)
      ? []
      : await this.repository.disputeReasonsOf(id);
    return {
      row: this.toRow(record),
      // 재개한 협업에 지난 사유가 남아 있어도 내지 않는다(웹이 납품 이의 버튼을 잘못 그리지 않게).
      haltedReason: record.stage === 'HALTED' ? record.haltedReason : null,
      showLines: hideTexts(show.output, disputeReasons),
      audit: audit.map((a) => this.toAudit(a)),
      conversationId,
    };
  }

  async reports(
    query: ReportListQueryDto,
    operator: AdminOperator,
  ): Promise<ReportPageModel> {
    const records = await this.repository.reportPage({
      resolved: query.resolved === 'true',
      after: cursorOf(query.cursor),
      take: REPORT_PAGE + 1,
    });
    const page = pageOf(records, REPORT_PAGE, (r) => ({
      at: r.createdAt,
      id: r.id,
    }));
    return {
      items: page.rows.map((r) => this.toReport(r, operator)),
      nextCursor: page.nextCursor,
    };
  }

  async auditLogs(query: AuditListQueryDto): Promise<AuditPageModel> {
    const records = await this.repository.auditPage({
      after: cursorOf(query.cursor),
      take: AUDIT_PAGE + 1,
    });
    const page = pageOf(records, AUDIT_PAGE, (r) => ({
      at: r.createdAt,
      id: r.id,
    }));
    return {
      items: page.rows.map((r) => this.toAudit(r)),
      nextCursor: page.nextCursor,
    };
  }

  private toRow(r: CollaborationRecord): CollaborationRowModel {
    return {
      id: r.id,
      kind: r.kind,
      stage: r.stage,
      stageLabel: stageLabelOf(r),
      title: titleOf(r),
      escrowAmount: r.escrowAmount,
      dueAt: dueAtOf(r)?.toISOString() ?? null,
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  // 신고자 글은 OPERATOR 이상에게만(설계 3.10). 볼 수 있어도 연락처 모양은 가린다.
  private toReport(r: ReportRecord, operator: AdminOperator): ReportRowModel {
    const canReadNote = canReadUserText(operator);
    return {
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      targetKind: r.targetKind,
      reason: r.reason,
      collaborationId: r.collaborationId,
      conversationId: r.conversationId,
      detail: canReadNote && r.detail !== null ? maskContacts(r.detail) : null,
    };
  }

  private toSettlement(s: SettlementRecord): SettlementTodoModel {
    return {
      id: s.id,
      collaborationId: s.collaborationId,
      title: titleOf(s),
      status: s.status,
      evidenceSource: s.evidenceSource,
      payoutAmount: s.payoutAmount,
      refundAmount: s.refundAmount,
      confirmDueAt: s.confirmDueAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
    };
  }

  private toTransfer(t: TransferRecord): TransferTodoModel {
    return {
      id: t.id,
      collaborationId: t.collaborationId,
      title: titleOf(t),
      status: t.status,
      amount: t.amount,
      scheduledFor: t.scheduledFor?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
    };
  }

  private toAudit(a: AuditRecord): AuditRowModel {
    return {
      id: a.id,
      createdAt: a.createdAt.toISOString(),
      command: a.command,
      collaborationId: a.collaborationId,
      operator: a.operator,
      reason: a.reason,
    };
  }
}
