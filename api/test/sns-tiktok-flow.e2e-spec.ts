import { randomUUID } from 'node:crypto';
import type { Server } from 'http';
import { INestApplication } from '@nestjs/common';
import { ContentFormat, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import {
  PlatformMetricsPort,
  SnsRateLimitedError,
} from '../src/core/integrations/platform-metrics';
import { JobScheduler } from '../src/core/jobs/job-scheduler';
import { createOffer } from './helpers/create-offer';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { OTHER, USER_A } from './support/fake-token-verifier';

const authA = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
// 한국 시간 낮 12시(화): 방해 금지 시간이 아니다.
const T0 = new Date('2026-12-01T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
// 시험용 SNS 토큰 키: 실제 비밀값이 아니고 PAYOUT_ACCOUNT_KEY(setup-env)와 다르다.
const TEST_SNS_TOKEN_KEY = Buffer.alloc(32, 9).toString('base64');
const TIKTOK_VIDEO_ID = '7300000000000000001';
const TIKTOK_URL = `https://www.tiktok.com/@anyone/video/${TIKTOK_VIDEO_ID}`;
const TIKTOK_URL_OTHER_USER = `https://www.tiktok.com/@someone_else/video/${TIKTOK_VIDEO_ID}`;
const REUSED = '이미 다른 협업에 쓰인 게시물이에요.';
const NOT_OWN = '내 계정의 게시물만 제출할 수 있어요.';
const PER_VIEW = { perView: { ratePerThousand: 2000, cap: 60000 } };

jest.setTimeout(60000);

interface ErrorBody {
  error: { code: string; message: string };
}
interface ReceivedBody {
  id: string;
  collaborationId: string | null;
  view: string;
  needsInstagram: boolean;
  requiredConnection: string | null;
}

const httpOf = (app: INestApplication): Server => app.getHttpServer() as Server;

// SNS_PLATFORMS_ENABLED는 AppModule을 불러오는 순간 설정으로 굳는다. 값을 정한 뒤에 앱 도우미를 가져오고,
// 끝나면 환경 값을 되돌려 다른 파일에 새지 않게 한다(sns-connections e2e와 같은 방식).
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

describe('sns tiktok flow', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let clock: FakeClock;
  let scheduler: FakeJobScheduler;
  let storeId: string;

  const server = () => httpOf(app);
  const messageOf = (res: request.Response) =>
    (res.body as ErrorBody).error.message;
  const codeOf = (res: request.Response) => (res.body as ErrorBody).error.code;
  const stateOf = (connectUrl: string): string => {
    const state = new URL(connectUrl).searchParams.get('state');
    if (state === null) throw new Error('no state in connectUrl');
    return state;
  };

  // begin → complete를 실제 흐름대로 지난다(가짜 어댑터는 코드를 그대로 계정 아이디로 쓴다).
  async function connect(
    platform: 'instagram' | 'tiktok' | 'threads',
    code: string,
  ): Promise<void> {
    const begun = await request(server())
      .post(`/sns/connections/${platform}/connect`)
      .set(authA)
      .expect(200);
    await request(server())
      .post(`/sns/connections/${platform}/connect/complete`)
      .set(authA)
      .send({
        code,
        state: stateOf((begun.body as { connectUrl: string }).connectUrl),
      })
      .expect(200);
  }

  const submit = (collaborationId: string, url: string) =>
    request(server())
      .post(`/collaborations/${collaborationId}/submission`)
      .set(authA)
      .send({ url });
  const sendOffer = (
    target: INestApplication,
    format: ContentFormat,
    reward: Record<string, unknown>,
  ) =>
    request(httpOf(target))
      .post('/offers')
      .set(authB)
      .send({ creatorId: USER_A, format, reward });
  const received = async (): Promise<ReceivedBody[]> =>
    (
      await request(server())
        .get('/offers/received?tab=new')
        .set(authA)
        .expect(200)
    ).body as ReceivedBody[];
  const accept = (offerId: string) =>
    request(server())
      .post(`/offers/${offerId}/accept`)
      .set(authA)
      .send({ version: 1 });
  const collaborationOf = (id: string) =>
    prisma.collaboration.findUniqueOrThrow({ where: { id } });
  const snapshotsOf = (id: string) =>
    prisma.viewSnapshot.findMany({
      where: { collaborationId: id },
      orderBy: { dayIndex: 'asc' },
    });

  // 사장님이 낸 오퍼를 크리에이터가 수락한 뒤 결제까지 마쳐 돈이 보관된 상태(FUNDED)로 만든다(기존 가짜 결제 경로).
  async function fundOffer(collaborationId: string): Promise<void> {
    const paid = await request(server())
      .post(`/collaborations/${collaborationId}/payments`)
      .set(authB)
      .send({ method: 'CARD' })
      .expect(201);
    await request(server())
      .post(
        `/dev/fake-payments/${(paid.body as { paymentId: string }).paymentId}/approve`,
      )
      .set(authB)
      .send()
      .expect(200);
    expect((await collaborationOf(collaborationId)).stage).toBe('FUNDED');
  }

  // 조회수 수당 협업 하나를 DB에 바로 FUNDED로 만든다(가게는 새 사장님마다 따로, 크리에이터는 user-a).
  async function seedFunded(
    format: ContentFormat = 'TIKTOK_VIDEO',
  ): Promise<string> {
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
      format,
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
    const collaboration = await prisma.collaboration.create({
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
    return collaboration.id;
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    // 인스타그램도 3단계부터 같은 게이트를 본다. 인스타그램 흐름 시험이 있어 셋을 다 연다.
    app = await createAppWith({
      SNS_PLATFORMS_ENABLED: 'INSTAGRAM,TIKTOK,THREADS',
      SNS_TOKEN_KEY: TEST_SNS_TOKEN_KEY,
    });
    clock = app.get<FakeClock>(Clock);
    scheduler = app.get<FakeJobScheduler>(JobScheduler);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    scheduler.jobs.length = 0;
    clock.set(T0);
    // 시험마다 DB를 비우므로 크리에이터(user-a)와 공개된 가게의 사장님(user-b)을 다시 만든다.
    await prisma.user.create({ data: { id: USER_A, role: 'CREATOR' } });
    await prisma.creatorProfile.create({
      data: { userId: USER_A, displayName: '모카', ...REGION },
    });
    await prisma.user.create({ data: { id: OTHER, role: 'STORE' } });
    const store = await prisma.store.create({
      data: {
        ownerId: OTHER,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '남의 가게',
        neighborhood: '성수동',
        intro: '성수동의 작은 카페예요.',
        ...REGION,
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
        publishedAt: T0,
      },
    });
    storeId = store.id;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('runs a TikTok per-view offer from send to the first snapshot', async () => {
    const sent = await sendOffer(app, 'TIKTOK_VIDEO', PER_VIEW).expect(201);
    const offerId = (sent.body as { id: string }).id;

    // 연결 전: 받은 오퍼에 필요한 연결이 보이고 수락은 막힌다(틱톡 문구, needsInstagram은 인스타그램 형식만 가리킨다).
    const [waiting] = await received();
    expect(waiting).toMatchObject({
      id: offerId,
      requiredConnection: 'TIKTOK',
      needsInstagram: false,
    });
    const blocked = await accept(offerId).expect(409);
    expect(codeOf(blocked)).toBe('CONFLICT');
    expect(messageOf(blocked)).toBe('틱톡 계정을 연결하면 수락할 수 있어요.');
    expect(await prisma.collaboration.count()).toBe(0);

    // 연결 API로 연결한 뒤에는 같은 오퍼를 수락할 수 있다.
    await connect('tiktok', 'haru_daily');
    expect((await received())[0].requiredConnection).toBeNull();
    const accepted = (await accept(offerId).expect(200)).body as ReceivedBody;
    expect(accepted).toMatchObject({
      view: 'ACCEPTED',
      requiredConnection: null,
    });
    const collaborationId = accepted.collaborationId as string;

    await fundOffer(collaborationId);
    await submit(collaborationId, TIKTOK_URL).expect(200);
    expect(await collaborationOf(collaborationId)).toMatchObject({
      stage: 'COUNTING',
      platform: 'TIKTOK',
      postKey: TIKTOK_VIDEO_ID,
    });

    // 제출 직후의 스냅샷 작업(0일째)이 연결 계정으로 지표를 읽어 플랫폼 이름과 함께 남긴다.
    await scheduler.runDue(clock.now());
    const [snapshot] = await snapshotsOf(collaborationId);
    expect(snapshot.dayIndex).toBe(0);
    expect(snapshot.metrics).toMatchObject({ v: 1, platform: 'TIKTOK' });
  });

  it("rejects someone else's TikTok video", async () => {
    // 가짜 지표는 핸들에 notmine이 있으면 내 게시물이 아니라고 답한다.
    await connect('tiktok', 'haru_notmine');
    const collaborationId = await seedFunded();

    const res = await submit(collaborationId, TIKTOK_URL).expect(409);

    expect(codeOf(res)).toBe('CONFLICT');
    expect(messageOf(res)).toBe(NOT_OWN);
    expect(await collaborationOf(collaborationId)).toMatchObject({
      stage: 'FUNDED',
      platform: null,
      postKey: null,
    });
  });

  it('rejects the same TikTok video submitted under a different @user path', async () => {
    await connect('tiktok', 'haru_daily');
    const first = await seedFunded();
    const second = await seedFunded();
    await submit(first, TIKTOK_URL).expect(200);

    const res = await submit(second, TIKTOK_URL_OTHER_USER).expect(409);

    // 주소의 @이름이 달라도 같은 영상 id는 같은 게시물이다(postKey가 같다).
    expect(codeOf(res)).toBe('CONFLICT');
    expect(messageOf(res)).toBe(REUSED);
    expect(await collaborationOf(second)).toMatchObject({
      stage: 'FUNDED',
      platform: null,
      postKey: null,
    });
  });

  it('rejects the same Threads post under threads.net and threads.com', async () => {
    await connect('threads', 'haru_threads');
    const first = await seedFunded('THREADS_POST');
    const second = await seedFunded('THREADS_POST');
    await submit(first, 'https://www.threads.net/@haru/post/CzAbC123').expect(
      200,
    );

    const res = await submit(
      second,
      'https://www.threads.com/@other_name/post/CzAbC123',
    ).expect(409);

    expect(messageOf(res)).toBe(REUSED);
  });

  it('asks to connect first, or to reconnect, when the account is missing or unusable', async () => {
    const collaborationId = await seedFunded();

    const none = await submit(collaborationId, TIKTOK_URL).expect(409);
    expect(messageOf(none)).toBe('틱톡 계정을 먼저 연결해 주세요.');

    // 다시 연결해야 하는 연결은 연결 없음과 문구를 나눈다(설계 B3).
    await connect('tiktok', 'haru_daily');
    await prisma.snsConnection.updateMany({
      where: { creatorId: USER_A, platform: 'TIKTOK' },
      data: { status: 'NEEDS_RECONNECT' },
    });
    const stale = await submit(collaborationId, TIKTOK_URL).expect(409);
    expect(messageOf(stale)).toBe('틱톡 계정을 다시 연결해 주세요.');
    expect((await collaborationOf(collaborationId)).stage).toBe('FUNDED');
  });

  it('treats a connection that needs reconnecting as not connected when accepting', async () => {
    await connect('tiktok', 'haru_daily');
    await prisma.snsConnection.updateMany({
      where: { creatorId: USER_A, platform: 'TIKTOK' },
      data: { status: 'NEEDS_RECONNECT' },
    });
    const sent = await sendOffer(app, 'TIKTOK_VIDEO', PER_VIEW).expect(201);

    expect((await received())[0].requiredConnection).toBe('TIKTOK');
    const res = await accept((sent.body as { id: string }).id).expect(409);
    expect(messageOf(res)).toBe('틱톡 계정을 연결하면 수락할 수 있어요.');
  });

  it('returns 503 when the platform check fails temporarily', async () => {
    await connect('tiktok', 'haru_daily');
    const collaborationId = await seedFunded();
    // 가짜 소유 확인은 속도 제한을 내지 않으므로, 가짜 읽기의 ratelimited 시나리오와 같은 오류를 소유 확인에 한 번 낸다.
    const verify = jest
      .spyOn(app.get(PlatformMetricsPort), 'verifyOwnership')
      .mockRejectedValueOnce(new SnsRateLimitedError(60));

    const res = await submit(collaborationId, TIKTOK_URL).expect(503);

    verify.mockRestore();
    expect(codeOf(res)).toBe('UNAVAILABLE');
    expect(messageOf(res)).toBe(
      '지금은 게시물을 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요.',
    );
    // 일시 오류로 협업은 바뀌지 않아 잠시 뒤 다시 제출할 수 있다.
    expect(await collaborationOf(collaborationId)).toMatchObject({
      stage: 'FUNDED',
      platform: null,
    });
    await submit(collaborationId, TIKTOK_URL).expect(200);
  });

  it('rejects per-view pay on a Threads offer while Threads is closed', async () => {
    const closed = await createAppWith({
      SNS_PLATFORMS_ENABLED: 'TIKTOK',
      SNS_TOKEN_KEY: TEST_SNS_TOKEN_KEY,
    });
    try {
      const res = await sendOffer(closed, 'THREADS_POST', PER_VIEW).expect(400);
      expect(codeOf(res)).toBe('VALIDATION_FAILED');
      expect(messageOf(res)).toBe('아직 조회수 수당을 쓸 수 없는 형식이에요.');
      expect(await prisma.offer.count({ where: { storeId } })).toBe(0);

      // 조회수 수당이 없는 스레드 오퍼는 닫혀 있어도 보낼 수 있다(연결을 요구하지 않는다).
      await sendOffer(closed, 'THREADS_POST', { voucher: {} }).expect(201);
    } finally {
      await closed.close();
    }
  });

  it('runs an Instagram reels offer through the same connection and metrics path', async () => {
    const sent = await sendOffer(app, 'REELS', PER_VIEW).expect(201);
    const offerId = (sent.body as { id: string }).id;

    const [waiting] = await received();
    expect(waiting).toMatchObject({
      needsInstagram: true,
      requiredConnection: 'INSTAGRAM',
    });
    const blocked = await accept(offerId).expect(409);
    expect(messageOf(blocked)).toBe('인스타그램을 연동하면 수락할 수 있어요.');

    // 인스타그램도 3단계부터 같은 연결 API로 연결한다. 틱톡 연결은 필요 없다.
    await connect('instagram', 'haru_cafe');
    const accepted = (await accept(offerId).expect(200)).body as ReceivedBody;
    expect(accepted).toMatchObject({
      view: 'ACCEPTED',
      needsInstagram: false,
      requiredConnection: null,
    });
    const collaborationId = accepted.collaborationId as string;

    await fundOffer(collaborationId);
    // 가짜 지표는 게시물 키의 views-N을 조회수로 읽는다.
    await submit(
      collaborationId,
      'https://www.instagram.com/reel/views-4320/',
    ).expect(200);
    expect(await collaborationOf(collaborationId)).toMatchObject({
      platform: 'INSTAGRAM',
      postKey: 'views-4320',
    });

    // 새 길의 스냅샷은 조회수와 함께 지표 JSON을 남긴다.
    await scheduler.runDue(clock.now());
    const [snapshot] = await snapshotsOf(collaborationId);
    expect(snapshot).toMatchObject({ dayIndex: 0, views: 4320 });
    expect(snapshot.metrics).toMatchObject({ v: 1, platform: 'INSTAGRAM' });
  });
});
