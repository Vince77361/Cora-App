import {
  Collaboration,
  DeliveryConfirmation,
  Settlement,
} from '@prisma/client';
import { formatSnapshot } from './ops-format';
import type { CollaborationSnapshot } from './ops.repository';

const T0 = new Date('2026-12-01T03:00:00.000Z');
const NOW = new Date('2026-12-20T03:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const BALANCES = {
  PG_IN: 0,
  ESCROW: 0,
  CREATOR_PAYABLE: 0,
  STORE_REFUND: 0,
  FEE_REVENUE: 0,
};

function collaboration(over: Partial<Collaboration> = {}): Collaboration {
  return {
    id: 'c-1',
    kind: 'STORE_OFFER',
    stage: 'COUNTING',
    commissionerId: 'u-1',
    creatorId: 'u-2',
    offerId: null,
    storeId: null,
    campaignId: null,
    terms: { format: 'REELS' },
    settlementMethod: 'PER_VIEW',
    fundedAt: T0,
    submitDueAt: null,
    submittedUrl: null,
    submittedAt: null,
    platform: null,
    postKey: null,
    countingEndsAt: null,
    haltedReason: null,
    stageBeforeHalt: null,
    creatorNote: null,
    dropReason: null,
    droppedById: null,
    contractedAt: null,
    trackingLinkFound: null,
    extraRevisionsAllowed: 0,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...over,
  };
}

function snapshot(
  over: Partial<CollaborationSnapshot> = {},
  c: Partial<Collaboration> = {},
): CollaborationSnapshot {
  return {
    collaboration: collaboration(c),
    payments: [],
    payouts: [],
    refunds: [],
    settlement: null,
    evidences: [],
    disputes: [],
    audits: [],
    delivery: null as DeliveryConfirmation | null,
    trackingLink: null,
    youtubeChannelId: null,
    ...over,
  };
}

const text = (s: CollaborationSnapshot) =>
  formatSnapshot(s, BALANCES, null, NOW).join('\n');

describe('formatSnapshot counting unit and channel lines', () => {
  it('shows the counting unit for views and clicks', () => {
    expect(text(snapshot())).toContain('세는 단위: 조회수');
    expect(text(snapshot({}, { terms: { format: 'BLOG' } }))).toContain(
      '세는 단위: 클릭',
    );
  });

  it('shows the tracking link with only the first 4 characters of the code, the click count and whether the post carried it', () => {
    const lines = text(
      snapshot(
        {
          trackingLink: {
            code: 'AbCd1234wxyz',
            clicks: 17,
            latestSnapshotClicks: null,
          },
        },
        { terms: { format: 'BLOG' }, trackingLinkFound: true },
      ),
    );
    expect(lines).toContain(
      '추적 링크 AbCd… / 누적 클릭 17 / 글에서 링크 찾음',
    );
    expect(lines).not.toContain('AbCd1234');
    expect(lines).not.toContain('wxyz');
  });

  it('shows the blog link states: not found in the post, not checked, and no link at all', () => {
    const link = {
      code: 'AbCd1234wxyz',
      clicks: 0,
      latestSnapshotClicks: null,
    };
    const blog = { terms: { format: 'BLOG' } };
    expect(
      text(
        snapshot({ trackingLink: link }, { ...blog, trackingLinkFound: false }),
      ),
    ).toContain('글에서 링크 못 찾음');
    expect(text(snapshot({ trackingLink: link }, blog))).toContain(
      '글에서 링크 확인 전',
    );
    expect(text(snapshot({}, blog))).toContain('추적 링크: 없음');
  });

  it('shows Naver blog links as unverifiable instead of not yet checked', () => {
    const link = {
      code: 'AbCd1234wxyz',
      clicks: 0,
      latestSnapshotClicks: null,
    };
    const naver = text(
      snapshot(
        { trackingLink: link },
        { terms: { format: 'BLOG' }, platform: 'NAVER_BLOG' },
      ),
    );
    expect(naver).toContain('네이버 RSS로는 확인 불가');
    expect(naver).not.toContain('글에서 링크 확인 전');
    expect(
      text(
        snapshot(
          { trackingLink: link },
          { terms: { format: 'BLOG' }, platform: 'TISTORY' },
        ),
      ),
    ).toContain('글에서 링크 확인 전');
  });

  it('shows the cumulative clicks from the latest snapshot after the click rows were purged', () => {
    const blog = { terms: { format: 'BLOG' }, trackingLinkFound: true };
    const purged = text(
      snapshot(
        {
          trackingLink: {
            code: 'AbCd1234wxyz',
            clicks: 0,
            latestSnapshotClicks: 42,
          },
        },
        blog,
      ),
    );
    expect(purged).toContain('누적 클릭 42');
    // 스냅샷이 아직 없으면 남은 클릭 행 수로 보인다.
    expect(
      text(
        snapshot(
          {
            trackingLink: {
              code: 'AbCd1234wxyz',
              clicks: 3,
              latestSnapshotClicks: null,
            },
          },
          blog,
        ),
      ),
    ).toContain('누적 클릭 3');
  });

  it('does not print a tracking line for a views collaboration', () => {
    expect(text(snapshot())).not.toContain('추적 링크');
  });

  it('shows the bound YouTube channel for Shorts, or says there is none', () => {
    const shorts = {
      terms: { format: 'SHORTS' },
      platform: 'YOUTUBE' as const,
    };
    expect(text(snapshot({ youtubeChannelId: 'UCabc123' }, shorts))).toContain(
      '묶인 유튜브 채널 UCabc123',
    );
    expect(text(snapshot({}, shorts))).toContain('묶인 유튜브 채널 없음');
    expect(text(snapshot())).not.toContain('유튜브 채널');
  });

  it('says the numbers were cleared by retention when a confirmed Shorts settlement has no views', () => {
    const settlement = {
      status: 'CONFIRMED',
      finalViews: null,
      payoutAmount: 1800,
      refundAmount: 58200,
      settledAt: T0,
      evidenceSource: 'CONNECTED_ACCOUNT',
      confirmedBy: 'AUTO',
      confirmDueAt: null,
      confirmedAt: new Date(NOW.getTime() - 31 * DAY_MS),
    } as unknown as Settlement;
    const shorts = {
      terms: { format: 'SHORTS' },
      platform: 'YOUTUBE' as const,
    };
    expect(text(snapshot({ settlement }, shorts))).toContain(
      '보관 기간이 지나 숫자를 지웠어요',
    );
    // 강제 지급으로 끝난 쇼츠는 확정 직후에도 숫자가 없지만 정리한 것이 아니다.
    const forced = {
      ...settlement,
      confirmedAt: new Date(NOW.getTime() - DAY_MS),
    } as Settlement;
    expect(text(snapshot({ settlement: forced }, shorts))).not.toContain(
      '보관 기간이 지나',
    );
  });
});
