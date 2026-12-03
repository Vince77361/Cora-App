import type { IndustryCategory } from '@prisma/client';
import { phoneDigits } from '../../common/phone-digits';
import { SIDO_LIST } from '../../common/regions';
import { placeKeyOf } from './place-key';
import type { PlaceCandidate } from './place-search.port';

// 네이버 지역 검색 응답 항목. 값은 모두 문자열로 온다(없으면 빈 문자열).
export type NaverLocalItem = {
  title: string;
  link: string;
  category: string;
  description: string;
  telephone: string;
  address: string;
  roadAddress: string;
  mapx: string;
  mapy: string;
};

const NAME_MAX = 30;
const CATEGORY_MAX = 20;
const NEIGHBORHOOD_MAX = 50;
// 지점 라벨(이름 끝 마디)의 상한. 넘으면 자르지 않고 라벨을 비운다(자르면 앱의 꼬리 떼기가 어긋난다).
const BRANCH_LABEL_MAX = 12;
// 정상 제목은 짧다. 이상하게 긴 응답에서 태그 정규식이 오래 도는 것을 막으려고 먼저 자른다.
const TITLE_RAW_MAX = 1000;
const ADDRESS_MAX = 100;
const MAP_LINK_MAX = 500;
const MAP_SEARCH_URL = 'https://map.naver.com/p/search/';

// 네이버는 "서울", "경기"처럼 줄여 쓰기도 한다. 목록의 정식 이름으로 바꾼다.
// 강원도·전라북도는 옛 이름이 아직 섞여 올 수 있어 같이 둔다.
export const SIDO_ABBREVIATIONS: Record<string, string> = {
  서울: '서울특별시',
  부산: '부산광역시',
  대구: '대구광역시',
  인천: '인천광역시',
  광주: '광주광역시',
  대전: '대전광역시',
  울산: '울산광역시',
  세종: '세종특별자치시',
  경기: '경기도',
  강원: '강원특별자치도',
  강원도: '강원특별자치도',
  충북: '충청북도',
  충남: '충청남도',
  전북: '전북특별자치도',
  전라북도: '전북특별자치도',
  전남: '전라남도',
  경북: '경상북도',
  경남: '경상남도',
  제주: '제주특별자치도',
};

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
};

// 외부 응답이라 문자열이 아닐 수도 있다고 보고 빈 문자열로 바꾼다.
function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

// 공백을 하나로 모으고 제어문자를 지운다. NUL(\u0000)이 섞이면 Postgres 저장에서 터지기 때문이다.
function collapseSpaces(value: string): string {
  return (
    value
      .replace(/\s+/g, ' ')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
  );
}

