import { parseSnsPlatformsEnabled } from './sns-platforms-enabled';

describe('parseSnsPlatformsEnabled', () => {
  it.each([undefined, null, '', '   ', ',', ' , ,'])(
    'returns an empty list for %p',
    (raw) => {
      expect(parseSnsPlatformsEnabled(raw)).toEqual([]);
    },
  );

  it('parses a comma separated list in the given order', () => {
    expect(parseSnsPlatformsEnabled('INSTAGRAM,THREADS,TIKTOK')).toEqual([
      'INSTAGRAM',
      'THREADS',
      'TIKTOK',
    ]);
  });

  it('trims whitespace around names and drops empty entries', () => {
    expect(parseSnsPlatformsEnabled(' TIKTOK , ,THREADS ,')).toEqual([
      'TIKTOK',
      'THREADS',
    ]);
  });

  it('removes duplicates and keeps the first occurrence', () => {
    expect(parseSnsPlatformsEnabled('TIKTOK,THREADS,TIKTOK, THREADS')).toEqual([
      'TIKTOK',
      'THREADS',
    ]);
  });

  it('keeps unknown names so validation can reject them instead of silently dropping them', () => {
    expect(parseSnsPlatformsEnabled('TIKTOK,MYSPACE')).toEqual([
      'TIKTOK',
      'MYSPACE',
    ]);
  });

  it('does not accept lower case names as platforms', () => {
    // 이름은 SnsPlatform 그대로여야 한다: 대소문자를 고쳐 주면 오타가 조용히 켜진다.
    expect(parseSnsPlatformsEnabled('tiktok')).toEqual(['tiktok']);
  });

  it('turns a non-string value into a one-name list so it fails validation', () => {
    expect(parseSnsPlatformsEnabled(5)).toEqual(['5']);
  });

  it('accepts an already parsed list of strings', () => {
    expect(parseSnsPlatformsEnabled(['TIKTOK', ' THREADS ', 'TIKTOK'])).toEqual(
      ['TIKTOK', 'THREADS'],
    );
  });
});
