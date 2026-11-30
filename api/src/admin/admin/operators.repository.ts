import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  Operator,
  OperatorRole,
  OperatorSession,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

// 연속 실패 몇 번에 몇 분 잠그는지(설계 3.2). DB가 한 문장으로 세므로 여기 상수와 SQL이 같은 값을 쓴다.
export const OPERATOR_MAX_FAILURES = 5;
export const OPERATOR_LOCK_MINUTES = 15;

// 세션 쿠키 토큰을 DB에 넣을 모양으로 바꾼다. DB에는 이 SHA-256(16진수)만 남고 원문은 쿠키에만 있다(설계 3.4).
// 토큰이 무작위 32바이트라 솔트 없는 해시로 충분하다(사전 공격이 성립하지 않는다).
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export interface NewOperator {
  // 소문자여야 한다. 아니면 DB CHECK(operators_login_lowercase)가 거절한다.
  login: string;
  displayName: string;
  role: OperatorRole;
  setupCodeHash: string;
  setupExpiresAt: Date;
}

export interface OperatorCredentials {
  passwordHash: string;
  totpSecretSealed: string;
  // 설정 끝에서 받은 첫 코드의 시간 칸. 같은 코드로 바로 로그인하지 못하게 저장한다.
  totpLastStep: number;
}

export interface NewOperatorSession {
  operatorId: string;
  // 로그인이 확인한 암호 해시. 그 사이 재설정·끄기가 커밋됐으면 이 값이 달라져 세션을 열지 않는다.
  passwordHash: string;
  // hashSessionToken(토큰). 이 저장소는 토큰 원문을 받지 않는다.
  tokenHash: string;
  ip: string;
  now: Date;
  // 절대 만료(로그인 뒤 8시간). 유휴 만료는 last_seen_at으로 가드가 판단한다.
  expiresAt: Date;
}

// 세션 가드가 읽는 운영자 칸. 암호 해시·TOTP 비밀값·설정 코드는 요청마다 메모리에 올리지 않는다.
const SESSION_OPERATOR_SELECT = {
  id: true,
  login: true,
  displayName: true,
  role: true,
  disabledAt: true,
  deletedAt: true,
} satisfies Prisma.OperatorSelect;

export type SessionOperator = Pick<
  Operator,
  'id' | 'login' | 'displayName' | 'role' | 'disabledAt' | 'deletedAt'
>;

export type OperatorSessionWithOperator = OperatorSession & {
  operator: SessionOperator;
};

