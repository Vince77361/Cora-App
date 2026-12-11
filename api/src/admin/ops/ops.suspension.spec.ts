import { Prisma } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { UsersService } from '../../accounts/users/users.service';
import { parseOpsArgs } from './ops-args';
import { NewAuditRow, OpsRepository } from './ops.repository';
import { OpsRunner } from './ops.runner';
import { OpsService } from './ops.service';

const USER = '11111111-1111-4111-8111-111111111111';
const GONE = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-11T03:00:00.000Z');
const WHO = ['--operator', '김운영', '--reason', '반복 신고 확인 후 정지'];

// 메모리에 쓰는 손 구현. 실제 열 쓰기와 가드 동작은 ops e2e가 DB로 확인한다.
class FakeOpsRepository extends OpsRepository {
  readonly audits: NewAuditRow[] = [];
  constructor() {
    super(null as never);
  }
  transaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return run({} as Prisma.TransactionClient);
  }
  writeAudit(row: NewAuditRow): Promise<void> {
    this.audits.push(row);
    return Promise.resolve();
  }
}

// 사용자 서비스의 정지·해제만 메모리로 흉내 낸다(UsersRepository의 조건과 같은 규칙).
class FakeUsers {
  readonly suspendedAt = new Map<string, Date | null>([[USER, null]]);
  suspend(userId: string, now: Date) {
    if (!this.suspendedAt.has(userId)) return Promise.resolve('NOT_FOUND');
    if (this.suspendedAt.get(userId) !== null) {
      return Promise.resolve('ALREADY');
    }
    this.suspendedAt.set(userId, now);
    return Promise.resolve('SUSPENDED');
  }
  unsuspend(userId: string) {
    if (!this.suspendedAt.has(userId)) return Promise.resolve('NOT_FOUND');
    if (this.suspendedAt.get(userId) === null) {
      return Promise.resolve('NOT_SUSPENDED');
    }
    this.suspendedAt.set(userId, null);
    return Promise.resolve('RESUMED');
  }
}

// 이 명령은 저장소·시계·사용자 서비스만 쓴다. 돈·협업·작업 큐에 닿으면 던져서 건드리지 않는 것을 보인다.
function untouchable(): never {
  throw new Error('이 명령이 건드리면 안 되는 의존성을 건드렸어요.');
}
const trap = new Proxy({}, { get: untouchable });

function setup() {
  const repository = new FakeOpsRepository();
  const users = new FakeUsers();
  const clock = new FakeClock(NOW);
  const t = trap as never;
  const service = new OpsService(
    repository,
    t,
    t,
    t,
    t,
    t,
    t,
    t,
    t,
    clock,
    t,
    t,
    t,
    t,
    t,
    t,
    t,
    t,
    t,
    users as unknown as UsersService,
  );
  return { repository, users, runner: new OpsRunner(service), clock };
}

function run(runner: OpsRunner, name: string, ...args: string[]) {
  const parsed = parseOpsArgs([name, ...args]);
  if (!parsed.ok) throw new Error(parsed.error);
  return runner.execute(parsed.command);
}

describe('suspend-user and unsuspend-user', () => {
  it('suspends a user, writes an audit row with the reason, and touches no money dependency', async () => {
    const { repository, users, runner } = setup();
    const result = await run(runner, 'suspend-user', '--user', USER, ...WHO);
    expect(result.exitCode).toBe(0);
    expect(users.suspendedAt.get(USER)).toEqual(NOW);
    expect(repository.audits).toHaveLength(1);
    expect(repository.audits[0]).toMatchObject({
      command: 'suspend-user',
      collaborationId: null,
      operator: '김운영',
      reason: '반복 신고 확인 후 정지',
      detail: { userId: USER, changed: true },
    });
  });

  it('is idempotent: suspending twice keeps the first time and records that nothing changed', async () => {
    const { repository, users, runner, clock } = setup();
    await run(runner, 'suspend-user', '--user', USER, ...WHO);
    clock.advance(60_000);
    const again = await run(runner, 'suspend-user', '--user', USER, ...WHO);
    expect(again.exitCode).toBe(0);
    expect(again.output[0]).toContain('이미 이용이 정지돼 있어요');
    expect(users.suspendedAt.get(USER)).toEqual(NOW);
    expect(repository.audits.map((a) => a.detail)).toEqual([
      { userId: USER, changed: true },
      { userId: USER, changed: false },
    ]);
  });

  it('lifts a suspension and is idempotent when the user is not suspended', async () => {
    const { repository, users, runner } = setup();
    await run(runner, 'suspend-user', '--user', USER, ...WHO);
    const lifted = await run(runner, 'unsuspend-user', '--user', USER, ...WHO);
    expect(lifted.exitCode).toBe(0);
    expect(users.suspendedAt.get(USER)).toBeNull();
    const again = await run(runner, 'unsuspend-user', '--user', USER, ...WHO);
    expect(again.exitCode).toBe(0);
    expect(again.output[0]).toContain('정지돼 있지 않아요');
    expect(
      repository.audits.filter((a) => a.command === 'unsuspend-user'),
    ).toHaveLength(2);
    expect(repository.audits.at(-1)?.detail).toEqual({
      userId: USER,
      changed: false,
    });
  });

  it('refuses an unknown or withdrawn user without an audit row', async () => {
    const { repository, runner } = setup();
    for (const name of ['suspend-user', 'unsuspend-user']) {
      const result = await run(runner, name, '--user', GONE, ...WHO);
      expect(result.exitCode).toBe(1);
      expect(result.output[0]).toContain('사용자를 찾을 수 없어요');
    }
    expect(repository.audits).toEqual([]);
  });

  it('requires operator and reason and a user id', () => {
    expect(parseOpsArgs(['suspend-user', '--user', USER]).ok).toBe(false);
    expect(parseOpsArgs(['suspend-user', ...WHO]).ok).toBe(false);
    expect(parseOpsArgs(['suspend-user', '--user', 'nope', ...WHO]).ok).toBe(
      false,
    );
    expect(parseOpsArgs(['unsuspend-user', '--user', USER, ...WHO]).ok).toBe(
      true,
    );
  });
});
