import { CollaborationStage as S } from '@prisma/client';
import {
  brandProgress,
  canTransition,
  initialStoreOfferState,
  isMoneyHeld,
  negotiableStages,
  nextActionFor,
  preContractStages,
  storeInProgressStages,
  UNSECURED_BRAND_STAGES,
} from './collaboration-stage';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-01T00:00:00.000Z');

describe('canTransition', () => {
  it('allows the store path AWAITING_PAYMENT → FUNDED → COUNTING → SETTLED', () => {
    expect(canTransition('STORE_OFFER', S.AWAITING_PAYMENT, S.FUNDED)).toBe(
      true,
    );
    expect(canTransition('STORE_OFFER', S.FUNDED, S.COUNTING)).toBe(true);
    expect(canTransition('STORE_OFFER', S.COUNTING, S.SETTLED)).toBe(true);
  });

  it('lets a voucher-only offer go FUNDED → SETTLED directly', () => {
    expect(canTransition('STORE_OFFER', S.FUNDED, S.SETTLED)).toBe(true);
  });

  it('allows FUNDED → REFUNDED and FUNDED → CANCELLED but not COUNTING → CANCELLED', () => {
    expect(canTransition('STORE_OFFER', S.FUNDED, S.REFUNDED)).toBe(true);
    expect(canTransition('STORE_OFFER', S.FUNDED, S.CANCELLED)).toBe(true);
    expect(canTransition('STORE_OFFER', S.AWAITING_PAYMENT, S.CANCELLED)).toBe(
      true,
    );
    expect(canTransition('STORE_OFFER', S.COUNTING, S.CANCELLED)).toBe(false);
  });

  it('rejects skipping from AWAITING_PAYMENT to COUNTING', () => {
    expect(canTransition('STORE_OFFER', S.AWAITING_PAYMENT, S.COUNTING)).toBe(
      false,
    );
    expect(canTransition('STORE_OFFER', S.AWAITING_PAYMENT, S.SETTLED)).toBe(
      false,
    );
  });

  it('rejects leaving a finished store stage and brand stages on the store path', () => {
    for (const end of [S.SETTLED, S.REFUNDED, S.CANCELLED]) {
      expect(canTransition('STORE_OFFER', end, S.FUNDED)).toBe(false);
      expect(canTransition('STORE_OFFER', end, S.HALTED)).toBe(false);
    }
    expect(canTransition('STORE_OFFER', S.INQUIRY, S.MATCHED)).toBe(false);
  });

  it('allows the brand path in order and rejects GUIDED → APPROVED', () => {
    const path = [
      S.INQUIRY,
      S.MATCHED,
      S.NEGOTIATING,
      S.AGREED,
      S.CONTRACTED,
      S.GUIDED,
      S.REVIEWING,
      S.APPROVED,
      S.PUBLISHED,
      S.SETTLED,
    ];
    for (let i = 0; i < path.length - 1; i += 1) {
      expect(canTransition('BRAND_CONTRACT', path[i], path[i + 1])).toBe(true);
    }
    expect(canTransition('BRAND_CONTRACT', S.GUIDED, S.APPROVED)).toBe(false);
    expect(canTransition('BRAND_CONTRACT', S.AWAITING_PAYMENT, S.FUNDED)).toBe(
      false,
    );
  });

  it('sends an agreed brand contract back to negotiating when a new version comes before the payment', () => {
    expect(canTransition('BRAND_CONTRACT', S.AGREED, S.NEGOTIATING)).toBe(true);
    expect(canTransition('BRAND_CONTRACT', S.CONTRACTED, S.NEGOTIATING)).toBe(
      false,
    );
    expect(canTransition('STORE_OFFER', S.AGREED, S.NEGOTIATING)).toBe(false);
  });

  it('allows DROPPED only before the contract', () => {
    for (const from of [S.INQUIRY, S.MATCHED, S.NEGOTIATING, S.AGREED]) {
      expect(canTransition('BRAND_CONTRACT', from, S.DROPPED)).toBe(true);
    }
    expect(canTransition('BRAND_CONTRACT', S.CONTRACTED, S.DROPPED)).toBe(
      false,
    );
  });

  it('allows HALTED only from CONTRACTED onwards for brand contracts', () => {
    for (const from of [S.INQUIRY, S.MATCHED, S.NEGOTIATING, S.AGREED]) {
      expect(canTransition('BRAND_CONTRACT', from, S.HALTED)).toBe(false);
    }
    for (const from of [
      S.CONTRACTED,
      S.GUIDED,
      S.REVIEWING,
      S.APPROVED,
      S.PUBLISHED,
    ]) {
      expect(canTransition('BRAND_CONTRACT', from, S.HALTED)).toBe(true);
    }
    expect(canTransition('BRAND_CONTRACT', S.SETTLED, S.HALTED)).toBe(false);
  });

  it('allows HALTED from FUNDED and COUNTING for store offers', () => {
    expect(canTransition('STORE_OFFER', S.FUNDED, S.HALTED)).toBe(true);
    expect(canTransition('STORE_OFFER', S.COUNTING, S.HALTED)).toBe(true);
    expect(canTransition('STORE_OFFER', S.AWAITING_PAYMENT, S.HALTED)).toBe(
      false,
    );
  });

  it('leaves HALTED only to the stage before it, SETTLED or REFUNDED', () => {
    expect(canTransition('STORE_OFFER', S.HALTED, S.SETTLED)).toBe(true);
    expect(canTransition('STORE_OFFER', S.HALTED, S.REFUNDED)).toBe(true);
    expect(canTransition('STORE_OFFER', S.HALTED, S.COUNTING, S.COUNTING)).toBe(
      true,
    );
    expect(canTransition('STORE_OFFER', S.HALTED, S.FUNDED, S.COUNTING)).toBe(
      false,
    );
    expect(canTransition('STORE_OFFER', S.HALTED, S.CANCELLED)).toBe(false);
    expect(canTransition('BRAND_CONTRACT', S.HALTED, S.REFUNDED)).toBe(true);
    expect(
      canTransition('BRAND_CONTRACT', S.HALTED, S.GUIDED, S.REVIEWING),
    ).toBe(false);
    expect(
      canTransition('BRAND_CONTRACT', S.HALTED, S.REVIEWING, S.REVIEWING),
    ).toBe(true);
  });
});

