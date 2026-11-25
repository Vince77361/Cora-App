import {
  decideDeliveryConfirm,
  DELIVERY_CONFIRM_HOURS,
  deliveryConfirmDueAt,
  isDeliveryOverdue,
  requestsDeliveryConfirmation,
  settlesOnDeliveryConfirm,
} from './delivery-rules';

const OWNER = 'owner';
const CREATOR = 'creator';
const base = {
  kind: 'STORE_OFFER' as const,
  stage: 'COUNTING' as const,
  commissionerId: OWNER,
  creatorId: CREATOR,
};
const pending = { status: 'PENDING' as const };

describe('deliveryConfirmDueAt', () => {
  it('is 48 hours after the submission', () => {
    expect(DELIVERY_CONFIRM_HOURS).toBe(48);
    expect(deliveryConfirmDueAt(new Date('2026-12-01T03:00:00.000Z'))).toEqual(
      new Date('2026-12-03T03:00:00.000Z'),
    );
  });
});

describe('requestsDeliveryConfirmation', () => {
  it('asks only store offers and only while the switch is on', () => {
    expect(requestsDeliveryConfirmation('STORE_OFFER', true)).toBe(true);
    expect(requestsDeliveryConfirmation('STORE_OFFER', false)).toBe(false);
    expect(requestsDeliveryConfirmation('BRAND_CONTRACT', true)).toBe(false);
  });
});

describe('settlesOnDeliveryConfirm', () => {
  it('ends only a voucher only collaboration, because it has no money to wait for', () => {
    expect(settlesOnDeliveryConfirm('NONE')).toBe(true);
    for (const method of ['FIXED', 'PER_VIEW', 'FIXED_AND_PER_VIEW'] as const) {
      expect(settlesOnDeliveryConfirm(method)).toBe(false);
    }
  });
});

describe('decideDeliveryConfirm', () => {
  it('lets the commissioning store confirm a pending delivery while counting', () => {
    expect(
      decideDeliveryConfirm({
        collaboration: base,
        row: pending,
        userId: OWNER,
      }),
    ).toBe('ok');
  });

  it('hides the collaboration from a stranger and from a missing collaboration', () => {
    expect(
      decideDeliveryConfirm({ collaboration: base, row: pending, userId: 'x' }),
    ).toBe('not_found');
    expect(
      decideDeliveryConfirm({ collaboration: null, row: null, userId: OWNER }),
    ).toBe('not_found');
  });

  it('forbids the creator, who receives the confirmation instead of giving it', () => {
    expect(
      decideDeliveryConfirm({
        collaboration: base,
        row: pending,
        userId: CREATOR,
      }),
    ).toBe('forbidden');
  });

  it('conflicts for a brand contract, a missing row, a settled row or a stage that is not counting', () => {
    const owner = { userId: OWNER };
    expect(
      decideDeliveryConfirm({
        collaboration: { ...base, kind: 'BRAND_CONTRACT' },
        row: pending,
        ...owner,
      }),
    ).toBe('conflict');
    expect(
      decideDeliveryConfirm({ collaboration: base, row: null, ...owner }),
    ).toBe('conflict');
    for (const status of ['CONFIRMED', 'DISPUTED'] as const) {
      expect(
        decideDeliveryConfirm({
          collaboration: base,
          row: { status },
          ...owner,
        }),
      ).toBe('conflict');
    }
    for (const stage of ['FUNDED', 'HALTED', 'SETTLED', 'REFUNDED'] as const) {
      expect(
        decideDeliveryConfirm({
          collaboration: { ...base, stage },
          row: pending,
          ...owner,
        }),
      ).toBe('conflict');
    }
  });
});

describe('isDeliveryOverdue', () => {
  const due = new Date('2026-12-03T03:00:00.000Z');
  it('is true from the due moment on, only for a pending row', () => {
    expect(
      isDeliveryOverdue(
        { status: 'PENDING', confirmDueAt: due },
        new Date('2026-12-03T02:59:59.999Z'),
      ),
    ).toBe(false);
    expect(
      isDeliveryOverdue({ status: 'PENDING', confirmDueAt: due }, due),
    ).toBe(true);
    expect(
      isDeliveryOverdue({ status: 'CONFIRMED', confirmDueAt: due }, due),
    ).toBe(false);
    expect(
      isDeliveryOverdue({ status: 'DISPUTED', confirmDueAt: due }, due),
    ).toBe(false);
  });
});
