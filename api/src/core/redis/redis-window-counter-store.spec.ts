import {
  ClosableRedis,
  closeRedisConnection,
  RedisScriptRunner,
  RedisWindowCounterStore,
} from './redis-window-counter-store';

// 보낸 스크립트와 인자를 기록하고, 정해 둔 답이나 오류를 돌려주는 손으로 쓴 가짜.
class FakeRedis implements RedisScriptRunner {
  readonly calls: { script: string; numKeys: number; args: string[] }[] = [];
  reply: unknown = 1;
  error?: Error;

  eval(script: string, numKeys: number, ...args: string[]): Promise<unknown> {
    this.calls.push({ script, numKeys, args });
    if (this.error) return Promise.reject(this.error);
    return Promise.resolve(this.reply);
  }
}

describe('RedisWindowCounterStore', () => {
  let redis: FakeRedis;
  let store: RedisWindowCounterStore;

  beforeEach(() => {
    redis = new FakeRedis();
    store = new RedisWindowCounterStore(redis);
  });

  it('counts and checks in one script on one key', async () => {
    await store.tryAcquire('k', 10_000, 30, 3_600_000);
    expect(redis.calls).toHaveLength(1);
    const [call] = redis.calls;
    expect(call.numKeys).toBe(1);
    expect(call.script).toContain('ZREMRANGEBYSCORE');
    expect(call.script).toContain('ZCARD');
    expect(call.script).toContain('ZADD');
    expect(call.script).toContain('PEXPIRE');
    // key, cutoff(now-window), now, limit, window, member
    expect(call.args.slice(0, 5)).toEqual([
      'k',
      String(10_000 - 3_600_000),
      '10000',
      '30',
      '3600000',
    ]);
    expect(call.args[5]).toMatch(/^10000-/);
  });

  it('uses a different member for each call so same-millisecond hits are all kept', async () => {
    await store.tryAcquire('k', 1, 30, 1000);
    await store.tryAcquire('k', 1, 30, 1000);
    expect(redis.calls[0].args[5]).not.toBe(redis.calls[1].args[5]);
  });

  it('maps 1 to granted and 0 to refused', async () => {
    redis.reply = 1;
    expect(await store.tryAcquire('k', 1, 30, 1000)).toBe(true);
    redis.reply = 0;
    expect(await store.tryAcquire('k', 1, 30, 1000)).toBe(false);
  });

  it('release pops the newest entry of the key', async () => {
    await store.release('k');
    const [call] = redis.calls;
    expect(call.script).toContain('ZPOPMAX');
    expect(call.args).toEqual(['k']);
  });

  it('rejects when Redis fails so the caller can decide', async () => {
    redis.error = new Error('Command timed out');
    await expect(store.tryAcquire('k', 1, 30, 1000)).rejects.toThrow(
      'Command timed out',
    );
    await expect(store.release('k')).rejects.toThrow('Command timed out');
  });

  it('closes the connection on module destroy', async () => {
    const close = jest.fn(() => Promise.resolve());
    await new RedisWindowCounterStore(redis, close).onModuleDestroy();
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('closeRedisConnection', () => {
  function fakeConnection(status: string, quitError?: Error) {
    const quit = jest.fn(() =>
      quitError ? Promise.reject(quitError) : Promise.resolve('OK'),
    );
    const disconnect = jest.fn();
    const redis: ClosableRedis = { status, quit, disconnect };
    return { redis, quit, disconnect };
  }

  it('only disconnects a connection that was never used so it does not connect just to close', async () => {
    const { redis, quit, disconnect } = fakeConnection('wait');
    await closeRedisConnection(redis);
    expect(quit).not.toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('quits a connection that is in use', async () => {
    const { redis, quit, disconnect } = fakeConnection('ready');
    await closeRedisConnection(redis);
    expect(quit).toHaveBeenCalledTimes(1);
    expect(disconnect).not.toHaveBeenCalled();
  });

  it('disconnects by force when quit fails', async () => {
    const { redis, disconnect } = fakeConnection(
      'ready',
      new Error('Command timed out'),
    );
    await expect(closeRedisConnection(redis)).resolves.toBeUndefined();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
