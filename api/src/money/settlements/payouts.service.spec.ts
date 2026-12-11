import { Logger } from '@nestjs/common';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { uuid, FakeMoneyDb } from '../../../test/support/fake-money-db';
import {
  FakeNotifications,
  FakeOperatorAlert,
  FakePayoutAccounts,
  FakePayoutPort,
} from '../../../test/support/fake-money-ports';
import { AppError } from '../../core/common/errors/app-error';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { payoutJobKey } from './job-keys';
import { PayoutsService } from './payouts.service';

const COLLAB = '33333333-3333-4333-8333-333333333333';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const OTHER_CREATOR = '88888888-8888-4888-8888-888888888888';
// 한국 시간 2026-12-08(화) 12:00. 정산이 확정된 날이다.
const SETTLED_TUE = new Date('2026-12-08T03:00:00.000Z');
// 설계: 정산 확정이 속한 주(월요일 0시 시작)의 다음 주 수요일 10:00(한국 시간) = 2026-12-16 01:00Z.
const PAYDAY_DEC_16 = new Date('2026-12-16T01:00:00.000Z');

function build(now = SETTLED_TUE) {
  const db = new FakeMoneyDb();
  db.addCollaboration({ id: COLLAB, creatorId: CREATOR });
  const accounts = new FakePayoutAccounts();
  const port = new FakePayoutPort();
  const alert = new FakeOperatorAlert();
  const notifications = new FakeNotifications();
  const jobs = new FakeJobScheduler(new JobHandlerRegistry());
  const clock = new FakeClock(now);
  const service = new PayoutsService(
    db.settlementsRepository,
    accounts as never,
    port,
    alert,
    notifications as never,
    jobs,
    clock,
  );
  return { db, accounts, port, alert, notifications, jobs, clock, service };
}

// 보안 로그가 시험 출력을 어지럽히지 않게 막는다. 로그 안에 계좌 정보가 없는지는 따로 본다.
function silenceLogs() {
  const lines: string[] = [];
  const keep = (line: unknown) => {
    if (typeof line === 'string') lines.push(line);
  };
  jest.spyOn(Logger.prototype, 'log').mockImplementation(keep);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(keep);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(keep);
  return lines;
}

afterEach(() => jest.restoreAllMocks());

describe('PayoutsService.request', () => {
  it('creates no row and no job for a zero-won payout', async () => {
    const { db, jobs, service } = build();

    await expect(
      service.request(COLLAB, 0, 'settle-payout:c', SETTLED_TUE),
    ).resolves.toBeNull();

    expect(db.payouts).toEqual([]);
    expect(jobs.jobs).toEqual([]);
  });

  it('schedules the transfer for next weeks Wednesday 10:00 KST and not for today', async () => {
    const { db, jobs, service } = build();

    const row = await service.request(
      COLLAB,
      25000,
      'settle-payout:c',
      SETTLED_TUE,
    );

    expect(row?.scheduledFor).toEqual(PAYDAY_DEC_16);
    expect(db.payouts[0].status).toBe('PENDING');
    expect(jobs.pending()).toHaveLength(1);
    expect(jobs.pending()[0]).toMatchObject({
      name: 'payout-send',
      runAt: PAYDAY_DEC_16,
      jobKey: payoutJobKey(row!.id),
      payload: { payoutId: row!.id },
    });
  });

  it('pays on the same Wednesday for a settlement late on Sunday and a week later for early Monday', async () => {
    const { db, service } = build();

    // 일요일 23:59 KST: 아직 그 주다.
    await service.request(
      COLLAB,
      1000,
      'k-sun',
      new Date('2026-12-13T14:59:00.000Z'),
      {} as never,
    );
    // 월요일 00:00 KST: 새 주의 시작이라 그다음 주 수요일이다.
    await service.request(
      COLLAB,
      2000,
      'k-mon',
      new Date('2026-12-13T15:00:00.000Z'),
      {} as never,
    );

    expect(db.payouts.map((p) => p.scheduledFor.toISOString())).toEqual([
      '2026-12-16T01:00:00.000Z',
      '2026-12-23T01:00:00.000Z',
    ]);
  });

  it('follows the two worked examples of the account and settings design', async () => {
    const { db, service } = build();

    // 설계(계정·알림·설정 4장): 11월 10일(화) 확정 → 11월 18일(수), 11월 16일(월) 확정 → 11월 25일(수). 모두 10:00 KST.
    await service.request(
      COLLAB,
      1000,
      'k-tue',
      new Date('2026-11-10T03:00:00.000Z'),
      {} as never,
    );
    await service.request(
      COLLAB,
      2000,
      'k-mon',
      new Date('2026-11-16T03:00:00.000Z'),
      {} as never,
    );

    expect(db.payouts.map((p) => p.scheduledFor.toISOString())).toEqual([
      '2026-11-18T01:00:00.000Z',
      '2026-11-25T01:00:00.000Z',
    ]);
  });

  it('only creates the row inside the callers transaction and leaves the job for after the commit', async () => {
    const { jobs, service } = build();

    await service.request(
      COLLAB,
      25000,
      'settle-payout:c',
      SETTLED_TUE,
      {} as never,
    );

    expect(jobs.jobs).toEqual([]);
  });

  it('keeps one row and one job when the same key is requested twice', async () => {
    const { db, jobs, service } = build();

    await service.request(COLLAB, 25000, 'settle-payout:c', SETTLED_TUE);
    await service.request(COLLAB, 25000, 'settle-payout:c', SETTLED_TUE);

    expect(db.payouts).toHaveLength(1);
    expect(jobs.jobs).toHaveLength(1);
  });
});

