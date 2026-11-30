import { Collaboration, OfferVersion } from '@prisma/client';
import {
  offerHeadOf,
  partiesOf,
  RoomOffer,
  roomSubjectOf,
} from './room-subject';

const T0 = new Date('2026-12-01T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const OWNER = 'owner-1';
const CREATOR = 'creator-1';

function version(over: Partial<OfferVersion> = {}): OfferVersion {
  return {
    id: 'v-2',
    offerId: 'offer-1',
    number: 2,
    authorParty: 'CREATOR',
    format: 'SHORTS',
    pieces: 2,
    voucherName: '식사권',
    voucherValue: 40000,
    voucherPeople: 2,
    fixedCash: 30000,
    viewRatePerThousand: 2000,
    perViewCap: 60000,
    usageRights: 'NONE',
    idea: null,
    principles: [],
    seriesName: null,
    seriesFormat: null,
    seriesNote: null,
    deliveryDueDate: null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...over,
  };
}

function offer(over: Partial<RoomOffer> = {}): RoomOffer {
  return {
    id: 'offer-1',
    storeId: 'store-1',
    creatorId: CREATOR,
    applicationId: null,
    status: 'SENT',
    latestVersion: 2,
    turn: 'STORE',
    initiatedBy: 'STORE',
    endReason: null,
    endedBy: null,
    expiresAt: new Date(T0.getTime() + 3 * DAY),
    acceptedAt: null,
    paymentDueAt: null,
    declinedAt: null,
    respondedAt: null,
    closedAt: null,
    seenVersion: null,
    seenAt: null,
    kind: 'STANDARD',
    bidAmount: null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    store: { id: 'store-1', ownerId: OWNER },
    versions: [version()],
    ...over,
  };
}

const collaboration = { id: 'c-1' } as Collaboration;

describe('roomSubjectOf', () => {
  it('reads a room with a collaboration as a collaboration room, even when it also has an offer', () => {
    expect(roomSubjectOf({ collaboration, offer: offer() })).toEqual({
      kind: 'COLLABORATION',
      collaboration,
    });
  });

  it('reads a room with only an offer as an offer room with its store', () => {
    const o = offer();
    expect(roomSubjectOf({ collaboration: null, offer: o })).toEqual({
      kind: 'OFFER',
      offer: o,
      store: { id: 'store-1', ownerId: OWNER },
    });
  });

  it('throws for a room with neither, which the database check forbids', () => {
    expect(() => roomSubjectOf({ collaboration: null, offer: null })).toThrow();
  });
});

describe('partiesOf', () => {
  it('makes the store owner the commissioner of an offer room', () => {
    expect(
      partiesOf(roomSubjectOf({ collaboration: null, offer: offer() })),
    ).toEqual({
      kind: 'STORE_OFFER',
      commissionerId: OWNER,
      creatorId: CREATOR,
      storeId: 'store-1',
      campaignId: null,
    });
  });
});

describe('offerHeadOf', () => {
  it('summarizes the latest version with the largest cash the store may pay', () => {
    expect(offerHeadOf(offer(), CREATOR, T0)).toEqual({
      version: 2,
      format: 'SHORTS',
      pieces: 2,
      // 고정 현금 30,000 + 조회수 수당 상한 60,000.
      maxCashBurden: 90000,
      myTurn: false,
    });
  });

  it('gives the turn to the side the offer waits for', () => {
    expect(offerHeadOf(offer({ turn: 'STORE' }), OWNER, T0).myTurn).toBe(true);
    expect(offerHeadOf(offer({ turn: 'STORE' }), CREATOR, T0).myTurn).toBe(
      false,
    );
    expect(offerHeadOf(offer({ turn: 'CREATOR' }), CREATOR, T0).myTurn).toBe(
      true,
    );
  });

  it('gives no turn to an offer past its answer deadline', () => {
    const late = offer({
      turn: 'STORE',
      expiresAt: new Date(T0.getTime() - 1),
    });
    expect(offerHeadOf(late, OWNER, T0).myTurn).toBe(false);
    expect(offerHeadOf(late, CREATOR, T0).myTurn).toBe(false);
  });

  it('gives no turn to an ended offer', () => {
    for (const status of ['ACCEPTED', 'DECLINED', 'CANCELLED'] as const) {
      expect(offerHeadOf(offer({ status }), OWNER, T0).myTurn).toBe(false);
    }
  });

  it('counts no view pay when the version has no cap', () => {
    const o = offer({
      versions: [version({ perViewCap: null, viewRatePerThousand: null })],
    });
    expect(offerHeadOf(o, OWNER, T0).maxCashBurden).toBe(30000);
  });
});
