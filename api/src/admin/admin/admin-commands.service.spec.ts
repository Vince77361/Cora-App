import { Logger } from '@nestjs/common';
import { AppError } from '../../core/common/errors/app-error';
import { COMMAND_SPECS, CommandSpec } from '../ops/commands/command-specs';
import type { ParsedOpsCommand } from '../ops/ops-args';
import type { OpsRunner, OpsRunResult } from '../ops/ops.runner';
import {
  AdminCommandsService,
  COMMAND_NOT_FOUND_MESSAGE,
  DEDICATED_ROUTE_COMMANDS,
  REASON_REQUIRED_MESSAGE,
  ROLE_DENIED_MESSAGE,
  STEP_UP_FAILED_MESSAGE,
  UNKNOWN_VALUE_MESSAGE,
  webCommandsFor,
} from './admin-commands.service';
import type { AdminOperator } from './admin-session.guard';
import type { OperatorAuthService } from './operator-auth.service';

const ID = '0b6f1c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b';
const REASON = '사장님 요청으로 확인';

const operatorOf = (role: AdminOperator['role']): AdminOperator => ({
  id: 'op-1',
  login: 'ops.kim',
  displayName: '김운영',
  role,
});

// 실행만 흉내 낸다. 받은 명령을 남겨 서비스가 무엇을 넘겼는지 본다.
class FakeOpsRunner {
  calls: ParsedOpsCommand[] = [];
  result: OpsRunResult = { exitCode: 0, output: ['처리했어요.'] };

  execute(command: ParsedOpsCommand): Promise<OpsRunResult> {
    this.calls.push(command);
    return Promise.resolve(this.result);
  }
}

// 확인 코드 검사만 흉내 낸다. 불렸는지(코드가 쓰였는지)를 본다.
class FakeStepUp {
  calls: { operatorId: string; code: string | undefined }[] = [];
  answer = true;

  verifyStepUp(operatorId: string, code: string | undefined): Promise<boolean> {
    this.calls.push({ operatorId, code });
    return Promise.resolve(this.answer);
  }
}

