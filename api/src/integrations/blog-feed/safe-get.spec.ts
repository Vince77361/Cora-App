import { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import type { LookupAddress } from 'node:dns';
import type { RequestOptions } from 'node:https';
import { PassThrough } from 'node:stream';
import {
  LookupAllFn,
  RequestFn,
  safeGet,
  SafeGetError,
  SafeGetOptions,
} from './safe-get';

const HOST = 'rss.example-allowed.test';
const URL_OK = new URL(`https://${HOST}/secret-blog-id.xml`);

function opts(overrides: Partial<SafeGetOptions> = {}): SafeGetOptions {
  return {
    allowedHosts: new Set([HOST]),
    maxBytes: 1_000,
    timeoutMs: 1_000,
    accept: 'application/rss+xml',
    ...overrides,
  };
}

// 손으로 쓴 가짜 응답. 실제 IncomingMessage처럼 읽기 스트림이고 상태·헤더를 가진다.
class FakeResponse extends PassThrough {
  constructor(
    readonly statusCode: number,
    readonly headers: Record<string, string> = {},
  ) {
    super();
  }
}

// 손으로 쓴 가짜 요청. end()가 불리면 Node처럼 옵션의 lookup으로 이름을 확인한 뒤에만 "연결"한다.
class FakeRequest extends EventEmitter {
  destroyed = false;
  onEnd: () => void = () => undefined;
  end(): void {
    this.onEnd();
  }
  destroy(err?: Error): void {
    this.destroyed = true;
    if (err) this.emit('error', err);
  }
}

type Call = {
  options: RequestOptions;
  req: FakeRequest;
  connectedTo: string | null;
};

// 가짜 전송. lookupShape로 Node가 사용자 lookup을 부르는 두 모양(all: true / 단일 주소)을 흉내 낸다.
class FakeTransport {
  calls: Call[] = [];
  lookupShape: 'all' | 'single' = 'all';
  // 연결된 뒤 응답을 넘긴다. 아무것도 넘기지 않으면 응답이 오지 않는 느린 서버다.
  respond: (deliver: (res: FakeResponse) => void) => void = (deliver) => {
    const res = new FakeResponse(200, { 'content-type': 'application/xml' });
    deliver(res);
    res.end('<rss/>');
  };

  requestFn: RequestFn = (options, callback) => {
    const req = new FakeRequest();
    const call: Call = { options, req, connectedTo: null };
    this.calls.push(call);
    req.onEnd = () => {
      const lookup = options.lookup;
      if (!lookup) throw new Error('lookup option missing');
      const lookupOptions = this.lookupShape === 'all' ? { all: true } : {};
      setImmediate(() =>
        lookup(String(options.hostname), lookupOptions, (err, address) => {
          if (err) {
            req.emit('error', err);
            return;
          }
          call.connectedTo = Array.isArray(address)
            ? address[0].address
            : address;
          this.respond((res) => callback(res as unknown as IncomingMessage));
        }),
      );
    };
    return req;
  };
}

function fakeLookup(addresses: LookupAddress[]): LookupAllFn {
  return (_hostname, _options, callback) =>
    setImmediate(() => callback(null, addresses));
}

const PUBLIC_V4: LookupAddress = { address: '223.130.200.107', family: 4 };

async function caught(p: Promise<unknown>): Promise<SafeGetError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof SafeGetError) return e;
    throw e;
  }
  throw new Error('expected SafeGetError');
}

