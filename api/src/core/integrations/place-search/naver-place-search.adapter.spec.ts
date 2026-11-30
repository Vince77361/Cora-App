import { Logger } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { FakeClock } from '../../../../test/support/fake-clock';
import { NaverPlaceSearchAdapter } from './naver-place-search.adapter';
import { PlaceSearchError } from './place-search.port';

const CLIENT_ID = 'test-client-id-AAAA';
const CLIENT_SECRET = 'test-client-secret-BBBB';
const SECRET_QUERY = '비밀가게이름';

function item(n: number): Record<string, string> {
  return {
    title: `<b>한그릇</b> 라멘 ${n}호점`,
    link: '',
    category: '음식점>라멘',
    description: '',
    telephone: '',
    address: `서울특별시 성동구 성수동2가 ${n}`,
    roadAddress: `서울특별시 성동구 성수이로 ${n}`,
    mapx: '1270557000',
    mapy: '375446000',
  };
}

type Call = { url: string; init: RequestInit | undefined };

// 손으로 쓴 가짜 fetch. 받은 요청을 기록하고, 정해 둔 응답이나 오류를 돌려준다.
class FakeFetch {
  calls: Call[] = [];
  next: () => Promise<Response> = () =>
    Promise.resolve(jsonResponse({ items: [item(1)] }));

  fn = (input: string, init?: RequestInit) => {
    this.calls.push({ url: input, init });
    return this.next();
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeAdapter(
  fetcher: FakeFetch,
  overrides: Partial<{
    api: 'openapi' | 'apihub';
    clock: FakeClock;
    dailyBudget: number;
    clientId: string;
    clientSecret: string;
  }> = {},
) {
  return new NaverPlaceSearchAdapter({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    api: 'openapi',
    fetchFn: fetcher.fn,
    clock: new FakeClock(),
    ...overrides,
  });
}

function headerOf(call: Call, name: string): string | undefined {
  return (call.init?.headers as Record<string, string> | undefined)?.[name];
}

describe('NaverPlaceSearchAdapter', () => {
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

  it('sends the query with the openapi headers and parses items', async () => {
    const f = new FakeFetch();
    f.next = () => Promise.resolve(jsonResponse({ items: [item(1), item(2)] }));
    const result = await makeAdapter(f).search('한그릇 라멘');

    expect(f.calls).toHaveLength(1);
    const url = new URL(f.calls[0].url);
    expect(url.origin + url.pathname).toBe(
      'https://openapi.naver.com/v1/search/local.json',
    );
    expect(url.searchParams.get('query')).toBe('한그릇 라멘');
    expect(url.searchParams.get('display')).toBe('5');
    expect(url.searchParams.get('start')).toBe('1');
    expect(url.searchParams.get('sort')).toBe('random');
    expect(f.calls[0].init?.method).toBe('GET');
    expect(headerOf(f.calls[0], 'X-Naver-Client-Id')).toBe(CLIENT_ID);
    expect(headerOf(f.calls[0], 'X-Naver-Client-Secret')).toBe(CLIENT_SECRET);
    // 키는 헤더로만 간다. 주소에 들어가면 접근 로그에 남는다.
    expect(f.calls[0].url).not.toContain(CLIENT_ID);
    expect(f.calls[0].url).not.toContain(CLIENT_SECRET);
    expect(f.calls[0].init?.signal).toBeInstanceOf(AbortSignal);
    // 리다이렉트를 따라가면 키 헤더가 다른 주소로 갈 수 있어 막아 둔다.
    expect(f.calls[0].init?.redirect).toBe('error');

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      name: '한그릇 라멘 1호점',
      category: '라멘',
      industry: 'FOOD_CAFE',
      address: '서울특별시 성동구 성수이로 1',
      regionSido: '서울특별시',
      regionSigungu: '성동구',
    });
    expect(result[0].placeKey).toMatch(/^[0-9a-f]{32}$/);
    expect(result[0].latitude).toBeCloseTo(37.5446, 4);
    expect(result[0].longitude).toBeCloseTo(127.0557, 4);
  });

  it('prefixes the area to the query', async () => {
    const f = new FakeFetch();
    await makeAdapter(f).search('한그릇 라멘', '성수동');
    expect(new URL(f.calls[0].url).searchParams.get('query')).toBe(
      '성수동 한그릇 라멘',
    );
  });

  it('uses the apihub url and header names when configured', async () => {
    const f = new FakeFetch();
    await makeAdapter(f, { api: 'apihub' }).search('한그릇 라멘');
    const url = new URL(f.calls[0].url);
    expect(url.origin + url.pathname).toBe(
      'https://naverapihub.apigw.ntruss.com/search/v1/local',
    );
    expect(headerOf(f.calls[0], 'X-NCP-APIGW-API-KEY-ID')).toBe(CLIENT_ID);
    expect(headerOf(f.calls[0], 'X-NCP-APIGW-API-KEY')).toBe(CLIENT_SECRET);
    expect(headerOf(f.calls[0], 'X-Naver-Client-Id')).toBeUndefined();
  });

  it('returns an empty list when items is empty', async () => {
    const f = new FakeFetch();
    f.next = () => Promise.resolve(jsonResponse({ items: [] }));
    await expect(makeAdapter(f).search('없는가게')).resolves.toEqual([]);
  });

  it('maps a non-2xx response to PlaceSearchError without leaking the key or body', async () => {
    const f = new FakeFetch();
    f.next = () =>
      Promise.resolve(
        jsonResponse(
          {
            errorMessage: `Invalid key ${CLIENT_SECRET} for ${SECRET_QUERY}`,
            errorCode: 'SE01',
          },
          401,
        ),
      );
    const err = await makeAdapter(f)
      .search(SECRET_QUERY, '성수동')
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(PlaceSearchError);
    const message = (err as Error).message;
    for (const secret of [CLIENT_ID, CLIENT_SECRET, SECRET_QUERY, '성수동']) {
      expect(message).not.toContain(secret);
      expect(loggedText()).not.toContain(secret);
    }
    expect(loggedText()).not.toContain('Invalid key');
    // 원인은 상태 코드와 분류만 남긴다.
    expect(warn).toHaveBeenCalled();
    expect(loggedText()).toContain('401');
  });

  it('maps a network failure to PlaceSearchError without leaking the cause', async () => {
    const f = new FakeFetch();
    f.next = () =>
      Promise.reject(new Error(`connect ECONNREFUSED ${SECRET_QUERY}`));
    const err = await makeAdapter(f)
      .search(SECRET_QUERY)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlaceSearchError);
    expect((err as Error).message).not.toContain(SECRET_QUERY);
    expect(loggedText()).not.toContain(SECRET_QUERY);
  });

