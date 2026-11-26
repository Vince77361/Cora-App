import { randomBytes } from 'node:crypto';
import {
  hashSessionToken,
  OperatorsRepository,
} from '../../src/admin/operators.repository';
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

  function openSession(operatorId: string) {
    return repo.createSession({
      operatorId,
      tokenHash: hashSessionToken(randomBytes(32).toString('base64url')),
      ip: '203.0.113.7',
      now: NOW,
      expiresAt: new Date(NOW.getTime() + 8 * 60 * MINUTE),
    });
  }

  it('locks the account after five consecutive failures', async () => {
    const op = await addOperator();
    for (let i = 1; i <= 4; i++) {
      const r = await repo.recordFailure(op.id, NOW);
      expect(r).toEqual({ failedCount: i, lockedUntil: null });
    }
    const fifth = await repo.recordFailure(op.id, NOW);
    expect(fifth?.lockedUntil).toEqual(new Date(NOW.getTime() + 15 * MINUTE));
    const row = await repo.findById(op.id);
    expect(row?.lockedUntil).toEqual(new Date(NOW.getTime() + 15 * MINUTE));

    // 동시에 들어온 실패도 한 번씩 센다(읽고 쓰기가 아닌 UPDATE 한 문장).
    await repo.clearFailures(op.id);
    await Promise.all(
      Array.from({ length: 5 }, () => repo.recordFailure(op.id, NOW)),
    );
    const raced = await repo.findById(op.id);
    expect(raced?.lockedUntil).toEqual(new Date(NOW.getTime() + 15 * MINUTE));

    await repo.clearFailures(op.id);
    expect(await repo.findById(op.id)).toMatchObject({
      failedCount: 0,
      lockedUntil: null,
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
    await repo.recordFailure(op.id, NOW);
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
    await repo.createSession({
      operatorId: op.id,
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
});
