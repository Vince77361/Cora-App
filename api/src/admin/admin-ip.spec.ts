import { isAllowed, parseAllowedIps } from './admin-ip';

describe('admin IP allow list', () => {
  it('allows every address only when the list is an explicit asterisk', () => {
    const all = parseAllowedIps('*');
    expect(isAllowed(all, '198.51.100.7')).toBe(true);
    expect(isAllowed(all, '2001:db8::1')).toBe(true);
    expect(isAllowed(parseAllowedIps(' * '), '198.51.100.7')).toBe(true);

    // 목록을 적으면 목록 밖은 막는다.
    const listed = parseAllowedIps('203.0.113.5');
    expect(isAllowed(listed, '203.0.113.5')).toBe(true);
    expect(isAllowed(listed, '198.51.100.7')).toBe(false);

    // 빈 값은 개발에서만 모두 허용이고, 운영에서는 받지 않는다.
    expect(isAllowed(parseAllowedIps(undefined), '198.51.100.7')).toBe(true);
    expect(isAllowed(parseAllowedIps('  '), '198.51.100.7')).toBe(true);
    expect(() => parseAllowedIps(undefined, { production: true })).toThrow(
      /ADMIN_WEB_ALLOWED_IPS/,
    );
    expect(() => parseAllowedIps('', { production: true })).toThrow(
      /ADMIN_WEB_ALLOWED_IPS/,
    );
    expect(
      isAllowed(parseAllowedIps('*', { production: true }), '198.51.100.7'),
    ).toBe(true);
  });

  it('matches IPv4 and IPv6 subnets', () => {
    const list = parseAllowedIps(
      '10.0.0.0/8, 192.168.1.10 ,2001:db8:abcd::/48,::1',
    );
    expect(isAllowed(list, '10.20.30.40')).toBe(true);
    expect(isAllowed(list, '11.0.0.1')).toBe(false);
    expect(isAllowed(list, '192.168.1.10')).toBe(true);
    expect(isAllowed(list, '192.168.1.11')).toBe(false);
    expect(isAllowed(list, '2001:db8:abcd:12::5')).toBe(true);
    expect(isAllowed(list, '2001:db8:abce::5')).toBe(false);
    expect(isAllowed(list, '::1')).toBe(true);
    // 주소가 아닌 값은 막는다.
    expect(isAllowed(list, '')).toBe(false);
    expect(isAllowed(list, 'not-an-ip')).toBe(false);
  });

  it('treats an IPv4-mapped IPv6 address as the IPv4 address', () => {
    const list = parseAllowedIps('203.0.113.0/24');
    expect(isAllowed(list, '::ffff:203.0.113.9')).toBe(true);
    expect(isAllowed(list, '::FFFF:203.0.113.9')).toBe(true);
    expect(isAllowed(list, '::ffff:198.51.100.7')).toBe(false);
  });

  it('throws on a malformed entry', () => {
    for (const raw of [
      '300.1.1.1',
      'example.com',
      '10.0.0.0/33',
      '10.0.0.0/',
      '10.0.0.0/8/1',
      '10.0.0.0/abc',
      '2001:db8::/129',
      '10.0.0.1,,10.0.0.2',
      '*,10.0.0.1',
    ]) {
      expect(() => parseAllowedIps(raw)).toThrow(/ADMIN_WEB_ALLOWED_IPS/);
    }
  });
});
