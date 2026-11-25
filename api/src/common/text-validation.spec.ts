import {
  hasUnsafeControlChars,
  NO_UNSAFE_CONTROL_CHARS,
} from './text-validation';

describe('text validation', () => {
  it.each(['끝\u0000 컷', '\u0007벨', '지움\u007f', '\u001f'])(
    'flags %j as having an unsafe control character',
    (text) => {
      expect(hasUnsafeControlChars(text)).toBe(true);
      expect(NO_UNSAFE_CONTROL_CHARS.test(text)).toBe(false);
    },
  );

  it('keeps line breaks, tabs and ordinary text', () => {
    for (const text of ['첫 줄\n둘째\t줄\r\n', '', '이모지 😀 가나다']) {
      expect(hasUnsafeControlChars(text)).toBe(false);
      expect(NO_UNSAFE_CONTROL_CHARS.test(text)).toBe(true);
    }
  });
});
