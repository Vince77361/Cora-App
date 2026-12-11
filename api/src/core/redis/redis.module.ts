import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import {
  closeRedisConnection,
  RedisWindowCounterStore,
} from './redis-window-counter-store';
import { WindowCounterStore } from './window-counter-store';

// Redis가 멈췄을 때 요청이 오래 매달리지 않게 한다. 업로드 주소 발급 같은 사용자 요청 경로에서 쓰는 명령이라 짧게 둔다.
const COMMAND_TIMEOUT_MS = 1_000;

// 테스트(NODE_ENV=test)에서는 Redis에 연결하지 않는다. 이 구현이 그대로 쓰이면 FakeWindowCounterStore로
// 바꿔 끼우지 않은 것이므로, 한도가 조용히 풀리지 않게 오류로 알려 준다(부르는 쪽은 실패를 통과로 처리하고 로그를 남긴다).
class UnconfiguredWindowCounterStore extends WindowCounterStore {
  tryAcquire(): Promise<boolean> {
    return Promise.reject(this.error());
  }
  release(): Promise<void> {
    return Promise.reject(this.error());
  }
  private error(): Error {
    return new Error(
      '테스트에서는 WindowCounterStore를 FakeWindowCounterStore로 바꿔 끼워야 해요. createTestApp을 쓰세요.',
    );
  }
}

// 서버 여러 대가 함께 지켜야 하는 횟수 제한(업로드 주소 발급 등)이 쓰는 Redis 저장소.
// 연결은 첫 명령이 나갈 때 맺는다(lazyConnect): 운영 명령(yarn ops)처럼 한도를 쓰지 않는 프로세스는 Redis에 닿지 않는다.
// 닫을 때도 한 번도 쓰지 않았으면 연결을 새로 맺지 않고 그냥 끊는다(`closeRedisConnection`).
// BullMQ와 소켓 어댑터는 각자 연결을 가지고 DI 밖에 있어서 공유할 수 없다. 이 모듈이 한도용 연결 하나를 맡는다.
@Module({
  providers: [
    {
      provide: WindowCounterStore,
      inject: [ConfigService],
      useFactory: (config: ConfigService): WindowCounterStore => {
        if (config.get<string>('NODE_ENV') === 'test') {
          return new UnconfiguredWindowCounterStore();
        }
        const url = config.get<string>('REDIS_URL');
        if (!url) throw new Error('REDIS_URL이 없어요.');
        const logger = new Logger('RedisWindowCounter');
        const redis = new Redis(url, {
          lazyConnect: true,
          commandTimeout: COMMAND_TIMEOUT_MS,
          // 연결이 끊긴 동안 쌓인 명령을 다시 연결을 시도한 뒤에도 붙들지 않는다.
          maxRetriesPerRequest: 1,
        });
        // 처리하지 않은 error 이벤트는 프로세스를 죽인다. 오류 이름만 남긴다(주소에 비밀번호가 있을 수 있다).
        redis.on('error', (error: Error) => {
          logger.warn(`Redis 연결 오류: ${error.name}`);
        });
        return new RedisWindowCounterStore(redis, () =>
          closeRedisConnection(redis),
        );
      },
    },
  ],
  exports: [WindowCounterStore],
})
export class RedisModule {}