  it('maps a timeout to PlaceSearchError', async () => {
    const f = new FakeFetch();
    f.next = () => {
      const e = new Error('The operation was aborted due to timeout');
      e.name = 'TimeoutError';
      return Promise.reject(e);
    };
    const err = await makeAdapter(f)
      .search('한그릇')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlaceSearchError);
    expect(loggedText()).toContain('timeout');
  });

  it('maps a timeout while reading the body to PlaceSearchError', async () => {
    const f = new FakeFetch();
    f.next = () => {
      // 헤더는 왔는데 본문을 읽는 도중 시간 제한으로 끊기는 응답.
      let sent = false;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (!sent) {
            sent = true;
            controller.enqueue(new TextEncoder().encode('{"items":'));
            return;
          }
          const e = new Error('timeout');
          e.name = 'TimeoutError';
          controller.error(e);
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    };
    const err = await makeAdapter(f)
      .search('한그릇')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlaceSearchError);
    expect(loggedText()).toContain('timeout');
  });

  it.each([
    ['an object without items', { total: 0 }],
    ['items as an object', { items: { a: 1 } }],
    ['items as a string', { items: 'nope' }],
    ['a bare array', [item(1)]],
    ['null', null],
  ])('rejects a response that is not an items array (%s)', async (_, body) => {
    const f = new FakeFetch();
    f.next = () => Promise.resolve(jsonResponse(body));
    await expect(makeAdapter(f).search('한그릇')).rejects.toBeInstanceOf(
      PlaceSearchError,
    );
  });

  it('rejects a body that is not JSON', async () => {
    const f = new FakeFetch();
    f.next = () => Promise.resolve(new Response('<html>oops</html>'));
    await expect(makeAdapter(f).search('한그릇')).rejects.toBeInstanceOf(
      PlaceSearchError,
    );
  });

  it('drops items that cannot be mapped and keeps at most five', async () => {
    const f = new FakeFetch();
    const broken = { ...item(9), title: '', address: '', roadAddress: '' };
    f.next = () =>
      Promise.resolve(
        jsonResponse({
          items: [
            broken,
            null,
            'text',
            42,
            item(1),
            item(2),
            item(3),
            item(4),
            item(5),
            item(6),
            item(7),
          ],
        }),
      );
    const result = await makeAdapter(f).search('한그릇');
    expect(result).toHaveLength(5);
    expect(result.map((c) => c.address)).toEqual([
      '서울특별시 성동구 성수이로 1',
      '서울특별시 성동구 성수이로 2',
      '서울특별시 성동구 성수이로 3',
      '서울특별시 성동구 성수이로 4',
      '서울특별시 성동구 성수이로 5',
    ]);
  });

  it('drops duplicate place keys and still returns up to five distinct places', async () => {
    const f = new FakeFetch();
    f.next = () =>
      Promise.resolve(
        jsonResponse({
          items: [
            item(1),
            item(1),
            item(2),
            { ...item(2), title: '<b>한그릇</b>  라멘 2호점' },
            item(3),
            item(4),
            item(5),
            item(6),
          ],
        }),
      );
    const result = await makeAdapter(f).search('한그릇');
    expect(result.map((c) => c.address)).toEqual([
      '서울특별시 성동구 성수이로 1',
      '서울특별시 성동구 성수이로 2',
      '서울특별시 성동구 성수이로 3',
      '서울특별시 성동구 성수이로 4',
      '서울특별시 성동구 성수이로 5',
    ]);
    expect(new Set(result.map((c) => c.placeKey)).size).toBe(5);
  });

  it('keeps the valid items when others in the list are null or numbers', async () => {
    const f = new FakeFetch();
    f.next = () =>
      Promise.resolve(
        jsonResponse({ items: [null, 7, item(1), 'x', item(2)] }),
      );
    await expect(makeAdapter(f).search('한그릇')).resolves.toHaveLength(2);
  });

  it('rejects a response body larger than the limit', async () => {
    const f = new FakeFetch();
    // content-length 없이 실제로 큰 본문(1MB 초과)이 오는 경우도 읽다가 멈춘다.
    const big = JSON.stringify({
      items: [{ ...item(1), description: 'x'.repeat(1_100_000) }],
    });
    f.next = () => Promise.resolve(new Response(big));
    const err = await makeAdapter(f)
      .search('한그릇')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlaceSearchError);
    expect(loggedText()).toContain('body_too_large');
  });

  it('rejects a body whose content-length is over the limit without reading it', async () => {
    const f = new FakeFetch();
    f.next = () =>
      Promise.resolve(
        new Response('{"items":[]}', {
          headers: { 'content-length': '2000000' },
        }),
      );
    await expect(makeAdapter(f).search('한그릇')).rejects.toBeInstanceOf(
      PlaceSearchError,
    );
    expect(loggedText()).toContain('body_too_large');
  });

  it('stops calling naver after the daily budget and resets the next day', async () => {
    const f = new FakeFetch();
    // 한국 날짜 기준: 2026-11-11 03:00Z = 한국 12:00.
    const clock = new FakeClock(new Date('2026-11-11T03:00:00.000Z'));
    const adapter = makeAdapter(f, { clock, dailyBudget: 2 });

    await adapter.search('한그릇');
    await adapter.search('한그릇');
    const blocked = await adapter.search('한그릇').catch((e: unknown) => e);
    expect(blocked).toBeInstanceOf(AppError);
    expect((blocked as AppError).code).toBe('RATE_LIMITED');
    expect(f.calls).toHaveLength(2);

    // 같은 한국 날짜 안(자정 직전)에서는 계속 막힌다.
    clock.set(new Date('2026-11-11T14:59:00.000Z'));
    await expect(adapter.search('한그릇')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(f.calls).toHaveLength(2);

    // 한국 날짜가 바뀌면(UTC 15:00) 다시 센다.
    clock.set(new Date('2026-11-11T15:00:00.000Z'));
    await expect(adapter.search('한그릇')).resolves.toHaveLength(1);
    expect(f.calls).toHaveLength(3);
  });

  it('warns once per day when the daily budget is reached, not on every blocked call', async () => {
    const f = new FakeFetch();
    const clock = new FakeClock(new Date('2026-11-11T03:00:00.000Z'));
    const adapter = makeAdapter(f, { clock, dailyBudget: 1 });
    await adapter.search('한그릇');
    for (let i = 0; i < 5; i++) {
      await adapter.search('한그릇').catch(() => undefined);
    }
    expect(warn).toHaveBeenCalledTimes(1);

    // 다음 한국 날짜에 다시 한도에 닿으면 그날의 한 줄이 다시 남는다.
    clock.set(new Date('2026-11-11T15:00:00.000Z'));
    await adapter.search('한그릇');
    await adapter.search('한그릇').catch(() => undefined);
    await adapter.search('한그릇').catch(() => undefined);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('warns about an authentication failure (401) once per Korean day and still fails every call', async () => {
    const f = new FakeFetch();
    f.next = () => Promise.resolve(jsonResponse({ errorCode: '024' }, 401));
    const clock = new FakeClock(new Date('2026-11-11T03:00:00.000Z'));
    const adapter = makeAdapter(f, { clock });
    for (let i = 0; i < 4; i++) {
      await expect(adapter.search('한그릇')).rejects.toBeInstanceOf(
        PlaceSearchError,
      );
    }
    expect(f.calls).toHaveLength(4);
    expect(warn).toHaveBeenCalledTimes(1);
    // 키 종류(NAVER_SEARCH_API)가 틀렸을 때의 단서를 한 줄에 담는다. 키 값은 담지 않는다.
    expect(loggedText()).toContain('401');
    expect(loggedText()).toContain('NAVER_SEARCH_API');
    expect(loggedText()).not.toContain(CLIENT_SECRET);

    // 한국 날짜가 바뀌면 그날의 한 줄이 다시 남는다.
    clock.set(new Date('2026-11-11T15:00:00.000Z'));
    await adapter.search('한그릇').catch(() => undefined);
    await adapter.search('한그릇').catch(() => undefined);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('still logs other failures on every call', async () => {
    const f = new FakeFetch();
    f.next = () => Promise.resolve(jsonResponse({}, 500));
    const adapter = makeAdapter(f);
    await adapter.search('한그릇').catch(() => undefined);
    await adapter.search('한그릇').catch(() => undefined);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('warns about missing keys only once', async () => {
    const f = new FakeFetch();
    const adapter = makeAdapter(f, { clientId: '', clientSecret: '' });
    for (let i = 0; i < 3; i++) {
      await adapter.search('한그릇').catch(() => undefined);
    }
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('counts failed calls against the daily budget', async () => {
    const f = new FakeFetch();
    f.next = () => Promise.resolve(jsonResponse({}, 500));
    const adapter = makeAdapter(f, { dailyBudget: 1 });
    await expect(adapter.search('한그릇')).rejects.toBeInstanceOf(
      PlaceSearchError,
    );
    await expect(adapter.search('한그릇')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(f.calls).toHaveLength(1);
  });

  it('defaults the daily budget to 24000 calls', async () => {
    const f = new FakeFetch();
    f.next = () => Promise.resolve(jsonResponse({ items: [] }));
    const adapter = makeAdapter(f);
    // 한도 직전까지 채워 두고(내부 카운터를 직접 만지지 않고 호출로 센다) 마지막 한 번을 확인한다.
    for (let i = 0; i < 24_000; i++) await adapter.search('한그릇');
    await expect(adapter.search('한그릇')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(f.calls).toHaveLength(24_000);
  });

  it('fails without calling naver when the keys are empty', async () => {
    const f = new FakeFetch();
    const adapter = makeAdapter(f, { clientId: '', clientSecret: '' });
    await expect(adapter.search('한그릇')).rejects.toBeInstanceOf(
      PlaceSearchError,
    );
    expect(f.calls).toHaveLength(0);
  });

  it('logs only the length of the query, never the query itself', async () => {
    const f = new FakeFetch();
    f.next = () => Promise.resolve(jsonResponse({}, 429));
    await makeAdapter(f)
      .search(SECRET_QUERY, '성수동')
      .catch(() => undefined);
    expect(loggedText()).not.toContain(SECRET_QUERY);
    expect(loggedText()).not.toContain('성수동');
  });
});
