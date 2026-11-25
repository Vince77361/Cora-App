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