describe('PayoutsService.send', () => {
  async function pendingPayout(ctx: ReturnType<typeof build>, amount = 25000) {
    const row = await ctx.service.request(
      COLLAB,
      amount,
      'settle-payout:c',
      SETTLED_TUE,
      {} as never,
    );
    return row!;
  }

  it('sends the amount once with the payout key, marks it done and tells the creator', async () => {
    silenceLogs();
    const ctx = build();
    const payout = await pendingPayout(ctx);

    await ctx.service.send(payout.id);

    expect(ctx.port.calls).toHaveLength(1);
    expect(ctx.port.calls[0]).toMatchObject({
      amount: 25000,
      idempotencyKey: `payout:${payout.id}`,
    });
    expect(ctx.db.payouts[0]).toMatchObject({
      status: 'DONE',
      externalId: `ext-payout:${payout.id}`,
    });
    expect(ctx.notifications.sent).toHaveLength(1);
    expect(ctx.notifications.sent[0]).toMatchObject({
      userId: CREATOR,
      kind: 'PAYOUT_DONE',
      params: { amount: 25000 },
      dedupeKey: `payout-done:${payout.id}`,
    });
  });

  it('sends nothing more when the same job runs again, and the notice stays one', async () => {
    silenceLogs();
    const ctx = build();
    const payout = await pendingPayout(ctx);

    await ctx.service.send(payout.id);
    await ctx.service.send(payout.id);
    await ctx.service.send(payout.id);

    expect(ctx.port.calls).toHaveLength(1);
    expect(ctx.notifications.sent).toHaveLength(1);
  });

  it('finishes only the notice when the transfer went out but the process died before notifying', async () => {
    silenceLogs();
    const ctx = build();
    const payout = await pendingPayout(ctx);
    ctx.db.payouts[0].status = 'DONE';

    await ctx.service.send(payout.id);

    expect(ctx.port.calls).toEqual([]);
    expect(ctx.notifications.sent).toHaveLength(1);
  });

  it('does nothing for a payout that does not exist', async () => {
    const ctx = build();

    await ctx.service.send(uuid());

    expect(ctx.port.calls).toEqual([]);
  });

  it('leaves the payout pending without any error when the creator has no account yet', async () => {
    const ctx = build();
    const payout = await pendingPayout(ctx);
    ctx.accounts.account = null;

    await ctx.service.send(payout.id);

    expect(ctx.port.calls).toEqual([]);
    expect(ctx.db.payouts[0].status).toBe('PENDING');
  });

  it('treats an account that cannot be opened like a missing account', async () => {
    silenceLogs();
    const ctx = build();
    const payout = await pendingPayout(ctx);
    ctx.accounts.throws = new AppError('INTERNAL', '키가 없어요.');

    await ctx.service.send(payout.id);

    expect(ctx.port.calls).toEqual([]);
    expect(ctx.db.payouts[0].status).toBe('PENDING');
  });

  it('lets an unexpected account error through so the queue tries again', async () => {
    const ctx = build();
    const payout = await pendingPayout(ctx);
    ctx.accounts.throws = new Error('db down');

    await expect(ctx.service.send(payout.id)).rejects.toThrow('db down');
  });

  it('marks the payout failed, alerts the operator and never resends it by itself', async () => {
    silenceLogs();
    const ctx = build();
    const payout = await pendingPayout(ctx);
    ctx.port.mode = 'fail';

    await expect(ctx.service.send(payout.id)).resolves.toBeUndefined();
    ctx.port.mode = 'ok';
    await ctx.service.send(payout.id);

    expect(ctx.db.payouts[0].status).toBe('FAILED');
    expect(ctx.alert.alerts).toHaveLength(1);
    expect(ctx.alert.alerts[0].body).toContain(payout.id);
    // 두 번째 실행은 FAILED라 아무것도 보내지 않는다(운영 명령 retry-payout만 다시 연다).
    expect(ctx.port.calls).toHaveLength(1);
    expect(ctx.notifications.sent).toEqual([]);
  });

  it('sends a reopened failed payout again with the same key', async () => {
    silenceLogs();
    const ctx = build();
    const payout = await pendingPayout(ctx);
    ctx.port.mode = 'fail';
    await ctx.service.send(payout.id);
    ctx.port.mode = 'ok';

    await expect(ctx.service.reopenFailed(payout.id)).resolves.toBe(true);
    await ctx.service.send(payout.id);

    expect(ctx.db.payouts[0].status).toBe('DONE');
    expect(ctx.port.calls.map((c) => c.idempotencyKey)).toEqual([
      `payout:${payout.id}`,
      `payout:${payout.id}`,
    ]);
  });

  it('refuses to reopen a payout that is not failed', async () => {
    const ctx = build();
    const payout = await pendingPayout(ctx);

    await expect(ctx.service.reopenFailed(payout.id)).resolves.toBe(false);
  });

  it('still records the failure when the operator alert fails', async () => {
    silenceLogs();
    const ctx = build();
    const payout = await pendingPayout(ctx);
    ctx.port.mode = 'fail';
    ctx.alert.failWith = new Error('mail down');

    await expect(ctx.service.send(payout.id)).resolves.toBeUndefined();

    expect(ctx.db.payouts[0].status).toBe('FAILED');
  });

  it('rethrows an unexpected transfer error and keeps the payout pending for the retry', async () => {
    silenceLogs();
    const ctx = build();
    const payout = await pendingPayout(ctx);
    ctx.port.mode = 'error';

    await expect(ctx.service.send(payout.id)).rejects.toThrow('timeout');

    expect(ctx.db.payouts[0].status).toBe('PENDING');
    expect(ctx.alert.alerts).toEqual([]);
  });

  it('sends the same key again when only the DONE update failed, so the money leaves once', async () => {
    silenceLogs();
    const ctx = build();
    const payout = await pendingPayout(ctx);
    ctx.db.settlementsRepository.failMarkPayoutDone = true;

    await expect(ctx.service.send(payout.id)).rejects.toThrow('db down');
    ctx.db.settlementsRepository.failMarkPayoutDone = false;
    await ctx.service.send(payout.id);

    expect(ctx.port.calls).toHaveLength(2);
    expect(ctx.port.sentKeys.size).toBe(1);
    expect(ctx.db.payouts[0].status).toBe('DONE');
    expect(ctx.notifications.sent).toHaveLength(1);
  });

  it('keeps the account number and holder name out of every log line', async () => {
    const lines = silenceLogs();
    const ctx = build();
    const payout = await pendingPayout(ctx);

    await ctx.service.send(payout.id);

    expect(lines.some((l) => l.includes('PAYOUT_RESULT'))).toBe(true);
    for (const line of lines) {
      expect(line).not.toContain('0000000000000');
      expect(line).not.toContain('테스트');
    }
  });
});

