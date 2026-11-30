import {
  CollaborationKind,
  CollaborationStage,
  SettlementMethod,
} from '@prisma/client';
import {
  maxCashBurden,
  RewardTerms,
  settlementMethodOfReward,
} from '../../accounts/stores/reward-terms';
import { SUBMIT_DUE_DAYS, submitDueAtFor } from '../offers/delivery-date';

// 협업 단계 규칙은 모두 순수 함수다. 시각은 인자로 받는다(Clock은 서비스가 쥔다).
// 규칙의 원본은 공통 모델 1장의 두 그림이다.
type Stage = CollaborationStage;

const DAY_MS = 24 * 60 * 60 * 1000;
// 결제 대기 기한(오퍼 수락 뒤)과 링크 제출 기한(결제 뒤).
export const PAYMENT_DUE_DAYS = 3;
// 링크 제출 기한의 기본 14일은 납품일 규칙 파일이 원본이다. 읽는 쪽이 이 파일에서 그대로 쓰도록 다시 내보낸다.
export { SUBMIT_DUE_DAYS };

// "끝난 협업" 범위. 이 밖의 단계는 모두 진행 중이다.
// 저장소가 끝 단계로 옮길 때 연결된 오퍼를 닫는 기준이기도 하다.
export const COLLABORATION_DONE_STAGES: CollaborationStage[] = [
  'SETTLED',
  'REFUNDED',
  'CANCELLED',
  'DROPPED',
];

// 사장님 홈의 "진행 중"에 세는 단계.
export const storeInProgressStages: CollaborationStage[] = [
  'AWAITING_PAYMENT',
  'FUNDED',
  'COUNTING',
];

// 일반 전이. HALTED로 들어가고 나오는 길은 아래에서 따로 다룬다.
const STORE_NEXT: Partial<Record<Stage, Stage[]>> = {
  AWAITING_PAYMENT: ['FUNDED', 'CANCELLED'],
  // FUNDED → SETTLED는 낼 돈이 없는 식사권만 오퍼(settlementMethod NONE)가 쓰는 길이다.
  // 돈이 있는 오퍼는 고정 현금만 있어도 FUNDED → COUNTING을 거쳐 측정 기간이 끝나는 날 정산한다.
  FUNDED: ['COUNTING', 'SETTLED', 'REFUNDED', 'CANCELLED'],
  COUNTING: ['SETTLED'],
};

// 결제창이 열려 있다고 보는 시간(분) = PAYING. PENDING 결제의 요청 시각부터 센다.
// 이 동안 새 결제·차단이 막힌다. 이 시간이 지나면 열려 있던 결제는 없는 것으로 본다(결제창을 닫고 가 버린 경우를 풀어 준다).
export const PAYMENT_LOCK_MINUTES = 60;

// 돈이 보관 중이라 운영자·집계 실패·신고로 멈출 수 있는 단계.
// 브랜드 계약은 광고주 통합(2026-11-26)으로 없어졌다. 남은 행은 소프트 삭제돼 있어 멈출 단계도 다음 단계도 없다.
const HALTABLE: Record<CollaborationKind, Stage[]> = {
  STORE_OFFER: ['FUNDED', 'COUNTING'],
  BRAND_CONTRACT: [],
};

const NEXT: Record<CollaborationKind, Partial<Record<Stage, Stage[]>>> = {
  STORE_OFFER: STORE_NEXT,
  BRAND_CONTRACT: {},
};

// stageBeforeHalt를 알면 HALTED에서는 그 단계로만 돌아간다(주지 않으면 멈출 수 있는 어느 단계든).
// 호출하는 쪽이 협업의 stageBeforeHalt를 함께 넘기는 것이 안전하다.
export function canTransition(
  kind: CollaborationKind,
  from: CollaborationStage,
  to: CollaborationStage,
  stageBeforeHalt?: CollaborationStage | null,
): boolean {
  // HALTED에서 SETTLED·REFUNDED로 나가는 길은 종류를 보지 않으므로, 브랜드 계약은 여기서 먼저 막는다(어떤 전이도 없다).
  if (kind === 'BRAND_CONTRACT') return false;
  if (from === 'HALTED') {
    if (to === 'SETTLED' || to === 'REFUNDED') return true;
    if (stageBeforeHalt) return to === stageBeforeHalt;
    return HALTABLE[kind].includes(to);
  }
  if (to === 'HALTED') return HALTABLE[kind].includes(from);
  return NEXT[kind][from]?.includes(to) ?? false;
}

// 보관 중인 돈이 있는가. 멈춘 협업도 돈은 그대로 보관 중이다(탈퇴를 막고, 지갑의 "Cora가 보관 중"에 들어간다).
export function isMoneyHeld(
  kind: CollaborationKind,
  stage: CollaborationStage,
): boolean {
  return stage === 'HALTED' || HALTABLE[kind].includes(stage);
}

export interface InitialStoreOfferState {
  settlementMethod: SettlementMethod;
  stage: CollaborationStage;
  // 오퍼에 저장할 결제 기한. 낼 돈이 없으면 null이다(있으면 읽을 때 만료 규칙이 오퍼를 EXPIRED로 바꾼다).
  paymentDueAt: Date | null;
  fundedAt: Date | null;
  submitDueAt: Date | null;
}

// 오퍼를 수락한 순간의 협업 상태. 최대 현금 부담이 0이면(식사권만 있으면) 결제 없이 바로 FUNDED로 시작한다.
export function initialStoreOfferState(
  reward: Pick<RewardTerms, 'fixedCash' | 'perViewCap'>,
  now: Date,
  // 수락된 판본의 합의 납품일('YYYY-MM-DD'). 비어 있으면 보관 시작 + 14일이다.
  deliveryDueDate: string | null = null,
): InitialStoreOfferState {
  if (maxCashBurden(reward) > 0) {
    return {
      settlementMethod: settlementMethodOfReward(reward),
      stage: 'AWAITING_PAYMENT',
      paymentDueAt: new Date(now.getTime() + PAYMENT_DUE_DAYS * DAY_MS),
      fundedAt: null,
      submitDueAt: null,
    };
  }
  return {
    settlementMethod: 'NONE',
    stage: 'FUNDED',
    paymentDueAt: null,
    fundedAt: now,
    submitDueAt: submitDueAtFor(deliveryDueDate, now),
  };
}
