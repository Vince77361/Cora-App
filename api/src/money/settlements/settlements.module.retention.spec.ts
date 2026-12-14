import { ConfigService } from '@nestjs/config';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { RetentionPurgeService } from './retention-purge.service';
import { SettlementsModule } from './settlements.module';

const NOW = new Date('2026-12-20T20:00:00.000Z');

describe('SettlementsModule retention job', () => {
  function build(env: Record<string, string> = {}) {
    const registry = new JobHandlerRegistry();
    const scheduler = new FakeJobScheduler(registry);
    const runs: Date[] = [];
    const retention = {
      run: (now: Date) => {
        runs.push(now);
        return Promise.resolve({ youtubeCleared: 0, clicksDeleted: 0 });
      },
    } as unknown as RetentionPurgeService;
    const config = {
      get: (key: string) => env[key],
    } as unknown as ConfigService;
    const clock = { now: () => NOW };
    const none = {} as never;
    const module = new SettlementsModule(
      registry,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      scheduler,
      config,
      retention,
      clock,
    );
    return { scheduler, runs, module };
  }

  afterEach(() => {
    delete process.env.JOBS_WORKER;
  });

  it('runs the purge with the clock time when the daily job fires', async () => {
    const { scheduler, runs, module } = build();
    module.onModuleInit();
    await module.onApplicationBootstrap();
    await scheduler.runRepeating('retention-purge-daily');
    expect(runs).toEqual([NOW]);
  });

  it('repeats the purge daily at 05 KST once however often the server boots', async () => {
    const { scheduler, module } = build();
    module.onModuleInit();
    await module.onApplicationBootstrap();
    await module.onApplicationBootstrap();
    expect(scheduler.repeating).toEqual([
      {
        name: 'retention-purge',
        hourKst: 5,
        jobKey: 'retention-purge-daily',
      },
    ]);
  });

  it('does not register the repeat when the worker is off', async () => {
    const { scheduler, module } = build({ JOBS_WORKER: 'off' });
    module.onModuleInit();
    await module.onApplicationBootstrap();
    expect(scheduler.repeating).toEqual([]);
  });
});
