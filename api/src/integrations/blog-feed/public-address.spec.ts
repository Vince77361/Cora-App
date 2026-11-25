import { isPublicAddress } from './public-address';

describe('isPublicAddress', () => {
  it('rejects loopback private link-local and cgnat ipv4 addresses', () => {
    for (const ip of [
      '0.0.0.0',
      '0.1.2.3',
      '10.0.0.1',
      '10.255.255.255',
      '100.64.0.1',
      '100.127.255.255',
      '127.0.0.1',
      '127.255.255.254',
      '169.254.0.1',
      '172.16.0.1',
      '172.31.255.255',
      '192.0.0.1',
      '192.168.0.1',
      '192.168.255.255',
      '198.18.0.1',
      '198.19.255.255',
      '224.0.0.1',
      '239.255.255.255',
      '240.0.0.1',
      '255.255.255.255',
    ]) {
      expect([ip, isPublicAddress(ip)]).toEqual([ip, false]);
    }
    // 경계 바로 바깥은 공용이다.
    for (const ip of [
      '100.63.255.255',
      '100.128.0.0',
      '172.15.255.255',
      '172.32.0.0',
      '198.17.255.255',
      '198.20.0.0',
      '223.255.255.255',
    ]) {
      expect([ip, isPublicAddress(ip)]).toEqual([ip, true]);
    }
  });

  it('rejects the cloud metadata address', () => {
    expect(isPublicAddress('169.254.169.254')).toBe(false);
    expect(isPublicAddress('::ffff:169.254.169.254')).toBe(false);
    expect(isPublicAddress('::ffff:a9fe:a9fe')).toBe(false);
  });

  it('rejects loopback unique-local and link-local ipv6 addresses', () => {
    for (const ip of [
      '::',
      '::1',
      '0:0:0:0:0:0:0:1',
      'fc00::1',
      'fd12:3456:789a::1',
      'fe80::1',
      'febf::1',
      'ff02::1',
      'ff05::2',
      'FE80::ABCD',
    ]) {
      expect([ip, isPublicAddress(ip)]).toEqual([ip, false]);
    }
  });

  it('applies ipv4 rules to ipv4-mapped ipv6 addresses', () => {
    expect(isPublicAddress('::ffff:127.0.0.1')).toBe(false);
    expect(isPublicAddress('::ffff:10.1.2.3')).toBe(false);
    expect(isPublicAddress('::ffff:7f00:1')).toBe(false);
    expect(isPublicAddress('0:0:0:0:0:ffff:192.168.1.1')).toBe(false);
    expect(isPublicAddress('::ffff:8.8.8.8')).toBe(true);
    expect(isPublicAddress('::ffff:808:808')).toBe(true);
  });

  it('accepts a public ipv4 and ipv6 address', () => {
    expect(isPublicAddress('8.8.8.8')).toBe(true);
    expect(isPublicAddress('223.130.200.107')).toBe(true);
    expect(isPublicAddress('2404:6800:4004:80a::200e')).toBe(true);
    expect(isPublicAddress('2001:4860:4860::8888')).toBe(true);
  });

  it('rejects malformed input', () => {
    for (const ip of [
      '',
      'localhost',
      'example.com',
      '256.1.1.1',
      '1.2.3',
      '01.2.3.4',
      '0x7f.0.0.1',
      '2130706433',
      '::ffff:999.1.1.1',
      '1::2::3',
      'fe80::1%eth0',
      '[::1]',
      ' 8.8.8.8',
    ]) {
      expect([ip, isPublicAddress(ip)]).toEqual([ip, false]);
    }
  });
});
