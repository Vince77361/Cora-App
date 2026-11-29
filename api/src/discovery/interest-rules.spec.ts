import { shortName } from './interest-rules';

describe('shortName', () => {
  it('builds a short name from an activity name', () => {
    expect(shortName('서윤의 작은 취향')).toBe('서윤');
    expect(shortName('하루 한 컵')).toBe('하루 한 컵');
  });

  it('keeps the whole name when "의" is not followed by a word', () => {
    expect(shortName('의자 공방')).toBe('의자 공방');
    expect(shortName('서윤의')).toBe('서윤의');
    expect(shortName('느린결')).toBe('느린결');
  });

  it('cuts at the first "의 " and trims the head', () => {
    expect(shortName('김 서윤의 작은 취향의 기록')).toBe('김 서윤');
    expect(shortName('  서윤의 작은 취향 ')).toBe('서윤');
  });
});
