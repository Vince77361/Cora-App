import { Inject, Injectable, Logger } from '@nestjs/common';
import { Operator, OperatorRole } from '@prisma/client';
import { Clock } from '../../core/common/clock';
import { SecretBox } from '../../core/common/crypto/secret-box';
import { AppError } from '../../core/common/errors/app-error';
import { securityLog } from '../../core/common/logging/security-log';
import {
  hashPassword,
  newOpaqueToken,
  newTotpSecret,
  sha256Hex,
  TotpResult,
  verifyPassword,
  verifyTotp,
} from './operator-credentials';
import { hashSessionToken, OperatorsRepository } from './operators.repository';

// ADMIN_TOTP_KEY로 만든 SecretBox. 다른 봉인 키(계좌·SNS 토큰)와 섞이지 않게 따로 주입한다.
export const ADMIN_TOTP_BOX = Symbol('ADMIN_TOTP_BOX');

// 아이디가 없든, 암호·코드가 틀리든, 잠겼든 같은 문구다(계정이 있는지 드러내지 않는다. 설계 3.2 [제안]).
export const LOGIN_FAILED_MESSAGE = '아이디, 암호, 인증 코드를 확인해 주세요.';
export const SETUP_START_FAILED_MESSAGE = '아이디와 설정 코드를 확인해 주세요.';
export const SETUP_FINISH_FAILED_MESSAGE =
  '아이디, 설정 코드, 인증 코드를 확인해 주세요.';

// 세션 유효 시간(설계 3.4): 마지막 요청 뒤 30분, 로그인 뒤 최대 8시간.
export const ADMIN_SESSION_IDLE_MS = 30 * 60_000;
export const ADMIN_SESSION_MAX_MS = 8 * 60 * 60_000;

// 없는 아이디·꺼진 계정·설정 전 계정에도 이 값으로 scrypt를 끝까지 돌린다. 암호 확인을 건너뛰면
// 응답이 눈에 띄게 빨라져 어떤 아이디가 있는지 드러난다. 진짜 해시와 같은 형식(N=2^17)이라
// verifyPassword가 형식 검사에서 일찍 끝나지 않고, 키가 0바이트 묶음이라 어떤 암호도 맞지 않는다.
export const DUMMY_PASSWORD_HASH =
  'scrypt$17$8$1$AQEBAQEBAQEBAQEBAQEBAQ==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

const OTPAUTH_ISSUER = 'Cora%20Admin';

// 세션 가드가 요청에 싣는 운영자. 뒤 컨트롤러(Task 6~8)는 이 값으로 역할을 보고 감사 기록에 남긴다.
export interface AdminOperator {
  id: string;
  login: string;
  displayName: string;
  role: OperatorRole;
}

export interface LiveSession {
  sessionId: string;
  operator: AdminOperator;
}

export interface LoginInput {
  login: string;
  password: string;
  code: string;
}

type LoginDeniedReason = 'BAD_CREDENTIALS' | 'LOCKED' | 'TOTP_REUSED';

// 사람이 옮겨 적은 설정 코드도 받도록 앞뒤 공백을 지우고 대문자로 맞춘 뒤 해시한다(설정 코드는 대문자·숫자 24자).
export function setupCodeHash(setupCode: string): string {
  return sha256Hex(setupCode.trim().toUpperCase());
}

export function otpauthUri(login: string, secret: string): string {
  return (
    `otpauth://totp/${OTPAUTH_ISSUER}:${encodeURIComponent(login)}` +
    `?secret=${secret}&issuer=${OTPAUTH_ISSUER}&algorithm=SHA1&digits=6&period=30`
  );
}

// 관리자 웹 로그인·처음 설정·세션 확인(설계 3.2~3.4). 실패 이유는 응답에 넣지 않고 보안 로그에만 남긴다.
@Injectable()
export class OperatorAuthService {
  private readonly logger = new Logger(OperatorAuthService.name);

  constructor(
    private readonly operators: OperatorsRepository,
    private readonly clock: Clock,
    @Inject(ADMIN_TOTP_BOX) private readonly totpBox: SecretBox,
  ) {}

