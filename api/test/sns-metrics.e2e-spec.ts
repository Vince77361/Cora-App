import { randomUUID } from 'node:crypto';
import type { Server } from 'http';
import { INestApplication } from '@nestjs/common';
import { PrismaClient, SnsPlatform } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { SecretBox } from '../src/core/common/crypto/secret-box';
import { JobScheduler } from '../src/core/jobs/job-scheduler';
import { SettlementsService } from '../src/money/settlements/settlements.service';
import { SnsReadFailedError } from '../src/matching/sns-metrics/view-read-errors';
import { SNS_SECRET_BOX } from '../src/matching/sns-metrics/sns-secret-box';
import { createOffer } from './helpers/create-offer';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { USER_A } from './support/fake-token-verifier';

const auth = { Authorization: 'Bearer user-a' };
// 한국 시간 낮 12시(화): 방해 금지 시간이 아니다.
const T0 = new Date('2026-12-01T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
// 시험용 SNS 토큰 키: 실제 비밀값이 아니고 PAYOUT_ACCOUNT_KEY(setup-env)와 다르다.
const TEST_SNS_TOKEN_KEY = Buffer.alloc(32, 9).toString('base64');

jest.setTimeout(30000);

describe('sns metrics in settlements', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let clock: FakeClock;
  let scheduler: FakeJobScheduler;
  let settlements: SettlementsService;
  let box: SecretBox;
  let previousKey: string | undefined;
  let previousEnabled: string | undefined;

  const collaborationOf = (id: string) =>
    prisma.collaboration.findUniqueOrThrow({ where: { id } });
  const snapshotsOf = (id: string) =>
    prisma.viewSnapshot.findMany({
      where: { collaborationId: id },
      orderBy: { dayIndex: 'asc' },
    });
  const evidenceRequests = () =>
    prisma.notification.count({ where: { kind: 'VIEW_EVIDENCE_REQUESTED' } });
  const at = (day: number) => clock.set(new Date(T0.getTime() + day * DAY));

  // 가짜 지표 어댑터는 `${핸들} ${postKey}`에서 시나리오를 읽으므로 핸들에 시나리오를 넣는다.
  async function connect(platform: SnsPlatform, handle: string): Promise<void> {
    // 시험마다 DB를 비우므로 연결을 먼저 넣는 시험도 크리에이터가 있어야 한다(seed도 같은 upsert를 한다).
    await prisma.user.upsert({
      where: { id: USER_A },
      update: { role: 'CREATOR' },
      create: { id: USER_A, role: 'CREATOR' },
    });
    await prisma.snsConnection.create({
      data: {
        creatorId: USER_A,
        platform,
        externalAccountId: `ext-${handle}`,
        handle,
        scopes: [],
        accessTokenEnc: box.seal(`fake:${handle}`),
        consentedAt: T0,
      },
    });
  }

  // 가게 오퍼 협업 하나를 DB에 바로 만든다. 조회수 수당(1,000회당 10,000원, 상한 100,000원)만 있다.
  // COUNTING이면 제출을 마친 상태(주소·게시물·측정 기간)로 만든다.
  async function seed(
    over: {
      stage: 'FUNDED' | 'COUNTING';
      platform?: SnsPlatform;
      postKey?: string;
      submittedUrl?: string;
    } = { stage: 'FUNDED' },
  ): Promise<{ collaborationId: string }> {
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
    await prisma.user.upsert({
      where: { id: USER_A },
      update: { role: 'CREATOR' },
      create: { id: USER_A, role: 'CREATOR' },
    });
    await prisma.creatorProfile.upsert({
      where: { userId: USER_A },
      update: {},
      create: { userId: USER_A, displayName: '모카', ...REGION },
    });
    await prisma.instagramConnection.upsert({
      where: { creatorId: USER_A },
      update: {},
      create: {
        creatorId: USER_A,
        handle: 'moca_daily',
        followers: 1200,
        refreshedAt: T0,
      },
    });
    const columns = {
      format: 'REELS' as const,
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
    const counting = over.stage === 'COUNTING';
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: over.stage,
        commissionerId: ownerId,
        creatorId: USER_A,
        offerId: offer.id,
        storeId: store.id,
        terms: { ...columns, pieces: 1 },
        settlementMethod: 'PER_VIEW',
        fundedAt: T0,
        submitDueAt: new Date(T0.getTime() + 14 * DAY),
        ...(counting
          ? {
              submittedUrl: over.submittedUrl,
              submittedAt: T0,
              countingEndsAt: new Date(T0.getTime() + 7 * DAY),
              platform: over.platform,
              postKey: over.postKey,
            }
          : {}),
      },
    });
    return { collaborationId: collaboration.id };
  }

  beforeAll(async () => {
    // 앱이 만들어질 때 SNS_TOKEN_KEY를 읽어 토큰 상자를 만든다. 다른 시험에 새지 않게 끝나면 되돌린다.
    previousKey = process.env.SNS_TOKEN_KEY;
    process.env.SNS_TOKEN_KEY = TEST_SNS_TOKEN_KEY;
    // 새 길로 읽는 플랫폼(3단계부터 인스타그램 포함)은 플랫폼 게이트가 열려 있어야 탄다(SNS_TOKEN_KEY와 같은 방식으로 되돌린다).
    previousEnabled = process.env.SNS_PLATFORMS_ENABLED;
    process.env.SNS_PLATFORMS_ENABLED = 'INSTAGRAM,TIKTOK,THREADS';
    prisma = new PrismaClient();
    // SNS_PLATFORMS_ENABLED는 AppModule을 불러오는 순간 설정으로 굳으므로, 값을 정한 뒤에야 가져온다(위쪽 import로 두면 늦다).
    const helpers =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('./helpers/create-test-app') as typeof import('./helpers/create-test-app');
    app = await helpers.createTestApp();
    clock = app.get<FakeClock>(Clock);
    scheduler = app.get<FakeJobScheduler>(JobScheduler);
    settlements = app.get(SettlementsService);
    box = app.get<SecretBox>(SNS_SECRET_BOX, { strict: false });
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    scheduler.jobs.length = 0;
    clock.set(T0);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    if (previousKey === undefined) delete process.env.SNS_TOKEN_KEY;
    else process.env.SNS_TOKEN_KEY = previousKey;
    if (previousEnabled === undefined) delete process.env.SNS_PLATFORMS_ENABLED;
    else process.env.SNS_PLATFORMS_ENABLED = previousEnabled;
  });

  describe('Instagram reads through the connected account', () => {
    it('records platform and post key on submission and stores views with metrics', async () => {
      // 3단계: 인스타그램도 연결 계정으로 새 길(PlatformMetricsPort)에서 읽는다. 가짜 지표는 게시물 키의 views-N을 읽는다.
      await connect('INSTAGRAM', 'moca_daily');
      const s = await seed({ stage: 'FUNDED' });

      await request(app.getHttpServer() as Server)
        .post(`/collaborations/${s.collaborationId}/submission`)
        .set(auth)
        .send({ url: 'https://www.instagram.com/reel/views-4320/' })
        .expect(200);

      const collaboration = await collaborationOf(s.collaborationId);
      expect(collaboration.platform).toBe('INSTAGRAM');
      expect(collaboration.postKey).toBe('views-4320');

      await scheduler.runDue(T0);
      const [snapshot] = await snapshotsOf(s.collaborationId);
      expect(snapshot).toMatchObject({ dayIndex: 0, views: 4320 });
      expect(snapshot.metrics).toMatchObject({ v: 1, platform: 'INSTAGRAM' });
      expect(JSON.stringify(snapshot.metrics)).not.toContain('fake:');
    });
  });

  describe('TikTok and Threads read through the connected account', () => {
    it('stores views, secondary metrics and anomalies for TikTok, using the previous day for the daily jump', async () => {
      const handle = 'haru-views-5000-likes-4';
      await connect('TIKTOK', handle);
      const s = await seed({
        stage: 'COUNTING',
        platform: 'TIKTOK',
        postKey: '7123456789',
        submittedUrl: 'https://www.tiktok.com/@haru/video/7123456789',
      });
      await prisma.viewSnapshot.create({
        data: {
          collaborationId: s.collaborationId,
          dayIndex: 0,
          views: 400,
          takenAt: T0,
        },
      });
      at(1);

      await settlements.takeSnapshot(s.collaborationId, 1);

      const rows = await snapshotsOf(s.collaborationId);
      expect(rows).toHaveLength(2);
      expect(rows[1]).toMatchObject({ dayIndex: 1, views: 5000 });
      expect(rows[1].metrics).toMatchObject({
        v: 1,
        platform: 'TIKTOK',
        viewsMetricName: 'view_count',
        likes: 4,
        anomalies: ['LOW_ENGAGEMENT', 'DAILY_JUMP'],
      });
      // 토큰은 어디에도 저장되거나 새지 않는다: 스냅샷 JSON에는 지표만 있다.
      expect(JSON.stringify(rows[1].metrics)).not.toContain('fake:');
    });

    it('stores views and Threads-specific metrics', async () => {
      await connect('THREADS', 'haru-views-3000-likes-200');
      const s = await seed({
        stage: 'COUNTING',
        platform: 'THREADS',
        postKey: 'CzAbC123',
        submittedUrl: 'https://www.threads.com/@haru/post/CzAbC123',
      });

      await settlements.takeSnapshot(s.collaborationId, 0);

      const [row] = await snapshotsOf(s.collaborationId);
      expect(row.views).toBe(3000);
      expect(row.metrics).toMatchObject({
        v: 1,
        platform: 'THREADS',
        viewsMetricName: 'views',
        likes: 200,
        replies: 20,
        reposts: 10,
        quotes: 4,
        anomalies: [],
      });
    });

    it('stores null views and null metrics when the metric is unavailable', async () => {
      await connect('TIKTOK', 'haru-unavailable');
      const s = await seed({
        stage: 'COUNTING',
        platform: 'TIKTOK',
        postKey: '7123456789',
        submittedUrl: 'https://www.tiktok.com/@haru/video/7123456789',
      });

      await settlements.takeSnapshot(s.collaborationId, 0);

      const [row] = await snapshotsOf(s.collaborationId);
      expect(row.views).toBeNull();
      expect(row.metrics).toBeNull();
    });

    it('stores null views when no account is connected', async () => {
      const s = await seed({
        stage: 'COUNTING',
        platform: 'TIKTOK',
        postKey: '7123456789',
        submittedUrl: 'https://www.tiktok.com/@haru/video/7123456789',
      });

      await settlements.takeSnapshot(s.collaborationId, 0);

      const [row] = await snapshotsOf(s.collaborationId);
      expect(row.views).toBeNull();
      expect(row.metrics).toBeNull();
    });

    it('asks for a capture after three days with an expired token and never halts', async () => {
      await connect('TIKTOK', 'haru-expired');
      const s = await seed({
        stage: 'COUNTING',
        platform: 'TIKTOK',
        postKey: '7123456789',
        submittedUrl: 'https://www.tiktok.com/@haru/video/7123456789',
      });

      await settlements.takeSnapshot(s.collaborationId, 0);
      at(1);
      await settlements.takeSnapshot(s.collaborationId, 1);
      // 이틀 읽지 못했다: 아직 요청하지 않는다.
      expect(await evidenceRequests()).toBe(0);

      at(2);
      await settlements.takeSnapshot(s.collaborationId, 2);

      const rows = await snapshotsOf(s.collaborationId);
      expect(rows.map((r) => r.views)).toEqual([null, null, null]);
      expect(await evidenceRequests()).toBe(1);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
    });

    it('rethrows a rate limit for the queue to retry and records a null day on the final attempt', async () => {
      await connect('THREADS', 'haru-ratelimited');
      const s = await seed({
        stage: 'COUNTING',
        platform: 'THREADS',
        postKey: 'CzAbC123',
        submittedUrl: 'https://www.threads.com/@haru/post/CzAbC123',
      });

      await expect(
        settlements.takeSnapshot(s.collaborationId, 0, { finalAttempt: false }),
      ).rejects.toThrow(SnsReadFailedError);
      expect(await snapshotsOf(s.collaborationId)).toHaveLength(0);

      await settlements.takeSnapshot(s.collaborationId, 0, {
        finalAttempt: true,
      });
      const [row] = await snapshotsOf(s.collaborationId);
      expect(row.views).toBeNull();
      expect(row.metrics).toBeNull();
    });
  });
});
