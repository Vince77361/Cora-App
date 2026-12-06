import { Logger } from '@nestjs/common';
import { FakeHttpFetch } from '../../../../test/support/fake-http-fetch';
import { storeLinkContract } from '../../../../test/support/port-contracts/store-link.contract';
import {
  LinkPreviewStoreLinkAdapter,
  STORE_LINK_MAX_BYTES,
  type ResolveHost,
} from './link-preview-store-link.adapter';
import { DEFAULT_STORE_LINK_ALLOWED_HOSTS } from './store-link-hosts';
import { SourceLinkInput, StoreLinkAnalysisError } from './store-link.port';

const MAP_URL = 'https://map.naver.com/p/entry/place/1';
const INSTAGRAM_URL = 'https://www.instagram.com/hangeureut';
const PUBLIC_ADDRESS = '203.0.113.10';

const mapLink: SourceLinkInput = { kind: 'NAVER_MAP', url: MAP_URL };
const instagramLink: SourceLinkInput = {
  kind: 'INSTAGRAM',
  url: INSTAGRAM_URL,
};

const page = (head: string, body = '<p>본문</p>') =>
  new Response(
    `<!doctype html><html><head>${head}</head><body>${body}</body></html>`,
    {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    },
  );
const og = (title: string, description: string) =>
  page(
    `<meta property="og:title" content="${title}">` +
      `<meta property="og:description" content="${description}">`,
  );
const redirect = (location: string, status = 302) =>
  new Response(null, { status, headers: { location } });

// 모든 이름이 공용 주소로 풀리는 가짜 이름 확인. 바꿔 끼운 이름만 다른 주소로 풀린다.
function resolver(overrides: Record<string, string[]> = {}) {
  const calls: string[] = [];
  const resolveHost: ResolveHost = (host) => {
    calls.push(host);
    return Promise.resolve(overrides[host] ?? [PUBLIC_ADDRESS]);
  };
  return { resolveHost, calls };
}

