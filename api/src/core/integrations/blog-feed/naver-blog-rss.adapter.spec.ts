import { Logger } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { FakeClock } from '../../../../test/support/fake-clock';
import { BlogFeedError } from './blog-feed.port';
import { NaverBlogRssAdapter } from './naver-blog-rss.adapter';
import { NAVER_BLOG_IMAGE_HOSTS, NAVER_RSS_HOST } from './naver-hosts';
import { SafeGetError, SafeGetOptions, SafeGetResult } from './safe-get';

const BLOG_ID = 'secret_blog7';
const SECRET_BODY = '비밀본문문자열';
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

type Call = { url: URL; opts: SafeGetOptions };

// 손으로 쓴 가짜 safeGet. 받은 요청을 기록하고, 정해 둔 응답이나 오류를 돌려준다.
class FakeSafeGet {
  calls: Call[] = [];
  next: () => Promise<SafeGetResult> = () => Promise.resolve(ok(feedXml()));

  fn = (url: URL, opts: SafeGetOptions): Promise<SafeGetResult> => {
    this.calls.push({ url, opts });
    return this.next();
  };
}

function ok(body: string | Buffer, status = 200): SafeGetResult {
  return {
    status,
    contentType: 'text/xml',
    body: typeof body === 'string' ? Buffer.from(body, 'utf8') : body,
  };
}

function feedXml(items = defaultItems()): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>블로그</title>
  <description><![CDATA[안녕하세요 CORA-AB12]]></description>
  ${items}
</channel></rss>`;
}

function itemXml(link: string, title = '글', images: string[] = []): string {
  const html = images.map((src) => `<img src="${src}">`).join('');
  return `<item>
    <title>${title}</title>
    <link>${link}</link>
    <description><![CDATA[<p>본문</p>${html}]]></description>
    <pubDate>Tue, 24 Nov 2026 10:00:00 +0900</pubDate>
  </item>`;
}

function defaultItems(): string {
  return itemXml(
    `https://blog.naver.com/${BLOG_ID}/223000000001?fromRss=true&amp;trackingCode=rss`,
    '첫 글',
    ['https://blogthumb.pstatic.net/a.jpg', 'https://evil.example/b.jpg'],
  );
}

function makeAdapter(
  f: FakeSafeGet,
  overrides: Partial<{ clock: FakeClock; dailyBudget: number }> = {},
) {
  return new NaverBlogRssAdapter({
    safeGetFn: f.fn,
    clock: new FakeClock(),
    ...overrides,
  });
}

async function errorOf(p: Promise<unknown>): Promise<unknown> {
  return p.then(
    () => undefined,
    (e: unknown) => e,
  );
}

