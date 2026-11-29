import { otherSido, regionMatch, storeScore } from './match-score';

describe('regionMatch', () => {
  const creator = {
    regionSido: '서울특별시',
    regionSigungu: '성동구',
    nationwide: false,
  };

  it('reports the same district only inside the same province', () => {
    expect(
      regionMatch(
        { regionSido: '서울특별시', regionSigungu: '성동구' },
        creator,
      ),
    ).toEqual({ sameSido: true, sameSigungu: true });
    expect(
      regionMatch(
        { regionSido: '서울특별시', regionSigungu: '마포구' },
        creator,
      ),
    ).toEqual({ sameSido: true, sameSigungu: false });
    expect(
      regionMatch(
        { regionSido: '부산광역시', regionSigungu: '성동구' },
        creator,
      ),
    ).toEqual({ sameSido: false, sameSigungu: false });
  });

  it('never matches a district when the creator has none', () => {
    expect(
      regionMatch(
        { regionSido: '서울특별시', regionSigungu: null },
        { regionSido: '서울특별시', regionSigungu: null, nationwide: false },
      ),
    ).toEqual({ sameSido: true, sameSigungu: false });
  });

  it('treats a nationwide creator as the same sido but never the same district', () => {
    const nationwide = {
      regionSido: null,
      regionSigungu: null,
      nationwide: true,
    };
    expect(
      regionMatch(
        { regionSido: '서울특별시', regionSigungu: '성동구' },
        nationwide,
      ),
    ).toEqual({ sameSido: true, sameSigungu: false });
    // 가게에 시·도가 없으면 전국이어도 맞는다고 보지 않는다.
    expect(
      regionMatch({ regionSido: null, regionSigungu: null }, nationwide),
    ).toEqual({ sameSido: false, sameSigungu: false });
  });
});

describe('otherSido', () => {
  const store = { regionSido: '부산광역시' };

  it('marks a store in another sido with its sido name', () => {
    expect(
      otherSido(store, {
        regionSido: '서울특별시',
        nationwide: false,
      }),
    ).toBe('부산광역시');
    expect(
      otherSido(store, { regionSido: '부산광역시', nationwide: false }),
    ).toBeNull();
  });

  it('does not mark other-sido stores for a nationwide creator', () => {
    expect(otherSido(store, { regionSido: null, nationwide: true })).toBeNull();
  });

  it('does not mark a store that has no sido', () => {
    expect(
      otherSido(
        { regionSido: null },
        { regionSido: '서울특별시', nationwide: false },
      ),
    ).toBeNull();
  });
});

describe('storeScore', () => {
  const store = { industry: 'FOOD_CAFE' as const };
  const principles = { fields: ['FOOD_CAFE' as const] };

  it('adds 1 for the field, 2 for the same district and 1 for the same province only', () => {
    const none = { sameSigungu: false, sameSido: false };
    expect(storeScore(principles, store, none)).toBe(1);
    expect(
      storeScore(principles, store, { sameSigungu: false, sameSido: true }),
    ).toBe(2);
    expect(
      storeScore(principles, store, { sameSigungu: true, sameSido: true }),
    ).toBe(3);
    expect(storeScore({ fields: ['BEAUTY'] }, store, none)).toBe(0);
  });

  it('gives a nationwide creator the same-sido store score but not the sigungu score', () => {
    const nationwide = regionMatch(
      { regionSido: '서울특별시', regionSigungu: '성동구' },
      { regionSido: null, regionSigungu: null, nationwide: true },
    );
    const sameSido = regionMatch(
      { regionSido: '서울특별시', regionSigungu: '성동구' },
      { regionSido: '서울특별시', regionSigungu: '강남구', nationwide: false },
    );
    expect(storeScore(principles, store, nationwide)).toBe(
      storeScore(principles, store, sameSido),
    );
    expect(storeScore(principles, store, nationwide)).toBe(2);
  });

  it('scores only the region when there are no principles yet', () => {
    expect(storeScore(null, store, { sameSigungu: true, sameSido: true })).toBe(
      2,
    );
  });
});
