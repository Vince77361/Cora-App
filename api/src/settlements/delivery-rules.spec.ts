import {
  decideDeliveryConfirm,
  DELIVERY_CONFIRM_HOURS,
  deliveryConfirmDueAt,
  decideDeliveryDispute,
  DELIVERY_RESUME_GRACE_HOURS,
  extendedConfirmDueAt,
  deliveryGateOf,
  isDeliveryOverdue,
  isOverduePending,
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

describe('isOverduePending', () => {
  const due = new Date('2026-12-03T03:00:00.000Z');
  const row = { status: 'PENDING' as const, confirmDueAt: due };
  it('is true only for a pending row past its due time in a collaboration that is counting', () => {
    expect(isOverduePending(row, 'COUNTING', due)).toBe(true);
    expect(isOverduePending(row, 'COUNTING', new Date(due.getTime() - 1))).toBe(
      false,
    );
    // 멈춘 협업은 읽을 때 확인하지 않는다: 멈춘 동안 사장님이 이의할 기회를 잃지 않게.
    expect(isOverduePending(row, 'HALTED', due)).toBe(false);
    for (const stage of ['FUNDED', 'SETTLED', 'REFUNDED'] as const) {
      expect(isOverduePending(row, stage, due)).toBe(false);
    }
    expect(
      isOverduePending({ ...row, status: 'CONFIRMED' }, 'COUNTING', due),
    ).toBe(false);
  });
});

describe('decideDeliveryDispute', () => {
  const due = new Date('2026-12-03T03:00:00.000Z');
  const row = { status: 'PENDING' as const, confirmDueAt: due };
  const before = new Date(due.getTime() - 1000);
  const input = { collaboration: base, row, userId: OWNER, now: before };

  it('lets the commissioning store dispute a pending delivery before the deadline', () => {
    expect(decideDeliveryDispute(input)).toBe('ok');
  });

  it('hides the collaboration from a stranger and forbids the creator', () => {
    expect(decideDeliveryDispute({ ...input, userId: 'x' })).toBe('not_found');
    expect(decideDeliveryDispute({ ...input, collaboration: null })).toBe(
      'not_found',
    );
    expect(decideDeliveryDispute({ ...input, userId: CREATOR })).toBe(
      'forbidden',
    );
  });

  it('conflicts from the deadline on, after a decision and for a brand contract or a stage that is not counting', () => {
    expect(decideDeliveryDispute({ ...input, now: due })).toBe('conflict');
    for (const status of ['CONFIRMED', 'DISPUTED'] as const) {
      expect(decideDeliveryDispute({ ...input, row: { ...row, status } })).toBe(
        'conflict',
      );
    }
    expect(decideDeliveryDispute({ ...input, row: null })).toBe('conflict');
    expect(
      decideDeliveryDispute({
        ...input,
        collaboration: { ...base, kind: 'BRAND_CONTRACT' },
      }),
    ).toBe('conflict');
    for (const stage of ['FUNDED', 'HALTED', 'SETTLED'] as const) {
      expect(
        decideDeliveryDispute({
          ...input,
          collaboration: { ...base, stage },
        }),
      ).toBe('conflict');
    }
  });
});

describe('deliveryGateOf', () => {
  const due = new Date('2026-12-03T03:00:00.000Z');
  const row = (status: 'PENDING' | 'CONFIRMED' | 'DISPUTED') => ({
    status,
    confirmDueAt: due,
  });

  it('treats a collaboration without a confirmation row as confirmed', () => {
    expect(deliveryGateOf(null, due)).toBe('proceed');
  });

  it('lets a confirmed delivery through whatever the clock says', () => {
    expect(deliveryGateOf(row('CONFIRMED'), new Date(0))).toBe('proceed');
  });

  it('asks to confirm in place once the pending deadline has passed and waits before it', () => {
    expect(deliveryGateOf(row('PENDING'), due)).toBe('auto_confirm');
    expect(deliveryGateOf(row('PENDING'), new Date(due.getTime() + 1))).toBe(
      'auto_confirm',
    );
    expect(deliveryGateOf(row('PENDING'), new Date(due.getTime() - 1))).toBe(
      'wait',
    );
  });

  it('blocks a disputed delivery even long after the deadline', () => {
    expect(deliveryGateOf(row('DISPUTED'), new Date(due.getTime() + 9e9))).toBe(
      'blocked',
    );
  });
});

describe('extendedConfirmDueAt', () => {
  const now = new Date('2026-12-02T03:00:00.000Z');

  it('gives at least 24 hours after the resume when the original deadline is closer', () => {
    expect(DELIVERY_RESUME_GRACE_HOURS).toBe(24);
    // 이미 지난 기한도, 24시간보다 가까운 기한도 지금 + 24시간이 된다.
    expect(
      extendedConfirmDueAt(new Date('2026-12-01T00:00:00.000Z'), now),
    ).toEqual(new Date('2026-12-03T03:00:00.000Z'));
    expect(
      extendedConfirmDueAt(new Date('2026-12-02T20:00:00.000Z'), now),
    ).toEqual(new Date('2026-12-03T03:00:00.000Z'));
  });

  it('keeps the original deadline when it is already later than 24 hours away', () => {
    const later = new Date('2026-12-04T03:00:00.000Z');
    expect(extendedConfirmDueAt(later, now)).toEqual(later);
  });
});
