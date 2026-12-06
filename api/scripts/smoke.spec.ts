import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { parseSmokeArgs, runSmoke, runSmokeCli } from './smoke';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

// 로컬(127.0.0.1)에서만 듣는 가짜 서버. 바깥 네트워크로는 나가지 않는다.
async function listen(
  handler: Handler,
): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

// 운영 모양의 서버: /health·/config는 200, /docs는 없는 경로(404), x-powered-by 없음, 요청 ID 있음.
function goodApp(overrides: Partial<Record<string, Handler>> = {}): Handler {
  return (req, res) => {
    const path = (req.url ?? '').split('?')[0];
    const custom = overrides[path];
    if (custom) return custom(req, res);
    res.setHeader('X-Request-Id', 'req-test');
    if (path === '/health' || path === '/config') {
      res.setHeader('Content-Type', 'application/json');
      res.end('{}');
      return;
    }
    res.statusCode = 404;
    res.end('{}');
  };
}

const servers: { close: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.close()));
});
async function start(handler: Handler) {
  const s = await listen(handler);
  servers.push(s);
  return s;
}

describe('runSmoke', () => {
  it('passes against a server that behaves like production', async () => {
    const app = await start(goodApp());
    const result = await runSmoke({ base: app.url });
    expect(result.ok).toBe(true);
    expect(result.checks.filter((c) => !c.ok)).toEqual([]);
    expect(result.checks.map((c) => c.name)).toEqual([
      'GET /health 200',
      'GET /config 200',
      'GET /docs 404',
      'no x-powered-by header',
      'X-Request-Id header present',
      'GET /me 200 with a test number',
    ]);
  });

  it('fails when /docs answers 200', async () => {
    const app = await start(
      goodApp({
        '/docs': (_req, res) => {
          res.setHeader('X-Request-Id', 'req-test');
          res.end('<html>swagger</html>');
        },
      }),
    );
    const result = await runSmoke({ base: app.url });
    expect(result.ok).toBe(false);
    const failed = result.checks.filter((c) => !c.ok).map((c) => c.name);
    expect(failed).toEqual(['GET /docs 404']);
  });

  it('does not follow redirects, so a /docs redirect is not mistaken for a 404', async () => {
    const app = await start(
      goodApp({
        '/docs': (_req, res) => {
          res.statusCode = 302;
          res.setHeader('Location', '/docs/');
          res.end();
        },
      }),
    );
    const result = await runSmoke({ base: app.url });
    expect(result.checks.find((c) => c.name === 'GET /docs 404')?.ok).toBe(
      false,
    );
  });

  it('fails when the x-powered-by header is exposed', async () => {
    const app = await start((req, res) => {
      res.setHeader('X-Powered-By', 'Express');
      goodApp()(req, res);
    });
    const result = await runSmoke({ base: app.url });
    expect(result.ok).toBe(false);
    expect(result.checks.filter((c) => !c.ok).map((c) => c.name)).toEqual([
      'no x-powered-by header',
    ]);
  });

  it('fails when the request id header is missing', async () => {
    const app = await start((req, res) => {
      const original = res.setHeader.bind(res);
      res.setHeader = (name, value) =>
        name.toLowerCase() === 'x-request-id' ? res : original(name, value);
      goodApp()(req, res);
    });
    const result = await runSmoke({ base: app.url });
    expect(result.ok).toBe(false);
    expect(result.checks.filter((c) => !c.ok).map((c) => c.name)).toEqual([
      'X-Request-Id header present',
    ]);
  });

  it('fails without throwing when the server is unreachable', async () => {
    const app = await start(goodApp());
    const url = app.url;
    await app.close();
    servers.length = 0;
    const result = await runSmoke({ base: url, timeoutMs: 2_000 });
    expect(result.ok).toBe(false);
    expect(result.checks.some((c) => !c.ok)).toBe(true);
  });

  it('marks the /me check as skipped (not failed) when no test number is configured', async () => {
    const app = await start(goodApp());
    const result = await runSmoke({ base: app.url });
    const me = result.checks.find((c) => c.name.startsWith('GET /me'));
    expect(me).toMatchObject({ ok: true, skipped: true });
  });

  describe('GET /me with a Supabase test number', () => {
    const TOKEN = 'secret-access-token-value';
    const PHONE = '+821000000001';
    const OTP = '123456';

    // Supabase Auth 흉내: otp로 번호를 받고 verify로 토큰을 돌려준다.
    function supabaseFake(seen: string[]): Handler {
      return (req, res) => {
        const path = (req.url ?? '').split('?')[0];
        let body = '';
        req.on('data', (chunk: Buffer) => (body += chunk.toString()));
        req.on('end', () => {
          seen.push(
            `${req.method} ${path} apikey=${String(req.headers['apikey'])}`,
          );
          res.setHeader('Content-Type', 'application/json');
          if (path === '/auth/v1/otp') return void res.end('{}');
          if (path === '/auth/v1/verify') {
            const parsed = JSON.parse(body) as { token?: string };
            if (parsed.token !== OTP) {
              res.statusCode = 403;
              return void res.end('{"error_code":"otp_expired"}');
            }
            return void res.end(JSON.stringify({ access_token: TOKEN }));
          }
          res.statusCode = 404;
          res.end('{}');
        });
      };
    }

    it('gets a token with the fixed OTP and calls /me with it', async () => {
      const seen: string[] = [];
      const supabase = await start(supabaseFake(seen));
      const app = await start(
        goodApp({
          '/me': (req, res) => {
            res.setHeader('X-Request-Id', 'req-test');
            res.statusCode =
              req.headers.authorization === `Bearer ${TOKEN}` ? 200 : 401;
            res.end('{}');
          },
        }),
      );
      const result = await runSmoke({
        base: app.url,
        me: {
          supabaseUrl: supabase.url,
          publishableKey: 'sb_publishable_test',
          phone: PHONE,
          otp: OTP,
        },
      });
      expect(result.ok).toBe(true);
      expect(result.checks.at(-1)).toMatchObject({
        name: 'GET /me 200 with a test number',
        ok: true,
      });
      expect(seen).toEqual([
        'POST /auth/v1/otp apikey=sb_publishable_test',
        'POST /auth/v1/verify apikey=sb_publishable_test',
      ]);
    });

    it('fails when /me does not answer 200', async () => {
      const supabase = await start(supabaseFake([]));
      const app = await start(
        goodApp({
          '/me': (_req, res) => {
            res.statusCode = 401;
            res.end('{}');
          },
        }),
      );
      const result = await runSmoke({
        base: app.url,
        me: {
          supabaseUrl: supabase.url,
          publishableKey: 'k',
          phone: PHONE,
          otp: OTP,
        },
      });
      expect(result.ok).toBe(false);
    });

    it('never prints the token, the phone number or the OTP', async () => {
      const supabase = await start(supabaseFake([]));
      const app = await start(
        goodApp({
          '/me': (_req, res) => {
            res.end('{}');
          },
        }),
      );
      const lines: string[] = [];
      const code = await runSmokeCli(
        ['--base', app.url],
        {
          SMOKE_SUPABASE_URL: supabase.url,
          SMOKE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
          SMOKE_TEST_PHONE: PHONE,
          SMOKE_TEST_OTP: OTP,
        },
        (line) => lines.push(line),
      );
      expect(code).toBe(0);
      const output = lines.join('\n');
      expect(output).not.toContain(TOKEN);
      expect(output).not.toContain(PHONE);
      expect(output).not.toContain(OTP);
      expect(output).not.toContain('sb_publishable_test');
    });

    it('does not print the token when the OTP is wrong either', async () => {
      const supabase = await start(supabaseFake([]));
      const app = await start(goodApp());
      const lines: string[] = [];
      const code = await runSmokeCli(
        ['--base', app.url],
        {
          SMOKE_SUPABASE_URL: supabase.url,
          SMOKE_SUPABASE_PUBLISHABLE_KEY: 'k',
          SMOKE_TEST_PHONE: PHONE,
          SMOKE_TEST_OTP: '000000',
        },
        (line) => lines.push(line),
      );
      expect(code).toBe(1);
      expect(lines.join('\n')).not.toContain('000000');
    });
  });
});

