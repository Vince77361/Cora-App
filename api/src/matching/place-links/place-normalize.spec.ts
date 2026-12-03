import {
  compareNames,
  compareRoads,
  distanceM,
  mentionsHandle,
  nameCore,
  phoneDigits,
  roadKey,
} from './place-normalize';

describe('nameCore', () => {
  it('strips spaces, brackets and a trailing branch word from a store name', () => {
    expect(nameCore('한그릇 라멘 성수점')).toEqual({
      core: '한그릇라멘',
      branch: '성수점',
    });
    expect(nameCore('하루 카페(서울숲)')).toEqual({
      core: '하루카페',
      branch: null,
    });
  });

  it('does not treat a trade word such as 서점 as a branch', () => {
    expect(nameCore('하루 서점')).toEqual({ core: '하루서점', branch: null });
  });

  it('keeps a glued branch word such as 한그릇라멘성수점 inside the core', () => {
    expect(nameCore('한그릇라멘성수점').branch).toBeNull();
    expect(nameCore('한그릇라멘성수점').core).toBe('한그릇라멘성수점');
  });

  it('does not take a branch from a single-word name or a label longer than 12 letters', () => {
    expect(nameCore('성수점').branch).toBeNull();
    expect(nameCore('라멘 가나다라마바사아자차카타파하점').branch).toBeNull();
  });

  it('removes every bracket kind, symbols and letter case', () => {
    expect(nameCore('[신규] Haru & Café·Roast {이벤트}【공지】').core).toBe(
      'harucaféroast',
    );
  });

  it('normalizes to NFC so decomposed Hangul equals composed Hangul', () => {
    expect(nameCore('한그릇'.normalize('NFD')).core).toBe('한그릇');
  });
});

describe('compareNames', () => {
  it('calls names the same when the cores are equal', () => {
    expect(compareNames('한그릇 라멘 성수점', '한그릇라멘')).toBe('SAME');
  });

  it('calls names similar when the shorter core of three or more letters is inside the longer', () => {
    expect(compareNames('한그릇라멘 성수', '한그릇 라멘 성수점')).toBe(
      'SIMILAR',
    );
    expect(compareNames('한그릇라멘성수점', '한그릇 라멘')).toBe('SIMILAR');
  });

  it('calls names different when the shorter core has fewer than three letters', () => {
    expect(compareNames('라멘', '한그릇 라멘')).toBe('DIFFERENT');
  });

  it('calls unrelated or empty names different', () => {
    expect(compareNames('달빛 이자카야', '한그릇 라멘')).toBe('DIFFERENT');
    expect(compareNames('', '한그릇 라멘')).toBe('DIFFERENT');
  });
});

describe('roadKey and compareRoads', () => {
  it('reads road name and building number and ignores the unit detail', () => {
    expect(roadKey('서울 성동구 성수이로 100 2층 (성수동2가)')).toEqual({
      road: '성수이로',
      building: '100',
    });
    expect(compareRoads('서울특별시 성동구 성수이로 100', '성수이로 120')).toBe(
      'ROAD_ONLY',
    );
    expect(compareRoads('서울숲2길 10', '아차산로 33')).toBe('CONFLICT');
    expect(compareRoads(null, '아차산로 33')).toBe('UNKNOWN');
  });

  it('keeps a hyphenated building number and compares it as a whole', () => {
    expect(roadKey('서울 성동구 아차산로 33-1')).toEqual({
      road: '아차산로',
      building: '33-1',
    });
    expect(compareRoads('아차산로 33-1', '아차산로 33')).toBe('ROAD_ONLY');
  });

  it('calls two equal road names and building numbers the same', () => {
    expect(
      compareRoads(
        '서울특별시 성동구 성수이로 100',
        '서울 성동구 성수이로 100',
      ),
    ).toBe('SAME');
  });

  it('returns no key for a lot-number address', () => {
    expect(roadKey('서울 성동구 성수동2가 300-1')).toBeNull();
    expect(compareRoads('서울 성동구 성수동2가 300-1', '성수이로 100')).toBe(
      'UNKNOWN',
    );
  });
});

describe('phoneDigits re-export', () => {
  it('is the same function the core module exports', () => {
    expect(phoneDigits('+82 2-1234-5678')).toBe('0212345678');
    expect(phoneDigits('123')).toBeNull();
  });
});

describe('distanceM', () => {
  const seongsu = { latitude: 37.5446, longitude: 127.0557 };

  it('returns no distance when either point is missing or outside Korea', () => {
    expect(distanceM(null, seongsu)).toBeNull();
    expect(distanceM(seongsu, null)).toBeNull();
    expect(
      distanceM(seongsu, { latitude: 40.7128, longitude: -74.006 }),
    ).toBeNull();
    expect(
      distanceM(seongsu, { latitude: 32.9, longitude: 127.0557 }),
    ).toBeNull();
    expect(
      distanceM(seongsu, { latitude: 37.5, longitude: Number.NaN }),
    ).toBeNull();
  });

  it('returns zero for the same point', () => {
    expect(distanceM(seongsu, seongsu)).toBe(0);
  });

  it('measures about 111 km for one degree of latitude with the 6,371,000 m radius', () => {
    const d = distanceM(seongsu, {
      latitude: seongsu.latitude + 1,
      longitude: seongsu.longitude,
    });
    expect(d).toBeCloseTo(111194.93, 0);
  });
});

describe('mentionsHandle', () => {
  it('matches a handle mention case-insensitively', () => {
    expect(mentionsHandle('hangreut_ramen', ['HangReut_Ramen'])).toBe(true);
    expect(mentionsHandle('Haru_Cafe', ['@haru_cafe'])).toBe(true);
  });

  it('does not match a longer handle that only starts with the same letters', () => {
    expect(mentionsHandle('haru', ['haru_cafe'])).toBe(false);
    expect(mentionsHandle('haru_cafe', ['haru'])).toBe(false);
  });

  it('is false without a store handle or without mentions', () => {
    expect(mentionsHandle(null, ['haru_cafe'])).toBe(false);
    expect(mentionsHandle('haru_cafe', [])).toBe(false);
  });
});
