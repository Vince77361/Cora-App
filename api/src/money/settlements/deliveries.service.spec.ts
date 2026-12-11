import { Logger } from '@nestjs/common';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { FakeMoneyDb } from '../../../test/support/fake-money-db';
import {
  FakeNotifications,
  FakeOperatorAlert,
} from '../../../test/support/fake-money-ports';
import { AppError } from '../../core/common/errors/app-error';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { DeliveriesService } from './deliveries.service';
import {
  DELIVERY_DISPUTED_HALT_REASON,
  deliveryAutoConfirmJobKey,
  haltedNoticeKey,
  settleJobKey,
} from './job-keys';

const COLLAB = '33333333-3333-4333-8333-333333333333';
const STORE = '11111111-1111-4111-8111-111111111111';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const STRANGER = '99999999-0000-4000-8000-000000000000';
const HOUR = 60 * 60 * 1000;
// 한국 시간 2026-12-08 12:00. 링크를 제출한 때다.
const SUBMITTED = new Date('2026-12-08T03:00:00.000Z');
// 설계 24장: 확인 기한은 제출 + 48시간이다.
const DUE = new Date(SUBMITTED.getTime() + 48 * HOUR);

async function build(
  options: {
    method?: 'NONE' | 'FIXED' | 'PER_VIEW' | 'FIXED_AND_PER_VIEW';
    stage?: 'FUNDED' | 'COUNTING' | 'HALTED' | 'SETTLED' | 'REFUNDED';
    kind?: 'STORE_OFFER' | 'BRAND_CONTRACT';
    now?: Date;
    row?: 'PENDING' | 'none';
    switchOn?: boolean | undefined;
    countingEndsAt?: Date | null;
  } = {},
) {
  const db = new FakeMoneyDb();
  db.addCollaboration({
    id: COLLAB,
    kind: options.kind ?? 'STORE_OFFER',
    stage: options.stage ?? 'COUNTING',
    settlementMethod: options.method ?? 'PER_VIEW',
    commissionerId: STORE,
    creatorId: CREATOR,
    storeId: '55555555-5555-4555-8555-555555555555',
    submittedAt: SUBMITTED,
    countingEndsAt:
      options.countingEndsAt === undefined
        ? new Date(SUBMITTED.getTime() + 7 * 24 * HOUR)
        : options.countingEndsAt,
  });
  if (options.row !== 'none') {
    await db.deliveriesRepository.createPending(COLLAB, DUE);
  }
  const clock = new FakeClock(options.now ?? SUBMITTED);
  const jobs = new FakeJobScheduler(new JobHandlerRegistry());
  const notifications = new FakeNotifications();
  const alert = new FakeOperatorAlert();
  const ended: string[] = [];
  const endings = {
    onEnded: (id: string) => {
      ended.push(id);
      return Promise.resolve();
    },
  };
  const stores = {
    getOfferCard: () =>
      Promise.resolve({ summary: { name: '하루 카페' }, coverPhotoPath: null }),
  };
  const config = {
    get: () => ('switchOn' in options ? options.switchOn : true),
  };
  const service = new DeliveriesService(
    db.collaborationsRepository,
    db.deliveriesRepository,
    db.settlementsRepository,
    endings as never,
    notifications as never,
    stores as never,
    jobs,
    clock,
    config as never,
    alert,
  );
  return { db, clock, jobs, notifications, alert, ended, service };
}

const rowOf = (db: FakeMoneyDb) => db.deliveries[0];
const stageOf = (db: FakeMoneyDb) => db.collaborations.get(COLLAB)?.stage;

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

