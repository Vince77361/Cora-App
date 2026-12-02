import { OfferStatus } from '@prisma/client';
import {
  BID_AMOUNTS,
  BID_RESPONSE_DAYS,
  BUDGET_MAX,
  BUDGET_MIN,
  BUDGET_STEP,
  BidCommitInput,
  CANDIDATE_PAGE,
  bidWeek,
  committedSum,
  countsTowardBudget,
  expectedViews,
  isValidBidAmount,
  isValidBudget,
  sortCandidates,
} from './bid-rules';

describe('bid constants', () => {
  it('exposes the bid amounts, response days, budget range and page size from the design', () => {
    expect(BID_AMOUNTS).toEqual([30000, 50000, 100000]);
    expect(BID_RESPONSE_DAYS).toBe(2);
    expect(BUDGET_MIN).toBe(30000);
    expect(BUDGET_MAX).toBe(10000000);
    expect(BUDGET_STEP).toBe(10000);
    expect(CANDIDATE_PAGE).toBe(20);
  });
});

describe('bidWeek', () => {
  it('starts the bid week on Monday 00:00 in Korea', () => {
    // 일 23:59:59 KST
    expect(bidWeek(new Date('2026-12-06T14:59:59Z')).weekStart).toBe(
      '2026-11-30',
    );
    // 월 00:00 KST
    expect(bidWeek(new Date('2026-12-06T15:00:00Z')).weekStart).toBe(
      '2026-12-07',
    );
  });

  it('ends the bid week at the next Monday 00:00 in Korea', () => {
    const week = bidWeek(new Date('2026-12-02T03:00:00Z'));
    expect(week.start).toEqual(new Date('2026-11-29T15:00:00Z'));
    expect(week.end).toEqual(new Date('2026-12-06T15:00:00Z'));
  });
});

describe('expectedViews', () => {
  it('ranges expected views 25 percent around the settled average', () => {
    expect(
      expectedViews({ settledViews: [9000, 10200, 9600], followers: 2100 }),
    ).toEqual({ min: 7200, max: 12000, estimated: false });
  });

  it('floors the minimum and ceils the maximum of a fractional average', () => {
    // 평균 3.5 → 2.625 ~ 4.375
    expect(
      expectedViews({ settledViews: [3, 4, 3, 4], followers: null }),
    ).toEqual({
      min: 2,
      max: 5,
      estimated: false,
    });
  });

  it('falls back to the follower estimate with two settlements and uses the average at three', () => {
    const followers = { min: 840, max: 1260, estimated: true };
    expect(expectedViews({ settledViews: [4000], followers: 2100 })).toEqual(
      followers,
    );
    expect(
      expectedViews({ settledViews: [4000, 8000], followers: 2100 }),
    ).toEqual(followers);
    expect(
      expectedViews({ settledViews: [4000, 8000, 6000], followers: 2100 }),
    ).toEqual({ min: 4500, max: 7500, estimated: false });
  });

  it('returns null with fewer than three settlements and no followers', () => {
    expect(
      expectedViews({ settledViews: [4000, 8000], followers: null }),
    ).toBeNull();
  });

  it('estimates from followers when nothing was settled', () => {
    expect(expectedViews({ settledViews: [], followers: 2100 })).toEqual({
      min: 840,
      max: 1260,
      estimated: true,
    });
  });

  it('returns null when the creator has zero followers and no history', () => {
    expect(expectedViews({ settledViews: [], followers: 0 })).toBeNull();
  });

  it('returns null with neither history nor followers', () => {
    expect(expectedViews({ settledViews: [], followers: null })).toBeNull();
  });
});

describe('isValidBidAmount and isValidBudget', () => {
  it('accepts only the three bid amounts and budgets in 10000 won steps', () => {
    expect(isValidBidAmount(30000)).toBe(true);
    expect(isValidBidAmount(50000)).toBe(true);
    expect(isValidBidAmount(100000)).toBe(true);
    expect(isValidBidAmount(40000)).toBe(false);

    expect(isValidBudget(30000)).toBe(true);
    expect(isValidBudget(10000000)).toBe(true);
    expect(isValidBudget(35000)).toBe(false);
    expect(isValidBudget(20000)).toBe(false);
    expect(isValidBudget(10010000)).toBe(false);
    expect(isValidBudget(30000.5)).toBe(false);
  });
});