describe('AdminCommandsService', () => {
  let runner: FakeOpsRunner;
  let stepUp: FakeStepUp;
  let service: AdminCommandsService;
  let warns: string[];

  beforeEach(() => {
    runner = new FakeOpsRunner();
    stepUp = new FakeStepUp();
    service = new AdminCommandsService(
      runner as unknown as OpsRunner,
      stepUp as unknown as OperatorAuthService,
    );
    warns = [];
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation((m: unknown) => void warns.push(String(m)));
  });
  afterEach(() => jest.restoreAllMocks());

  async function errorOf(promise: Promise<unknown>): Promise<AppError> {
    const error = await promise.then(() => null).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }

  describe('list', () => {
    it('lists only the commands the role can run with their flags and step-up marks', () => {
      // VIEWER의 유일한 명령 show는 협업 상세(전용 경로)로만 보이므로 일반 목록은 비어 있다.
      expect(service.list(operatorOf('VIEWER')).map((c) => c.name)).toEqual([]);
      const operatorNames = service
        .list(operatorOf('OPERATOR'))
        .map((c) => c.name);
      expect(operatorNames).toContain('halt');
      expect(operatorNames).toContain('clear-creator-text');
      expect(operatorNames).toContain('unbind-channel');
      expect(operatorNames).not.toContain('force-payout');

      const admin = service.list(operatorOf('ADMIN'));
      expect(admin.find((c) => c.name === 'force-payout')).toEqual({
        name: 'force-payout',
        summary: COMMAND_SPECS.find((s) => s.name === 'force-payout')!.summary,
        readOnly: false,
        needsStepUp: true,
        flags: [
          {
            name: 'collaboration',
            kind: 'uuid',
            help: '협업 id',
            optional: false,
            choices: null,
          },
          {
            name: 'amount',
            kind: 'int',
            help: '지급액(원, 보관액 이하)',
            optional: false,
            choices: null,
          },
        ],
      });
      expect(
        webCommandsFor('ADMIN', COMMAND_SPECS).find((c) => c.name === 'show'),
      ).toMatchObject({
        readOnly: true,
        needsStepUp: false,
      });
      expect(admin.find((c) => c.name === 'halt')).toMatchObject({
        readOnly: false,
        needsStepUp: false,
      });
      // 서버 전용 명령은 어느 역할에도 보이지 않는다.
      for (const spec of COMMAND_SPECS.filter((s) => s.cliOnly)) {
        expect(admin.map((c) => c.name)).not.toContain(spec.name);
      }
    });

    it('leaves out a role-table command that the specs do not have yet', () => {
      const specs: CommandSpec[] = COMMAND_SPECS.filter(
        (s) => s.name !== 'halt',
      );
      const names = webCommandsFor('OPERATOR', specs).map((c) => c.name);
      expect(names).not.toContain('halt');
      expect(names).toContain('resume');
      // 표에 있지만 명령이 아직 없는 post-note도 목록이 지어내지 않는다.
      if (!COMMAND_SPECS.some((s) => s.name === 'post-note')) {
        expect(
          webCommandsFor('OPERATOR', COMMAND_SPECS).map((c) => c.name),
        ).not.toContain('post-note');
      }
    });
  });

  describe('runFromCommandsEndpoint', () => {
    it('answers 404 for show and conversation commands on the generic path and leaves them out of the list', async () => {
      expect([...DEDICATED_ROUTE_COMMANDS].sort()).toEqual([
        'post-note',
        'show',
        'show-conversation',
      ]);
      for (const role of ['VIEWER', 'OPERATOR', 'ADMIN'] as const) {
        const names = service.list(operatorOf(role)).map((c) => c.name);
        for (const name of DEDICATED_ROUTE_COMMANDS) {
          expect(names).not.toContain(name);
          const error = await errorOf(
            service.runFromCommandsEndpoint(operatorOf(role), name, {
              values:
                name === 'show' ? { collaboration: ID } : { conversation: ID },
              reason: REASON,
            }),
          );
          expect(error.code).toBe('NOT_FOUND');
          expect(error.message).toBe(COMMAND_NOT_FOUND_MESSAGE);
        }
      }
      expect(runner.calls).toEqual([]);
      // 전용 경로(Task 8)가 조건을 확인한 뒤 부르는 내부 run은 그대로 실행한다.
      await service.run(operatorOf('OPERATOR'), 'show-conversation', {
        values: { conversation: ID },
        reason: REASON,
      });
      expect(runner.calls).toHaveLength(1);
      expect(runner.calls[0].spec.name).toBe('show-conversation');
    });

    it('runs other commands on the generic path the same way as run', async () => {
      const result = await service.runFromCommandsEndpoint(
        operatorOf('OPERATOR'),
        'halt',
        { values: { collaboration: ID }, reason: REASON },
      );
      expect(result).toEqual({ exitCode: 0, lines: ['처리했어요.'] });
      expect(runner.calls[0]).toMatchObject({
        operator: 'web:ops.kim',
        operatorId: 'op-1',
      });
    });
  });

  describe('run', () => {
    it('answers 404 for an unknown or cli-only command before looking at the role', async () => {
      for (const name of ['drop-everything', 'operator-add', '__proto__']) {
        const error = await errorOf(
          service.run(operatorOf('ADMIN'), name, {
            values: {},
            reason: REASON,
          }),
        );
        expect(error.code).toBe('NOT_FOUND');
        expect(error.message).toBe(COMMAND_NOT_FOUND_MESSAGE);
      }
      expect(runner.calls).toEqual([]);
      expect(warns.join('\n')).not.toContain('ADMIN_DENIED');
    });

    it('forbids a command outside the role and logs the denial without asking for a code', async () => {
      const error = await errorOf(
        service.run(operatorOf('VIEWER'), 'halt', {
          values: { collaboration: ID },
          reason: REASON,
        }),
      );
      expect(error.code).toBe('FORBIDDEN');
      expect(error.message).toBe(ROLE_DENIED_MESSAGE);
      const operatorError = await errorOf(
        service.run(operatorOf('OPERATOR'), 'force-payout', {
          values: { collaboration: ID, amount: 1000 },
          reason: REASON,
          stepUpCode: '123456',
        }),
      );
      expect(operatorError.code).toBe('FORBIDDEN');
      expect(stepUp.calls).toEqual([]);
      expect(runner.calls).toEqual([]);
      const denied = warns
        .filter((w) => w.includes('ADMIN_DENIED'))
        .map((w) => JSON.parse(w) as Record<string, unknown>);
      expect(denied).toEqual([
        expect.objectContaining({
          userId: 'op-1',
          result: 'DENIED',
          reason: 'ROLE',
        }),
        expect.objectContaining({
          userId: 'op-1',
          result: 'DENIED',
          reason: 'ROLE',
        }),
      ]);
    });

    it('refuses value keys that are not flags of the command, operator and reason included, before the step-up', async () => {
      for (const key of ['operator', 'reason', 'operator-id', 'views', '']) {
        const error = await errorOf(
          service.run(operatorOf('ADMIN'), 'force-refund', {
            values: { collaboration: ID, [key]: 'web:someone-else' },
            reason: REASON,
            stepUpCode: '123456',
          }),
        );
        expect(error.code).toBe('VALIDATION_FAILED');
        expect(error.message).toBe(UNKNOWN_VALUE_MESSAGE);
      }
      expect(stepUp.calls).toEqual([]);
      expect(runner.calls).toEqual([]);
    });

    it('asks for a reason on a write command before using the step-up code', async () => {
      const error = await errorOf(
        service.run(operatorOf('ADMIN'), 'force-refund', {
          values: { collaboration: ID },
          stepUpCode: '123456',
        }),
      );
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.message).toBe(REASON_REQUIRED_MESSAGE);
      expect(stepUp.calls).toEqual([]);
      expect(runner.calls).toEqual([]);
    });

    it('refuses a money command when the step-up code is missing or rejected', async () => {
      stepUp.answer = false;
      for (const stepUpCode of [undefined, '123456']) {
        const error = await errorOf(
          service.run(operatorOf('ADMIN'), 'force-refund', {
            values: { collaboration: ID },
            reason: REASON,
            stepUpCode,
          }),
        );
        expect(error.code).toBe('UNAUTHENTICATED');
        expect(error.message).toBe(STEP_UP_FAILED_MESSAGE);
      }
      expect(stepUp.calls).toEqual([
        { operatorId: 'op-1', code: undefined },
        { operatorId: 'op-1', code: '123456' },
      ]);
      expect(runner.calls).toEqual([]);
    });

    it('checks the step-up code before parsing the command line', async () => {
      stepUp.answer = false;
      const error = await errorOf(
        service.run(operatorOf('ADMIN'), 'force-payout', {
          values: { collaboration: 'not-a-uuid', amount: 1000 },
          reason: REASON,
          stepUpCode: '123456',
        }),
      );
      expect(error.code).toBe('UNAUTHENTICATED');
      expect(stepUp.calls).toHaveLength(1);
    });

    it('runs a money command as the session operator with the operator id after a good code', async () => {
      const result = await service.run(operatorOf('ADMIN'), 'force-payout', {
        values: { amount: 30000, collaboration: ID },
        reason: REASON,
        stepUpCode: '123456',
      });
      expect(result).toEqual({ exitCode: 0, lines: ['처리했어요.'] });
      expect(stepUp.calls).toEqual([{ operatorId: 'op-1', code: '123456' }]);
      expect(runner.calls).toHaveLength(1);
      expect(runner.calls[0]).toMatchObject({
        operator: 'web:ops.kim',
        operatorId: 'op-1',
        reason: REASON,
        values: { collaboration: ID, amount: 30000 },
      });
      expect(runner.calls[0].spec.name).toBe('force-payout');
    });

    it('does not ask for a code on a command that moves no money', async () => {
      await service.run(operatorOf('OPERATOR'), 'halt', {
        values: { collaboration: ID },
        reason: REASON,
        stepUpCode: '123456',
      });
      expect(stepUp.calls).toEqual([]);
      expect(runner.calls).toHaveLength(1);
    });

    it('keeps a value or reason starting with two dashes as that value', async () => {
      const badId = await errorOf(
        service.run(operatorOf('OPERATOR'), 'halt', {
          values: { collaboration: '--operator=cli:someone' },
          reason: REASON,
        }),
      );
      expect(badId.code).toBe('VALIDATION_FAILED');
      expect(badId.message).toBe('--collaboration는 id(UUID) 형식이어야 해요.');
      const badField = await errorOf(
        service.run(operatorOf('OPERATOR'), 'clear-creator-text', {
          values: { user: ID, field: '--reason=다른 사유' },
          reason: REASON,
        }),
      );
      expect(badField.message).toBe(
        '--field는 bio 또는 blog 중 하나여야 해요.',
      );
      expect(runner.calls).toEqual([]);

      await service.run(operatorOf('OPERATOR'), 'halt', {
        values: { collaboration: ID },
        reason: '--operator=cli:someone 사칭 시도',
      });
      expect(runner.calls[0]).toMatchObject({
        operator: 'web:ops.kim',
        reason: '--operator=cli:someone 사칭 시도',
        operatorId: 'op-1',
      });
    });

    it('answers the first parse message only, not the usage text', async () => {
      const error = await errorOf(
        service.run(operatorOf('ADMIN'), 'force-payout', {
          values: { collaboration: ID },
          reason: REASON,
          stepUpCode: '123456',
        }),
      );
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.message).toBe(
        '--amount(지급액(원, 보관액 이하))가 필요해요.',
      );
      expect(runner.calls).toEqual([]);
    });

    it('runs the read-only show without operator and reason', async () => {
      await service.run(operatorOf('VIEWER'), 'show', {
        values: { collaboration: ID },
        reason: REASON,
      });
      expect(runner.calls).toHaveLength(1);
      expect(runner.calls[0]).toMatchObject({
        operator: '',
        reason: '',
        operatorId: 'op-1',
        values: { collaboration: ID },
      });
    });

    it('returns a refused command as exit code 1 with its lines', async () => {
      runner.result = {
        exitCode: 1,
        output: ['REFUNDED 단계에서는 쓸 수 없어요.'],
      };
      const result = await service.run(operatorOf('OPERATOR'), 'halt', {
        values: { collaboration: ID },
        reason: REASON,
      });
      expect(result).toEqual({
        exitCode: 1,
        lines: ['REFUNDED 단계에서는 쓸 수 없어요.'],
      });
    });
  });
});