// 관리자 웹 운영자 계정과 세션. Prisma는 여기서만 쓴다.
// 동시에 들어오는 요청이 서로의 결과를 덮지 않도록 세는 일(실패 횟수)과 한 번만 되는 일(TOTP 칸, 설정 코드)은
// 읽고 쓰기 대신 조건 있는 UPDATE 한 문장으로 한다.
@Injectable()
export class OperatorsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // tx를 받으면 그 안에서(운영 명령이 감사 기록과 한 트랜잭션으로 묶을 때), 없으면 새 트랜잭션에서 실행한다.
  private inTransaction<T>(
    tx: Prisma.TransactionClient | undefined,
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (tx) return run(tx);
    // 원격 DB라 기본 5초로는 모자랄 수 있다(OpsRepository와 같은 값).
    return this.prisma.$transaction(run, { maxWait: 10_000, timeout: 30_000 });
  }

  findByLogin(login: string): Promise<Operator | null> {
    return this.prisma.operator.findFirst({
      where: { login, deletedAt: null },
    });
  }

  findById(id: string): Promise<Operator | null> {
    return this.prisma.operator.findFirst({ where: { id, deletedAt: null } });
  }

  // 설정 코드(해시)와 함께 만든다. 암호·TOTP는 운영자가 웹의 처음 설정에서 넣는다.
  // 같은 아이디가 있으면 Prisma P2002가 그대로 올라간다.
  create(input: NewOperator, tx?: Prisma.TransactionClient): Promise<Operator> {
    return (tx ?? this.prisma).operator.create({
      data: {
        login: input.login,
        displayName: input.displayName,
        role: input.role,
        setupTokenHash: input.setupCodeHash,
        setupExpiresAt: input.setupExpiresAt,
      },
    });
  }

  // 코드·암호를 확인하기 **전에** 시도 한 번을 예약한다(센다). 잠겨 있으면 세지 않고 false다(Ruling A9: 잠긴 동안의
  // 실패로 잠금 시각을 계속 밀지 못하게). 잠금을 읽은 뒤 확인하고 나서 실패를 세면, 병렬 요청이 모두 잠기기 전 행을 읽고
  // 통과해 잠금 창마다 수백 번 추측할 수 있다(최종 검토 I1). 한 문장의 조건부 UPDATE라 행 잠금을 기다린 요청은
  // 바뀐 행으로 WHERE를 다시 보므로(READ COMMITTED 재평가) 잠기기 전 칸을 얻는 요청은 많아야 5개다.
  // 연속 5회째에 now + 15분까지 잠근다. 맞으면 부르는 쪽이 clearFailures로 지운다. 잠금이 풀린 뒤에도 성공 전까지는
  // 횟수가 5 이상이라 첫 예약이 곧바로 새 잠금을 건다(15분에 한 번만 시도).
  async reserveAttempt(id: string, now: Date): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE operators SET
        failed_count = failed_count + 1,
        locked_until = CASE
          WHEN failed_count + 1 >= ${OPERATOR_MAX_FAILURES}::int
            THEN ${now}::timestamptz + ${OPERATOR_LOCK_MINUTES}::int * interval '1 minute'
          ELSE locked_until
        END,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}::uuid AND deleted_at IS NULL
        AND (locked_until IS NULL OR locked_until <= ${now}::timestamptz)
      RETURNING id`;
    return rows.length === 1;
  }

  // 로그인·확인 단계가 성공하면 횟수와 잠금을 지운다(예약으로 센 이번 시도까지).
  async clearFailures(id: string): Promise<void> {
    await this.prisma.operator.updateMany({
      where: { id },
      data: { failedCount: 0, lockedUntil: null },
    });
  }

  // 설정 시작(POST /admin/api/setup/start): 새 TOTP 비밀값을 봉인해 넣는다. 설정 코드가 맞고 만료 전일 때만 된다.
  // 암호가 없어 아직 로그인할 수 없으므로 "확정 전"이다. 다시 부르면 비밀값을 바꾼다(앞서 보인 키는 무효).
  // 성공 여부를 돌려준다(코드가 틀렸거나 만료·끔·이미 설정 끝이면 false).
  async stageTotpSecret(
    id: string,
    setupCodeHash: string,
    totpSecretSealed: string,
    now: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.operator.updateMany({
      where: {
        id,
        setupTokenHash: setupCodeHash,
        setupExpiresAt: { gt: now },
        disabledAt: null,
        deletedAt: null,
      },
      data: { totpSecretSealed, totpLastStep: null },
    });
    return count === 1;
  }

  // 설정 끝(POST /admin/api/setup/finish): 암호 해시와 TOTP 비밀값을 확정하고 설정 코드를 지운다.
  // 설정 코드 해시를 WHERE에 걸어, 같은 코드로 두 번 끝내거나 동시에 끝내도 한 번만 된다. 성공 여부를 돌려준다.
  async setCredentials(
    id: string,
    setupCodeHash: string,
    credentials: OperatorCredentials,
    now: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.operator.updateMany({
      where: {
        id,
        setupTokenHash: setupCodeHash,
        setupExpiresAt: { gt: now },
        disabledAt: null,
        deletedAt: null,
      },
      data: {
        passwordHash: credentials.passwordHash,
        totpSecretSealed: credentials.totpSecretSealed,
        totpLastStep: BigInt(credentials.totpLastStep),
        setupTokenHash: null,
        setupExpiresAt: null,
        failedCount: 0,
        lockedUntil: null,
      },
    });
    return count === 1;
  }

  // 재설정(operator-reset): 암호·TOTP·실패 기록을 지우고 새 설정 코드를 넣고, 세션을 모두 끝낸다(설계 3.3·3.4).
  // 꺼진 계정은 꺼진 채로 둔다(끄기를 되돌리는 명령이 아니다). 계정이 없으면 false다.
  issueSetupCode(
    id: string,
    setupCodeHash: string,
    setupExpiresAt: Date,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    return this.inTransaction(tx, async (t) => {
      const { count } = await t.operator.updateMany({
        where: { id, deletedAt: null },
        data: {
          passwordHash: null,
          totpSecretSealed: null,
          totpLastStep: null,
          failedCount: 0,
          lockedUntil: null,
          setupTokenHash: setupCodeHash,
          setupExpiresAt,
        },
      });
      if (count === 0) return false;
      await this.revokeAllSessions(id, now, t);
      return true;
    });
  }

  // TOTP 시간 칸을 받는다. 마지막으로 받은 칸보다 클 때만 갱신하고 성공 여부를 돌려준다.
  // 같은 코드로 두 로그인이 동시에 와도 행 잠금 뒤 WHERE를 다시 보므로 하나만 true다(재사용 방지, 설계 3.2).
  async setTotpStep(id: string, step: number): Promise<boolean> {
    const next = BigInt(step);
    const { count } = await this.prisma.operator.updateMany({
      where: {
        id,
        OR: [{ totpLastStep: null }, { totpLastStep: { lt: next } }],
      },
      data: { totpLastStep: next },
    });
    return count === 1;
  }

  // 로그인이 암호·코드를 확인한 뒤 세션을 연다. 확인과 열기 사이에 재설정(operator-reset)이나 끄기가 커밋되면
  // 그 명령의 "세션 모두 끝내기"가 아직 없던 이 세션을 못 보고 지나가, 옛 암호로 연 세션이 살아남을 수 있다.
  // 그래서 운영자 행을 FOR SHARE로 잠그고 같은 문장에서 암호가 그대로인지·꺼지지 않았는지 본다.
  // 재설정이 행을 쥐고 있으면 커밋까지 기다린 뒤 바뀐 행으로 다시 판단해 열지 않고(null),
  // 이 문장이 먼저 잠그면 재설정은 이 세션이 커밋된 뒤에 시작해 함께 끝낸다.
  async createSession(
    input: NewOperatorSession,
  ): Promise<OperatorSession | null> {
    const id = randomUUID();
    const inserted = await this.prisma.$executeRaw`
      INSERT INTO operator_sessions
        (id, operator_id, token_hash, created_at, last_seen_at, expires_at, ip)
      SELECT ${id}::uuid, o.id, ${input.tokenHash}, ${input.now}::timestamptz,
        ${input.now}::timestamptz, ${input.expiresAt}::timestamptz, ${input.ip}
      FROM operators o
      WHERE o.id = ${input.operatorId}::uuid
        AND o.password_hash = ${input.passwordHash}
        AND o.disabled_at IS NULL
        AND o.deleted_at IS NULL
      FOR SHARE`;
    if (inserted !== 1) return null;
    return this.prisma.operatorSession.findUnique({ where: { id } });
  }

  // 끝난 세션도 그대로 돌려준다. 끝남·만료·계정 끔 판단은 Clock을 가진 가드가 한다.
  findSessionByHash(
    tokenHash: string,
  ): Promise<OperatorSessionWithOperator | null> {
    return this.prisma.operatorSession.findUnique({
      where: { tokenHash },
      include: { operator: { select: SESSION_OPERATOR_SELECT } },
    });
  }

  // 요청마다 마지막 사용 시각을 늦춘다(유휴 30분 기준). 끝난 세션은 건드리지 않는다.
  async touchSession(id: string, now: Date): Promise<boolean> {
    const { count } = await this.prisma.operatorSession.updateMany({
      where: { id, revokedAt: null },
      data: { lastSeenAt: now },
    });
    return count === 1;
  }

  // 로그아웃. 이미 끝난 세션이면 false(끝난 시각을 덮지 않는다).
  async revokeSession(id: string, now: Date): Promise<boolean> {
    const { count } = await this.prisma.operatorSession.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: now },
    });
    return count === 1;
  }

  // 운영자의 열린 세션을 모두 끝내고 끝낸 수를 돌려준다.
  async revokeAllSessions(
    operatorId: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const { count } = await (tx ?? this.prisma).operatorSession.updateMany({
      where: { operatorId, revokedAt: null },
      data: { revokedAt: now },
    });
    return count;
  }

  // 계정을 끄고(operator-disable) 세션을 모두 끝낸다. 남은 설정 코드도 지워 꺼진 계정을 웹에서 마무리할 수 없게 한다.
  // 이미 꺼졌으면 처음 끈 시각을 두고 세션만 다시 끝낸다. 계정이 없으면 false다.
  disable(
    id: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    return this.inTransaction(tx, async (t) => {
      const found = await t.operator.findFirst({
        where: { id, deletedAt: null },
        select: { disabledAt: true },
      });
      if (!found) return false;
      await t.operator.update({
        where: { id },
        data: {
          disabledAt: found.disabledAt ?? now,
          setupTokenHash: null,
          setupExpiresAt: null,
        },
      });
      await this.revokeAllSessions(id, now, t);
      return true;
    });
  }
}