describe('safeGet', () => {
  let transport: FakeTransport;
  let deps: { requestFn: RequestFn; lookupFn: LookupAllFn };

  beforeEach(() => {
    transport = new FakeTransport();
    deps = {
      requestFn: transport.requestFn,
      lookupFn: fakeLookup([PUBLIC_V4]),
    };
  });

  it('returns the status content type and body of an allowed public host', async () => {
    const result = await safeGet(URL_OK, opts(), deps);
    expect(result.status).toBe(200);
    expect(result.contentType).toBe('application/xml');
    expect(result.body.toString('utf8')).toBe('<rss/>');
    expect(transport.calls[0].connectedTo).toBe(PUBLIC_V4.address);
    expect(transport.calls[0].options).toMatchObject({
      method: 'GET',
      hostname: HOST,
      port: 443,
      path: '/secret-blog-id.xml',
    });
  });

  it('refuses a host that is not in the allowed set', async () => {
    for (const url of [
      'https://evil.test/x',
      `https://sub.${HOST}/x`,
      `https://${HOST}.evil.test/x`,
      'https://169.254.169.254/latest/meta-data',
    ]) {
      const err = await caught(safeGet(new URL(url), opts(), deps));
      expect(err.kind).toBe('host_not_allowed');
    }
    expect(transport.calls).toHaveLength(0);
  });

  it('refuses http and non-default ports', async () => {
    for (const url of [
      `http://${HOST}/x`,
      `https://${HOST}:8443/x`,
      `https://${HOST}:80/x`,
    ]) {
      const err = await caught(safeGet(new URL(url), opts(), deps));
      expect(err.kind).toBe('host_not_allowed');
    }
    expect(transport.calls).toHaveLength(0);
    // 기본 포트를 적은 주소는 URL이 포트를 지우므로 허용된다.
    await expect(
      safeGet(new URL(`https://${HOST}:443/x`), opts(), deps),
    ).resolves.toMatchObject({ status: 200 });
  });

  it('refuses urls with credentials', async () => {
    for (const url of [
      `https://user:pass@${HOST}/x`,
      `https://user@${HOST}/x`,
      `https://:pass@${HOST}/x`,
    ]) {
      const err = await caught(safeGet(new URL(url), opts(), deps));
      expect(err.kind).toBe('host_not_allowed');
    }
    expect(transport.calls).toHaveLength(0);
  });

  it('refuses to connect when dns resolves to a private address', async () => {
    for (const shape of ['all', 'single'] as const) {
      for (const address of [
        { address: '169.254.169.254', family: 4 },
        { address: '127.0.0.1', family: 4 },
        { address: '::1', family: 6 },
        { address: '::ffff:10.0.0.1', family: 6 },
      ]) {
        transport = new FakeTransport();
        transport.lookupShape = shape;
        const err = await caught(
          safeGet(URL_OK, opts(), {
            requestFn: transport.requestFn,
            lookupFn: fakeLookup([address]),
          }),
        );
        expect(err.kind).toBe('not_public_ip');
        expect(transport.calls[0].connectedTo).toBeNull();
      }
    }
  });

  it('refuses when any resolved address is private', async () => {
    for (const shape of ['all', 'single'] as const) {
      transport = new FakeTransport();
      transport.lookupShape = shape;
      const err = await caught(
        safeGet(URL_OK, opts(), {
          requestFn: transport.requestFn,
          // 첫 주소가 공용이어도 하나라도 사설이면 끊는다(리바인딩 대비).
          lookupFn: fakeLookup([PUBLIC_V4, { address: '10.0.0.5', family: 4 }]),
        }),
      );
      expect(err.kind).toBe('not_public_ip');
      expect(transport.calls[0].connectedTo).toBeNull();
    }
    // Node가 단일 주소 모양으로 불러도, 이름 확인은 늘 모든 주소를 달라고 한다.
    transport = new FakeTransport();
    transport.lookupShape = 'single';
    const asked: unknown[] = [];
    await safeGet(URL_OK, opts(), {
      requestFn: transport.requestFn,
      lookupFn: (hostname, options, callback) => {
        asked.push(options);
        fakeLookup([PUBLIC_V4])(hostname, options, callback);
      },
    });
    expect(asked).toEqual([expect.objectContaining({ all: true })]);
    // 이름 확인 결과가 비어도 연결하지 않는다.
    transport = new FakeTransport();
    const empty = await caught(
      safeGet(URL_OK, opts(), {
        requestFn: transport.requestFn,
        lookupFn: fakeLookup([]),
      }),
    );
    expect(empty.kind).toBe('not_public_ip');
  });

  it('does not follow redirects', async () => {
    for (const status of [301, 302, 303, 307, 308]) {
      transport.respond = (deliver) => {
        const res = new FakeResponse(status, {
          location: 'https://169.254.169.254/latest/meta-data',
        });
        deliver(res);
        res.end();
      };
      const err = await caught(safeGet(URL_OK, opts(), deps));
      expect(err.kind).toBe('redirect');
    }
    expect(transport.calls).toHaveLength(5);
  });

  it('stops reading once the body exceeds the limit even without content-length', async () => {
    let res: FakeResponse | undefined;
    transport.respond = (deliver) => {
      res = new FakeResponse(200);
      deliver(res);
      res.write(Buffer.alloc(600));
      res.write(Buffer.alloc(600));
      // 끝을 알리지 않는다. 한도를 넘는 순간 스스로 끊어야 한다.
    };
    const err = await caught(safeGet(URL_OK, opts({ maxBytes: 1_000 }), deps));
    expect(err.kind).toBe('too_large');
    expect(res?.destroyed).toBe(true);
    expect(transport.calls[0].req.destroyed).toBe(true);

    // 헤더가 한도보다 크다고 하면 읽기 전에 끊는다.
    transport.respond = (deliver) => {
      const big = new FakeResponse(200, { 'content-length': '5000' });
      deliver(big);
    };
    const declared = await caught(
      safeGet(URL_OK, opts({ maxBytes: 1_000 }), deps),
    );
    expect(declared.kind).toBe('too_large');

    // 한도와 같은 크기는 받는다.
    transport.respond = (deliver) => {
      const ok = new FakeResponse(200);
      deliver(ok);
      ok.end(Buffer.alloc(1_000));
    };
    const exact = await safeGet(URL_OK, opts({ maxBytes: 1_000 }), deps);
    expect(exact.body.length).toBe(1_000);
  });

  it('times out a slow response', async () => {
    // 응답 머리가 오지 않는 서버.
    transport.respond = () => undefined;
    const err = await caught(safeGet(URL_OK, opts({ timeoutMs: 20 }), deps));
    expect(err.kind).toBe('timeout');
    expect(transport.calls[0].req.destroyed).toBe(true);

    // 머리는 왔지만 본문이 끝나지 않는 서버.
    transport.respond = (deliver) => {
      const res = new FakeResponse(200);
      deliver(res);
      res.write('<rss>');
    };
    const slowBody = await caught(
      safeGet(URL_OK, opts({ timeoutMs: 20 }), deps),
    );
    expect(slowBody.kind).toBe('timeout');
  });

  it('does not put the url in error messages', async () => {
    const secretUrl = new URL(`https://${HOST}/secret-blog-id.xml?q=abc`);
    const errors: SafeGetError[] = [];
    errors.push(
      await caught(
        safeGet(
          new URL('https://evil-host.test/secret-blog-id.xml'),
          opts(),
          deps,
        ),
      ),
    );
    errors.push(
      await caught(
        safeGet(secretUrl, opts(), {
          requestFn: transport.requestFn,
          lookupFn: fakeLookup([{ address: '10.0.0.1', family: 4 }]),
        }),
      ),
    );
    // 이름 확인 오류의 원래 메시지에는 호스트가 들어 있다. 그 메시지를 넘기지 않아야 한다.
    errors.push(
      await caught(
        safeGet(secretUrl, opts(), {
          requestFn: transport.requestFn,
          lookupFn: (hostname, _o, callback) =>
            setImmediate(() =>
              callback(
                Object.assign(new Error(`getaddrinfo ENOTFOUND ${hostname}`), {
                  code: 'ENOTFOUND',
                }),
                [],
              ),
            ),
        }),
      ),
    );
    transport.respond = (deliver) => {
      const res = new FakeResponse(302, { location: secretUrl.href });
      deliver(res);
      res.end();
    };
    errors.push(await caught(safeGet(secretUrl, opts(), deps)));
    transport.respond = () => undefined;
    errors.push(
      await caught(safeGet(secretUrl, opts({ timeoutMs: 10 }), deps)),
    );

    expect(errors.map((e) => e.kind)).toEqual([
      'host_not_allowed',
      'not_public_ip',
      'network',
      'redirect',
      'timeout',
    ]);
    for (const e of errors) {
      for (const leak of [HOST, 'evil-host', 'secret-blog-id', 'q=abc']) {
        expect(e.message).not.toContain(leak);
        expect(String(e.stack)).not.toContain(leak);
      }
    }
  });

  it('sends no cookie or referer header', async () => {
    await safeGet(URL_OK, opts({ accept: 'application/rss+xml' }), deps);
    const headers = Object.fromEntries(
      Object.entries(transport.calls[0].options.headers ?? {}).map(([k, v]) => [
        k.toLowerCase(),
        v,
      ]),
    );
    expect(headers).not.toHaveProperty('cookie');
    expect(headers).not.toHaveProperty('referer');
    expect(headers).not.toHaveProperty('authorization');
    expect(headers['user-agent']).toBe('Cora/1.0');
    expect(headers['accept']).toBe('application/rss+xml');
    // 연결을 다른 요청과 나눠 쓰지 않는다(전역 에이전트의 프록시·소켓 재사용을 타지 않게).
    expect(transport.calls[0].options.agent).toBe(false);
  });
});
