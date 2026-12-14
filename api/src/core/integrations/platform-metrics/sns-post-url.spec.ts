import { isAcceptedLink } from '../../../money/settlements/link-rules';
import { canReadByApi, SNS_PLATFORMS } from './sns-platform';
import { viaSnsMetrics } from './via-sns-metrics';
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

  describe('tistory', () => {
    it.each([
      [
        'https://myblog.tistory.com/123',
        'myblog/123',
        'https://myblog.tistory.com/123',
      ],
      [
        'https://MyBlog.Tistory.com/00123/?fromRss=true#c',
        'myblog/123',
        'https://myblog.tistory.com/123',
      ],
      [
        'https://my-blog7.tistory.com/entry/hello-world',
        'my-blog7/hello-world',
        'https://my-blog7.tistory.com/entry/hello-world',
      ],
    ])('parses %s', (input, postKey, url) => {
      expect(parseSnsPostUrl(input)).toEqual({
        platform: 'TISTORY',
        postKey,
        url,
      });
    });

    it.each([
      ['https://myblog.tistory.com/m/123', 'https://myblog.tistory.com/123'],
      [
        'https://myblog.tistory.com/m/00123?x=1',
        'https://myblog.tistory.com/123',
      ],
      [
        'https://myblog.tistory.com/m/entry/hello-world',
        'https://myblog.tistory.com/entry/hello-world',
      ],
      [
        'https://myblog.tistory.com/m/entry/%EB%A7%9B%EC%A7%91',
        'https://myblog.tistory.com/entry/맛집',
      ],
    ])(
      'treats the mobile address %s as the same post as the desktop one',
      (mobile, desktop) => {
        const m = parseSnsPostUrl(mobile);
        expect(m).not.toBeNull();
        // 같은 postKey라야 같은 글을 다른 표기로 두 번 내는 것을 중복 검사가 잡는다.
        expect(m).toEqual(parseSnsPostUrl(desktop));
        expect(parseSnsPostUrl(m!.url)).toEqual(m);
      },
    );

    it.each([
      ['a bare mobile prefix', 'https://myblog.tistory.com/m'],
      [
        'a mobile prefix with a non numeric id',
        'https://myblog.tistory.com/m/abc',
      ],
      ['a doubled mobile prefix', 'https://myblog.tistory.com/m/m/123'],
      [
        'a mobile prefix with an extra segment',
        'https://myblog.tistory.com/m/123/4',
      ],
    ])('still rejects %s', (_label, input) => {
      expect(parseSnsPostUrl(input)).toBeNull();
    });

    it('treats an encoded and a decoded korean entry title as one post', () => {
      const a = parseSnsPostUrl('https://myblog.tistory.com/entry/맛집-후기');
      const b = parseSnsPostUrl(
        'https://myblog.tistory.com/entry/%EB%A7%9B%EC%A7%91-%ED%9B%84%EA%B8%B0',
      );
      expect(a).toMatchObject({
        platform: 'TISTORY',
        postKey: 'myblog/맛집-후기',
      });
      expect(b).toEqual(a);
      // 정규화한 주소를 다시 넣어도 같은 결과다(중복 방지 키의 안정성).
      expect(parseSnsPostUrl(a!.url)).toEqual(a);
    });

    it.each([
      ['the bare service host', 'https://tistory.com/123'],
      ['a nested subdomain', 'https://a.b.tistory.com/123'],
      ['the www host', 'https://www.tistory.com/123'],
      ['a suffix trick', 'https://myblog.tistory.com.evil.example/123'],
      ['a prefix trick', 'https://eviltistory.com/123'],
      ['a non-https address', 'http://myblog.tistory.com/123'],
      ['a port', 'https://myblog.tistory.com:8443/123'],
      ['a user info', 'https://x@myblog.tistory.com/123'],
      ['no post path', 'https://myblog.tistory.com/'],
      ['a category path', 'https://myblog.tistory.com/category/food'],
      ['an extra segment', 'https://myblog.tistory.com/123/456'],
      ['a non numeric id', 'https://myblog.tistory.com/abc'],
      ['an all zero id', 'https://myblog.tistory.com/000'],
      ['an empty entry title', 'https://myblog.tistory.com/entry/'],
      [
        'an encoded slash in the title',
        'https://myblog.tistory.com/entry/a%2Fb',
      ],
      ['a broken percent escape', 'https://myblog.tistory.com/entry/%E0%A4%A'],
      [
        'a long entry title',
        `https://myblog.tistory.com/entry/${'a'.repeat(300)}`,
      ],
    ])('returns null for %s', (_name, input) => {
      expect(parseSnsPostUrl(input)).toBeNull();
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

    // 중복 방지 키는 (platform, postKey)뿐이다. url은 표시용이라 같은 게시물에서도 달라질 수 있다.
    it.each([
      [
        'instagram reel and p',
        'https://www.instagram.com/reel/Cabc/',
        'https://www.instagram.com/p/Cabc/',
      ],
      [
        'threads /t/ and /@user/post/',
        'https://www.threads.com/t/Cabc',
        'https://www.threads.com/@user/post/Cabc',
      ],
      [
        'tiktok with different handles',
        'https://www.tiktok.com/@user/video/7345',
        'https://www.tiktok.com/@other/video/7345',
      ],
    ])('keeps one postKey but may differ in url: %s', (_name, a, b) => {
      const refA = parseSnsPostUrl(a);
      const refB = parseSnsPostUrl(b);
      expect(refA).not.toBeNull();
      expect(refB).not.toBeNull();
      expect(refA?.platform).toBe(refB?.platform);
      expect(refA?.postKey).toBe(refB?.postKey);
      expect(refA?.url).not.toBe(refB?.url);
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

  describe('normalization stability', () => {
    it.each([
      [
        'lowercases the naver blogId',
        'https://blog.naver.com/MyBlog_1/223',
        'NAVER_BLOG',
        'myblog_1/223',
        'https://blog.naver.com/myblog_1/223',
      ],
      [
        'lowercases the naver blogId in the PostView query',
        'https://blog.naver.com/PostView.naver?blogId=MyBlog_1&logNo=223',
        'NAVER_BLOG',
        'myblog_1/223',
        'https://blog.naver.com/myblog_1/223',
      ],
      [
        'strips leading zeros from the naver logNo',
        'https://blog.naver.com/myblog_1/000223',
        'NAVER_BLOG',
        'myblog_1/223',
        'https://blog.naver.com/myblog_1/223',
      ],
      [
        'strips leading zeros from the naver logNo in the PostView query',
        'https://blog.naver.com/PostView.naver?blogId=myblog_1&logNo=0223',
        'NAVER_BLOG',
        'myblog_1/223',
        'https://blog.naver.com/myblog_1/223',
      ],
      [
        'strips leading zeros from the tiktok video id',
        'https://www.tiktok.com/@user/video/0123',
        'TIKTOK',
        '123',
        'https://www.tiktok.com/@user/video/123',
      ],
      [
        'lowercases the tiktok user in the url only',
        'https://www.tiktok.com/@Some.USER/video/123',
        'TIKTOK',
        '123',
        'https://www.tiktok.com/@some.user/video/123',
      ],
      [
        'lowercases the threads user in the url only',
        'https://www.threads.net/@Some.USER/post/CaBc',
        'THREADS',
        'CaBc',
        'https://www.threads.com/@some.user/post/CaBc',
      ],
      [
        'keeps the case of instagram codes',
        'https://www.instagram.com/p/CaBc_Dd/',
        'INSTAGRAM',
        'CaBc_Dd',
        'https://www.instagram.com/p/CaBc_Dd/',
      ],
    ])('%s', (_name, input, platform, postKey, url) => {
      expect(parseSnsPostUrl(input)).toEqual({ platform, postKey, url });
    });

    it('maps case and leading-zero spellings of one post to the same ref', () => {
      const groups = [
        [
          'https://blog.naver.com/MyBlog/0001',
          'https://blog.naver.com/myblog/1',
          'https://m.blog.naver.com/PostView.naver?blogId=MYBLOG&logNo=01',
        ],
        [
          'https://www.tiktok.com/@USER/video/0123',
          'https://tiktok.com/@user/video/123/',
        ],
        [
          'https://threads.net/@USER/post/Cabc',
          'https://www.threads.com/@user/post/Cabc/',
        ],
      ];
      for (const group of groups) {
        const refs = group.map(parseSnsPostUrl);
        expect(refs[0]).not.toBeNull();
        for (const ref of refs) expect(ref).toEqual(refs[0]);
      }
    });

    it.each([
      [
        'a naver reserved blogId in the PostView query',
        'https://blog.naver.com/PostView.naver?blogId=postview&logNo=1',
      ],
      [
        'a naver reserved blogId in the PostView query (mixed case)',
        'https://blog.naver.com/PostView.naver?blogId=My&logNo=1',
      ],
      ['a naver logNo of only zeros', 'https://blog.naver.com/myblog/000'],
      [
        'a naver logNo of only zeros in the PostView query',
        'https://blog.naver.com/PostView.naver?blogId=myblog&logNo=0',
      ],
      ['a tiktok id of only zeros', 'https://www.tiktok.com/@user/video/000'],
      [
        'a single dot segment in the middle',
        'https://www.instagram.com/p/./abc/',
      ],
      ['a single dot segment at the end', 'https://www.instagram.com/p/abc/.'],
      [
        'a single dot segment before a trailing slash',
        'https://www.instagram.com/p/abc/./',
      ],
      ['a single dot segment on naver', 'https://blog.naver.com/myblog/./123'],
    ])('returns null for %s', (_name, input) => {
      expect(parseSnsPostUrl(input)).toBeNull();
    });
  });

  describe('round trip', () => {
    it('parses the normalized url of every accepted address back to the same ref', () => {
      const inputs = [
        'https://www.instagram.com/reel/Cabc_123-x/',
        'https://instagram.com/p/DEF456/?igsh=abc#top',
        'https://www.tiktok.com/@Some.User_1/video/0007301234567890123',
        'https://tiktok.com/@user/video/123/',
        'https://www.threads.net/@Some.User/post/Cxyz_9-A/?xmt=1',
        'https://threads.com/t/Cxyz_9-A/',
        'https://blog.naver.com/MyBlog_1/00223456789012/?fromRss=true',
        'https://m.blog.naver.com/PostView.nhn?logNo=0223&blogId=MyBlog_1',
      ];
      for (const input of inputs) {
        const ref = parseSnsPostUrl(input);
        expect(ref).not.toBeNull();
        expect(parseSnsPostUrl(ref!.url)).toEqual(ref);
      }
    });
  });

  describe('current behavior kept on purpose', () => {
    it('accepts the default https port written out, as isAcceptedLink does', () => {
      // new URL은 :443을 빈 포트로 만든다. 같은 주소라 막을 이유가 없다.
      expect(parseSnsPostUrl('https://www.instagram.com:443/p/abc/')).toEqual({
        platform: 'INSTAGRAM',
        postKey: 'abc',
        url: 'https://www.instagram.com/p/abc/',
      });
    });

    it('ignores dot segments inside the query string on purpose', () => {
      // 쿼리는 버려지므로 경로 속임수가 될 수 없다. 경로 부분만 검사한다.
      expect(
        parseSnsPostUrl('https://www.instagram.com/p/abc/?next=../..#x/..'),
      ).toEqual({
        platform: 'INSTAGRAM',
        postKey: 'abc',
        url: 'https://www.instagram.com/p/abc/',
      });
    });
  });

  describe('normal instagram reel and p addresses vs settlement link rules', () => {
    it.each([
      'https://www.instagram.com/reel/Cabc/',
      'https://instagram.com/p/Cabc',
    ])('accepts %s as both a post address and a REELS link', (url) => {
      expect(parseSnsPostUrl(url)?.platform).toBe('INSTAGRAM');
      expect(isAcceptedLink('REELS', url)).toBe(true);
    });
  });
});

describe('parseSnsPostUrl youtube shorts', () => {
  const ID = 'aB3_-xY9zQw';

  it.each([
    `https://www.youtube.com/shorts/${ID}`,
    `https://youtube.com/shorts/${ID}`,
    `https://m.youtube.com/shorts/${ID}?feature=share`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc`,
  ])('parses %s into one YOUTUBE post key', (url) => {
    expect(parseSnsPostUrl(url)).toEqual({
      platform: 'YOUTUBE',
      postKey: ID,
      url: `https://www.youtube.com/shorts/${ID}`,
    });
  });

  it.each([
    ['a too short id', 'https://www.youtube.com/shorts/abc123'],
    ['an http address', `http://www.youtube.com/shorts/${ID}`],
    ['a look-alike host', `https://youtube.com.evil.test/shorts/${ID}`],
    ['a watch address', `https://www.youtube.com/watch?v=${ID}`],
    ['an extra path segment', `https://www.youtube.com/shorts/${ID}/x`],
    ['a port', `https://www.youtube.com:8443/shorts/${ID}`],
    ['dot segments', `https://www.youtube.com/shorts/../shorts/${ID}`],
  ])('rejects %s', (_name, url) => {
    expect(parseSnsPostUrl(url)).toBeNull();
  });

  it('keeps the normalized url stable when parsed again', () => {
    const first = parseSnsPostUrl(`https://youtu.be/${ID}`);
    expect(parseSnsPostUrl(first!.url)).toEqual(first);
  });

  // Ruling 4: 유튜브를 해석해도 다른 형식의 판정과 길 가르기는 그대로다.
  it('does not make a youtube link acceptable for any format but shorts', () => {
    const url = `https://www.youtube.com/shorts/${ID}`;
    for (const format of [
      'REELS',
      'CARD_NEWS',
      'BLOG',
      'TIKTOK_VIDEO',
      'THREADS_POST',
    ] as const) {
      expect(isAcceptedLink(format, url)).toBe(false);
    }
    expect(isAcceptedLink('SHORTS', url)).toBe(true);
  });

  it('keeps youtube on the old (non API) read path', () => {
    expect(canReadByApi('YOUTUBE')).toBe(false);
    expect(viaSnsMetrics('YOUTUBE')).toBe(false);
  });
});

describe('canReadByApi', () => {
  it('is true only for instagram, threads and tiktok', () => {
    expect(SNS_PLATFORMS.filter((p) => canReadByApi(p)).sort()).toEqual([
      'INSTAGRAM',
      'THREADS',
      'TIKTOK',
    ]);
  });
});
