import { CollaborationStage as S } from '@prisma/client';
import {
  canTransition,
  initialStoreOfferState,
  isMoneyHeld,
  storeInProgressStages,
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

  it('allows no transition for a brand contract', () => {
    // 광고주 통합으로 브랜드 계약 흐름은 없다. 남은 행은 소프트 삭제돼 있고, 어떤 길로 와도 움직이지 않아야 한다.
    const stages = Object.values(S);
    for (const from of stages) {
      for (const to of stages) {
        expect(canTransition('BRAND_CONTRACT', from, to)).toBe(false);
        expect(canTransition('BRAND_CONTRACT', from, to, from)).toBe(false);
      }
    }
  });

  it('keeps every store offer transition', () => {
    // 가게 전이 표 전체. 브랜드 갈래를 접으면서 가게 길이 하나라도 바뀌면 여기서 드러난다.
    const allowed = new Set([
      'AWAITING_PAYMENT>FUNDED',
      'AWAITING_PAYMENT>CANCELLED',
      'FUNDED>COUNTING',
      'FUNDED>SETTLED',
      'FUNDED>REFUNDED',
      'FUNDED>CANCELLED',
      'FUNDED>HALTED',
      'COUNTING>SETTLED',
      'COUNTING>HALTED',
      'HALTED>FUNDED',
      'HALTED>COUNTING',
      'HALTED>SETTLED',
      'HALTED>REFUNDED',
    ]);
    const stages = Object.values(S);
    for (const from of stages) {
      for (const to of stages) {
        expect([
          `${from}>${to}`,
          canTransition('STORE_OFFER', from, to),
        ]).toEqual([`${from}>${to}`, allowed.has(`${from}>${to}`)]);
      }
    }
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

  it('reports money held for a brand contract only while it is HALTED', () => {
    // 옛 브랜드 행은 소프트 삭제돼 읽는 길이 없지만, 멈춘 채 남은 돈은 여전히 보관 중으로 센다(공통 규칙).
    expect(isMoneyHeld('BRAND_CONTRACT', S.HALTED)).toBe(true);
    for (const stage of Object.values(S).filter((s) => s !== S.HALTED)) {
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
