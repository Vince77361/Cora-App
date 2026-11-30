import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { OperatorRole, Prisma } from '@prisma/client';
import { Clock } from '../../core/common/clock';
import { hasUnsafeControlChars } from '../../core/common/text-validation';
import { RandomSource, sha256Hex } from './operator-credentials';
import { OperatorsRepository } from './operators.repository';

// 설정 코드(설계 3.3): 무작위 24자, 24시간 유효, DB에는 해시만 둔다.
// 사람이 옮겨 적는 값이라 헷갈리는 글자(0·O, 1·I)를 뺀 32글자만 쓴다. 32는 256의 약수라 바이트 % 32가 고르게 나뉜다(치우침 없음).
// 24자 × 5비트 = 120비트라 추측으로는 맞힐 수 없다.
export const SETUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const SETUP_CODE_LENGTH = 24;
export const SETUP_CODE_TTL_MS = 24 * 60 * 60 * 1000;

// 아이디는 소문자·숫자·점·하이픈 3~40자(설계 3.2). 대문자를 조용히 바꾸지 않고 거절한다:
// 운영자가 적은 그대로 로그인해야 하므로 만든 사람이 본 값과 저장된 값이 같아야 한다.
export const OPERATOR_LOGIN_PATTERN = /^[a-z0-9.-]{3,40}$/;
export const OPERATOR_NAME_MAX = 40;
export const OPERATOR_ROLES: readonly OperatorRole[] = [
  'VIEWER',
  'OPERATOR',
  'ADMIN',
];

// 설정 코드를 만드는 함수. 시험이 값을 고정할 수 있게 주입받는다.
export type SetupCodeGenerator = () => string;
export const SETUP_CODE_GENERATOR = Symbol('SETUP_CODE_GENERATOR');

export function newSetupCode(random: RandomSource = randomBytes): string {
  const bytes = random(SETUP_CODE_LENGTH);
  let code = '';
  for (let i = 0; i < SETUP_CODE_LENGTH; i += 1) {
    code += SETUP_CODE_ALPHABET[bytes[i] % SETUP_CODE_ALPHABET.length];
  }
  return code;
}

// 운영자 계정 일이 "할 수 없다"고 알리는 오류. 메시지는 명령을 실행한 사람이 그대로 읽는다(설정 코드를 넣지 않는다).
// 운영 명령(OpsService)이 자기 오류로 바꿔 보여 준다.
export class OperatorAccountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OperatorAccountError';
  }
}

export interface NewOperatorInput {
  login: string;
  name: string;
  // 명령줄의 글자 그대로. 여기서 역할 목록과 맞는지 검사한다.
  role: string;
}

// 새로 낸 설정 코드. setupCode는 명령 출력에 한 번만 쓰고 어디에도 남기지 않는다.
export interface IssuedSetupCode {
  operatorId: string;
  login: string;
  role: OperatorRole;
  setupCode: string;
  expiresAt: Date;
}

export interface DisabledOperator {
  operatorId: string;
  login: string;
}

// 운영자 계정을 만들고 끄고 재설정한다. 서버의 명령줄(yarn ops operator-*)만 부른다(관리자 웹에서는 열지 않는다).
// tx를 받는 것은 운영 명령이 감사 기록과 같은 트랜잭션으로 묶기 위해서다.
@Injectable()
export class OperatorAccountsService {
  constructor(
    private readonly operators: OperatorsRepository,
    private readonly clock: Clock,
    @Inject(SETUP_CODE_GENERATOR)
    private readonly generateSetupCode: SetupCodeGenerator,
  ) {}

  async add(
    input: NewOperatorInput,
    tx?: Prisma.TransactionClient,
  ): Promise<IssuedSetupCode> {
    const login = checkLogin(input.login);
    const displayName = checkName(input.name);
    const role = checkRole(input.role);
    const { setupCode, hash, expiresAt } = this.issue();
    try {
      const created = await this.operators.create(
        {
          login,
          displayName,
          role,
          setupCodeHash: hash,
          setupExpiresAt: expiresAt,
        },
        tx,
      );
      return { operatorId: created.id, login, role, setupCode, expiresAt };
    } catch (error) {
      // 지운 계정의 아이디도 유일하다(DB 유일 제약). 같은 아이디는 다시 쓰지 않는다.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new OperatorAccountError(`이미 있는 아이디예요: ${login}`);
      }
      throw error;
    }
  }

  // 계정을 끄고 열린 세션을 모두 끝낸다. 이미 꺼진 계정이면 세션만 다시 끝낸다.
  async disable(
    loginInput: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DisabledOperator> {
    const login = checkLogin(loginInput);
    const found = await this.operators.findByLogin(login);
    if (
      !found ||
      !(await this.operators.disable(found.id, this.clock.now(), tx))
    ) {
      throw missing(login);
    }
    return { operatorId: found.id, login };
  }

  // 암호·TOTP를 지우고 새 설정 코드를 낸다(계정을 잃어버렸을 때). 열린 세션도 모두 끝낸다. 꺼진 계정은 꺼진 채로 둔다.
  async reset(
    loginInput: string,
    tx?: Prisma.TransactionClient,
  ): Promise<IssuedSetupCode> {
    const login = checkLogin(loginInput);
    const found = await this.operators.findByLogin(login);
    if (!found) throw missing(login);
    const { setupCode, hash, expiresAt } = this.issue();
    const done = await this.operators.issueSetupCode(
      found.id,
      hash,
      expiresAt,
      this.clock.now(),
      tx,
    );
    if (!done) throw missing(login);
    return {
      operatorId: found.id,
      login,
      role: found.role,
      setupCode,
      expiresAt,
    };
  }

  private issue(): { setupCode: string; hash: string; expiresAt: Date } {
    const setupCode = this.generateSetupCode();
    return {
      setupCode,
      hash: sha256Hex(setupCode),
      expiresAt: new Date(this.clock.now().getTime() + SETUP_CODE_TTL_MS),
    };
  }
}

function checkLogin(login: string): string {
  if (!OPERATOR_LOGIN_PATTERN.test(login)) {
    throw new OperatorAccountError(
      '--login은 영어 소문자·숫자·점(.)·하이픈(-)으로 3~40자여야 해요.',
    );
  }
  return login;
}

// 표시 이름은 관리자 웹 머리말과 운영 메시지 기록에 보이는 값이라 한 줄 글만 받는다(줄바꿈·탭도 거절).
function checkName(name: string): string {
  const trimmed = name.trim();
  // 글자 수는 코드 포인트로 센다(한글·이모지 한 글자를 한 자로).
  const length = Array.from(trimmed).length;
  if (
    length < 1 ||
    length > OPERATOR_NAME_MAX ||
    hasUnsafeControlChars(trimmed) ||
    /[\n\r\t]/.test(trimmed)
  ) {
    throw new OperatorAccountError(
      `--name은 제어 문자 없이 1~${OPERATOR_NAME_MAX}자여야 해요.`,
    );
  }
  return trimmed;
}

function checkRole(role: string): OperatorRole {
  const found = OPERATOR_ROLES.find((r) => r === role);
  if (!found) {
    throw new OperatorAccountError(
      `--role은 ${OPERATOR_ROLES.join(' 또는 ')} 중 하나여야 해요.`,
    );
  }
  return found;
}

function missing(login: string): OperatorAccountError {
  return new OperatorAccountError(`운영자를 찾을 수 없어요: ${login}`);
}
