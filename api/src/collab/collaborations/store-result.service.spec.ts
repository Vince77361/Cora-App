import { Collaboration, Settlement } from '@prisma/client';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { SettlementsRepository } from '../../money/settlements/settlements.repository';
import { CollaborationsRepository } from './collaborations.repository';
import { StoreResultService } from './store-result.service';

const STORE = '11111111-1111-4111-8111-111111111111';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const COLLAB = '44444444-4444-4444-8444-444444444444';
const T0 = new Date('2026-11-01T03:00:00.000Z');
const NOW = new Date('2026-12-20T03:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function collaboration(over: Partial<Collaboration> = {}): Collaboration {
  return {
    id: COLLAB,
    kind: 'STORE_OFFER',
    stage: 'SETTLED',
    commissionerId: STORE,
    creatorId: CREATOR,
    offerId: null,
    storeId: null,
    campaignId: null,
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
    settlementMethod: 'PER_VIEW',
    fundedAt: T0,
    submitDueAt: null,
    submittedUrl: 'https://www.youtube.com/shorts/abcdefghijk',
    submittedAt: T0,
    platform: 'YOUTUBE',
    postKey: 'abcdefghijk',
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

function settlement(over: Partial<Settlement> = {}): Settlement {
  return {
    id: 's-1',
    collaborationId: COLLAB,
    finalViews: 12500,
    payoutAmount: 25000,
    refundAmount: 35000,
    settledAt: T0,
    status: 'CONFIRMED',
    calculatedAt: T0,
    confirmDueAt: null,
    confirmedAt: T0,
    confirmedBy: 'AUTO',
    evidenceSource: 'CONNECTED_ACCOUNT',
    fixedCashAmount: 0,
    viewPayAmount: 25000,
    usualViews: null,
    multiplierTenths: null,
    usualReadAt: T0,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...over,
  };
}

describe('StoreResultService retention flag', () => {
  let row: Collaboration;
  let settled: Settlement | null;
  let service: StoreResultService;

  beforeEach(() => {
    row = collaboration();
    settled = settlement();
    service = new StoreResultService(
      {
        findById: () => Promise.resolve(row),
      } as unknown as CollaborationsRepository,
      {
        findSettlement: () => Promise.resolve(settled),
      } as unknown as SettlementsRepository,
      {
        getSummary: () =>
          Promise.resolve({ displayName: '하루', photoUrl: null }),
      } as unknown as CreatorsService,
      { now: () => NOW },
    );
  });

  it('says the numbers are still there while they are', async () => {
    const result = await service.get(STORE, COLLAB);
    expect(result).toMatchObject({ views: 12500, viewsPurged: false });
  });

  it('says the numbers were cleared by retention and keeps the money', async () => {
    settled = settlement({
      finalViews: null,
      multiplierTenths: null,
      confirmedAt: new Date(NOW.getTime() - 31 * DAY_MS),
    });
    const result = await service.get(STORE, COLLAB);
    expect(result).toMatchObject({
      views: null,
      viewsPurged: true,
      payout: 25000,
      refund: 35000,
    });
  });

  it('does not call a forced payout confirmed a day ago purged', async () => {
    settled = settlement({
      finalViews: null,
      confirmedAt: new Date(NOW.getTime() - DAY_MS),
    });
    expect((await service.get(STORE, COLLAB)).viewsPurged).toBe(false);
  });

  it('does not call a fixed cash only result purged', async () => {
    row = collaboration({
      settlementMethod: 'FIXED',
      terms: { ...(row.terms as object), perViewCap: null, fixedCash: 30000 },
    });
    settled = settlement({ finalViews: null });
    expect((await service.get(STORE, COLLAB)).viewsPurged).toBe(false);
  });
});
