import { randomBytes } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, httpOf } from './helpers/create-test-app';

// 시험이 만드는 키다(실제 비밀값이 아니다). 파일에 쓰지 않고 이 실행의 process.env에만 둔다.
const TEST_TOTP_KEY = randomBytes(32).toString('base64');
const SESSION_REQUIRED_MESSAGE = '로그인이 필요해요.';
const ADMIN_PAGES = [
  '/admin',
  '/admin/',
  '/admin/index.html',
  '/admin/login.html',
  '/admin/setup.html',
  '/admin/app.js',
  '/admin/api.js',
  '/admin/style.css',
];

// setupApp(정적 서빙)과 AdminModule.register(컨트롤러)는 앱을 만드는 순간 process.env를 읽어 굳는다.
// admin-auth.e2e-spec과 같은 이유로 값을 바꾸고 모듈 레지스트리를 비운 뒤 실제 AppModule을 새로 불러온다.
// TRUST_PROXY_HOPS=1로 X-Forwarded-For를 믿게 해 허용 목록 안팎의 요청 IP를 고른다.
async function createApp(
  env: Record<string, string>,
): Promise<INestApplication> {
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
    return await helper.createTestApp([], { env: { TRUST_PROXY_HOPS: 1 } });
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

describe('admin web static files (e2e)', () => {
  let on: INestApplication;
  const get = (app: INestApplication, path: string, ip = '198.51.100.7') =>
    request(httpOf(app)).get(path).set('X-Forwarded-For', ip);

  beforeAll(async () => {
    on = await createApp(ON_ENV);
  });
  afterAll(async () => {
    await on.close();
  });

  it('serves the admin page with the default CSP when enabled', async () => {
    // 앱 API의 헬스 체크와 같은 helmet 기본 CSP여야 한다(관리자 웹만 느슨하게 열지 않는다).
    const health = await get(on, '/health');
    const defaultCsp = health.headers['content-security-policy'];
    expect(defaultCsp).toContain("script-src 'self'");
    expect(defaultCsp).toContain("script-src-attr 'none'");

    // /admin은 /admin/으로 보내고, /admin/은 index.html이다(상대 경로 ./app.js가 /admin/app.js가 되게).
    const bare = await get(on, '/admin').expect(301);
    expect(bare.headers.location).toBe('/admin/');
    const page = await get(on, '/admin/').expect(200);
    expect(page.headers['content-type']).toMatch(/^text\/html/);
    expect(page.headers['content-security-policy']).toBe(defaultCsp);
    expect(page.text).toContain('<script type="module" src="./app.js">');
    // 인증 화면이 오래된 사본으로 남지 않게 HTML은 저장하지 않는다.
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.headers['x-robots-tag']).toBe('noindex, nofollow');

    // 로그인·처음 설정은 따로 있는 화면이다. 확장자 없이도(/admin/setup) 열린다.
    for (const path of [
      '/admin/login.html',
      '/admin/setup.html',
      '/admin/setup',
    ]) {
      const res = await get(on, path).expect(200);
      expect(res.headers['content-type']).toMatch(/^text\/html/);
      expect(res.headers['content-security-policy']).toBe(defaultCsp);
      expect(res.headers['cache-control']).toBe('no-store');
    }

    // 스크립트·스타일은 매번 다시 확인한다(배포 뒤 옛 파일이 남지 않게).
    const script = await get(on, '/admin/app.js').expect(200);
    expect(script.headers['content-type']).toMatch(/javascript/);
    expect(script.headers['cache-control']).toBe('no-cache');
    const style = await get(on, '/admin/style.css').expect(200);
    expect(style.headers['content-type']).toMatch(/^text\/css/);
  });

  it('answers 404 for /admin when disabled', async () => {
    const off = await createApp({
      ADMIN_WEB_ENABLED: 'off',
      ADMIN_WEB_ALLOWED_IPS: '',
      ADMIN_TOTP_KEY: '',
    });
    try {
      for (const path of [...ADMIN_PAGES, '/admin/api/me']) {
        const res = await get(off, path).expect(404);
        // 없는 경로와 같은 모양이어야 관리자 웹이 있다는 것이 드러나지 않는다.
        expect((res.body as { error: { code: string } }).error.code).toBe(
          'NOT_FOUND',
        );
      }
    } finally {
      await off.close();
    }
  });

  it('routes /admin/api to Nest before the static files', async () => {
    // 정적 파일이 없는 /admin/api/*는 정적 서빙이 404로 끝내지 않고 Nest 라우터(세션 가드)로 넘긴다.
    const me = await get(on, '/admin/api/me').expect(401);
    expect(me.headers['content-type']).toMatch(/^application\/json/);
    expect(me.headers['cache-control']).toBe('no-store');
    expect(
      (me.body as { error: { code: string; message: string } }).error,
    ).toMatchObject({
      code: 'UNAUTHENTICATED',
      message: SESSION_REQUIRED_MESSAGE,
    });

    // 이름이 비슷한 정적 파일(/admin/api.js)은 그대로 파일로 나간다.
    const script = await get(on, '/admin/api.js').expect(200);
    expect(script.headers['content-type']).toMatch(/javascript/);

    // 없는 정적 파일은 Nest의 없는 경로 404다.
    const missing = await get(on, '/admin/nothing.js').expect(404);
    expect((missing.body as { error: { code: string } }).error.code).toBe(
      'NOT_FOUND',
    );
  });

  it('answers 404 for the Node test files next to the admin pages', async () => {
    // *.test.mjs는 Node에서만 돌리는 시험이라 허용 IP에도 내보내지 않는다(최종 검토 M5). 인코딩·대소문자를 바꿔도 같다.
    for (const path of [
      '/admin/command-form.test.mjs',
      '/admin/mediation.test.mjs',
      '/admin/dom.test.mjs',
      '/admin/command-form.test%2emjs',
      '/admin/COMMAND-FORM.TEST.MJS',
    ]) {
      const res = await get(on, path).expect(404);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'NOT_FOUND',
      );
    }
    // 화면이 쓰는 스크립트는 그대로 나간다.
    await get(on, '/admin/command-form.js').expect(200);
  });

  it('answers 404 for the admin pages outside the allowed IPs', async () => {
    const listed = await createApp({
      ...ON_ENV,
      ADMIN_WEB_ALLOWED_IPS: '203.0.113.7',
    });
    try {
      // 목록 밖에서는 화면 파일도 없는 경로와 같은 404다(설계 3.6: 경로를 드러내지 않는다).
      for (const path of ADMIN_PAGES) {
        const outside = await get(listed, path, '198.51.100.7').expect(404);
        expect(outside.body).toMatchObject({
          error: {
            code: 'NOT_FOUND',
            message: `Cannot GET ${path}`,
          },
        });
        expect(outside.headers['cache-control']).toBeUndefined();
      }
      // /api/로 시작하는 것처럼 보여도 디코드·정규화하면 화면 파일인 경로는 IP 검사를 건너뛰지 못한다
      // (정적 서빙은 디코드한 뒤 점 구간을 접어 login.html을 내준다).
      for (const path of [
        '/admin/api/%2e%2e/login.html',
        '/admin/api/..%2flogin.html',
      ]) {
        const sneaky = await get(listed, path, '198.51.100.7').expect(404);
        expect((sneaky.body as { error: { code: string } }).error.code).toBe(
          'NOT_FOUND',
        );
      }
      await get(listed, '/admin/login.html', '203.0.113.7').expect(200);
    } finally {
      await listed.close();
    }
  });
});