// 제목의 태그(<b>)를 지우고 기본 글자 엔티티를 푼다. 한 번에 바꿔서 "&amp;lt;"가 "<"까지 풀리지 않게 한다.
export function stripTitle(title: string): string {
  const withoutTags = title.slice(0, TITLE_RAW_MAX).replace(/<[^>]*>/g, '');
  const decoded = withoutTags.replace(
    /&(?:amp|lt|gt|quot|#39|apos);/g,
    (entity) => ENTITIES[entity] ?? entity,
  );
  return collapseSpaces(decoded).slice(0, NAME_MAX).trimEnd();
}

// "음식점>일식>라멘" → "라멘". 비면 null.
export function displayCategory(category: string): string | null {
  const last = collapseSpaces(category.split('>').pop() ?? '');
  return last === '' ? null : last.slice(0, CATEGORY_MAX).trimEnd();
}

const INDUSTRY_RULES: readonly (readonly [
  IndustryCategory,
  readonly string[],
])[] = [
  [
    'ALCOHOL',
    [
      '술집',
      '주점',
      '호프',
      '포차',
      '와인바',
      '이자카야',
      '양조',
      '맥주',
      '칵테일',
      'bar',
    ],
  ],
  [
    'FOOD_CAFE',
    [
      '음식점',
      '한식',
      '중식',
      '일식',
      '양식',
      '분식',
      '카페',
      '디저트',
      '베이커리',
      '제과',
      '커피',
      '패스트푸드',
      '치킨',
      '피자',
      '고기',
      '해물',
    ],
  ],
  ['BEAUTY', ['미용', '헤어', '네일', '피부', '뷰티', '속눈썹', '왁싱']],
  ['FASHION', ['의류', '패션', '신발', '가방']],
  ['ACCESSORY', ['주얼리', '액세서리', '시계']],
  ['LIVING', ['인테리어', '소품', '가구', '생활용품', '꽃', '화원']],
  ['GROCERY', ['식품', '마트', '정육', '과일', '반찬']],
  ['DIGITAL', ['휴대폰', '컴퓨터', '전자']],
  ['HEALTH', ['헬스', '요가', '필라테스', '체육', '병원', '의원', '한의원']],
];

function squash(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

// 설계 4.3 표: 위에서 처음 맞는 줄. 빈 카테고리는 추측하지 않고 null, 표에 없으면 OTHER.
// 술집 줄이 음식점 줄보다 먼저라 "음식점>이자카야"는 ALCOHOL이다(민감 업종은 놓치지 않는 쪽으로).
export function industryOf(category: string): IndustryCategory | null {
  const text = squash(category);
  if (text === '') return null;
  // "바"는 한 글자라 "바베큐"까지 맞으므로 마디 전체가 "바"일 때만 술집으로 본다.
  const segments = category.split(/[>,]/).map(squash);
  for (const [industry, keywords] of INDUSTRY_RULES) {
    if (keywords.some((keyword) => text.includes(keyword))) return industry;
    if (industry === 'ALCOHOL' && segments.includes('바')) return industry;
  }
  return 'OTHER';
}

const NUMBER_PATTERN = /^-?\d+(\.\d+)?$/;

function toDegrees(raw: string): number {
  const value = raw.trim();
  if (!NUMBER_PATTERN.test(value)) return NaN;
  // 소수점이 없으면 도(度)에 10^7을 곱한 정수 표현으로 본다.
  return value.includes('.') ? parseFloat(value) : parseInt(value, 10) / 1e7;
}

// mapx=경도, mapy=위도. 한국 범위를 벗어나거나 읽지 못하면 틀린 좌표를 저장하느니 둘 다 비운다.
export function parseCoordinate(
  mapx: string,
  mapy: string,
): { latitude: number | null; longitude: number | null } {
  const longitude = toDegrees(mapx);
  const latitude = toDegrees(mapy);
  const valid =
    latitude >= 33 && latitude <= 39 && longitude >= 124 && longitude <= 132;
  return valid ? { latitude, longitude } : { latitude: null, longitude: null };
}

export type SplitAddress = {
  regionSido: string | null;
  regionSigungu: string | null;
  neighborhood: string | null;
};

// 지번 주소를 시·도, 시·군·구, 동네로 쪼갠다. 못 가르는 칸만 null이다.
export function splitAddress(address: string): SplitAddress {
  const tokens = collapseSpaces(address).split(' ').filter(Boolean);
  const first = tokens[0] ?? '';
  const sido = (SIDO_LIST as readonly string[]).includes(first)
    ? first
    : (SIDO_ABBREVIATIONS[first] ?? null);

  let sigungu: string | null = null;
  let next = 1;
  const second = tokens[1] ?? '';
  const third = tokens[2] ?? '';
  if (second.endsWith('시') && third.endsWith('구')) {
    // 경기도 성남시 분당구처럼 시 아래 구가 있으면 둘을 합쳐 하나의 구·군으로 본다.
    sigungu = `${second} ${third}`;
    next = 3;
  } else if (/[시군구]$/.test(second)) {
    sigungu = second;
    next = 2;
  }

  // 도로명 주소의 "(성수동2가)"처럼 괄호나 쉼표가 붙은 토큰도 읽도록 앞뒤 기호를 벗겨 비교한다.
  const found =
    tokens
      .slice(next)
      .map((token) => token.replace(/^[(,]+|[),]+$/g, ''))
      .find((token) => /^.+[읍면동가리]$/.test(token)) ?? null;
  // 가게 정보의 동네 칸(최대 50자)에 그대로 들어가야 하므로 같은 길이로 자른다.
  const neighborhood =
    found === null ? null : found.slice(0, NEIGHBORHOOD_MAX).trimEnd();
  return { regionSido: sido, regionSigungu: sigungu, neighborhood };
}

// 제목이 두 마디 이상이고 마지막 마디가 "점"으로 끝나면 그 마디가 지점 이름이다("한그릇 라멘 성수점" → "성수점").
// 사용자가 친 검색어와는 상관없다: 일부만 쳐도 라벨이 틀어지지 않고, 앱이 이름 끝에서 떼는 꼬리와 항상 같다.
// 12자를 넘으면 자르지 않고 null이다. 잘린 라벨은 이름 끝과 달라져 앱이 꼬리를 못 뗀다.
export function branchLabelOf(title: string): string | null {
  const words = collapseSpaces(title).split(' ');
  if (words.length < 2) return null;
  const last = words[words.length - 1];
  return last.endsWith('점') && last.length <= BRANCH_LABEL_MAX ? last : null;
}

// 네이버 지도 검색 주소. 기존 출처 링크 검사(NAVER_MAP)를 통과하는 주소만 만든다.
export function mapLinkOf(name: string, area: string | null): string {
  const withArea = `${MAP_SEARCH_URL}${encodeURIComponent(
    (area ? `${area} ` : '') + name,
  )}`;
  if (withArea.length <= MAP_LINK_MAX) return withArea;
  return `${MAP_SEARCH_URL}${encodeURIComponent(name)}`.slice(0, MAP_LINK_MAX);
}

// 이름이나 주소를 못 얻으면 쓸 수 없는 후보라 null이다. 항목 자체가 객체가 아니어도(null, 숫자, 문자열) 죽지 않고 null이다.
export function toCandidate(
  item: NaverLocalItem | null | undefined,
): PlaceCandidate | null {
  if (typeof item !== 'object' || item === null) return null;
  const name = stripTitle(str(item.title));
  const jibun = collapseSpaces(str(item.address));
  const road = collapseSpaces(str(item.roadAddress));
  const address = (road !== '' ? road : jibun).slice(0, ADDRESS_MAX).trimEnd();
  if (name === '' || address === '') return null;

  const rawCategory = str(item.category);
  const region = splitAddress(jibun !== '' ? jibun : road);
  const { latitude, longitude } = parseCoordinate(
    str(item.mapx),
    str(item.mapy),
  );
  return {
    placeKey: placeKeyOf(name, address),
    name,
    category: displayCategory(rawCategory),
    industry: industryOf(rawCategory),
    address,
    neighborhood: region.neighborhood,
    regionSido: region.regionSido,
    regionSigungu: region.regionSigungu,
    branchLabel: branchLabelOf(name),
    latitude,
    longitude,
    // 정규화 규칙은 phoneDigits 한 곳에만 둔다(게시글 판정과 같은 비교가 되어야 한다).
    telephone: phoneDigits(str(item.telephone)),
    mapLink: mapLinkOf(name, region.neighborhood),
  };
}
