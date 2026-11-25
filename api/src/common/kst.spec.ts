import {
  kstDateHourLabel,
  kstDateString,
  kstMidnightOfDay,
  kstTimeOnDate,
  kstWeekdayFromMonday,
  startOfKstDay,
  startOfKstDayMonthsAgo,
  startOfKstMonth,
  startOfKstWeek,
  startOfNextKstMonth,
} from './kst';

describe('startOfKstDay', () => {
  it('returns midnight Korea time of the Korean day that contains the instant', () => {
    // 2026-11-11 12:00 KST
    expect(startOfKstDay(new Date('2026-11-11T03:00:00.000Z'))).toEqual(
      new Date('2026-11-10T15:00:00.000Z'),
    );
  });

  it('keeps the instant that is exactly midnight Korea time on that day', () => {
    expect(startOfKstDay(new Date('2026-11-10T15:00:00.000Z'))).toEqual(
      new Date('2026-11-10T15:00:00.000Z'),
    );
  });

  it('puts the last millisecond before midnight Korea time on the previous Korean day', () => {
    expect(startOfKstDay(new Date('2026-11-10T14:59:59.999Z'))).toEqual(
      new Date('2026-11-09T15:00:00.000Z'),
    );
  });

  it('uses the Korean date even when the UTC date is still the day before', () => {
    // 2026-11-12 05:00 KST는 UTC로는 11일 20:00이다.
    expect(startOfKstDay(new Date('2026-11-11T20:00:00.000Z'))).toEqual(
      new Date('2026-11-11T15:00:00.000Z'),
    );
  });

  it('does not change the date it was given', () => {
    const at = new Date('2026-11-11T03:00:00.000Z');
    startOfKstDay(at);
    expect(at).toEqual(new Date('2026-11-11T03:00:00.000Z'));
  });
});

describe('kstTimeOnDate', () => {
  it('returns the Korea wall-clock time on the Korean day of the date', () => {
    expect(kstTimeOnDate(new Date('2026-11-11T03:00:00.000Z'), 10)).toEqual(
      new Date('2026-11-11T01:00:00.000Z'),
    );
  });

  it('follows the Korean date rather than the UTC date', () => {
    // 한국 시간 11월 12일 05:00의 "그날 10:00"은 12일 10:00 KST다.
    expect(kstTimeOnDate(new Date('2026-11-11T20:00:00.000Z'), 10)).toEqual(
      new Date('2026-11-12T01:00:00.000Z'),
    );
  });

  it('accepts minutes', () => {
    expect(kstTimeOnDate(new Date('2026-11-11T03:00:00.000Z'), 22, 30)).toEqual(
      new Date('2026-11-11T13:30:00.000Z'),
    );
  });

  it('rejects an hour or minute that does not exist', () => {
    const at = new Date('2026-11-11T03:00:00.000Z');
    expect(() => kstTimeOnDate(at, 24)).toThrow();
    expect(() => kstTimeOnDate(at, -1)).toThrow();
    expect(() => kstTimeOnDate(at, 10, 60)).toThrow();
    expect(() => kstTimeOnDate(at, 1.5)).toThrow();
  });
});

describe('kstWeekdayFromMonday', () => {
  it('counts monday as 0 and sunday as 6 by the Korean date', () => {
    // 2026-11-09는 월요일이다.
    expect(kstWeekdayFromMonday(new Date('2026-11-09T00:00:00+09:00'))).toBe(0);
    expect(kstWeekdayFromMonday(new Date('2026-11-11T12:00:00+09:00'))).toBe(2);
    expect(kstWeekdayFromMonday(new Date('2026-11-15T23:59:59+09:00'))).toBe(6);
  });

  it('uses the Korean date even when the UTC date is the day before', () => {
    // UTC로는 일요일 15:30, 한국은 월요일 00:30.
    expect(kstWeekdayFromMonday(new Date('2026-11-15T15:30:00.000Z'))).toBe(0);
  });
});

describe('startOfKstWeek', () => {
  it('returns monday 00:00 Korea time of the week that contains the instant', () => {
    expect(startOfKstWeek(new Date('2026-11-10T14:30:00+09:00'))).toEqual(
      new Date('2026-11-09T00:00:00+09:00'),
    );
    expect(startOfKstWeek(new Date('2026-11-15T23:59:59.999+09:00'))).toEqual(
      new Date('2026-11-09T00:00:00+09:00'),
    );
  });

  it('starts a new week at monday 00:00', () => {
    expect(startOfKstWeek(new Date('2026-11-16T00:00:00+09:00'))).toEqual(
      new Date('2026-11-16T00:00:00+09:00'),
    );
    expect(startOfKstWeek(new Date('2026-11-15T23:59:59.999+09:00'))).toEqual(
      new Date('2026-11-09T00:00:00+09:00'),
    );
  });
});

