import { DevicesRepository } from '../../src/accounts/devices/devices.repository';
import { prisma } from './setup-db';

const USER = '88888888-8888-4888-8888-888888888881';
const OTHER = '88888888-8888-4888-8888-888888888882';
const AT = new Date('2026-12-06T00:00:00.000Z');
const minutesAfter = (n: number) => new Date(AT.getTime() + n * 60_000);

describe('devices repository', () => {
  const repo = new DevicesRepository(prisma as never);

  it('creates the user row when a device comes before the first /me', async () => {
    await repo.upsert(USER, 't-1', 'IOS', AT);

    expect(await prisma.user.count({ where: { id: USER } })).toBe(1);
    expect(await repo.listForUser(USER)).toMatchObject([
      { token: 't-1', platform: 'IOS' },
    ]);
  });

  it('registers nothing for a user who has deleted the account', async () => {
    await repo.upsert(USER, 't-1', 'IOS', AT);
    await prisma.user.update({ where: { id: USER }, data: { deletedAt: AT } });
    await repo.deleteAllFor(USER);

    // 탈퇴 정리 뒤에 늦게 도착한 등록 요청.
    await repo.upsert(USER, 't-2', 'IOS', minutesAfter(1));

    expect(await repo.listForUser(USER)).toEqual([]);
    expect(await prisma.deviceToken.count()).toBe(0);
  });

  it('does not take a token over for a user who has deleted the account', async () => {
    await repo.upsert(OTHER, 't-1', 'IOS', AT);
    await repo.upsert(USER, 't-0', 'IOS', AT);
    await prisma.user.update({ where: { id: USER }, data: { deletedAt: AT } });

    await repo.upsert(USER, 't-1', 'ANDROID', minutesAfter(1));

    expect(await repo.listForUser(OTHER)).toMatchObject([
      { token: 't-1', platform: 'IOS' },
    ]);
  });

  it('moves the row to the new user when the same token comes from another user', async () => {
    await repo.upsert(USER, 't-1', 'IOS', AT);
    await repo.upsert(OTHER, 't-1', 'ANDROID', minutesAfter(1));

    expect(await repo.listForUser(USER)).toEqual([]);
    expect(await repo.listForUser(OTHER)).toMatchObject([
      { token: 't-1', platform: 'ANDROID' },
    ]);
    expect(await prisma.deviceToken.count()).toBe(1);
  });

  it('keeps the newest rows and drops the rest when pruning', async () => {
    for (let i = 0; i < 4; i += 1) {
      await repo.upsert(USER, `t-${i}`, 'ANDROID', minutesAfter(i));
    }
    await repo.upsert(OTHER, 'o-1', 'IOS', AT);

    await repo.pruneOldest(USER, 2);

    expect((await repo.listForUser(USER)).map((d) => d.token).sort()).toEqual([
      't-2',
      't-3',
    ]);
    expect(await repo.listForUser(OTHER)).toHaveLength(1);
    // 상한 안이면 아무것도 지우지 않는다.
    await repo.pruneOldest(USER, 2);
    expect(await repo.listForUser(USER)).toHaveLength(2);
  });

  it('deletes by token only for the owner and by id for the push adapter', async () => {
    await repo.upsert(USER, 't-1', 'IOS', AT);
    await repo.upsert(OTHER, 't-2', 'IOS', AT);

    await repo.deleteByToken(USER, 't-2');
    expect(await prisma.deviceToken.count()).toBe(2);

    await repo.deleteByToken(USER, 't-1');
    const [other] = await repo.listForUser(OTHER);
    await repo.deleteById(other.id);
    await repo.deleteById(other.id);
    expect(await prisma.deviceToken.count()).toBe(0);
  });

  it('deletes every device of one user', async () => {
    await repo.upsert(USER, 't-1', 'IOS', AT);
    await repo.upsert(USER, 't-2', 'IOS', AT);
    await repo.upsert(OTHER, 't-3', 'IOS', AT);

    await repo.deleteAllFor(USER);

    expect(await prisma.deviceToken.count({ where: { userId: USER } })).toBe(0);
    expect(await prisma.deviceToken.count({ where: { userId: OTHER } })).toBe(
      1,
    );
  });
});
