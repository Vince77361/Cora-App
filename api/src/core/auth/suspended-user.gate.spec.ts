import { FakeClock } from '../../../test/support/fake-clock';
import { SuspendedUserGate } from './suspended-user.gate';
import { SuspendedUsersRepository } from './suspended-users.repository';

const USER = '11111111-1111-4111-8111-111111111111';

// 손으로 쓴 가짜 저장소: 조회 횟수를 센다.
class FakeSuspendedUsersRepository {
  reads = 0;
  suspended = new Set<string>();
  isSuspended(userId: string): Promise<boolean> {
    this.reads += 1;
    return Promise.resolve(this.suspended.has(userId));
  }
}

describe('SuspendedUserGate', () => {
  let repo: FakeSuspendedUsersRepository;
  let clock: FakeClock;
  let gate: SuspendedUserGate;

  beforeEach(() => {
    repo = new FakeSuspendedUsersRepository();
    clock = new FakeClock();
    gate = new SuspendedUserGate(
      repo as unknown as SuspendedUsersRepository,
      clock,
    );
  });

  it('does not read the database again within the live window', async () => {
    await expect(gate.isSuspended(USER)).resolves.toBe(false);
    await expect(gate.isSuspended(USER)).resolves.toBe(false);
    expect(repo.reads).toBe(1);
  });

  it('notices a suspension made elsewhere after the live window', async () => {
    await gate.isSuspended(USER);
    repo.suspended.add(USER);
    clock.advance(5_001);
    await expect(gate.isSuspended(USER)).resolves.toBe(true);
    expect(repo.reads).toBe(2);
  });

  it('reads the database again right after forget', async () => {
    await gate.isSuspended(USER);
    repo.suspended.add(USER);
    gate.forget(USER);
    await expect(gate.isSuspended(USER)).resolves.toBe(true);
    expect(repo.reads).toBe(2);
  });

  it('lets a user in again after the live window once the suspension was lifted', async () => {
    repo.suspended.add(USER);
    await expect(gate.isSuspended(USER)).resolves.toBe(true);
    repo.suspended.delete(USER);
    // 기억 안에서는 아직 정지 상태다. 영영 기억하지 않는다.
    await expect(gate.isSuspended(USER)).resolves.toBe(true);
    clock.advance(5_001);
    await expect(gate.isSuspended(USER)).resolves.toBe(false);
  });
});
