import { OfferVersion } from '@prisma/client';
import * as offerTurn from '../../core/common/offer-turn';
import { OfferVersionModel } from './dto/offer-version.model';
import {
  changedFields,
  daysLeftToAnswer,
  defaultsOfVersion,
  endKind,
  endReasonSeenBy,
  endStatusOf,
  isCounter,
  partyOf,
  proposalExtras,
  proposalGroup,
  seenMarkFor,
  turnAfter,
  versionModelOf,
} from './proposal-rules';

const T0 = new Date('2026-12-01T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function version(over: Partial<OfferVersionModel> = {}): OfferVersionModel {
  return {
    number: 1,
    authorParty: 'STORE',
    terms: {
      format: 'REELS',
      countUnit: 'VIEW',
      pieces: 1,
      voucherName: '식사권',
      voucherValue: 40000,
      voucherPeople: 2,
      fixedCash: 0,
      viewRatePerThousand: 2000,
      perViewCap: 60000,
      usageRights: 'STORE_REPOST_3M',
      maxCashBurden: 60000,
      settlementMethod: 'PER_VIEW',
    },
    deliveryDueDate: null,
    idea: null,
    principles: [],
    series: null,
    createdAt: T0,
    ...over,
  };
}

function withTerms(
  base: OfferVersionModel,
  terms: Partial<OfferVersionModel['terms']>,
): OfferVersionModel {
  return {
    ...base,
    number: base.number + 1,
    terms: { ...base.terms, ...terms },
  };
}

describe('turnAfter', () => {
  it('gives the turn to the party that did not write the latest version', () => {
    expect(turnAfter('STORE')).toBe('CREATOR');
    expect(turnAfter('CREATOR')).toBe('STORE');
  });
});

describe('partyOf', () => {
  const offer = { creatorId: 'creator-1' };

  it('tells the store owner and the creator apart', () => {
    expect(partyOf(offer, 'owner-1', 'owner-1')).toBe('STORE');
    expect(partyOf(offer, 'creator-1', 'owner-1')).toBe('CREATOR');
  });

  it('returns null for someone who is not a party to the offer', () => {
    expect(partyOf(offer, 'stranger', 'owner-1')).toBeNull();
  });
});

describe('changedFields', () => {
  const first = version();

  it('lists nothing for the first version', () => {
    expect(changedFields(null, first)).toEqual([]);
  });

  it('lists nothing when the terms are the same', () => {
    expect(changedFields(first, { ...first, number: 2 })).toEqual([]);
  });

  it('lists the fields that changed between two versions', () => {
    const next: OfferVersionModel = {
      ...withTerms(first, {
        format: 'CARD_NEWS',
        voucherValue: 50000,
        fixedCash: 30000,
        perViewCap: 80000,
        usageRights: 'NONE',
      }),
      deliveryDueDate: '2026-12-20',
      idea: '신메뉴 소개',
      principles: ['사진은 밝게'],
      series: { name: '월간 한 컵', format: 'REELS', note: null },
    };
    expect(changedFields(first, next)).toEqual([
      'FORMAT',
      'VOUCHER',
      'FIXED_CASH',
      'VIEW_PAY',
      'USAGE_RIGHTS',
      'DELIVERY_DUE_DATE',
      'IDEA',
      'PRINCIPLES',
      'SERIES',
    ]);
  });

  it('lists only the field that changed', () => {
    expect(
      changedFields(first, withTerms(first, { fixedCash: 30000 })),
    ).toEqual(['FIXED_CASH']);
    expect(
      changedFields(first, withTerms(first, { viewRatePerThousand: 3000 })),
    ).toEqual(['VIEW_PAY']);
    expect(
      changedFields(first, withTerms(first, { voucherPeople: 3 })),
    ).toEqual(['VOUCHER']);
  });

  it('compares principles in order and the series by each part', () => {
    const a = { ...first, principles: ['a', 'b'] };
    expect(changedFields(a, { ...a, principles: ['a', 'b'] })).toEqual([]);
    expect(changedFields(a, { ...a, principles: ['b', 'a'] })).toEqual([
      'PRINCIPLES',
    ]);
    const s = { ...first, series: { name: '연재', format: null, note: null } };
    expect(
      changedFields(s, { ...s, series: { ...s.series, note: '메모' } }),
    ).toEqual(['SERIES']);
    expect(changedFields(s, { ...s, series: null })).toEqual(['SERIES']);
  });
});

