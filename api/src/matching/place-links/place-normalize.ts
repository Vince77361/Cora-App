import { phoneDigits } from '../../core/common/phone-digits';
import { SIDO_ABBREVIATIONS } from '../../core/integrations/place-search/naver-place.mapper';

// 게시글이 가리키는 장소와 광고주 가게를 맞출 때 쓰는 정규화 함수 모음(설계 5장). 모두 순수 함수다.
export { phoneDigits };

export type LatLng = { latitude: number; longitude: number };
export type NameMatch = 'SAME' | 'SIMILAR' | 'DIFFERENT';
export type RoadMatch = 'SAME' | 'ROAD_ONLY' | 'CONFLICT' | 'UNKNOWN';

// ---- 이름 (5.2) ----

// 지점 라벨의 상한. 기존 branchLabelOf와 같은 값이다.
const BRANCH_LABEL_MAX = 12;
// 짧은 쪽이 이 길이 미만이면 "라멘"처럼 흔한 말이 통째로 들어간 것뿐이라 비슷하다고 보지 않는다.
const SIMILAR_MIN_LENGTH = 3;
// 업종 낱말(P16): "하루 서점"의 "서점"은 지점이 아니라 가게 이름의 일부다.
// 기존 branchLabelOf(N1 지점 고르기)는 앱이 이름 끝에서 떼는 꼬리와 맞춰야 해서 바꾸지 않고, 이 목록은 여기에만 둔다.
const TRADE_WORDS: ReadonlySet<string> = new Set([
  '서점',
  '상점',
  '매점',
  '주점',
  '음식점',
  '편의점',
  '백화점',
  '할인점',
  '전문점',
  '판매점',
  '대리점',
  '정육점',
  '제과점',
  '문구점',
  '잡화점',
]);

const BRACKETS = /\([^)]*\)|\[[^\]]*\]|\{[^}]*\}|【[^】]*】/g;
const NAME_SYMBOLS = /[\s·・.,'"&\-_/!~|]/g;

export function nameCore(name: string): {
  core: string;
  branch: string | null;
} {
  const base = name.normalize('NFC').toLowerCase().replace(BRACKETS, ' ');
  const words = base.split(/\s+/).filter(Boolean);
  let branch: string | null = null;
  // 한 마디짜리 이름("한그릇라멘성수점")은 "본점·역점" 같은 꼬리와 가게 이름의 "점"을 구별할 수 없어 떼지 않는다(P5).
  if (words.length >= 2) {
    const last = words[words.length - 1];
    if (
      last.endsWith('점') &&
      last.length <= BRANCH_LABEL_MAX &&
      !TRADE_WORDS.has(last)
    ) {
      branch = last;
      words.pop();
    }
  }
  return { core: words.join('').replace(NAME_SYMBOLS, ''), branch };
}

export function compareNames(a: string, b: string): NameMatch {
  const coreA = nameCore(a).core;
  const coreB = nameCore(b).core;
  if (coreA === '' || coreB === '') return 'DIFFERENT';
  if (coreA === coreB) return 'SAME';
  const [short, long] =
    coreA.length <= coreB.length ? [coreA, coreB] : [coreB, coreA];
  return short.length >= SIMILAR_MIN_LENGTH && long.includes(short)
    ? 'SIMILAR'
    : 'DIFFERENT';
}

// ---- 도로명 주소 (5.3) ----

const ROAD_PATTERN = /([가-힣A-Za-z0-9]+(?:로|길))\s*(\d+(?:-\d+)?)/;

export function roadKey(
  address: string,
): { road: string; building: string } | null {
  // 맨 앞 시·도 줄임말은 정식 이름으로 맞춘다. 마디 전체가 같을 때만 바꿔 "서울숲2길"의 "서울"은 건드리지 않는다.
  const text = address
    .normalize('NFC')
    .replace(BRACKETS, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => SIDO_ABBREVIATIONS[word] ?? word)
    .join(' ');
  const match = ROAD_PATTERN.exec(text);
  return match === null ? null : { road: match[1], building: match[2] };
}

export function compareRoads(a: string | null, b: string | null): RoadMatch {
  const keyA = a === null ? null : roadKey(a);
  const keyB = b === null ? null : roadKey(b);
  // 지번 주소처럼 도로명이 안 읽히면 같다고도 다르다고도 말할 수 없다.
  if (keyA === null || keyB === null) return 'UNKNOWN';
  if (keyA.road !== keyB.road) return 'CONFLICT';
  return keyA.building === keyB.building ? 'SAME' : 'ROAD_ONLY';
}

// ---- 좌표 거리 (5.1) ----

const EARTH_RADIUS_M = 6371000;

// 한국 범위 밖이거나 숫자가 아니면 없는 것으로 본다. parseCoordinate와 같은 기준이다.
function inKorea(point: LatLng): boolean {
  return (
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= 33 &&
    point.latitude <= 39 &&
    point.longitude >= 124 &&
    point.longitude <= 132
  );
}

export function distanceM(a: LatLng | null, b: LatLng | null): number | null {
  if (a === null || b === null || !inKorea(a) || !inKorea(b)) return null;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ---- 인스타 아이디 언급 (5.6) ----

function normalizeHandle(handle: string): string {
  return handle.trim().replace(/^@/, '').toLowerCase();
}

// 목록의 항목은 이미 뽑아 둔 아이디라서 통째로 같을 때만 맞다. 그래야 "haru"가 "haru_cafe"의 앞부분으로 맞지 않는다.
export function mentionsHandle(
  handle: string | null,
  refHandles: string[],
): boolean {
  if (handle === null) return false;
  const wanted = normalizeHandle(handle);
  if (wanted === '') return false;
  return refHandles.some((one) => normalizeHandle(one) === wanted);
}
