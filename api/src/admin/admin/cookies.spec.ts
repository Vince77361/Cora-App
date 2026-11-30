import {
  SESSION_COOKIE_NAME,
  clearedSessionCookie,
  readCookie,
  sessionCookie,
} from './cookies';

describe('admin cookies', () => {
  it('reads a cookie among several and ignores malformed pairs', () => {
    const header =
      'theme=dark; ;garbage; =nameless;cora_admin=tok-123_ABC ; other=1=2';
    expect(readCookie(header, 'cora_admin')).toBe('tok-123_ABC');
    expect(readCookie(header, 'theme')).toBe('dark');
    // 값 안의 '='는 첫 '=' 뒤라 값에 남는다.
    expect(readCookie(header, 'other')).toBe('1=2');
    expect(readCookie(header, 'garbage')).toBeNull();
    expect(readCookie(header, 'missing')).toBeNull();
    expect(readCookie(header, '')).toBeNull();
    expect(readCookie(undefined, 'cora_admin')).toBeNull();
    expect(readCookie('', 'cora_admin')).toBeNull();
    // 이름은 정확히 같아야 한다(접두사·대소문자 다름은 다른 쿠키).
    expect(readCookie('xcora_admin=a; CORA_ADMIN=b', 'cora_admin')).toBeNull();
    // 같은 이름이 둘이면 앞의 것을 쓴다(브라우저는 더 구체적인 Path를 앞에 보낸다).
    expect(
      readCookie('cora_admin=first; cora_admin=second', 'cora_admin'),
    ).toBe('first');
    // 큰따옴표로 감싼 값은 벗긴다.
    expect(readCookie('cora_admin="quoted"', 'cora_admin')).toBe('quoted');
    // 빈 값은 없는 것과 같다.
    expect(readCookie('cora_admin=; a=b', 'cora_admin')).toBeNull();
  });

  it('sets HttpOnly, Secure, SameSite=Strict and Path=/admin on the session cookie', () => {
    expect(SESSION_COOKIE_NAME).toBe('cora_admin');

    const parts = sessionCookie('tok', { secure: true, maxAgeSec: 3600 }).split(
      '; ',
    );
    expect(parts[0]).toBe('cora_admin=tok');
    expect(parts).toEqual(
      expect.arrayContaining([
        'HttpOnly',
        'Secure',
        'SameSite=Strict',
        'Path=/admin',
        'Max-Age=3600',
      ]),
    );

    // 시험용으로 secure를 끄면 Secure만 빠진다.
    const insecure = sessionCookie('tok', {
      secure: false,
      maxAgeSec: 60,
    }).split('; ');
    expect(insecure).not.toContain('Secure');
    expect(insecure).toEqual(
      expect.arrayContaining(['HttpOnly', 'SameSite=Strict', 'Path=/admin']),
    );

    const cleared = clearedSessionCookie().split('; ');
    expect(cleared[0]).toBe('cora_admin=');
    expect(cleared).toEqual(
      expect.arrayContaining([
        'HttpOnly',
        'Secure',
        'SameSite=Strict',
        'Path=/admin',
        'Max-Age=0',
        'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
      ]),
    );

    // 헤더를 깨는 글자가 든 토큰이나 잘못된 수명은 받지 않는다.
    expect(() =>
      sessionCookie('a;b', { secure: true, maxAgeSec: 1 }),
    ).toThrow();
    expect(() => sessionCookie('', { secure: true, maxAgeSec: 1 })).toThrow();
    expect(() =>
      sessionCookie('tok', { secure: true, maxAgeSec: -1 }),
    ).toThrow();
    expect(() =>
      sessionCookie('tok', { secure: true, maxAgeSec: 1.5 }),
    ).toThrow();
  });
});