  // 순서: 계정 찾기 → (항상) 암호 계산 → 시도 예약(잠금 확인과 횟수 세기를 한 문장으로) → TOTP(마지막 칸 이후만)
  // → 칸 저장(재사용 막기) → 세션. 확인 전에 세므로 틀린 경우에 따로 실패를 기록하지 않는다(최종 검토 I1).
  async login(
    input: LoginInput,
    ip: string,
  ): Promise<{ token: string; maxAgeSec: number }> {
    const now = this.clock.now();
    const op = await this.operators.findByLogin(input.login);
    const ready =
      op !== null &&
      op.disabledAt === null &&
      op.deletedAt === null &&
      op.passwordHash !== null &&
      op.totpSecretSealed !== null;
    // 확인한 해시를 붙잡아 두었다가 세션을 열 때 그대로 넘긴다(그 사이 행이 바뀌었는지 저장소가 비교한다).
    const checkedHash = ready ? op.passwordHash! : DUMMY_PASSWORD_HASH;
    const passwordOk = await verifyPassword(input.password, checkedHash);
    if (!ready) throw this.loginDenied('BAD_CREDENTIALS', op?.id);

    // 잠긴 동안에는 예약이 되지 않고 세지도 않는다(Ruling A9). 세면 잠금 시각이 계속 밀려 주인도 영영 못 들어온다.
    if (!(await this.operators.reserveAttempt(op.id, now))) {
      throw this.loginDenied('LOCKED', op.id);
    }

    const { secret, lastStep, totp } = this.checkFreshCode(
      op.totpSecretSealed!,
      op.totpLastStep,
      input.code,
      now,
    );
    if (!passwordOk || !totp.ok) {
      // 이미 쓴 칸의 코드였는지는 로그에서 공격을 알아보려고 따로 적는다(응답은 같다).
      const reused =
        passwordOk &&
        secret !== null &&
        lastStep !== null &&
        verifyTotp(secret, input.code, now, null).ok;
      throw this.loginDenied(reused ? 'TOTP_REUSED' : 'BAD_CREDENTIALS', op.id);
    }
    // 같은 코드로 두 로그인이 동시에 와도 칸 저장은 하나만 된다.
    if (!(await this.operators.setTotpStep(op.id, totp.step))) {
      throw this.loginDenied('TOTP_REUSED', op.id);
    }

    const token = newOpaqueToken();
    // 확인한 암호 해시를 넘겨, 그 사이 재설정·끄기가 커밋됐으면 세션을 열지 않는다(저장소가 같은 문장에서 확인).
    const session = await this.operators.createSession({
      operatorId: op.id,
      passwordHash: checkedHash,
      tokenHash: hashSessionToken(token),
      ip,
      now,
      expiresAt: new Date(now.getTime() + ADMIN_SESSION_MAX_MS),
    });
    if (session === null) throw this.loginDenied('BAD_CREDENTIALS', op.id);
    await this.operators.clearFailures(op.id);
    securityLog('ADMIN_LOGIN', { userId: op.id, result: 'ALLOWED' });
    return { token, maxAgeSec: ADMIN_SESSION_MAX_MS / 1000 };
  }

  // 설정 시작: 새 TOTP 비밀값을 봉인해 넣고 원문을 이때 한 번만 돌려준다. 암호가 아직 없어 로그인할 수 없다(확정 전).
  async startSetup(
    login: string,
    setupCode: string,
  ): Promise<{ totpSecret: string; otpauthUri: string }> {
    const now = this.clock.now();
    const op = await this.operators.findByLogin(login);
    if (op === null || op.disabledAt !== null || op.deletedAt !== null) {
      throw this.setupDenied(op?.id, SETUP_START_FAILED_MESSAGE);
    }
    const secret = newTotpSecret();
    const staged = await this.operators.stageTotpSecret(
      op.id,
      setupCodeHash(setupCode),
      this.totpBox.seal(secret),
      now,
    );
    if (!staged) throw this.setupDenied(op.id, SETUP_START_FAILED_MESSAGE);
    securityLog('ADMIN_SETUP', {
      userId: op.id,
      result: 'ALLOWED',
      reason: 'START',
    });
    return { totpSecret: secret, otpauthUri: otpauthUri(op.login, secret) };
  }

