import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { Operator } from '@prisma/client';
import { FakeOperatorsRepository } from '../../../test/support/fake-operators.repository';
import { FakeClock } from '../../../test/support/fake-clock';
import { AppError } from '../../core/common/errors/app-error';
import { SecretBox } from '../../core/common/crypto/secret-box';
import * as credentials from './operator-credentials';
import { hashPassword, sha256Hex, totpAt } from './operator-credentials';
import {
  ADMIN_SESSION_IDLE_MS,
  ADMIN_SESSION_MAX_MS,
  DUMMY_PASSWORD_HASH,
  LOGIN_FAILED_MESSAGE,
  OperatorAuthService,
} from './operator-auth.service';

const T0 = new Date('2026-12-01T03:00:00.000Z');
const PASSWORD = 'correct horse battery';
const SETUP_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const IP = '203.0.113.7';

const stepOf = (d: Date) => Math.floor(d.getTime() / 30_000);

describe('OperatorAuthService', () => {
  let repo: FakeOperatorsRepository;
  let clock: FakeClock;
  let box: SecretBox;
  let service: OperatorAuthService;

  beforeEach(() => {
    repo = new FakeOperatorsRepository();
    clock = new FakeClock(T0);
    box = new SecretBox(randomBytes(32).toString('base64'));
    service = new OperatorAuthService(repo, clock, box);
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  // 설정을 마친 운영자(암호·TOTP 있음)를 바로 만든다. 마지막 칸은 비어 있어 지금 칸의 코드로 들어올 수 있다.
  async function readyOperator(login = 'ops.kim'): Promise<{
    op: Operator;
    secret: string;
  }> {
    const op = await repo.create({
      login,
      displayName: '김운영',
      role: 'OPERATOR',
      setupCodeHash: sha256Hex(SETUP_CODE),
      setupExpiresAt: new Date(T0.getTime() + 24 * 3600_000),
    });
    const secret = credentials.newTotpSecret();
    Object.assign(op, {
      passwordHash: await hashPassword(PASSWORD),
      totpSecretSealed: box.seal(secret),
      setupTokenHash: null,
      setupExpiresAt: null,
    });
    return { op, secret };
  }

  const codeNow = (secret: string) => totpAt(secret, stepOf(clock.now()));

  async function loginError(
    login: string,
    password: string,
    code: string,
  ): Promise<AppError> {
    const error = await service
      .login({ login, password, code }, IP)
      .then(() => null)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }

  it('opens a session with the right password and code and remembers the code step', async () => {
    const { op, secret } = await readyOperator();
    const { token, maxAgeSec } = await service.login(
      { login: 'ops.kim', password: PASSWORD, code: codeNow(secret) },
      IP,
    );
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(maxAgeSec).toBe(ADMIN_SESSION_MAX_MS / 1000);
    expect(op.totpLastStep).toBe(BigInt(stepOf(T0)));
    expect(repo.sessions).toHaveLength(1);
    expect(repo.sessions[0]).toMatchObject({
      operatorId: op.id,
      ip: IP,
      expiresAt: new Date(T0.getTime() + ADMIN_SESSION_MAX_MS),
    });
    // DB에는 토큰 원문이 아니라 해시만 간다.
    expect(repo.sessions[0].tokenHash).toBe(sha256Hex(token));

    const live = await service.findLiveSession(token);
    expect(live).toEqual({
      sessionId: repo.sessions[0].id,
      operator: {
        id: op.id,
        login: 'ops.kim',
        displayName: '김운영',
        role: 'OPERATOR',
      },
    });
  });

  it('answers the same error for an unknown login, a disabled account and a wrong password, spending the same password work', async () => {
    const verify = jest.spyOn(credentials, 'verifyPassword');
    const { secret } = await readyOperator();
    const disabled = await readyOperator('ops.off');
    disabled.op.disabledAt = T0;

    const errors = [
      await loginError('nobody', PASSWORD, codeNow(secret)),
      await loginError('ops.off', PASSWORD, codeNow(disabled.secret)),
      await loginError('ops.kim', 'wrong password!', codeNow(secret)),
      await loginError('ops.kim', PASSWORD, '000000'),
    ];
    for (const e of errors) {
      expect(e.code).toBe('UNAUTHENTICATED');
      expect(e.message).toBe(LOGIN_FAILED_MESSAGE);
    }
    // 없는 아이디·꺼진 계정도 가짜 해시로 암호 계산을 똑같이 한다(응답 시간으로 계정이 드러나지 않게).
    expect(verify.mock.calls.map((c) => c[1])).toEqual([
      DUMMY_PASSWORD_HASH,
      DUMMY_PASSWORD_HASH,
      expect.stringMatching(/^scrypt\$/),
      expect.stringMatching(/^scrypt\$/),
    ]);
    // 가짜 해시는 진짜 해시와 같은 모양이라 verifyPassword가 일찍 끝나지 않고 scrypt를 끝까지 돈다.
    const real = await hashPassword('anything');
    const shape = /^scrypt\$17\$8\$1\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/;
    expect(real).toMatch(shape);
    expect(DUMMY_PASSWORD_HASH).toMatch(shape);
    expect(
      await credentials.verifyPassword(PASSWORD, DUMMY_PASSWORD_HASH),
    ).toBe(false);
  });

  it('does not count failures while the account is locked', async () => {
    const { op, secret } = await readyOperator();
    for (let i = 0; i < 5; i++) {
      await loginError('ops.kim', 'wrong password!', codeNow(secret));
    }
    const lockedUntil = new Date(T0.getTime() + 15 * 60_000);
    expect(op).toMatchObject({ failedCount: 5, lockedUntil });

    // 잠긴 동안에는 맞는 값도 막고, 틀려도 횟수·잠금 시각을 늘리지 않는다(잠금을 계속 밀 수 없게).
    clock.advance(60_000);
    const locked = await loginError('ops.kim', PASSWORD, codeNow(secret));
    expect(locked.message).toBe(LOGIN_FAILED_MESSAGE);
    await loginError('ops.kim', 'wrong password!', codeNow(secret));
    expect(op).toMatchObject({ failedCount: 5, lockedUntil });
    expect(repo.sessions).toHaveLength(0);

    clock.set(new Date(lockedUntil.getTime() + 1));
    await service.login(
      { login: 'ops.kim', password: PASSWORD, code: codeNow(secret) },
      IP,
    );
    expect(op).toMatchObject({ failedCount: 0, lockedUntil: null });
  });

  it('counts at most five of many parallel wrong logins', async () => {
    const { op, secret } = await readyOperator();
    await Promise.all(
      Array.from({ length: 10 }, () =>
        loginError('ops.kim', 'wrong password!', codeNow(secret)),
      ),
    );
    expect(op).toMatchObject({
      failedCount: 5,
      lockedUntil: new Date(T0.getTime() + 15 * 60_000),
    });
    expect(repo.sessions).toHaveLength(0);
  });

  it('rejects a code that was already used', async () => {
    const { op, secret } = await readyOperator();
    const code = codeNow(secret);
    await service.login({ login: 'ops.kim', password: PASSWORD, code }, IP);
    const reused = await loginError('ops.kim', PASSWORD, code);
    expect(reused.message).toBe(LOGIN_FAILED_MESSAGE);
    expect(op.failedCount).toBe(1);
    expect(repo.sessions).toHaveLength(1);
  });

  it('refuses a session when the password changed after it was checked', async () => {
    const { op, secret } = await readyOperator();
    // 암호를 확인한 뒤 세션을 열기 전에 재설정이 끼어든 것처럼 암호를 지운다.
    const setStep = repo.setTotpStep.bind(repo);
    jest.spyOn(repo, 'setTotpStep').mockImplementation(async (id, step) => {
      const ok = await setStep(id, step);
      op.passwordHash = null;
      return ok;
    });
    const error = await loginError('ops.kim', PASSWORD, codeNow(secret));
    expect(error.message).toBe(LOGIN_FAILED_MESSAGE);
    expect(repo.sessions).toHaveLength(0);
  });

  it('stages a sealed secret for a trimmed, upper-cased setup code and shows it once', async () => {
    const op = await repo.create({
      login: 'ops.new',
      displayName: '새운영',
      role: 'VIEWER',
      setupCodeHash: sha256Hex(SETUP_CODE),
      setupExpiresAt: new Date(T0.getTime() + 24 * 3600_000),
    });
    const started = await service.startSetup(
      'ops.new',
      `  ${SETUP_CODE.toLowerCase()} `,
    );
    expect(started.totpSecret).toMatch(/^[A-Z2-7]{32}$/);
    expect(started.otpauthUri).toBe(
      `otpauth://totp/Cora%20Admin:ops.new?secret=${started.totpSecret}&issuer=Cora%20Admin&algorithm=SHA1&digits=6&period=30`,
    );
    // 저장되는 것은 봉인한 값뿐이고 아직 암호가 없어 로그인할 수 없다(확정 전).
    expect(op.totpSecretSealed).not.toContain(started.totpSecret);
    expect(box.open(op.totpSecretSealed!)).toBe(started.totpSecret);
    expect(op.passwordHash).toBeNull();

    await expect(
      service.startSetup('ops.new', 'WRONGCODEWRONGCODEWRONGC'),
    ).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    await expect(
      service.startSetup('nobody', SETUP_CODE),
    ).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
  });

  it('refuses setup for a disabled operator', async () => {
    const op = await repo.create({
      login: 'ops.new',
      displayName: '새운영',
      role: 'VIEWER',
      setupCodeHash: sha256Hex(SETUP_CODE),
      setupExpiresAt: new Date(T0.getTime() + 24 * 3600_000),
    });
    op.disabledAt = T0;
    await expect(
      service.startSetup('ops.new', SETUP_CODE),
    ).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(op.totpSecretSealed).toBeNull();
  });

  it('refuses setup for a deleted operator even when the lookup returns it', async () => {
    // 저장소 조회와 SQL이 지운 계정을 거르지만, 서비스도 직접 본다(둘 중 하나가 바뀌어도 막히게).
    const op = await repo.create({
      login: 'ops.gone',
      displayName: '지운운영',
      role: 'VIEWER',
      setupCodeHash: sha256Hex(SETUP_CODE),
      setupExpiresAt: new Date(T0.getTime() + 24 * 3600_000),
    });
    const secret = credentials.newTotpSecret();
    Object.assign(op, { deletedAt: T0, totpSecretSealed: box.seal(secret) });
    jest.spyOn(repo, 'findByLogin').mockResolvedValue(op);
    const stage = jest.spyOn(repo, 'stageTotpSecret').mockResolvedValue(true);
    const finish = jest.spyOn(repo, 'setCredentials').mockResolvedValue(true);

    await expect(
      service.startSetup('ops.gone', SETUP_CODE),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(
      service.finishSetup('ops.gone', SETUP_CODE, PASSWORD, codeNow(secret)),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(stage).not.toHaveBeenCalled();
    expect(finish).not.toHaveBeenCalled();
  });

  it('finishes setup with the first code and keeps that code from logging in', async () => {
    const op = await repo.create({
      login: 'ops.new',
      displayName: '새운영',
      role: 'VIEWER',
      setupCodeHash: sha256Hex(SETUP_CODE),
      setupExpiresAt: new Date(T0.getTime() + 24 * 3600_000),
    });
    const { totpSecret } = await service.startSetup('ops.new', SETUP_CODE);

    await expect(
      service.finishSetup('ops.new', SETUP_CODE, PASSWORD, '000000'),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(op.passwordHash).toBeNull();

    const first = codeNow(totpSecret);
    await service.finishSetup('ops.new', SETUP_CODE, PASSWORD, first);
    expect(op).toMatchObject({
      setupTokenHash: null,
      totpLastStep: BigInt(stepOf(T0)),
    });
    expect(await credentials.verifyPassword(PASSWORD, op.passwordHash!)).toBe(
      true,
    );
    // 설정 끝은 세션을 만들지 않는다. 같은 코드로는 로그인할 수 없고 다음 칸 코드로 들어온다.
    expect(repo.sessions).toHaveLength(0);
    await loginError('ops.new', PASSWORD, first);
    clock.advance(30_000);
    await service.login(
      { login: 'ops.new', password: PASSWORD, code: codeNow(totpSecret) },
      IP,
    );
    // 설정 코드는 한 번만 쓴다.
    await expect(
      service.startSetup('ops.new', SETUP_CODE),
    ).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
  });

  it('treats idle, expired, revoked and disabled sessions as no session', async () => {
    const { op, secret } = await readyOperator();
    const login = async () => {
      clock.advance(30_000);
      return (
        await service.login(
          { login: 'ops.kim', password: PASSWORD, code: codeNow(secret) },
          IP,
        )
      ).token;
    };

    // 유휴: 마지막 요청 뒤 30분까지는 살아 있고 그보다 늦으면 끝난다.
    const idle = await login();
    clock.advance(ADMIN_SESSION_IDLE_MS);
    expect(await service.findLiveSession(idle)).not.toBeNull();
    clock.advance(1);
    expect(await service.findLiveSession(idle)).toBeNull();

    // 절대: 계속 쓰고 있어도 로그인 뒤 8시간이면 끝난다.
    const busy = await login();
    const live = await service.findLiveSession(busy);
    for (let t = 0; t + 25 * 60_000 < ADMIN_SESSION_MAX_MS; t += 25 * 60_000) {
      clock.advance(25 * 60_000);
      expect(await service.touch(live!.sessionId)).toBe(true);
    }
    expect(await service.findLiveSession(busy)).not.toBeNull();
    clock.set(new Date(repo.sessions.at(-1)!.expiresAt!.getTime()));
    expect(await service.findLiveSession(busy)).toBeNull();

    // 로그아웃하면 끝난다.
    const out = await login();
    await service.logout((await service.findLiveSession(out))!);
    expect(await service.findLiveSession(out)).toBeNull();

    // 계정을 끄면 끝난다.
    const off = await login();
    op.disabledAt = clock.now();
    expect(await service.findLiveSession(off)).toBeNull();
    expect(await service.findLiveSession('not-a-token')).toBeNull();
  });

  describe('verifyStepUp', () => {
    it('accepts a fresh code once and remembers its step', async () => {
      const { op, secret } = await readyOperator();
      clock.advance(30_000);
      const code = codeNow(secret);
      expect(await service.verifyStepUp(op.id, code)).toBe(true);
      expect(op.totpLastStep).toBe(BigInt(stepOf(clock.now())));
      // 같은 코드는 한 번만 된다.
      expect(await service.verifyStepUp(op.id, code)).toBe(false);
    });

    it('rejects the code that was used to log in', async () => {
      const { op, secret } = await readyOperator();
      const code = codeNow(secret);
      await service.login({ login: 'ops.kim', password: PASSWORD, code }, IP);
      expect(await service.verifyStepUp(op.id, code)).toBe(false);
      expect(op.failedCount).toBe(1);
    });

    it('rejects a missing, wrong or malformed code and counts only real attempts', async () => {
      const { op, secret } = await readyOperator();
      expect(await service.verifyStepUp(op.id, undefined)).toBe(false);
      expect(op.failedCount).toBe(0);
      const wrong = codeNow(secret) === '000000' ? '111111' : '000000';
      expect(await service.verifyStepUp(op.id, wrong)).toBe(false);
      expect(await service.verifyStepUp(op.id, 'abcdef')).toBe(false);
      expect(op.failedCount).toBe(2);
      expect(op.totpLastStep).toBeNull();
    });

    it('locks after five wrong codes like the login and refuses even a good code while locked', async () => {
      const { op, secret } = await readyOperator();
      const wrong = codeNow(secret) === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i++) {
        expect(await service.verifyStepUp(op.id, wrong)).toBe(false);
      }
      const lockedUntil = new Date(T0.getTime() + 15 * 60_000);
      expect(op).toMatchObject({ failedCount: 5, lockedUntil });
      clock.advance(60_000);
      expect(await service.verifyStepUp(op.id, codeNow(secret))).toBe(false);
      // 잠긴 동안에는 횟수·잠금 시각을 늘리지 않고 칸도 쓰지 않는다.
      expect(op).toMatchObject({ failedCount: 5, lockedUntil });
      expect(op.totpLastStep).toBeNull();

      clock.set(new Date(lockedUntil.getTime() + 1));
      expect(await service.verifyStepUp(op.id, codeNow(secret))).toBe(true);
      expect(op).toMatchObject({ failedCount: 0, lockedUntil: null });
    });

    it('counts at most five of many parallel wrong codes and then refuses even a good code', async () => {
      const { op, secret } = await readyOperator();
      const wrong = codeNow(secret) === '000000' ? '111111' : '000000';
      // 훔친 세션이 한꺼번에 보낸 추측들: 잠기기 전 칸을 얻는 것은 5개뿐이다(확인 전에 예약).
      const results = await Promise.all(
        Array.from({ length: 10 }, () => service.verifyStepUp(op.id, wrong)),
      );
      expect(results.every((r) => r === false)).toBe(true);
      expect(op).toMatchObject({
        failedCount: 5,
        lockedUntil: new Date(T0.getTime() + 15 * 60_000),
      });
      expect(await service.verifyStepUp(op.id, codeNow(secret))).toBe(false);
      expect(op.totpLastStep).toBeNull();
    });

    it('does not check the code at all while the account is locked', async () => {
      const { op, secret } = await readyOperator();
      Object.assign(op, {
        failedCount: 5,
        lockedUntil: new Date(T0.getTime() + 60_000),
      });
      const verify = jest.spyOn(credentials, 'verifyTotp');
      expect(await service.verifyStepUp(op.id, codeNow(secret))).toBe(false);
      expect(verify).not.toHaveBeenCalled();
      expect(op.failedCount).toBe(5);
    });

    it('clears the counted attempt when the code is right', async () => {
      const { op, secret } = await readyOperator();
      op.failedCount = 3;
      const clear = jest.spyOn(repo, 'clearFailures');
      expect(await service.verifyStepUp(op.id, codeNow(secret))).toBe(true);
      expect(clear).toHaveBeenCalledWith(op.id);
      expect(op).toMatchObject({ failedCount: 0, lockedUntil: null });
    });

    it('refuses a disabled, unknown or not yet set up operator', async () => {
      const { op, secret } = await readyOperator();
      op.disabledAt = T0;
      expect(await service.verifyStepUp(op.id, codeNow(secret))).toBe(false);
      expect(await service.verifyStepUp('no-such-id', '123456')).toBe(false);
      const fresh = await readyOperator('ops.new');
      fresh.op.totpSecretSealed = null;
      expect(
        await service.verifyStepUp(fresh.op.id, codeNow(fresh.secret)),
      ).toBe(false);
    });

    it('logs a refused step-up without the code', async () => {
      const warns: string[] = [];
      jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation((m: unknown) => void warns.push(String(m)));
      const { op, secret } = await readyOperator();
      const code = codeNow(secret);
      await service.login({ login: 'ops.kim', password: PASSWORD, code }, IP);
      await service.verifyStepUp(op.id, code);
      const denied = warns.filter((w) => w.includes('"STEP_UP"'));
      expect(denied).toHaveLength(1);
      expect(JSON.parse(denied[0])).toMatchObject({
        event: 'ADMIN_DENIED',
        userId: op.id,
        result: 'DENIED',
        reason: 'STEP_UP',
      });
      expect(warns.join('\n')).not.toContain(code);
    });
  });
});
