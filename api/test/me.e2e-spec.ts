import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { OTHER, USER_A } from './support/fake-token-verifier';

// e2e 기본은 모든 사용자가 현재 약관에 동의한 것으로 본다(createTestApp). 동의 자체는 consents.e2e-spec이 시험한다.
const CONSENTED = {
  consentRequired: false,
  consentReason: null,
  ageConfirmationRequired: false,
};

// 아래 테스트는 앞 테스트가 저장한 역할을 이어받으므로 순서에 의존한다.
// 그래서 테스트마다가 아니라 시작할 때 한 번만 테이블을 비운다.
describe('me', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  const auth = { Authorization: 'Bearer user-a' };

  beforeAll(async () => {
    prisma = new PrismaClient();
    await truncateTestDb(prisma);
    app = await createTestApp();
    server = httpOf(app);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects a request with no token', async () => {
    const res = await request(server).get('/me').expect(401);
    expect((res.body as { error: { code: string } }).error.code).toBe(
      'UNAUTHENTICATED',
    );
  });

  it('rejects an expired token', async () => {
    await request(server)
      .get('/me')
      .set('Authorization', 'Bearer expired')
      .expect(401);
  });

  it('rejects a malformed authorization header', async () => {
    await request(server)
      .get('/me')
      .set('Authorization', 'Basic user-a')
      .expect(401);
  });

  it('creates the user on first call with a null role', async () => {
    const res = await request(server).get('/me').set(auth).expect(200);
    expect(res.body).toEqual({ id: USER_A, role: null, ...CONSENTED });
  });

  it('saves the chosen role', async () => {
    await request(server)
      .patch('/me/role')
      .set(auth)
      .send({ role: 'STORE' })
      .expect(200, { id: USER_A, role: 'STORE', ...CONSENTED });
    await request(server)
      .get('/me')
      .set(auth)
      .expect(200, { id: USER_A, role: 'STORE', ...CONSENTED });
  });

  it('lets the user change role later', async () => {
    await request(server)
      .patch('/me/role')
      .set(auth)
      .send({ role: 'CREATOR' })
      .expect(200, { id: USER_A, role: 'CREATOR', ...CONSENTED });
  });

  it('rejects an unknown role and leaves the stored role unchanged', async () => {
    const res = await request(server)
      .patch('/me/role')
      .set(auth)
      .send({ role: 'ADMIN' })
      .expect(400);
    expect((res.body as { error: { code: string } }).error.code).toBe(
      'VALIDATION_FAILED',
    );
    await request(server)
      .get('/me')
      .set(auth)
      .expect(200, { id: USER_A, role: 'CREATOR', ...CONSENTED });
  });

  it('rejects BRAND as a role', async () => {
    const res = await request(server)
      .patch('/me/role')
      .set(auth)
      .send({ role: 'BRAND' })
      .expect(400);
    expect((res.body as { error: { code: string } }).error.code).toBe(
      'VALIDATION_FAILED',
    );
    await request(server)
      .get('/me')
      .set(auth)
      .expect(200, { id: USER_A, role: 'CREATOR', ...CONSENTED });
  });

  it('rejects fields that are not in the DTO', async () => {
    const res = await request(server)
      .patch('/me/role')
      .set(auth)
      .send({ role: 'STORE', id: OTHER })
      .expect(400);
    expect((res.body as { error: { code: string } }).error.code).toBe(
      'VALIDATION_FAILED',
    );
    // 거절됐으니 역할은 그대로이고, 다른 사용자 행도 생기지 않는다.
    await request(server)
      .get('/me')
      .set(auth)
      .expect(200, { id: USER_A, role: 'CREATOR', ...CONSENTED });
    expect(await prisma.user.findUnique({ where: { id: OTHER } })).toBeNull();
  });

  // 광고주 통합으로 역할이 비워진 옛 브랜드 계정(설계 Review Focus 3). 소프트 삭제된 브랜드 프로필과
  // 브랜드 역할로 받은 옛 알림이 남아 있어도 광고주(STORE)를 고르고 가게를 만드는 길이 막히지 않아야 한다.
  it('lets a former brand account choose STORE and register a store', async () => {
    const authB = { Authorization: 'Bearer user-b' };
    await prisma.user.create({ data: { id: OTHER, role: null } });
    await prisma.brandProfile.create({
      data: {
        userId: OTHER,
        name: '느린결',
        industry: 'ACCESSORY',
        deletedAt: new Date(),
      },
    });
    await prisma.notification.create({
      data: {
        userId: OTHER,
        role: 'BRAND',
        kind: 'PAYMENT_FUNDED',
        tab: null,
        params: {},
        targetKind: 'COLLABORATION',
        targetId: '44444444-4444-4444-8444-444444444444',
      },
    });

    await request(server)
      .get('/me')
      .set(authB)
      .expect(200, { id: OTHER, role: null, ...CONSENTED });
    await request(server)
      .patch('/me/role')
      .set(authB)
      .send({ role: 'STORE' })
      .expect(200, { id: OTHER, role: 'STORE', ...CONSENTED });
    const res = await request(server)
      .post('/stores/me/analyze')
      .set(authB)
      .send({
        links: [
          { kind: 'NAVER_MAP', url: 'https://map.naver.com/p/entry/place/1' },
        ],
      })
      .expect(200);
    expect(
      (res.body as { store: { status: string; name: string } }).store,
    ).toMatchObject({ status: 'DRAFT', name: '한그릇 라멘' });
    expect(await prisma.store.count({ where: { ownerId: OTHER } })).toBe(1);

    // 브랜드 역할로 받은 옛 알림은 가게 알림함에 섞이지 않는다.
    const inbox = await request(server)
      .get('/notifications')
      .set(authB)
      .expect(200);
    expect((inbox.body as { items: unknown[] }).items).toEqual([]);
    const unread = await request(server)
      .get('/notifications/unread-count')
      .set(authB)
      .expect(200);
    expect((unread.body as { count: number }).count).toBe(0);
  });

  it('still serves /health without a token', async () => {
    await request(server).get('/health').expect(200);
  });
});
