import { FakeClock } from '../../../test/support/fake-clock';
import { DeletedUserGate } from './deleted-user.gate';
import { DeletedUsersRepository } from './deleted-users.repository';

const USER = '11111111-1111-4111-8111-111111111111';

// 손으로 쓴 가짜 저장소: 조회 횟수를 센다.
class FakeDeletedUsersRepository {
  reads = 0;
  deleted = new Set<string>();
  isDeleted(userId: string): Promise<boolean> {
    this.reads += 1;
    return Promise.resolve(this.deleted.has(userId));
  }
}

describe('DeletedUserGate', () => {
  let repo: FakeDeletedUsersRepository;
  let clock: FakeClock;
  let gate: DeletedUserGate;

  beforeEach(() => {
    repo = new FakeDeletedUsersRepository();
    clock = new FakeClock();
    gate = new DeletedUserGate(
      repo as unknown as DeletedUsersRepository,
      clock,
    );
  });

  it('does not read the database again within the live window', async () => {
    await expect(gate.isDeleted(USER)).resolves.toBe(false);
    await expect(gate.isDeleted(USER)).resolves.toBe(false);
    expect(repo.reads).toBe(1);
  });

  it('reads again after the live window and notices a deletion made elsewhere', async () => {
    await gate.isDeleted(USER);
    repo.deleted.add(USER);
    clock.advance(5_001);
    await expect(gate.isDeleted(USER)).resolves.toBe(true);
    expect(repo.reads).toBe(2);
  });

  it('remembers a deleted user for good without reading again', async () => {
    repo.deleted.add(USER);
    await gate.isDeleted(USER);
    clock.advance(60 * 60 * 1000);
    await expect(gate.isDeleted(USER)).resolves.toBe(true);
    expect(repo.reads).toBe(1);
  });

  it('blocks at once after markDeleted even inside the live window', async () => {
    await gate.isDeleted(USER);
    gate.markDeleted(USER);
    await expect(gate.isDeleted(USER)).resolves.toBe(true);
    expect(repo.reads).toBe(1);
  });

  it('forgets a deletion that was undone', async () => {
    gate.markDeleted(USER);
    gate.unmarkDeleted(USER);
    await expect(gate.isDeleted(USER)).resolves.toBe(false);
    expect(repo.reads).toBe(1);
  });
});
