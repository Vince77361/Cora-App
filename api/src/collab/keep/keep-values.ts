import { AppError } from '../../core/common/errors/app-error';

// 보관함 줄과 회고가 함께 쓰는 값(다음에 가능한 날, 희망 제작비)의 검사. 서버가 모든 값을 다시 본다.

export const HOPE_FEE_MIN = 10_000;
export const HOPE_FEE_MAX = 10_000_000;
export const HOPE_FEE_STEP = 10_000;

// Date 열(날짜만)을 'YYYY-MM-DD'로. DB의 날짜는 UTC 0시로 읽히므로 그대로 자른다.
export const dayString = (date: Date): string =>
  date.toISOString().slice(0, 10);

// 희망 제작비: 1만 원 단위로 1만 원부터 1,000만 원까지.
export function assertHopeFee(value: number): void {
  if (
    !Number.isInteger(value) ||
    value < HOPE_FEE_MIN ||
    value > HOPE_FEE_MAX ||
    value % HOPE_FEE_STEP !== 0
  ) {
    throw new AppError(
      'VALIDATION_FAILED',
      '희망 제작비는 1만 원 단위로 1만 원에서 1,000만 원까지 입력해 주세요.',
    );
  }
}

// 다음에 가능한 날을 날짜로 바꾼다. 지난 날짜는 "값이 바뀔 때만" 거절한다:
// 이미 저장된 값(stored)과 같은 값을 다시 보내는 것은 허용한다. 앱이 지난 날짜가 든 줄을 그대로 다시 보내
// 희망 제작비만 고치는 경우에 400이 나지 않게 하려는 것이다. today는 한국 날짜(YYYY-MM-DD)다.
export function parseAvailableFrom(
  value: string,
  today: string,
  stored: (string | null)[],
): Date {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00.000Z`)
    : null;
  // 2026-02-30처럼 달력에 없는 날은 Date가 다음 달로 넘기므로 되읽어 같은 날짜인지 본다.
  if (!date || Number.isNaN(date.getTime()) || dayString(date) !== value) {
    throw new AppError('VALIDATION_FAILED', '날짜를 올바르게 입력해 주세요.');
  }
  if (value < today && !stored.includes(value)) {
    throw new AppError(
      'VALIDATION_FAILED',
      '다음에 가능한 날은 오늘 이후여야 해요.',
    );
  }
  return date;
}
