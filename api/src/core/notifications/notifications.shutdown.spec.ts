import {
  Global,
  Injectable,
  Module,
  OnApplicationShutdown,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakePushPort } from '../../../test/support/fake-push.port';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService } from './notifications.service';

const log: string[] = [];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const event = {
  userId: '22222222-2222-4222-8222-222222222222',
  role: 'CREATOR' as const,
  kind: 'OFFER_RECEIVED' as const,
  params: { format: 'REELS', pieceCount: 1 },
  actor: {
    userId: '11111111-1111-4111-8111-111111111111',
    name: '한그릇 라멘',
    photoPath: null,
  },
  target: { kind: 'OFFER_INBOX' as const, id: 'offer-1' },
};

// 실제 PrismaService처럼 전역 모듈에서 가장 마지막 훅(onApplicationShutdown)에 닫힌다.
@Injectable()
class FakeDb implements OnApplicationShutdown {
  onApplicationShutdown(): void {
    log.push('db closed');
  }
}
@Global()
@Module({ providers: [FakeDb], exports: [FakeDb] })
class FakeDbModule {}

// 푸시가 끝나는 데 시간이 걸리는 푸시 서비스.
class SlowPush extends FakePushPort {
  override async send(input: Parameters<FakePushPort['send']>[0]) {
    await wait(60);
    await super.send(input);
    log.push('push done');
  }
}

@Module({
  providers: [
    {
      provide: NotificationsService,
      useFactory: () =>
        new NotificationsService(
          {
            create: () => Promise.resolve({ id: 'n-1' }),
            findSettings: () => Promise.resolve(null),
          } as unknown as NotificationsRepository,
          new SlowPush(),
          new FakeClock(new Date('2026-11-11T03:00:00.000Z')),
        ),
    },
  ],
  exports: [NotificationsService],
})
class FakeNotificationsModule {}

// BullMqJobScheduler처럼 beforeApplicationShutdown에서 진행 중 작업을 끝내는 동안 알림을 만든다.
@Injectable()
class FakeWorker {
  constructor(private readonly notifications: NotificationsService) {}
  async beforeApplicationShutdown(): Promise<void> {
    await wait(20);
    await this.notifications.notify(event);
  }
}
@Module({ imports: [FakeNotificationsModule], providers: [FakeWorker] })
class FakeWorkerModule {}

// 처리 중 요청이 끝나는 단계(HTTP 정리)와 같은 때에 알림을 만드는 쪽: 알림 모듈을 import하는 기능 모듈이다.
@Injectable()
class FakeFeature implements OnApplicationShutdown {
  constructor(private readonly notifications: NotificationsService) {}
  async onApplicationShutdown(): Promise<void> {
    await wait(10);
    await this.notifications.notify({ ...event, target: { ...event.target } });
  }
}
@Module({ imports: [FakeNotificationsModule], providers: [FakeFeature] })
class FakeFeatureModule {}

describe('shutdown order of pending pushes', () => {
  beforeEach(() => {
    log.length = 0;
  });

  it('waits for pushes made while the worker drains before the database closes', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [FakeDbModule, FakeNotificationsModule, FakeWorkerModule],
    }).compile();
    await moduleRef.init();
    await moduleRef.close();
    expect(log).toEqual(['push done', 'db closed']);
  });

  it('waits for pushes made by a feature module during shutdown before the database closes', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [FakeDbModule, FakeNotificationsModule, FakeFeatureModule],
    }).compile();
    await moduleRef.init();
    await moduleRef.close();
    expect(log).toEqual(['push done', 'db closed']);
  });
});
