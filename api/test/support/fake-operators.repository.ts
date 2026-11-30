import { randomUUID } from 'node:crypto';
import { Operator, OperatorSession, Prisma } from '@prisma/client';
import {
  NewOperator,
  NewOperatorSession,
  OPERATOR_LOCK_MINUTES,
  OPERATOR_MAX_FAILURES,
  OperatorCredentials,
  OperatorSessionWithOperator,
  OperatorsRepository,
} from '../../src/admin/admin/operators.repository';

// 운영자 계정 명령 시험은 id·운영자·끝난 시각만 넣는다. 로그인·세션 가드 시험은 나머지 칸도 채운다.
export interface FakeOperatorSession {
  id: string;
  operatorId: string;
  revokedAt: Date | null;
  tokenHash?: string;
  ip?: string;
  createdAt?: Date;
  lastSeenAt?: Date;
  expiresAt?: Date;
}

// 운영자 계정 명령의 순서만 보려는 메모리 구현. 실제 열 쓰기·트랜잭션은 operators.repository.db-spec과 ops e2e가 DB로 확인한다.
// tx 인자는 받기만 하고 무시한다(메모리라 되돌릴 것이 없다).
export class FakeOperatorsRepository extends OperatorsRepository {
  readonly operators: Operator[] = [];
  readonly sessions: FakeOperatorSession[] = [];

  constructor() {
    super(null as never);
  }

  // DB에서 읽은 것처럼 그때의 사본을 돌려준다. 행 자체를 넘기면 동시에 온 요청이 서로의 쓰기를 곧바로 보게 돼
  // 읽기와 쓰기 사이 경쟁(최종 검토 I1)을 시험이 잡지 못한다.
  findByLogin(login: string): Promise<Operator | null> {
    const row = this.operators.find(
      (o) => o.login === login && o.deletedAt === null,
    );
    return Promise.resolve(row ? { ...row } : null);
  }

  findById(id: string): Promise<Operator | null> {
    const row = this.operators.find((o) => o.id === id && o.deletedAt === null);
    return Promise.resolve(row ? { ...row } : null);
  }

