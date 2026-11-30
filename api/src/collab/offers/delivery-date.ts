import { AppError } from '../../core/common/errors/app-error';
import { kstMidnightOfDay, startOfKstDay } from '../../core/common/kst';

// 합의 납품일 규칙은 모두 순수 함수다. 시각은 인자로 받는다(Clock은 서비스가 쥔다).
// 납품일은 판본의 한국 날짜 칸('YYYY-MM-DD')이고, 비어 있으면 결제 후 14일(지금 규칙)이다.
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// 날짜가 없을 때 보관 시작 뒤 링크를 내야 하는 기간. 협업 단계 파일이 다시 내보내 읽는 쪽 경로를 바꾸지 않는다.
export const SUBMIT_DUE_DAYS = 14;
// 판본을 낼 때 고를 수 있는 범위(오늘+4일 ~ 오늘+60일). 4일 = 수락 뒤 결제 기한 3일 + 하루, 60일 = 보관 기간 상한.
export const DELIVERY_MIN_LEAD_DAYS = 4;
export const DELIVERY_MAX_DAYS = 60;
// 결제를 만들 때 날짜 끝까지 남아 있어야 하는 최소 시간.
export const PAYMENT_MIN_LEAD_HOURS = 24;

// 그 한국 날짜가 끝나는 순간(다음 날 0시 − 1ms).
function endOfKstDate(day: string): Date {
  return new Date(kstMidnightOfDay(day).getTime() + DAY_MS - 1);
}

// 협업의 제출 기한. 날짜가 있으면 그날 한국 시간 23:59:59.999, 없으면 보관 시작 + 14일.
export function submitDueAtFor(
  deliveryDueDate: string | null,
  fundedAt: Date,
): Date {
  if (deliveryDueDate) return endOfKstDate(deliveryDueDate);
  return new Date(fundedAt.getTime() + SUBMIT_DUE_DAYS * DAY_MS);
}

// 'M월 D일'. 한국 날짜(자정 UTC 오프셋을 이미 반영한 시각)를 사람이 읽는 꼴로 쓴다.
function monthDay(kstMidnight: Date): string {
  const shifted = new Date(kstMidnight.getTime() + 9 * HOUR_MS);
  return `${shifted.getUTCMonth() + 1}월 ${shifted.getUTCDate()}일`;
}

// 판본을 낼 때의 검사: 오늘(KST)+4일 ≤ 날짜 ≤ 오늘+60일. 어기면 VALIDATION_FAILED로 던진다.
export function validateDeliveryDateForVersion(date: string, now: Date): void {
  const today = startOfKstDay(now).getTime();
  const min = new Date(today + DELIVERY_MIN_LEAD_DAYS * DAY_MS);
  const max = new Date(today + DELIVERY_MAX_DAYS * DAY_MS);
  const rangeMessage = `납품일은 ${monthDay(min)}부터 ${monthDay(max)}까지 고를 수 있어요.`;
  let picked: Date;
  try {
    picked = kstMidnightOfDay(date);
  } catch {
    // 달력에 없는 날짜나 꼴이 틀린 값도 같은 안내로 돌려보낸다.
    throw new AppError('VALIDATION_FAILED', rangeMessage);
  }
  if (picked.getTime() < min.getTime() || picked.getTime() > max.getTime()) {
    throw new AppError('VALIDATION_FAILED', rangeMessage);
  }
}

// 날짜 끝 시각이 지금 + minMs 이상 남았는가(수락 때 4일, 결제 때 24시간). 날짜가 없으면 14일 규칙이라 늘 통과다.
export function deliveryLeadOk(
  deliveryDueDate: string | null,
  now: Date,
  minMs: number,
): boolean {
  if (!deliveryDueDate) return true;
  return endOfKstDate(deliveryDueDate).getTime() >= now.getTime() + minMs;
}

// DB의 date 칸은 UTC 자정의 Date로 오간다. 한국 날짜 문자열('YYYY-MM-DD')과 서로 바꾸는 곳은 여기 둘뿐이라
// 서버 시간대가 어떻든 날짜가 하루 밀리지 않는다.
export function deliveryDateToColumn(day: string | null): Date | null {
  return day ? new Date(`${day}T00:00:00.000Z`) : null;
}

export function deliveryDateFromColumn(column: Date | null): string | null {
  return column ? column.toISOString().slice(0, 10) : null;
}
