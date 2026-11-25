import {
  compareKeepEntries,
  KeepCheckCollaboration,
  KeepCheckEntry,
} from './keep-entries-check';

const CUTOFF = new Date('2026-11-22T14:25:15Z');
const AFTER = new Date('2026-11-24T00:00:00Z');
const BEFORE = new Date('2026-11-10T00:00:00Z');

const brand = 'brand-1';
const creator = 'creator-1';

function collaboration(
  overrides: Partial<KeepCheckCollaboration> = {},
): KeepCheckCollaboration {
  return {
    id: 'c-1',
    kind: 'BRAND_CONTRACT',
    stage: 'SETTLED',
    fundedAt: null,
    commissionerId: brand,
    creatorId: creator,
    dropReason: null,
    droppedById: null,
    stageBeforeHalt: null,
    deliveryStatus: null,
    hasMatch: true,
    updatedAt: AFTER,
    entries: [],
    ...overrides,
  };
}

const completedBoth: KeepCheckEntry[] = [
  {
    ownerId: brand,
    counterpartId: creator,
    kind: 'COMPLETED',
    dropReason: null,
  },
  {
    ownerId: creator,
    counterpartId: brand,
    kind: 'COMPLETED',
    dropReason: null,
  },
];

describe('compareKeepEntries', () => {
  it('passes a settled collaboration that has both completed lines', () => {
    const result = compareKeepEntries(
      [collaboration({ entries: completedBoth })],
      CUTOFF,
    );
    expect(result).toEqual({
      checked: 1,
      skippedLegacy: [],
      problems: [],
    });
  });

  it('reports the missing line with the collaboration id', () => {
    const result = compareKeepEntries(
      [collaboration({ id: 'c-9', entries: [completedBoth[0]] })],
      CUTOFF,
    );
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain('c-9');
    expect(result.problems[0]).toContain('빠진 줄');
    expect(result.problems[0]).toContain(creator);
  });

  it('reports an extra line the rules do not produce', () => {
    // 결제 전 취소(fundedAt 없음)는 줄이 없어야 한다.
    const result = compareKeepEntries(
      [
        collaboration({
          id: 'c-2',
          kind: 'STORE_OFFER',
          stage: 'CANCELLED',
          fundedAt: null,
          entries: completedBoth,
        }),
      ],
      CUTOFF,
    );
    expect(result.problems).toHaveLength(2);
    expect(result.problems.every((p) => p.includes('남는 줄'))).toBe(true);
  });

  it('reports a different drop reason', () => {
    const result = compareKeepEntries(
      [
        collaboration({
          id: 'c-3',
          stage: 'DROPPED',
          dropReason: 'BUDGET',
          droppedById: creator,
          entries: [
            {
              ownerId: brand,
              counterpartId: creator,
              kind: 'DROPPED',
              dropReason: 'ENDED_BY_OTHER',
            },
            {
              ownerId: creator,
              counterpartId: brand,
              kind: 'DROPPED',
              dropReason: 'SCHEDULE',
            },
          ],
        }),
      ],
      CUTOFF,
    );
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain('c-3');
    expect(result.problems[0]).toContain('사유');
    expect(result.problems[0]).toContain('BUDGET');
    expect(result.problems[0]).toContain('SCHEDULE');
  });

  it('shows the dropper the chosen reason and the other side ended-by-other', () => {
    const result = compareKeepEntries(
      [
        collaboration({
          stage: 'DROPPED',
          dropReason: 'BUDGET',
          droppedById: creator,
          entries: [
            {
              ownerId: brand,
              counterpartId: creator,
              kind: 'DROPPED',
              dropReason: 'ENDED_BY_OTHER',
            },
            {
              ownerId: creator,
              counterpartId: brand,
              kind: 'DROPPED',
              dropReason: 'BUDGET',
            },
          ],
        }),
      ],
      CUTOFF,
    );
    expect(result.problems).toEqual([]);
  });

  it('reports a different kind or counterpart', () => {
    const result = compareKeepEntries(
      [
        collaboration({
          id: 'c-4',
          entries: [
            { ...completedBoth[0], kind: 'DROPPED' },
            { ...completedBoth[1], counterpartId: 'someone-else' },
          ],
        }),
      ],
      CUTOFF,
    );
    expect(result.problems).toHaveLength(2);
    expect(result.problems.some((p) => p.includes('종류'))).toBe(true);
    expect(result.problems.some((p) => p.includes('상대'))).toBe(true);
  });

  it('skips an old collaboration that has no lines at all (no backfill)', () => {
    const result = compareKeepEntries(
      [collaboration({ id: 'old', updatedAt: BEFORE, entries: [] })],
      CUTOFF,
    );
    expect(result.skippedLegacy).toEqual(['old']);
    expect(result.problems).toEqual([]);
    expect(result.checked).toBe(0);
  });

  it('does not skip a recent collaboration that has no lines', () => {
    const result = compareKeepEntries(
      [collaboration({ id: 'new', updatedAt: AFTER, entries: [] })],
      CUTOFF,
    );
    expect(result.skippedLegacy).toEqual([]);
    expect(result.problems).toHaveLength(2);
  });

  it('does not skip an old collaboration that has some lines', () => {
    const result = compareKeepEntries(
      [
        collaboration({
          id: 'half',
          updatedAt: BEFORE,
          entries: [completedBoth[0]],
        }),
      ],
      CUTOFF,
    );
    expect(result.skippedLegacy).toEqual([]);
    expect(result.problems).toHaveLength(1);
  });

  it('expects no lines when a brand contract was dropped from INQUIRY (no match row)', () => {
    const result = compareKeepEntries(
      [
        collaboration({
          stage: 'DROPPED',
          dropReason: 'BUDGET',
          droppedById: creator,
          hasMatch: false,
          stageBeforeHalt: null,
          entries: [],
        }),
      ],
      CUTOFF,
    );
    expect(result).toEqual({ checked: 1, skippedLegacy: [], problems: [] });
  });

  it('expects HALTED_REFUND lines for a store refund whose delivery confirmation is disputed', () => {
    const lines = (dropReason: 'HALTED_REFUND' | 'MISSED_DEADLINE') =>
      [creator, brand].map((ownerId) => ({
        ownerId,
        counterpartId: ownerId === creator ? brand : creator,
        kind: 'DROPPED' as const,
        dropReason,
      }));
    const refunded = {
      kind: 'STORE_OFFER' as const,
      stage: 'REFUNDED' as const,
      fundedAt: AFTER,
    };
    const disputed = compareKeepEntries(
      [
        collaboration({
          ...refunded,
          deliveryStatus: 'DISPUTED',
          entries: lines('HALTED_REFUND'),
        }),
      ],
      CUTOFF,
    );
    expect(disputed).toEqual({ checked: 1, skippedLegacy: [], problems: [] });
    // 확인 행이 이의가 아니면 기한을 놓친 환급이라 HALTED_REFUND 줄은 어긋난다.
    const plain = compareKeepEntries(
      [collaboration({ ...refunded, entries: lines('HALTED_REFUND') })],
      CUTOFF,
    );
    expect(plain.problems.length).toBeGreaterThan(0);
  });

  it('counts a store offer cancelled before payment as correct with no lines', () => {
    const result = compareKeepEntries(
      [
        collaboration({
          kind: 'STORE_OFFER',
          stage: 'CANCELLED',
          fundedAt: null,
          entries: [],
        }),
      ],
      CUTOFF,
    );
    expect(result).toEqual({ checked: 1, skippedLegacy: [], problems: [] });
  });

  it('reports lines on a collaboration that has not ended', () => {
    const result = compareKeepEntries(
      [
        collaboration({
          id: 'live',
          stage: 'CONTRACTED',
          entries: completedBoth,
        }),
      ],
      CUTOFF,
    );
    expect(result.problems).toHaveLength(2);
    expect(result.problems[0]).toContain('live');
    expect(result.problems[0]).toContain('끝나지 않은');
  });

  it('ignores a collaboration that has not ended and has no lines', () => {
    const result = compareKeepEntries(
      [collaboration({ stage: 'CONTRACTED', entries: [] })],
      CUTOFF,
    );
    expect(result).toEqual({ checked: 0, skippedLegacy: [], problems: [] });
  });
});
