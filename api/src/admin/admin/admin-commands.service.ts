import { Injectable } from '@nestjs/common';
import { OperatorRole } from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';
import { securityLog } from '../../core/common/logging/security-log';
import { COMMAND_SPECS, CommandSpec } from '../ops/commands/command-specs';
import { parseOpsArgs } from '../ops/ops-args';
import { OpsRunner } from '../ops/ops.runner';
import { canRun, needsStepUp } from './admin-roles';
import type { AdminOperator } from './admin-session.guard';
import { CommandResultModel } from './dto/command-result.model';
import { CommandSpecModel } from './dto/command-spec.model';
import { OperatorAuthService } from './operator-auth.service';

export const COMMAND_NOT_FOUND_MESSAGE = '모르는 명령이에요.';
export const ROLE_DENIED_MESSAGE = '이 명령을 실행할 권한이 없어요.';
// 값 이름을 되풀이하지 않는다(무엇을 보냈든 같은 문구).
export const UNKNOWN_VALUE_MESSAGE = '이 명령에 없는 값이 있어요.';
export const REASON_REQUIRED_MESSAGE = '사유를 5자 이상 적어 주세요.';
// 코드가 없든, 틀렸든, 이미 썼든(로그인 코드 포함), 잠겼든 같은 문구다(설계 3.8 [제안]).
export const STEP_UP_FAILED_MESSAGE = '인증 코드를 확인해 주세요.';

// 전용 경로가 있는 명령은 그 경로로만 실행한다. 일반 경로(GET·POST /admin/api/commands)에 두면 전용 경로의 검사를 건너뛰므로
// 목록에서 빼고 일반 실행은 모르는 명령과 같은 404로 답한다(역할 표에는 그대로 두어 전용 경로의 역할 검사가 같은 표를 쓴다).
// - 대화 명령: 설계 6.2의 열람 조건(신고·멈춤·이의가 걸린 방만)을 확인하는 전용 경로(Task 8).
// - show: 전용 경로는 GET /admin/api/collaborations/:id다. 거기서만 VIEWER에게 정산 이의 사유 원문을 가린다(Ruling A12).
//   일반 경로로 열어 두면 VIEWER가 가림 없는 show 줄을 받는다(최종 검토 I2).
export const DEDICATED_ROUTE_COMMANDS: ReadonlySet<string> = new Set([
  'show',
  'show-conversation',
  'post-note',
]);

export interface RunCommandInput {
  values: Record<string, string | number>;
  reason?: string;
  stepUpCode?: string;
}

// 이 역할이 웹에서 실행할 수 있는 명령. 역할 표와 COMMAND_SPECS 둘 다에 있는 것만 낸다(표에 먼저 올린 명령이 아직 없으면 빠진다).
// 서버 전용(cliOnly) 명령은 역할 표에 없지만, 표가 잘못 고쳐져도 보이지 않게 여기서도 뺀다.
export function webCommandsFor(
  role: OperatorRole,
  specs: readonly CommandSpec[],
): CommandSpecModel[] {
  return specs
    .filter((spec) => !spec.cliOnly && canRun(role, spec.name))
    .map((spec) => ({
      name: spec.name,
      summary: spec.summary,
      readOnly: spec.readOnly === true,
      needsStepUp: needsStepUp(spec.name),
      flags: spec.flags.map((flag) => ({
        name: flag.name,
        kind: flag.kind,
        help: flag.help,
        optional: flag.optional === true,
        choices: flag.choices ? [...flag.choices] : null,
      })),
    }));
}

// 역할 표로 이 명령을 실행할 수 있는지 보고, 아니면 403과 보안 로그를 남긴다. 대화 전용 경로(Task 8)는 열람 조건을 보기 전에
// 이것을 먼저 불러, 권한 없는 사람이 방의 사정(신고·분쟁이 있는지)을 응답 차이로 알 수 없게 한다.
export function assertRoleCanRun(operator: AdminOperator, name: string): void {
  if (canRun(operator.role, name)) return;
  securityLog('ADMIN_DENIED', {
    userId: operator.id,
    result: 'DENIED',
    reason: 'ROLE',
  });
  throw new AppError('FORBIDDEN', ROLE_DENIED_MESSAGE);
}