function setup(
  options: {
    http?: FakeHttpFetch;
    resolveHost?: ResolveHost;
    timeoutMs?: number;
  } = {},
) {
  const http = options.http ?? new FakeHttpFetch();
  const adapter = new LinkPreviewStoreLinkAdapter({
    http: http.fetch,
    resolveHost: options.resolveHost ?? resolver().resolveHost,
    allowedHosts: new Set(DEFAULT_STORE_LINK_ALLOWED_HOSTS),
    timeoutMs: options.timeoutMs,
  });
  return { adapter, http };
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('LinkPreviewStoreLinkAdapter', () => {
  it('refuses non-https links and hosts outside the allow list', async () => {
    const { adapter, http } = setup();
    const refused = [
      'http://map.naver.com/p/1',
      'https://evil.example/p/1',
      'https://map.naver.com.evil.example/p/1',
      'https://evil.example/https://map.naver.com/p/1',
      'https://user:pw@map.naver.com/p/1',
      'https://map.naver.com:8443/p/1',
      'https://127.0.0.1/p/1',
      'https://[::1]/p/1',
      'https://2130706433/p/1',
      'ftp://map.naver.com/p/1',
      'not a url',
    ];
    for (const url of refused) {
      await expect(
        adapter.analyze([{ kind: 'NAVER_MAP', url }]),
      ).rejects.toBeInstanceOf(StoreLinkAnalysisError);
    }
    // 하나도 밖으로 나가지 않는다.
    expect(http.requests).toEqual([]);
  });

  it('refuses a literal IP host even when it is on the allow list', async () => {
    const http = new FakeHttpFetch().on('GET', 'https://127.0.0.1/', () =>
      og('가게', '설명'),
    );
    const adapter = new LinkPreviewStoreLinkAdapter({
      http: http.fetch,
      resolveHost: resolver().resolveHost,
      allowedHosts: new Set(['127.0.0.1']),
    });
    await expect(
      adapter.analyze([{ kind: 'NAVER_MAP', url: 'https://127.0.0.1/p' }]),
    ).rejects.toBeInstanceOf(StoreLinkAnalysisError);
    expect(http.requests).toEqual([]);
  });

  it('refuses a redirect to a private address', async () => {
    const cases: [string, string, Record<string, string[]>][] = [
      // 리다이렉트 목적지가 IP를 그대로 적은 주소
      ['a literal 10.0.0.1', 'https://10.0.0.1/admin', {}],
      ['a literal 127.0.0.1', 'https://127.0.0.1/admin', {}],
      [
        'a literal 169.254.169.254',
        'https://169.254.169.254/latest/meta-data',
        {},
      ],
      ['a literal ::1', 'https://[::1]/admin', {}],
      // 허용 호스트인데 이름이 사설 주소로 풀리는 경우(DNS를 가진 쪽이 안쪽을 가리킴)
      [
        'an allowed host resolving to 10.0.0.1',
        'https://m.map.naver.com/x',
        { 'm.map.naver.com': ['10.0.0.1'] },
      ],
      [
        'an allowed host resolving to 127.0.0.1',
        'https://m.map.naver.com/x',
        { 'm.map.naver.com': ['127.0.0.1'] },
      ],
      [
        'an allowed host resolving to 169.254.169.254',
        'https://m.map.naver.com/x',
        { 'm.map.naver.com': ['169.254.169.254'] },
      ],
      [
        'an allowed host resolving to ::1',
        'https://m.map.naver.com/x',
        { 'm.map.naver.com': ['::1'] },
      ],
      [
        'an allowed host resolving to ::ffff:127.0.0.1',
        'https://m.map.naver.com/x',
        { 'm.map.naver.com': ['::ffff:127.0.0.1'] },
      ],
      [
        'an allowed host with one private address among public ones',
        'https://m.map.naver.com/x',
        { 'm.map.naver.com': [PUBLIC_ADDRESS, '192.168.0.5'] },
      ],
      [
        'an allowed host that resolves to nothing',
        'https://m.map.naver.com/x',
        { 'm.map.naver.com': [] },
      ],
      // 허용 밖 호스트·http로의 리다이렉트
      ['an host outside the allow list', 'https://evil.example/x', {}],
      ['a plain http target', 'http://m.map.naver.com/x', {}],
    ];
    for (const [, target, overrides] of cases) {
      const http = new FakeHttpFetch().on('GET', MAP_URL, () =>
        redirect(target),
      );
      const { adapter } = setup({
        http,
        resolveHost: resolver(overrides).resolveHost,
      });

      await expect(adapter.analyze([mapLink])).rejects.toBeInstanceOf(
        StoreLinkAnalysisError,
      );
      // 첫 요청만 나갔고, 목적지로는 요청하지 않았다.
      expect(http.requests.map((r) => r.url)).toEqual([MAP_URL]);
    }
  });

  it('follows a redirect to another allowed host and re-checks it', async () => {
    const http = new FakeHttpFetch()
      .on('GET', 'https://naver.me/abc', () =>
        redirect('https://map.naver.com/p/entry/place/9'),
      )
      .on('GET', 'https://map.naver.com/p/entry/place/9', () =>
        og('한그릇 라멘', '진한 국물 라멘집'),
      );
    const { resolveHost, calls } = resolver();
    const { adapter } = setup({ http, resolveHost });

    const result = await adapter.analyze([
      { kind: 'NAVER_MAP', url: 'https://naver.me/abc' },
    ]);

    expect(result.store.name).toBe('한그릇 라멘');
    expect(calls).toEqual(['naver.me', 'map.naver.com']);
    // 자동으로 따라가지 않도록 요청마다 manual로 보낸다.
    expect(http.requests).toHaveLength(2);
  });

  it('resolves a relative redirect against the current address', async () => {
    const http = new FakeHttpFetch()
      .on('GET', 'https://naver.me/abc', () => redirect('/p/entry/place/9'))
      .on('GET', 'https://naver.me/p/entry/place/9', () => og('가게', '설명'));
    const { adapter } = setup({ http });
    const result = await adapter.analyze([
      { kind: 'NAVER_MAP', url: 'https://naver.me/abc' },
    ]);
    expect(result.store.name).toBe('가게');
  });

  it('stops after three redirects', async () => {
    const http = new FakeHttpFetch();
    for (let i = 0; i <= 4; i++) {
      http.on('GET', `https://naver.me/hop${i}`, () =>
        redirect(`https://naver.me/hop${i + 1}`),
      );
    }
    const { adapter } = setup({ http });

    await expect(
      adapter.analyze([{ kind: 'NAVER_MAP', url: 'https://naver.me/hop0' }]),
    ).rejects.toBeInstanceOf(StoreLinkAnalysisError);
    // 처음 요청 하나와 따라간 세 번. 네 번째 리다이렉트는 따라가지 않는다.
    expect(http.requests.map((r) => r.url)).toEqual([
      'https://naver.me/hop0',
      'https://naver.me/hop1',
      'https://naver.me/hop2',
      'https://naver.me/hop3',
    ]);
  });

  it('follows exactly three redirects', async () => {
    const http = new FakeHttpFetch();
    for (let i = 0; i < 3; i++) {
      http.on('GET', `https://naver.me/hop${i}`, () =>
        redirect(`https://naver.me/hop${i + 1}`),
      );
    }
    http.on('GET', 'https://naver.me/hop3', () => og('가게', '설명'));
    const { adapter } = setup({ http });

    const result = await adapter.analyze([
      { kind: 'NAVER_MAP', url: 'https://naver.me/hop0' },
    ]);
    expect(result.store.name).toBe('가게');
  });

  it('treats a redirect without a location as unreadable', async () => {
    const http = new FakeHttpFetch().on(
      'GET',
      MAP_URL,
      () => new Response(null, { status: 302 }),
    );
    const { adapter } = setup({ http });
    await expect(adapter.analyze([mapLink])).rejects.toBeInstanceOf(
      StoreLinkAnalysisError,
    );
  });

  it('stops reading after one megabyte', async () => {
    const CHUNK = 256 * 1024;
    let pulled = 0;
    let cancelled = false;
    const head = new TextEncoder().encode(
      '<html><head><meta property="og:title" content="한그릇 라멘"></head><body>',
    );
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled === 1) {
          const first = new Uint8Array(CHUNK).fill(0x20);
          first.set(head);
          controller.enqueue(first);
        } else if (pulled <= 100) {
          // 끝나지 않는 것처럼 보이는 큰 본문(25MB)
          controller.enqueue(new Uint8Array(CHUNK).fill(0x20));
        } else {
          controller.close();
        }
      },
      cancel() {
        cancelled = true;
      },
    });
    const http = new FakeHttpFetch().on(
      'GET',
      MAP_URL,
      () =>
        new Response(body, {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
    );
    const { adapter } = setup({ http });

    const result = await adapter.analyze([mapLink]);

    // 앞부분의 이름은 읽었고, 1MB(4덩어리)에서 멈춰 연결을 닫았다. 스트림이 미리 한 덩어리를 당겨 두므로 하나를 더 센다.
    expect(result.store.name).toBe('한그릇 라멘');
    expect(pulled).toBeLessThanOrEqual(
      Math.ceil(STORE_LINK_MAX_BYTES / CHUNK) + 1,
    );
    expect(cancelled).toBe(true);
  });

  it('does not read tags that come after the first megabyte', async () => {
    const filler = ' '.repeat(STORE_LINK_MAX_BYTES + 10);
    const http = new FakeHttpFetch().on(
      'GET',
      MAP_URL,
      () =>
        new Response(
          `<html><head>${filler}<meta property="og:title" content="너무 늦은 이름"></head></html>`,
          { status: 200, headers: { 'content-type': 'text/html' } },
        ),
    );
    const { adapter } = setup({ http });
    await expect(adapter.analyze([mapLink])).rejects.toBeInstanceOf(
      StoreLinkAnalysisError,
    );
  });

  it('gives up when the server does not answer within the time limit', async () => {
    const http = new FakeHttpFetch().hang('GET', MAP_URL);
    const { adapter } = setup({ http, timeoutMs: 30 });
    await expect(adapter.analyze([mapLink])).rejects.toBeInstanceOf(
      StoreLinkAnalysisError,
    );
  });

  it('gives up when name resolution does not answer within the time limit', async () => {
    const { adapter, http } = setup({
      resolveHost: () => new Promise<string[]>(() => undefined),
      timeoutMs: 30,
    });
    await expect(adapter.analyze([mapLink])).rejects.toBeInstanceOf(
      StoreLinkAnalysisError,
    );
    expect(http.requests).toEqual([]);
  });

  it('reads only the allowed fields from the page', async () => {
    const http = new FakeHttpFetch().on('GET', MAP_URL, () =>
      page(
        [
          '<title>제목 태그 &amp; 다른 이름</title>',
          '<meta property="og:title" content="한그릇 라멘 &amp; 바 : 네이버 지도">',
          '<meta property="og:description" content="진한   국물\n라멘집, 성수동">',
          '<meta property="og:image" content="https://pstatic.net/cover.jpg">',
          '<meta property="og:url" content="https://map.naver.com/p/1">',
          '<meta name="description" content="일반 설명">',
          '<meta name="twitter:title" content="트위터 제목">',
          '<meta property="place:address" content="서울 성동구 성수동 1-1">',
        ].join(''),
        '<p>영업시간 11:30 – 21:00</p><meta property="og:title" content="본문의 가짜">',
      ),
    );
    const { adapter } = setup({ http });

    const result = await adapter.analyze([mapLink]);

    expect(result.store).toEqual({
      name: '한그릇 라멘 & 바',
      category: null,
      neighborhood: null,
      signatureMenu: null,
      hours: null,
      seats: null,
      bestShootingTime: null,
      intro: null,
      industry: null,
      regionSido: null,
      regionSigungu: null,
      reviewCount: null,
      tags: [],
      customerPhrases: [],
    });
    expect(result.linkSummaries).toEqual([
      { kind: 'NAVER_MAP', summary: '진한 국물 라멘집, 성수동' },
    ]);
  });

  it('falls back to the page title for the name only when og:title is missing', async () => {
    const http = new FakeHttpFetch().on('GET', MAP_URL, () =>
      page('<title>제목 태그 이름</title>'),
    );
    const { adapter } = setup({ http });
    const result = await adapter.analyze([mapLink]);
    expect(result.store.name).toBe('제목 태그 이름');
    // 설명은 og:description에서만 읽는다.
    expect(result.linkSummaries).toEqual([]);
  });

  it.each([
    ['NAVER_MAP', '한그릇 라멘 : 네이버 지도', '한그릇 라멘'],
    ['CATCHTABLE', '한그릇 라멘 - 캐치테이블', '한그릇 라멘'],
    [
      'INSTAGRAM',
      '한그릇 라멘 (@hangeureut) • Instagram 사진 및 동영상',
      '한그릇 라멘',
    ],
  ] as const)(
    'strips the service suffix from a %s title',
    async (kind, title, expected) => {
      const url = kind === 'INSTAGRAM' ? INSTAGRAM_URL : MAP_URL;
      const http = new FakeHttpFetch().on('GET', url, () => og(title, '설명'));
      const { adapter } = setup({ http });
      const result = await adapter.analyze([{ kind, url }]);
      expect(result.store.name).toBe(expected);
    },
  );

  it('does not use a bare service name or an over-long title as the store name', async () => {
    const http = new FakeHttpFetch()
      .on('GET', MAP_URL, () => og('네이버 지도', '설명 하나'))
      .on('GET', INSTAGRAM_URL, () => og('가'.repeat(31), '설명 둘'));
    const { adapter } = setup({ http });
    const result = await adapter.analyze([mapLink, instagramLink]);
    expect(result.store.name).toBeNull();
    expect(result.linkSummaries).toHaveLength(2);
  });

  it('prefers the map name and never takes the name from a review post', async () => {
    const http = new FakeHttpFetch()
      .on('GET', 'https://blog.naver.com/a/1', () => og('후기 글 제목', '후기'))
      .on('GET', INSTAGRAM_URL, () => og('인스타 이름', '피드'))
      .on('GET', MAP_URL, () => og('지도 이름', '지도'));
    const adapter = new LinkPreviewStoreLinkAdapter({
      http: http.fetch,
      resolveHost: resolver().resolveHost,
      allowedHosts: new Set([
        ...DEFAULT_STORE_LINK_ALLOWED_HOSTS,
        'blog.naver.com',
      ]),
    });

    const result = await adapter.analyze([
      { kind: 'REVIEW_POST', url: 'https://blog.naver.com/a/1' },
      instagramLink,
      mapLink,
    ]);

    expect(result.store.name).toBe('지도 이름');
    expect(result.linkSummaries.map((s) => s.kind)).toEqual([
      'REVIEW_POST',
      'INSTAGRAM',
      'NAVER_MAP',
    ]);
  });

  it('still analyzes when only some links can be read', async () => {
    const http = new FakeHttpFetch()
      .on('GET', MAP_URL, () => og('한그릇 라멘', '설명'))
      .on('GET', INSTAGRAM_URL, () => new Response('', { status: 404 }));
    const { adapter } = setup({ http });
    const result = await adapter.analyze([mapLink, instagramLink]);
    expect(result.store.name).toBe('한그릇 라멘');
    expect(result.linkSummaries).toEqual([
      { kind: 'NAVER_MAP', summary: '설명' },
    ]);
  });

  it('caps a long description', async () => {
    const http = new FakeHttpFetch().on('GET', MAP_URL, () =>
      og('가게', '긴'.repeat(300)),
    );
    const { adapter } = setup({ http });
    const result = await adapter.analyze([mapLink]);
    expect(result.linkSummaries[0].summary).toHaveLength(100);
    expect(result.linkSummaries[0].summary.endsWith('…')).toBe(true);
  });

  it.each([
    ['a non-2xx status', () => new Response('x', { status: 500 })],
    [
      'a non-html content type',
      () =>
        new Response('{"a":1}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    ],
    ['a page without the fields', () => page('<meta charset="utf-8">')],
  ])('throws StoreLinkAnalysisError for %s', async (_label, reply) => {
    const http = new FakeHttpFetch().on('GET', MAP_URL, reply);
    const { adapter } = setup({ http });
    await expect(adapter.analyze([mapLink])).rejects.toBeInstanceOf(
      StoreLinkAnalysisError,
    );
  });

  it('sends no cookies or credentials and does not auto-follow redirects', async () => {
    const calls: RequestInit[] = [];
    const adapter = new LinkPreviewStoreLinkAdapter({
      http: (_url, init) => {
        calls.push(init ?? {});
        return Promise.resolve(og('가게', '설명'));
      },
      resolveHost: resolver().resolveHost,
    });
    await adapter.analyze([mapLink]);
    expect(calls[0]).toMatchObject({
      method: 'GET',
      redirect: 'manual',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  });

  it('returns no cover photo until photo use is confirmed', async () => {
    const http = new FakeHttpFetch()
      .on('GET', MAP_URL, () =>
        page(
          '<meta property="og:title" content="가게">' +
            '<meta property="og:image" content="https://ldb-phinf.pstatic.net/cover.jpg">',
        ),
      )
      .on('GET', 'https://ldb-phinf.pstatic.net/', () => {
        throw new Error('사진을 받으면 안 돼요');
      });
    const { adapter } = setup({ http });

    const result = await adapter.analyze([mapLink]);

    expect(result.coverPhoto).toBeNull();
    // 사진 주소로는 요청하지 않는다.
    expect(http.requests.map((r) => r.url)).toEqual([MAP_URL]);
  });

  it('does not put page addresses in the failure log', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn');
    const { adapter } = setup();
    await expect(
      adapter.analyze([
        { kind: 'NAVER_MAP', url: 'https://evil.example/secret-place-id' },
      ]),
    ).rejects.toBeInstanceOf(StoreLinkAnalysisError);
    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('host_not_allowed');
    expect(logged).not.toContain('secret-place-id');
    expect(logged).not.toContain('evil.example');
  });
});

describe('LinkPreviewStoreLinkAdapter port contract', () => {
  storeLinkContract(() => {
    const http = new FakeHttpFetch()
      .on('GET', MAP_URL, () => og('한그릇 라멘', '메뉴와 후기를 찾았어요'))
      .on('GET', INSTAGRAM_URL, () => og('한그릇 라멘', '게시물 9개'));
    const { adapter } = setup({ http });
    return Promise.resolve({
      port: adapter,
      readableLinks: () => Promise.resolve([mapLink, instagramLink]),
      // 서비스가 오류로 답하는 링크
      unreadableLinks: () => {
        http.on(
          'GET',
          'https://app.catchtable.co.kr/broken',
          () => new Response('x', { status: 503 }),
        );
        return Promise.resolve<SourceLinkInput[]>([
          { kind: 'CATCHTABLE', url: 'https://app.catchtable.co.kr/broken' },
        ]);
      },
    });
  });
});
