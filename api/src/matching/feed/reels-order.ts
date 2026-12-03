import type { IndustryCategory } from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';

// 릴스 피드의 순서·커서 규칙. 시각은 인자로 받는다(Clock은 서비스가 쥔다).
const DAY_MS = 24 * 60 * 60 * 1000;
// "새 콘텐츠"는 올린 지 7일 미만. 정확히 7일이면 새 콘텐츠가 아니다.
export const FRESH_DAYS = 7;
// 일반 콘텐츠 5장을 낼 때마다 새 콘텐츠 1장을 끼운다.
export const FRESH_EVERY = 5;
export const REELS_PAGE_SIZE = 10;

export type FeedCandidate = {
  id: string;
  fields: IndustryCategory[];
  createdAt: Date;
};

function newestFirst(a: FeedCandidate, b: FeedCandidate): number {
  const diff = b.createdAt.getTime() - a.createdAt.getTime();
  if (diff !== 0) return diff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// R16: 새 콘텐츠(7일 미만)를 따로 떼어 최근 순으로 줄 세우고, 나머지는 "분야에 내 업종이 있는 것" → "없는 것"으로
// 나눠 각각 최근 순(같으면 id 순)으로 줄 세운다. 이 목록에서 5개를 낼 때마다 새 콘텐츠를 1개 끼우고, 한쪽이 바닥나면 남은 쪽을 그대로 잇는다.
// now는 호출하는 쪽이 커서의 anchor를 넣는다: 같은 커서로 이어 읽는 동안 새 콘텐츠의 경계가 움직이지 않게 하려는 것이다.
export function orderReels(
  items: FeedCandidate[],
  viewerIndustry: IndustryCategory,
  now: Date,
): string[] {
  const freshSince = now.getTime() - FRESH_DAYS * DAY_MS;
  const fresh = items
    .filter((item) => item.createdAt.getTime() > freshSince)
    .sort(newestFirst);
  const rest = items.filter((item) => item.createdAt.getTime() <= freshSince);
  const mine = rest
    .filter((item) => item.fields.includes(viewerIndustry))
    .sort(newestFirst);
  const others = rest
    .filter((item) => !item.fields.includes(viewerIndustry))
    .sort(newestFirst);
  const regular = [...mine, ...others].map((item) => item.id);

  const result: string[] = [];
  let freshIndex = 0;
  for (let i = 0; i < regular.length; i += 1) {
    result.push(regular[i]);
    if ((i + 1) % FRESH_EVERY === 0 && freshIndex < fresh.length) {
      result.push(fresh[freshIndex].id);
      freshIndex += 1;
    }
  }
  for (; freshIndex < fresh.length; freshIndex += 1) {
    result.push(fresh[freshIndex].id);
  }
  return result;
}

export type ReelsCursor = { cycle: number; anchor: Date; offset: number };

export function encodeCursor(cursor: ReelsCursor): string {
  return Buffer.from(
    JSON.stringify({
      cycle: cursor.cycle,
      anchor: cursor.anchor.toISOString(),
      offset: cursor.offset,
    }),
  ).toString('base64url');
}

// cycle은 DB int32 열이라 그 범위를 넘는 값이 쿼리까지 가면 500이 된다. 그래서 cycle·offset은 0..2147483647,
// anchor는 2000~2100년 사이의 날짜로 막는다(NaN 포함).
const INT32_MAX = 2_147_483_647;
const ANCHOR_MIN_MS = Date.UTC(2000, 0, 1);
const ANCHOR_MAX_MS = Date.UTC(2100, 0, 1);

function isInt32(value: unknown): value is number {
  return (
    Number.isSafeInteger(value) &&
    (value as number) >= 0 &&
    (value as number) <= INT32_MAX
  );
}

// 앱이 만든 값이 아니면(손으로 고친 값 포함) 400이다.
export function decodeCursor(text: string): ReelsCursor {
  const fail = () =>
    new AppError('VALIDATION_FAILED', '목록을 이어서 읽을 수 없어요.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
  } catch {
    throw fail();
  }
  if (typeof parsed !== 'object' || parsed === null) throw fail();
  const { cycle, anchor, offset } = parsed as Record<string, unknown>;
  const at = typeof anchor === 'string' ? new Date(anchor) : null;
  if (
    !isInt32(cycle) ||
    !isInt32(offset) ||
    at === null ||
    !(at.getTime() >= ANCHOR_MIN_MS && at.getTime() < ANCHOR_MAX_MS)
  ) {
    throw fail();
  }
  return { cycle, anchor: at, offset };
}
