import {
  TISTORY_ROOT_DOMAIN,
  isTistoryName,
  tistoryHostOf,
  tistoryNameOfHost,
} from './tistory-hosts';

describe('tistory hosts', () => {
  it('builds the rss host only from a validated name', () => {
    expect(tistoryHostOf('my-blog7')).toBe(`my-blog7.${TISTORY_ROOT_DOMAIN}`);
    expect(tistoryHostOf('a')).toBe('a.tistory.com');
  });

  it.each([
    '',
    'MyBlog',
    '-blog',
    'blog-',
    'my_blog',
    'my.blog',
    'evil.example/x',
    'a/b',
    'a?b',
    'a#b',
    'a b',
    '한글',
    'www',
    'a'.repeat(33),
  ])('refuses the name %j', (name) => {
    expect(isTistoryName(name)).toBe(false);
    expect(tistoryHostOf(name)).toBeNull();
  });

  it('reads the name back from a tistory host and nothing else', () => {
    expect(tistoryNameOfHost('myblog.tistory.com')).toBe('myblog');
    expect(tistoryNameOfHost('tistory.com')).toBeNull();
    expect(tistoryNameOfHost('a.b.tistory.com')).toBeNull();
    expect(tistoryNameOfHost('www.tistory.com')).toBeNull();
    expect(tistoryNameOfHost('myblog.tistory.com.evil.example')).toBeNull();
    expect(tistoryNameOfHost('eviltistory.com')).toBeNull();
    expect(tistoryNameOfHost('MyBlog.tistory.com')).toBeNull();
  });
});
