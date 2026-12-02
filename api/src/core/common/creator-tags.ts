import type { IndustryCategory } from '@prisma/client';
import { AppError } from './errors/app-error';
import { INDUSTRY_LABELS } from './industry';

// 크리에이터의 꼬리표. 카드·미리 보기·공개 프로필이 같은 함수로 만들고, 프로필 수정(PATCH /creators/me)이 같은 검증을 쓴다.

export const MAX_CUSTOM_TAGS = 3;
const TAG_PATTERN = /^[가-힣A-Za-z0-9_]{1,12}$/;

// 입력한 자유 꼬리표를 저장할 모양으로 다듬는다. 앞의 #과 앞뒤 공백을 떼고, 빈 것과 같은 말은 앞의 것만 남긴다.
// 개수는 다듬은 뒤에 센다: 빈 칸이나 겹친 말 때문에 한도를 넘었다고 막히지 않게 한다.
export function normalizeTags(input: string[]): string[] {
  const tags: string[] = [];
  for (const raw of input) {
    const tag = raw.trim().replace(/^#+/, '').trim();
    if (tag === '' || tags.includes(tag)) continue;
    if (!TAG_PATTERN.test(tag)) {
      throw new AppError(
        'VALIDATION_FAILED',
        '꼬리표는 한글, 영문, 숫자, _만 12자까지 쓸 수 있어요.',
      );
    }
    tags.push(tag);
  }
  if (tags.length > MAX_CUSTOM_TAGS) {
    throw new AppError(
      'VALIDATION_FAILED',
      `꼬리표는 ${MAX_CUSTOM_TAGS}개까지 달 수 있어요.`,
    );
  }
  return tags;
}

interface PrincipleSource {
  faceOk: boolean;
  scriptOk: boolean;
  honestReview: boolean;
  fields: IndustryCategory[];
}

// 협업 원칙에서 저절로 생기는 꼬리표. 분야의 첫 이름은 "·" 앞만 쓴다(캔버스의 짧은 분야 이름).
export function principleTags(p: PrincipleSource): string[] {
  const tags: string[] = [];
  const field = p.fields[0];
  if (field !== undefined) tags.push(INDUSTRY_LABELS[field].split('·')[0]);
  if (!p.faceOk) tags.push('얼굴출연없음');
  if (!p.scriptOk) tags.push('대본낭독없음');
  if (p.honestReview) tags.push('솔직후기');
  return tags;
}

// 카드에 나가는 꼬리표: 자유 꼬리표가 앞, 원칙 꼬리표가 뒤. 같은 말은 자유 쪽 자리에 한 번만 둔다.
// 협업 원칙을 아직 안 정했으면(null) 자유 꼬리표만 나간다.
export function creatorTags(
  custom: string[],
  p: PrincipleSource | null,
): string[] {
  const principle = p ? principleTags(p) : [];
  return [...custom, ...principle.filter((tag) => !custom.includes(tag))];
}
