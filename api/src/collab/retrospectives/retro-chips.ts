import { RetroChip } from '@prisma/client';

export type RetroRole = 'CREATOR' | 'COMMISSIONER';

export interface RetroChips {
  good: RetroChip[];
  change: RetroChip[];
}

// 회고에서 고르는 항목. 크리에이터는 맡긴 쪽을 돌아보고, 맡기는 쪽(사장님·브랜드)은 크리에이터를 돌아본다.
// 항목 이름은 같아도 화면 글자는 앱이 정한다(사장님의 "브랜드 이해"는 "가게 이해").
const CHIPS: Record<RetroRole, RetroChips> = {
  CREATOR: {
    good: ['FREEDOM', 'FAST_FEEDBACK', 'ACCURATE_INFO', 'PAYMENT_PROMISE'],
    change: [
      'DELIVERY',
      'TRIAL_PERIOD',
      'REVISION_COUNT',
      'CREATOR_RESPONSE_SPEED',
    ],
  },
  COMMISSIONER: {
    good: ['QUALITY', 'ON_SCHEDULE', 'COMMUNICATION', 'UNDERSTANDING'],
    change: [
      'SCHEDULE',
      'REVISION_PROCESS',
      'COMMISSIONER_RESPONSE_SPEED',
      'TERMS',
    ],
  },
};

// 역할별로 고를 수 있는 항목. 돌려주는 배열을 고쳐도 원본이 바뀌지 않게 복사한다.
export function chipsFor(role: RetroRole): RetroChips {
  const chips = CHIPS[role];
  return { good: [...chips.good], change: [...chips.change] };
}

export type RetroChipCheck =
  { ok: true; good: RetroChip[]; change: RetroChip[] } | { ok: false };

// 고른 항목이 내 역할의 항목인지 본다. 같은 항목을 두 번 보내면 한 번으로 줄이고(순서는 처음 보낸 대로),
// 잘 맞았던 점에 바꾸고 싶은 점의 항목을 넣는 것처럼 칸이 다르면 거절한다.
export function checkChips(
  role: RetroRole,
  good: RetroChip[],
  change: RetroChip[],
): RetroChipCheck {
  const allowed = CHIPS[role];
  const unique = (list: RetroChip[]) => [...new Set(list)];
  const goodPoints = unique(good);
  const changePoints = unique(change);
  const inside = (list: RetroChip[], of: RetroChip[]) =>
    list.every((chip) => of.includes(chip));
  if (
    !inside(goodPoints, allowed.good) ||
    !inside(changePoints, allowed.change)
  ) {
    return { ok: false };
  }
  return { ok: true, good: goodPoints, change: changePoints };
}
