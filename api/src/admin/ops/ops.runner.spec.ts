import { Prisma } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeOperatorsRepository } from '../../../test/support/fake-operators.repository';
import { OperatorAccountsService } from '../admin/operator-accounts.service';
import { sha256Hex } from '../admin/operator-credentials';
import { securityLog } from '../../core/common/logging/security-log';
import { COMMAND_SPECS } from './commands/command-specs';
import { ParsedOpsCommand, parseOpsArgs } from './ops-args';
import {
  creatorTextClearData,
  NewAuditRow,
  OpsRepository,
} from './ops.repository';
import { OpsRunner } from './ops.runner';
import { OpsService } from './ops.service';

jest.mock('../../core/common/logging/security-log', () => ({
  securityLog: jest.fn(),
}));

const USER = '11111111-1111-4111-8111-111111111111';
const WHO = ['--operator', '김운영', '--reason', '신고 확인 후 처리'];

interface ProfileText {
  bio: string | null;
  naverBlogId: string | null;
  naverBlogVerifyCode: string | null;
  naverBlogVerifiedAt: Date | null;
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
    // 실제 저장소가 쓰는 것과 같은 "지울 열" 목록을 쓴다(그 목록이 확인 열을 빠뜨리면 이 시험이 잡는다).
    Object.assign(row, creatorTextClearData(field));
    return Promise.resolve({ hadValue });
  }
}

// 이 명령은 저장소와 시계만 쓴다. 다른 의존성에 닿으면 던져서 돈 길을 건드리지 않는 것을 보인다.
function untouchable(): never {
  throw new Error('이 명령이 읽으면 안 되는 의존성을 건드렸어요.');
}
const trap = new Proxy({}, { get: untouchable });