describe('isMoneyHeld', () => {
  it('reports money held for FUNDED, COUNTING and HALTED store collaborations only', () => {
    for (const stage of [S.FUNDED, S.COUNTING, S.HALTED]) {
      expect(isMoneyHeld('STORE_OFFER', stage)).toBe(true);
    }
    for (const stage of [
      S.AWAITING_PAYMENT,
      S.SETTLED,
      S.REFUNDED,
      S.CANCELLED,
    ]) {
      expect(isMoneyHeld('STORE_OFFER', stage)).toBe(false);
    }
  });

  it('reports money held for brand CONTRACTED through PUBLISHED and HALTED', () => {
    for (const stage of [
      S.CONTRACTED,
      S.GUIDED,
      S.REVIEWING,
      S.APPROVED,
      S.PUBLISHED,
      S.HALTED,
    ]) {
      expect(isMoneyHeld('BRAND_CONTRACT', stage)).toBe(true);
    }
    for (const stage of [S.INQUIRY, S.AGREED, S.SETTLED, S.DROPPED]) {
      expect(isMoneyHeld('BRAND_CONTRACT', stage)).toBe(false);
    }
  });
});

describe('storeInProgressStages', () => {
  it('lists AWAITING_PAYMENT, FUNDED and COUNTING', () => {
    expect(storeInProgressStages).toEqual([
      S.AWAITING_PAYMENT,
      S.FUNDED,
      S.COUNTING,
    ]);
  });
});

const voucherOnly = {
  voucherName: '식사권',
  voucherValue: 40000,
  voucherPeople: 2,
  fixedCash: 0,
  viewRatePerThousand: null,
  perViewCap: null,
};
const withViewPay = {
  ...voucherOnly,
  viewRatePerThousand: 2000,
  perViewCap: 60000,
};

describe('initialStoreOfferState', () => {
  it('starts a zero burden offer as FUNDED and any paid offer as AWAITING_PAYMENT', () => {
    expect(initialStoreOfferState(voucherOnly, NOW)).toEqual({
      settlementMethod: 'NONE',
      stage: 'FUNDED',
      paymentDueAt: null,
      fundedAt: NOW,
      submitDueAt: new Date(NOW.getTime() + 14 * DAY),
    });
    expect(initialStoreOfferState(withViewPay, NOW)).toEqual({
      settlementMethod: 'PER_VIEW',
      stage: 'AWAITING_PAYMENT',
      paymentDueAt: new Date(NOW.getTime() + 3 * DAY),
      fundedAt: null,
      submitDueAt: null,
    });
    // 고정 현금만 있어도 낼 돈이 있으니 결제를 기다린다.
    expect(
      initialStoreOfferState({ ...voucherOnly, fixedCash: 30000 }, NOW),
    ).toMatchObject({ settlementMethod: 'FIXED', stage: 'AWAITING_PAYMENT' });
    expect(
      initialStoreOfferState({ ...withViewPay, fixedCash: 30000 }, NOW),
    ).toMatchObject({
      settlementMethod: 'FIXED_AND_PER_VIEW',
      stage: 'AWAITING_PAYMENT',
    });
  });
});

