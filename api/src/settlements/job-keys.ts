import {
  draftDueJobKey,
  submissionDeadlineJobKeys,
} from '../collaborations/collaboration-jobs';

// 정산 쪽 작업의 중복 방지 키. 등록과 취소가 같은 키를 쓰므로 한 곳에 모은다.
// 가게 오퍼의 측정 기간(일). 스냅숏 일수 = 측정 일수라 브랜드 계약(7 또는 14일)은 협업의 countingEndsAt에서 읽는다(measurement.ts).
export const SNAPSHOT_DAYS = 7;
// 어떤 협업도 이 날수를 넘겨 재지 않는다(view_snapshots의 day_index CHECK 0..14와 같다). 취소할 작업 키의 범위다.
export const MAX_SNAPSHOT_DAYS = 14;

export const snapshotJobKey = (
  collaborationId: string,
  dayIndex: number,
): string => `view-snapshot:${collaborationId}:${dayIndex}`;

export const settleJobKey = (collaborationId: string): string =>
  `settle:${collaborationId}`;

// 조회 자료 확인 기한이 되면 자동으로 확인하는 작업. 정산 장부의 키('settle:' + 협업 id)와는 다른 키다(작업 큐의 키).
export const autoConfirmJobKey = (collaborationId: string): string =>
  `auto-confirm:${collaborationId}`;

// 링크 제출 48시간 뒤 납품을 자동으로 확인하는 작업(delivery-auto-confirm)의 키. 조회 자료 자동 확인(auto-confirm 키)과는 다른 작업이다.
export const deliveryAutoConfirmJobKey = (collaborationId: string): string =>
  `delivery-auto-confirm:${collaborationId}`;

// 사장님이 확인한 직후 뒷단계(지급 작업 등록, 알림, 환급)가 실패했을 때 바로 다시 올리는 작업의 키. 48시간 지연 작업(auto-confirm 키)과 달라야 한다.
export const finishJobKey = (collaborationId: string): string =>
  `finish:${collaborationId}`;

// 캡처를 기다리다 기한(측정 기간이 끝난 뒤 3일)이 지나면 협업을 멈추는 작업.
export const evidenceHaltJobKey = (collaborationId: string): string =>
  `evidence-halt:${collaborationId}`;

// 캡처를 올려 달라는 알림의 중복 방지 키(크리에이터 한 건).
export const evidenceRequestDedupeKey = (collaborationId: string): string =>
  `evidence-request:${collaborationId}`;

// 이의가 제기됐다는 알림의 중복 방지 키(상대 한 건).
export const disputeDedupeKey = (collaborationId: string): string =>
  `view-report-disputed:${collaborationId}`;

// 계산이 만들어졌다는 알림의 중복 방지 키(사장님·크리에이터 각자 한 건).
export const viewReportDedupeKey = (collaborationId: string): string =>
  `view-report:${collaborationId}`;

// 브랜드 계약이 체결된 뒤 60일 동안 링크가 없으면 협업을 멈추는 점검 작업(brand-halt-check)의 키.
export const brandHaltJobKey = (collaborationId: string): string =>
  `brand-halt:${collaborationId}`;

// 성과 추가가 없는 브랜드 계약의 지급 작업(settle-fixed)의 키. 링크를 낸 날 + 지급 조건(7·14일)에 돈다.
// 정산 장부의 키는 이 키가 아니라 settleJobKey와 같은 'settle:' + 협업 id다(정산은 협업마다 한 번뿐이라 길이 달라도 키가 같아야 한다).
export const settleFixedJobKey = (collaborationId: string): string =>
  `settle-fixed:${collaborationId}`;

// 브랜드 계약이 60일 동안 링크 없이 멈춘 협업의 사유(brand-halt-check 처리기가 쓰고, 운영 명령 resume이 읽는다).
export const NO_LINK_HALT_REASON = 'NO_LINK_60_DAYS';

// 협업이 멈췄다는 알림(COLLABORATION_HALTED)의 중복 방지 키. 알림은 (사용자, 키)마다 한 건이라 협업 id만 쓰면 풀었다가 다시 멈출 때
// 두 번째 알림이 조용히 사라진다. 멈출 때 바뀌는 협업 행의 updatedAt(멈춘 시각)을 넣어 멈춤 한 번마다 다른 키가 되게 하고,
// 같은 멈춤을 다시 처리하는 작업 재시도는 같은 키라 한 건이다(멈춘 동안에는 행이 바뀌지 않는다).
export const haltedNoticeKey = (
  collaborationId: string,
  haltedAt: Date,
): string => `halted:${collaborationId}:${haltedAt.getTime()}`;