  // 설정 끝: 시작에서 넣은 비밀값으로 첫 코드를 확인하고 암호를 정한다. 세션은 만들지 않는다(다시 로그인).
  async finishSetup(
    login: string,
    setupCode: string,
    password: string,
    code: string,
  ): Promise<void> {
    const now = this.clock.now();
    const codeHash = setupCodeHash(setupCode);
    const op = await this.operators.findByLogin(login);
    // 저장소 WHERE가 다시 확인하지만, 맞지 않는 요청에 scrypt를 쓰지 않으려고 먼저 거른다.
    if (
      op === null ||
      op.disabledAt !== null ||
      op.deletedAt !== null ||
      op.totpSecretSealed === null ||
      op.setupTokenHash !== codeHash ||
      op.setupExpiresAt === null ||
      op.setupExpiresAt <= now
    ) {
      throw this.setupDenied(op?.id, SETUP_FINISH_FAILED_MESSAGE);
    }
    const secret = this.openSecret(op.totpSecretSealed);
    const totp =
      secret === null
        ? { ok: false as const }
        : verifyTotp(secret, code, now, null);
    if (!totp.ok) throw this.setupDenied(op.id, SETUP_FINISH_FAILED_MESSAGE);

    // 확인한 비밀값 그대로 확정한다. 그 사이 설정 시작이 다시 불려 비밀값이 바뀌었어도
    // 운영자의 인증 앱에 들어 있는 것은 방금 코드를 맞춘 이 비밀값이다.
    const done = await this.operators.setCredentials(
      op.id,
      codeHash,
      {
        passwordHash: await hashPassword(password),
        totpSecretSealed: op.totpSecretSealed,
        // 첫 코드의 칸을 저장해 같은 코드로 바로 로그인하지 못하게 한다.
        totpLastStep: totp.step,
      },
      now,
    );
    if (!done) throw this.setupDenied(op.id, SETUP_FINISH_FAILED_MESSAGE);
    securityLog('ADMIN_SETUP', {
      userId: op.id,
      result: 'ALLOWED',
      reason: 'FINISH',
    });
  }

  // 돈 명령의 확인 단계(설계 3.8 3단계): 세션과 별도로 인증 앱의 새 코드를 한 번 더 받는다.
  // 로그인과 같은 비밀값·같은 마지막 칸(totp_last_step)을 쓰므로 로그인에 쓴 코드나 앞서 확인에 쓴 코드는 거절된다.
  // 시도는 로그인과 같은 횟수로 세고 같은 잠금에 걸린다. 세션을 훔친 사람이 6자리를 차례로(또는 한꺼번에 병렬로)
  // 대입해 돈을 움직이지 못하게 하려는 것이라, 코드를 확인하기 전에 시도 한 칸을 예약한다(최종 검토 I1).
  // 잠긴 동안에는 맞는 코드도 거절하고 횟수를 늘리지 않는다(예약이 되지 않는다).
  // 코드는 어떤 로그에도 넣지 않는다. 결과만 돌려주고 응답 문구는 부르는 쪽이 정한다.
  async verifyStepUp(
    operatorId: string,
    code: string | undefined,
  ): Promise<boolean> {
    const now = this.clock.now();
    const op = await this.operators.findById(operatorId);
    if (
      op === null ||
      op.disabledAt !== null ||
      op.deletedAt !== null ||
      op.totpSecretSealed === null
    ) {
      return this.stepUpDenied(operatorId);
    }
    // 코드를 아예 보내지 않은 요청은 대입 시도가 아니라(웹이 확인 단계를 건너뛴 것) 횟수에 넣지 않는다.
    if (code === undefined) return this.stepUpDenied(op.id);
    if (!(await this.operators.reserveAttempt(op.id, now))) {
      return this.stepUpDenied(op.id);
    }
    const { totp } = this.checkFreshCode(
      op.totpSecretSealed,
      op.totpLastStep,
      code,
      now,
    );
    // 같은 코드로 두 요청이 동시에 와도 칸 저장은 하나만 된다(로그인과 같은 조건부 갱신).
    if (!totp.ok || !(await this.operators.setTotpStep(op.id, totp.step))) {
      return this.stepUpDenied(op.id);
    }
    // 예약으로 이번 시도를 이미 셌으므로 성공하면 언제나 지운다.
    await this.operators.clearFailures(op.id);
    return true;
  }

