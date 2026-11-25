import { Prisma } from '@prisma/client';
import { FakeClock } from '../../test/support/fake-clock';
import { securityLog } from '../common/logging/security-log';
import { COMMAND_SPECS } from './commands/command-specs';
import { ParsedOpsCommand, parseOpsArgs } from './ops-args';
import { NewAuditRow, OpsRepository } from './ops.repository';
import { OpsRunner } from './ops.runner';
import { OpsService } from './ops.service';

jest.mock('../common/logging/security-log', () => ({
  securityLog: jest.fn(),
}));

const USER = '11111111-1111-4111-8111-111111111111';
const WHO = ['--operator', '김운영', '--reason', '신고 확인 후 처리'];

interface ProfileText {
  bio: string | null;
  naverBlogId: string | null;
}

// 서비스·러너의 연결만 보려고 메모리에 쓰는 손 구현. 실제 열 쓰기는 ops e2e가 DB로 확인한다.
class FakeOpsRepository extends OpsRepository {
  readonly profiles = new Map<string, ProfileText>();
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

  clearCreatorText(
    userId: string,
    field: 'bio' | 'blog',
  ): Promise<{ hadValue: boolean } | null> {
    const row = this.profiles.get(userId);
    if (!row) return Promise.resolve(null);
    const key = field === 'bio' ? 'bio' : 'naverBlogId';
    const hadValue = row[key] !== null;
    row[key] = null;
    return Promise.resolve({ hadValue });
  }
}

// 이 명령은 저장소와 시계만 쓴다. 다른 의존성에 닿으면 던져서 돈 길을 건드리지 않는 것을 보인다.
function untouchable(): never {
  throw new Error('이 명령이 읽으면 안 되는 의존성을 건드렸어요.');
}
const trap = new Proxy({}, { get: untouchable });

function setup() {
  const repository = new FakeOpsRepository();
  repository.profiles.set(USER, {
    bio: '소개 글이에요',
    naverBlogId: 'min_closet',
  });
  const service = new OpsService(
    repository,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    new FakeClock(new Date('2026-11-25T03:00:00.000Z')),
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
  );
  return { repository, runner: new OpsRunner(service) };
}

// 서비스를 직접 부르지 않고 파서를 거친 명령을 러너의 execute로 부른다: dispatch의 case와 로그 target이 빠진 것을 잡으려는 것이다.
function parsed(...args: string[]): ParsedOpsCommand {
  const result = parseOpsArgs(['clear-creator-text', ...args]);
  if (!result.ok) throw new Error(result.error);
  return result.command;
}

function handBuilt(field: string, operator = '김운영'): ParsedOpsCommand {
  const spec = COMMAND_SPECS.find((s) => s.name === 'clear-creator-text')!;
  return {
    spec,
    operator,
    reason: '신고 확인 후 처리',
    values: { user: USER, field },
  };
}

const logged = securityLog as jest.Mock;

describe('clear-creator-text through OpsRunner.execute', () => {
  beforeEach(() => logged.mockClear());

  it('is not rejected as an unknown command', async () => {
    const { runner } = setup();

    const result = await runner.execute(
      parsed('--user', USER, '--field', 'bio', ...WHO),
    );

    expect(result.output.join('\n')).not.toContain('모르는 명령');
    expect(result.exitCode).toBe(0);
  });

  it('clears the bio through the runner and writes an audit log', async () => {
    const { runner, repository } = setup();

    const result = await runner.execute(
      parsed('--user', USER, '--field', 'bio', ...WHO),
    );

    expect(result.exitCode).toBe(0);
    expect(result.output.join('\n')).toContain('소개');
    expect(repository.profiles.get(USER)).toEqual({
      bio: null,
      naverBlogId: 'min_closet',
    });
    expect(repository.audits).toHaveLength(1);
    expect(repository.audits[0]).toMatchObject({
      command: 'clear-creator-text',
      collaborationId: null,
      operator: '김운영',
      reason: '신고 확인 후 처리',
      detail: { userId: USER, field: 'bio', hadValue: true },
    });
  });

  it('clears the blog id through the runner', async () => {
    const { runner, repository } = setup();

    const result = await runner.execute(
      parsed('--user', USER, '--field', 'blog', ...WHO),
    );

    expect(result.exitCode).toBe(0);
    expect(result.output.join('\n')).toContain('블로그');
    expect(repository.profiles.get(USER)).toEqual({
      bio: '소개 글이에요',
      naverBlogId: null,
    });
    expect(repository.audits[0].detail).toMatchObject({ field: 'blog' });
  });

  it('rejects an unknown field and changes nothing', async () => {
    const { runner, repository } = setup();

    const result = await runner.execute(handBuilt('nickname'));

    expect(result.exitCode).toBe(1);
    expect(result.output.join('\n')).toContain('bio');
    expect(repository.profiles.get(USER)).toEqual({
      bio: '소개 글이에요',
      naverBlogId: 'min_closet',
    });
    expect(repository.audits).toHaveLength(0);
  });

  it('rejects a missing operator and a creator without a profile', async () => {
    const { runner, repository } = setup();

    const noOperator = await runner.execute(handBuilt('bio', ' '));
    repository.profiles.clear();
    const noProfile = await runner.execute(
      parsed('--user', USER, '--field', 'bio', ...WHO),
    );

    expect(noOperator.exitCode).toBe(1);
    expect(noProfile.exitCode).toBe(1);
    expect(noProfile.output.join('\n')).toContain('프로필');
    expect(repository.audits).toHaveLength(0);
  });

  it('records the user id as the security log target', async () => {
    const { runner } = setup();

    await runner.execute(parsed('--user', USER, '--field', 'bio', ...WHO));
    await runner.execute(handBuilt('nickname'));

    expect(logged).toHaveBeenCalledWith('OPS_COMMAND', {
      target: USER,
      result: 'ALLOWED',
      reason: 'clear-creator-text',
    });
    // 거절된 명령도 대상이 남아야 누가 무엇을 지우려 했는지 로그로 이어 볼 수 있다.
    expect(logged).toHaveBeenCalledWith('OPS_COMMAND', {
      target: USER,
      result: 'DENIED',
      reason: 'clear-creator-text',
    });
  });

  it('refuses to parse a field other than bio or blog on the command line', () => {
    const result = parseOpsArgs([
      'clear-creator-text',
      '--user',
      USER,
      '--field',
      'photo',
      ...WHO,
    ]);

    expect(result.ok).toBe(false);
  });
});