describe('PayoutsService.flushPending', () => {
  // 한국 시간 2026-12-11(금) 12:00.
  const FRIDAY = new Date('2026-12-11T03:00:00.000Z');

  it('moves an overdue pending payout to the next Wednesday and sends no money', async () => {
    silenceLogs();
    const ctx = build(FRIDAY);
    const old = await ctx.service.request(
      COLLAB,
      25000,
      'k1',
      new Date('2026-12-01T03:00:00.000Z'),
    );
    expect(old?.scheduledFor.toISOString()).toBe('2026-12-09T01:00:00.000Z');

    await ctx.service.flushPending(CREATOR);

    expect(ctx.db.payouts[0].scheduledFor).toEqual(PAYDAY_DEC_16);
    // 같은 키의 옛 작업은 지우고 새 시각으로 다시 올라가 있다.
    expect(ctx.jobs.pending()).toHaveLength(1);
    expect(ctx.jobs.pending()[0].runAt).toEqual(PAYDAY_DEC_16);
    expect(ctx.port.calls).toEqual([]);
  });

  it('leaves payouts that are not yet due, already done, or another creators alone', async () => {
    silenceLogs();
    const ctx = build(FRIDAY);
    ctx.db.addCollaboration({
      id: '55555555-5555-4555-8555-555555555555',
      creatorId: OTHER_CREATOR,
    });
    const future = await ctx.service.request(COLLAB, 1000, 'k-future', FRIDAY);
    const done = await ctx.service.request(
      COLLAB,
      2000,
      'k-done',
      new Date('2026-12-01T03:00:00.000Z'),
      {} as never,
    );
    ctx.db.payouts.find((p) => p.id === done!.id)!.status = 'DONE';
    const other = await ctx.service.request(
      '55555555-5555-4555-8555-555555555555',
      3000,
      'k-other',
      new Date('2026-12-01T03:00:00.000Z'),
      {} as never,
    );
    const before = ctx.db.payouts.map((p) => p.scheduledFor.getTime());

    await ctx.service.flushPending(CREATOR);

    expect(ctx.db.payouts.map((p) => p.scheduledFor.getTime())).toEqual(before);
    expect(future?.scheduledFor).toEqual(PAYDAY_DEC_16);
    expect(other).not.toBeNull();
  });

  it('keeps a payday that is still ahead on Wednesday morning before 10:00', async () => {
    silenceLogs();
    // 한국 시간 2026-12-16(수) 09:59. 오늘 10:00이 아직 앞에 있다.
    const ctx = build(new Date('2026-12-16T00:59:00.000Z'));
    await ctx.service.request(
      COLLAB,
      25000,
      'k1',
      new Date('2026-12-01T03:00:00.000Z'),
      {} as never,
    );

    await ctx.service.flushPending(CREATOR);

    expect(ctx.db.payouts[0].scheduledFor).toEqual(PAYDAY_DEC_16);
  });

  it('moves a payout whose payday has just passed to the following Wednesday', async () => {
    silenceLogs();
    // 한국 시간 2026-12-16(수) 10:01.
    const ctx = build(new Date('2026-12-16T01:01:00.000Z'));
    await ctx.service.request(
      COLLAB,
      25000,
      'k1',
      new Date('2026-12-01T03:00:00.000Z'),
      {} as never,
    );

    await ctx.service.flushPending(CREATOR);

    expect(ctx.db.payouts[0].scheduledFor.toISOString()).toBe(
      '2026-12-23T01:00:00.000Z',
    );
  });

  it('runs when the creator registers an account, after onModuleInit subscribed', async () => {
    silenceLogs();
    const ctx = build(FRIDAY);
    await ctx.service.request(
      COLLAB,
      25000,
      'k1',
      new Date('2026-12-01T03:00:00.000Z'),
      {} as never,
    );
    ctx.service.onModuleInit();

    await ctx.accounts.register(CREATOR);

    expect(ctx.db.payouts[0].scheduledFor).toEqual(PAYDAY_DEC_16);
    expect(ctx.port.calls).toEqual([]);
  });
});
