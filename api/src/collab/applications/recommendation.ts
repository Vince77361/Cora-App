import type { IndustryCategory } from '@prisma/client';
import { RECOMMEND_POLICY } from '../../core/common/collaboration-policy';
import { INDUSTRY_LABELS } from '../../core/common/industry';

// "주로 만드는 콘텐츠"(자유 글)가 가게의 업종 분류와 맞는지 보는 낱말 표. 글에 낱말이 하나라도 들어 있으면 맞는 것으로 본다.
// 크리에이터의 "받고 싶은 분야"는 4번 계획이 만들면 이 판정에 더한다.
export const INDUSTRY_KEYWORDS: Record<IndustryCategory, string[]> = {
  FOOD_CAFE: [
    '맛집',
    '카페',
    '식당',
    '음식',
    '먹',
    '라멘',
    '디저트',
    '커피',
    '베이커리',
    '빵',
  ],
  BEAUTY: ['뷰티', '미용', '화장', '메이크업', '스킨케어', '헤어', '네일'],
  FASHION: ['패션', '옷', '룩북', '코디', '의류'],
  ACCESSORY: ['액세서리', '주얼리', '악세사리', '반지', '귀걸이'],
  LIVING: ['리빙', '인테리어', '소품', '집꾸미기'],
  GROCERY: ['식품', '푸드', '간식', '요리', '레시피'],
  DIGITAL: ['전자', '디지털', '가전', '테크'],
  HEALTH: ['건강', '운동', '헬스', '필라테스', '요가'],
  OTHER: [],
  ALCOHOL: ['주류', '술', '와인', '맥주', '위스키'],
  GAMBLING: [],
  LOAN: [],
  DIET_SUPPLEMENT: ['다이어트', '영양제'],
};

// 점수 입력. 팔로워 수 칸이 없다: 팔로워는 점수에 넣지 않는다(설계 G2).
export interface ApplicantFacts {
  regionSido: string | null;
  regionSigungu: string | null;
  // 전국이면 시·도·구·군이 null이다. 같은 시·도로 점수를 받고 "같은 동네"는 아니다.
  nationwide: boolean;
  contentFocus: string | null;
  hasPitch: boolean;
  finishedCount: number;
}

export interface StoreFacts {
  regionSido: string | null;
  regionSigungu: string | null;
  industry: IndustryCategory;
}

export interface Candidate extends ApplicantFacts {
  id: string;
  createdAt: Date;
}

// 지원자가 없을 때 쓰는 전체 크리에이터 풀의 한 명. hasPitch는 대표 게시물 1번의 한 줄이 있는지다.
export interface AllPoolCandidate extends ApplicantFacts {
  id: string;
  joinedAt: Date;
}

function sameDistrict(a: ApplicantFacts, store: StoreFacts): boolean {
  return (
    store.regionSido !== null &&
    store.regionSigungu !== null &&
    a.regionSido === store.regionSido &&
    a.regionSigungu === store.regionSigungu
  );
}

function sameProvince(a: ApplicantFacts, store: StoreFacts): boolean {
  if (store.regionSido === null) return false;
  return a.nationwide || a.regionSido === store.regionSido;
}

function industryMatches(a: ApplicantFacts, store: StoreFacts): boolean {
  const focus = a.contentFocus?.trim();
  if (!focus) return false;
  return INDUSTRY_KEYWORDS[store.industry].some((word) => focus.includes(word));
}

// 같은 구·군 3, 같은 시·도 1(구·군이 같으면 3만), 분야 맞음 2, 한 줄 1, 마친 협업 건당 1(최대 2).
export function scoreApplicant(a: ApplicantFacts, store: StoreFacts): number {
  let score = 0;
  if (sameDistrict(a, store)) score += RECOMMEND_POLICY.sameSigungu;
  else if (sameProvince(a, store)) score += RECOMMEND_POLICY.sameSido;
  if (industryMatches(a, store)) score += RECOMMEND_POLICY.industryMatch;
  if (a.hasPitch) score += RECOMMEND_POLICY.hasPitch;
  score += Math.min(
    Math.max(a.finishedCount, 0) * RECOMMEND_POLICY.perFinished,
    RECOMMEND_POLICY.finishedMax,
  );
  return score;
}

// 점수에 쓴 사실로 만들 수 있는 조각만 말한다. 같은 시·도와 한 줄은 화면에 따로 보이는 사실이라 이유 글에 넣지 않는다.
export function reasonsFor(a: ApplicantFacts, store: StoreFacts): string[] {
  const reasons: string[] = [];
  if (sameDistrict(a, store)) reasons.push('같은 동네예요');
  if (industryMatches(a, store)) {
    reasons.push(`${INDUSTRY_LABELS[store.industry]} 콘텐츠를 만들어요`);
  }
  if (a.finishedCount > 0) {
    reasons.push(`지난 협업을 ${a.finishedCount}번 마쳤어요`);
  }
  return reasons;
}

// 점수 높은 순, 같으면 먼저 지원한 순(그래도 같으면 id 순으로 결과를 고정한다).
// 옛 "추천에서 넘김" 표시는 보지 않는다: 한 장씩 보던 화면이 없어졌다(계획 Ruling 5).
export function pickRecommended<T extends Candidate>(
  applicants: T[],
  store: StoreFacts,
  limit: number = RECOMMEND_POLICY.picks,
): T[] {
  return applicants
    .map((a) => ({ a, score: scoreApplicant(a, store) }))
    .sort(
      (x, y) =>
        y.score - x.score ||
        x.a.createdAt.getTime() - y.a.createdAt.getTime() ||
        x.a.id.localeCompare(y.a.id),
    )
    .slice(0, limit)
    .map(({ a }) => a);
}

// 지원자가 없을 때: 같은 점수 식으로 전체 풀을 줄 세운다. 같으면 최근 가입순, 그래도 같으면 id 순.
// 날짜·시드 없이 정렬이 결정적이라 같은 날 같은 가게는 같은 결과다.
export function pickFromAllCreators<T extends AllPoolCandidate>(
  pool: T[],
  store: StoreFacts,
  limit: number = RECOMMEND_POLICY.picks,
): T[] {
  return pool
    .map((a) => ({ a, score: scoreApplicant(a, store) }))
    .sort(
      (x, y) =>
        y.score - x.score ||
        y.a.joinedAt.getTime() - x.a.joinedAt.getTime() ||
        x.a.id.localeCompare(y.a.id),
    )
    .slice(0, limit)
    .map(({ a }) => a);
}
