import { FakeClock } from '../../../test/support/fake-clock';
import { DeviceRow, DevicesRepository } from './devices.repository';
import { DevicesService, MAX_DEVICES_PER_USER } from './devices.service';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

interface Row extends DeviceRow {
  userId: string;
  lastUsedAt: Date;
}

// 손으로 쓴 메모리 저장소. 토큰이 유일하고, 같은 토큰이 오면 소유자를 옮긴다는 저장소의 약속을 흉내 낸다.
class FakeDevicesRepository extends DevicesRepository {
  rows: Row[] = [];
  private seq = 0;

  constructor() {
    super(null as never);
  }

  upsert(
    userId: string,
    token: string,
    platform: 'IOS' | 'ANDROID',
    at: Date,
  ): Promise<void> {
    const found = this.rows.find((r) => r.token === token);
    if (found) {
      Object.assign(found, { userId, platform, lastUsedAt: at });
    } else {
      this.seq += 1;
      this.rows.push({
        id: `device-${this.seq}`,
        userId,
        token,
        platform,
        lastUsedAt: at,
      });
    }
    return Promise.resolve();
  }

  pruneOldest(userId: string, keep: number): Promise<void> {
    const mine = this.rows
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime());
    const stale = new Set(mine.slice(keep).map((r) => r.id));
    this.rows = this.rows.filter((r) => !stale.has(r.id));
    return Promise.resolve();
  }

  deleteByToken(userId: string, token: string): Promise<void> {
    this.rows = this.rows.filter(
      (r) => !(r.userId === userId && r.token === token),
    );
    return Promise.resolve();
  }

  listForUser(userId: string): Promise<DeviceRow[]> {
    return Promise.resolve(this.rows.filter((r) => r.userId === userId));
  }

  deleteById(id: string): Promise<void> {
    this.rows = this.rows.filter((r) => r.id !== id);
    return Promise.resolve();
  }
}

describe('DevicesService', () => {
  let repo: FakeDevicesRepository;
  let clock: FakeClock;
  let service: DevicesService;

  beforeEach(() => {
    repo = new FakeDevicesRepository();
    clock = new FakeClock();
    service = new DevicesService(repo, clock);
  });

  it('registers a token with the current time', async () => {
    await service.register(USER, { token: 't-1', platform: 'IOS' });

    expect(repo.rows).toMatchObject([
      { userId: USER, token: 't-1', platform: 'IOS', lastUsedAt: clock.now() },
    ]);
  });

  it('registers the same token twice without doubling it and refreshes its time', async () => {
    await service.register(USER, { token: 't-1', platform: 'ANDROID' });
    clock.advance(60_000);
    await service.register(USER, { token: 't-1', platform: 'ANDROID' });

    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0].lastUsedAt).toEqual(clock.now());
  });

  it('keeps only the most recently used devices of a user', async () => {
    for (let i = 0; i < MAX_DEVICES_PER_USER + 2; i += 1) {
      clock.advance(1000);
      await service.register(USER, { token: `t-${i}`, platform: 'ANDROID' });
    }
    await service.register(OTHER, { token: 'other', platform: 'IOS' });

    const mine = (await service.listForUser(USER)).map((d) => d.token).sort();
    expect(mine).toHaveLength(MAX_DEVICES_PER_USER);
    // 가장 오래 안 쓴 둘(t-0, t-1)이 지워졌다. 다른 사용자의 기기는 그대로다.
    expect(mine).not.toContain('t-0');
    expect(mine).not.toContain('t-1');
    expect(await service.listForUser(OTHER)).toHaveLength(1);
  });

  it('unregisters only the caller own token and is quiet when it is missing', async () => {
    await service.register(USER, { token: 't-1', platform: 'IOS' });
    await service.register(OTHER, { token: 't-2', platform: 'IOS' });

    await service.unregister(USER, 't-2');
    await service.unregister(USER, 'never-registered');
    expect(repo.rows.map((r) => r.token).sort()).toEqual(['t-1', 't-2']);

    await service.unregister(USER, 't-1');
    expect(repo.rows.map((r) => r.token)).toEqual(['t-2']);
  });

  it('serves the push adapter: lists the devices of a user and removes one by id', async () => {
    await service.register(USER, { token: 't-1', platform: 'IOS' });
    await service.register(USER, { token: 't-2', platform: 'ANDROID' });

    const devices = await service.listForUser(USER);
    expect(devices.map((d) => d.token).sort()).toEqual(['t-1', 't-2']);

    await service.removeById(devices[0].id);
    await service.removeById('no-such-id');
    expect(await service.listForUser(USER)).toHaveLength(1);
  });
});
