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