describe('kstDateString', () => {
  it('formats the Korean date, not the UTC date', () => {
    // 2026-11-17 15:00 UTC는 한국 시간으로 11월 18일 0시다.
    expect(kstDateString(new Date('2026-11-17T15:00:00.000Z'))).toBe(
      '2026-11-18',
    );
    expect(kstDateString(new Date('2026-11-17T14:59:59.999Z'))).toBe(
      '2026-11-17',
    );
  });
});

describe('startOfKstMonth and startOfNextKstMonth', () => {
  it('puts 23:00 KST on Oct 31 in October, not in November', () => {
    // 2026-10-31 23:00 KST = 14:00 UTC.
    const at = new Date('2026-10-31T14:00:00.000Z');
    expect(startOfKstMonth(at)).toEqual(new Date('2026-09-30T15:00:00.000Z'));
    expect(startOfNextKstMonth(at)).toEqual(
      new Date('2026-10-31T15:00:00.000Z'),
    );
  });

  it('starts November at midnight Nov 1 KST and rolls the year in December', () => {
    expect(startOfKstMonth(new Date('2026-10-31T15:00:00.000Z'))).toEqual(
      new Date('2026-10-31T15:00:00.000Z'),
    );
    expect(startOfNextKstMonth(new Date('2026-12-15T03:00:00.000Z'))).toEqual(
      new Date('2026-12-31T15:00:00.000Z'),
    );
  });
});

describe('startOfKstDayMonthsAgo', () => {
  it('goes back three calendar months to the same Korean day at midnight', () => {
    // 2026-11-14 12:00 KST → 2026-08-14 00:00 KST
    expect(
      startOfKstDayMonthsAgo(new Date('2026-11-14T03:00:00.000Z'), 3),
    ).toEqual(new Date('2026-08-13T15:00:00.000Z'));
  });

  it('crosses the year boundary', () => {
    expect(
      startOfKstDayMonthsAgo(new Date('2026-02-10T03:00:00.000Z'), 3),
    ).toEqual(new Date('2025-11-09T15:00:00.000Z'));
  });

  it('clamps to the last day of a shorter month', () => {
    // 5월 31일의 석 달 전은 2월 28일
    expect(
      startOfKstDayMonthsAgo(new Date('2026-05-31T03:00:00.000Z'), 3),
    ).toEqual(new Date('2026-02-27T15:00:00.000Z'));
  });

  it('uses the Korean date near midnight', () => {
    // 2026-11-14 00:30 KST = 11-13 15:30 UTC
    expect(
      startOfKstDayMonthsAgo(new Date('2026-11-13T15:30:00.000Z'), 3),
    ).toEqual(new Date('2026-08-13T15:00:00.000Z'));
  });
});

describe('kstMidnightOfDay', () => {
  it('reads a plain date as midnight Korea time of that date', () => {
    expect(kstMidnightOfDay('2026-11-20')).toEqual(
      new Date('2026-11-19T15:00:00.000Z'),
    );
  });

  it('does not depend on the process time zone', () => {
    const before = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      expect(kstMidnightOfDay('2026-03-01')).toEqual(
        new Date('2026-02-28T15:00:00.000Z'),
      );
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it('rejects text that is not a real calendar date', () => {
    for (const bad of ['', '2026-11', '2026-13-01', '2026-02-30', '20261120']) {
      expect(() => kstMidnightOfDay(bad)).toThrow('YYYY-MM-DD');
    }
  });

  it('labels a moment as month day and two digit hour in Korean time', () => {
    // 2026-12-03 00:30 UTC = 한국 09:30
    expect(kstDateHourLabel(new Date('2026-12-03T00:30:00.000Z'))).toBe(
      '12월 3일 09시',
    );
    // UTC로는 11월 30일이지만 한국은 12월 1일 새벽 2시다.
    expect(kstDateHourLabel(new Date('2026-11-30T17:00:00.000Z'))).toBe(
      '12월 1일 02시',
    );
    expect(kstDateHourLabel(new Date('2026-11-25T09:59:59.000Z'))).toBe(
      '11월 25일 18시',
    );
  });
});
