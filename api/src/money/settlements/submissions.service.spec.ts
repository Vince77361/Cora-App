import { Logger } from '@nestjs/common';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { FakeMoneyDb } from '../../../test/support/fake-money-db';
import {
  FakeNotifications,
  FakeOperatorAlert,
} from '../../../test/support/fake-money-ports';
import { submissionDeadlineJobKeys } from '../../collab/collaborations/collaboration-jobs';
import { AppError } from '../../core/common/errors/app-error';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { DeliveriesService } from './deliveries.service';
import {
  deliveryAutoConfirmJobKey,
  settleJobKey,
  snapshotJobKey,
} from './job-keys';
import { SubmissionsService } from './submissions.service';

const COLLAB = '33333333-3333-4333-8333-333333333333';
const STORE = '11111111-1111-4111-8111-111111111111';
const CREATOR = '22222222-2222-4222-8222-222222222222';
const STRANGER = '99999999-0000-4000-8000-000000000000';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// 한국 시간 2026-12-08(화) 12:00. 제출 기한은 그날 저녁이다.
const NOW = new Date('2026-12-08T03:00:00.000Z');
const URL = 'https://www.instagram.com/reel/C8abc123/';

function build(
  options: {
    method?: 'NONE' | 'FIXED' | 'PER_VIEW' | 'FIXED_AND_PER_VIEW';
    stage?: 'FUNDED' | 'COUNTING';
    dueAt?: Date | null;
    switchOn?: boolean;
    role?: 'CREATOR' | 'STORE';
    failSchedule?: boolean;
    owned?: boolean;
  } = {},
) {
  const db = new FakeMoneyDb();
  db.addCollaboration({
    id: COLLAB,
    stage: options.stage ?? 'FUNDED',
    settlementMethod: options.method ?? 'PER_VIEW',
    commissionerId: STORE,
    creatorId: CREATOR,
    terms: { format: 'REELS', fixedCash: 0 },
    submitDueAt:
      options.dueAt === undefined
        ? new Date(NOW.getTime() + 6 * HOUR)
        : options.dueAt,
  });
  const clock = new FakeClock(NOW);
  const jobs = new FakeJobScheduler(new JobHandlerRegistry());
  // 정산 작업 등록에서 큐가 죽은 경우를 만든다(앞선 조회수 작업은 이미 올라가 있다).
  const queue = { down: options.failSchedule ?? false };
  const real = jobs.schedule.bind(jobs);
  jobs.schedule = (name, payload, runAt, key) =>
    queue.down && (name === 'settle' || name === 'delivery-auto-confirm')
      ? Promise.reject(new Error('queue down'))
      : real(name, payload, runAt, key);
  const notifications = new FakeNotifications();
  const ended: string[] = [];
  const endings = {
    onEnded: (id: string) => {
      ended.push(id);
      return Promise.resolve();
    },
  };
  const deliveries = new DeliveriesService(
    db.collaborationsRepository,
    db.deliveriesRepository,
    db.settlementsRepository,
    endings as never,
    notifications as never,
    {} as never,
    jobs,
    clock,
    { get: () => options.switchOn ?? true } as never,
    new FakeOperatorAlert(),
  );
  const service = new SubmissionsService(
    db.collaborationsRepository,
    { getRole: () => Promise.resolve(options.role ?? 'CREATOR') } as never,
    { getActor: () => Promise.resolve(null) } as never,
    { getConnection: () => Promise.resolve({ handle: 'moca_daily' }) } as never,
    {
      isOwnedBy: () => Promise.resolve(true),
    } as never,
    // 릴스 소유 확인은 SNS 연결 길로 한다(3단계). 이 시험은 결과만 정한다.
    {
      verifyOwned: () =>
        Promise.resolve(options.owned === false ? 'not-owned' : 'owned'),
    } as never,
    jobs,
    notifications as never,
    clock,
    endings as never,
    deliveries,
    SnsPlatformGate.of(['INSTAGRAM']),
    // 이 시험은 인스타그램 링크만 낸다: 유튜브 읽기와 블로그 RSS, 추적 링크는 쓰이지 않는다.
    {} as never,
    {} as never,
    {} as never,
  );
  return { db, jobs, queue, notifications, ended, service };
}

const stageOf = (db: FakeMoneyDb) => db.collaborations.get(COLLAB)?.stage;