describe('runSmokeCli', () => {
  it('exits 1 and names the failed check when /docs answers 200', async () => {
    const app = await start(
      goodApp({
        '/docs': (_req, res) => {
          res.setHeader('X-Request-Id', 'req-test');
          res.end('swagger');
        },
      }),
    );
    const lines: string[] = [];
    const code = await runSmokeCli(['--base', app.url], {}, (l) =>
      lines.push(l),
    );
    expect(code).toBe(1);
    expect(
      lines.some((l) => l.includes('GET /docs 404') && l.startsWith('실패')),
    ).toBe(true);
  });

  it('exits 0 against a healthy server and says the /me check was skipped', async () => {
    const app = await start(goodApp());
    const lines: string[] = [];
    const code = await runSmokeCli(['--base', app.url], {}, (l) =>
      lines.push(l),
    );
    expect(code).toBe(0);
    expect(
      lines.some((l) => l.startsWith('건너뜀') && l.includes('GET /me')),
    ).toBe(true);
  });
});

describe('parseSmokeArgs', () => {
  it('reads --base in both "--base url" and "--base=url" forms and trims a trailing slash', () => {
    for (const argv of [
      ['--base', 'https://staging-api.example.com/'],
      ['--base=https://staging-api.example.com/'],
    ]) {
      expect(parseSmokeArgs(argv, {})).toEqual({
        ok: true,
        options: { base: 'https://staging-api.example.com' },
      });
    }
  });

  it('rejects a missing or non-http(s) base', () => {
    expect(parseSmokeArgs([], {}).ok).toBe(false);
    expect(parseSmokeArgs(['--base', 'not a url'], {}).ok).toBe(false);
    expect(parseSmokeArgs(['--base', 'ftp://example.com'], {}).ok).toBe(false);
  });

  it('rejects a partial /me configuration instead of silently skipping it', () => {
    const result = parseSmokeArgs(['--base', 'http://127.0.0.1:1'], {
      SMOKE_TEST_PHONE: '+821000000001',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('SMOKE_SUPABASE_URL');
      expect(result.error).not.toContain('+821000000001');
    }
  });

  it('rejects a malformed phone or OTP without echoing the value', () => {
    const base = {
      SMOKE_SUPABASE_URL: 'https://example.supabase.co',
      SMOKE_SUPABASE_PUBLISHABLE_KEY: 'k',
    };
    const badPhone = parseSmokeArgs(['--base', 'http://127.0.0.1:1'], {
      ...base,
      SMOKE_TEST_PHONE: '01000000001',
      SMOKE_TEST_OTP: '123456',
    });
    expect(badPhone.ok).toBe(false);
    if (!badPhone.ok) expect(badPhone.error).not.toContain('01000000001');
    const badOtp = parseSmokeArgs(['--base', 'http://127.0.0.1:1'], {
      ...base,
      SMOKE_TEST_PHONE: '+821000000001',
      SMOKE_TEST_OTP: '12',
    });
    expect(badOtp.ok).toBe(false);
  });

  it('treats empty strings like unset variables', () => {
    expect(
      parseSmokeArgs(['--base', 'http://127.0.0.1:1'], {
        SMOKE_SUPABASE_URL: '',
        SMOKE_TEST_PHONE: '',
      }).ok,
    ).toBe(true);
  });
});