// 협업을 멈추거나 끝낼 때 지우는 작업의 키 전부(정산·집계·자동 확인·납품 자동 확인·캡처 기한·제출 기한·브랜드 60일 점검·초안 기한 알림).
// 운영 명령과 신고로 멈출 때가 같은 목록을 쓴다. 지울 것이 없어도 오류가 아니다.
export const haltJobKeys = (collaborationId: string): string[] => [
  settleJobKey(collaborationId),
  settleFixedJobKey(collaborationId),
  autoConfirmJobKey(collaborationId),
  deliveryAutoConfirmJobKey(collaborationId),
  evidenceHaltJobKey(collaborationId),
  brandHaltJobKey(collaborationId),
  ...Array.from({ length: MAX_SNAPSHOT_DAYS + 1 }, (_, day) =>
    snapshotJobKey(collaborationId, day),
  ),
  ...submissionDeadlineJobKeys(collaborationId),
  // 크리에이터 초안 기한 알림. 멈춘 동안에는 울리지 않고, 운영이 CONTRACTED·GUIDED로 다시 열면 다시 올린다.
  draftDueJobKey(collaborationId),
];

export const payoutJobKey = (payoutId: string): string => `payout:${payoutId}`;

// 조회수를 읽지 못해 멈춘 협업의 사유. 운영 명령(10번 작업)이 이 값으로 조회수 정산 대상을 가린다.
export const VIEW_COUNT_HALT_REASON = 'VIEW_COUNT_UNAVAILABLE';

// 조회 자료(계산)에 이의가 제기돼 멈춘 협업의 사유. 운영 명령 resolve-dispute가 이 값으로 대상을 가린다.
export const SETTLEMENT_DISPUTED_HALT_REASON = 'SETTLEMENT_DISPUTED';

// 사장님이 납품에 이의를 제기해(링크 제출 뒤 "문제가 있어요") 멈춘 협업의 사유. 운영 명령 resume은 이 사유를 거절하고(resolve-delivery로만 푼다), 확인 행은 DISPUTED로 남는다.
export const DELIVERY_DISPUTED_HALT_REASON = 'DELIVERY_DISPUTED';

// 최근 이만큼 연속으로 읽지 못하면 캡처를 요청한다(캡처가 기한까지 없으면 멈춘다).
export const HALT_AFTER_UNREADABLE_DAYS = 3;

// 돈 행(지급·환급)의 중복 방지 키. 같은 정산을 다시 처리해도 행이 하나뿐이도록 협업 id로 정한다.
export const settlePayoutKey = (collaborationId: string): string =>
  `settle-payout:${collaborationId}`;
export const settleRefundKey = (collaborationId: string): string =>
  `settle-refund:${collaborationId}`;
export const unsubmittedRefundKey = (collaborationId: string): string =>
  `unsubmitted-refund:${collaborationId}`;

// 운영 명령(ops)의 중복 방지 키. 장부 줄과 돈 행(지급·환급)이 같은 문자열을 쓴다(서로 다른 표의 유일 제약이다).
// 같은 명령을 다시 실행해도 장부와 돈 행이 하나뿐이다.
export const forceRefundKey = (collaborationId: string): string =>
  `force-refund:${collaborationId}`;
export const forcePayoutKey = (collaborationId: string): string =>
  `force-payout:${collaborationId}`;
// 강제 지급에서 지급하고 남은 보관액의 환급 행.
export const forcePayoutRefundKey = (collaborationId: string): string =>
  `force-payout-refund:${collaborationId}`;
// 협업에 반영되지 못한 결제(늦은 승인, 이중 결제)의 환급. 환급 행의 키에서 어느 결제를 돌려보낼지 알 수 있다.
export const LATE_REFUND_KEY_PREFIX = 'late-refund:';
export const lateRefundKey = (paymentId: string): string =>
  `${LATE_REFUND_KEY_PREFIX}${paymentId}`;
// 협업에 반영되지 못한 결제의 장부 줄(결제 승인 묶음). 협업을 보관 중으로 만든 결제와 같은 키 모양이다.
export const paymentLedgerKey = (paymentId: string): string =>
  `payment:${paymentId}`;
