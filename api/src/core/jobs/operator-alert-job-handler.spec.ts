import { Logger } from '@nestjs/common';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeHttpFetch } from '../../../test/support/fake-http-fetch';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import {
  operatorAlertContract,
  type OperatorAlertHarness,
} from '../../../test/support/port-contracts/operator-alert.contract';
import type {
  ErrorReportContext,
  ErrorReporter,
} from '../common/observability/error-reporter';
import { EmailOperatorAlertAdapter } from '../integrations/operator-alert/email-operator-alert.adapter';
import { QueuedOperatorAlert } from '../integrations/operator-alert/queued-operator-alert';
import {
  BullMqJobScheduler,
  OPERATOR_ALERT_RETRIES,
  type JobQueue,
} from './bullmq-job-scheduler';
import { JobHandlerRegistry } from './job-handler-registry';
import { OperatorAlertJobHandler } from './operator-alert-job-handler';

const SEND_URL = 'https://api.resend.com/emails';
const sent = () => Response.json({ id: 'mail-1' });
const down = () => new Response('{}', { status: 503 });

function build() {
  const http = new FakeHttpFetch();
  const sender = new EmailOperatorAlertAdapter({
    apiKey: 're_test_key_0000',
    from: 'Cora <alerts@example.test>',
    to: 'ops@example.test',
    http: http.fetch,
  });
  const registry = new JobHandlerRegistry();
  new OperatorAlertJobHandler(registry, sender).onModuleInit();
  const clock = new FakeClock();
  return { http, sender, registry, clock };
}

type AddedJob = {
  name: string;
  data: { payload: Record<string, string>; jobKey: string };
  opts: { jobId: string; attempts: number };
};

// BullMQ는 처리기가 던지면 attempts까지 같은 작업을 다시 실행하고, 실패마다 attemptsMade를 올려 failed 이벤트를 낸다.
// 그 순서를 Redis 없이 따라 한다: 큐가 받은 작업을 BullMqJobScheduler.process로 실행하고 handleFailure를 부른다.
function bullQueue() {
  const added: AddedJob[] = [];
  const queue: JobQueue = {
    getJob: () => Promise.resolve(undefined),
    add: (name, data, opts) => {
      added.push({ name, data, opts } as AddedJob);
      return Promise.resolve();
    },
    remove: () => Promise.resolve(0),
    getDelayed: () => Promise.resolve([]),
    upsertJobScheduler: () => Promise.resolve(),
  };
  return { queue, added };
}

async function drain(scheduler: BullMqJobScheduler, job: AddedJob) {
  for (let made = 0; made < job.opts.attempts; made += 1) {
    try {
      await scheduler.process({
        id: job.opts.jobId,
        name: job.name,
        data: job.data,
        attemptsMade: made,
        opts: { attempts: job.opts.attempts },
      } as never);
      return;
    } catch (error) {
      await scheduler.handleFailure(
        {
          name: job.name,
          attemptsMade: made + 1,
          opts: { attempts: job.opts.attempts },
          data: { jobKey: job.data.jobKey },
        },
        error as Error,
      );
    }
  }
}

// 손으로 쓴 가짜 오류 보고기: 받은 보고를 모아 둔다.
class FakeErrorReporter implements ErrorReporter {
  readonly reports: { error: unknown; context: ErrorReportContext }[] = [];
  report(error: unknown, context: ErrorReportContext): void {
    this.reports.push({ error, context });
  }
}

