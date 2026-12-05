import { randomUUID } from 'node:crypto';
import type { Server } from 'http';
import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { SecretBox } from '../src/core/common/crypto/secret-box';
import { JobHandlerRegistry } from '../src/core/jobs/job-handler-registry';
import { SNS_SECRET_BOX } from '../src/matching/sns-metrics/sns-secret-box';
import { createOffer } from './helpers/create-offer';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { OTHER, USER_A } from './support/fake-token-verifier';

const authA = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
// 한국 시간 낮 12시(화).
const T0 = new Date('2026-12-01T03:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
// 시험용 SNS 토큰 키: 실제 비밀값이 아니고 PAYOUT_ACCOUNT_KEY(setup-env)와 다르다.
const TEST_SNS_TOKEN_KEY = Buffer.alloc(32, 9).toString('base64');
const SIGNED = { 'x-fake-sns-signature': 'fake-signed' };
const BAD_SIGNATURE = '요청의 서명이 올바르지 않아요.';

jest.setTimeout(60000);

interface ConnectionBody {
  platform: string;
  handle: string;
  status: string;
  connectedAt: string;
}
interface ErrorBody {
  error: { code: string; message: string };
}

const httpOf = (app: INestApplication): Server => app.getHttpServer() as Server;

// SNS_PLATFORMS_ENABLED는 AppModule을 불러오는 순간 설정으로 굳는다(ConfigModule.forRoot가 그때 검증한다).
// 그래서 값을 정한 뒤에 앱 도우미를 가져오고(이 파일 위쪽 import로 두면 늦다), 끝나면 환경 값을 되돌려 다른 파일에 새지 않게 한다.
// 이미 한 번 가져왔으면 modules를 비우고 다시 가져와 새 값을 읽게 한다.
let imported = false;
async function createAppWith(
  env: Record<string, string>,
): Promise<INestApplication> {
  const previous: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    previous[key] = process.env[key];
    process.env[key] = value;
  }
  try {
    if (imported) jest.resetModules();
    imported = true;
    const helpers =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('./helpers/create-test-app') as typeof import('./helpers/create-test-app');
    return await helpers.createTestApp();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

describe('sns connections and callbacks', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let clock: FakeClock;
  let box: SecretBox;

  const server = () => httpOf(app);
  const stateOf = (connectUrl: string): string => {
    const state = new URL(connectUrl).searchParams.get('state');
    if (state === null) throw new Error('no state in connectUrl');
    return state;
  };
  const messageOf = (res: request.Response) =>
    (res.body as ErrorBody).error.message;

  // begin → complete를 실제 흐름대로 지난다(begin이 준 주소의 state를 그대로 완료에 넘긴다).
  async function connect(
    platform: 'tiktok' | 'threads',
    code: string,
    auth: Record<string, string> = authA,
  ): Promise<ConnectionBody> {
    const begun = await request(server())
      .post(`/sns/connections/${platform}/connect`)
      .set(auth)
      .expect(200);
    const res = await request(server())
      .post(`/sns/connections/${platform}/connect/complete`)
      .set(auth)
      .send({
        code,
        state: stateOf((begun.body as { connectUrl: string }).connectUrl),
      })
      .expect(200);
    return res.body as ConnectionBody;
  }

  const rowsOf = (platform: 'TIKTOK' | 'THREADS') =>
    prisma.snsConnection.findMany({
      where: { platform },
      orderBy: { createdAt: 'asc' },
    });

  // 가짜 연결 어댑터는 코드를 그대로 계정 아이디 뒤에 붙인다(fake-{플랫폼}-{코드}).
  const fakeAccountId = (platform: string, code: string) =>
    `fake-${platform}-${code}`;

  const callback = (
    platform: string,
    kind: 'deauthorize' | 'data-deletion',
    externalAccountId: string,
    headers: Record<string, string> = SIGNED,
  ) =>
    request(server())
      .post(`/sns/callbacks/${platform}/${kind}`)
      .set('content-type', 'application/json')
      .set(headers)
      .send(JSON.stringify({ externalAccountId }));

  // 협업을 DB에 바로 만든다. 서비스는 실제 listStagesWithTermsForCreator로 읽으므로 모의 없이 이 행을 본다.
  async function seedTikTokCollaboration(): Promise<void> {
    const ownerId = randomUUID();
    await prisma.user.create({ data: { id: ownerId, role: 'STORE' } });
    const store = await prisma.store.create({
      data: {
        ownerId,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '하루 한 컵',
        neighborhood: '성수동',
        ...REGION,
        defaultFormat: 'REELS',
        publishedAt: T0,
      },
    });
    const columns = {
      format: 'TIKTOK_VIDEO' as const,
      voucherName: null,
      voucherValue: null,
      voucherPeople: null,
      fixedCash: 0,
      viewRatePerThousand: 10000,
      perViewCap: 100000,
      usageRights: 'STORE_REPOST_3M' as const,
    };
    const offer = await createOffer(prisma, {
      storeId: store.id,
      creatorId: USER_A,
      ...columns,
      status: 'ACCEPTED',
      expiresAt: new Date(T0.getTime() + 7 * DAY),
      createdAt: T0,
      acceptedAt: T0,
    });
    await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'FUNDED',
        commissionerId: ownerId,
        creatorId: USER_A,
        offerId: offer.id,
        storeId: store.id,
        terms: { ...columns, pieces: 1 },
        settlementMethod: 'PER_VIEW',
        fundedAt: T0,
        submitDueAt: new Date(T0.getTime() + 14 * DAY),
      },
    });
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    // 두 플랫폼을 연 앱. 닫힌 경우는 시험 안에서 따로 만든다.
    app = await createAppWith({
      SNS_PLATFORMS_ENABLED: 'TIKTOK,THREADS',
      SNS_TOKEN_KEY: TEST_SNS_TOKEN_KEY,
    });
    clock = app.get<FakeClock>(Clock);
    box = app.get<SecretBox>(SNS_SECRET_BOX, { strict: false });
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(T0);
    // 시험마다 DB를 비우므로 두 크리에이터를 다시 만든다.
    for (const id of [USER_A, OTHER]) {
      await prisma.user.create({ data: { id, role: 'CREATOR' } });
    }
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('connect and list', () => {
    it('connects a TikTok account through begin and complete', async () => {
      const connected = await connect('tiktok', 'haru_daily');

      expect(connected).toEqual({
        platform: 'TIKTOK',
        handle: 'haru_daily',
        status: 'ACTIVE',
        connectedAt: T0.toISOString(),
      });
      const [row] = await rowsOf('TIKTOK');
      expect(row).toMatchObject({
        creatorId: USER_A,
        externalAccountId: fakeAccountId('tiktok', 'haru_daily'),
        status: 'ACTIVE',
      });
      // 토큰은 봉한 값으로만 저장된다: 평문이 아니고, 키로 열면 원래 값이 나온다.
      expect(row.accessTokenEnc).not.toBeNull();
      expect(row.accessTokenEnc).not.toContain('haru_daily');
      expect(box.open(row.accessTokenEnc as string)).toBe('fake:haru_daily');
      expect(row.refreshTokenEnc).not.toBeNull();
      expect(box.open(row.refreshTokenEnc as string)).toBe(
        'fakerefresh:haru_daily',
      );
    });

    it('lists my live connections without token fields', async () => {
      await connect('tiktok', 'haru_daily');
      await connect('threads', 'haru_threads');
      await connect('threads', 'someone_else', authB);

      const res = await request(server())
        .get('/sns/connections')
        .set(authA)
        .expect(200);

      const body = res.body as ConnectionBody[];
      expect(body).toHaveLength(2);
      expect(body.map((c) => c.platform).sort()).toEqual(['THREADS', 'TIKTOK']);
      for (const c of body) {
        expect(Object.keys(c).sort()).toEqual([
          'connectedAt',
          'handle',
          'platform',
          'status',
        ]);
      }
      const text = JSON.stringify(res.body);
      expect(text).not.toMatch(/token|Enc|externalAccountId|fake:/i);
    });

    it("rejects completing with another user's state", async () => {
      const begun = await request(server())
        .post('/sns/connections/tiktok/connect')
        .set(authB)
        .expect(200);

      const res = await request(server())
        .post('/sns/connections/tiktok/connect/complete')
        .set(authA)
        .send({
          code: 'haru_daily',
          state: stateOf((begun.body as { connectUrl: string }).connectUrl),
        })
        .expect(400);

      expect(messageOf(res)).toBe('연결을 다시 시작해 주세요.');
      expect(await rowsOf('TIKTOK')).toHaveLength(0);
    });

    it('rejects an unknown platform path with 404', async () => {
      const res = await request(server())
        .post('/sns/connections/youtube/connect')
        .set(authA)
        .expect(404);
      expect(messageOf(res)).toBe('플랫폼을 찾을 수 없어요.');
      await request(server())
        .delete('/sns/connections/youtube')
        .set(authA)
        .expect(404);
    });

    it('rejects instagram on the new connect path with 404', async () => {
      const res = await request(server())
        .post('/sns/connections/instagram/connect')
        .set(authA)
        .expect(404);
      expect(messageOf(res)).toBe('플랫폼을 찾을 수 없어요.');
      await request(server())
        .post('/sns/connections/instagram/connect/complete')
        .set(authA)
        .send({ code: 'x', state: 'y' })
        .expect(404);
      // 콜백도 인스타그램은 받지 않는다(설계 B4): 서명이 맞아도 404다.
      await callback('instagram', 'deauthorize', 'whatever').expect(404);
      await callback('instagram', 'data-deletion', 'whatever').expect(404);
    });

    it('refuses to begin while TikTok is closed', async () => {
      const closed = await createAppWith({
        SNS_PLATFORMS_ENABLED: 'THREADS',
        SNS_TOKEN_KEY: TEST_SNS_TOKEN_KEY,
      });
      try {
        const res = await request(httpOf(closed))
          .post('/sns/connections/tiktok/connect')
          .set(authA)
          .expect(409);
        expect(messageOf(res)).toBe('아직 연결할 수 없는 플랫폼이에요.');
        // 열려 있는 플랫폼은 같은 앱에서 그대로 된다.
        await request(httpOf(closed))
          .post('/sns/connections/threads/connect')
          .set(authA)
          .expect(200);
      } finally {
        await closed.close();
      }
    });
  });

  describe('disconnect', () => {
    it('disconnects and hides the connection from the list', async () => {
      await connect('tiktok', 'haru_daily');

      await request(server())
        .delete('/sns/connections/tiktok')
        .set(authA)
        .expect(204);

      const res = await request(server())
        .get('/sns/connections')
        .set(authA)
        .expect(200);
      expect(res.body).toEqual([]);
      const [row] = await rowsOf('TIKTOK');
      expect(row).toMatchObject({
        status: 'REVOKED',
        accessTokenEnc: null,
        refreshTokenEnc: null,
        deletedAt: null,
      });
      // 이미 해제한 연결을 다시 해제하면 연결 없음이다.
      const again = await request(server())
        .delete('/sns/connections/tiktok')
        .set(authA)
        .expect(404);
      expect(messageOf(again)).toBe('연결된 계정이 없어요.');
    });

    it('refuses to disconnect while a TikTok collaboration holds money', async () => {
      await connect('tiktok', 'haru_daily');
      await seedTikTokCollaboration();

      const res = await request(server())
        .delete('/sns/connections/tiktok')
        .set(authA)
        .expect(409);

      expect(messageOf(res)).toBe(
        '진행 중인 협업이 있어 지금은 연동을 해제할 수 없어요.',
      );
      const [row] = await rowsOf('TIKTOK');
      expect(row.status).toBe('ACTIVE');
      expect(row.accessTokenEnc).not.toBeNull();
      // 다른 플랫폼의 연결은 그 협업과 상관없이 해제할 수 있다.
      await connect('threads', 'haru_threads');
      await request(server())
        .delete('/sns/connections/threads')
        .set(authA)
        .expect(204);
    });
  });

  describe('platform callbacks', () => {
    it('revokes on a fake-signed deauthorize callback', async () => {
      await connect('tiktok', 'haru_daily');

      const res = await callback(
        'tiktok',
        'deauthorize',
        fakeAccountId('tiktok', 'haru_daily'),
      ).expect(200);

      expect(res.body).toEqual({});
      const [row] = await rowsOf('TIKTOK');
      expect(row).toMatchObject({
        status: 'REVOKED',
        accessTokenEnc: null,
        refreshTokenEnc: null,
        lastErrorCode: 'PLATFORM_DEAUTHORIZED',
        deletedAt: null,
      });
      const list = await request(server())
        .get('/sns/connections')
        .set(authA)
        .expect(200);
      expect(list.body).toEqual([]);
    });

    it('answers a data deletion callback with a status url and confirmation code', async () => {
      await connect('threads', 'haru_threads');

      const res = await callback(
        'threads',
        'data-deletion',
        fakeAccountId('threads', 'haru_threads'),
      ).expect(200);

      const body = res.body as { url: string; confirmation_code: string };
      expect(Object.keys(body).sort()).toEqual(['confirmation_code', 'url']);
      expect(body.confirmation_code).toMatch(/^[0-9a-f]{32}$/);
      expect(body.url).toMatch(
        new RegExp(`/sns/data-deletion/${body.confirmation_code}$`),
      );
      const [row] = await rowsOf('THREADS');
      expect(row).toMatchObject({
        status: 'REVOKED',
        accessTokenEnc: null,
        lastErrorCode: 'DATA_DELETION',
      });
      expect(row.deletedAt).toEqual(T0);
    });

    it('soft-deletes an earlier revoked connection of the same account on a data deletion callback', async () => {
      // 크리에이터 B가 연결했다가 해제한 계정을 크리에이터 A가 이어서 연결한 경우(해제된 행은 계정을 놓은 것이라 가능하다).
      await connect('threads', 'shared_account', authB);
      await request(server())
        .delete('/sns/connections/threads')
        .set(authB)
        .expect(204);
      await connect('threads', 'shared_account', authA);
      const accountId = fakeAccountId('threads', 'shared_account');
      expect(await rowsOf('THREADS')).toHaveLength(2);

      await callback('threads', 'data-deletion', accountId).expect(200);

      const rows = await rowsOf('THREADS');
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row.status).toBe('REVOKED');
        expect(row.accessTokenEnc).toBeNull();
        expect(row.deletedAt).toEqual(T0);
      }
    });

    it('rejects an unsigned callback with 401', async () => {
      await connect('tiktok', 'haru_daily');
      const accountId = fakeAccountId('tiktok', 'haru_daily');

      const deauth = await callback(
        'tiktok',
        'deauthorize',
        accountId,
        {},
      ).expect(401);
      expect(messageOf(deauth)).toBe(BAD_SIGNATURE);
      const deletion = await callback('tiktok', 'data-deletion', accountId, {
        'x-fake-sns-signature': 'forged',
      }).expect(401);
      expect(messageOf(deletion)).toBe(BAD_SIGNATURE);
      // 빈 본문도 죽지 않고 401이다.
      await request(server())
        .post('/sns/callbacks/tiktok/deauthorize')
        .set(SIGNED)
        .expect(401);

      const [row] = await rowsOf('TIKTOK');
      expect(row.status).toBe('ACTIVE');
      expect(await prisma.snsDataDeletionRequest.count()).toBe(0);
    });

    it('reports COMPLETED for the confirmation code', async () => {
      const res = await callback(
        'threads',
        'data-deletion',
        fakeAccountId('threads', 'nobody'),
      ).expect(200);
      const code = (res.body as { confirmation_code: string })
        .confirmation_code;

      // 로그인 없이 열린 주소다(Meta 화면에서 사용자가 연다).
      const status = await request(server())
        .get(`/sns/data-deletion/${code}`)
        .expect(200);
      expect(status.body).toEqual({ status: 'COMPLETED' });

      await request(server())
        .get(`/sns/data-deletion/${'0'.repeat(32)}`)
        .expect(404);
      await request(server()).get('/sns/data-deletion/not-a-code').expect(404);
    });
  });

  describe('daily token refresh', () => {
    it('refreshDue moves a connection whose refresh is rejected to NEEDS_RECONNECT', async () => {
      // 가짜 연결 어댑터는 토큰에 expired가 들어 있으면 갱신을 거절한다(핸들이 곧 토큰 값이다).
      await connect('tiktok', 'haru_expired');
      // 틱톡 access는 24시간이라 22시간이 지나면 갱신 기준(2시간 미만) 안이다.
      clock.advance(23 * HOUR);

      await app.get(JobHandlerRegistry).run('sns-token-refresh', {});

      const [row] = await rowsOf('TIKTOK');
      expect(row).toMatchObject({
        status: 'NEEDS_RECONNECT',
        lastErrorCode: 'TOKEN_EXPIRED',
      });
      const list = await request(server())
        .get('/sns/connections')
        .set(authA)
        .expect(200);
      expect((list.body as ConnectionBody[])[0]).toMatchObject({
        platform: 'TIKTOK',
        status: 'NEEDS_RECONNECT',
      });
    });
  });
});
