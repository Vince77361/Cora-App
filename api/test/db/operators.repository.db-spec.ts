import { randomBytes } from 'node:crypto';
import {
  hashSessionToken,
  OperatorsRepository,
} from '../../src/admin/admin/operators.repository';
import { prisma } from './setup-db';

const NOW = new Date('2026-12-01T03:00:00Z');
const MINUTE = 60_000;

describe('OperatorsRepository', () => {
  // PrismaService는 PrismaClient를 상속하므로, 같은 테스트 클라이언트를 구조적으로 넘긴다.
  const repo = new OperatorsRepository(prisma as never);

  function addOperator(login = 'ops.kim') {
    return repo.create({
      login,
      displayName: '김운영',
      role: 'OPERATOR',
      setupCodeHash: 'setup-hash',
      setupExpiresAt: new Date(NOW.getTime() + 24 * 60 * MINUTE),
    });
  }

  // 세션은 확인한 암호가 아직 그대로인 계정에만 열린다. 암호가 없는 계정이면 시험용 해시를 넣고 연다.
  async function openSession(operatorId: string) {
    const row = await prisma.operator.findUniqueOrThrow({
      where: { id: operatorId },
    });
    const passwordHash = row.passwordHash ?? 'p-hash';
    if (row.passwordHash === null) {
      await prisma.operator.update({
        where: { id: operatorId },
        data: { passwordHash },
      });
    }
    const session = await repo.createSession({
      operatorId,
      passwordHash,
      tokenHash: hashSessionToken(randomBytes(32).toString('base64url')),
      ip: '203.0.113.7',
      now: NOW,
      expiresAt: new Date(NOW.getTime() + 8 * 60 * MINUTE),
    });
    if (!session) throw new Error('세션이 열리지 않았어요.');
    return session;
  }

  function sessionInput(operatorId: string, passwordHash: string) {
    return {
      operatorId,
      passwordHash,
      tokenHash: hashSessionToken(randomBytes(32).toString('base64url')),
      ip: '203.0.113.7',
      now: NOW,
      expiresAt: new Date(NOW.getTime() + 8 * 60 * MINUTE),
    };
  }

  it('reserves attempts until the fifth locks the account and refuses them while locked', async () => {
    const op = await addOperator();
    for (let i = 1; i <= 5; i++) {
      expect(await repo.reserveAttempt(op.id, NOW)).toBe(true);
    }
    const lockedUntil = new Date(NOW.getTime() + 15 * MINUTE);
    expect(await repo.findById(op.id)).toMatchObject({
      failedCount: 5,
      lockedUntil,
    });
    // 잠긴 동안에는 예약도 안 되고 횟수·잠금 시각도 그대로다(Ruling A9).
    expect(await repo.reserveAttempt(op.id, NOW)).toBe(false);
    expect(await repo.findById(op.id)).toMatchObject({
      failedCount: 5,
      lockedUntil,
    });
    // 잠금이 풀린 뒤 성공 전이면 첫 예약이 곧바로 새 잠금을 건다(15분에 한 번).
    const later = new Date(lockedUntil.getTime() + 1);
    expect(await repo.reserveAttempt(op.id, later)).toBe(true);
    expect(await repo.findById(op.id)).toMatchObject({
      failedCount: 6,
      lockedUntil: new Date(later.getTime() + 15 * MINUTE),
    });
    expect(await repo.reserveAttempt(op.id, later)).toBe(false);

    await repo.clearFailures(op.id);
    expect(await repo.findById(op.id)).toMatchObject({
      failedCount: 0,
      lockedUntil: null,
    });
  });

  it('grants exactly five of twenty parallel attempts', async () => {
    const op = await addOperator();
    // 동시에 온 요청도 행 잠금 뒤 WHERE를 다시 보므로 잠기기 전 칸은 정확히 5개만 나간다.
    const results = await Promise.all(
      Array.from({ length: 20 }, () => repo.reserveAttempt(op.id, NOW)),
    );
    expect(results.filter(Boolean)).toHaveLength(5);
    expect(await repo.findById(op.id)).toMatchObject({
      failedCount: 5,
      lockedUntil: new Date(NOW.getTime() + 15 * MINUTE),
    });
  });

  it('accepts a TOTP step only once even when two logins race', async () => {
    const op = await addOperator();
    const step = 59_000_000;
    const results = await Promise.all([
      repo.setTotpStep(op.id, step),
      repo.setTotpStep(op.id, step),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    // 같은 칸과 이전 칸은 다시 받지 않고, 다음 칸은 받는다.
    expect(await repo.setTotpStep(op.id, step)).toBe(false);
    expect(await repo.setTotpStep(op.id, step - 1)).toBe(false);
    expect(await repo.setTotpStep(op.id, step + 1)).toBe(true);
    expect((await repo.findById(op.id))?.totpLastStep).toBe(BigInt(step + 1));
  });

  it('revokes every session of a disabled operator', async () => {
    const op = await addOperator();
    const other = await addOperator('ops.lee');
    await openSession(op.id);
    await openSession(op.id);
    const keep = await openSession(other.id);

    const later = new Date(NOW.getTime() + 5 * MINUTE);
    expect(await repo.disable(op.id, later)).toBe(true);

    const sessions = await prisma.operatorSession.findMany({
      where: { operatorId: op.id },
    });
    expect(sessions).toHaveLength(2);
    expect(
      sessions.every((s) => s.revokedAt?.getTime() === later.getTime()),
    ).toBe(true);
    const row = await repo.findById(op.id);
    expect(row?.disabledAt).toEqual(later);
    expect(row?.setupTokenHash).toBeNull();
    // 다른 운영자의 세션은 그대로다.
    expect(
      (await repo.findSessionByHash(keep.tokenHash))?.revokedAt,
    ).toBeNull();
  });

  it('rejects a login with capital letters', async () => {
    await expect(addOperator('Ops.Kim')).rejects.toThrow(
      /operators_login_lowercase/,
    );
  });

  it('finishes setup only once with a valid setup code', async () => {
    const op = await addOperator();
    const creds = {
      passwordHash: 'scrypt$hash',
      totpSecretSealed: 'sealed-secret',
      totpLastStep: 59_000_000,
    };
    // 틀린 코드와 만료된 코드는 받지 않는다.
    expect(
      await repo.stageTotpSecret(op.id, 'wrong', 'sealed-secret', NOW),
    ).toBe(false);
    const expired = new Date(NOW.getTime() + 25 * 60 * MINUTE);
    expect(
      await repo.stageTotpSecret(op.id, 'setup-hash', 'sealed-secret', expired),
    ).toBe(false);
    expect(
      await repo.stageTotpSecret(op.id, 'setup-hash', 'sealed-secret', NOW),
    ).toBe(true);
    expect((await repo.findById(op.id))?.totpSecretSealed).toBe(
      'sealed-secret',
    );

    const results = await Promise.all([
      repo.setCredentials(op.id, 'setup-hash', creds, NOW),
      repo.setCredentials(op.id, 'setup-hash', creds, NOW),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const done = await repo.findById(op.id);
    expect(done).toMatchObject({
      passwordHash: 'scrypt$hash',
      totpSecretSealed: 'sealed-secret',
      totpLastStep: BigInt(59_000_000),
      setupTokenHash: null,
      setupExpiresAt: null,
    });
    // 설정 코드가 지워져 같은 코드로 비밀값을 다시 넣을 수 없다.
    expect(await repo.stageTotpSecret(op.id, 'setup-hash', 'other', NOW)).toBe(
      false,
    );
  });

  it('clears credentials and sessions when a new setup code is issued', async () => {
    const op = await addOperator();
    await repo.stageTotpSecret(op.id, 'setup-hash', 'sealed-secret', NOW);
    await repo.setCredentials(
      op.id,
      'setup-hash',
      { passwordHash: 'p', totpSecretSealed: 'sealed-secret', totpLastStep: 1 },
      NOW,
    );
    await repo.reserveAttempt(op.id, NOW);
    const session = await openSession(op.id);

    const expiresAt = new Date(NOW.getTime() + 24 * 60 * MINUTE);
    expect(await repo.issueSetupCode(op.id, 'new-hash', expiresAt, NOW)).toBe(
      true,
    );
    expect(await repo.findById(op.id)).toMatchObject({
      passwordHash: null,
      totpSecretSealed: null,
      totpLastStep: null,
      failedCount: 0,
      lockedUntil: null,
      setupTokenHash: 'new-hash',
      setupExpiresAt: expiresAt,
    });
    expect(
      (await repo.findSessionByHash(session.tokenHash))?.revokedAt,
    ).toEqual(NOW);
  });

  it('stores only the hash of a session token', async () => {
    const op = await addOperator();
    const token = randomBytes(32).toString('base64url');
    const tokenHash = hashSessionToken(token);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    await prisma.operator.update({
      where: { id: op.id },
      data: { passwordHash: 'p-hash' },
    });
    await repo.createSession({
      operatorId: op.id,
      passwordHash: 'p-hash',
      tokenHash,
      ip: '203.0.113.7',
      now: NOW,
      expiresAt: new Date(NOW.getTime() + 8 * 60 * MINUTE),
    });

    // 행 전체를 글자로 바꿔 원문 토큰이 어느 칸에도 없는지 본다.
    const rows = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM operator_sessions`;
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(rows[0].token_hash).toBe(tokenHash);

    const found = await repo.findSessionByHash(tokenHash);
    expect(found).toMatchObject({
      operatorId: op.id,
      lastSeenAt: NOW,
      revokedAt: null,
      operator: { login: 'ops.kim', role: 'OPERATOR' },
    });
    // 세션 조회는 암호 해시·TOTP 비밀값을 가져오지 않는다.
    expect(found?.operator).not.toHaveProperty('passwordHash');
    expect(found?.operator).not.toHaveProperty('totpSecretSealed');
  });
  it('opens a session only while the checked password still stands', async () => {
    const op = await addOperator();
    await prisma.operator.update({
      where: { id: op.id },
      data: { passwordHash: 'p-hash' },
    });
    // 확인한 암호와 다르면(그 사이 바뀌었으면) 열지 않는다.
    expect(await repo.createSession(sessionInput(op.id, 'other'))).toBeNull();
    expect(
      await repo.createSession(sessionInput(op.id, 'p-hash')),
    ).toMatchObject({ operatorId: op.id, revokedAt: null });

    // 재설정으로 암호가 지워졌으면 열지 않는다.
    const expiresAt = new Date(NOW.getTime() + 24 * 60 * MINUTE);
    await repo.issueSetupCode(op.id, 'new-hash', expiresAt, NOW);
    expect(await repo.createSession(sessionInput(op.id, 'p-hash'))).toBeNull();

    // 꺼진 계정은 암호가 같아도 열지 않는다.
    const other = await addOperator('ops.lee');
    await prisma.operator.update({
      where: { id: other.id },
      data: { passwordHash: 'p-hash' },
    });
    await repo.disable(other.id, NOW);
    expect(
      await repo.createSession(sessionInput(other.id, 'p-hash')),
    ).toBeNull();
  });

  it('leaves no live session when a reset commits while a login opens one', async () => {
    const op = await addOperator();
    await prisma.operator.update({
      where: { id: op.id },
      data: { passwordHash: 'p-hash' },
    });

    // 재설정 트랜잭션을 흉내 낸다: 운영자 행을 고치고(행 잠금), 열린 세션을 끝낸 뒤, 커밋 전에 멈춘다.
    // 이 틈에 들어온 로그인이 잠금 없이 옛 암호를 읽으면 세션이 끝내기 뒤에 생겨 살아남는다.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => (locked = resolve));
    const reset = prisma.$transaction(
      async (tx) => {
        await tx.operator.update({
          where: { id: op.id },
          data: { passwordHash: null, totpSecretSealed: null },
        });
        await tx.operatorSession.updateMany({
          where: { operatorId: op.id, revokedAt: null },
          data: { revokedAt: NOW },
        });
        locked();
        await gate;
      },
      { maxWait: 10_000, timeout: 30_000 },
    );
    await lockTaken;
    const login = repo.createSession(sessionInput(op.id, 'p-hash'));
    await new Promise((resolve) => setTimeout(resolve, 500));
    release();
    await reset;

    expect(await login).toBeNull();
    expect(
      await prisma.operatorSession.count({
        where: { operatorId: op.id, revokedAt: null },
      }),
    ).toBe(0);
  });
});
