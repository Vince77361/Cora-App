import { isAcceptedLink } from '../../settlements/link-rules';
import { canReadByApi, SNS_PLATFORMS } from './sns-platform';
import { parseSnsPostUrl } from './sns-post-url';

describe('parseSnsPostUrl', () => {
  describe('accepted addresses', () => {
    it.each([
      [
        'https://www.instagram.com/reel/Cabc_123-x/',
        'INSTAGRAM',
        'Cabc_123-x',
        'https://www.instagram.com/reel/Cabc_123-x/',
      ],
      [
        'https://instagram.com/reel/Cabc_123-x',
        'INSTAGRAM',
        'Cabc_123-x',
        'https://www.instagram.com/reel/Cabc_123-x/',
      ],
      [
        'https://www.instagram.com/p/DEF456/?igsh=abc&utm_source=qr#top',
        'INSTAGRAM',
        'DEF456',
        'https://www.instagram.com/p/DEF456/',
      ],
      [
        'https://INSTAGRAM.com/p/DEF456',
        'INSTAGRAM',
        'DEF456',
        'https://www.instagram.com/p/DEF456/',
      ],
      [
        'https://www.tiktok.com/@some.user_1/video/7301234567890123456',
        'TIKTOK',
        '7301234567890123456',
        'https://www.tiktok.com/@some.user_1/video/7301234567890123456',
      ],
      [
        'https://tiktok.com/@user/video/123/',
        'TIKTOK',
        '123',
        'https://www.tiktok.com/@user/video/123',
      ],
      [
        'https://www.tiktok.com/@user/video/123?is_from_webapp=1&sender_device=pc#x',
        'TIKTOK',
        '123',
        'https://www.tiktok.com/@user/video/123',
      ],
      [
        'https://www.tiktok.com/@user/video/1234567890123456789012345',
        'TIKTOK',
        '1234567890123456789012345',
        'https://www.tiktok.com/@user/video/1234567890123456789012345',
      ],
      [
        'https://www.threads.com/@some.user/post/Cxyz_9-A',
        'THREADS',
        'Cxyz_9-A',
        'https://www.threads.com/@some.user/post/Cxyz_9-A',
      ],
      [
        'https://threads.net/@some.user/post/Cxyz_9-A/?xmt=1',
        'THREADS',
        'Cxyz_9-A',
        'https://www.threads.com/@some.user/post/Cxyz_9-A',
      ],
      [
        'https://www.threads.net/t/Cxyz_9-A',
        'THREADS',
        'Cxyz_9-A',
        'https://www.threads.com/t/Cxyz_9-A',
      ],
      [
        'https://threads.com/t/Cxyz_9-A/',
        'THREADS',
        'Cxyz_9-A',
        'https://www.threads.com/t/Cxyz_9-A',
      ],
      [
        'https://blog.naver.com/my_blog-1/223456789012',
        'NAVER_BLOG',
        'my_blog-1/223456789012',
        'https://blog.naver.com/my_blog-1/223456789012',
      ],
      [
        'https://blog.naver.com/my_blog-1/223456789012/?fromRss=true#comment',
        'NAVER_BLOG',
        'my_blog-1/223456789012',
        'https://blog.naver.com/my_blog-1/223456789012',
      ],
      [
        'https://m.blog.naver.com/my_blog-1/223456789012',
        'NAVER_BLOG',
        'my_blog-1/223456789012',
        'https://blog.naver.com/my_blog-1/223456789012',
      ],
      [
        'https://blog.naver.com/PostView.naver?blogId=my_blog-1&logNo=223456789012',
        'NAVER_BLOG',
        'my_blog-1/223456789012',
        'https://blog.naver.com/my_blog-1/223456789012',
      ],
      [
        'https://m.blog.naver.com/PostView.nhn?logNo=223456789012&blogId=my_blog-1&Redirect=Log',
        'NAVER_BLOG',
        'my_blog-1/223456789012',
        'https://blog.naver.com/my_blog-1/223456789012',
      ],
    ])('parses %s', (input, platform, postKey, url) => {
      expect(parseSnsPostUrl(input)).toEqual({ platform, postKey, url });
    });
  });

  describe('different spellings of one post', () => {
    it('maps threads.net and threads.com spellings to the same ref', () => {
      const a = parseSnsPostUrl('https://threads.net/@user/post/Cabc');
      const b = parseSnsPostUrl('https://www.threads.com/@user/post/Cabc/');
      expect(a).not.toBeNull();
      expect(a).toEqual(b);
    });

    it('maps naver path, PostView query and mobile host to the same ref', () => {
      const refs = [
        'https://blog.naver.com/blogid1/2234',
        'https://blog.naver.com/blogid1/2234/',
        'https://m.blog.naver.com/blogid1/2234',
        'https://blog.naver.com/PostView.naver?blogId=blogid1&logNo=2234',
        'https://m.blog.naver.com/PostView.nhn?blogId=blogid1&logNo=2234',
      ].map(parseSnsPostUrl);
      expect(refs[0]).not.toBeNull();
      for (const ref of refs) expect(ref).toEqual(refs[0]);
    });

    it('maps www, trailing slash, query and hash spellings of an instagram post to one ref', () => {
      const refs = [
        'https://instagram.com/reel/Cabc',
        'https://www.instagram.com/reel/Cabc/',
        'https://www.instagram.com/reel/Cabc/?igsh=1#h',
      ].map(parseSnsPostUrl);
      expect(refs[0]).not.toBeNull();
      for (const ref of refs) expect(ref).toEqual(refs[0]);
    });
  });

  describe('rejected addresses', () => {
    it.each([
      ['an empty string', ''],
      [
        'a 2001 character string',
        `https://www.instagram.com/p/${'a'.repeat(2001 - 28)}`,
      ],
      ['http scheme', 'http://www.instagram.com/p/abc/'],
      ['ftp scheme', 'ftp://www.instagram.com/p/abc/'],
      ['not a url', 'instagram.com/p/abc'],
      ['userinfo host trick', 'https://instagram.com@evil.com/reel/abc/'],
      ['username', 'https://user@www.instagram.com/p/abc/'],
      ['username and password', 'https://user:pw@www.instagram.com/p/abc/'],
      ['a port', 'https://www.instagram.com:8443/p/abc/'],
      ['a lookalike tiktok host', 'https://evil-tiktok.com/@user/video/123'],
      [
        'a tiktok suffix host trick',
        'https://tiktok.com.evil.com/@user/video/123',
      ],
      ['a lookalike instagram host', 'https://notinstagram.com/p/abc/'],
      ['a lookalike threads host', 'https://evilthreads.com/t/abc'],
      ['a trailing dot host', 'https://www.instagram.com./p/abc/'],
      ['tiktok short link vm', 'https://vm.tiktok.com/xyz'],
      ['tiktok short link vt', 'https://vt.tiktok.com/xyz'],
      ['tiktok mobile host', 'https://m.tiktok.com/@user/video/123'],
      ['an instagram profile', 'https://www.instagram.com/someuser/'],
      ['an instagram reels listing', 'https://www.instagram.com/reels/'],
      [
        'an instagram reels listing with id',
        'https://www.instagram.com/reels/abc/',
      ],
      [
        'an instagram path with extra segment',
        'https://www.instagram.com/reel/abc/extra',
      ],
      ['an instagram path with empty code', 'https://www.instagram.com/reel//'],
      [
        'an instagram code with illegal characters',
        'https://www.instagram.com/p/ab.c/',
      ],
      ['a tiktok non numeric id', 'https://www.tiktok.com/@user/video/abc'],
      [
        'a tiktok id of 26 digits',
        'https://www.tiktok.com/@user/video/12345678901234567890123456',
      ],
      ['a tiktok profile', 'https://www.tiktok.com/@user'],
      [
        'a tiktok user without at sign',
        'https://www.tiktok.com/user/video/123',
      ],
      [
        'a tiktok path with extra segment',
        'https://www.tiktok.com/@user/video/123/extra',
      ],
      ['a threads profile', 'https://www.threads.com/@user/'],
      ['a threads post without code', 'https://www.threads.com/@user/post/'],
      [
        'a threads path with extra segment',
        'https://www.threads.com/t/abc/extra',
      ],
      ['a naver blog home', 'https://blog.naver.com/blogid1'],
      ['a naver blog home with slash', 'https://blog.naver.com/blogid1/'],
      ['naver PostView without query', 'https://blog.naver.com/PostView.naver'],
      [
        'naver PostView with only blogId',
        'https://blog.naver.com/PostView.naver?blogId=blogid1',
      ],
      [
        'naver PostView with non numeric logNo',
        'https://blog.naver.com/PostView.naver?blogId=blogid1&logNo=abc',
      ],
      [
        'naver PostView with repeated blogId',
        'https://blog.naver.com/PostView.naver?blogId=a&blogId=b&logNo=1',
      ],
      [
        'naver path with non numeric logNo',
        'https://blog.naver.com/blogid1/abc',
      ],
      [
        'naver logNo of 21 digits',
        'https://blog.naver.com/blogid1/123456789012345678901',
      ],
      [
        'naver reserved PostView as blogId',
        'https://blog.naver.com/PostView.naver/123',
      ],
      [
        'naver reserved PostList as blogId',
        'https://blog.naver.com/PostList.naver/123',
      ],
      [
        'naver PostList with query',
        'https://blog.naver.com/PostList.naver?blogId=blogid1&logNo=123',
      ],
      ['naver unknown host', 'https://www.blog.naver.com/blogid1/123'],
      [
        'naver path with extra segment',
        'https://blog.naver.com/blogid1/123/extra',
      ],
      ['a youtube shorts address', 'https://www.youtube.com/shorts/abc123'],
      ['a youtu.be address', 'https://youtu.be/abc123'],
      ['a tistory address', 'https://myblog.tistory.com/123'],
      [
        'dot segments in the path',
        'https://www.tiktok.com/@user/video/123/../..',
      ],
      [
        'dot segments that resolve to a valid path',
        'https://www.instagram.com/p/x/../abc/',
      ],
      ['encoded dot segments', 'https://www.instagram.com/p/%2e%2e/'],
      [
        'uppercase encoded dot segments',
        'https://www.instagram.com/p/abc/%2E%2E/',
      ],
      ['encoded slash', 'https://www.instagram.com/p%2Fabc/'],
      ['a backslash', 'https://www.instagram.com/p\\abc/'],
      ['whitespace in the url', 'https://www.instagram.com/p/ab c/'],
    ])('returns null for %s', (_name, input) => {
      expect(parseSnsPostUrl(input)).toBeNull();
    });

    it('returns null for non string input', () => {
      expect(parseSnsPostUrl(undefined as unknown as string)).toBeNull();
      expect(parseSnsPostUrl(null as unknown as string)).toBeNull();
      expect(parseSnsPostUrl(123 as unknown as string)).toBeNull();
    });

    it('accepts a url of exactly 2000 characters only when it is a valid post address', () => {
      const prefix = 'https://www.instagram.com/p/abc/?q=';
      const url = prefix + 'a'.repeat(2000 - prefix.length);
      expect(url.length).toBe(2000);
      expect(parseSnsPostUrl(url)).toEqual({
        platform: 'INSTAGRAM',
        postKey: 'abc',
        url: 'https://www.instagram.com/p/abc/',
      });
    });
  });

  describe('compatibility with settlement link rules', () => {
    it.each([
      'https://www.instagram.com/reel/Cabc/',
      'https://instagram.com/p/Cabc',
    ])('treats %s as an accepted REELS link too', (url) => {
      expect(parseSnsPostUrl(url)?.platform).toBe('INSTAGRAM');
      expect(isAcceptedLink('REELS', url)).toBe(true);
    });
  });
});

describe('canReadByApi', () => {
  it.each(SNS_PLATFORMS.map((p) => [p]))('answers for %s', (platform) => {
    const expected = ['INSTAGRAM', 'THREADS', 'TIKTOK'].includes(platform);
    expect(canReadByApi(platform)).toBe(expected);
  });

  it('is true only for instagram, threads and tiktok', () => {
    expect(SNS_PLATFORMS.filter((p) => canReadByApi(p)).sort()).toEqual([
      'INSTAGRAM',
      'THREADS',
      'TIKTOK',
    ]);
  });
});