describe('countsTowardBudget', () => {
  const now = new Date('2026-12-02T03:00:00Z');
  const before = (ms: number) => new Date(now.getTime() - ms);
  const after = (ms: number) => new Date(now.getTime() + ms);
  const base: BidCommitInput = {
    status: OfferStatus.SENT,
    expiresAt: after(60_000),
    declinedAt: null,
    paymentDueAt: null,
    paid: false,
    collaborationCancelled: false,
  };

  it('counts open, undo-window, unpaid-in-time and paid bids toward the budget', () => {
    // 응답을 기다리는 입찰
    expect(countsTowardBudget(base, now)).toBe(true);
    expect(countsTowardBudget({ ...base, expiresAt: now }, now)).toBe(false);
    expect(countsTowardBudget({ ...base, expiresAt: before(1) }, now)).toBe(
      false,
    );

    // 거절 뒤 되돌리기 30초 안
    const declined = { ...base, status: OfferStatus.DECLINED };
    expect(
      countsTowardBudget({ ...declined, declinedAt: before(29_000) }, now),
    ).toBe(true);
    expect(
      countsTowardBudget({ ...declined, declinedAt: before(30_000) }, now),
    ).toBe(false);

    // 수락된 입찰
    const accepted = {
      ...base,
      status: OfferStatus.ACCEPTED,
      expiresAt: before(60_000),
    };
    expect(
      countsTowardBudget(
        {
          ...accepted,
          paid: true,
          paymentDueAt: before(60_000),
          collaborationCancelled: true,
        },
        now,
      ),
    ).toBe(true);
    expect(
      countsTowardBudget({ ...accepted, paymentDueAt: after(60_000) }, now),
    ).toBe(true);
    expect(countsTowardBudget({ ...accepted, paymentDueAt: now }, now)).toBe(
      false,
    );
    expect(
      countsTowardBudget(
        {
          ...accepted,
          paymentDueAt: after(60_000),
          collaborationCancelled: true,
        },
        now,
      ),
    ).toBe(false);

    // 끝난 입찰
    expect(
      countsTowardBudget({ ...base, status: OfferStatus.EXPIRED }, now),
    ).toBe(false);
    expect(
      countsTowardBudget({ ...base, status: OfferStatus.CANCELLED }, now),
    ).toBe(false);
  });
});

describe('committedSum', () => {
  it('adds up only the bids that still count toward the budget', () => {
    const now = new Date('2026-12-02T03:00:00Z');
    const bid = (amount: number, over: Partial<BidCommitInput> = {}) => ({
      amount,
      status: OfferStatus.SENT,
      expiresAt: new Date(now.getTime() + 60_000),
      declinedAt: null,
      paymentDueAt: null,
      paid: false,
      collaborationCancelled: false,
      ...over,
    });
    expect(committedSum([], now)).toBe(0);
    expect(
      committedSum(
        [
          bid(30000),
          bid(50000, { expiresAt: now }),
          bid(100000, { status: OfferStatus.ACCEPTED, paid: true }),
        ],
        now,
      ),
    ).toBe(130000);
  });
});

describe('sortCandidates', () => {
  const at = (iso: string) => new Date(iso);

  it('orders candidates by region tier, field match, latest post and id, with first in front', () => {
    const rows = [
      {
        creatorId: 'f',
        tier: 2,
        fieldMatch: true,
        latestPostAt: at('2026-12-01T00:00:00Z'),
      },
      {
        creatorId: 'e',
        tier: 1,
        fieldMatch: false,
        latestPostAt: at('2026-12-01T00:00:00Z'),
      },
      {
        creatorId: 'd',
        tier: 1,
        fieldMatch: true,
        latestPostAt: at('2026-11-01T00:00:00Z'),
      },
      {
        creatorId: 'c',
        tier: 1,
        fieldMatch: true,
        latestPostAt: at('2026-11-20T00:00:00Z'),
      },
      {
        creatorId: 'b',
        tier: 0,
        fieldMatch: true,
        latestPostAt: at('2026-11-20T00:00:00Z'),
      },
      {
        creatorId: 'a',
        tier: 0,
        fieldMatch: true,
        latestPostAt: at('2026-11-20T00:00:00Z'),
      },
    ];

    expect(sortCandidates(rows).map((r) => r.creatorId)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
    ]);
    expect(sortCandidates(rows, 'e').map((r) => r.creatorId)).toEqual([
      'e',
      'a',
      'b',
      'c',
      'd',
      'f',
    ]);
    // 후보가 아닌 first는 무시한다.
    expect(sortCandidates(rows, 'zz').map((r) => r.creatorId)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
    ]);
  });

  it('does not change the input array', () => {
    const rows = [
      {
        creatorId: 'b',
        tier: 0,
        fieldMatch: true,
        latestPostAt: at('2026-11-20T00:00:00Z'),
      },
      {
        creatorId: 'a',
        tier: 0,
        fieldMatch: true,
        latestPostAt: at('2026-11-20T00:00:00Z'),
      },
    ];
    sortCandidates(rows);
    expect(rows.map((r) => r.creatorId)).toEqual(['b', 'a']);
  });
});