async function conflictOf(promise: Promise<unknown>): Promise<AppError> {
  const error: unknown = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

describe('DeliveriesService submit side', () => {
  it('asks for a confirmation of store offers only and only while the switch is on', async () => {
    const on = await build();
    const off = await build({ switchOn: false });
    // 설정을 읽지 못해도(값 없음) 켜진 것으로 본다.
    const unset = await build({ switchOn: undefined });
    const brand = await build({ kind: 'BRAND_CONTRACT' });

    expect(on.service.requestsOnSubmit({ kind: 'STORE_OFFER' })).toBe(true);
    expect(off.service.requestsOnSubmit({ kind: 'STORE_OFFER' })).toBe(false);
    expect(unset.service.requestsOnSubmit({ kind: 'STORE_OFFER' })).toBe(true);
    expect(brand.service.requestsOnSubmit({ kind: 'BRAND_CONTRACT' })).toBe(
      false,
    );
  });

  it('creates the pending row with the deadline 48 hours after the submission', async () => {
    const { db, service } = await build({ row: 'none' });

    const dueAt = await service.requestOnSubmit(COLLAB, SUBMITTED, {} as never);

    expect(dueAt).toEqual(DUE);
    expect(rowOf(db)).toMatchObject({ status: 'PENDING', confirmDueAt: DUE });
  });

  it('schedules the auto confirmation at the deadline under one key per collaboration', async () => {
    const { jobs, service } = await build();

    await service.scheduleAutoConfirm(COLLAB, DUE);
    await service.scheduleAutoConfirm(COLLAB, DUE);

    expect(jobs.pending()).toHaveLength(1);
    expect(jobs.pending()[0]).toMatchObject({
      name: 'delivery-auto-confirm',
      runAt: DUE,
      jobKey: deliveryAutoConfirmJobKey(COLLAB),
    });
  });
});

describe('DeliveriesService.confirmByCommissioner', () => {
  it('confirms for the store, tells the creator with the store name and cancels the auto job', async () => {
    const { db, jobs, notifications, service } = await build();
    await service.scheduleAutoConfirm(COLLAB, DUE);

    await service.confirmByCommissioner(STORE, COLLAB);

    expect(rowOf(db)).toMatchObject({
      status: 'CONFIRMED',
      confirmedBy: 'COMMISSIONER',
    });
    expect(jobs.pending()).toEqual([]);
    expect(notifications.sent).toHaveLength(1);
    expect(notifications.sent[0]).toMatchObject({
      userId: CREATOR,
      kind: 'DELIVERY_CONFIRMED',
      actor: { userId: STORE, name: '하루 카페' },
      dedupeKey: `delivery-confirmed:${COLLAB}`,
    });
    // 돈이 있는 오퍼는 확인만으로 끝나지 않는다: 단계는 그대로이고 정산은 정산 작업이 한다.
    expect(stageOf(db)).toBe('COUNTING');
  });

  it('ends a voucher-only collaboration at once and makes its archive rows in the same step', async () => {
    const { db, ended, service } = await build({ method: 'NONE' });

    await service.confirmByCommissioner(STORE, COLLAB);

    expect(stageOf(db)).toBe('SETTLED');
    expect(ended).toEqual([COLLAB]);
    expect(db.ledger.rows).toEqual([]);
  });

  it('answers 409 to the second press and changes nothing', async () => {
    const { db, notifications, service } = await build();
    await service.confirmByCommissioner(STORE, COLLAB);

    const error = await conflictOf(
      service.confirmByCommissioner(STORE, COLLAB),
    );

    expect(error.code).toBe('CONFLICT');
    expect(notifications.sent).toHaveLength(1);
    expect(rowOf(db).confirmedBy).toBe('COMMISSIONER');
  });

  it('hides the collaboration from a stranger and from a malformed id with 404', async () => {
    const { service } = await build();

    expect(
      (await conflictOf(service.confirmByCommissioner(STRANGER, COLLAB))).code,
    ).toBe('NOT_FOUND');
    expect(
      (await conflictOf(service.confirmByCommissioner(STORE, 'not-a-uuid')))
        .code,
    ).toBe('NOT_FOUND');
  });

  it('forbids the creator from confirming their own delivery', async () => {
    const { db, service } = await build();

    const error = await conflictOf(
      service.confirmByCommissioner(CREATOR, COLLAB),
    );

    expect(error.code).toBe('FORBIDDEN');
    expect(rowOf(db).status).toBe('PENDING');
  });

  it.each(['HALTED', 'FUNDED', 'SETTLED'] as const)(
    'answers 409 when the collaboration is %s',
    async (stage) => {
      const { db, service } = await build({ stage });

      const error = await conflictOf(
        service.confirmByCommissioner(STORE, COLLAB),
      );

      expect(error.code).toBe('CONFLICT');
      expect(rowOf(db).status).toBe('PENDING');
    },
  );

  it('answers 409 when the confirmation row is missing, as for a submission before this rule', async () => {
    const { service } = await build({ row: 'none' });

    const error = await conflictOf(
      service.confirmByCommissioner(STORE, COLLAB),
    );

    expect(error.code).toBe('CONFLICT');
  });

  it('puts the settle job back at once when the measurement period had already ended', async () => {
    // 측정 7일이 끝난 뒤 사장님이 늦게 확인한 경우: 정산 작업은 기한 전이라 던지고 끝났을 수 있다.
    const now = new Date(SUBMITTED.getTime() + 8 * 24 * HOUR);
    const { jobs, service } = await build({ now });

    await service.confirmByCommissioner(STORE, COLLAB);

    expect(jobs.pending()).toHaveLength(1);
    expect(jobs.pending()[0]).toMatchObject({
      name: 'settle',
      payload: { collaborationId: COLLAB },
      runAt: now,
      jobKey: settleJobKey(COLLAB),
    });
  });

  it('does not add a settle job while the measurement is still running', async () => {
    const { jobs, service } = await build({
      now: new Date(SUBMITTED.getTime() + 24 * HOUR),
    });

    await service.confirmByCommissioner(STORE, COLLAB);

    expect(jobs.pending()).toEqual([]);
  });

  it('keeps the saved confirmation even when the notice cannot be written', async () => {
    const { db, notifications, service } = await build();
    notifications.failWith = new Error('db down');

    await service.confirmByCommissioner(STORE, COLLAB);

    expect(rowOf(db).status).toBe('CONFIRMED');
  });
});

describe('DeliveriesService.dispute', () => {
  it('stops the collaboration with the delivery reason, clears the jobs and tells the operator and both sides', async () => {
    const { db, jobs, notifications, alert, service } = await build();
    await service.scheduleAutoConfirm(COLLAB, DUE);
    await jobs.schedule(
      'settle',
      { collaborationId: COLLAB },
      DUE,
      settleJobKey(COLLAB),
    );

    await service.dispute(STORE, COLLAB, {
      reason: 'NOT_POSTED' as never,
      note: '  링크가 열리지 않아요  ',
    });
    // 메일은 기다리지 않고 보낸다: 시작된 호출이 끝나게 한 번 비운다.
    await new Promise((resolve) => setImmediate(resolve));

    expect(rowOf(db)).toMatchObject({
      status: 'DISPUTED',
      disputeNote: '링크가 열리지 않아요',
    });
    expect(db.collaborations.get(COLLAB)).toMatchObject({
      stage: 'HALTED',
      stageBeforeHalt: 'COUNTING',
      haltedReason: DELIVERY_DISPUTED_HALT_REASON,
    });
    expect(jobs.pending()).toEqual([]);
    expect(alert.alerts).toHaveLength(1);
    expect(alert.alerts[0].body).toContain(COLLAB);
    const key = haltedNoticeKey(
      COLLAB,
      db.collaborations.get(COLLAB)!.updatedAt,
    );
    expect(
      notifications.sent.map((n) => [n.userId, n.kind, n.dedupeKey]),
    ).toEqual([
      [STORE, 'COLLABORATION_HALTED', key],
      [CREATOR, 'COLLABORATION_HALTED', key],
    ]);
  });

  it('stores an empty note as no note', async () => {
    const { db, service } = await build();

    await service.dispute(STORE, COLLAB, {
      reason: 'NOT_POSTED' as never,
      note: '   ',
    });

    expect(rowOf(db).disputeNote).toBeNull();
  });

  it('allows the dispute one millisecond before the deadline', async () => {
    const { db, service } = await build({
      now: new Date(DUE.getTime() - 1),
    });

    await service.dispute(STORE, COLLAB, { reason: 'NOT_POSTED' as never });

    expect(rowOf(db).status).toBe('DISPUTED');
  });

  it('refuses from the deadline moment on and confirms the overdue row by itself instead', async () => {
    const { db, notifications, service } = await build({ now: DUE });

    const error = await conflictOf(
      service.dispute(STORE, COLLAB, { reason: 'NOT_POSTED' as never }),
    );

    expect(error.code).toBe('CONFLICT');
    expect(rowOf(db)).toMatchObject({
      status: 'CONFIRMED',
      confirmedBy: 'AUTO',
    });
    expect(stageOf(db)).toBe('COUNTING');
    expect(notifications.kinds()).toEqual(['CREATOR:DELIVERY_CONFIRMED']);
  });

  it('allows only one dispute', async () => {
    const { db, notifications, service } = await build();
    await service.dispute(STORE, COLLAB, { reason: 'NOT_POSTED' as never });

    const error = await conflictOf(
      service.dispute(STORE, COLLAB, { reason: 'NOT_POSTED' as never }),
    );

    expect(error.code).toBe('CONFLICT');
    expect(db.advances.filter((a) => a.to === 'HALTED')).toHaveLength(1);
    expect(notifications.sent).toHaveLength(2);
  });

  it('forbids the creator and hides the collaboration from a stranger', async () => {
    const { db, service } = await build();

    expect(
      (
        await conflictOf(
          service.dispute(CREATOR, COLLAB, { reason: 'NOT_POSTED' as never }),
        )
      ).code,
    ).toBe('FORBIDDEN');
    expect(
      (
        await conflictOf(
          service.dispute(STRANGER, COLLAB, { reason: 'NOT_POSTED' as never }),
        )
      ).code,
    ).toBe('NOT_FOUND');
    expect(rowOf(db).status).toBe('PENDING');
    expect(stageOf(db)).toBe('COUNTING');
  });
});

describe('DeliveriesService.autoConfirm', () => {
  it('skips before the deadline so the store can still dispute', async () => {
    const { db, service } = await build({ now: new Date(DUE.getTime() - 1) });

    await expect(service.autoConfirm(COLLAB)).resolves.toBe('skipped');

    expect(rowOf(db).status).toBe('PENDING');
  });

  it('confirms by AUTO at the deadline and tells the creator without a name', async () => {
    const { db, jobs, notifications, service } = await build({ now: DUE });
    await service.scheduleAutoConfirm(COLLAB, DUE);

    await expect(service.autoConfirm(COLLAB)).resolves.toBe('confirmed');

    expect(rowOf(db)).toMatchObject({
      status: 'CONFIRMED',
      confirmedBy: 'AUTO',
    });
    expect(notifications.sent[0].actor).toBeUndefined();
    expect(jobs.pending().map((j) => j.name)).not.toContain(
      'delivery-auto-confirm',
    );
  });

  it('confirms once however many times it runs', async () => {
    const { db, notifications, service } = await build({ now: DUE });

    await expect(service.autoConfirm(COLLAB)).resolves.toBe('confirmed');
    await expect(service.autoConfirm(COLLAB)).resolves.toBe('skipped');
    await expect(service.autoConfirm(COLLAB)).resolves.toBe('skipped');

    expect(notifications.sent).toHaveLength(1);
    expect(rowOf(db).confirmedBy).toBe('AUTO');
  });

  it('does nothing without a row, for a halted collaboration, and after a dispute', async () => {
    const none = await build({ now: DUE, row: 'none' });
    const halted = await build({ now: DUE, stage: 'HALTED' });
    const disputed = await build({ now: DUE });
    disputed.db.deliveries[0].status = 'DISPUTED';

    await expect(none.service.autoConfirm(COLLAB)).resolves.toBe('skipped');
    await expect(halted.service.autoConfirm(COLLAB)).resolves.toBe('skipped');
    await expect(disputed.service.autoConfirm(COLLAB)).resolves.toBe('skipped');

    expect(halted.db.deliveries[0].status).toBe('PENDING');
    expect(disputed.db.deliveries[0].status).toBe('DISPUTED');
  });

  it('settles a voucher-only collaboration in the same step as the confirmation', async () => {
    const { db, ended, service } = await build({ now: DUE, method: 'NONE' });

    await service.autoConfirm(COLLAB);

    expect(stageOf(db)).toBe('SETTLED');
    expect(ended).toEqual([COLLAB]);
  });
});

describe('DeliveriesService.assertDeliveryConfirmed (settlement gate)', () => {
  it('lets a collaboration without a row through, as one submitted before this rule', async () => {
    const { service } = await build({ row: 'none' });

    await expect(service.assertDeliveryConfirmed(COLLAB)).resolves.toBe(
      'proceed',
    );
  });

  it('lets a confirmed delivery through however late it is', async () => {
    const { db, service } = await build({
      now: new Date(DUE.getTime() + 99 * HOUR),
    });
    db.deliveries[0].status = 'CONFIRMED';

    await expect(service.assertDeliveryConfirmed(COLLAB)).resolves.toBe(
      'proceed',
    );
  });

  it('confirms an overdue pending row in place and then lets the money move', async () => {
    const { db, service } = await build({
      now: new Date(DUE.getTime() + HOUR),
    });

    await expect(service.assertDeliveryConfirmed(COLLAB)).resolves.toBe(
      'proceed',
    );

    expect(rowOf(db).confirmedBy).toBe('AUTO');
  });

  it('throws before the deadline so the queue tries again, and alerts only on the final attempt', async () => {
    const { alert, service } = await build({
      now: new Date(DUE.getTime() - HOUR),
    });

    await expect(
      service.assertDeliveryConfirmed(COLLAB, { finalAttempt: false }),
    ).rejects.toThrow('납품 확인이 끝나지 않아');
    expect(alert.alerts).toEqual([]);

    await expect(
      service.assertDeliveryConfirmed(COLLAB, { finalAttempt: true }),
    ).rejects.toThrow('납품 확인이 끝나지 않아');
    expect(alert.alerts).toHaveLength(1);
    expect(alert.alerts[0].body).toContain(COLLAB);
    expect(alert.alerts[0].body).toContain(DUE.toISOString());
  });

  it('still throws the gate error when the operator alert fails', async () => {
    const { alert, service } = await build({
      now: new Date(DUE.getTime() - HOUR),
    });
    alert.failWith = new Error('mail down');

    await expect(
      service.assertDeliveryConfirmed(COLLAB, { finalAttempt: true }),
    ).rejects.toThrow('납품 확인이 끝나지 않아');
  });

  it('blocks a disputed delivery without throwing, even after the stage came back to counting', async () => {
    const { db, service } = await build({
      now: new Date(DUE.getTime() + 99 * HOUR),
    });
    db.deliveries[0].status = 'DISPUTED';

    await expect(service.assertDeliveryConfirmed(COLLAB)).resolves.toBe(
      'blocked',
    );
  });

  it('keeps waiting when the overdue row cannot be auto-confirmed because the collaboration stopped', async () => {
    const { db, service } = await build({
      now: new Date(DUE.getTime() + HOUR),
      stage: 'HALTED',
    });

    await expect(service.assertDeliveryConfirmed(COLLAB)).rejects.toThrow(
      '납품 확인이 끝나지 않아',
    );
    expect(rowOf(db).status).toBe('PENDING');
  });
});

describe('DeliveriesService.settleOverdueOnRead', () => {
  it('confirms only the overdue counting rows and reports which ones', async () => {
    const { db, service } = await build({ now: DUE });
    const other = '44444444-4444-4444-8444-444444444444';
    db.addCollaboration({ id: other, stage: 'HALTED' });
    await db.deliveriesRepository.createPending(other, DUE);

    const settled = await service.settleOverdueOnRead([COLLAB, other]);

    expect(settled).toEqual([COLLAB]);
    expect(db.deliveries.find((d) => d.collaborationId === other)?.status).toBe(
      'PENDING',
    );
  });

  it('does nothing for an empty list and for rows that are not yet due', async () => {
    const { db, service } = await build({ now: new Date(DUE.getTime() - 1) });

    await expect(service.settleOverdueOnRead([])).resolves.toEqual([]);
    await expect(service.settleOverdueOnRead([COLLAB])).resolves.toEqual([]);

    expect(rowOf(db).status).toBe('PENDING');
  });

  it('keeps reading when one confirmation fails', async () => {
    const { db, service } = await build({ now: DUE });
    const other = '44444444-4444-4444-8444-444444444444';
    db.addCollaboration({ id: other, stage: 'COUNTING' });
    await db.deliveriesRepository.createPending(other, DUE);
    const real = service.autoConfirm.bind(service);
    jest
      .spyOn(service, 'autoConfirm')
      .mockImplementationOnce(() => Promise.reject(new Error('db down')))
      .mockImplementation(real);

    const settled = await service.settleOverdueOnRead([COLLAB, other]);

    expect(settled).toHaveLength(1);
  });
});

describe('DeliveriesService operator paths', () => {
  it('extends a pending deadline to at least 24 hours after the resume', async () => {
    const now = new Date(DUE.getTime() - 10 * HOUR);
    const { db, service } = await build({ now });

    const result = await service.extendPendingDue(COLLAB, {} as never);

    expect(result).toEqual({
      before: DUE,
      after: new Date(now.getTime() + 24 * HOUR),
    });
    expect(rowOf(db).confirmDueAt).toEqual(new Date(now.getTime() + 24 * HOUR));
  });

  it('never shortens a deadline that is already more than 24 hours away', async () => {
    const { db, service } = await build({ now: SUBMITTED });

    const result = await service.extendPendingDue(COLLAB, {} as never);

    expect(result).toEqual({ before: DUE, after: DUE });
    expect(rowOf(db).confirmDueAt).toEqual(DUE);
  });

  it('answers null when there is no pending row to extend', async () => {
    const none = await build({ row: 'none' });
    const confirmed = await build();
    confirmed.db.deliveries[0].status = 'CONFIRMED';

    await expect(
      none.service.extendPendingDue(COLLAB, {} as never),
    ).resolves.toBeNull();
    await expect(
      confirmed.service.extendPendingDue(COLLAB, {} as never),
    ).resolves.toBeNull();
  });

  it('moves the auto job to the extended deadline by cancelling the old one first', async () => {
    const { jobs, service } = await build();
    await service.scheduleAutoConfirm(COLLAB, DUE);
    const later = new Date(DUE.getTime() + 24 * HOUR);

    await service.rescheduleAutoConfirm(COLLAB, later);

    expect(jobs.pending()).toHaveLength(1);
    expect(jobs.pending()[0].runAt).toEqual(later);
  });

  it('resolves a disputed delivery by operator: a money offer goes back to counting', async () => {
    const { db, service } = await build({ stage: 'HALTED' });
    db.deliveries[0].status = 'DISPUTED';
    const collaboration = db.collaborations.get(COLLAB)!;

    await expect(
      service.confirmDisputedByOperator(collaboration, {} as never),
    ).resolves.toBe(true);

    expect(rowOf(db)).toMatchObject({
      status: 'CONFIRMED',
      confirmedBy: 'OPERATOR',
    });
    expect(stageOf(db)).toBe('COUNTING');
  });

  it('resolves a disputed voucher-only delivery by operator straight to settled', async () => {
    const { db, ended, service } = await build({
      stage: 'HALTED',
      method: 'NONE',
    });
    db.deliveries[0].status = 'DISPUTED';

    await service.confirmDisputedByOperator(
      db.collaborations.get(COLLAB)!,
      {} as never,
    );

    expect(stageOf(db)).toBe('SETTLED');
    expect(ended).toEqual([COLLAB]);
  });

  it('refuses to resolve a delivery that is not disputed', async () => {
    const { db, service } = await build({ stage: 'HALTED' });

    await expect(
      service.confirmDisputedByOperator(
        db.collaborations.get(COLLAB)!,
        {} as never,
      ),
    ).resolves.toBe(false);

    expect(stageOf(db)).toBe('HALTED');
  });

  it('tells the creator without a name after an operator confirmation', async () => {
    const { notifications, service } = await build();

    await service.afterOperatorConfirmed(COLLAB);

    expect(notifications.sent[0]).toMatchObject({
      userId: CREATOR,
      kind: 'DELIVERY_CONFIRMED',
    });
    expect(notifications.sent[0].actor).toBeUndefined();
  });

  it('reads the gate without confirming anything', async () => {
    const { db, service } = await build({ now: DUE });

    await expect(service.gateOf(COLLAB)).resolves.toEqual({
      gate: 'auto_confirm',
      confirmDueAt: DUE,
    });

    expect(rowOf(db).status).toBe('PENDING');
  });

  it('removes the row when a submission is undone, and is fine when there is none', async () => {
    const { db, service } = await build();

    await service.removeOnUndo(COLLAB, {} as never);
    await service.removeOnUndo(COLLAB, {} as never);

    expect(db.deliveries).toEqual([]);
  });
});
