import { OfferStatus } from '@prisma/client';
import { PROPOSAL_POLICY } from '../../core/common/collaboration-policy';
import { kstDateString, startOfKstWeek } from '../../core/common/kst';

// 빠른 입찰의 규칙을 DB 없이 판단하는 순수 함수들. 시각은 호출한 쪽이 Clock에서 받아 넘긴다.

// 입찰 금액은 고르는 셋뿐이다(설계 2장). 직접 입력을 받지 않아 금액을 비교하기 쉽게 한다.
export const BID_AMOUNTS = [30000, 50000, 100000] as const;
// 입찰은 일반 오퍼(7일)보다 짧게 2일 안에 답을 받는다.
export const BID_RESPONSE_DAYS = 2;
// 주간 예산 직접 입력 범위. 가장 작은 입찰 하나는 보낼 수 있어야 하므로 하한이 30000원이다.
export const BUDGET_MIN = 30000;
export const BUDGET_MAX = 10000000;
export const BUDGET_STEP = 10000;
// 후보는 한 번에 최대 20명만 내려준다(앱이 남은 카드 3장에서 더 받는다).
export const CANDIDATE_PAGE = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

export function isValidBidAmount(amount: number): boolean {
  return (BID_AMOUNTS as readonly number[]).includes(amount);
}

export function isValidBudget(amount: number): boolean {
  return (
    Number.isInteger(amount) &&
    amount >= BUDGET_MIN &&
    amount <= BUDGET_MAX &&
    amount % BUDGET_STEP === 0
  );
}

// 예산 주는 한국 시간 월요일 0시에 시작한다. 한국은 서머타임이 없어 다음 월요일 0시는 늘 정확히 7일 뒤다.
export function bidWeek(now: Date): {
  weekStart: string;
  start: Date;
  end: Date;
} {
  const start = startOfKstWeek(now);
  return {
    weekStart: kstDateString(start),
    start,
    end: new Date(start.getTime() + 7 * DAY_MS),
  };
}

// 정산된 조회수가 3건 이상이면 그 평균의 ±25%를, 아니면 팔로워의 0.4~0.6배를 추정으로 보여 준다(설계 4장, B9).
// 범위가 좁아 보이지 않게 아래는 내리고 위는 올린다.
// 정산이 1~2건이면 범위의 가운데 값이 다른 광고주와 한 협업의 조회수를 거의 그대로 드러낸다. 공통 모델 14장이
// 성과 숫자를 싣지 않는 이유(크리에이터 동의 규칙이 먼저)와 같아서, 평균이 협업 하나에 기대지 않을 3건부터만 쓴다.
export const MIN_SETTLED_FOR_AVERAGE = 3;

export function expectedViews(input: {
  settledViews: number[];
  followers: number | null;
}): { min: number; max: number; estimated: boolean } | null {
  const { settledViews, followers } = input;
  if (settledViews.length >= MIN_SETTLED_FOR_AVERAGE) {
    const average =
      settledViews.reduce((sum, v) => sum + v, 0) / settledViews.length;
    return {
      min: Math.floor(average * 0.75),
      max: Math.ceil(average * 1.25),
      estimated: false,
    };
  }
  // 팔로워 0명은 0~0 범위가 아니라 기록 없음으로 본다(조율 결정): 0회 예상은 정보가 아니다.
  if (followers !== null && followers > 0) {
    return {
      min: Math.floor(followers * 0.4),
      max: Math.ceil(followers * 0.6),
      estimated: true,
    };
  }
  return null;
}

export type BidCommitInput = {
  status: OfferStatus;
  expiresAt: Date;
  declinedAt: Date | null;
  paymentDueAt: Date | null;
  paid: boolean;
  collaborationCancelled: boolean;
};

// 이 입찰 금액이 이번 주 예산을 쓰고 있는지(설계 3장 표).
// 아직 돈이 나갈 수 있는 입찰은 모두 센다: 수락되거나 결제될 수 있는 입찰 금액의 합이 예산을 넘지 않게 하기 위해서다.
export function countsTowardBudget(o: BidCommitInput, now: Date): boolean {
  const t = now.getTime();
  switch (o.status) {
    case OfferStatus.SENT:
      return o.expiresAt.getTime() > t;
    case OfferStatus.DECLINED:
      // 설계 B6: 30초 안에 풀면 그 틈에 다른 입찰로 예산을 쓴 뒤 크리에이터가 거절을 되돌려 합이 예산을 넘을 수 있다.
      return (
        o.declinedAt !== null &&
        o.declinedAt.getTime() + PROPOSAL_POLICY.declineUndoSeconds * 1000 > t
      );
    case OfferStatus.ACCEPTED:
      // 결제가 승인된 입찰은 그 뒤 환급·취소·부분 환급이 있어도 센다(설계 3장 표): 한 번 쓴 예산은 주 안에서 돌려받지 않는다.
      if (o.paid) return true;
      return (
        o.paymentDueAt !== null &&
        o.paymentDueAt.getTime() > t &&
        !o.collaborationCancelled
      );
    default:
      return false;
  }
}

// 그 주 입찰들 가운데 아직 예산을 쓰는 것의 금액 합. 저장소의 예산 셈과 결과 화면의 "사용"이 같은 값을 내게 한 곳에 둔다.
export function committedSum(
  bids: (BidCommitInput & { amount: number })[],
  now: Date,
): number {
  return bids.reduce(
    (sum, bid) => (countsTowardBudget(bid, now) ? sum + bid.amount : sum),
    0,
  );
}

export type CandidateSortInput = {
  creatorId: string;
  tier: number;
  fieldMatch: boolean;
  latestPostAt: Date;
};

// 가까운 지역 → 원칙 분야 일치 → 대표 게시물을 최근에 올린 순(설계 B8) → id로 순서를 고정한다.
// first(B7 '다시 입찰')가 후보에 있으면 맨 앞에 두고, 없으면 무시한다.
export function sortCandidates<T extends CandidateSortInput>(
  rows: T[],
  first?: string,
): T[] {
  const sorted = [...rows].sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.fieldMatch !== b.fieldMatch) return a.fieldMatch ? -1 : 1;
    const byPost = b.latestPostAt.getTime() - a.latestPostAt.getTime();
    if (byPost !== 0) return byPost;
    if (a.creatorId < b.creatorId) return -1;
    if (a.creatorId > b.creatorId) return 1;
    return 0;
  });
  if (first === undefined) return sorted;
  const index = sorted.findIndex((r) => r.creatorId === first);
  if (index <= 0) return sorted;
  const [picked] = sorted.splice(index, 1);
  return [picked, ...sorted];
}
