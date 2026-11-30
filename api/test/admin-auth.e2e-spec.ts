import { randomBytes } from 'node:crypto';
import { INestApplication, Logger, Type } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { sha256Hex, totpAt } from '../src/admin/admin/operator-credentials';
import { LOGIN_FAILED_MESSAGE } from '../src/admin/admin/operator-auth.service';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';

const T0 = new Date('2026-12-01T03:00:00.000Z');
const MINUTE = 60_000;
const HOST = 'admin.cora.test';
const ORIGIN = `http://${HOST}`;
const SETUP_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PASSWORD = 'correct horse battery staple';
const ADMIN_PATHS: [method: 'get' | 'post' | 'delete', path: string][] = [
  ['get', '/admin/api/me'],
  ['post', '/admin/api/session'],
  ['delete', '/admin/api/session'],
  ['post', '/admin/api/setup/start'],
  ['post', '/admin/api/setup/finish'],
];
// 시험이 만드는 키다(실제 비밀값이 아니다). 파일에 쓰지 않고 이 실행의 process.env에만 둔다.
const TEST_TOTP_KEY = randomBytes(32).toString('base64');

const stepOf = (d: Date) => Math.floor(d.getTime() / 30_000);

interface AdminApp {
  app: INestApplication;
  clock: FakeClock;
  buildDoc: (app: INestApplication) => { paths: Record<string, unknown> };
  controllers: () => Type<unknown>[];
  // 새로 불러온 레지스트리의 Logger. 앱 코드(securityLog 등)는 이 클래스를 쓰므로 로그를 가로챌 때 이것을 감싼다.
  Logger: typeof Logger;
}