describe('versionModelOf', () => {
  const row: OfferVersion = {
    id: 'v-1',
    offerId: 'o-1',
    number: 2,
    authorParty: 'CREATOR',
    format: 'REELS',
    pieces: 1,
    voucherName: null,
    voucherValue: null,
    voucherPeople: null,
    fixedCash: 30000,
    viewRatePerThousand: null,
    perViewCap: null,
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
  };

  it('keeps database-only columns out of the terms and derives the cash values', () => {
    const model = versionModelOf(row);
    expect(model.terms).toEqual({
      format: 'REELS',
      pieces: 1,
      voucherName: null,
      voucherValue: null,
      voucherPeople: null,
      fixedCash: 30000,
      viewRatePerThousand: null,
      perViewCap: null,
      usageRights: 'NONE',
      countUnit: 'VIEW',
      maxCashBurden: 30000,
      settlementMethod: 'FIXED',
    });
    expect(model).toMatchObject({
      number: 2,
      authorParty: 'CREATOR',
      series: null,
    });
  });

  it('returns the series only when one of its parts is set', () => {
    expect(versionModelOf({ ...row, seriesName: '월간 한 컵' }).series).toEqual(
      { name: '월간 한 컵', format: null, note: null },
    );
  });
});

describe('endStatusOf', () => {
  it('cancels when the writer of the latest version ends it and declines when the receiver does', () => {
    // 차례(turn)는 받은 쪽이다.
    expect(endStatusOf('STORE', 'STORE')).toBe('DECLINED');
    expect(endStatusOf('CREATOR', 'STORE')).toBe('CANCELLED');
    expect(endStatusOf('CREATOR', 'CREATOR')).toBe('DECLINED');
    expect(endStatusOf('STORE', 'CREATOR')).toBe('CANCELLED');
  });
});

describe('proposalExtras', () => {
  it('keeps the idea and principles only for the creator', () => {
    const input = { idea: ' 내 방식 ', principles: ['광고 티 안 내기'] };
    expect(proposalExtras('CREATOR', input)).toEqual({
      idea: '내 방식',
      principles: ['광고 티 안 내기'],
      series: null,
    });
    expect(proposalExtras('STORE', input)).toEqual({
      idea: null,
      principles: [],
      series: null,
    });
  });

  it('copies the series only for the creator', () => {
    const series = {
      name: '오늘의 한 컵',
      format: 'REELS',
      note: '아침',
    } as const;
    expect(proposalExtras('CREATOR', {}, series).series).toEqual(series);
    expect(proposalExtras('STORE', {}, series).series).toBeNull();
  });

  it('stores an empty idea as null', () => {
    expect(proposalExtras('CREATOR', { idea: '  ' })).toEqual({
      idea: null,
      principles: [],
      series: null,
    });
  });
});

describe('defaultsOfVersion', () => {
  it('fills blanks from the previous version terms', () => {
    const row = {
      format: 'REELS',
      voucherName: '식사권',
      voucherValue: 40000,
      voucherPeople: 2,
      viewRatePerThousand: 3000,
      perViewCap: 90000,
      usageRights: 'STORE_REPOST_6M',
    } as OfferVersion;
    expect(defaultsOfVersion(row)).toEqual({
      format: 'REELS',
      voucherName: '식사권',
      voucherValue: 40000,
      voucherPeople: 2,
      viewRatePerThousand: 3000,
      perViewCap: 90000,
      usageRights: 'STORE_REPOST_6M',
    });
  });
});

describe('proposalGroup', () => {
  it('is the shared turn rule that the conversation room head also uses', () => {
    expect(proposalGroup).toBe(offerTurn.proposalGroup);
  });
});

describe('endKind', () => {
  const base = {
    turn: 'CREATOR' as const,
    expiresAt: new Date(T0.getTime() + DAY),
    paymentDueAt: null,
    declinedAt: null,
  };

  it('calls an accepted offer agreed and a chosen end ended', () => {
    expect(endKind({ ...base, status: 'ACCEPTED' }, T0)).toBe('AGREED');
    expect(endKind({ ...base, status: 'DECLINED' }, T0)).toBe('ENDED');
    expect(endKind({ ...base, status: 'CANCELLED' }, T0)).toBe('ENDED');
    expect(endKind({ ...base, status: 'EXPIRED' }, T0)).toBe('EXPIRED');
  });

  it('calls an unanswered offer past its deadline expired even before it is stored', () => {
    const late = {
      ...base,
      status: 'SENT' as const,
      expiresAt: new Date(T0.getTime() - 1),
    };
    expect(endKind(late, T0)).toBe('EXPIRED');
  });

  it('is null while the offer is still open', () => {
    expect(endKind({ ...base, status: 'SENT' }, T0)).toBeNull();
  });

  it('calls an accepted offer whose payment time ran out expired', () => {
    const unpaid = {
      ...base,
      status: 'ACCEPTED' as const,
      paymentDueAt: new Date(T0.getTime() - 1),
    };
    expect(endKind(unpaid, T0)).toBe('EXPIRED');
  });
});

