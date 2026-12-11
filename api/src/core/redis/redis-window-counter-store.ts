import { randomUUID } from 'node:crypto';
import { OnModuleDestroy } from '@nestjs/common';
import { WindowCounterStore } from './window-counter-store';

// ioredis에서 쓰는 부분만 좁혀 둔다. 단위 시험이 Redis 없이 손으로 쓴 가짜를 끼울 수 있게 한다.
export interface RedisScriptRunner {
  eval(script: string, numKeys: number, ...args: string[]): Promise<unknown>;
}

// 슬라이딩 창: 정렬 집합(점수=센 시각)에 한 건씩 넣고, 창 밖 항목을 지운 뒤 개수를 본다.
// 지우기·개수·넣기·만료가 한 스크립트라 Redis 안에서 끊김 없이 실행된다(여러 서버가 동시에 불러도 한도를 넘지 못한다).
// 창을 벗어난 항목(점수 <= cutoff)은 안 센다. 마지막 항목이 만료되면 키도 같이 사라진다.
const ACQUIRE_SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 0 end
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[5])
redis.call('PEXPIRE', KEYS[1], ARGV[4])
return 1
`;

// 가장 늦게 센 1건을 뺀다. 주소 발급이 실패했을 때 그 요청이 센 1건을 돌려놓는 용도다.
const RELEASE_SCRIPT = `
redis.call('ZPOPMAX', KEYS[1])
return 1
`;

// ioredis 연결에서 닫을 때 쓰는 부분만 좁혀 둔다.
export interface ClosableRedis {
  status: string;
  quit(): Promise<unknown>;
  disconnect(): void;
}

// 한 번도 쓰지 않은 연결(lazyConnect라 status가 'wait')에 quit()를 보내면 ioredis가 연결을 새로 맺었다가 닫는다.
// 닫으려고 서버에 닿는 일(그리고 Redis가 안 되면 명령 시간 초과만큼 종료가 늦는 일)이 없도록 그냥 끊는다.
// 쓴 연결은 quit()로 보낸 명령이 끝나기를 기다렸다가 닫고, 그게 실패하면 강제로 끊는다.
export async function closeRedisConnection(
  redis: ClosableRedis,
): Promise<void> {
  if (redis.status === 'wait') {
    redis.disconnect();
    return;
  }
  try {
    await redis.quit();
  } catch {
    redis.disconnect();
  }
}

// 키 하나가 사용자 한 명의 한도다(예: cora:upload-url:<userId>). 만료는 창 길이만큼이라 안 쓰는 키가 쌓이지 않는다.
export class RedisWindowCounterStore
  extends WindowCounterStore
  implements OnModuleDestroy
{
  constructor(
    private readonly redis: RedisScriptRunner,
    private readonly closeConnection: () => Promise<void> = () =>
      Promise.resolve(),
  ) {
    super();
  }

  async tryAcquire(
    key: string,
    nowMs: number,
    limit: number,
    windowMs: number,
  ): Promise<boolean> {
    const result = await this.redis.eval(
      ACQUIRE_SCRIPT,
      1,
      key,
      String(nowMs - windowMs),
      String(nowMs),
      String(limit),
      String(windowMs),
      // 같은 밀리초에 센 건도 따로 남도록 항목마다 고유한 값을 쓴다.
      `${nowMs}-${randomUUID()}`,
    );
    return Number(result) === 1;
  }

  async release(key: string): Promise<void> {
    await this.redis.eval(RELEASE_SCRIPT, 1, key);
  }

  async onModuleDestroy(): Promise<void> {
    await this.closeConnection();
  }
}
