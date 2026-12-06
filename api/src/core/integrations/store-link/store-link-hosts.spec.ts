import {
  DEFAULT_STORE_LINK_ALLOWED_HOSTS,
  parseAllowedHosts,
} from './store-link-hosts';

describe('parseAllowedHosts', () => {
  it('uses the default list when blank or missing', () => {
    for (const raw of [undefined, '', '  ', ' , ']) {
      expect([...parseAllowedHosts(raw)]).toEqual([
        ...DEFAULT_STORE_LINK_ALLOWED_HOSTS,
      ]);
    }
  });

  it('parses a comma separated list in lower case', () => {
    expect([...parseAllowedHosts(' Map.Naver.com , naver.me ')]).toEqual([
      'map.naver.com',
      'naver.me',
    ]);
  });

  it.each([
    '*.naver.com',
    'naver',
    '10.0.0.1',
    '::1',
    'map.naver.com:8443',
    'https://map.naver.com',
    'map.naver.com/p',
    'map naver.com',
    'map.naver.com,*',
  ])('rejects %p', (raw) => {
    expect(() => parseAllowedHosts(raw)).toThrow(/STORE_LINK_ALLOWED_HOSTS/);
  });

  it('only allows exact public service hosts in the default list', () => {
    for (const host of DEFAULT_STORE_LINK_ALLOWED_HOSTS) {
      expect(host).toMatch(/^[a-z0-9.-]+\.[a-z]+$/);
      expect(host).not.toContain('*');
    }
  });
});
