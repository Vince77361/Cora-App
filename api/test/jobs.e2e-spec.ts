import { INestApplication, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { Clock } from '../src/core/common/clock';
import {
  BullMqJobScheduler,
  JobQueue,
} from '../src/core/jobs/bullmq-job-scheduler';
import { JobHandlerRegistry } from '../src/core/jobs/job-handler-registry';
import { JOB_NAMES, RETIRED_JOB_NAMES } from '../src/core/jobs/job-names';
import {
  CollaborationJobPayload,
  JobScheduler,
} from '../src/core/jobs/job-scheduler';
import { PaymentPort } from '../src/core/integrations/payment/payment.port';
import { createTestApp } from './helpers/create-test-app';
import { FakeJobScheduler } from './support/fake-job-scheduler';

// 작업 실행(process)만 시험하므로 큐는 쓰이지 않는다. 불리면 시험이 잘못된 것이라 던진다.
const unusedQueue: JobQueue = {
  getJob: () => Promise.reject(new Error('unused')),
  add: () => Promise.reject(new Error('unused')),
  remove: () => Promise.reject(new Error('unused')),
  getDelayed: () => Promise.reject(new Error('unused')),
  upsertJobScheduler: () => Promise.reject(new Error('unused')),
};

describe('job queue in the test app', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('uses FakeJobScheduler on the app registry, and runs due jobs by time', async () => {
    const scheduler = app.get<FakeJobScheduler>(JobScheduler);
    expect(scheduler).toBeInstanceOf(FakeJobScheduler);
    // 앱의 처리기 표를 그대로 쓰는지 확인한다(기능 모듈이 등록한 처리기가 runDue로 실행되는 근거).
    expect(scheduler.registry).toBe(app.get(JobHandlerRegistry));
    // 실제 작업 이름을 앱의 표에 등록하면 기능 모듈이 같은 이름을 등록할 때 충돌한다.
    // 그래서 이 테스트는 별도의 표와 Fake 쌍으로 같은 동작을 확인한다.
    const isolated = new JobHandlerRegistry();
    const fake = new FakeJobScheduler(isolated);
    const ran: string[] = [];
    isolated.register('decline-notice', (p) => {
      ran.push((p as CollaborationJobPayload).collaborationId);
      return Promise.resolve();
    });
    const at = new Date('2026-11-12T00:00:00.000Z');
    await fake.schedule(
      'decline-notice',
      { collaborationId: 'c1' },
      at,
      'decline:c1',
    );
    await fake.runDue(new Date(at.getTime() - 1));
    expect(ran).toEqual([]);
    await fake.runDue(at);
    expect(ran).toEqual(['c1']);
  });

  it('has a handler for every live job name and none for the retired ones', () => {
    // 이름만 더하고 처리기를 안 만들면 운영에서 그 작업이 때가 됐을 때 NoJobHandlerError로 실패한다.
    // 광고주 통합에서 처리기를 지운 은퇴 이름은 처리기가 없어야 한다: 배포 전 큐에 남은 작업이 재시도 없이 끝나는 근거다.
    const retired: readonly string[] = RETIRED_JOB_NAMES;
    const registered = app.get(JobHandlerRegistry).registeredNames();
    expect([...registered].sort()).toEqual(
      JOB_NAMES.filter((name) => !retired.includes(name)).sort(),
    );
    expect(registered.filter((name) => retired.includes(name))).toEqual([]);
  });

  it('fails a leftover retired job once without retrying', async () => {
    // 배포 전에 Redis에 올라간 옛 작업(예: draft-brand-reminder)이 때가 되어 작업자에게 온 경우.
    // 앱의 처리기 표로 작업자가 실행하는 한 곳(process)을 돌려, 재시도하지 않는 실패로 끝나는지 본다.
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const worker = new BullMqJobScheduler({
      queue: unusedQueue,
      clock: app.get(Clock),
      registry: app.get(JobHandlerRegistry),
    });
    for (const name of RETIRED_JOB_NAMES) {
      await expect(
        worker.process({
          name,
          data: { payload: { collaborationId: 'c1' } },
          attemptsMade: 0,
          opts: { attempts: 5 },
        }),
      ).rejects.toBeInstanceOf(UnrecoverableError);
    }
    warn.mockRestore();
  });

  it('wires the fake payment adapter with the test webhook secret', () => {
    const payment = app.get(PaymentPort);
    expect(payment.verifyWebhook('{}', 'bad')).toBeNull();
  });
});
