import { phoneDigits } from './phone-digits';

describe('phoneDigits', () => {
  it('treats +82 and 0-prefixed phone numbers as the same digits', () => {
    expect(phoneDigits('+82 2-1234-5678')).toBe('0212345678');
    expect(phoneDigits('02-1234-5678')).toBe('0212345678');
    expect(phoneDigits('82-10-0000-1234')).toBe('01000001234');
  });

  it('does not double the leading zero of a +82 (0) number', () => {
    expect(phoneDigits('+82 (0)2-1234-5678')).toBe('0212345678');
  });

  it('keeps 0507 safe numbers as plain digits', () => {
    expect(phoneDigits('0507-1234-5678')).toBe('050712345678');
  });

  it('returns null for missing, too short or too long numbers', () => {
    expect(phoneDigits(null)).toBeNull();
    expect(phoneDigits('')).toBeNull();
    expect(phoneDigits('123')).toBeNull();
    expect(phoneDigits('0212345')).toBeNull();
    expect(phoneDigits('0212345678901')).toBeNull();
  });
});
