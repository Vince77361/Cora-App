import { Collaboration, Settlement } from '@prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;
// 유튜브 API 정책이 받은 수치를 두게 하는 최대 기간(Developer Policies III.E.4). 블로그 클릭 지문도 같은 기간만 둔다.
// 정리 작업이 자르는 기준과 이 판정이 같은 값을 써야 해서 한 곳에 둔다.
export const RETENTION_DAYS = 30;

// 유튜브 API 정책은 받은 수치를 30일 넘게 두지 못하게 한다. 정산 확정 30일 뒤 정리 작업이 쇼츠의
// 조회수를 비우므로(RetentionPurgeService), 응답은 "원래 없던 값"과 "지워진 값"을 구별해 알려야 한다.
// 앱이 "보관 기간이 지나 숫자를 지웠어요"를 그리는 근거다.
//
// 따로 표시 칸을 두지 않고 상태에서 판정한다: 조회수 수당이 있는 쇼츠의 확정된 정산인데 최종 조회수가 비어 있고,
// 확정된 지 30일이 지났으면 지워진 것이다. 시각 조건이 필요한 이유: 운영자의 강제 지급은 확정 직후부터 조회수가 없는데,
// 그때 "보관 기간이 지나"라고 알리면 거짓이다. 30일이 지난 강제 지급은 구별할 수 없으나 어차피 정리 대상 나이라 오차는 거기까지다.
export function viewsPurgedOf(
  collaboration: Pick<Collaboration, 'platform' | 'settlementMethod'>,
  settlement: Pick<Settlement, 'status' | 'finalViews' | 'confirmedAt'> | null,
  now: Date,
): boolean {
  if (!settlement || settlement.confirmedAt === null) return false;
  const viewPay =
    collaboration.settlementMethod === 'PER_VIEW' ||
    collaboration.settlementMethod === 'FIXED_AND_PER_VIEW';
  return (
    collaboration.platform === 'YOUTUBE' &&
    viewPay &&
    settlement.status === 'CONFIRMED' &&
    settlement.finalViews === null &&
    settlement.confirmedAt.getTime() <= now.getTime() - RETENTION_DAYS * DAY_MS
  );
}