// AdminModule.register는 AppModule을 불러오는 순간 process.env를 읽어 굳는다(hardening.e2e-spec의 요청 수 제한과 같은 사정).
// 그래서 값을 바꾸고 모듈 레지스트리를 비운 뒤 앱 모듈을 새로 불러와, 실제 AppModule 그대로 켜짐·꺼짐 앱을 만든다.
// 개발 .env에 어떤 관리자 값이 있어도 이 시험이 정한 값이 앞선다(@nestjs/config는 이미 있는 값을 덮지 않는다).
// TRUST_PROXY_HOPS=1로 X-Forwarded-For를 믿게 해 시험마다 다른 요청 IP를 쓴다(IP당 분당 10회 제한과 허용 목록 시험).
async function createAdminApp(env: Record<string, string>): Promise<AdminApp> {
  const before: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    before[key] = process.env[key];
    process.env[key] = value;
  }
  jest.resetModules();
  try {
    const helper = jest.requireActual<{
      createTestApp: typeof createTestApp;
    }>('./helpers/create-test-app');
    const clockModule = jest.requireActual<{
      Clock: abstract new () => unknown;
    }>('../src/core/common/clock');
    const openapi = jest.requireActual<{
      buildOpenApiDocument: AdminApp['buildDoc'];
    }>('../src/openapi');
    const core = jest.requireActual<{
      ModulesContainer: new () => Map<
        string,
        { controllers: Map<unknown, { metatype: unknown }> }
      >;
    }>('@nestjs/core');
    const common = jest.requireActual<{ Logger: typeof Logger }>(
      '@nestjs/common',
    );
    const app = await helper.createTestApp([], {
      env: { TRUST_PROXY_HOPS: 1 },
    });
    return {
      app,
      clock: app.get<FakeClock>(clockModule.Clock),
      buildDoc: openapi.buildOpenApiDocument,
      Logger: common.Logger,
      controllers: () =>
        [...app.get(core.ModulesContainer).values()].flatMap((m) =>
          [...m.controllers.values()].map((w) => w.metatype as Type<unknown>),
        ),
    };
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const ON_ENV = {
  ADMIN_WEB_ENABLED: 'on',
  ADMIN_WEB_ALLOWED_IPS: '',
  ADMIN_TOTP_KEY: TEST_TOTP_KEY,
};

// 시험 사이에 IP 통이 섞이지 않게 요청마다 새 주소를 쓴다(문서용 대역 198.51.100.0/24).
let ipSeq = 0;
const nextIp = () => `198.51.100.${(ipSeq = (ipSeq % 250) + 1)}`;

describe('admin web authentication (e2e)', () => {
  let prisma: PrismaClient;
  let on: AdminApp;
  let clock: FakeClock;

  const http = () => request(httpOf(on.app));
  const send = (
    method: 'get' | 'post' | 'delete',
    path: string,
    ip = nextIp(),
  ) => {
    const req = http()
      [method](path)
      .set('Host', HOST)
      .set('X-Forwarded-For', ip);
    // 로그인 전 POST(로그인·설정)는 웹이 늘 X-Cora-Admin을 붙인다. DELETE는 CSRF 시험이 헤더를 직접 정한다.
    return method === 'post' ? req.set('X-Cora-Admin', '1') : req;
  };
  // 브라우저가 같은 출처에서 보내는 상태 변경 요청 모양.
  const sameSite = (method: 'post' | 'delete', path: string, cookie: string) =>
    send(method, path)
      .set('Cookie', cookie)
      .set('X-Cora-Admin', '1')
      .set('Origin', ORIGIN);
  const codeNow = (secret: string) => totpAt(secret, stepOf(clock.now()));

  async function createOperator(login = 'ops.kim') {
    return prisma.operator.create({
      data: {
        login,
        displayName: '김운영',
        role: 'OPERATOR',
        setupTokenHash: sha256Hex(SETUP_CODE),
        setupExpiresAt: new Date(clock.now().getTime() + 24 * 60 * MINUTE),
      },
    });
  }

  // 처음 설정을 HTTP로 끝내고, 첫 코드를 다시 쓰지 않게 다음 칸으로 시계를 넘긴다.
  async function setUpOperator(login = 'ops.kim') {
    const op = await createOperator(login);
    const ip = nextIp();
    const start = await send('post', '/admin/api/setup/start', ip)
      .send({ login, setupCode: SETUP_CODE })
      .expect(200);
    const secret = (start.body as { totpSecret: string }).totpSecret;
    await send('post', '/admin/api/setup/finish', ip)
      .send({
        login,
        setupCode: SETUP_CODE,
        password: PASSWORD,
        code: codeNow(secret),
      })
      .expect(204);
    clock.advance(30_000);
    return { op, secret };
  }

  async function logIn(login: string, secret: string) {
    const res = await send('post', '/admin/api/session')
      .send({ login, password: PASSWORD, code: codeNow(secret) })
      .expect(204);
    const setCookie = res.headers['set-cookie'] as unknown as string[];
    const token = /^cora_admin=([^;]+);/.exec(setCookie[0])![1];
    return { token, cookie: `cora_admin=${token}`, setCookie: setCookie[0] };
  }

  // 요청 ID는 요청마다 다르므로 빼고 비교한다.
  const errorOf = (res: request.Response) => {
    const { error } = res.body as {
      error: { code: string; message: string; details: unknown };
    };
    return { code: error.code, message: error.message, details: error.details };
  };

  beforeAll(async () => {
    prisma = new PrismaClient();
    process.env.ADMIN_TOTP_KEY = TEST_TOTP_KEY;
    on = await createAdminApp(ON_ENV);
    clock = on.clock;
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(T0);
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await on.app.close();
    await prisma.$disconnect();
    delete process.env.ADMIN_TOTP_KEY;
  });

  it('logs in with password and TOTP and sets a strict HttpOnly cookie', async () => {
    const { op, secret } = await setUpOperator();
    // 아이디는 소문자로 바꿔 찾는다.
    const res = await send('post', '/admin/api/session')
      .send({ login: 'Ops.Kim', password: PASSWORD, code: codeNow(secret) })
      .expect(204);
    expect(res.headers['cache-control']).toBe('no-store');
    const setCookie = (res.headers['set-cookie'] as unknown as string[])[0];
    expect(setCookie).toMatch(
      /^cora_admin=[A-Za-z0-9_-]{43}; Max-Age=28800; Path=\/admin; HttpOnly; Secure; SameSite=Strict$/,
    );
    const token = /^cora_admin=([^;]+);/.exec(setCookie)![1];
    const cookie = `cora_admin=${token}`;

    // DB에는 토큰의 SHA-256만 있다.
    const sessions = await prisma.operatorSession.findMany();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      operatorId: op.id,
      tokenHash: sha256Hex(token),
      revokedAt: null,
    });

    const me = await send('get', '/admin/api/me')
      .set('Cookie', cookie)
      .expect(200);
    expect(me.body).toEqual({
      login: 'ops.kim',
      displayName: '김운영',
      role: 'OPERATOR',
    });
    expect(me.headers['cache-control']).toBe('no-store');

    // 로그아웃은 서버 행을 끝내고 쿠키를 지운다. 같은 쿠키로는 더 못 들어온다.
    const out = await sameSite('delete', '/admin/api/session', cookie).expect(
      204,
    );
    expect((out.headers['set-cookie'] as unknown as string[])[0]).toMatch(
      /^cora_admin=; Max-Age=0;.*Path=\/admin; HttpOnly; Secure; SameSite=Strict$/,
    );
    expect((await prisma.operatorSession.findFirstOrThrow()).revokedAt).toEqual(
      clock.now(),
    );
    const after = await send('get', '/admin/api/me')
      .set('Cookie', cookie)
      .expect(401);
    expect(after.headers['cache-control']).toBe('no-store');
  });

  it('answers the same 401 for an unknown login, a wrong password and a wrong code', async () => {
    const { secret } = await setUpOperator();
    const wrongCode = String(
      (Number(codeNow(secret)) + 1) % 1_000_000,
    ).padStart(6, '0');
    const attempts = [
      { login: 'nobody', password: PASSWORD, code: codeNow(secret) },
      {
        login: 'ops.kim',
        password: 'wrong password text',
        code: codeNow(secret),
      },
      { login: 'ops.kim', password: PASSWORD, code: wrongCode },
    ];
    const bodies = [];
    for (const body of attempts) {
      const res = await send('post', '/admin/api/session')
        .send(body)
        .expect(401);
      expect(res.headers['set-cookie']).toBeUndefined();
      bodies.push(errorOf(res));
    }
    expect(bodies[0]).toEqual({
      code: 'UNAUTHENTICATED',
      message: LOGIN_FAILED_MESSAGE,
      details: null,
    });
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
    expect(await prisma.operatorSession.count()).toBe(0);
  });

  it('locks the account after five failures and still answers 401', async () => {
    const { op, secret } = await setUpOperator();
    const ip = nextIp();
    const attempt = (password: string) =>
      send('post', '/admin/api/session', ip).send({
        login: 'ops.kim',
        password,
        code: codeNow(secret),
      });
    const first = errorOf(await attempt('wrong password text').expect(401));
    for (let i = 0; i < 4; i++)
      await attempt('wrong password text').expect(401);
    const lockedUntil = new Date(clock.now().getTime() + 15 * MINUTE);
    expect(
      await prisma.operator.findUniqueOrThrow({ where: { id: op.id } }),
    ).toMatchObject({ failedCount: 5, lockedUntil });

    // 잠긴 동안은 맞는 값도 같은 401이고, 틀려도 횟수·잠금 시각이 늘지 않는다.
    clock.advance(MINUTE);
    expect(errorOf(await attempt(PASSWORD).expect(401))).toEqual(first);
    await attempt('wrong password text').expect(401);
    expect(
      await prisma.operator.findUniqueOrThrow({ where: { id: op.id } }),
    ).toMatchObject({ failedCount: 5, lockedUntil });
    expect(await prisma.operatorSession.count()).toBe(0);

    // 15분이 지나면 맞는 값으로 들어오고 횟수가 지워진다.
    clock.set(new Date(lockedUntil.getTime() + 1000));
    await logIn('ops.kim', secret);
    expect(
      await prisma.operator.findUniqueOrThrow({ where: { id: op.id } }),
    ).toMatchObject({ failedCount: 0, lockedUntil: null });
  });

  it('rejects a reused TOTP code', async () => {
    await createOperator();
    const ip = nextIp();
    const start = await send('post', '/admin/api/setup/start', ip)
      .send({ login: 'ops.kim', setupCode: SETUP_CODE })
      .expect(200);
    const secret = (start.body as { totpSecret: string }).totpSecret;
    const setupCode = codeNow(secret);
    await send('post', '/admin/api/setup/finish', ip)
      .send({
        login: 'ops.kim',
        setupCode: SETUP_CODE,
        password: PASSWORD,
        code: setupCode,
      })
      .expect(204);

    // 설정에서 쓴 첫 코드로는 로그인할 수 없다.
    await send('post', '/admin/api/session')
      .send({ login: 'ops.kim', password: PASSWORD, code: setupCode })
      .expect(401);

    clock.advance(30_000);
    const code = codeNow(secret);
    await send('post', '/admin/api/session')
      .send({ login: 'ops.kim', password: PASSWORD, code })
      .expect(204);
    // 같은 30초 안이라도 한 번 쓴 코드는 다시 받지 않는다.
    const again = await send('post', '/admin/api/session')
      .send({ login: 'ops.kim', password: PASSWORD, code })
      .expect(401);
    expect(errorOf(again).message).toBe(LOGIN_FAILED_MESSAGE);
    expect(await prisma.operatorSession.count()).toBe(1);
  });

  it('rejects a Supabase user token on admin routes', async () => {
    // FakeTokenVerifier가 통과시키는 앱 사용자 토큰이다. 관리자 경로는 이것을 보지 않는다.
    await send('get', '/admin/api/me')
      .set('Authorization', 'Bearer user-a')
      .expect(401);
    await send('delete', '/admin/api/session')
      .set('Authorization', 'Bearer user-a')
      .set('X-Cora-Admin', '1')
      .set('Origin', ORIGIN)
      .expect(401);
    // 아무것도 없어도 401이다.
    const none = await send('get', '/admin/api/me').expect(401);
    expect(errorOf(none).code).toBe('UNAUTHENTICATED');
  });

  it('expires a session after thirty idle minutes and after eight hours', async () => {
    const { secret } = await setUpOperator();

    // 유휴: 마지막 요청 뒤 30분까지는 살아 있고 그보다 늦으면 끝난다.
    const idle = await logIn('ops.kim', secret);
    clock.advance(30 * MINUTE);
    await send('get', '/admin/api/me').set('Cookie', idle.cookie).expect(200);
    clock.advance(30 * MINUTE + 1);
    await send('get', '/admin/api/me').set('Cookie', idle.cookie).expect(401);

    // 절대: 25분마다 계속 써도 로그인 뒤 8시간이면 끝난다.
    const busy = await logIn('ops.kim', secret);
    for (let elapsed = 25; elapsed < 8 * 60; elapsed += 25) {
      clock.advance(25 * MINUTE);
      await send('get', '/admin/api/me').set('Cookie', busy.cookie).expect(200);
    }
    clock.advance(5 * MINUTE);
    await send('get', '/admin/api/me').set('Cookie', busy.cookie).expect(401);

    // 계정을 끄면(operator-disable이 하는 일) 남은 세션도 끝난다.
    clock.advance(MINUTE);
    const live = await logIn('ops.kim', secret);
    await prisma.operator.updateMany({ data: { disabledAt: clock.now() } });
    await send('get', '/admin/api/me').set('Cookie', live.cookie).expect(401);
  });

  it('rejects a state-changing request without the admin header or with another origin', async () => {
    const { secret } = await setUpOperator();
    const { cookie } = await logIn('ops.kim', secret);

    const noHeader = await send('delete', '/admin/api/session')
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .expect(403);
    expect(errorOf(noHeader).code).toBe('FORBIDDEN');
    await send('delete', '/admin/api/session')
      .set('Cookie', cookie)
      .set('X-Cora-Admin', '1')
      .set('Origin', 'https://evil.example')
      .expect(403);
    await send('delete', '/admin/api/session')
      .set('Cookie', cookie)
      .set('X-Cora-Admin', '1')
      .expect(403);
    await send('delete', '/admin/api/session')
      .set('Cookie', cookie)
      .set('X-Cora-Admin', 'yes')
      .set('Origin', ORIGIN)
      .expect(403);

    // 막힌 요청은 세션을 끝내지 않았다. 같은 출처의 올바른 요청은 된다.
    await send('get', '/admin/api/me').set('Cookie', cookie).expect(200);
    await sameSite('delete', '/admin/api/session', cookie).expect(204);
  });

  it('answers 404 for every admin path when the admin web is off', async () => {
    const off = await createAdminApp({ ADMIN_WEB_ENABLED: 'off' });
    try {
      for (const [method, path] of ADMIN_PATHS) {
        const res = await request(httpOf(off.app))
          [method](path)
          .set('X-Cora-Admin', '1')
          .send(method === 'get' ? undefined : {})
          .expect(404);
        expect(errorOf(res)).toEqual({
          code: 'NOT_FOUND',
          message: `Cannot ${method.toUpperCase()} ${path}`,
          details: null,
        });
      }
      expect(
        off
          .controllers()
          .filter((c) =>
            String(Reflect.getMetadata(PATH_METADATA, c)).startsWith('admin'),
          ),
      ).toEqual([]);
    } finally {
      await off.app.close();
    }
  });

  it('answers 404 to an address outside the allowed list', async () => {
    const limited = await createAdminApp({
      ...ON_ENV,
      ADMIN_WEB_ALLOWED_IPS: '203.0.113.0/24, 2001:db8::/32',
    });
    const warn = jest.spyOn(limited.Logger.prototype, 'warn');
    try {
      for (const [method, path] of ADMIN_PATHS) {
        const res = await request(httpOf(limited.app))
          [method](path)
          .set('X-Forwarded-For', '198.51.100.200')
          .send(method === 'get' ? undefined : {})
          .expect(404);
        // 없는 경로에 Nest가 내는 것과 같은 답이다(관리자 경로가 있는지 드러내지 않는다).
        // 관리자 응답에만 붙는 no-store도 없어야 한다(있으면 관리자 웹이 켜졌다는 것이 드러난다).
        expect(res.headers['cache-control']).toBeUndefined();
        expect(errorOf(res)).toEqual({
          code: 'NOT_FOUND',
          message: `Cannot ${method.toUpperCase()} ${path}`,
          details: null,
        });
      }
      expect(
        warn.mock.calls.filter(
          (c) =>
            String(c[0]).includes('"event":"ADMIN_DENIED"') &&
            String(c[0]).includes('"reason":"IP"'),
        ),
      ).toHaveLength(ADMIN_PATHS.length);

      // 목록 안의 주소는 경로가 있다(세션이 없어 401).
      const allowed = await request(httpOf(limited.app))
        .get('/admin/api/me')
        .set('X-Forwarded-For', '203.0.113.9')
        .expect(401);
      expect(allowed.headers['cache-control']).toBe('no-store');
    } finally {
      await limited.app.close();
    }
  });

  it('leaves every admin controller out of the OpenAPI document', () => {
    const doc = on.buildDoc(on.app);
    const paths = Object.keys(doc.paths);
    // 문서가 실제로 만들어졌는지(빈 문서로 통과하지 않게) 앱 경로 하나를 본다.
    expect(paths).toContain('/health');
    expect(paths.filter((p) => p.startsWith('/admin'))).toEqual([]);

    // 등록된 컨트롤러 가운데 /admin 경로인 것은 모두 @ApiExcludeController()가 있어야 한다.
    const admin = on
      .controllers()
      .filter((c) =>
        String(Reflect.getMetadata(PATH_METADATA, c)).startsWith('admin'),
      );
    expect(admin.length).toBeGreaterThan(0);
    const notExcluded = admin.filter((c) => {
      const value: unknown = Reflect.getMetadata(
        'swagger/apiExcludeController',
        c,
      );
      return !(Array.isArray(value) && value[0] === true);
    });
    expect(notExcluded.map((c) => c.name)).toEqual([]);
  });

  it('never writes the password, code, setup code or token to the logs', async () => {
    const lines: string[] = [];
    const capture = (...args: unknown[]) => {
      lines.push(
        args
          .map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
          .join(' '),
      );
    };
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      jest.spyOn(on.Logger.prototype, level).mockImplementation(capture);
    }
    for (const level of ['log', 'warn', 'error', 'info'] as const) {
      jest.spyOn(console, level).mockImplementation(capture);
    }

    await createOperator();
    const start = await send('post', '/admin/api/setup/start')
      .send({ login: 'ops.kim', setupCode: SETUP_CODE })
      .expect(200);
    const secret = (start.body as { totpSecret: string }).totpSecret;
    const firstCode = codeNow(secret);
    await send('post', '/admin/api/setup/finish')
      .send({
        login: 'ops.kim',
        setupCode: SETUP_CODE,
        password: PASSWORD,
        code: firstCode,
      })
      .expect(204);
    clock.advance(30_000);
    const wrongPassword = 'not the password at all';
    await send('post', '/admin/api/session')
      .send({
        login: 'ops.kim',
        password: wrongPassword,
        code: codeNow(secret),
      })
      .expect(401);
    const loginCode = codeNow(secret);
    const { token, cookie } = await logIn('ops.kim', secret);
    await send('post', '/admin/api/session')
      .send({ login: 'ops.kim', password: PASSWORD, code: loginCode })
      .expect(401);
    await send('get', '/admin/api/me').set('Cookie', cookie).expect(200);
    await sameSite('delete', '/admin/api/session', cookie).expect(204);
    await send('get', '/admin/api/me').set('Cookie', cookie).expect(401);

    const all = lines.join('\n');
    // 사건은 남았다(빈 로그로 통과하지 않게).
    for (const event of [
      'ADMIN_SETUP',
      'ADMIN_LOGIN',
      'ADMIN_LOGOUT',
      'ADMIN_DENIED',
    ]) {
      expect(all).toContain(`"event":"${event}"`);
    }
    expect(all).toContain('"reason":"TOTP_REUSED"');
    for (const secretText of [
      PASSWORD,
      wrongPassword,
      SETUP_CODE,
      sha256Hex(SETUP_CODE),
      secret,
      firstCode,
      loginCode,
      token,
      sha256Hex(token),
      'ops.kim',
    ]) {
      expect(all).not.toContain(secretText);
    }
  });

  it('shows the TOTP secret only at setup start', async () => {
    const op = await createOperator();
    const ip = nextIp();
    const start = await send('post', '/admin/api/setup/start', ip)
      .send({ login: 'ops.kim', setupCode: ` ${SETUP_CODE.toLowerCase()} ` })
      .expect(200);
    const { totpSecret, otpauthUri } = start.body as {
      totpSecret: string;
      otpauthUri: string;
    };
    expect(totpSecret).toMatch(/^[A-Z2-7]{32}$/);
    expect(otpauthUri).toBe(
      `otpauth://totp/Cora%20Admin:ops.kim?secret=${totpSecret}&issuer=Cora%20Admin&algorithm=SHA1&digits=6&period=30`,
    );
    expect(start.headers['cache-control']).toBe('no-store');

    // DB에는 봉인한 값만 있고, 설정이 끝나기 전에는 로그인할 수 없다(암호 없음).
    const staged = await prisma.operator.findUniqueOrThrow({
      where: { id: op.id },
    });
    expect(staged.totpSecretSealed).not.toContain(totpSecret);
    expect(staged.passwordHash).toBeNull();

    const finish = await send('post', '/admin/api/setup/finish', ip)
      .send({
        login: 'ops.kim',
        setupCode: SETUP_CODE,
        password: PASSWORD,
        code: codeNow(totpSecret),
      })
      .expect(204);
    expect(finish.text).toBe('');
    // 설정 끝은 세션을 만들지 않는다.
    expect(finish.headers['set-cookie']).toBeUndefined();
    expect(await prisma.operatorSession.count()).toBe(0);

    clock.advance(30_000);
    const login = await send('post', '/admin/api/session')
      .send({ login: 'ops.kim', password: PASSWORD, code: codeNow(totpSecret) })
      .expect(204);
    expect(login.text).toBe('');
    const cookie = `cora_admin=${
      /^cora_admin=([^;]+);/.exec(
        (login.headers['set-cookie'] as unknown as string[])[0],
      )![1]
    }`;
    const me = await send('get', '/admin/api/me')
      .set('Cookie', cookie)
      .expect(200);
    expect(JSON.stringify(me.body)).not.toContain(totpSecret);

    // 설정 코드는 다 썼으므로 다시 시작해도 비밀값이 나오지 않는다.
    const again = await send('post', '/admin/api/setup/start', ip)
      .send({ login: 'ops.kim', setupCode: SETUP_CODE })
      .expect(401);
    expect(JSON.stringify(again.body)).not.toMatch(/[A-Z2-7]{32}/);
  });

  it('requires the admin header on login and setup requests', async () => {
    const { op, secret } = await setUpOperator();
    const warn = jest.spyOn(on.Logger.prototype, 'warn');
    const bodies: Record<string, Record<string, string>> = {
      '/admin/api/session': {
        login: 'ops.kim',
        password: PASSWORD,
        code: codeNow(secret),
      },
      '/admin/api/setup/start': { login: 'ops.kim', setupCode: SETUP_CODE },
      '/admin/api/setup/finish': {
        login: 'ops.kim',
        setupCode: SETUP_CODE,
        password: PASSWORD,
        code: codeNow(secret),
      },
    };
    // 다른 사이트의 폼·fetch는 사용자 정의 헤더를 사전 요청 없이 못 붙이고, 이 서버는 CORS를 열지 않는다.
    // 그래서 헤더를 요구하면 남의 브라우저를 공격자 계정으로 로그인시키는 요청(로그인 CSRF)이 막힌다.
    for (const [path, body] of Object.entries(bodies)) {
      for (const header of [undefined, 'yes']) {
        const req = http()
          .post(path)
          .set('Host', HOST)
          .set('X-Forwarded-For', nextIp())
          .set('Origin', ORIGIN);
        if (header) req.set('X-Cora-Admin', header);
        const res = await req.send(body).expect(403);
        expect(errorOf(res).code).toBe('FORBIDDEN');
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(res.headers['cache-control']).toBe('no-store');
      }
    }
    // 막힌 요청은 아무것도 바꾸지 않았다(세션 없음, 실패 횟수 그대로).
    expect(await prisma.operatorSession.count()).toBe(0);
    expect(
      await prisma.operator.findUniqueOrThrow({ where: { id: op.id } }),
    ).toMatchObject({ failedCount: 0 });
    const denied = warn.mock.calls
      .map((c) => String(c[0]))
      .filter((line) => line.includes('"event":"ADMIN_DENIED"'));
    expect(denied).toHaveLength(6);
    for (const line of denied) {
      expect(line).toContain('"reason":"CSRF"');
      // 로그인 전이라 누구인지 모른다(아이디를 대신 적지도 않는다).
      expect(line).not.toContain('"userId"');
      expect(line).not.toContain('ops.kim');
    }
    // 헤더가 있으면 그대로 들어온다.
    await logIn('ops.kim', secret);
  });

  it('limits login and setup attempts to ten a minute per address', async () => {
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      await send(
        'post',
        i % 2 ? '/admin/api/session' : '/admin/api/setup/start',
        ip,
      )
        .send(
          i % 2
            ? { login: 'nobody', password: 'x', code: '123456' }
            : { login: 'nobody', setupCode: SETUP_CODE },
        )
        .expect(401);
    }
    const limited = await send('post', '/admin/api/session', ip)
      .send({ login: 'nobody', password: 'x', code: '123456' })
      .expect(429);
    expect(errorOf(limited).code).toBe('RATE_LIMITED');
    // 다른 주소는 따로 센다.
    await send('post', '/admin/api/session')
      .send({ login: 'nobody', password: 'x', code: '123456' })
      .expect(401);
  });
});
