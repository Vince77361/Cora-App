import { AppError } from '../../core/common/errors/app-error';
import {
  DELIVERY_MAX_DAYS,
  DELIVERY_MIN_LEAD_DAYS,
  deliveryLeadOk,
  PAYMENT_MIN_LEAD_HOURS,
  submitDueAtFor,
  validateDeliveryDateForVersion,
} from './delivery-date';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// 한국 시간 2026-12-01 12:00 (= 03:00Z). 한국 오늘은 12월 1일이다.
const NOW = new Date('2026-12-01T03:00:00.000Z');

function messageOf(fn: () => void): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).code).toBe('VALIDATION_FAILED');
    return (e as AppError).message;
  }
  throw new Error('던지지 않았어요');
}

describe('submitDueAtFor', () => {
  it('falls back to fourteen days after funding when no date was agreed', () => {
    expect(submitDueAtFor(null, NOW)).toEqual(
      new Date(NOW.getTime() + 14 * DAY),
    );
  });

  it('ends the agreed date at 23:59:59.999 Korea time', () => {
    // 한국 12월 10일 23:59:59.999 = 12월 10일 14:59:59.999Z
    expect(submitDueAtFor('2026-12-10', NOW)).toEqual(
      new Date('2026-12-10T14:59:59.999Z'),
    );
  });
});

describe('validateDeliveryDateForVersion', () => {
  it('accepts a version date from four to sixty days ahead in Korea time', () => {
    expect(DELIVERY_MIN_LEAD_DAYS).toBe(4);
    expect(DELIVERY_MAX_DAYS).toBe(60);
    expect(() =>
      validateDeliveryDateForVersion('2026-12-05', NOW),
    ).not.toThrow();
    expect(() =>
      validateDeliveryDateForVersion('2026-12-20', NOW),
    ).not.toThrow();
    // 한국 날짜 기준이라 UTC로는 전날인 새벽 시각에도 한국 오늘은 12월 1일이다.
    const kstEarly = new Date('2026-11-30T15:30:00.000Z');
    expect(() =>
      validateDeliveryDateForVersion('2026-12-05', kstEarly),
    ).not.toThrow();
    expect(() =>
      validateDeliveryDateForVersion('2027-01-30', NOW),
    ).not.toThrow();
  });

  it('rejects a version date closer than four days or beyond sixty days', () => {
    const msg = messageOf(() =>
      validateDeliveryDateForVersion('2026-12-04', NOW),
    );
    expect(msg).toBe('납품일은 12월 5일부터 1월 30일까지 고를 수 있어요.');
    expect(() => validateDeliveryDateForVersion('2027-01-31', NOW)).toThrow(
      AppError,
    );
    expect(() => validateDeliveryDateForVersion('2026-11-30', NOW)).toThrow(
      AppError,
    );
  });
});

describe('deliveryLeadOk', () => {
  it('refuses acceptance when fewer than four days remain to the agreed date', () => {
    const minMs = DELIVERY_MIN_LEAD_DAYS * DAY;
    // 날짜 끝 = 12월 5일 23:59:59.999 KST. 지금(12월 1일 12:00 KST)에서 4일 11시간 남짓이라 통과.
    expect(deliveryLeadOk('2026-12-05', NOW, minMs)).toBe(true);
    // 12월 4일 끝은 3일 12시간 남짓이라 거절.
    expect(deliveryLeadOk('2026-12-04', NOW, minMs)).toBe(false);
  });

  it('refuses payment when fewer than twenty four hours remain to the agreed date', () => {
    const minMs = PAYMENT_MIN_LEAD_HOURS * HOUR;
    expect(PAYMENT_MIN_LEAD_HOURS).toBe(24);
    // 12월 2일 끝은 지금부터 36시간 남짓이라 통과, 12월 1일 끝은 12시간이라 거절.
    expect(deliveryLeadOk('2026-12-02', NOW, minMs)).toBe(true);
    expect(deliveryLeadOk('2026-12-01', NOW, minMs)).toBe(false);
    // 경계: 끝 시각이 정확히 지금 + 24시간이면 통과.
    const exact = new Date(
      new Date('2026-12-02T14:59:59.999Z').getTime() - minMs,
    );
    expect(deliveryLeadOk('2026-12-02', exact, minMs)).toBe(true);
    expect(
      deliveryLeadOk('2026-12-02', new Date(exact.getTime() + 1), minMs),
    ).toBe(false);
  });

  it('treats a missing date as always within the lead time', () => {
    expect(deliveryLeadOk(null, NOW, DELIVERY_MIN_LEAD_DAYS * DAY)).toBe(true);
  });
});
