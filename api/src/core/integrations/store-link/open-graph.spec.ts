import { cleanText, readPageMeta } from './open-graph';

describe('readPageMeta', () => {
  it('reads og:title and og:description with either property or name', () => {
    const meta = readPageMeta(
      `<head><meta name="og:title" content="이름"><meta property='og:description' content='설명'></head>`,
    );
    expect(meta).toMatchObject({ ogTitle: '이름', ogDescription: '설명' });
  });

  it('accepts content before property and unquoted values', () => {
    const meta = readPageMeta(
      `<head><meta content="이름" property="og:title"><meta property=og:description content=설명></head>`,
    );
    expect(meta).toMatchObject({ ogTitle: '이름', ogDescription: '설명' });
  });

  it('does not stop at a ">" inside a quoted value', () => {
    const meta = readPageMeta(
      `<head><meta property="og:title" content="a > b"></head>`,
    );
    expect(meta.ogTitle).toBe('a > b');
  });

  it('keeps the first value and ignores tags after </head>', () => {
    const meta = readPageMeta(
      `<head><meta property="og:title" content="첫째"><meta property="og:title" content="둘째"></head><body><meta property="og:description" content="본문"></body>`,
    );
    expect(meta.ogTitle).toBe('첫째');
    expect(meta.ogDescription).toBeNull();
  });

  it('reads the title tag as the fallback', () => {
    expect(readPageMeta('<head><title> 제목 </title></head>').pageTitle).toBe(
      '제목',
    );
  });

  it('survives an unterminated tag and empty input', () => {
    expect(readPageMeta('<head><meta property="og:title" content="x')).toEqual({
      ogTitle: null,
      ogDescription: null,
      pageTitle: null,
    });
    expect(readPageMeta('').ogTitle).toBeNull();
  });
});

describe('cleanText', () => {
  it('decodes entities, drops control characters and collapses whitespace', () => {
    expect(cleanText('a&amp;b &#44032; &#x1F600; &lt;x&gt;\u0000\n\t c')).toBe(
      'a&b 가 😀 <x> c',
    );
  });

  it('leaves unknown or out-of-range entities alone', () => {
    expect(cleanText('&foo; &#0; &#xD800;')).toBe('&foo;');
  });

  it('returns null for blank text', () => {
    expect(cleanText('  \n ')).toBeNull();
  });
});
