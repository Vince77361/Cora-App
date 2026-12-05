import { randomUUID } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { USER_A } from './support/fake-token-verifier';
import { Clock } from '../src/core/common/clock';

interface MeBody {
  id: string;
  role: string | null;
  consentRequired: boolean;
  consentReason: 'FIRST' | 'VERSION_CHANGED' | null;
  ageConfirmationRequired: boolean;
}

describe('consents', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  const auth = { Authorization: 'Bearer user-a' };
  const authB = { Authorization: 'Bearer user-b' };

  // 환경 값을 ConfigService 한 곳에서만 바꿔 끼운다(다른 키는 그대로 읽는다).
  let overrides: Record<string, unknown> = {};
  const termsAndPrivacy = (terms: string, privacy = terms) => ({
    termsVersion: terms,
    privacyVersion: privacy,
  });

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp([], { enforceConsent: true });
    server = httpOf(app);
    const config = app.get(ConfigService);
    const getOrThrow = config.getOrThrow.bind(config);
    const get = config.get.bind(config);
    jest
      .spyOn(config, 'getOrThrow')
      .mockImplementation((key: string) =>
        key in overrides ? overrides[key] : getOrThrow(key),
      );
    jest
      .spyOn(config, 'get')
      .mockImplementation((key: string) =>
        key in overrides ? overrides[key] : get(key),
      );
  });
  beforeEach(async () => {
    overrides = { TERMS_VERSION: 'v1', PRIVACY_VERSION: 'p1' };
    await truncateTestDb(prisma);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  const me = async (headers = auth): Promise<MeBody> =>
    (await request(server).get('/me').set(headers).expect(200)).body as MeBody;
  const agree = (
    body: Record<string, unknown>,
    headers: Record<string, string> = auth,
  ) => request(server).post('/me/consents').set(headers).send(body);
  const reasonOf = (res: request.Response): unknown =>
    (res.body as { error: { details: { reason?: string } | null } }).error
      .details?.reason;

  it('requires consent until the current terms and privacy versions are agreed', async () => {
    expect(await me()).toEqual({
      id: USER_A,
      role: null,
      consentRequired: true,
      consentReason: 'FIRST',
      ageConfirmationRequired: true,
    });

    await agree({
      ...termsAndPrivacy('v1', 'p1'),
      ageOver14: true,
      via: 'SIGN_IN_NOTICE',
    }).expect(204);

    expect(await me()).toEqual({
      id: USER_A,
      role: null,
      consentRequired: false,
      consentReason: null,
      ageConfirmationRequired: false,
    });
    const rows = await prisma.userConsent.findMany({
      where: { userId: USER_A },
      orderBy: { kind: 'asc' },
    });
    expect(rows.map((r) => [r.kind, r.version, r.via])).toEqual([
      ['TERMS', 'v1', 'SIGN_IN_NOTICE'],
      ['PRIVACY', 'p1', 'SIGN_IN_NOTICE'],
      ['AGE_14', '1', 'SIGN_IN_NOTICE'],
    ]);
  });

  it('requires consent again when TERMS_VERSION changes', async () => {
    await agree({
      ...termsAndPrivacy('v1', 'p1'),
      ageOver14: true,
      via: 'SIGN_IN_NOTICE',
    }).expect(204);
    await request(server)
      .get('/notifications/unread-count')
      .set(auth)
      .expect(200);

    overrides = { TERMS_VERSION: 'v2', PRIVACY_VERSION: 'p1' };
    // 예전에 동의한 사람이라 VERSION_CHANGED(동의 화면). 만 14세는 다시 묻지 않는다.
    expect(await me()).toMatchObject({
      consentRequired: true,
      consentReason: 'VERSION_CHANGED',
      ageConfirmationRequired: false,
    });
    // 캐시에 "동의함"이 남아 있어도 버전이 바뀌면 다시 막는다.
    const blocked = await request(server)
      .get('/notifications/unread-count')
      .set(auth)
      .expect(403);
    expect(reasonOf(blocked)).toBe('CONSENT_REQUIRED');

    // 약관만 바뀌었어도 새 약관 줄을 더하고 옛 줄은 그대로 둔다(더하기만 한다).
    await agree({
      ...termsAndPrivacy('v2', 'p1'),
      via: 'CONSENT_SCREEN',
    }).expect(204);
    expect((await me()).consentRequired).toBe(false);
    await request(server)
      .get('/notifications/unread-count')
      .set(auth)
      .expect(200);
    const rows = await prisma.userConsent.findMany({
      where: { userId: USER_A, kind: 'TERMS' },
      orderBy: { version: 'asc' },
    });
    expect(rows.map((r) => [r.version, r.via])).toEqual([
      ['v1', 'SIGN_IN_NOTICE'],
      ['v2', 'CONSENT_SCREEN'],
    ]);
    expect(await prisma.userConsent.count({ where: { kind: 'AGE_14' } })).toBe(
      1,
    );

    // 방침 버전이 바뀌어도 마찬가지다.
    overrides = { TERMS_VERSION: 'v2', PRIVACY_VERSION: 'p2' };
    expect((await me()).consentRequired).toBe(true);
  });

  it('refuses a consent for an old version with 409', async () => {
    overrides = { TERMS_VERSION: 'v2', PRIVACY_VERSION: 'p1' };
    const res = await agree({
      ...termsAndPrivacy('v1', 'p1'),
      ageOver14: true,
      via: 'CONSENT_SCREEN',
    }).expect(409);
    expect((res.body as { error: { code: string } }).error.code).toBe(
      'CONFLICT',
    );
    expect(reasonOf(res)).toBe('CONSENT_VERSION_MISMATCH');
    // 방침이 옛 버전이어도 마찬가지다. 아무것도 기록되지 않는다.
    await agree({
      ...termsAndPrivacy('v2', 'p0'),
      ageOver14: true,
      via: 'CONSENT_SCREEN',
    }).expect(409);
    expect(await prisma.userConsent.count()).toBe(0);
    expect((await me()).consentRequired).toBe(true);
  });

  it('blocks feature routes with CONSENT_REQUIRED until consent', async () => {
    await me();
    const probes: Array<[string, string, Record<string, unknown>?]> = [
      ['get', '/notifications/unread-count'],
      ['get', '/me/settings'],
      ['patch', '/me/role', { role: 'STORE' }],
      ['post', '/stores/me/analyze', { links: [] }],
    ];
    for (const [method, path, body] of probes) {
      const agent = request(server);
      const call =
        method === 'get'
          ? agent.get(path)
          : method === 'patch'
            ? agent.patch(path)
            : agent.post(path);
      const res = await call
        .set(auth)
        .send(body ?? {})
        .expect(403);
      const error = (res.body as { error: { code: string } }).error;
      expect(error.code).toBe('FORBIDDEN');
      expect(reasonOf(res)).toBe('CONSENT_REQUIRED');
    }
    // 막힌 요청은 아무것도 바꾸지 않았다.
    expect((await me()).role).toBeNull();

    await agree({
      ...termsAndPrivacy('v1', 'p1'),
      ageOver14: true,
      via: 'SIGN_IN_NOTICE',
    }).expect(204);
    await request(server)
      .get('/notifications/unread-count')
      .set(auth)
      .expect(200);
    await request(server)
      .patch('/me/role')
      .set(auth)
      .send({ role: 'STORE' })
      .expect(200);
    // 다른 사용자의 동의는 이 사용자를 열어 주지 않는다.
    await me(authB);
    const other = await request(server)
      .get('/notifications/unread-count')
      .set(authB)
      .expect(403);
    expect(reasonOf(other)).toBe('CONSENT_REQUIRED');
  });

  it('keeps the allow-listed routes open before consent', async () => {
    await me();
    // GET /me, POST /me/consents, GET /config는 위에서 이미 쓴다. 나머지는 동의 전에도 403이 아니어야 한다.
    await request(server).get('/config').expect(200);
    await request(server).get('/health').expect(200);
    // 기기 토큰 등록 해제는 동의 전에도 처리기에 닿는다: 동의 없이 로그아웃할 수 있어야 한다. 라우트 패턴(/devices/:token)이 목록과 맞는지도 이 시험이 지킨다.
    // 동의 여부는 사용자별로 프로세스에 캐시되므로(앞 시험의 user-a는 이미 동의했다) 한 번도 동의하지 않은 새 사용자로 부른다.
    const fresh = { Authorization: `Bearer uid:${randomUUID()}` };
    expect((await me(fresh)).consentRequired).toBe(true);
    await request(server).delete('/devices/some-token').set(fresh).expect(204);
    // 같은 길이어도 등록(PUT /devices)은 열려 있지 않다.
    const register = await request(server)
      .put('/devices')
      .set(fresh)
      .send({ token: 'some-token', platform: 'IOS' });
    expect(register.status).toBe(403);
    expect(reasonOf(register)).toBe('CONSENT_REQUIRED');
    // 회원 탈퇴는 동의하지 않은 사용자도 할 수 있어야 한다. 처리기에 닿았다는 것은 202(접수)다: 막는 사유가 없고,
    // 동의 때문에 막혔다면 403이 된다. 접수되면 그 사용자는 이 프로세스에서 계속 거절되므로 다른 시험이 쓰지 않는 user-c로 부른다.
    const withdraw = await request(server)
      .delete('/me')
      .set({ Authorization: 'Bearer user-c' });
    expect(withdraw.status).not.toBe(403);
    expect([202, 409]).toContain(withdraw.status);
    // 인증이 먼저다: 토큰이 없으면 동의 얘기 없이 401이다.
    const noToken = await request(server)
      .get('/notifications/unread-count')
      .expect(401);
    expect((noToken.body as { error: { code: string } }).error.code).toBe(
      'UNAUTHENTICATED',
    );
  });

  it('serves the document versions and the age requirement in /config', async () => {
    overrides = {
      TERMS_VERSION: 'v1',
      PRIVACY_VERSION: 'p1',
      REQUIRE_AGE_14: false,
    };
    const res = await request(server).get('/config').expect(200);
    expect(res.body).toMatchObject({
      termsVersion: 'v1',
      privacyVersion: 'p1',
      requireAge14: false,
    });
  });

  it('asks for the 14+ check only when REQUIRE_AGE_14 is on and it is not recorded yet', async () => {
    // 확인 없이는 기록하지 않는다.
    const refused = await agree({
      ...termsAndPrivacy('v1', 'p1'),
      via: 'SIGN_IN_NOTICE',
    }).expect(400);
    expect(reasonOf(refused)).toBe('AGE_14_REQUIRED');
    await agree({
      ...termsAndPrivacy('v1', 'p1'),
      ageOver14: false,
      via: 'SIGN_IN_NOTICE',
    }).expect(400);
    expect(await prisma.userConsent.count()).toBe(0);

    // 끄면 약관·방침만으로 충분하고 AGE_14 줄은 만들지 않는다.
    overrides = { ...overrides, REQUIRE_AGE_14: false };
    expect(await me()).toMatchObject({
      consentRequired: true,
      consentReason: 'FIRST',
      ageConfirmationRequired: false,
    });
    await agree({
      ...termsAndPrivacy('v1', 'p1'),
      via: 'SIGN_IN_NOTICE',
    }).expect(204);
    expect((await me()).consentRequired).toBe(false);
    expect(await prisma.userConsent.count({ where: { kind: 'AGE_14' } })).toBe(
      0,
    );

    // 나중에 켜면 이미 동의한 사용자도 만 14세 확인만 더 받는다.
    overrides = { ...overrides, REQUIRE_AGE_14: true };
    expect(await me()).toMatchObject({
      consentRequired: true,
      consentReason: 'VERSION_CHANGED',
      ageConfirmationRequired: true,
    });
  });

  it('does not ask the age again after a terms version change', async () => {
    await agree({
      ...termsAndPrivacy('v1', 'p1'),
      ageOver14: true,
      via: 'SIGN_IN_NOTICE',
    }).expect(204);
    overrides = { TERMS_VERSION: 'v2', PRIVACY_VERSION: 'p1' };
    // 나이 확인 없이 새 약관만 기록해도 된다.
    await agree({
      ...termsAndPrivacy('v2', 'p1'),
      via: 'CONSENT_SCREEN',
    }).expect(204);
    await agree({
      ...termsAndPrivacy('v2', 'p1'),
      ageOver14: true,
      via: 'CONSENT_SCREEN',
    }).expect(204);
    expect(await prisma.userConsent.count({ where: { kind: 'AGE_14' } })).toBe(
      1,
    );
  });

  it('records the same consent only once when it is sent twice', async () => {
    const body = {
      ...termsAndPrivacy('v1', 'p1'),
      ageOver14: true,
      via: 'SIGN_IN_NOTICE',
    };
    await Promise.all([agree(body).expect(204), agree(body).expect(204)]);
    await agree(body).expect(204);
    expect(await prisma.userConsent.count({ where: { userId: USER_A } })).toBe(
      3,
    );
  });

  it('records consent even when it is sent before the first /me', async () => {
    await agree({
      ...termsAndPrivacy('v1', 'p1'),
      ageOver14: true,
      via: 'SIGN_IN_NOTICE',
    }).expect(204);
    expect((await me()).consentRequired).toBe(false);
  });

  it('stamps the recorded time from the injected clock', async () => {
    const clock = app.get<FakeClock>(Clock);
    await agree({
      ...termsAndPrivacy('v1', 'p1'),
      ageOver14: true,
      via: 'SIGN_IN_NOTICE',
    }).expect(204);
    const row = await prisma.userConsent.findFirstOrThrow({
      where: { userId: USER_A, kind: 'TERMS' },
    });
    expect(row.recordedAt.getTime()).toBe(clock.now().getTime());
  });

  it('rejects a malformed body without recording anything', async () => {
    for (const body of [
      {},
      { ...termsAndPrivacy('v1', 'p1'), via: 'OTHER' },
      { ...termsAndPrivacy('v 1', 'p1'), via: 'SIGN_IN_NOTICE' },
      { ...termsAndPrivacy('v1', 'p1'), via: 'SIGN_IN_NOTICE', userId: USER_A },
      {
        ...termsAndPrivacy('v1', 'p1'),
        via: 'SIGN_IN_NOTICE',
        ageOver14: 'yes',
      },
    ]) {
      await agree(body).expect(400);
    }
    expect(await prisma.userConsent.count()).toBe(0);
  });

  it('writes a CONSENT_RECORDED security log without personal data', async () => {
    const lines: string[] = [];
    const spy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation((message: unknown) => {
        if (typeof message === 'string') lines.push(message);
      });
    await agree({
      ...termsAndPrivacy('v1', 'p1'),
      ageOver14: true,
      via: 'SIGN_IN_NOTICE',
    }).expect(204);
    spy.mockRestore();
    const line = lines.find((l) => l.includes('CONSENT_RECORDED'));
    expect(line).toBeDefined();
    expect(JSON.parse(line!)).toMatchObject({
      event: 'CONSENT_RECORDED',
      userId: USER_A,
      result: 'ALLOWED',
    });
    expect(line).not.toContain('user-a');
  });
});
