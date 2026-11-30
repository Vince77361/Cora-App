import {
  hashPassword,
  newOpaqueToken,
  newTotpSecret,
  sha256Hex,
  totpAt,
  verifyPassword,
  verifyTotp,
} from './operator-credentials';

// RFC 6238 부록 B의 SHA-1 비밀값은 ASCII "12345678901234567890"이다. 인증 앱처럼 base32로 넣는다.
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

function at(seconds: number): Date {
  return new Date(seconds * 1000);
}

describe('operator credentials', () => {
  it('verifies the RFC 6238 SHA-1 test vectors', () => {
    // 부록 B는 8자리 값이다. 6자리는 같은 수를 10^6으로 나눈 나머지라 끝 6자리와 같다.
    const vectors: Array<[number, string]> = [
      [59, '287082'],
      [1111111109, '081804'],
      [1111111111, '050471'],
      [1234567890, '005924'],
      [2000000000, '279037'],
    ];
    for (const [seconds, code] of vectors) {
      const step = Math.floor(seconds / 30);
      expect(totpAt(RFC_SECRET, step)).toBe(code);
      expect(verifyTotp(RFC_SECRET, code, at(seconds), null)).toEqual({
        ok: true,
        step,
      });
    }
    // 소문자·공백이 섞인 비밀값도 인증 앱처럼 읽는다.
    expect(totpAt('gezd gnbv gy3t qojq gezd gnbv gy3t qojq', 1)).toBe('287082');
  });

  it('accepts the previous and next time step but not two steps away', () => {
    const secret = newTotpSecret();
    const now = at(1_700_000_000);
    const current = Math.floor(1_700_000_000 / 30);

    expect(verifyTotp(secret, totpAt(secret, current - 1), now, null)).toEqual({
      ok: true,
      step: current - 1,
    });
    expect(verifyTotp(secret, totpAt(secret, current), now, null)).toEqual({
      ok: true,
      step: current,
    });
    expect(verifyTotp(secret, totpAt(secret, current + 1), now, null)).toEqual({
      ok: true,
      step: current + 1,
    });
    expect(verifyTotp(secret, totpAt(secret, current - 2), now, null)).toEqual({
      ok: false,
    });
    expect(verifyTotp(secret, totpAt(secret, current + 2), now, null)).toEqual({
      ok: false,
    });

    // 6자리 ASCII 숫자가 아니면 계산하기 전에 거절한다.
    const code = totpAt(secret, current);
    for (const bad of [
      '',
      code.slice(0, 5),
      `${code}0`,
      ` ${code}`,
      '١٢٣٤٥٦',
      'abcdef',
    ]) {
      expect(verifyTotp(secret, bad, now, null)).toEqual({ ok: false });
    }
    // 망가진 비밀값은 던지지 않고 거절한다.
    expect(verifyTotp('not base32!', code, now, null)).toEqual({ ok: false });
    expect(verifyTotp('', code, now, null)).toEqual({ ok: false });
  });

  it('rejects a code whose step was already used', () => {
    const secret = newTotpSecret();
    const now = at(1_700_000_000);
    const current = Math.floor(1_700_000_000 / 30);
    const code = totpAt(secret, current);

    expect(verifyTotp(secret, code, now, current)).toEqual({ ok: false });
    expect(verifyTotp(secret, code, now, current + 1)).toEqual({ ok: false });
    expect(verifyTotp(secret, code, now, current - 1)).toEqual({
      ok: true,
      step: current,
    });
    // 이미 쓴 칸 다음 칸은 받는다.
    expect(
      verifyTotp(secret, totpAt(secret, current + 1), now, current),
    ).toEqual({ ok: true, step: current + 1 });
  });

  it('rejects a password hash in an unknown format without throwing', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(stored).toMatch(
      /^scrypt\$17\$8\$1\$[A-Za-z0-9+/]+={0,2}\$[A-Za-z0-9+/]+={0,2}$/,
    );
    const [, , , , salt, hash] = stored.split('$');

    const malformed = [
      '',
      'plain-text',
      'bcrypt$2b$10$abc',
      `scrypt$17$8$1$${salt}`,
      `scrypt$17$8$1$${salt}$${hash}$extra`,
      // 저장된 행을 고쳐 큰 N을 요구해도 계산하지 않는다.
      `scrypt$30$8$1$${salt}$${hash}`,
      `scrypt$16$8$1$${salt}$${hash}`,
      `scrypt$17$9$1$${salt}$${hash}`,
      `scrypt$17$8$2$${salt}$${hash}`,
      `scrypt$17$8$1$$${hash}`,
      `scrypt$17$8$1$${salt}$`,
      `scrypt$17$8$1$${salt}$${hash.slice(0, 10)}`,
      `scrypt$17$8$1$${salt}$!!!not-base64!!!`,
    ];
    for (const bad of malformed) {
      await expect(verifyPassword('correct horse battery', bad)).resolves.toBe(
        false,
      );
    }
  });

  it('does not match a wrong password', async () => {
    const stored = await hashPassword('correct horse battery');
    await expect(verifyPassword('correct horse battery', stored)).resolves.toBe(
      true,
    );
    await expect(verifyPassword('correct horse batterY', stored)).resolves.toBe(
      false,
    );
    await expect(verifyPassword('', stored)).resolves.toBe(false);
    // 솔트가 매번 달라 같은 암호도 다른 문자열이 된다.
    expect(await hashPassword('correct horse battery')).not.toBe(stored);
  });

  it('makes secrets and opaque tokens from the injected random source', () => {
    const filled = (byte: number) => (size: number) => Buffer.alloc(size, byte);

    // 20바이트 → base32 32글자(덧붙임 없음).
    expect(newTotpSecret(filled(0))).toBe('A'.repeat(32));
    expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);

    // 32바이트 → base64url 43글자.
    expect(newOpaqueToken(filled(0xff))).toBe(`${'_'.repeat(42)}8`);
    expect(newOpaqueToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);

    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
