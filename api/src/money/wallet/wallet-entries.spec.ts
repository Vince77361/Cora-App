import { Collaboration, Payout, Settlement } from '@prisma/client';
import { buildWalletEntries } from './wallet-entries';

const T0 = new Date('2026-12-01T03:00:00.000Z');

function brand(over: Partial<Collaboration> = {}): Collaboration {
  return {
    id: 'b1',
    kind: 'BRAND_CONTRACT',
    stage: 'PUBLISHED',
    commissionerId: 'brand-user',
    creatorId: 'creator-user',
    offerId: null,
    storeId: null,
    campaignId: null,
    terms: {},
    settlementMethod: 'NONE',
    fundedAt: null,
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
    contractedAt: T0,
    trackingLinkFound: null,
    extraRevisionsAllowed: 0,
    createdAt: new Date('2026-11-20T03:00:00.000Z'),
    updatedAt: T0,
    deletedAt: null,
    ...over,
  };
}

const input = (collaborations: Collaboration[]) => ({
  collaborations,
  settlements: new Map<string, Settlement>(),
  payouts: [] as Payout[],
  escrow: new Map<string, number>(),
  now: T0,
  names: new Map<string, string>([['b1', '느린결']]),
});

describe('buildWalletEntries for a former brand contract', () => {
  it('leaves out a brand contract even with held money or a payout', () => {
    // 지갑 줄은 가게 오퍼의 수락된 조건 사본으로만 만든다: 그 사본이 없는 옛 브랜드 계약은 어떤 줄도 만들지 않는다.
    const payout = {
      id: 'p1',
      collaborationId: 'b1',
      amount: 375000,
      status: 'PENDING',
      createdAt: T0,
      updatedAt: T0,
    } as Payout;
    const settlement = {
      status: 'CONFIRMED',
      finalViews: 12500,
      settledAt: T0,
    } as Settlement;
    expect(
      buildWalletEntries({
        ...input([brand()]),
        escrow: new Map([['b1', 410000]]),
      }),
    ).toEqual([]);
    expect(
      buildWalletEntries({
        ...input([brand({ stage: 'SETTLED' })]),
        payouts: [payout],
        settlements: new Map([['b1', settlement]]),
      }),
    ).toEqual([]);
  });
});

describe('buildWalletEntries counting unit', () => {
  const offer = (format: string, id: string): Collaboration =>
    brand({
      id,
      kind: 'STORE_OFFER',
      stage: 'SETTLED',
      terms: {
        format,
        pieces: 1,
        voucherName: null,
        voucherValue: null,
        voucherPeople: null,
        fixedCash: 0,
        viewRatePerThousand: 200,
        perViewCap: 60000,
        usageRights: 'NONE',
      },
    });
  const payout = (collaborationId: string) =>
    ({
      id: `p-${collaborationId}`,
      collaborationId,
      amount: 1400,
      status: 'PENDING',
      createdAt: T0,
      updatedAt: T0,
    }) as Payout;

  it('marks the payout line of a blog as CLICK and the others as VIEW', () => {
    const settled = () =>
      ({ status: 'CONFIRMED', finalViews: 7, settledAt: T0 }) as Settlement;
    const entries = buildWalletEntries({
      ...input([offer('BLOG', 'blog'), offer('SHORTS', 'shorts')]),
      payouts: [payout('blog'), payout('shorts')],
      settlements: new Map([
        ['blog', settled()],
        ['shorts', settled()],
      ]),
    });

    expect(
      entries.map((e) => [e.collaborationId, e.format, e.countUnit, e.views]),
    ).toEqual(
      expect.arrayContaining([
        ['blog', 'BLOG', 'CLICK', 7],
        ['shorts', 'SHORTS', 'VIEW', 7],
      ]),
    );
  });
});

describe('buildWalletEntries retention flag', () => {
  const shorts = (over: Partial<Collaboration> = {}): Collaboration =>
    brand({
      id: 'shorts',
      kind: 'STORE_OFFER',
      stage: 'SETTLED',
      platform: 'YOUTUBE',
      settlementMethod: 'PER_VIEW',
      terms: {
        format: 'SHORTS',
        pieces: 1,
        voucherName: null,
        voucherValue: null,
        voucherPeople: null,
        fixedCash: 0,
        viewRatePerThousand: 2000,
        perViewCap: 60000,
        usageRights: 'NONE',
      },
      ...over,
    });
  const payout = {
    id: 'p-shorts',
    collaborationId: 'shorts',
    amount: 25000,
    status: 'DONE',
    createdAt: T0,
    updatedAt: T0,
  } as Payout;
  const confirmed = (finalViews: number | null, daysBefore = 31) =>
    ({
      status: 'CONFIRMED',
      finalViews,
      settledAt: T0,
      confirmedAt: new Date(T0.getTime() - daysBefore * 24 * 60 * 60 * 1000),
    }) as Settlement;

  it('marks a payout whose Shorts views were cleared, keeping the amount', () => {
    const [entry] = buildWalletEntries({
      ...input([shorts()]),
      payouts: [payout],
      settlements: new Map([['shorts', confirmed(null)]]),
    });
    expect(entry).toMatchObject({
      kind: 'PAYOUT_DONE',
      amount: 25000,
      views: null,
      viewsPurged: true,
    });
  });

  it('does not mark a forced payout confirmed a day ago, which never had views', () => {
    const [entry] = buildWalletEntries({
      ...input([shorts()]),
      payouts: [payout],
      settlements: new Map([['shorts', confirmed(null, 1)]]),
    });
    expect(entry).toMatchObject({ views: null, viewsPurged: false });
  });

  it('does not mark a payout that still has its views', () => {
    const [entry] = buildWalletEntries({
      ...input([shorts()]),
      payouts: [payout],
      settlements: new Map([['shorts', confirmed(12500)]]),
    });
    expect(entry).toMatchObject({ views: 12500, viewsPurged: false });
  });

  it('never marks held money or a voucher line', () => {
    const entries = buildWalletEntries({
      ...input([
        shorts({
          stage: 'COUNTING',
          terms: {
            format: 'SHORTS',
            pieces: 1,
            voucherName: '식사권',
            voucherValue: 10000,
            voucherPeople: 2,
            fixedCash: 0,
            viewRatePerThousand: 2000,
            perViewCap: 60000,
            usageRights: 'NONE',
          },
        }),
      ]),
      escrow: new Map([['shorts', 30000]]),
      settlements: new Map([['shorts', confirmed(null)]]),
    });
    expect(entries.map((e) => [e.kind, e.viewsPurged])).toEqual(
      expect.arrayContaining([
        ['HELD', false],
        ['VOUCHER', false],
      ]),
    );
  });
});
