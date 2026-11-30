import { AppError } from '../../core/common/errors/app-error';
import { assertHopeFee, dayString, parseAvailableFrom } from './keep-values';

const code = (run: () => unknown): string | null => {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof AppError ? error.code : 'OTHER';
  }
};

describe('hope fee', () => {
  it('accepts 10,000 won steps from 10,000 to 10,000,000', () => {
    for (const fee of [10_000, 400_000, 7_770_000, 10_000_000]) {
      expect(code(() => assertHopeFee(fee))).toBeNull();
    }
  });

  it('rejects values outside the range or not in 10,000 won steps', () => {
    for (const fee of [
      0,
      9_999,
      10_001,
      455_000 + 1,
      10_010_000,
      -10_000,
      1.5,
    ]) {
      expect(code(() => assertHopeFee(fee))).toBe('VALIDATION_FAILED');
    }
  });
});

describe('available date', () => {
  const TODAY = '2026-11-11';

  it('accepts today and later days', () => {
    expect(dayString(parseAvailableFrom('2026-11-11', TODAY, []))).toBe(
      '2026-11-11',
    );
    expect(dayString(parseAvailableFrom('2027-03-03', TODAY, []))).toBe(
      '2027-03-03',
    );
  });

  it('rejects a new date in the past', () => {
    expect(code(() => parseAvailableFrom('2026-11-10', TODAY, []))).toBe(
      'VALIDATION_FAILED',
    );
    // 저장된 값이 다른 날이면 그 값과 같지 않은 지난 날짜는 거절한다.
    expect(
      code(() => parseAvailableFrom('2026-11-10', TODAY, ['2026-10-01', null])),
    ).toBe('VALIDATION_FAILED');
  });

  it('accepts a past date that is already stored', () => {
    expect(
      dayString(parseAvailableFrom('2026-10-01', TODAY, [null, '2026-10-01'])),
    ).toBe('2026-10-01');
  });

  it('rejects text that is not a real calendar day', () => {
    for (const value of ['2027-02-30', '2027-13-01', '2027-3-3', '내일', '']) {
      expect(code(() => parseAvailableFrom(value, TODAY, []))).toBe(
        'VALIDATION_FAILED',
      );
    }
  });
});