describe('NaverBlogRssAdapter', () => {
  let warn: jest.SpyInstance;
  let error: jest.SpyInstance;
  let log: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });
  afterEach(() => {
    warn.mockRestore();
    error.mockRestore();
    log.mockRestore();
  });

  const loggedText = () =>
    [warn, error, log]
      .flatMap((spy) => spy.mock.calls as unknown[][])
      .flat()
      .map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
      .join('\n');

  it('builds the rss url from the blog id only', async () => {
    const f = new FakeSafeGet();
    const feed = await makeAdapter(f).readFeed(BLOG_ID);

    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].url.href).toBe(
      `https://${NAVER_RSS_HOST}/${BLOG_ID}.xml`,
    );
    expect([...f.calls[0].opts.allowedHosts]).toEqual([NAVER_RSS_HOST]);
    expect(f.calls[0].opts.maxBytes).toBe(1_000_000);
    expect(f.calls[0].opts.timeoutMs).toBe(5_000);

    expect(feed.channelDescription).toBe('안녕하세요 CORA-AB12');
    expect(feed.posts).toEqual([
      {
        title: '첫 글',
        // 추적용 쿼리는 버리고 글 주소만 남긴다.
        link: `https://blog.naver.com/${BLOG_ID}/223000000001`,
        publishedAt: new Date('2026-11-24T01:00:00.000Z'),
        // 허용 호스트가 아닌 사진은 목록에 들어오지 않는다.
        imageUrls: ['https://blogthumb.pstatic.net/a.jpg'],
      },
    ]);
  });

  it('returns a null publishedAt when the date cannot be read', async () => {
    const f = new FakeSafeGet();
    f.next = () =>
      Promise.resolve(
        ok(
          feedXml(
            `<item><title>t</title><link>https://blog.naver.com/${BLOG_ID}/1</link><pubDate>어제</pubDate></item>`,
          ),
        ),
      );
    const feed = await makeAdapter(f).readFeed(BLOG_ID);
    expect(feed.posts[0].publishedAt).toBeNull();
  });

  it('rejects an invalid blog id before calling out', async () => {
    const f = new FakeSafeGet();
    const adapter = makeAdapter(f, { dailyBudget: 1 });
    for (const bad of [
      '',
      'abc',
      'a'.repeat(21),
      'Upper_Case',
      '../etc',
      'id.xml',
      'evil.example/x',
      'id?x=1',
      'id#x',
      '한글아이디',
      ' spaced ',
    ]) {
      const err = await errorOf(adapter.readFeed(bad));
      expect(err).toBeInstanceOf(BlogFeedError);
      expect((err as BlogFeedError).kind).toBe('invalid');
    }
    expect(f.calls).toHaveLength(0);
    // 잘못된 아이디는 하루 예산을 쓰지 않는다.
    await expect(adapter.readFeed(BLOG_ID)).resolves.toBeDefined();
  });

  it('maps 404 to not found and other failures to unavailable', async () => {
    const cases: [() => Promise<SafeGetResult>, string][] = [
      [() => Promise.resolve(ok('', 404)), 'not_found'],
      [() => Promise.resolve(ok('', 403)), 'unavailable'],
      [() => Promise.resolve(ok('', 500)), 'unavailable'],
      [() => Promise.resolve(ok('', 204)), 'invalid'],
      [() => Promise.reject(new SafeGetError('timeout')), 'unavailable'],
      [() => Promise.reject(new SafeGetError('network')), 'unavailable'],
      [() => Promise.reject(new SafeGetError('redirect')), 'unavailable'],
      [() => Promise.reject(new SafeGetError('not_public_ip')), 'unavailable'],
      [() => Promise.reject(new SafeGetError('too_large')), 'too_large'],
      [() => Promise.reject(new Error('뜻밖의 오류')), 'unavailable'],
      [() => Promise.resolve(ok('<html>없음</html>')), 'invalid'],
      [
        () =>
          Promise.resolve(
            ok(`<!DOCTYPE rss>${feedXml().replace(/^<\?xml[^>]*>/, '')}`),
          ),
        'invalid',
      ],
    ];
    for (const [next, kind] of cases) {
      const f = new FakeSafeGet();
      f.next = next;
      const err = await errorOf(makeAdapter(f).readFeed(BLOG_ID));
      expect(err).toBeInstanceOf(BlogFeedError);
      expect((err as BlogFeedError).kind).toBe(kind);
    }
  });

  it('drops items whose link is not a post of the same blog', async () => {
    const f = new FakeSafeGet();
    const links = [
      `https://blog.naver.com/${BLOG_ID}/223000000001`,
      `https://m.blog.naver.com/${BLOG_ID}/223000000002`,
      `https://blog.naver.com/other_blog/223000000003`,
      `https://blog.naver.com/${BLOG_ID}x/223000000004`,
      `https://blog.naver.com/${BLOG_ID}/abc`,
      `https://blog.naver.com/${BLOG_ID}/223000000005/extra`,
      `http://blog.naver.com/${BLOG_ID}/223000000006`,
      `https://blog.naver.com.evil.example/${BLOG_ID}/223000000007`,
      `https://evil.example/${BLOG_ID}/223000000008`,
      `https://blog.naver.com:8443/${BLOG_ID}/223000000009`,
      `https://user@blog.naver.com/${BLOG_ID}/223000000010`,
      `https://blog.naver.com/PostView.naver?blogId=${BLOG_ID}&logNo=11`,
      '',
      '글 주소 아님',
    ];
    f.next = () =>
      Promise.resolve(
        ok(feedXml(links.map((l, i) => itemXml(l, `글${i}`)).join(''))),
      );
    const feed = await makeAdapter(f).readFeed(BLOG_ID);
    expect(feed.posts.map((p) => p.link)).toEqual([
      `https://blog.naver.com/${BLOG_ID}/223000000001`,
      // 모바일 주소도 같은 글이라 같은 꼴로 바꿔 남긴다.
      `https://blog.naver.com/${BLOG_ID}/223000000002`,
    ]);
  });

  it('fetches an allowed image with the photo limits and returns its sniffed type', async () => {
    const f = new FakeSafeGet();
    f.next = () =>
      Promise.resolve({ status: 200, contentType: 'image/gif', body: JPEG });
    const url = 'https://postfiles.pstatic.net/MjAy/a.jpg?type=w966';
    const image = await makeAdapter(f).fetchImage(url);

    // 응답의 Content-Type은 믿지 않고 바이트로 정한다.
    expect(image).toEqual({ bytes: JPEG, contentType: 'image/jpeg' });
    expect(f.calls[0].url.href).toBe(url);
    expect(f.calls[0].opts.allowedHosts).toBe(NAVER_BLOG_IMAGE_HOSTS);
    expect(f.calls[0].opts.maxBytes).toBe(5 * 1024 * 1024);
    expect(f.calls[0].opts.timeoutMs).toBe(10_000);
  });

  it('rejects an image whose bytes are not jpeg or png', async () => {
    const f = new FakeSafeGet();
    f.next = () =>
      Promise.resolve({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from('GIF89a....', 'ascii'),
      });
    const adapter = makeAdapter(f);
    const err = await errorOf(
      adapter.fetchImage('https://blogthumb.pstatic.net/a.gif'),
    );
    expect(err).toBeInstanceOf(BlogFeedError);
    expect((err as BlogFeedError).kind).toBe('image_rejected');

    f.next = () =>
      Promise.resolve({ status: 200, contentType: null, body: PNG });
    await expect(
      adapter.fetchImage('https://blogthumb.pstatic.net/a.png'),
    ).resolves.toEqual({ bytes: PNG, contentType: 'image/png' });
  });

  it('rejects an image url outside the allowed hosts before calling out', async () => {
    const f = new FakeSafeGet();
    const adapter = makeAdapter(f);
    for (const bad of [
      'http://blogthumb.pstatic.net/a.jpg',
      'https://blogthumb.pstatic.net.evil.example/a.jpg',
      'https://169.254.169.254/latest',
      'not a url',
    ]) {
      const err = await errorOf(adapter.fetchImage(bad));
      expect(err).toBeInstanceOf(BlogFeedError);
      expect((err as BlogFeedError).kind).toBe('image_rejected');
    }
    expect(f.calls).toHaveLength(0);
  });

  it('maps image fetch failures like the feed', async () => {
    const cases: [() => Promise<SafeGetResult>, string][] = [
      [() => Promise.reject(new SafeGetError('too_large')), 'too_large'],
      [() => Promise.reject(new SafeGetError('timeout')), 'unavailable'],
      [() => Promise.resolve(ok(PNG, 404)), 'not_found'],
      [() => Promise.resolve(ok(PNG, 500)), 'unavailable'],
    ];
    for (const [next, kind] of cases) {
      const f = new FakeSafeGet();
      f.next = next;
      const err = await errorOf(
        makeAdapter(f).fetchImage('https://blogthumb.pstatic.net/a.png'),
      );
      expect((err as BlogFeedError).kind).toBe(kind);
    }
  });

  it('stops after the daily budget', async () => {
    const f = new FakeSafeGet();
    const clock = new FakeClock(new Date('2026-11-24T14:00:00.000Z'));
    const adapter = makeAdapter(f, { clock, dailyBudget: 2 });

    await adapter.readFeed(BLOG_ID);
    // 실패한 호출도 네이버 쪽에는 요청이라 센다.
    f.next = () => Promise.reject(new SafeGetError('timeout'));
    await errorOf(adapter.readFeed(BLOG_ID));
    f.next = () => Promise.resolve(ok(feedXml()));

    const err = await errorOf(adapter.readFeed(BLOG_ID));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('RATE_LIMITED');
    await errorOf(adapter.readFeed(BLOG_ID));
    expect(f.calls).toHaveLength(2);
    // 한도에 닿은 줄은 그날 한 번만 남긴다.
    expect(
      (warn.mock.calls as unknown[][]).filter((c) =>
        String(c[0]).includes('한도'),
      ),
    ).toHaveLength(1);
    // 사진 받기는 RSS 예산을 쓰지 않는다.
    f.next = () => Promise.resolve(ok(PNG));
    await expect(
      adapter.fetchImage('https://blogthumb.pstatic.net/a.png'),
    ).resolves.toBeDefined();

    // 한국 날짜가 바뀌면(UTC 15시 = KST 0시) 다시 센다.
    clock.set(new Date('2026-11-24T15:00:00.000Z'));
    f.next = () => Promise.resolve(ok(feedXml()));
    await expect(adapter.readFeed(BLOG_ID)).resolves.toBeDefined();
  });

  it('does not log the blog id or body', async () => {
    const bodies: [() => Promise<SafeGetResult>][] = [
      [() => Promise.resolve(ok(`${SECRET_BODY} ${BLOG_ID}`, 500))],
      [() => Promise.resolve(ok(`${SECRET_BODY} ${BLOG_ID}`, 404))],
      [() => Promise.resolve(ok(`<html>${SECRET_BODY} ${BLOG_ID}</html>`))],
      [
        () =>
          Promise.resolve(
            ok(
              `<!DOCTYPE x>${feedXml().replace(/^<\?xml[^>]*>/, '')}${SECRET_BODY}`,
            ),
          ),
      ],
      [() => Promise.reject(new Error(`connect ${BLOG_ID} ${SECRET_BODY}`))],
      [() => Promise.reject(new SafeGetError('timeout'))],
    ];
    for (const [next] of bodies) {
      const f = new FakeSafeGet();
      f.next = next;
      const err = await errorOf(makeAdapter(f).readFeed(BLOG_ID));
      expect(err).toBeInstanceOf(BlogFeedError);
      expect((err as Error).message).not.toContain(BLOG_ID);
      expect((err as Error).message).not.toContain(SECRET_BODY);
    }
    const imageUrl = `https://blogthumb.pstatic.net/${BLOG_ID}/a.gif`;
    const f = new FakeSafeGet();
    f.next = () => Promise.resolve(ok(Buffer.from(`GIF89a${SECRET_BODY}`)));
    const err = await errorOf(makeAdapter(f).fetchImage(imageUrl));
    expect((err as Error).message).not.toContain(BLOG_ID);

    expect(warn).toHaveBeenCalled();
    expect(loggedText()).not.toContain(BLOG_ID);
    expect(loggedText()).not.toContain(SECRET_BODY);
    expect(loggedText()).not.toContain('pstatic');
    // 분류와 길이는 남긴다.
    expect(loggedText()).toContain('status=500');
    expect(loggedText()).toContain('status=404');
    expect(loggedText()).toContain('timeout');
    expect(loggedText()).toContain(`${BLOG_ID.length}자`);
  });

  describe('findPost', () => {
    const NEEDLE = 'AbC123xYz9';

    function feedOf(
      links: Array<{ link: string; body?: string; at?: string }>,
    ) {
      return feedXml(
        links
          .map(
            (l, n) => `<item>
    <title>글 ${n}</title>
    <link>${l.link}</link>
    <description><![CDATA[${l.body ?? '<p>본문</p>'}]]></description>
    <pubDate>${l.at ?? 'Tue, 24 Nov 2026 10:00:00 +0900'}</pubDate>
  </item>`,
          )
          .join(''),
      );
    }

    it('builds the naver rss url from the blog id and compares links without the rss query', async () => {
      const f = new FakeSafeGet();
      f.next = () =>
        Promise.resolve(
          ok(
            feedOf([
              {
                link: `https://blog.naver.com/${BLOG_ID}/223000000001?fromRss=true&amp;trackingCode=rss`,
              },
            ]),
          ),
        );

      const result = await makeAdapter(f).findPost(
        { platform: 'NAVER_BLOG', blogId: BLOG_ID },
        `${BLOG_ID}/223000000001`,
        null,
      );

      expect(result).toEqual({
        found: true,
        publishedAt: new Date('2026-11-24T01:00:00.000Z'),
        containsNeedle: null,
      });
      expect(f.calls[0].url.href).toBe(
        `https://${NAVER_RSS_HOST}/${BLOG_ID}.xml`,
      );
      expect([...f.calls[0].opts.allowedHosts]).toEqual([NAVER_RSS_HOST]);
      expect(f.calls[0].opts.maxBytes).toBe(1_000_000);
      expect(f.calls[0].opts.timeoutMs).toBe(5_000);
    });

    it('finds the fiftieth post of a long feed', async () => {
      const f = new FakeSafeGet();
      f.next = () =>
        Promise.resolve(
          ok(
            feedOf(
              Array.from({ length: 50 }, (_, i) => ({
                link: `https://blog.naver.com/${BLOG_ID}/2230000000${String(i + 1).padStart(2, '0')}`,
              })),
            ),
          ),
        );
      const result = await makeAdapter(f).findPost(
        { platform: 'NAVER_BLOG', blogId: BLOG_ID },
        `${BLOG_ID}/223000000050`,
        null,
      );
      expect(result.found).toBe(true);
    });

    it('matches a mobile link and different letter case of the same post', async () => {
      const f = new FakeSafeGet();
      f.next = () =>
        Promise.resolve(
          ok(
            feedOf([
              { link: 'https://m.blog.naver.com/Secret_Blog7/0223000000001' },
            ]),
          ),
        );
      const result = await makeAdapter(f).findPost(
        { platform: 'NAVER_BLOG', blogId: BLOG_ID },
        `${BLOG_ID}/223000000001`,
        null,
      );
      expect(result.found).toBe(true);
    });

    // 네이버 RSS의 description은 약 350자에서 잘리고 링크가 벗겨져서(2026-12-17 확인) 본문으로 추적 링크를 확인할 수 없다.
    it('leaves containsNeedle unknown for a naver post whatever the body says, and never returns the body', async () => {
      const f = new FakeSafeGet();
      f.next = () =>
        Promise.resolve(
          ok(
            feedOf([
              {
                link: `https://blog.naver.com/${BLOG_ID}/1`,
                body: `<p>맛집 <a href="https://cora.example/t/${NEEDLE}">지도</a></p>`,
              },
              {
                link: `https://blog.naver.com/${BLOG_ID}/2`,
                body: '<p>없음</p>',
              },
            ]),
          ),
        );
      const adapter = makeAdapter(f);
      const blog = { platform: 'NAVER_BLOG', blogId: BLOG_ID } as const;

      const withCode = await adapter.findPost(blog, `${BLOG_ID}/1`, NEEDLE);
      const without = await adapter.findPost(blog, `${BLOG_ID}/2`, NEEDLE);
      const noNeedle = await adapter.findPost(blog, `${BLOG_ID}/1`, null);

      expect(withCode.containsNeedle).toBeNull();
      expect(without).toMatchObject({ found: true, containsNeedle: null });
      expect(noNeedle.containsNeedle).toBeNull();
      // 결과에는 세 칸뿐이다(본문이 새지 않는다).
      expect(Object.keys(withCode).sort()).toEqual([
        'containsNeedle',
        'found',
        'publishedAt',
      ]);
    });

    it('reports containsNeedle for a tistory post only when the body has the tracking code', async () => {
      const f = new FakeSafeGet();
      f.next = () =>
        Promise.resolve(
          ok(
            feedOf([
              {
                link: 'https://my-blog7.tistory.com/1',
                body: `<p>맛집 <a href="https://cora.example/t/${NEEDLE}">지도</a></p>`,
              },
              { link: 'https://my-blog7.tistory.com/2', body: '<p>없음</p>' },
            ]),
          ),
        );
      const adapter = makeAdapter(f);
      const blog = { platform: 'TISTORY', blogId: 'my-blog7' } as const;

      expect(
        (await adapter.findPost(blog, 'my-blog7/1', NEEDLE)).containsNeedle,
      ).toBe(true);
      expect(
        (await adapter.findPost(blog, 'my-blog7/2', NEEDLE)).containsNeedle,
      ).toBe(false);
      expect(
        (await adapter.findPost(blog, 'my-blog7/1', null)).containsNeedle,
      ).toBe(false);
    });

    it('reports not found when the post is not in the feed or the date cannot be read', async () => {
      const f = new FakeSafeGet();
      f.next = () =>
        Promise.resolve(
          ok(feedOf([{ link: `https://blog.naver.com/${BLOG_ID}/1` }])),
        );
      const blog = { platform: 'NAVER_BLOG', blogId: BLOG_ID } as const;
      expect(
        await makeAdapter(f).findPost(blog, `${BLOG_ID}/2`, NEEDLE),
      ).toEqual({
        found: false,
        publishedAt: null,
        containsNeedle: false,
      });
      f.next = () =>
        Promise.resolve(
          ok(
            feedOf([
              { link: `https://blog.naver.com/${BLOG_ID}/1`, at: '어제' },
            ]),
          ),
        );
      expect(await makeAdapter(f).findPost(blog, `${BLOG_ID}/1`, null)).toEqual(
        {
          found: true,
          publishedAt: null,
          containsNeedle: null,
        },
      );
    });

    it('reads a tistory feed from a host built only from the validated name', async () => {
      const f = new FakeSafeGet();
      f.next = () =>
        Promise.resolve(
          ok(
            feedOf([
              { link: 'https://my-blog7.tistory.com/12' },
              {
                link: 'https://my-blog7.tistory.com/entry/hello-world',
                body: `<p>${NEEDLE}</p>`,
                at: 'Mon, 14 Dec 2026 09:00:00 +0900',
              },
            ]),
          ),
        );
      const blog = { platform: 'TISTORY', blogId: 'my-blog7' } as const;
      const adapter = makeAdapter(f);

      expect(await adapter.findPost(blog, 'my-blog7/12', null)).toMatchObject({
        found: true,
      });
      expect(
        await adapter.findPost(blog, 'my-blog7/hello-world', NEEDLE),
      ).toEqual({
        found: true,
        publishedAt: new Date('2026-12-14T00:00:00.000Z'),
        containsNeedle: true,
      });
      expect(f.calls[0].url.href).toBe('https://my-blog7.tistory.com/rss');
      expect([...f.calls[0].opts.allowedHosts]).toEqual([
        'my-blog7.tistory.com',
      ]);
      expect(f.calls[0].opts.maxBytes).toBe(1_000_000);
      expect(f.calls[0].opts.timeoutMs).toBe(5_000);
    });

    it('refuses a bad blog id or a post key of another blog before calling out', async () => {
      const f = new FakeSafeGet();
      const adapter = makeAdapter(f);
      const cases: Array<[Parameters<typeof adapter.findPost>[0], string]> = [
        [{ platform: 'NAVER_BLOG', blogId: '../etc' }, '../etc/1'],
        [{ platform: 'NAVER_BLOG', blogId: 'Upper_Case' }, 'Upper_Case/1'],
        [{ platform: 'TISTORY', blogId: 'evil.example/x' }, 'evil.example/x/1'],
        [{ platform: 'TISTORY', blogId: 'a.b' }, 'a.b/1'],
        [{ platform: 'TISTORY', blogId: 'MyBlog' }, 'MyBlog/1'],
        [{ platform: 'TISTORY', blogId: '' }, '/1'],
        [{ platform: 'NAVER_BLOG', blogId: BLOG_ID }, 'other_blog/1'],
        [{ platform: 'TISTORY', blogId: 'myblog' }, 'otherblog/1'],
      ];
      for (const [blog, key] of cases) {
        const err = await errorOf(adapter.findPost(blog, key, null));
        expect(err).toBeInstanceOf(BlogFeedError);
        expect((err as BlogFeedError).kind).toBe('invalid');
      }
      expect(f.calls).toHaveLength(0);
    });

    it('maps failures like readFeed and logs neither the blog nor the body', async () => {
      const cases: [() => Promise<SafeGetResult>, string][] = [
        [() => Promise.resolve(ok(`${SECRET_BODY}`, 404)), 'not_found'],
        [() => Promise.resolve(ok(`${SECRET_BODY}`, 500)), 'unavailable'],
        [() => Promise.reject(new SafeGetError('timeout')), 'unavailable'],
        [() => Promise.reject(new SafeGetError('too_large')), 'too_large'],
        [() => Promise.resolve(ok(`<html>${SECRET_BODY}</html>`)), 'invalid'],
      ];
      for (const platform of ['NAVER_BLOG', 'TISTORY'] as const) {
        const blogId = platform === 'NAVER_BLOG' ? BLOG_ID : 'secretblog7';
        for (const [next, kind] of cases) {
          const f = new FakeSafeGet();
          f.next = next;
          const err = await errorOf(
            makeAdapter(f).findPost({ platform, blogId }, `${blogId}/1`, null),
          );
          expect(err).toBeInstanceOf(BlogFeedError);
          expect((err as BlogFeedError).kind).toBe(kind);
          expect((err as Error).message).not.toContain(blogId);
        }
      }
      expect(loggedText()).not.toContain(BLOG_ID);
      expect(loggedText()).not.toContain('secretblog7');
      expect(loggedText()).not.toContain(SECRET_BODY);
    });

    it('spends the daily budget separately for naver and tistory', async () => {
      const f = new FakeSafeGet();
      f.next = () =>
        Promise.resolve(
          ok(feedOf([{ link: `https://blog.naver.com/${BLOG_ID}/1` }])),
        );
      const adapter = makeAdapter(f, { dailyBudget: 1 });
      const naver = { platform: 'NAVER_BLOG', blogId: BLOG_ID } as const;

      await adapter.findPost(naver, `${BLOG_ID}/1`, null);
      const err = await errorOf(adapter.findPost(naver, `${BLOG_ID}/1`, null));
      expect((err as AppError).code).toBe('RATE_LIMITED');
      // 네이버가 한도에 닿아도 티스토리 확인은 막히지 않는다.
      f.next = () =>
        Promise.resolve(ok(feedOf([{ link: 'https://myblog.tistory.com/1' }])));
      await expect(
        adapter.findPost(
          { platform: 'TISTORY', blogId: 'myblog' },
          'myblog/1',
          null,
        ),
      ).resolves.toMatchObject({ found: true });
    });
  });
});
