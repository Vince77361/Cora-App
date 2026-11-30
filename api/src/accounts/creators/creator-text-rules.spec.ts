import { AppError } from '../../core/common/errors/app-error';
import { blogUrlOf, normalizeBio, normalizeBlogId } from './creator-text-rules';

function messageOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).code).toBe('VALIDATION_FAILED');
    return (e as AppError).message;
  }
  return undefined;
}

const CONTACT_MESSAGE = '소개에는 연락처나 주소를 넣을 수 없어요.';

describe('normalizeBio', () => {
  it('trims the bio and turns blank into null', () => {
    expect(normalizeBio('  성수동 카페 릴스를 찍어요  ')).toBe(
      '성수동 카페 릴스를 찍어요',
    );
    expect(normalizeBio('   ')).toBeNull();
    expect(normalizeBio('')).toBeNull();
    expect(normalizeBio(undefined)).toBeNull();
    expect(normalizeBio(null)).toBeNull();
  });

  it('rejects a bio over 100 characters', () => {
    expect(normalizeBio('가'.repeat(100))).toBe('가'.repeat(100));
    expect(messageOf(() => normalizeBio('가'.repeat(101)))).toBeDefined();
  });

  it('rejects control characters', () => {
    expect(messageOf(() => normalizeBio('안녕\u0000하세요'))).toBeDefined();
  });

  it('rejects urls, emails and phone-like numbers in the bio', () => {
    for (const text of [
      '제 블로그 https://blog.naver.com/abc 와요',
      '여기 http://example.com',
      '주소는 www.example.com 이에요',
      '연락은 abc@example.com 으로',
      '010-1234-5678로 연락 주세요',
      '010 1234 5678',
      '010.1234.5678',
      '01012345678',
      '0 1 0 - 1 2 3 4 - 5 6 7 8',
    ]) {
      expect(messageOf(() => normalizeBio(text))).toBe(CONTACT_MESSAGE);
    }
  });

  it('accepts a bio with short numbers like 2 years', () => {
    expect(normalizeBio('릴스 2년차, 팔로워 12000명')).toBe(
      '릴스 2년차, 팔로워 12000명',
    );
    // 8자리까지는 연락처로 보지 않는다.
    expect(normalizeBio('12345678')).toBe('12345678');
  });
});

describe('normalizeBlogId', () => {
  it('lowercases the blog id and accepts letters digits dash underscore', () => {
    expect(normalizeBlogId('  Min_Closet-9 ')).toBe('min_closet-9');
    expect(normalizeBlogId('abcd')).toBe('abcd');
    expect(normalizeBlogId('a'.repeat(20))).toBe('a'.repeat(20));
    expect(normalizeBlogId('   ')).toBeNull();
    expect(normalizeBlogId(undefined)).toBeNull();
    expect(normalizeBlogId(null)).toBeNull();
  });

  it('rejects a blog id with dots slashes or spaces', () => {
    for (const id of [
      'min.closet',
      'blog.naver.com/abc',
      'https://m.blog.naver.com/abcd',
      'min closet',
      'abc',
      'a'.repeat(21),
      '민지블로그',
    ]) {
      expect(messageOf(() => normalizeBlogId(id))).toBe(
        '블로그 아이디를 확인해 주세요.',
      );
    }
  });
});

describe('blogUrlOf', () => {
  it('builds the mobile blog url from the id', () => {
    expect(blogUrlOf('min_closet')).toBe('https://m.blog.naver.com/min_closet');
    expect(blogUrlOf(null)).toBeNull();
  });
});