// 관리자 웹의 운영 명령 실행(설계 3.7~3.9). 새 돈 규칙을 만들지 않고 명령줄과 같은 parseOpsArgs → OpsRunner.execute를 부른다(R9).
// 여기서 더하는 것은 웹만의 문: 명령 확인 → 역할 → 값 이름 → (돈 명령) 확인 코드 → 명령줄 조립이다.
// Task 8(대화 보기 show-conversation, 운영팀 메시지 post-note)은 열람 조건을 확인한 전용 경로에서 run을 그대로 부른다
// (일반 경로는 runFromCommandsEndpoint로 이 둘을 막는다).
@Injectable()
export class AdminCommandsService {
  constructor(
    private readonly runner: OpsRunner,
    private readonly auth: OperatorAuthService,
  ) {}

  list(operator: AdminOperator): CommandSpecModel[] {
    return webCommandsFor(operator.role, COMMAND_SPECS).filter(
      (command) => !DEDICATED_ROUTE_COMMANDS.has(command.name),
    );
  }

  // POST /admin/api/commands/:name. 전용 경로가 있는 명령(show·대화 명령)은 여기서 막고, 나머지는 run과 같다.
  runFromCommandsEndpoint(
    operator: AdminOperator,
    name: string,
    input: RunCommandInput,
  ): Promise<CommandResultModel> {
    if (DEDICATED_ROUTE_COMMANDS.has(name)) {
      return Promise.reject(
        new AppError('NOT_FOUND', COMMAND_NOT_FOUND_MESSAGE),
      );
    }
    return this.run(operator, name, input);
  }

  // 순서가 규칙이다. 모르는 명령·서버 전용은 역할을 보기 전에 404(명령이 있는지와 권한을 섞지 않는다),
  // 역할 403은 확인 코드를 쓰기 전에(권한 없는 사람이 코드를 소모하지 않게), 확인 코드는 명령줄을 읽기 전에 본다
  // (틀린 코드로는 어떤 값으로도 실행까지 가지 않는다).
  async run(
    operator: AdminOperator,
    name: string,
    input: RunCommandInput,
  ): Promise<CommandResultModel> {
    const spec = COMMAND_SPECS.find((s) => s.name === name);
    if (!spec || spec.cliOnly) {
      throw new AppError('NOT_FOUND', COMMAND_NOT_FOUND_MESSAGE);
    }
    assertRoleCanRun(operator, spec.name);

    // values의 키는 그 명령의 플래그 이름만 된다. operator·reason·operator-id처럼 명령줄에서 뜻이 있는 이름을 값으로 끼워
    // 실행한 사람이나 사유를 바꾸지 못하게 한다(실행한 사람은 세션의 운영자, 사유는 본문의 reason뿐이다).
    const flagNames = new Set(spec.flags.map((f) => f.name));
    if (Object.keys(input.values).some((key) => !flagNames.has(key))) {
      throw new AppError('VALIDATION_FAILED', UNKNOWN_VALUE_MESSAGE);
    }
    // 사유가 빠진 쓰기 명령은 확인 코드를 쓰기 전에 돌려보낸다(나머지 형식 검사는 parseOpsArgs가 한다).
    if (!spec.readOnly && input.reason === undefined) {
      throw new AppError('VALIDATION_FAILED', REASON_REQUIRED_MESSAGE);
    }

    if (
      needsStepUp(spec.name) &&
      !(await this.auth.verifyStepUp(operator.id, input.stepUpCode))
    ) {
      throw new AppError('UNAUTHENTICATED', STEP_UP_FAILED_MESSAGE);
    }

    // --이름=값 한 토큰으로 넘겨 값이 --로 시작해도 다음 옵션으로 읽히지 않는다(설계 3.9).
    const argv = [
      spec.name,
      ...spec.flags
        .filter((flag) => input.values[flag.name] !== undefined)
        .map((flag) => `--${flag.name}=${input.values[flag.name]}`),
      // 읽기 전용 명령(show)은 --operator·--reason을 받지 않는다(parseOpsArgs가 모르는 옵션으로 거절한다).
      ...(spec.readOnly
        ? []
        : [`--operator=web:${operator.login}`, `--reason=${input.reason}`]),
    ];
    const parsed = parseOpsArgs(argv);
    if (!parsed.ok) {
      // 명령줄 사용법 전체가 아니라 첫 문구만 돌려준다(웹 폼 옆에 그대로 보인다).
      throw new AppError('VALIDATION_FAILED', parsed.error);
    }
    // 감사 기록의 operator_id는 세션의 운영자 id다(명령줄로는 받지 않는 칸이라 여기서만 채운다).
    const result = await this.runner.execute({
      ...parsed.command,
      operatorId: operator.id,
    });
    return { exitCode: result.exitCode, lines: result.output };
  }
}