async function codeOf(promise: Promise<unknown>): Promise<string> {
  const error: unknown = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  return (error as AppError).code;
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('SubmissionsService.submit job schedule', () => {
  it('counts seven days from the submission for a view payment: daily reads for days 0 to 7 and one settlement at the end', async () => {
    const { db, jobs, notifications, service } = build();

    await service.submit(CREATOR, COLLAB, URL);

    const countingEndsAt = new Date(NOW.getTime() + 7 * DAY);
    expect(db.collaborations.get(COLLAB)).toMatchObject({
      stage: 'COUNTING',
      submittedUrl: URL,
      submittedAt: NOW,
      countingEndsAt,
    });
    const snapshots = jobs.pending().filter((j) => j.name === 'view-snapshot');
    expect(snapshots.map((j) => [j.payload, j.runAt, j.jobKey])).toEqual(
      Array.from({ length: 8 }, (_, day) => [
        { collaborationId: COLLAB, dayIndex: day },
        new Date(NOW.getTime() + day * DAY),
        snapshotJobKey(COLLAB, day),
      ]),
    );
    const settle = jobs.pending().filter((j) => j.name === 'settle');
    expect(settle).toHaveLength(1);
    expect(settle[0]).toMatchObject({
      runAt: countingEndsAt,
      jobKey: settleJobKey(COLLAB),
    });
    // 납품 확인은 제출 + 48시간이다(설계 24장).
    const auto = jobs
      .pending()
      .filter((j) => j.name === 'delivery-auto-confirm');
    expect(auto).toHaveLength(1);
    expect(auto[0]).toMatchObject({
      runAt: new Date(NOW.getTime() + 48 * HOUR),
      jobKey: deliveryAutoConfirmJobKey(COLLAB),
    });
    expect(db.deliveries[0]).toMatchObject({
      status: 'PENDING',
      confirmDueAt: new Date(NOW.getTime() + 48 * HOUR),
    });
    expect(notifications.sent).toHaveLength(1);
    expect(notifications.sent[0]).toMatchObject({
      userId: STORE,
      kind: 'DELIVERY_CONFIRM_REQUESTED',
      params: { dueAt: NOW.getTime() + 48 * HOUR },
    });
  });

  it('settles a fixed cash offer once at the end of the period without reading views', async () => {
    const { jobs, service } = build({ method: 'FIXED' });

    await service.submit(CREATOR, COLLAB, URL);

    expect(jobs.pending().filter((j) => j.name === 'view-snapshot')).toEqual(
      [],
    );
    expect(jobs.pending().filter((j) => j.name === 'settle')).toHaveLength(1);
  });

  it('counts for fixed cash plus views too', async () => {
    const { jobs, service } = build({ method: 'FIXED_AND_PER_VIEW' });

    await service.submit(CREATOR, COLLAB, URL);

    expect(
      jobs.pending().filter((j) => j.name === 'view-snapshot'),
    ).toHaveLength(8);
  });

  it('waits in counting for the confirmation for a voucher-only offer, with no measurement and no settlement', async () => {
    const { db, jobs, service } = build({ method: 'NONE' });

    await service.submit(CREATOR, COLLAB, URL);

    expect(stageOf(db)).toBe('COUNTING');
    expect(db.collaborations.get(COLLAB)?.countingEndsAt).toBeNull();
    expect(jobs.pending().map((j) => j.name)).toEqual([
      'delivery-auto-confirm',
    ]);
  });

  it('ends a voucher-only offer at once when the delivery confirmation switch is off', async () => {
    const { db, jobs, ended, notifications, service } = build({
      method: 'NONE',
      switchOn: false,
    });

    await service.submit(CREATOR, COLLAB, URL);

    expect(stageOf(db)).toBe('SETTLED');
    expect(ended).toEqual([COLLAB]);
    expect(db.deliveries).toEqual([]);
    expect(jobs.jobs).toEqual([]);
    expect(notifications.kinds()).toEqual(['STORE:CONTENT_SUBMITTED']);
  });

  it('clears the unsubmitted refund and reminder jobs once the link is in', async () => {
    const { jobs, service } = build();
    for (const key of submissionDeadlineJobKeys(COLLAB)) {
      await jobs.schedule(
        'refund-unsubmitted',
        { collaborationId: COLLAB },
        NOW,
        key,
      );
    }

    await service.submit(CREATOR, COLLAB, URL);

    expect(jobs.pending().map((j) => j.name)).not.toContain(
      'refund-unsubmitted',
    );
    expect(jobs.pending().map((j) => j.name)).not.toContain('submit-reminder');
  });
});

describe('SubmissionsService.submit guards', () => {
  it('rejects a submission from the exact deadline moment on, so it cannot race the refund job', async () => {
    const atDue = build({ dueAt: NOW });
    const justBefore = build({ dueAt: new Date(NOW.getTime() + 1) });

    expect(await codeOf(atDue.service.submit(CREATOR, COLLAB, URL))).toBe(
      'CONFLICT',
    );
    expect(stageOf(atDue.db)).toBe('FUNDED');
    await justBefore.service.submit(CREATOR, COLLAB, URL);
    expect(stageOf(justBefore.db)).toBe('COUNTING');
  });

  it('accepts a submission when there is no deadline on the row', async () => {
    const { db, service } = build({ dueAt: null });

    await service.submit(CREATOR, COLLAB, URL);

    expect(stageOf(db)).toBe('COUNTING');
  });

  it('allows only one submission: the second finds the stage already counting', async () => {
    const { jobs, service } = build();
    await service.submit(CREATOR, COLLAB, URL);
    const scheduled = jobs.jobs.length;

    expect(await codeOf(service.submit(CREATOR, COLLAB, URL))).toBe('CONFLICT');

    expect(jobs.jobs).toHaveLength(scheduled);
  });

  it('is for the creator of that collaboration only', async () => {
    const store = build({ role: 'STORE' });
    const stranger = build();

    expect(await codeOf(store.service.submit(STORE, COLLAB, URL))).toBe(
      'FORBIDDEN',
    );
    expect(await codeOf(stranger.service.submit(STRANGER, COLLAB, URL))).toBe(
      'NOT_FOUND',
    );
    expect(
      await codeOf(stranger.service.submit(CREATOR, 'not-a-uuid', URL)),
    ).toBe('NOT_FOUND');
    expect(stageOf(store.db)).toBe('FUNDED');
    expect(stageOf(stranger.db)).toBe('FUNDED');
  });

  it('refuses a link in the wrong format and a post that is not the creators own', async () => {
    const wrong = build();
    const notOwn = build({ owned: false });

    expect(
      await codeOf(
        wrong.service.submit(CREATOR, COLLAB, 'https://example.com/x'),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(await codeOf(notOwn.service.submit(CREATOR, COLLAB, URL))).toBe(
      'CONFLICT',
    );
    expect(stageOf(wrong.db)).toBe('FUNDED');
    expect(stageOf(notOwn.db)).toBe('FUNDED');
  });

  it('refuses to submit before the money is held', async () => {
    const { db, service } = build();
    db.collaborations.get(COLLAB)!.stage = 'AWAITING_PAYMENT';

    expect(await codeOf(service.submit(CREATOR, COLLAB, URL))).toBe('CONFLICT');
  });
});

describe('SubmissionsService.submit when the queue is down', () => {
  it('puts the collaboration back to funded, removes the confirmation row and clears the jobs it queued', async () => {
    const { db, jobs, service } = build({ failSchedule: true });

    await expect(service.submit(CREATOR, COLLAB, URL)).rejects.toThrow(
      'queue down',
    );

    expect(db.collaborations.get(COLLAB)).toMatchObject({
      stage: 'FUNDED',
      submittedUrl: null,
      submittedAt: null,
      countingEndsAt: null,
      platform: null,
      postKey: null,
    });
    expect(db.deliveries).toEqual([]);
    // 조회수 작업은 올라갔다가 되돌릴 때 함께 지워진다.
    expect(jobs.pending()).toEqual([]);
  });

  it('lets the creator submit again once the queue is back', async () => {
    const { db, jobs, queue, service } = build({ failSchedule: true });
    await expect(service.submit(CREATOR, COLLAB, URL)).rejects.toThrow();

    queue.down = false;
    await service.submit(CREATOR, COLLAB, URL);

    expect(stageOf(db)).toBe('COUNTING');
    expect(jobs.pending().filter((j) => j.name === 'settle')).toHaveLength(1);
    expect(db.deliveries).toHaveLength(1);
  });
});