  // 실제 DB처럼 같은 아이디는 지운 행까지 포함해 유일하다(P2002).
  create(input: NewOperator): Promise<Operator> {
    if (this.operators.some((o) => o.login === input.login)) {
      return Promise.reject(
        new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: ['login'] },
        }),
      );
    }
    const now = new Date();
    const row: Operator = {
      id: randomUUID(),
      login: input.login,
      displayName: input.displayName,
      role: input.role,
      passwordHash: null,
      totpSecretSealed: null,
      totpLastStep: null,
      failedCount: 0,
      lockedUntil: null,
      setupTokenHash: input.setupCodeHash,
      setupExpiresAt: input.setupExpiresAt,
      disabledAt: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.operators.push(row);
    return Promise.resolve(row);
  }

  issueSetupCode(
    id: string,
    setupCodeHash: string,
    setupExpiresAt: Date,
    now: Date,
  ): Promise<boolean> {
    const row = this.operators.find((o) => o.id === id && !o.deletedAt);
    if (!row) return Promise.resolve(false);
    Object.assign(row, {
      passwordHash: null,
      totpSecretSealed: null,
      totpLastStep: null,
      failedCount: 0,
      lockedUntil: null,
      setupTokenHash: setupCodeHash,
      setupExpiresAt,
    });
    this.revokeOpen(id, now);
    return Promise.resolve(true);
  }

  revokeAllSessions(operatorId: string, now: Date): Promise<number> {
    return Promise.resolve(this.revokeOpen(operatorId, now));
  }

  disable(id: string, now: Date): Promise<boolean> {
    const row = this.operators.find((o) => o.id === id && !o.deletedAt);
    if (!row) return Promise.resolve(false);
    row.disabledAt = row.disabledAt ?? now;
    row.setupTokenHash = null;
    row.setupExpiresAt = null;
    this.revokeOpen(id, now);
    return Promise.resolve(true);
  }

  // 실제 저장소와 같은 의미: 잠겨 있으면 세지 않고 false, 아니면 한 번 세고 5회째부터 now + 15분까지 잠근다.
  // 성공(clearFailures) 전까지는 횟수를 되돌리지 않는다.
  reserveAttempt(id: string, now: Date): Promise<boolean> {
    const row = this.operators.find((o) => o.id === id && !o.deletedAt);
    if (!row) return Promise.resolve(false);
    if (row.lockedUntil !== null && row.lockedUntil > now) {
      return Promise.resolve(false);
    }
    row.failedCount += 1;
    if (row.failedCount >= OPERATOR_MAX_FAILURES) {
      row.lockedUntil = new Date(
        now.getTime() + OPERATOR_LOCK_MINUTES * 60_000,
      );
    }
    return Promise.resolve(true);
  }

  clearFailures(id: string): Promise<void> {
    const row = this.operators.find((o) => o.id === id);
    if (row) Object.assign(row, { failedCount: 0, lockedUntil: null });
    return Promise.resolve();
  }

  private setupRow(
    id: string,
    setupCodeHash: string,
    now: Date,
  ): Operator | undefined {
    return this.operators.find(
      (o) =>
        o.id === id &&
        o.setupTokenHash === setupCodeHash &&
        o.setupExpiresAt !== null &&
        o.setupExpiresAt > now &&
        o.disabledAt === null &&
        o.deletedAt === null,
    );
  }

  stageTotpSecret(
    id: string,
    setupCodeHash: string,
    totpSecretSealed: string,
    now: Date,
  ): Promise<boolean> {
    const row = this.setupRow(id, setupCodeHash, now);
    if (!row) return Promise.resolve(false);
    Object.assign(row, { totpSecretSealed, totpLastStep: null });
    return Promise.resolve(true);
  }

  setCredentials(
    id: string,
    setupCodeHash: string,
    credentials: OperatorCredentials,
    now: Date,
  ): Promise<boolean> {
    const row = this.setupRow(id, setupCodeHash, now);
    if (!row) return Promise.resolve(false);
    Object.assign(row, {
      passwordHash: credentials.passwordHash,
      totpSecretSealed: credentials.totpSecretSealed,
      totpLastStep: BigInt(credentials.totpLastStep),
      setupTokenHash: null,
      setupExpiresAt: null,
      failedCount: 0,
      lockedUntil: null,
    });
    return Promise.resolve(true);
  }

  setTotpStep(id: string, step: number): Promise<boolean> {
    const row = this.operators.find((o) => o.id === id);
    if (!row) return Promise.resolve(false);
    if (row.totpLastStep !== null && row.totpLastStep >= BigInt(step)) {
      return Promise.resolve(false);
    }
    row.totpLastStep = BigInt(step);
    return Promise.resolve(true);
  }

  // 실제 저장소처럼 확인한 암호가 그대로이고 꺼지지 않은 계정에만 연다.
  createSession(input: NewOperatorSession): Promise<OperatorSession | null> {
    const row = this.operators.find(
      (o) =>
        o.id === input.operatorId &&
        o.passwordHash === input.passwordHash &&
        o.disabledAt === null &&
        o.deletedAt === null,
    );
    if (!row) return Promise.resolve(null);
    const session = {
      id: randomUUID(),
      operatorId: input.operatorId,
      tokenHash: input.tokenHash,
      ip: input.ip,
      createdAt: input.now,
      lastSeenAt: input.now,
      expiresAt: input.expiresAt,
      revokedAt: null,
    };
    this.sessions.push(session);
    return Promise.resolve({ ...session });
  }

  findSessionByHash(
    tokenHash: string,
  ): Promise<OperatorSessionWithOperator | null> {
    const s = this.sessions.find((x) => x.tokenHash === tokenHash);
    const o = s && this.operators.find((x) => x.id === s.operatorId);
    if (!s || !o) return Promise.resolve(null);
    return Promise.resolve({
      id: s.id,
      operatorId: s.operatorId,
      tokenHash,
      ip: s.ip ?? '',
      createdAt: s.createdAt ?? new Date(0),
      lastSeenAt: s.lastSeenAt ?? new Date(0),
      expiresAt: s.expiresAt ?? new Date(0),
      revokedAt: s.revokedAt,
      operator: {
        id: o.id,
        login: o.login,
        displayName: o.displayName,
        role: o.role,
        disabledAt: o.disabledAt,
        deletedAt: o.deletedAt,
      },
    });
  }

  touchSession(id: string, now: Date): Promise<boolean> {
    const s = this.sessions.find((x) => x.id === id && x.revokedAt === null);
    if (!s) return Promise.resolve(false);
    s.lastSeenAt = now;
    return Promise.resolve(true);
  }

  revokeSession(id: string, now: Date): Promise<boolean> {
    const s = this.sessions.find((x) => x.id === id && x.revokedAt === null);
    if (!s) return Promise.resolve(false);
    s.revokedAt = now;
    return Promise.resolve(true);
  }

  private revokeOpen(operatorId: string, now: Date): number {
    let count = 0;
    for (const s of this.sessions) {
      if (s.operatorId === operatorId && s.revokedAt === null) {
        s.revokedAt = now;
        count += 1;
      }
    }
    return count;
  }
}
