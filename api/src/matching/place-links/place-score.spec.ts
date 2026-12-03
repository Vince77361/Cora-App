import { scorePlace, type PlaceAnchor, type PlaceRefLike } from './place-score';

// 위도 1도는 6,371,000m 반지름에서 약 111,194.93m다. 같은 경도에서 북쪽으로 meters만큼 옮긴 점.
const METERS_PER_LAT_DEGREE = (6371000 * Math.PI) / 180;
function northOf(
  point: { latitude: number; longitude: number },
  meters: number,
) {
  return {
    latitude: point.latitude + meters / METERS_PER_LAT_DEGREE,
    longitude: point.longitude,
  };
}

const RAMEN_POINT = { latitude: 37.5446, longitude: 127.0557 };
const RAMEN: PlaceAnchor = {
  storeId: 'store-ramen',
  name: '한그릇 라멘 성수점',
  roadAddress: '서울특별시 성동구 성수이로 100',
  latitude: RAMEN_POINT.latitude,
  longitude: RAMEN_POINT.longitude,
  phone: '0212345678',
  instagramHandle: 'hangreut_ramen',
};

const HARU_POINT = { latitude: 37.5471, longitude: 127.0437 };
const HARU: PlaceAnchor = {
  storeId: 'store-haru',
  name: '하루 카페',
  roadAddress: '서울특별시 성동구 서울숲2길 10',
  latitude: HARU_POINT.latitude,
  longitude: HARU_POINT.longitude,
  phone: null,
  instagramHandle: 'haru_cafe',
};

function ref(over: Partial<PlaceRefLike>): PlaceRefLike {
  return {
    name: null,
    roadAddress: null,
    latitude: null,
    longitude: null,
    phone: null,
    mentionedHandles: [],
    ...over,
  };
}

type Anchor = 'RAMEN' | 'HARU';
type Case = {
  id: string;
  anchor: Anchor;
  ref: PlaceRefLike;
  result: 'AUTO' | 'CONFIRM' | 'NONE';
  // undefined면 점수는 비교하지 않는다(설계 6.4의 "—" 줄: 점수 전에 끝난 줄).
  score?: number;
};

// 설계 6.4 표. #1·#2는 ID 단계라 Task 4(서비스)에서 시험한다.
const CASES: Case[] = [
  {
    id: '3',
    anchor: 'RAMEN',
    ref: ref({
      name: '한그릇 라멘 성수점',
      roadAddress: '서울 성동구 성수이로 100',
      ...northOf(RAMEN_POINT, 30),
    }),
    result: 'AUTO',
    score: 100,
  },
  {
    id: '4',
    anchor: 'RAMEN',
    ref: ref({ name: '한그릇라멘 성수', ...northOf(RAMEN_POINT, 40) }),
    result: 'CONFIRM',
    score: 55,
  },
  {
    id: '5',
    anchor: 'RAMEN',
    ref: ref({ name: '한그릇 라멘 합정점', ...northOf(RAMEN_POINT, 30) }),
    result: 'NONE',
  },
  {
    id: '6',
    anchor: 'RAMEN',
    ref: ref({ name: '한그릇 라멘', roadAddress: '성수이로 100' }),
    result: 'CONFIRM',
    score: 60,
  },
  {
    id: '7',
    anchor: 'RAMEN',
    ref: ref({
      name: '한그릇 라멘',
      phone: '0212345678',
      roadAddress: '성수이로 100',
    }),
    result: 'AUTO',
    score: 85,
  },
  {
    id: '7a',
    anchor: 'RAMEN',
    ref: ref({
      name: '한그릇 라멘',
      phone: '0212345678',
      roadAddress: '성수이로 120',
    }),
    result: 'NONE',
  },
  {
    id: '8',
    anchor: 'RAMEN',
    ref: ref({
      name: '한그릇 라멘 성수점',
      mentionedHandles: ['hangreut_ramen'],
    }),
    result: 'NONE',
  },
  {
    id: '9',
    anchor: 'RAMEN',
    ref: ref({
      name: '달빛 이자카야',
      roadAddress: '성수이로 100',
      ...northOf(RAMEN_POINT, 20),
    }),
    result: 'NONE',
  },
  {
    id: '10',
    anchor: 'RAMEN',
    ref: ref({ name: '한그릇 라멘 성수점', ...northOf(RAMEN_POINT, 450) }),
    result: 'NONE',
  },
  {
    id: '11',
    anchor: 'RAMEN',
    ref: ref({
      name: '한그릇 라멘 성수점',
      phone: '05071234567',
      ...northOf(RAMEN_POINT, 80),
    }),
    result: 'CONFIRM',
    score: 55,
  },
  {
    id: '12',
    anchor: 'HARU',
    ref: ref({ name: '하루카페', roadAddress: '서울숲2길 10' }),
    result: 'CONFIRM',
    score: 60,
  },
  {
    id: '13',
    anchor: 'HARU',
    ref: ref({
      name: '하루 카페(서울숲)',
      roadAddress: '서울숲2길 10',
      ...northOf(HARU_POINT, 20),
    }),
    result: 'AUTO',
    score: 100,
  },
  {
    id: '14',
    anchor: 'HARU',
    ref: ref({ name: '하루 카페', roadAddress: '아차산로 33' }),
    result: 'NONE',
    score: 0,
  },
  {
    id: '15',
    anchor: 'HARU',
    ref: ref({ name: '하루 카페', mentionedHandles: ['haru_cafe'] }),
    result: 'CONFIRM',
    score: 50,
  },
];

