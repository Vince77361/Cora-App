import { ConfigService } from '@nestjs/config';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { InstagramModule } from './instagram.module';
import { InstagramService } from './instagram.service';

class CountingService extends InstagramService {
  runs = 0;
  constructor() {
    super(
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
    );
  }
  refreshStaleFollowers(): Promise<void> {
    this.runs += 1;
    return Promise.resolve();
  }
}

describe('InstagramModule followers job', () => {
  function build(env: Record<string, string> = {}) {
    const registry = new JobHandlerRegistry();
    const scheduler = new FakeJobScheduler(registry);
    const service = new CountingService();
    const config = {
      get: (key: string) => env[key],
    } as unknown as ConfigService;
    const module = new InstagramModule(registry, scheduler, service, config);
    return { registry, scheduler, service, module };
  }

  afterEach(() => {
    delete process.env.JOBS_WORKER;
  });

  it('registers the daily followers job once', async () => {
    const { scheduler, module } = build();
    module.onModuleInit();
    await module.onApplicationBootstrap();
    await module.onApplicationBootstrap();
    expect(scheduler.repeating).toEqual([
      {
        name: 'instagram-followers-refresh',
        hourKst: 4,
        jobKey: 'followers-daily',
      },
    ]);
  });

  it('runs the refresh through the registered handler', async () => {
    const { scheduler, service, module } = build();
    module.onModuleInit();
    await module.onApplicationBootstrap();
    await scheduler.runRepeating('followers-daily');
    expect(service.runs).toBe(1);
  });

  it('does not register the repeat when the worker is off', async () => {
    const { scheduler, module } = build({ JOBS_WORKER: 'off' });
    module.onModuleInit();
    await module.onApplicationBootstrap();
    expect(scheduler.repeating).toEqual([]);
  });
});