const NOW = new Date('2026-11-25T03:00:00.000Z');
const SETUP_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function setup() {
  const repository = new FakeOpsRepository();
  const operators = new FakeOperatorsRepository();
  const clock = new FakeClock(NOW);
  repository.profiles.set(USER, {
    bio: '소개 글이에요',
    naverBlogId: 'min_closet',
    naverBlogVerifyCode: 'CORA-AB23CD',
    naverBlogVerifiedAt: new Date('2026-11-24T03:00:00.000Z'),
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
    clock,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    // 설정 코드를 고정해 출력·저장 값을 그대로 비교한다.
    new OperatorAccountsService(operators, clock, () => SETUP_CODE),
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
    trap as never,
  );
  return { repository, operators, runner: new OpsRunner(service) };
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
    // 소개만 지우면 블로그 아이디와 본인 확인은 그대로다.
    expect(repository.profiles.get(USER)).toMatchObject({
      bio: null,
      naverBlogId: 'min_closet',
      naverBlogVerifyCode: 'CORA-AB23CD',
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
    expect(repository.profiles.get(USER)).toMatchObject({
      bio: '소개 글이에요',
      naverBlogId: null,
    });
    expect(repository.audits[0].detail).toMatchObject({ field: 'blog' });
  });

  it('clears verification when an operator clears the blog', async () => {
    const { runner, repository } = setup();

    const result = await runner.execute(
      parsed('--user', USER, '--field', 'blog', ...WHO),
    );

    expect(result.exitCode).toBe(0);
    expect(repository.profiles.get(USER)).toEqual({
      bio: '소개 글이에요',
      naverBlogId: null,
      naverBlogVerifyCode: null,
      naverBlogVerifiedAt: null,
    });
    // 소개를 지울 때는 확인 열을 건드리지 않는다.
    expect(creatorTextClearData('bio')).toEqual({ bio: null });
  });

  it('rejects an unknown field and changes nothing', async () => {
    const { runner, repository } = setup();

    const result = await runner.execute(handBuilt('nickname'));

    expect(result.exitCode).toBe(1);
    expect(result.output.join('\n')).toContain('bio');
    expect(repository.profiles.get(USER)).toMatchObject({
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

const OPERATOR_ID = '22222222-2222-4222-8222-222222222222';

function command(...argv: string[]): ParsedOpsCommand {
  const result = parseOpsArgs(argv);
  if (!result.ok) throw new Error(result.error);
  return result.command;
}

const addKim = (role = 'ADMIN') =>
  command(
    'operator-add',
    '--login',
    'kim.ops',
    '--name',
    '김운영',
    '--role',
    role,
    ...WHO,
  );

describe('operator account commands through OpsRunner.execute', () => {
  beforeEach(() => logged.mockClear());

  it('prints a setup code once and stores only its hash', async () => {
    const { runner, repository, operators } = setup();

    const result = await runner.execute(addKim());

    expect(result.exitCode).toBe(0);
    const out = result.output.join('\n');
    expect(out.split(SETUP_CODE)).toHaveLength(2);
    expect(operators.operators).toHaveLength(1);
    expect(operators.operators[0]).toMatchObject({
      login: 'kim.ops',
      displayName: '김운영',
      role: 'ADMIN',
      setupTokenHash: sha256Hex(SETUP_CODE),
      setupExpiresAt: new Date(NOW.getTime() + 24 * 60 * 60 * 1000),
    });
    expect(JSON.stringify(operators.operators)).not.toContain(SETUP_CODE);
    // 감사 기록에는 아이디와 역할만 남고 코드는 남지 않는다.
    expect(repository.audits).toHaveLength(1);
    expect(repository.audits[0]).toMatchObject({
      command: 'operator-add',
      collaborationId: null,
      operator: '김운영',
      reason: '신고 확인 후 처리',
      operatorId: null,
    });
    expect(repository.audits[0].detail).toEqual({
      login: 'kim.ops',
      role: 'ADMIN',
    });
    expect(JSON.stringify(repository.audits)).not.toContain(SETUP_CODE);
    // 보안 로그에도 코드와 아이디가 없다.
    expect(JSON.stringify(logged.mock.calls)).not.toContain(SETUP_CODE);
    expect(JSON.stringify(logged.mock.calls)).not.toContain('kim.ops');
    expect(logged).toHaveBeenCalledWith('OPS_COMMAND', {
      target: undefined,
      result: 'ALLOWED',
      reason: 'operator-add',
    });
  });

  it('rejects an unknown role', async () => {
    const { runner, repository, operators } = setup();
    // 명령줄은 파서가 먼저 거절하고, 파서를 거치지 않은 값(관리자 웹 등)은 서비스가 OpsError로 거절한다.
    const parsedRole = parseOpsArgs([
      'operator-add',
      '--login',
      'kim.ops',
      '--name',
      '김운영',
      '--role',
      'OWNER',
      ...WHO,
    ]);
    const handBuiltRole: ParsedOpsCommand = {
      ...addKim(),
      values: { login: 'kim.ops', name: '김운영', role: 'admin' },
    };

    const result = await runner.execute(handBuiltRole);

    expect(parsedRole.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.output.join('\n')).toContain('VIEWER');
    expect(logged).toHaveBeenCalledWith('OPS_COMMAND', {
      target: undefined,
      result: 'DENIED',
      reason: 'operator-add',
    });
    expect(operators.operators).toHaveLength(0);
    expect(repository.audits).toHaveLength(0);
  });

  it('rejects adding a login that already exists', async () => {
    const { runner, repository, operators } = setup();
    await runner.execute(addKim());

    const again = await runner.execute(addKim('VIEWER'));

    expect(again.exitCode).toBe(1);
    expect(again.output.join('\n')).toContain('이미');
    expect(again.output.join('\n')).not.toContain(SETUP_CODE);
    expect(operators.operators).toHaveLength(1);
    expect(operators.operators[0].role).toBe('ADMIN');
    expect(repository.audits).toHaveLength(1);
  });

  it('disables an operator and ends their sessions', async () => {
    const { runner, repository, operators } = setup();
    await runner.execute(addKim());
    const id = operators.operators[0].id;
    operators.sessions.push(
      { id: 's1', operatorId: id, revokedAt: null },
      { id: 's2', operatorId: id, revokedAt: null },
      { id: 's3', operatorId: OPERATOR_ID, revokedAt: null },
    );

    const result = await runner.execute(
      command('operator-disable', '--login', 'kim.ops', ...WHO),
    );

    expect(result.exitCode).toBe(0);
    expect(operators.operators[0].disabledAt).toEqual(NOW);
    expect(operators.operators[0].setupTokenHash).toBeNull();
    expect(operators.sessions.map((s) => s.revokedAt)).toEqual([
      NOW,
      NOW,
      null,
    ]);
    expect(repository.audits[1]).toMatchObject({
      command: 'operator-disable',
      collaborationId: null,
      detail: { login: 'kim.ops' },
    });
    const missing = await runner.execute(
      command('operator-disable', '--login', 'nobody', ...WHO),
    );
    expect(missing.exitCode).toBe(1);
    expect(repository.audits).toHaveLength(2);
  });

  it('resets an operator and prints the new setup code once', async () => {
    const { runner, repository, operators } = setup();
    await runner.execute(addKim());
    operators.operators[0].passwordHash = 'scrypt$…';

    const result = await runner.execute(
      command('operator-reset', '--login', 'kim.ops', ...WHO),
    );

    expect(result.exitCode).toBe(0);
    expect(result.output.join('\n').split(SETUP_CODE)).toHaveLength(2);
    expect(operators.operators[0].passwordHash).toBeNull();
    expect(repository.audits[1]).toMatchObject({
      command: 'operator-reset',
      detail: { login: 'kim.ops' },
    });
    expect(JSON.stringify(repository.audits)).not.toContain(SETUP_CODE);
  });

  it('records operator_id in the audit log when the runner is given one', async () => {
    const { runner, repository } = setup();

    await runner.execute(parsed('--user', USER, '--field', 'bio', ...WHO));
    await runner.execute({
      ...parsed('--user', USER, '--field', 'blog', ...WHO),
      operatorId: OPERATOR_ID,
    });

    // 명령줄 실행은 null, 관리자 웹이 채운 실행은 그 운영자 id다.
    expect(repository.audits.map((a) => a.operatorId)).toEqual([
      null,
      OPERATOR_ID,
    ]);
  });

  it('refuses a cli-only command when it comes with an operator id', async () => {
    const { runner, operators, repository } = setup();

    const result = await runner.execute({
      ...addKim(),
      operatorId: OPERATOR_ID,
    });

    expect(result.exitCode).toBe(1);
    expect(operators.operators).toHaveLength(0);
    expect(repository.audits).toHaveLength(0);
  });
});

describe('unbind-channel through OpsRunner', () => {
  const CREATOR = '66666666-6666-4666-8666-666666666666';

  function runnerWith(unbind: jest.Mock) {
    return new OpsRunner({ unbindChannel: unbind } as unknown as OpsService);
  }

  it('passes the creator and platform to the service and logs the creator as the target', async () => {
    const unbind = jest
      .fn()
      .mockResolvedValue({ lines: ['채널 묶기를 풀었어요.'], warnings: [] });
    const result = await runnerWith(unbind).execute(
      command(
        'unbind-channel',
        '--creator',
        CREATOR,
        '--platform',
        'YOUTUBE',
        ...WHO,
      ),
    );
    expect(result).toEqual({ exitCode: 0, output: ['채널 묶기를 풀었어요.'] });
    expect(unbind).toHaveBeenCalledWith(CREATOR, 'YOUTUBE', {
      operator: '김운영',
      reason: '신고 확인 후 처리',
      operatorId: undefined,
    });
    expect(logged).toHaveBeenCalledWith('OPS_COMMAND', {
      target: CREATOR,
      result: 'ALLOWED',
      reason: 'unbind-channel',
    });
  });

  it('refuses to parse a platform other than YOUTUBE or a missing reason', () => {
    expect(
      parseOpsArgs([
        'unbind-channel',
        '--creator',
        CREATOR,
        '--platform',
        'INSTAGRAM',
        ...WHO,
      ]).ok,
    ).toBe(false);
    expect(
      parseOpsArgs([
        'unbind-channel',
        '--creator',
        CREATOR,
        '--platform',
        'YOUTUBE',
        '--operator',
        '김운영',
      ]).ok,
    ).toBe(false);
  });
});
