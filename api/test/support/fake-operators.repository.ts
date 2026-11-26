import { randomUUID } from 'node:crypto';
import { Operator, Prisma } from '@prisma/client';
import {
  NewOperator,
  OperatorsRepository,
} from '../../src/admin/operators.repository';

export interface FakeOperatorSession {
  id: string;
  operatorId: string;
  revokedAt: Date | null;
}

// 운영자 계정 명령의 순서만 보려는 메모리 구현. 실제 열 쓰기·트랜잭션은 operators.repository.db-spec과 ops e2e가 DB로 확인한다.
// tx 인자는 받기만 하고 무시한다(메모리라 되돌릴 것이 없다).
export class FakeOperatorsRepository extends OperatorsRepository {
  readonly operators: Operator[] = [];
  readonly sessions: FakeOperatorSession[] = [];

  constructor() {
    super(null as never);
  }

  findByLogin(login: string): Promise<Operator | null> {
    return Promise.resolve(
      this.operators.find((o) => o.login === login && o.deletedAt === null) ??
        null,
    );
  }

  findById(id: string): Promise<Operator | null> {
    return Promise.resolve(
      this.operators.find((o) => o.id === id && o.deletedAt === null) ?? null,
    );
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
