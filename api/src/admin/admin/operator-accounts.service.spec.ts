import { FakeClock } from '../../../test/support/fake-clock';
import { FakeOperatorsRepository } from '../../../test/support/fake-operators.repository';
import {
  newSetupCode,
  OperatorAccountError,
  OperatorAccountsService,
  SETUP_CODE_ALPHABET,
  SETUP_CODE_LENGTH,
} from './operator-accounts.service';
import { sha256Hex } from './operator-credentials';

const NOW = new Date('2026-11-26T03:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function setup(
  codes = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'ZYXWVUTSRQPNMLKJHGFEDCBA'],
) {
  const repository = new FakeOperatorsRepository();
  const queue = [...codes];
  const service = new OperatorAccountsService(
    repository,
    new FakeClock(NOW),
    () => queue.shift()!,
  );
  return { repository, service };
}

describe('newSetupCode', () => {
  it('makes 24 characters from the unambiguous alphabet', () => {
    const code = newSetupCode();
    expect(code).toHaveLength(SETUP_CODE_LENGTH);
    for (const ch of code) expect(SETUP_CODE_ALPHABET).toContain(ch);
    // 헷갈리는 글자(0·O·1·I·L의 소문자)는 쓰지 않는다.
    expect(SETUP_CODE_ALPHABET).not.toMatch(/[01OI]/);
  });

  it('maps each random byte to one character without bias', () => {
    // 32글자 알파벳이라 바이트 % 32가 고르게 나뉜다: 0과 32, 31과 255는 같은 글자다.
    const bytes = Buffer.from([
      0, 32, 31, 255, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17,
      18, 19, 20,
    ]);
    const code = newSetupCode(() => bytes);
    expect(SETUP_CODE_ALPHABET).toHaveLength(32);
    expect(code[0]).toBe(code[1]);
    expect(code[2]).toBe(code[3]);
  });
});

describe('OperatorAccountsService', () => {
  it('creates an operator with only the hash of a setup code valid for 24 hours', async () => {
    const { repository, service } = setup();

    const issued = await service.add({
      login: 'kim.ops',
      name: '  김운영  ',
      role: 'ADMIN',
    });

    expect(issued).toMatchObject({
      login: 'kim.ops',
      role: 'ADMIN',
      setupCode: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
      expiresAt: new Date(NOW.getTime() + DAY_MS),
    });
    expect(repository.operators).toHaveLength(1);
    expect(repository.operators[0]).toMatchObject({
      login: 'kim.ops',
      displayName: '김운영',
      role: 'ADMIN',
      setupTokenHash: sha256Hex('ABCDEFGHJKLMNPQRSTUVWXYZ'),
      setupExpiresAt: new Date(NOW.getTime() + DAY_MS),
      passwordHash: null,
    });
    expect(JSON.stringify(repository.operators)).not.toContain(
      'ABCDEFGHJKLMNPQRSTUVWXYZ',
    );
  });

  it.each([
    ['uppercase', 'Kim.ops'],
    ['too short', 'ab'],
    ['too long', 'a'.repeat(41)],
    ['a space', 'kim ops'],
    ['an underscore', 'kim_ops'],
  ])('rejects a login with %s before touching the store', async (_l, login) => {
    const { repository, service } = setup();

    await expect(
      service.add({ login, name: '김운영', role: 'VIEWER' }),
    ).rejects.toBeInstanceOf(OperatorAccountError);
    await expect(service.disable(login)).rejects.toBeInstanceOf(
      OperatorAccountError,
    );
    await expect(service.reset(login)).rejects.toBeInstanceOf(
      OperatorAccountError,
    );
    expect(repository.operators).toHaveLength(0);
  });

  it.each([
    ['blank', '   '],
    ['too long', '가'.repeat(41)],
    ['a control character', '김\u0000운영'],
    ['a line break', '김\n운영'],
  ])('rejects a display name that is %s', async (_l, name) => {
    const { repository, service } = setup();

    await expect(
      service.add({ login: 'kim.ops', name, role: 'VIEWER' }),
    ).rejects.toBeInstanceOf(OperatorAccountError);
    expect(repository.operators).toHaveLength(0);
  });

  it('rejects a role outside VIEWER, OPERATOR and ADMIN', async () => {
    const { repository, service } = setup();

    for (const role of ['admin', 'OWNER', '']) {
      await expect(
        service.add({ login: 'kim.ops', name: '김운영', role }),
      ).rejects.toThrow(/VIEWER/);
    }
    expect(repository.operators).toHaveLength(0);
  });

  it('turns a duplicate login into an account error', async () => {
    const { service } = setup();
    await service.add({ login: 'kim.ops', name: '김운영', role: 'ADMIN' });

    await expect(
      service.add({ login: 'kim.ops', name: '다른 사람', role: 'VIEWER' }),
    ).rejects.toThrow(/이미/);
  });

  it('resets an operator with a new setup code and ends their sessions', async () => {
    const { repository, service } = setup();
    const { operatorId } = await service.add({
      login: 'kim.ops',
      name: '김운영',
      role: 'OPERATOR',
    });
    Object.assign(repository.operators[0], {
      passwordHash: 'scrypt$…',
      totpSecretSealed: 'sealed',
      setupTokenHash: null,
      setupExpiresAt: null,
    });
    repository.sessions.push({ id: 's1', operatorId, revokedAt: null });

    const issued = await service.reset('kim.ops');

    expect(issued.setupCode).toBe('ZYXWVUTSRQPNMLKJHGFEDCBA');
    expect(repository.operators[0]).toMatchObject({
      passwordHash: null,
      totpSecretSealed: null,
      setupTokenHash: sha256Hex('ZYXWVUTSRQPNMLKJHGFEDCBA'),
      setupExpiresAt: new Date(NOW.getTime() + DAY_MS),
    });
    expect(repository.sessions[0].revokedAt).toEqual(NOW);
  });

  it('refuses to disable or reset a login that does not exist', async () => {
    const { service } = setup();

    await expect(service.disable('nobody')).rejects.toThrow(/찾을 수 없어요/);
    await expect(service.reset('nobody')).rejects.toThrow(/찾을 수 없어요/);
  });
});