describe('initialStoreOfferState with an agreed delivery date', () => {
  it('uses the agreed date end as the submit deadline for a voucher-only offer', () => {
    expect(
      initialStoreOfferState(voucherOnly, NOW, '2026-12-20').submitDueAt,
    ).toEqual(new Date('2026-12-20T14:59:59.999Z'));
  });

  it('keeps the fourteen day deadline when the date is null', () => {
    expect(initialStoreOfferState(voucherOnly, NOW, null).submitDueAt).toEqual(
      new Date(NOW.getTime() + 14 * DAY),
    );
  });
});

describe('brandProgress', () => {
  it('maps every brand stage to the six step progress', () => {
    const table: [S, number, number | null, string | null][] = [
      [S.MATCHED, 1, 2, null],
      [S.NEGOTIATING, 2, 3, 'WAITING_OTHER_CONFIRM'],
      [S.AGREED, 2, 3, 'WAITING_CONTRACT'],
      [S.CONTRACTED, 3, 4, null],
      [S.GUIDED, 3, 4, null],
      [S.REVIEWING, 4, 5, null],
      [S.APPROVED, 5, 6, null],
      [S.PUBLISHED, 5, 6, null],
      [S.SETTLED, 6, null, null],
    ];
    for (const [stage, doneCount, current, currentNote] of table) {
      expect(brandProgress(stage)).toEqual({ doneCount, current, currentNote });
    }
  });

  it('has no progress for stages that are not on the six step line', () => {
    for (const stage of [
      S.INQUIRY,
      S.DROPPED,
      S.HALTED,
      S.FUNDED,
      S.REFUNDED,
    ]) {
      expect(brandProgress(stage)).toBeNull();
    }
  });
});

describe('nextActionFor', () => {
  it('asks me to respond while I have not confirmed and to sign once agreed', () => {
    expect(nextActionFor(S.MATCHED, true)).toBe('RESPOND_TERMS');
    expect(nextActionFor(S.NEGOTIATING, true)).toBe('RESPOND_TERMS');
    expect(nextActionFor(S.MATCHED, false)).toBeNull();
    expect(nextActionFor(S.NEGOTIATING, false)).toBeNull();
    expect(nextActionFor(S.AGREED, false)).toBe('SIGN_CONTRACT');
    expect(nextActionFor(S.AGREED, true)).toBe('SIGN_CONTRACT');
  });

  it('has nothing to do before the first match, after the contract and when stopped', () => {
    for (const stage of [
      S.INQUIRY,
      S.CONTRACTED,
      S.GUIDED,
      S.PUBLISHED,
      S.SETTLED,
      S.DROPPED,
      S.HALTED,
    ]) {
      expect(nextActionFor(stage, true)).toBeNull();
    }
  });
});

describe('UNSECURED_BRAND_STAGES', () => {
  it('lists the stages whose amount the campaign budget does not count', () => {
    expect(UNSECURED_BRAND_STAGES).toEqual([S.INQUIRY, S.DROPPED, S.REFUNDED]);
  });
});

describe('brand stage groups', () => {
  it('lists the stages before the contract in order', () => {
    expect(preContractStages).toEqual([
      S.INQUIRY,
      S.MATCHED,
      S.NEGOTIATING,
      S.AGREED,
    ]);
  });

  it('lists the stages where terms can still be negotiated, without INQUIRY', () => {
    expect(negotiableStages).toEqual([S.MATCHED, S.NEGOTIATING, S.AGREED]);
    for (const stage of negotiableStages) {
      expect(preContractStages).toContain(stage);
    }
  });

  it('lets every pre-contract stage be dropped', () => {
    for (const stage of preContractStages) {
      expect(canTransition('BRAND_CONTRACT', stage, S.DROPPED)).toBe(true);
    }
  });
});