describe('operator-alert job', () => {
  afterEach(() => jest.restoreAllMocks());

  it('retries a failed send up to three times through the job queue', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { http, registry, clock } = build();
    // 처음 세 번은 메일 서비스가 죽어 있고 네 번째(마지막 다시 시도)에 살아난다.
    let calls = 0;
    http.on('POST', SEND_URL, () => (++calls <= 3 ? down() : sent()));
    const { queue, added } = bullQueue();
    const scheduler = new BullMqJobScheduler({ queue, clock, registry });
    const alerts = new QueuedOperatorAlert(() => scheduler, clock);

    await alerts.alert({ subject: '조회수 집계 멈춤', body: '협업 abc' });
    expect(added).toHaveLength(1);
    // 최대 3번 다시 시도 = 처음 한 번 + 다시 시도 3번.
    expect(OPERATOR_ALERT_RETRIES).toBe(3);
    expect(added[0].opts.attempts).toBe(1 + OPERATOR_ALERT_RETRIES);

    await drain(scheduler, added[0]);

    expect(http.requests).toHaveLength(4);
    // 같은 알림의 재시도는 같은 멱등 키를 쓴다(응답만 놓친 시도가 메일을 두 통으로 만들지 않게).
    expect(
      new Set(http.requests.map((r) => r.headers['idempotency-key'])).size,
    ).toBe(1);
    expect(http.requests[0].headers['idempotency-key']).toBe(
      added[0].data.payload.alertId,
    );
    // 성공했으므로 실패 알림 작업이 더 올라가지 않는다.
    expect(added).toHaveLength(1);
  });

  it('stops after the fourth attempt when the mail service stays down, without queueing another alert', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { http, registry, clock } = build();
    http.on('POST', SEND_URL, down);
    const { queue, added } = bullQueue();
    const scheduler = new BullMqJobScheduler({
      queue,
      clock,
      registry,
      // 알림 작업이 끝내 실패해도 이 알림 길로 다시 알리지 않는다는 것을 보이려고, 불리면 실패하는 알림을 끼운다.
      operatorAlert: {
        alert: () => Promise.reject(new Error('must not alert')),
      },
    });
    const alerts = new QueuedOperatorAlert(() => scheduler, clock);

    await alerts.alert({ subject: 's', body: 'b' });
    await drain(scheduler, added[0]);

    expect(http.requests).toHaveLength(4);
    expect(added).toHaveLength(1);
    const logged = error.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('작업 실패: operator-alert');
    expect(logged).not.toContain('must not alert');
  });

  it('reports to the error reporter once, with only the job name and attempt counts, when the alert job uses up its retries', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { http, registry, clock } = build();
    http.on('POST', SEND_URL, down);
    const { queue, added } = bullQueue();
    const reporter = new FakeErrorReporter();
    const scheduler = new BullMqJobScheduler({
      queue,
      clock,
      registry,
      errorReporter: reporter,
    });
    const alerts = new QueuedOperatorAlert(() => scheduler, clock);

    await alerts.alert({
      subject: '신고 접수',
      body: '신고자 010-0000-0001 협업 abc-secret-case',
    });
    await drain(scheduler, added[0]);

    expect(http.requests).toHaveLength(4);
    // 다시 시도 중에는 보내지 않고 마지막 실패에 한 번만 보낸다.
    expect(reporter.reports).toHaveLength(1);
    const { error, context } = reporter.reports[0];
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toContain('operator-alert');
    expect(message).toContain('4/4');
    // 본문·제목·작업 키·원래 오류(메일 서비스 응답)는 싣지 않는다.
    for (const leaked of [
      '신고',
      '010-0000',
      'abc-secret-case',
      added[0].data.jobKey,
      '503',
    ]) {
      expect(message).not.toContain(leaked);
    }
    expect(JSON.stringify(context)).not.toContain('abc-secret-case');
    expect(context).toEqual({ method: 'JOB', path: 'operator-alert' });
  });

  it('does not report when the alert job succeeds after a retry', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { http, registry, clock } = build();
    let calls = 0;
    http.on('POST', SEND_URL, () => (++calls <= 2 ? down() : sent()));
    const { queue, added } = bullQueue();
    const reporter = new FakeErrorReporter();
    const scheduler = new BullMqJobScheduler({
      queue,
      clock,
      registry,
      errorReporter: reporter,
    });
    const alerts = new QueuedOperatorAlert(() => scheduler, clock);

    await alerts.alert({ subject: 's', body: 'b' });
    await drain(scheduler, added[0]);

    expect(http.requests).toHaveLength(3);
    expect(reporter.reports).toEqual([]);
  });

  it('still finishes the failure handling when the error reporter throws', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const { registry, clock } = build();
    const scheduler = new BullMqJobScheduler({
      queue: bullQueue().queue,
      clock,
      registry,
      errorReporter: {
        report: () => {
          throw new Error('sentry down');
        },
      },
    });
    await expect(
      scheduler.handleFailure(
        {
          name: 'operator-alert',
          attemptsMade: 4,
          opts: { attempts: 4 },
          data: { jobKey: 'operator-alert:x' },
        },
        new Error('mail down'),
      ),
    ).resolves.toBeUndefined();
  });

  it('lets the caller finish even when the mail service is down', async () => {
    const { http, registry, clock } = build();
    http.on('POST', SEND_URL, down);
    const { queue } = bullQueue();
    const scheduler = new BullMqJobScheduler({ queue, clock, registry });
    const alerts = new QueuedOperatorAlert(() => scheduler, clock);

    await expect(
      alerts.alert({ subject: '신고 접수', body: '본문' }),
    ).resolves.toBeUndefined();
    // 호출 시점에는 메일 서비스를 부르지 않았다. 발송은 작업이 한다.
    expect(http.requests).toHaveLength(0);
  });

  it('masks phone numbers and tokens before the alert is put in the queue', async () => {
    const { registry, clock } = build();
    const { queue, added } = bullQueue();
    const scheduler = new BullMqJobScheduler({ queue, clock, registry });
    const alerts = new QueuedOperatorAlert(() => scheduler, clock);

    await alerts.alert({
      subject: '신고 010-0000-0001',
      body: '신고자 010-0000-0002 token=abc',
    });

    const payload = added[0].data.payload;
    expect(payload.subject).toBe('신고 [전화번호 가림]');
    expect(payload.body).toBe('신고자 [전화번호 가림] token=[가림]');
    expect(JSON.stringify(added[0])).not.toMatch(/010-0000/);
  });

  it('queues each alert once under its own key and runs it no earlier than now', async () => {
    const { registry, clock } = build();
    const scheduler = new FakeJobScheduler(registry);
    const alerts = new QueuedOperatorAlert(() => scheduler, clock);

    await alerts.alert({ subject: '같은 알림', body: 'b' });
    await alerts.alert({ subject: '같은 알림', body: 'b' });

    expect(scheduler.pending()).toHaveLength(2);
    expect(new Set(scheduler.jobs.map((j) => j.jobKey)).size).toBe(2);
    expect(scheduler.jobs.every((j) => j.name === 'operator-alert')).toBe(true);
    expect(scheduler.jobs[0].runAt).toEqual(clock.now());
  });

  it('refuses a payload that is not shaped like an alert', async () => {
    const { registry } = build();
    await expect(
      registry.run('operator-alert', { subject: 1 } as never),
    ).rejects.toThrow(/payload/);
  });
});

describe('queued operator alert port contract', () => {
  operatorAlertContract(() => {
    const { http, registry, clock } = build();
    http.on('POST', SEND_URL, sent);
    const scheduler = new FakeJobScheduler(registry);
    const harness: OperatorAlertHarness = {
      port: new QueuedOperatorAlert(() => scheduler, clock),
      // 호출은 큐에 올리기만 하므로, 닿은 알림을 보기 전에 큐의 작업을 돌린다.
      delivered: async () => {
        await scheduler.runDue(clock.now());
        return http.requests.map((r) => {
          const body = r.body as { subject: string; text: string };
          return { subject: body.subject, body: body.text };
        });
      },
    };
    return Promise.resolve(harness);
  });
});
