import {
  fingerprintOf,
  isTrackingCode,
  newTrackingCode,
  shouldCount,
} from './click-rules';

const START = new Date('2026-12-15T03:00:00.000Z');
const END = new Date('2026-12-22T03:00:00.000Z');
const BROWSER =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';

const base = {
  method: 'GET',
  userAgent: BROWSER,
  now: new Date('2026-12-16T03:00:00.000Z'),
  window: { start: START, end: END },
  stageCounts: true,
};

describe('shouldCount', () => {
  it('counts a browser GET inside the counting window', () => {
    expect(shouldCount(base)).toBe(true);
  });

  it('does not count HEAD requests', () => {
    expect(shouldCount({ ...base, method: 'HEAD' })).toBe(false);
  });

  it.each([
    null,
    '',
    '   ',
    'Googlebot/2.1 (+http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; Yeti/1.1; +http://naver.me/spd)',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'kakaotalk-scrap/1.0 (+https://devtalk.kakao.com/)',
    'Mozilla/5.0 (compatible; bingbot/2.0)',
    'curl/8.4.0',
  ])('does not count the robot or empty user agent %p', (userAgent) => {
    expect(shouldCount({ ...base, userAgent })).toBe(false);
  });

  it('counts a person in the Pinterest in-app browser but not the Pinterest preview robot', () => {
    expect(
      shouldCount({
        ...base,
        userAgent: `${BROWSER} [Pinterest/iOS]`,
      }),
    ).toBe(true);
    expect(
      shouldCount({
        ...base,
        userAgent:
          'Mozilla/5.0 (compatible; Pinterestbot/1.0; +http://www.pinterest.com/bot.html)',
      }),
    ).toBe(false);
  });

  it('counts a person opening the link inside the KakaoTalk in-app browser', () => {
    expect(
      shouldCount({
        ...base,
        userAgent:
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 KAKAOTALK 2410230',
      }),
    ).toBe(true);
  });

  it('does not count before the post was submitted (no window yet)', () => {
    expect(shouldCount({ ...base, window: null })).toBe(false);
    expect(shouldCount({ ...base, now: new Date(START.getTime() - 1) })).toBe(
      false,
    );
  });

  it('counts from the first instant of the window and stops at its end', () => {
    expect(shouldCount({ ...base, now: START })).toBe(true);
    expect(shouldCount({ ...base, now: new Date(END.getTime() - 1) })).toBe(
      true,
    );
    expect(shouldCount({ ...base, now: END })).toBe(false);
  });

  it('does not count when the stage is not one that counts (halted, refunded, settled)', () => {
    expect(shouldCount({ ...base, stageCounts: false })).toBe(false);
  });
});

describe('fingerprintOf', () => {
  const key = 'k'.repeat(32);

  it('is stable for the same input', () => {
    expect(fingerprintOf(key, '2026-12-16', '203.0.113.7', BROWSER)).toBe(
      fingerprintOf(key, '2026-12-16', '203.0.113.7', BROWSER),
    );
  });

  it('differs from day to day for the same device', () => {
    expect(fingerprintOf(key, '2026-12-16', '203.0.113.7', BROWSER)).not.toBe(
      fingerprintOf(key, '2026-12-17', '203.0.113.7', BROWSER),
    );
  });

  it('differs by ip, user agent and key', () => {
    const a = fingerprintOf(key, '2026-12-16', '203.0.113.7', BROWSER);
    expect(fingerprintOf(key, '2026-12-16', '203.0.113.8', BROWSER)).not.toBe(
      a,
    );
    expect(fingerprintOf(key, '2026-12-16', '203.0.113.7', 'Other')).not.toBe(
      a,
    );
    expect(
      fingerprintOf('z'.repeat(32), '2026-12-16', '203.0.113.7', BROWSER),
    ).not.toBe(a);
  });

  it('is a hex digest that carries neither the ip nor the user agent', () => {
    const value = fingerprintOf(key, '2026-12-16', '203.0.113.7', BROWSER);
    expect(value).toMatch(/^[0-9a-f]{64}$/);
    expect(value).not.toContain('203.0.113.7');
    expect(value).not.toContain('iPhone');
  });

  it('does not mix up ip and user agent that merely concatenate to the same text', () => {
    expect(fingerprintOf(key, '2026-12-16', '1.1.1.1', '2Agent')).not.toBe(
      fingerprintOf(key, '2026-12-16', '1.1.1.12', 'Agent'),
    );
  });
});

describe('tracking codes', () => {
  it('makes 10 base62 characters that differ every time', () => {
    const codes = new Set(Array.from({ length: 200 }, newTrackingCode));
    expect(codes.size).toBe(200);
    for (const code of codes) expect(code).toMatch(/^[0-9A-Za-z]{10}$/);
  });

  it('recognizes only well formed codes', () => {
    expect(isTrackingCode('aB3dE6gH9j')).toBe(true);
    expect(isTrackingCode('short')).toBe(false);
    expect(isTrackingCode('aB3dE6gH9j1')).toBe(false);
    expect(isTrackingCode('aB3dE6gH9-')).toBe(false);
  });
});
