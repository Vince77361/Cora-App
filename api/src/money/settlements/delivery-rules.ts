import type {
  CollaborationKind,
  CollaborationStage,
  DeliveryStatus,
  SettlementMethod,
} from '@prisma/client';

// 링크 제출 뒤 사장님이 납품을 확인할 때까지의 기한(시간). 이 시각에 delivery-auto-confirm 작업이 돈다(설계 4.2).
export const DELIVERY_CONFIRM_HOURS = 48;
const HOUR_MS = 60 * 60 * 1000;

export function deliveryConfirmDueAt(submittedAt: Date): Date {
  return new Date(submittedAt.getTime() + DELIVERY_CONFIRM_HOURS * HOUR_MS);
}

// 확인 행을 만드는 협업인가: 가게 오퍼 전부(제공 혜택만·고정 현금·조회수 수당). 브랜드 계약은 초안 승인이 같은 확인이라 두지 않는다(설계 R3).
// 스위치가 꺼져 있으면 아무 협업에도 만들지 않는다(설계 R9).
export function requestsDeliveryConfirmation(
  kind: CollaborationKind,
  switchOn: boolean,
): boolean {
  return switchOn && kind === 'STORE_OFFER';
}

// 확인이 곧 협업의 끝인가: 낼 돈이 없는 제공 혜택만 오퍼다. 돈이 있으면 측정 7일·정산 관문(T6)이 지급 시각을 정한다.
export function settlesOnDeliveryConfirm(method: SettlementMethod): boolean {
  return method === 'NONE';
}

// 신고·운영 멈춤에서 풀릴 때 사장님에게 보장하는 최소 확인 시간(설계 4.3.1 ③). 멈춘 동안 이의할 기회를 잃지 않게 한다.
export const DELIVERY_RESUME_GRACE_HOURS = 24;

// 운영 재개 뒤의 확인 기한: max(원래 기한, 지금 + 24시간). 기한을 앞당기는 일은 없다.
export function extendedConfirmDueAt(original: Date, now: Date): Date {
  const floor = now.getTime() + DELIVERY_RESUME_GRACE_HOURS * HOUR_MS;
  return new Date(Math.max(original.getTime(), floor));
}

export type DeliveryConfirmDecision =
  'ok' | 'not_found' | 'forbidden' | 'conflict';

// 사장님의 "납품 확인"을 받을 수 있는가. 검사 순서: 당사자인가(아니면 404) → 맡긴 쪽인가(크리에이터는 403)
// → 가게 오퍼이고 집계 중(COUNTING)이며 확인 행이 대기(PENDING)인가(아니면 409).
export function decideDeliveryConfirm(input: {
  collaboration: {
    kind: CollaborationKind;
    stage: CollaborationStage;
    commissionerId: string;
    creatorId: string;
  } | null;
  row: { status: DeliveryStatus } | null;
  userId: string;
}): DeliveryConfirmDecision {
  const { collaboration, row, userId } = input;
  if (
    !collaboration ||
    (collaboration.commissionerId !== userId &&
      collaboration.creatorId !== userId)
  ) {
    return 'not_found';
  }
  if (collaboration.commissionerId !== userId) return 'forbidden';
  if (
    collaboration.kind !== 'STORE_OFFER' ||
    collaboration.stage !== 'COUNTING' ||
    row?.status !== 'PENDING'
  ) {
    return 'conflict';
  }
  return 'ok';
}

// 기한이 지난 대기인가. 자동 확인 작업과 읽을 때 확인(T5b)이 같은 기준을 쓴다.
export function isDeliveryOverdue(
  row: { status: DeliveryStatus; confirmDueAt: Date },
  now: Date,
): boolean {
  return (
    row.status === 'PENDING' && row.confirmDueAt.getTime() <= now.getTime()
  );
}

// 읽을 때 확인(설계 4.3.1 ②)의 대상인가: 집계 중(COUNTING)이고 기한이 지난 대기 행이다.
// 멈춘(HALTED) 협업은 제외한다: 멈춘 동안 사장님이 이의할 기회를 잃지 않게, 풀리는 길은 운영 재개(연장)뿐이다.
export function isOverduePending(
  row: { status: DeliveryStatus; confirmDueAt: Date },
  stage: CollaborationStage,
  now: Date,
): boolean {
  return stage === 'COUNTING' && isDeliveryOverdue(row, now);
}

// 사장님의 "문제가 있어요"를 받을 수 있는가. 확인과 같은 검사(404 → 403 → 409)에 확인 기한 안이어야 한다는 조건을 더한다.
// 기한이 지난 대기는 이미 자동 확인이 풀 일이라 이의할 수 없다(기한 시각 자체도 지난 것으로 본다).
export function decideDeliveryDispute(input: {
  collaboration: {
    kind: CollaborationKind;
    stage: CollaborationStage;
    commissionerId: string;
    creatorId: string;
  } | null;
  row: { status: DeliveryStatus; confirmDueAt: Date } | null;
  userId: string;
  now: Date;
}): DeliveryConfirmDecision {
  const decision = decideDeliveryConfirm(input);
  if (decision !== 'ok') return decision;
  return input.row && input.row.confirmDueAt.getTime() > input.now.getTime()
    ? 'ok'
    : 'conflict';
}

// 정산 관문(설계 4.3)이 확인 행 하나를 보고 내리는 판정. 돈을 옮기기 전에 한 번 본다.
// - 행 없음: 확인된 것으로 본다(배포 전에 제출한 협업, 되돌리기 스위치를 껐을 때).
// - CONFIRMED: 진행. PENDING + 기한 지남: 정산 작업이 그 자리에서 자동 확인한 뒤 다시 본다(자동 확인 작업이 빠져도 돈이 묶이지 않게).
// - PENDING + 기한 전: 기다린다(던져서 큐가 다시 시도하게 한다).
// - DISPUTED: 막는다. 협업이 HALTED라 보통 단계에서 먼저 걸러지지만, 운영 재개 등으로 단계가 COUNTING으로 돌아와도 돈은 나가지 않는다.
export type DeliveryGate = 'proceed' | 'auto_confirm' | 'wait' | 'blocked';

export function deliveryGateOf(
  row: { status: DeliveryStatus; confirmDueAt: Date } | null,
  now: Date,
): DeliveryGate {
  if (!row) return 'proceed';
  if (row.status === 'CONFIRMED') return 'proceed';
  if (row.status === 'DISPUTED') return 'blocked';
  return isDeliveryOverdue(row, now) ? 'auto_confirm' : 'wait';
}
