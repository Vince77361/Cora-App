import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Clock } from '../../core/common/clock';
import { SecretBox } from '../../core/common/crypto/secret-box';
import { UsersService } from '../../accounts/users/users.service';
import { CollaborationsRepository } from '../../collab/collaborations/collaborations.repository';
import { SnsPlatformGate } from '../../core/common/sns-platform-gate.service';
import {
  PlatformMetricsPort,
  SnsCallbackPort,
  SnsConnectPort,
} from '../../core/integrations/platform-metrics';
import { JobHandlerRegistry } from '../../core/jobs/job-handler-registry';
import { PrismaService } from '../../core/prisma/prisma.service';
import { FakeJobScheduler } from '../../../test/support/fake-job-scheduler';
import { SnsConnectionsReader } from './sns-connections.reader';
import { SnsConnectionsRepository } from './sns-connections.repository';
import { SnsConnectionsService } from './sns-connections.service';
import { SnsMetricsService } from './sns-metrics.service';
import {
  SnsMetricsModule,
  snsSecretBoxProvider,
  SNS_SECRET_BOX,
} from './sns-metrics.module';

function boxFor(values: Record<string, string | undefined>): SecretBox {
  const config = {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
  return snsSecretBoxProvider.useFactory(config);
}

describe('snsSecretBoxProvider', () => {
  const sns = Buffer.alloc(32, 1).toString('base64');
  const payout = Buffer.alloc(32, 2).toString('base64');

  it('provides the SNS_SECRET_BOX token and injects ConfigService', () => {
    expect(snsSecretBoxProvider.provide).toBe(SNS_SECRET_BOX);
    expect(snsSecretBoxProvider.inject).toEqual([ConfigService]);
  });

  it('builds the box from SNS_TOKEN_KEY, not PAYOUT_ACCOUNT_KEY', () => {
    const box = boxFor({ SNS_TOKEN_KEY: sns, PAYOUT_ACCOUNT_KEY: payout });
    expect(box.isConfigured()).toBe(true);
    expect(box.open(box.seal('token'))).toBe('token');
    // 계좌번호 키로 봉한 값은 열리지 않는다: 두 키는 분리돼 있다.
    expect(() => box.open(new SecretBox(payout).seal('token'))).toThrow();
    expect(new SecretBox(sns).open(box.seal('token'))).toBe('token');
  });

  it('is not configured when SNS_TOKEN_KEY is missing, even if PAYOUT_ACCOUNT_KEY is set', () => {
    expect(boxFor({ PAYOUT_ACCOUNT_KEY: payout }).isConfigured()).toBe(false);
    expect(boxFor({ SNS_TOKEN_KEY: '' }).isConfigured()).toBe(false);
  });
});

describe('SnsMetricsModule wiring', () => {
  // 모듈 전체(IntegrationsModule 등)를 띄우지 않고, 모듈이 선언한 providers만 가짜 이웃과 함께 조립한다.
  async function assemble() {
    const declared = Reflect.getMetadata(
      'providers',
      SnsMetricsModule,
    ) as unknown[];
    const config = {
      get: (key: string) =>
        key === 'SNS_TOKEN_KEY' ? Buffer.alloc(32, 1).toString('base64') : '',
    };
    return Test.createTestingModule({
      providers: [
        ...(declared as never[]),
        { provide: ConfigService, useValue: config },
        { provide: PrismaService, useValue: { snsConnection: {} } },
        { provide: PlatformMetricsPort, useValue: {} },
        { provide: SnsConnectPort, useValue: {} },
        { provide: SnsCallbackPort, useValue: {} },
        { provide: UsersService, useValue: {} },
        { provide: CollaborationsRepository, useValue: {} },
        { provide: SnsPlatformGate, useValue: SnsPlatformGate.of([]) },
        { provide: Clock, useValue: { now: () => new Date() } },
      ],
    }).compile();
  }

  it('resolves SnsMetricsService with the repository behind SnsConnectionsReader', async () => {
    const moduleRef = await assemble();
    const reader = moduleRef.get(SnsConnectionsReader);
    expect(reader).toBeInstanceOf(SnsConnectionsRepository);
    // useExisting이라 저장소는 하나뿐이다.
    expect(moduleRef.get(SnsConnectionsRepository)).toBe(reader);
    expect(moduleRef.get(SnsMetricsService)).toBeInstanceOf(SnsMetricsService);
  });

  it('resolves SnsConnectionsService on the same repository', async () => {
    const moduleRef = await assemble();
    expect(moduleRef.get(SnsConnectionsService)).toBeInstanceOf(
      SnsConnectionsService,
    );
  });

  it('exports the read service and the connection service', () => {
    expect(Reflect.getMetadata('exports', SnsMetricsModule)).toEqual([
      SnsMetricsService,
      SnsConnectionsService,
    ]);
  });
});

describe('SnsMetricsModule jobs', () => {
  function build(env: Record<string, string> = {}) {
    const registry = new JobHandlerRegistry();
    const scheduler = new FakeJobScheduler(registry);
    const runs = { count: 0 };
    const connections = {
      refreshDue: () => {
        runs.count += 1;
        return Promise.resolve();
      },
    } as unknown as SnsConnectionsService;
    const config = {
      get: (key: string) => env[key],
    } as unknown as ConfigService;
    const module = new SnsMetricsModule(
      registry,
      scheduler,
      connections,
      config,
    );
    return { registry, scheduler, runs, module };
  }

  afterEach(() => {
    delete process.env.JOBS_WORKER;
  });

  it('registers the sns-token-refresh handler', async () => {
    const { scheduler, runs, module } = build();
    module.onModuleInit();
    await module.onApplicationBootstrap();
    await scheduler.runRepeating('sns-token-refresh-daily');
    expect(runs.count).toBe(1);
  });

  it('repeats the refresh daily at 04 KST once however often the server boots', async () => {
    const { scheduler, module } = build();
    module.onModuleInit();
    await module.onApplicationBootstrap();
    await module.onApplicationBootstrap();
    expect(scheduler.repeating).toEqual([
      {
        name: 'sns-token-refresh',
        hourKst: 4,
        jobKey: 'sns-token-refresh-daily',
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
