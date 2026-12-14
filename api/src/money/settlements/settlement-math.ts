import { CountUnit, rateDivisorOf } from '../../core/common/count-unit';

// 정산 숫자 계산. 모두 원 단위 정수이고 시각이나 DB를 모르는 순수 함수다.

// 수수료는 내림이다. 소수점 아래를 반올림하면 사장님이 낸 돈보다 장부에 더 쌓일 수 있다.
export function feeFor(escrow: number, feeRate: number): number {
  assertWholeWon(escrow, '에스크로 금액');
  assertWholeWon(feeRate, '수수료율');
  return Math.floor((escrow * feeRate) / 100);
}

// 새 보상 계산: 고정 현금은 그대로 지급하고, 조회수 수당(1,000회당 단가)은 상한까지만 지급한다.
// 환불은 상한에서 수당을 뺀 값이다. 고정 현금은 환불에 섞이지 않는다.
// 지급액 + 환불액은 항상 고정 현금 + 상한이라 에스크로 잔액이 0이 된다.
// 블로그 글은 같은 틀에 클릭 수를 넣는다(unit = 'CLICK'): 이때 views는 클릭 수, ratePerThousand는 원/클릭이다.
// 필드 이름을 그대로 두는 것은 저장된 조건 사본·호출부를 바꾸지 않으려는 것이다.
export function settleReward(p: {
  views: number;
  ratePerThousand: number;
  cap: number;
  fixedCash: number;
  unit: CountUnit;
}): { viewPay: number; payout: number; refund: number; capApplied: boolean } {
  assertWholeWon(p.views, p.unit === 'CLICK' ? '클릭 수' : '조회수');
  assertWholeWon(
    p.ratePerThousand,
    p.unit === 'CLICK' ? '클릭 단가' : '1,000회당 단가',
  );
  assertWholeWon(p.cap, '상한');
  assertWholeWon(p.fixedCash, '고정 현금');
  const raw = Math.floor((p.views * p.ratePerThousand) / rateDivisorOf(p.unit));
  const viewPay = Math.min(raw, p.cap);
  return {
    viewPay,
    payout: p.fixedCash + viewPay,
    refund: p.cap - viewPay,
    capApplied: raw > p.cap,
  };
}

// 배수의 상한(9999 = 999.9배). multiplier_tenths는 INTEGER(32비트)라 평소 1회에 이번 2억 회처럼 계산값이
// 열의 범위를 넘으면 저장이 DB 오류가 된다. 화면에 999.9배를 넘는 값은 의미가 없어 이 값으로 자른다(스키마는 그대로).
export const MAX_MULTIPLIER_TENTHS = 9999;

// 평소 조회수 대비 이번 조회수의 배수. 소수 첫째 자리까지 내림해 정수(31 = 3.1배)로 둔다.
// 평소 조회수가 0 이하면 나눌 수 없어 null이다(비교 상자를 숨긴다). 계산값이 상한을 넘으면 상한으로 자른다.
export function multiplierTenthsOf(
  views: number,
  usualViews: number,
): number | null {
  assertWholeWon(views, '조회수');
  if (!Number.isInteger(usualViews) || usualViews <= 0) return null;
  return Math.min(Math.floor((views * 10) / usualViews), MAX_MULTIPLIER_TENTHS);
}

function assertWholeWon(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label}은(는) 0 이상의 정수여야 해요: ${value}`);
  }
}

// 최종 조회수: 마지막 날의 값, 읽지 못했다면 가장 최근에 읽은 값. 하나도 없으면 null이다.
// 마지막 날 번호는 호출한 쪽이 준다(측정 기간은 협업마다 다를 수 있다).
export function pickFinalViews(
  snapshots: { dayIndex: number; views: number | null }[],
  lastDay: number,
): number | null {
  const last = snapshots.find((s) => s.dayIndex === lastDay);
  if (last?.views != null) return last.views;
  const readable = snapshots
    .filter((s) => s.views !== null)
    .sort((a, b) => b.dayIndex - a.dayIndex);
  return readable[0]?.views ?? null;
}