describe('endReasonSeenBy', () => {
  it('shows a block only to the side that blocked and an ordinary no-reason end to the other side', () => {
    const blocked = {
      endReason: 'BLOCKED' as const,
      endedBy: 'CREATOR' as const,
      declinedAt: null,
    };
    expect(endReasonSeenBy(blocked, 'CREATOR')).toBe('BLOCKED');
    expect(endReasonSeenBy(blocked, 'STORE')).toBe('NO_REASON');
    expect(
      endReasonSeenBy(
        { endReason: 'BLOCKED', endedBy: 'STORE', declinedAt: null },
        'CREATOR',
      ),
    ).toBe('NO_REASON');
  });

  it('shows a chosen reason to both sides as before', () => {
    const ended = {
      endReason: 'SCHEDULE' as const,
      endedBy: 'STORE' as const,
      declinedAt: null,
    };
    expect(endReasonSeenBy(ended, 'STORE')).toBe('SCHEDULE');
    expect(endReasonSeenBy(ended, 'CREATOR')).toBe('SCHEDULE');
    expect(
      endReasonSeenBy(
        { endReason: null, endedBy: null, declinedAt: null },
        'STORE',
      ),
    ).toBe(null);
  });

  it('hides a decline reason from the store', () => {
    const declined = {
      endReason: 'TERMS' as const,
      endedBy: 'CREATOR' as const,
      declinedAt: T0,
    };
    expect(endReasonSeenBy(declined, 'STORE')).toBe('NO_REASON');
  });

  it('shows the creator their own decline reason', () => {
    const declined = {
      endReason: 'TERMS' as const,
      endedBy: 'CREATOR' as const,
      declinedAt: T0,
    };
    expect(endReasonSeenBy(declined, 'CREATOR')).toBe('TERMS');
  });

  it("still shows a receiver's end reason to both sides when nothing was declined", () => {
    // 받은 쪽이 협의 종료(end)로 끝낸 DECLINED는 30초 거절이 아니라 declinedAt이 비어 있다.
    const endedByReceiver = {
      endReason: 'OTHER_PARTNER' as const,
      endedBy: 'CREATOR' as const,
      declinedAt: null,
    };
    expect(endReasonSeenBy(endedByReceiver, 'STORE')).toBe('OTHER_PARTNER');
    expect(endReasonSeenBy(endedByReceiver, 'CREATOR')).toBe('OTHER_PARTNER');
  });
});

describe('daysLeftToAnswer', () => {
  it('counts the days left, rounding up', () => {
    expect(daysLeftToAnswer(new Date(T0.getTime() + 2 * DAY), T0)).toBe(2);
    expect(daysLeftToAnswer(new Date(T0.getTime() + 2 * DAY + 1000), T0)).toBe(
      3,
    );
    expect(daysLeftToAnswer(new Date(T0.getTime() + DAY), T0)).toBe(1);
  });

  it('is zero for less than a day and for a deadline already passed', () => {
    expect(daysLeftToAnswer(new Date(T0.getTime() + DAY - 1), T0)).toBe(0);
    expect(daysLeftToAnswer(new Date(T0.getTime() - DAY), T0)).toBe(0);
  });
});

describe('isCounter', () => {
  it('is a counter proposal when the other party wrote version 2 or later', () => {
    expect(isCounter({ number: 2, authorParty: 'CREATOR' }, 'STORE')).toBe(
      true,
    );
    expect(isCounter({ number: 3, authorParty: 'STORE' }, 'CREATOR')).toBe(
      true,
    );
  });

  it('is not one for my own version or the first version', () => {
    expect(isCounter({ number: 2, authorParty: 'CREATOR' }, 'CREATOR')).toBe(
      false,
    );
    expect(isCounter({ number: 1, authorParty: 'STORE' }, 'CREATOR')).toBe(
      false,
    );
  });
});

describe('seenMarkFor', () => {
  const SEEN_AT = new Date('2026-12-01T03:04:05.000Z');
  // 판본 2를 크리에이터가 써서 차례는 사장님이다.
  const offer = (over: { seenVersion?: number | null } = {}) => ({
    turn: 'STORE' as const,
    latestVersion: 2,
    seenVersion: 2,
    seenAt: SEEN_AT,
    ...over,
  });

  it('tells the author of the latest version that the other side saw it', () => {
    expect(seenMarkFor(offer(), 'CREATOR')).toEqual({
      seenByCounterpart: true,
      seenAt: '2026-12-01T03:04:05.000Z',
    });
  });

  it('never shows the mark to the side whose turn it is', () => {
    expect(seenMarkFor(offer(), 'STORE')).toEqual({
      seenByCounterpart: false,
      seenAt: null,
    });
  });

  it('drops the mark when the seen version is not the latest one', () => {
    expect(seenMarkFor(offer({ seenVersion: 1 }), 'CREATOR')).toEqual({
      seenByCounterpart: false,
      seenAt: null,
    });
    expect(seenMarkFor(offer({ seenVersion: null }), 'CREATOR')).toEqual({
      seenByCounterpart: false,
      seenAt: null,
    });
  });
});
