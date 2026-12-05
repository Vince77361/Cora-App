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

  it('remembers a deleted answer only for the live window', async () => {
    repo.deleted.add(USER);
    await gate.isDeleted(USER);
    await gate.isDeleted(USER);
    expect(repo.reads).toBe(1);
    clock.advance(5_001);
    await gate.isDeleted(USER);
    expect(repo.reads).toBe(2);
  });

  it('lets a user in again after a deletion it learned from the database was undone', async () => {
    // 접수와 되돌림 사이의 틈에 다른 서버(이 게이트 인스턴스)가 DB에서 "탈퇴함"을 읽었다.
    repo.deleted.add(USER);
    await expect(gate.isDeleted(USER)).resolves.toBe(true);
    // 그 뒤 접수가 되돌려져 DB의 deleted_at이 비었다. 이 인스턴스는 되돌리는 쪽이 아니라 기억을 지울 수 없다.
    repo.deleted.delete(USER);
    clock.advance(5_001);
    await expect(gate.isDeleted(USER)).resolves.toBe(false);
  });

  it('lets a user in again after markDeleted was followed by an undo that happened elsewhere', async () => {
    gate.markDeleted(USER);
    clock.advance(5_001);
    await expect(gate.isDeleted(USER)).resolves.toBe(false);
  });

  it('keeps a markDeleted that lands while a database read is in flight', async () => {
    let release: (value: boolean) => void = () => undefined;
    const pending = new Promise<boolean>((resolve) => {
      release = resolve;
    });
    repo.isDeleted = () => pending;
    const read = gate.isDeleted(USER);
    gate.markDeleted(USER);
    release(false);
    await expect(read).resolves.toBe(true);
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
