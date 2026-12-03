import {
  compareNames,
  compareRoads,
  distanceM,
  mentionsHandle,
  nameCore,
  phoneDigits,
  type LatLng,
  type NameMatch,
  type RoadMatch,
} from './place-normalize';

// 가게 하나의 기준 정보(설계 4.5).
export type PlaceAnchor = {
  storeId: string;
  name: string;
  roadAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  instagramHandle: string | null;
};

// 글에서 뽑은 장소 정보. core/integrations의 PlaceRef(Task 3)와 호환되는 모양이다.
export type PlaceRefLike = {
  name: string | null;
  roadAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  mentionedHandles: string[];
};

// 판정의 근거. 거부로 끝나도 늘 채운다(확인 카드 문구, 로그, 기준값 조정에 쓴다).
export type PlaceSignals = {
  refName: string | null;
  refAddress: string | null;
  distanceM: number | null;
  name: NameMatch;
  road: RoadMatch;
  phone: 'SAME' | 'NONE';
  handle: boolean;
  franchise: boolean;
  rulesVersion: 1;
};

export type PlaceDecision = {
  result: 'AUTO' | 'CONFIRM' | 'NONE';
  // 거부 조건으로 끝나면 점수를 매기지 않아 null이다.
  score: number | null;
  signals: PlaceSignals;
};

// 기준값(설계 6.1·6.2, P6). 바꾸면 rulesVersion을 올린다.
const REJECT_BEYOND_M = 300;
const LOCATION_PROOF_M = 100;
const AUTO_MIN_SCORE = 80;
const CONFIRM_MIN_SCORE = 50;

function coordinateScore(distance: number | null): number {
  if (distance === null) return 0;
  if (distance <= 50) return 40;
  if (distance <= LOCATION_PROOF_M) return 25;
  return 0;
}

const NAME_SCORE: Record<NameMatch, number> = {
  SAME: 30,
  SIMILAR: 15,
  DIFFERENT: 0,
};
const ROAD_SCORE: Record<RoadMatch, number> = {
  SAME: 30,
  ROAD_ONLY: 5,
  CONFLICT: -30,
  UNKNOWN: 0,
};

function pointOf(latitude: number | null, longitude: number | null) {
  return latitude === null || longitude === null
    ? null
    : ({ latitude, longitude } satisfies LatLng);
}

// ID 단계(이미 연결된 ID, 다른 가게 ID, 거절된 ID)는 서비스가 먼저 처리하므로 여기서는 다루지 않는다.
export function scorePlace(
  anchor: PlaceAnchor,
  ref: PlaceRefLike,
  ctx: { sameNameStoreExists: boolean },
): PlaceDecision {
  const distance = distanceM(
    pointOf(anchor.latitude, anchor.longitude),
    pointOf(ref.latitude, ref.longitude),
  );
  const name: NameMatch =
    ref.name === null ? 'DIFFERENT' : compareNames(anchor.name, ref.name);
  const road = compareRoads(anchor.roadAddress, ref.roadAddress);
  const anchorPhone = phoneDigits(anchor.phone);
  const refPhone = phoneDigits(ref.phone);
  const phone =
    anchorPhone !== null && anchorPhone === refPhone ? 'SAME' : 'NONE';
  const handle = mentionsHandle(anchor.instagramHandle, ref.mentionedHandles);

  const anchorBranch = nameCore(anchor.name).branch;
  const refBranch = ref.name === null ? null : nameCore(ref.name).branch;
  const franchise =
    anchorBranch !== null || refBranch !== null || ctx.sameNameStoreExists;

  const signals: PlaceSignals = {
    refName: ref.name,
    refAddress: ref.roadAddress,
    distanceM: distance,
    name,
    road,
    phone,
    handle,
    franchise,
    rulesVersion: 1,
  };
  const reject: PlaceDecision = { result: 'NONE', score: null, signals };

  // 위치 근거: 좌표 100m 이하이거나 도로명과 건물번호가 모두 같다. 자동 연결과 프랜차이즈 판정이 함께 쓴다.
  const locationProof =
    (distance !== null && distance <= LOCATION_PROOF_M) || road === 'SAME';

  // 거부 조건. 점수가 아무리 높아도 뒤집지 못한다.
  if (distance !== null && distance > REJECT_BEYOND_M) return reject;
  if (franchise) {
    // 양쪽 지점 라벨이 모두 있고 다르면 다른 지점이다.
    if (
      anchorBranch !== null &&
      refBranch !== null &&
      anchorBranch !== refBranch
    )
      return reject;
    // 같은 이름의 다른 지점일 수 있으니 위치가 맞을 때만 계속한다. 카드도 띄우지 않는다.
    if (!locationProof) return reject;
  }
  // 이름이 다른데 주소만 같은 글은 같은 건물의 다른 가게일 때가 많다. 전화가 같아야 이름 차이를 눌러 준다.
  if (name === 'DIFFERENT' && phone !== 'SAME') return reject;

  const raw =
    coordinateScore(distance) +
    NAME_SCORE[name] +
    ROAD_SCORE[road] +
    (phone === 'SAME' ? 25 : 0) +
    (handle ? 20 : 0);
  const score = Math.max(0, Math.min(100, raw));

  // 80점 이상이어도 위치 근거가 없으면 사람에게 묻는다. 잘못 붙는 것이 못 붙는 것보다 나쁘다.
  if (score >= AUTO_MIN_SCORE && locationProof)
    return { result: 'AUTO', score, signals };
  if (score >= CONFIRM_MIN_SCORE) return { result: 'CONFIRM', score, signals };
  return { result: 'NONE', score, signals };
}