const ANCHORS: Record<Anchor, PlaceAnchor> = { RAMEN, HARU };
const CTX = { sameNameStoreExists: false };

describe('scorePlace', () => {
  it.each(CASES)('decides case $id', (c) => {
    const decision = scorePlace(ANCHORS[c.anchor], c.ref, CTX);
    expect(decision.result).toBe(c.result);
    if (c.score !== undefined) expect(decision.score).toBe(c.score);
  });

  it('never auto-links without coordinates within 100m or the same road address', () => {
    // 이름 30 + 전화 25 + 언급 20 = 75 → 위치 근거가 없으니 확인 카드까지만.
    const anchor = { ...HARU, phone: '0212345678' };
    const noRoad = scorePlace(
      anchor,
      ref({
        name: '하루 카페',
        phone: '0212345678',
        mentionedHandles: ['haru_cafe'],
      }),
      CTX,
    );
    expect(noRoad.score).toBe(75);
    expect(noRoad.result).toBe('CONFIRM');

    // 도로만 같음(+5)과 100m 넘는 좌표(0점)를 더해도 위치 근거가 아니라서 80점이어도 CONFIRM이다.
    const roadOnly = scorePlace(
      anchor,
      ref({
        name: '하루 카페',
        phone: '0212345678',
        mentionedHandles: ['haru_cafe'],
        roadAddress: '서울숲2길 12',
        ...northOf(HARU_POINT, 250),
      }),
      CTX,
    );
    expect(roadOnly.score).toBe(80);
    expect(roadOnly.result).toBe('CONFIRM');
  });

  it('auto-links at exactly 80 when the coordinate is within 100m', () => {
    // 이름 30 + 좌표(100m 이하) 25 + 전화 25 = 80
    const anchor = { ...HARU, phone: '0212345678' };
    const decision = scorePlace(
      anchor,
      ref({
        name: '하루 카페',
        phone: '0212345678',
        ...northOf(HARU_POINT, 90),
      }),
      CTX,
    );
    expect(decision.score).toBe(80);
    expect(decision.result).toBe('AUTO');
  });

  it('rejects a different branch even when everything else matches', () => {
    const decision = scorePlace(
      RAMEN,
      ref({
        name: '한그릇 라멘 합정점',
        phone: '0212345678',
        roadAddress: '서울 성동구 성수이로 100',
        mentionedHandles: ['hangreut_ramen'],
        ...northOf(RAMEN_POINT, 5),
      }),
      CTX,
    );
    expect(decision.result).toBe('NONE');
    expect(decision.score).toBeNull();
    expect(decision.signals.franchise).toBe(true);
  });

  it('treats a same-name public store as a franchise even without a branch label', () => {
    const noLocation = scorePlace(
      HARU,
      ref({ name: '하루 카페', mentionedHandles: ['haru_cafe'] }),
      { sameNameStoreExists: true },
    );
    expect(noLocation.result).toBe('NONE');
    expect(noLocation.signals.franchise).toBe(true);

    // 같은 상황이라도 도로명 주소가 같으면 위치가 맞아 판정을 계속한다.
    const withRoad = scorePlace(
      HARU,
      ref({ name: '하루 카페', roadAddress: '서울숲2길 10' }),
      { sameNameStoreExists: true },
    );
    expect(withRoad.result).toBe('CONFIRM');
  });

  it('does not treat a road-only match as a location in a franchise situation', () => {
    const decision = scorePlace(
      HARU,
      ref({ name: '하루 카페', roadAddress: '서울숲2길 12' }),
      { sameNameStoreExists: true },
    );
    expect(decision.result).toBe('NONE');
  });

  it('does not lower the score when only the phone number differs', () => {
    const decision = scorePlace(
      RAMEN,
      ref({
        name: '한그릇 라멘 성수점',
        phone: '05071234567',
        ...northOf(RAMEN_POINT, 80),
      }),
      CTX,
    );
    expect(decision.score).toBe(55);
    expect(decision.signals.phone).toBe('NONE');
  });

  it('rejects a different name unless the phone number is the same', () => {
    const base = ref({
      name: '달빛 이자카야',
      roadAddress: '서울숲2길 10',
      ...northOf(HARU_POINT, 10),
    });
    expect(scorePlace(HARU, base, CTX).result).toBe('NONE');
    // 전화가 같으면 이름이 달라도 거부하지 않는다(전화 25 + 좌표 40 + 도로명 30 = 95).
    const haruWithPhone = { ...HARU, phone: '0212345678' };
    const same = scorePlace(
      haruWithPhone,
      { ...base, phone: '0212345678' },
      CTX,
    );
    expect(same.score).toBe(95);
    expect(same.result).toBe('AUTO');
  });

  it('rejects beyond 300m but still scores at exactly 300m or less', () => {
    const near = scorePlace(
      HARU,
      ref({ name: '하루 카페', ...northOf(HARU_POINT, 299) }),
      CTX,
    );
    expect(near.result).toBe('NONE'); // 이름 30 + 좌표 0 = 30 < 50
    expect(near.score).toBe(30);
    const far = scorePlace(
      HARU,
      ref({
        name: '하루 카페',
        roadAddress: '서울숲2길 10',
        mentionedHandles: ['haru_cafe'],
        ...northOf(HARU_POINT, 301),
      }),
      CTX,
    );
    expect(far.result).toBe('NONE');
    expect(far.score).toBeNull();
  });

  it('clamps the total between 0 and 100', () => {
    const high = scorePlace(
      { ...HARU, phone: '0212345678' },
      ref({
        name: '하루 카페',
        phone: '0212345678',
        roadAddress: '서울숲2길 10',
        mentionedHandles: ['haru_cafe'],
        ...northOf(HARU_POINT, 10),
      }),
      CTX,
    );
    expect(high.score).toBe(100);
    expect(high.result).toBe('AUTO');

    // 이름 다름(0) + 전화 같음 25 + 도로 어긋남 -30 = -5 → 0
    const low = scorePlace(
      { ...HARU, phone: '0212345678' },
      ref({
        name: '달빛 이자카야',
        phone: '0212345678',
        roadAddress: '아차산로 33',
      }),
      CTX,
    );
    expect(low.score).toBe(0);
    expect(low.result).toBe('NONE');
  });

  it('always fills the signals, even when the decision is a rejection', () => {
    const decision = scorePlace(
      RAMEN,
      ref({
        name: '한그릇 라멘 합정점',
        roadAddress: '성수이로 120',
        ...northOf(RAMEN_POINT, 450),
      }),
      CTX,
    );
    expect(decision.result).toBe('NONE');
    expect(decision.signals).toMatchObject({
      refName: '한그릇 라멘 합정점',
      refAddress: '성수이로 120',
      name: 'SAME',
      road: 'ROAD_ONLY',
      phone: 'NONE',
      handle: false,
      franchise: true,
      rulesVersion: 1,
    });
    expect(decision.signals.distanceM).toBeCloseTo(450, 0);
  });

  it('reports a missing reference name as a different name', () => {
    const decision = scorePlace(
      HARU,
      ref({ roadAddress: '서울숲2길 10' }),
      CTX,
    );
    expect(decision.signals.name).toBe('DIFFERENT');
    expect(decision.signals.refName).toBeNull();
    expect(decision.result).toBe('NONE');
  });
});