  // 쿠키 토큰으로 살아 있는 세션을 찾는다. 끝났거나(로그아웃·끄기·재설정) 유휴 30분·절대 8시간이 지났거나
  // 계정이 꺼졌으면 null이다. 로그는 이유를 아는 가드가 남긴다.
  async findLiveSession(token: string): Promise<LiveSession | null> {
    const session = await this.operators.findSessionByHash(
      hashSessionToken(token),
    );
    if (session === null) return null;
    const now = this.clock.now().getTime();
    const { operator } = session;
    if (
      session.revokedAt !== null ||
      now - session.lastSeenAt.getTime() > ADMIN_SESSION_IDLE_MS ||
      now >= session.expiresAt.getTime() ||
      operator.disabledAt !== null ||
      operator.deletedAt !== null
    ) {
      return null;
    }
    return {
      sessionId: session.id,
      operator: {
        id: operator.id,
        login: operator.login,
        displayName: operator.displayName,
        role: operator.role,
      },
    };
  }

  // 요청마다 유휴 시각을 늦춘다. 그 사이 끝난 세션이면 false다.
  touch(sessionId: string): Promise<boolean> {
    return this.operators.touchSession(sessionId, this.clock.now());
  }

  async logout(session: LiveSession): Promise<void> {
    await this.operators.revokeSession(session.sessionId, this.clock.now());
    securityLog('ADMIN_LOGOUT', {
      userId: session.operator.id,
      result: 'ALLOWED',
    });
  }

  // 로그인과 확인 단계가 같이 쓰는 코드 확인: 봉인을 열고, 마지막으로 받은 칸보다 뒤의 칸에서 맞는 코드인지 본다.
  // 봉인을 열 수 없으면 실패로 다룬다(openSecret 참고).
  private checkFreshCode(
    sealed: string,
    totpLastStep: Operator['totpLastStep'],
    code: string,
    now: Date,
  ): { secret: string | null; lastStep: number | null; totp: TotpResult } {
    const secret = this.openSecret(sealed);
    // DB의 bigint를 verifyTotp가 받는 number로 바꾼다(칸 번호는 Number 안전 범위 안이다).
    const lastStep = totpLastStep === null ? null : Number(totpLastStep);
    const totp: TotpResult =
      secret === null ? { ok: false } : verifyTotp(secret, code, now, lastStep);
    return { secret, lastStep, totp };
  }

  private stepUpDenied(operatorId: string): false {
    securityLog('ADMIN_DENIED', {
      userId: operatorId,
      result: 'DENIED',
      reason: 'STEP_UP',
    });
    return false;
  }

  // 키가 바뀌었거나 값이 망가져 열 수 없으면 로그인 실패로 다룬다. 500으로 답하면 암호가 맞았다는 것이 드러난다.
  private openSecret(sealed: string): string | null {
    try {
      return this.totpBox.open(sealed);
    } catch {
      this.logger.error(
        '운영자 TOTP 비밀값을 열 수 없어요. ADMIN_TOTP_KEY가 바뀌었다면 operator-reset이 필요해요.',
      );
      return null;
    }
  }

  private loginDenied(
    reason: LoginDeniedReason,
    operatorId?: string,
  ): AppError {
    securityLog('ADMIN_LOGIN', {
      userId: operatorId,
      result: 'DENIED',
      reason,
    });
    return new AppError('UNAUTHENTICATED', LOGIN_FAILED_MESSAGE);
  }

  private setupDenied(
    operatorId: string | undefined,
    message: string,
  ): AppError {
    securityLog('ADMIN_SETUP', {
      userId: operatorId,
      result: 'DENIED',
      reason: 'BAD_SETUP',
    });
    return new AppError('UNAUTHENTICATED', message);
  }
}
