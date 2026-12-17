import { randomUUID } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import {
  CollaborationStage,
  ContentFormat,
  PrismaClient,
} from '@prisma/client';
import request from 'supertest';
import { scheduleSubmissionDeadlineJobs } from '../src/collab/collaborations/collaboration-jobs';
import {
  CollaborationsService,
  cancelRefundKey,
} from '../src/collab/collaborations/collaborations.service';
import { StoreResultService } from '../src/collab/collaborations/store-result.service';
import { Clock } from '../src/core/common/clock';
import { AppError } from '../src/core/common/errors/app-error';
import { FakePaymentAdapter } from '../src/core/integrations/payment/fake-payment.adapter';
import { PaymentPort } from '../src/core/integrations/payment/payment.port';
import { FakePayoutAdapter } from '../src/core/integrations/payout/fake-payout.adapter';
import { PayoutPort } from '../src/core/integrations/payout/payout.port';
import { assertBalanced } from '../src/money/ledger/ledger-postings';
import { PayoutAccountsService } from '../src/money/payout-accounts/payout-accounts.service';
import { NotificationsService } from '../src/core/notifications/notifications.service';
import { DeliveriesService } from '../src/money/settlements/deliveries.service';
import { RefundsService } from '../src/money/settlements/refunds.service';
import { SettlementsRepository } from '../src/money/settlements/settlements.repository';
import { settleReward } from '../src/money/settlements/settlement-math';
import { SettlementsService } from '../src/money/settlements/settlements.service';
import { ViewReportService } from '../src/money/settlements/view-report.service';
import { OperatorAlertPort } from '../src/core/integrations/operator-alert/operator-alert.port';
import {
  PlatformMetricsPort,
  PostMetrics,
  SnsMetricUnavailableError,
} from '../src/core/integrations/platform-metrics';
import { TrackingLinksService } from '../src/collab/tracking-links';
import { BlogFeedPort } from '../src/core/integrations/blog-feed/blog-feed.port';
import { FakeBlogFeedAdapter } from '../src/core/integrations/blog-feed/fake-blog-feed.adapter';
import { ViewCountPort } from '../src/core/integrations/view-count/view-count.port';
import { SnsReadFailedError } from '../src/matching/sns-metrics';
import { CreatorsService } from '../src/accounts/creators/creators.service';
import {
  FakeYoutubeStatsAdapter,
  YoutubeQuotaError,
  YoutubeStatsPort,
} from '../src/core/integrations/youtube';
import { JobScheduler } from '../src/core/jobs/job-scheduler';
import { PushPort } from '../src/core/integrations/push/push.port';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { FakePushPort } from './support/fake-push.port';
import { USER_A } from './support/fake-token-verifier';
import { connectInstagram } from './helpers/connect-instagram';
import { createOffer } from './helpers/create-offer';

const auth = { Authorization: 'Bearer user-a' };
// 한국 시간 낮 12시(화): 방해 금지 시간이 아니라 푸시가 나간다.
const T0 = new Date('2026-12-01T03:00:00.000Z');
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
const REELS_URL = 'https://www.instagram.com/reel/C8abc123/';
// 가짜 지표 어댑터의 시나리오 문법: 게시물 키에 views-N이 있으면 그 조회수, unavailable이면 못 읽는다.
const reelWithViews = (views: number | string) =>
  `https://www.instagram.com/reel/views-${views}/`;
const SHORTS_A = 'aB3_-xY9zQw';
const SHORTS_B = 'bC4_-yZ0aRx';
const shortsUrl = (id: string) => `https://www.youtube.com/shorts/${id}`;
const UNAVAILABLE_REEL = 'https://www.instagram.com/reel/unavailable/';
// 읽기를 흉내 낼 때 돌려줄 지표(인스타그램 대표 지표 이름 views).
const metricsOf = (views: number): PostMetrics => ({
  views,
  viewsMetricName: 'views',
  likes: Math.floor(views * 0.03),
  observedAt: T0,
});

interface Seeded {
  ownerId: string;
  storeId: string;
  creatorId: string;
  offerId: string;
  collaborationId: string;
}

// 협업 하나를 제출·정산까지 돌리는 시나리오가 원격 DB에 여러 번 쓰므로 기본 5초로는 모자란다.
jest.setTimeout(30000);

describe('settlements', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let scheduler: FakeJobScheduler;
  let push: FakePushPort;
  let alert: jest.SpyInstance;
  let pg: FakePaymentAdapter;
  let payoutPort: FakePayoutAdapter;

  const submit = (collaborationId: string, url: string) =>
    request(server)
      .post(`/collaborations/${collaborationId}/submission`)
      .set(auth)
      .send({ url });
  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;
  const settlementOf = (id: string) =>
    prisma.settlement.findUniqueOrThrow({ where: { collaborationId: id } });
  const collaborationOf = (id: string) =>
    prisma.collaboration.findUniqueOrThrow({ where: { id } });
  const snapshotsOf = (id: string) =>
    prisma.viewSnapshot.findMany({
      where: { collaborationId: id },
      orderBy: { dayIndex: 'asc' },
    });
  const jobKeys = () => scheduler.pending().map((j) => j.jobKey);
  const ledgerOf = (id: string) =>
    prisma.ledgerEntry.findMany({
      where: { collaborationId: id },
      orderBy: { createdAt: 'asc' },
    });
  async function expectEveryLedgerBalanced(): Promise<void> {
    const rows = await prisma.ledgerEntry.findMany();
    const byCollaboration = new Map<string, typeof rows>();
    for (const row of rows) {
      byCollaboration.set(row.collaborationId, [
        ...(byCollaboration.get(row.collaborationId) ?? []),
        row,
      ]);
    }
    for (const entries of byCollaboration.values()) assertBalanced(entries);
  }
  const accountOf = (collaborationId: string, account: string) =>
    ledgerOf(collaborationId).then((rows) =>
      rows.reduce(
        (sum, r) =>
          sum +
          (r.creditAccount === account ? r.amount : 0) -
          (r.debitAccount === account ? r.amount : 0),
        0,
      ),
    );
  const registerAccount = (holderName = '김민지') =>
    request(server)
      .put('/payout-account')
      .set(auth)
      .send({ bankCode: '004', accountNumber: '110123456789', holderName })
      .expect(200);
  // 사장님이 "자료 확인했어요"를 누른 것과 같다(서비스를 바로 부른다. HTTP 쪽은 view-report e2e가 본다).
  const confirmAsOwner = (collaborationId: string) =>
    app
      .get(ViewReportService)
      .confirm(collaborationId, 'COMMISSIONER', `settle:${collaborationId}`, {
        onlySource: 'CONNECTED_ACCOUNT',
      });
  // 제출하고 7일을 지나 정산까지 돌린다: 7일째 계산이 만들어지고(조회수 수당이 있을 때), 같은 시각에 사장님이 확인한다.
  async function submitAndSettle(
    s: Seeded,
    views: number | string,
  ): Promise<void> {
    // 같은 게시물은 두 협업에 쓸 수 없어(부분 유일 인덱스) 협업 id 앞자리를 게시물 키에 붙인다. 조회수는 views-N만 읽는다.
    await submit(
      s.collaborationId,
      reelWithViews(`${views}-${s.collaborationId.slice(0, 8)}`),
    ).expect(200);
    clock.set(new Date(T0.getTime() + 7 * DAY));
    await scheduler.runDue(clock.now());
    await confirmAsOwner(s.collaborationId);
  }
  // 사장님이 납품을 이미 확인한 상태로 만든다(확인 행 CONFIRMED). 시계를 7일 보내지 않고 정산 작업을 바로 돌리는 시험이 관문(설계 4.3)을 지나게 한다.
  // 알림·작업 같은 부수 효과 없이 행만 바꿔, 시험이 보려는 조회수·캡처 흐름을 건드리지 않는다.
  const confirmDeliveryRow = (id: string) =>
    prisma.deliveryConfirmation.updateMany({
      where: { collaborationId: id },
      data: {
        status: 'CONFIRMED',
        confirmedAt: clock.now(),
        confirmedBy: 'COMMISSIONER',
      },
    });
  const settleJob = (id: string) =>
    ({ name: 'settle', payload: { collaborationId: id } }) as const;
  const pushTo = (userId: string) =>
    push.sent.filter((p) => p.userId === userId);

  // 조회수 수당의 단가는 옛 협업과 같은 금액이 나오도록 기본을 10,000원(1,000회당)으로 둔다. 새 범위의 단가는 시나리오가 준다.
  // 크리에이터는 로그인한 USER_A다. 사장님은 따로 만든다. 협업은 보관이 시작된(FUNDED) 상태로 DB에 바로 만들고,
  // 장부와 결제도 결제 승인 직후와 같게 채운다(상한 = 에스크로, 수수료 10%).
  async function seed(
    over: {
      stage?: CollaborationStage;
      format?: ContentFormat;
      // FIXED_ONLY는 고정 현금만 있는 보상이다(식사권도 조회수 수당도 없다).
      rewardType?: 'VOUCHER' | 'PER_VIEW' | 'BOTH' | 'FIXED_ONLY';
      fixedCash?: number;
      ratePerThousand?: number;
      perViewCap?: number;
      connected?: boolean;
      // 조건 사본을 옛 모양(rewardType, 건당 금액)으로 넣는다. 이전이 빠뜨린 줄을 흉내 낸다.
      legacyCopy?: boolean;
      // 결제로 보관한 금액. 기본은 조건의 상한이다(어긋난 보관액을 만들 때만 준다).
      paidEscrow?: number;
      // 가게가 넣은 인스타그램 링크. 평소 조회수를 읽을 계정이다(기본은 링크 없음).
      instagram?: string;
    } = {},
  ): Promise<Seeded> {
    const rewardType = over.rewardType ?? 'BOTH';
    const perView = rewardType === 'PER_VIEW' || rewardType === 'BOTH';
    const fixedCash = over.fixedCash ?? 0;
    const ratePerThousand = over.ratePerThousand ?? 10000;
    const perViewCap = over.perViewCap ?? 100000;
    // 보관액 = 최대 현금 부담 = 고정 현금 + 조회수 수당 상한.
    const escrow = over.paidEscrow ?? fixedCash + (perView ? perViewCap : 0);
    const settlementMethod =
      fixedCash > 0 && perView
        ? 'FIXED_AND_PER_VIEW'
        : fixedCash > 0
          ? 'FIXED'
          : perView
            ? 'PER_VIEW'
            : 'NONE';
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
        ...(over.instagram
          ? {
              sourceLinks: {
                create: { kind: 'INSTAGRAM', url: over.instagram },
              },
            }
          : {}),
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
    // 조회수 수당이 있으면 크리에이터가 인스타그램을 새 SNS 연결 API로 연결해 둔다(소유 확인·조회수 읽기가 이 연결을 쓴다).
    // 같은 아이디로 다시 연결하는 것은 진행 중 협업이 있어도 된다(한 시험에서 seed를 여러 번 불러도 된다).
    if (perView && over.connected !== false) {
      await connectInstagram(server, auth, 'moca_daily');
    }
    const hasVoucher = rewardType === 'VOUCHER' || rewardType === 'BOTH';
    const columns = {
      format: over.format ?? 'REELS',
      voucherName: hasVoucher ? '식사권' : null,
      voucherValue: hasVoucher ? 40000 : null,
      voucherPeople: hasVoucher ? 2 : null,
      fixedCash,
      viewRatePerThousand: perView ? ratePerThousand : null,
      perViewCap: perView ? perViewCap : null,
      usageRights: 'STORE_REPOST_3M' as const,
    };
    const terms = over.legacyCopy
      ? {
          format: columns.format,
          rewardType,
          voucherName: hasVoucher ? '2인 식사권' : null,
          voucherValue: columns.voucherValue,
          perViewAmount: perView ? ratePerThousand / 1000 : null,
          perViewCap: columns.perViewCap,
        }
      : { ...columns, pieces: 1 };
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
        stage: over.stage ?? 'FUNDED',
        commissionerId: ownerId,
        creatorId: USER_A,
        offerId: offer.id,
        storeId: store.id,
        terms,
        settlementMethod,
        fundedAt: T0,
        submitDueAt: new Date(T0.getTime() + 14 * DAY),
      },
    });
    if (escrow > 0) {
      const fee = Math.floor(escrow / 10);
      const payment = await prisma.payment.create({
        data: {
          collaborationId: collaboration.id,
          amountEscrow: escrow,
          amountFee: fee,
          feeRate: 10,
          method: 'CARD',
          status: 'APPROVED',
          pgTransactionId: `tx-${collaboration.id}`,
          requestedAt: T0,
          approvedAt: T0,
        },
      });
      const batchId = randomUUID();
      await prisma.ledgerEntry.createMany({
        data: [
          ['PG_IN', 'ESCROW', escrow, 'PAYMENT_ESCROW'],
          ['PG_IN', 'FEE_REVENUE', fee, 'PAYMENT_FEE'],
        ].map(([debitAccount, creditAccount, amount, reason]) => ({
          collaborationId: collaboration.id,
          batchId,
          debitAccount: debitAccount as 'PG_IN',
          creditAccount: creditAccount as 'ESCROW',
          amount: amount as number,
          reason: reason as string,
          idempotencyKey: `payment:${payment.id}`,
        })),
      });
    }
    // 결제 뒤(또는 식사권만 있는 오퍼를 수락한 뒤)의 사후 단계가 올려 둔 제출 기한 작업.
    await scheduleSubmissionDeadlineJobs(
      scheduler,
      collaboration.id,
      new Date(T0.getTime() + 14 * DAY),
      T0,
    );
    return {
      ownerId,
      storeId: store.id,
      creatorId: USER_A,
      offerId: offer.id,
      collaborationId: collaboration.id,
    };
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
    scheduler = app.get<FakeJobScheduler>(JobScheduler);
    push = app.get<FakePushPort>(PushPort);
    pg = app.get<FakePaymentAdapter>(PaymentPort);
    payoutPort = app.get<FakePayoutAdapter>(PayoutPort);
    alert = jest
      .spyOn(app.get(OperatorAlertPort), 'alert')
      .mockResolvedValue(undefined);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    scheduler.jobs.length = 0;
    push.sent.length = 0;
    pg.refunds.length = 0;
    payoutPort.sent.length = 0;
    alert.mockClear();
    clock.set(T0);
  });
  afterEach(async () => {
    // 어떤 시나리오가 끝나도 모든 협업의 장부는 불변식을 지킨다.
    await expectEveryLedgerBalanced();
    jest.restoreAllMocks();
    alert = jest
      .spyOn(app.get(OperatorAlertPort), 'alert')
      .mockResolvedValue(undefined);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('youtube shorts submission', () => {
    const MINE = 'UC_mine_channel';
    let youtube: FakeYoutubeStatsAdapter;
    const video = (id: string, over: { channelId?: string; at?: Date } = {}) =>
      youtube.setVideo(id, {
        channelId: over.channelId ?? MINE,
        views: 100,
        likes: null,
        comments: null,
        publishedAt: over.at ?? new Date(T0.getTime() + MINUTE),
      });
    const shorts = () =>
      seed({ format: 'SHORTS', rewardType: 'FIXED_ONLY', fixedCash: 10000 });
    const bindingsOf = () =>
      prisma.creatorChannelBinding.findMany({ where: { deletedAt: null } });

    beforeEach(() => {
      youtube = app.get<FakeYoutubeStatsAdapter>(YoutubeStatsPort);
    });

    it('binds the channel on the first shorts and records the post', async () => {
      const s = await shorts();
      video(SHORTS_A);

      await submit(s.collaborationId, shortsUrl(SHORTS_A)).expect(200);

      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        platform: 'YOUTUBE',
        postKey: SHORTS_A,
      });
      expect(await bindingsOf()).toMatchObject([
        { creatorId: USER_A, platform: 'YOUTUBE', externalId: MINE },
      ]);
    });

    it('rejects a shorts link whose id cannot be resolved and keeps the collaboration submittable', async () => {
      const s = await shorts();

      const res = await submit(s.collaborationId, shortsUrl('abc123')).expect(
        400,
      );

      expect(messageOf(res)).toBe('링크 형식을 확인해 주세요.');
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'FUNDED',
        platform: null,
        postKey: null,
      });
      expect(await bindingsOf()).toEqual([]);
    });

    it('accepts the youtu.be spelling of the same video as the same post', async () => {
      const s = await shorts();
      video(SHORTS_A);

      await submit(s.collaborationId, `https://youtu.be/${SHORTS_A}`).expect(
        200,
      );

      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        postKey: SHORTS_A,
      });
    });

    it('matches the bound channel on a second collaboration', async () => {
      const first = await shorts();
      video(SHORTS_A);
      await submit(first.collaborationId, shortsUrl(SHORTS_A)).expect(200);
      const second = await shorts();
      video(SHORTS_B);

      await submit(second.collaborationId, shortsUrl(SHORTS_B)).expect(200);

      expect(await bindingsOf()).toHaveLength(1);
    });

    it('rejects a video from another channel than the first one', async () => {
      const first = await shorts();
      video(SHORTS_A);
      await submit(first.collaborationId, shortsUrl(SHORTS_A)).expect(200);
      const second = await shorts();
      video(SHORTS_B, { channelId: 'UC_other_channel' });

      const res = await submit(
        second.collaborationId,
        shortsUrl(SHORTS_B),
      ).expect(409);

      expect(messageOf(res)).toBe(
        '처음 제출한 유튜브 채널의 영상만 낼 수 있어요.',
      );
      expect((await collaborationOf(second.collaborationId)).stage).toBe(
        'FUNDED',
      );
    });

    it('rejects a channel that another creator already uses', async () => {
      const s = await shorts();
      const other = randomUUID();
      await prisma.user.create({ data: { id: other, role: 'CREATOR' } });
      await prisma.creatorChannelBinding.create({
        data: { creatorId: other, platform: 'YOUTUBE', externalId: MINE },
      });
      video(SHORTS_A);

      const res = await submit(s.collaborationId, shortsUrl(SHORTS_A)).expect(
        409,
      );

      expect(messageOf(res)).toBe('다른 크리에이터가 이미 쓰는 채널이에요.');
    });

    it('rejects a video published before the collaboration started', async () => {
      const s = await shorts();
      video(SHORTS_A, { at: new Date(T0.getTime() - 1) });

      const res = await submit(s.collaborationId, shortsUrl(SHORTS_A)).expect(
        409,
      );

      expect(messageOf(res)).toBe(
        '협업이 시작된 뒤에 올린 영상만 제출할 수 있어요.',
      );
      expect(await bindingsOf()).toEqual([]);
    });

    it('rejects the same video on another collaboration with the usual duplicate message', async () => {
      const first = await shorts();
      video(SHORTS_A);
      await submit(first.collaborationId, shortsUrl(SHORTS_A)).expect(200);
      const second = await shorts();

      const res = await submit(
        second.collaborationId,
        shortsUrl(SHORTS_A),
      ).expect(409);

      expect(messageOf(res)).toBe('이미 다른 협업에 쓰인 게시물이에요.');
    });

    it('rejects a video that cannot be found', async () => {
      const s = await shorts();
      youtube.removeVideo(SHORTS_A);

      const res = await submit(s.collaborationId, shortsUrl(SHORTS_A)).expect(
        409,
      );

      expect(messageOf(res)).toBe(
        '영상을 찾지 못했어요. 전체 공개로 올렸는지 확인해 주세요.',
      );
    });

    it('answers 503 while YouTube cannot be read and keeps the collaboration submittable', async () => {
      const s = await shorts();
      jest
        .spyOn(youtube, 'readVideo')
        .mockRejectedValueOnce(new YoutubeQuotaError());

      const res = await submit(s.collaborationId, shortsUrl(SHORTS_A)).expect(
        503,
      );

      expect(messageOf(res)).toBe(
        '영상을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      );
      expect((await collaborationOf(s.collaborationId)).stage).toBe('FUNDED');
    });

    it('lets only one of two concurrent first bindings of a channel win on the real indexes', async () => {
      const creators = app.get(CreatorsService);
      const a = randomUUID();
      const b = randomUUID();
      await prisma.user.createMany({
        data: [
          { id: a, role: 'CREATOR' },
          { id: b, role: 'CREATOR' },
        ],
      });

      const results = await Promise.all([
        creators.bindOrMatchChannel(a, 'YOUTUBE', 'UC_race'),
        creators.bindOrMatchChannel(b, 'YOUTUBE', 'UC_race'),
      ]);

      expect([...results].sort()).toEqual(['BOUND', 'TAKEN']);
      expect(await bindingsOf()).toHaveLength(1);
    });

    it('lets one creator bind only one channel when two first submissions race', async () => {
      const creators = app.get(CreatorsService);
      const a = randomUUID();
      await prisma.user.create({ data: { id: a, role: 'CREATOR' } });

      const results = await Promise.all([
        creators.bindOrMatchChannel(a, 'YOUTUBE', 'UC_one'),
        creators.bindOrMatchChannel(a, 'YOUTUBE', 'UC_two'),
      ]);

      expect([...results].sort()).toEqual(['BOUND', 'MISMATCH']);
      expect(await bindingsOf()).toHaveLength(1);
    });
  });

  describe('blog post submission', () => {
    const NAVER_ID = 'haru_blog';
    const naver = { platform: 'NAVER_BLOG', blogId: NAVER_ID } as const;
    const tistory = { platform: 'TISTORY', blogId: 'haru-blog' } as const;
    const naverUrl = (no: string, query = '') =>
      `https://blog.naver.com/${NAVER_ID}/${no}${query}`;
    let feed: FakeBlogFeedAdapter;
    const blog = () =>
      seed({ format: 'BLOG', rewardType: 'FIXED_ONLY', fixedCash: 10000 });
    const publish = (
      ref: typeof naver | typeof tistory,
      key: string,
      at = new Date(T0.getTime() + MINUTE),
    ) => feed.setPost(ref, key, { publishedAt: at });

    beforeEach(() => {
      feed = app.get<FakeBlogFeedAdapter>(BlogFeedPort);
    });

    it('passes a naver post published after the collaboration started and records the post', async () => {
      const s = await blog();
      publish(naver, `${NAVER_ID}/223000000001`);

      await submit(s.collaborationId, naverUrl('223000000001')).expect(200);

      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        platform: 'NAVER_BLOG',
        postKey: `${NAVER_ID}/223000000001`,
        // 추적 링크는 아직 없다: 찾을 code가 없었으니 값도 없다.
        trackingLinkFound: null,
      });
    });

    // 클릭 수당이 있는 블로그 협업. 결제가 끝났을 때처럼 추적 링크를 만들어 그 code를 돌려준다.
    const blogWithLink = async () => {
      const s = await seed({
        format: 'BLOG',
        rewardType: 'PER_VIEW',
        ratePerThousand: 200,
        perViewCap: 60000,
        connected: false,
      });
      await app.get(TrackingLinksService).issueFor(s.collaborationId);
      const code = await app
        .get(TrackingLinksService)
        .trackingCodeFor(s.collaborationId);
      if (code === null) throw new Error('추적 링크가 만들어지지 않았어요.');
      return { ...s, code };
    };

    // 티스토리 RSS는 링크가 담긴 전체 본문을 주므로 추적 링크를 찾는다.
    it('records that the tracking link was found when a tistory post body has its code', async () => {
      const s = await blogWithLink();
      feed.setPost(tistory, 'haru-blog/21', {
        publishedAt: new Date(T0.getTime() + MINUTE),
        body: `맛집 후기예요. 지도는 여기 https://api.cora.example/t/${s.code} 에서 보세요.`,
      });

      await submit(
        s.collaborationId,
        'https://haru-blog.tistory.com/21',
      ).expect(200);

      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        trackingLinkFound: true,
      });
    });

    it('records that the tracking link was not found in a tistory post, without blocking the submission', async () => {
      const s = await blogWithLink();
      feed.setPost(tistory, 'haru-blog/22', {
        publishedAt: new Date(T0.getTime() + MINUTE),
        body: '링크를 깜빡하고 넣지 않은 후기예요.',
      });

      await submit(
        s.collaborationId,
        'https://haru-blog.tistory.com/22',
      ).expect(200);

      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        trackingLinkFound: false,
      });
    });

    // 네이버 RSS는 본문이 잘리고 링크가 벗겨져 있어(2026-12-17 확인) 있어도 없어도 "확인 불가"(null)로 남긴다.
    it('leaves the tracking link result unknown for a naver post whatever its body says', async () => {
      const withCode = await blogWithLink();
      feed.setPost(naver, `${NAVER_ID}/223000000011`, {
        publishedAt: new Date(T0.getTime() + MINUTE),
        body: `지도는 https://api.cora.example/t/${withCode.code} 에서 보세요.`,
      });
      await submit(withCode.collaborationId, naverUrl('223000000011')).expect(
        200,
      );
      expect(await collaborationOf(withCode.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        trackingLinkFound: null,
      });

      const without = await blogWithLink();
      feed.setPost(naver, `${NAVER_ID}/223000000012`, {
        publishedAt: new Date(T0.getTime() + MINUTE),
        body: '링크를 깜빡하고 넣지 않은 후기예요.',
      });
      await submit(without.collaborationId, naverUrl('223000000012')).expect(
        200,
      );
      expect(await collaborationOf(without.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        trackingLinkFound: null,
      });
    });

    it('passes a tistory post and records it as TISTORY', async () => {
      const s = await blog();
      publish(tistory, 'haru-blog/12');

      await submit(
        s.collaborationId,
        'https://haru-blog.tistory.com/12',
      ).expect(200);

      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        platform: 'TISTORY',
        postKey: 'haru-blog/12',
      });
    });

    it('answers 409 when the post is not in the rss and keeps the collaboration submittable', async () => {
      const s = await blog();
      feed.removePost(naver, `${NAVER_ID}/223000000002`);

      const res = await submit(
        s.collaborationId,
        naverUrl('223000000002'),
      ).expect(409);

      expect(messageOf(res)).toBe(
        '블로그 글을 찾지 못했어요. 전체 공개로 올렸는지 확인하고, 방금 올렸다면 몇 분 뒤 다시 제출해 주세요.',
      );
      expect((await collaborationOf(s.collaborationId)).stage).toBe('FUNDED');
    });

    it('answers 409 for a post written before the collaboration started', async () => {
      const s = await blog();
      publish(naver, `${NAVER_ID}/223000000003`, new Date(T0.getTime() - 1));

      const res = await submit(
        s.collaborationId,
        naverUrl('223000000003'),
      ).expect(409);

      expect(messageOf(res)).toBe(
        '협업이 시작된 뒤에 올린 글만 제출할 수 있어요.',
      );
      expect((await collaborationOf(s.collaborationId)).stage).toBe('FUNDED');
    });

    it('answers 409 when the rss is off and 503 while the blog cannot be reached', async () => {
      const s = await blog();
      feed.failNextWith('not_found');
      const off = await submit(
        s.collaborationId,
        naverUrl('223000000004'),
      ).expect(409);
      expect(messageOf(off)).toBe(
        '블로그 RSS를 받을 수 없어요. 블로그 설정에서 RSS 공개를 켜 주세요.',
      );

      feed.failNextWith('unavailable');
      const down = await submit(
        s.collaborationId,
        naverUrl('223000000004'),
      ).expect(503);
      expect(messageOf(down)).toBe(
        '블로그를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      );
      expect((await collaborationOf(s.collaborationId)).stage).toBe('FUNDED');
    });

    it('only takes the blog the creator verified, and takes tistory and unverified creators without an owner check', async () => {
      const s = await blog();
      await prisma.creatorProfile.update({
        where: { userId: USER_A },
        data: { naverBlogId: 'mine_blog', naverBlogVerifiedAt: T0 },
      });

      const res = await submit(
        s.collaborationId,
        naverUrl('223000000005'),
      ).expect(409);
      expect(messageOf(res)).toBe(
        '프로필에서 확인한 블로그의 글만 낼 수 있어요.',
      );

      // 티스토리는 주인 확인 없이 통과한다.
      publish(tistory, 'haru-blog/13');
      await submit(
        s.collaborationId,
        'https://haru-blog.tistory.com/13',
      ).expect(200);

      // 확인하지 않은 크리에이터는 어느 블로그든 받는다.
      await prisma.creatorProfile.update({
        where: { userId: USER_A },
        data: { naverBlogId: null, naverBlogVerifiedAt: null },
      });
      const other = await blog();
      publish(naver, `${NAVER_ID}/223000000006`);
      await submit(other.collaborationId, naverUrl('223000000006')).expect(200);
    });

    it('refuses the same post in a second collaboration however it is spelled', async () => {
      const first = await blog();
      publish(naver, `${NAVER_ID}/223000000007`);
      await submit(first.collaborationId, naverUrl('223000000007')).expect(200);

      const second = await blog();
      const spellings = [
        naverUrl('223000000007', '?fromRss=true&trackingCode=rss'),
        `https://blog.naver.com/${NAVER_ID.toUpperCase()}/0223000000007/`,
        `https://blog.naver.com/PostView.naver?blogId=${NAVER_ID}&logNo=223000000007`,
      ];
      for (const url of spellings) {
        const res = await submit(second.collaborationId, url).expect(409);
        expect(messageOf(res)).toBe('이미 다른 협업에 쓰인 게시물이에요.');
      }
      expect((await collaborationOf(second.collaborationId)).stage).toBe(
        'FUNDED',
      );

      // 티스토리도 같다.
      const t1 = await blog();
      publish(tistory, 'haru-blog/21');
      await submit(
        t1.collaborationId,
        'https://haru-blog.tistory.com/21',
      ).expect(200);
      const t2 = await blog();
      const dup = await submit(
        t2.collaborationId,
        'https://Haru-Blog.tistory.com/021?fromRss=true',
      ).expect(409);
      expect(messageOf(dup)).toBe('이미 다른 협업에 쓰인 게시물이에요.');
    });

    it('rejects a blog address that is not a post with 400 before reading the rss', async () => {
      const s = await blog();
      const read = jest.spyOn(feed, 'findPost');

      for (const url of [
        `https://blog.naver.com/${NAVER_ID}`,
        `https://blog.naver.com/${NAVER_ID}/abc`,
        'https://haru-blog.tistory.com/category/food',
      ]) {
        const res = await submit(s.collaborationId, url).expect(400);
        expect(messageOf(res)).toBe('링크 형식을 확인해 주세요.');
      }
      expect(read).not.toHaveBeenCalled();
      expect((await collaborationOf(s.collaborationId)).stage).toBe('FUNDED');
    });
  });

  describe('youtube shorts daily reading', () => {
    const MINE = 'UC_mine_channel';
    let youtube: FakeYoutubeStatsAdapter;
    const perViewShorts = () =>
      seed({
        format: 'SHORTS',
        rewardType: 'PER_VIEW',
        ratePerThousand: 10000,
        perViewCap: 100000,
        // 쇼츠 크리에이터는 인스타그램 연결이 없다: 읽기가 그 연결에 기대면 안 된다.
        connected: false,
      });
    const publish = (id: string, views: number) =>
      youtube.setVideo(id, {
        channelId: MINE,
        views,
        likes: 80,
        comments: 5,
        publishedAt: new Date(T0.getTime() + MINUTE),
      });

    beforeEach(() => {
      youtube = app.get<FakeYoutubeStatsAdapter>(YoutubeStatsPort);
    });

    it('reads the views every day without an Instagram connection and settles by them', async () => {
      const s = await perViewShorts();
      publish(SHORTS_A, 1200);
      await submit(s.collaborationId, shortsUrl(SHORTS_A)).expect(200);

      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      await confirmAsOwner(s.collaborationId);

      const snapshots = await snapshotsOf(s.collaborationId);
      expect(snapshots.length).toBeGreaterThan(0);
      expect(snapshots.every((row) => row.views === 1200)).toBe(true);
      expect(snapshots[snapshots.length - 1].metrics).toMatchObject({
        v: 1,
        platform: 'YOUTUBE',
        viewsMetricName: 'viewCount',
        likes: 80,
        comments: 5,
        anomalies: [],
      });
      const expected = settleReward({
        views: 1200,
        ratePerThousand: 10000,
        cap: 100000,
        fixedCash: 0,
        unit: 'VIEW',
      });
      expect(await settlementOf(s.collaborationId)).toMatchObject({
        finalViews: 1200,
        payoutAmount: expected.payout,
        refundAmount: expected.refund,
      });
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
    });

    it('stores null views, never zero, for the days the video cannot be found', async () => {
      const s = await perViewShorts();
      publish(SHORTS_A, 1200);
      await submit(s.collaborationId, shortsUrl(SHORTS_A)).expect(200);
      youtube.removeVideo(SHORTS_A);

      clock.set(new Date(T0.getTime() + 2 * DAY));
      await scheduler.runDue(clock.now());

      const snapshots = await snapshotsOf(s.collaborationId);
      expect(snapshots.length).toBeGreaterThan(0);
      expect(snapshots.every((row) => row.views === null)).toBe(true);
      expect(snapshots.every((row) => row.metrics === null)).toBe(true);
    });

    it('asks for a capture after three days in a row with no video found instead of halting', async () => {
      const s = await perViewShorts();
      publish(SHORTS_A, 1200);
      await submit(s.collaborationId, shortsUrl(SHORTS_A)).expect(200);
      youtube.removeVideo(SHORTS_A);
      await scheduler.runDue(T0);
      clock.set(new Date(T0.getTime() + DAY));
      await scheduler.runDue(clock.now());
      // 이틀 못 찾았다: 아직 요청하지 않는다.
      expect(
        await prisma.notification.count({
          where: { kind: 'VIEW_EVIDENCE_REQUESTED' },
        }),
      ).toBe(0);

      clock.set(new Date(T0.getTime() + 2 * DAY));
      await scheduler.runDue(clock.now());

      // 멈추지 않고 크리에이터에게 기존 캡처 요청이 나간다(같은 키라 한 번만).
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(
        await prisma.notification.findMany({
          where: { kind: 'VIEW_EVIDENCE_REQUESTED' },
        }),
      ).toMatchObject([
        {
          userId: s.creatorId,
          dedupeKey: `evidence-request:${s.collaborationId}`,
        },
      ]);
      expect(
        (await snapshotsOf(s.collaborationId)).map((row) => row.views),
      ).toEqual([null, null, null]);
    });
  });

  describe('blog click settlement', () => {
    const NAVER_ID = 'haru_blog';
    const POST_NO = '223000000021';
    const naver = { platform: 'NAVER_BLOG', blogId: NAVER_ID } as const;
    const BROWSERS = Array.from(
      { length: 7 },
      (_, i) =>
        `Mozilla/5.0 (iPhone; CPU iPhone OS 17_${i}) Mobile Safari/604.1`,
    );
    const ROBOT =
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    let feed: FakeBlogFeedAdapter;

    beforeEach(() => {
      feed = app.get<FakeBlogFeedAdapter>(BlogFeedPort);
    });

    const click = (code: string, userAgent: string) =>
      request(server).get(`/t/${code}`).set('User-Agent', userAgent);
    const clickCount = () => prisma.trackingClick.count();

    // 200원/클릭, 상한 60,000원인 블로그 협업을 결제 직후처럼 만들고 추적 링크를 발급한다. 글에 링크를 넣어 제출한다.
    async function submittedBlog() {
      const s = await seed({
        format: 'BLOG',
        rewardType: 'PER_VIEW',
        ratePerThousand: 200,
        perViewCap: 60000,
        connected: false,
        // 가게에 인스타그램이 있어도 클릭 수를 그 평균과 비교하지 않는다(아래에서 값이 비어 있는지 본다).
        instagram: 'https://www.instagram.com/haru_cup/',
      });
      const links = app.get(TrackingLinksService);
      await links.issueFor(s.collaborationId);
      const code = await links.trackingCodeFor(s.collaborationId);
      if (code === null) throw new Error('추적 링크가 만들어지지 않았어요.');
      feed.setPost(naver, `${NAVER_ID}/${POST_NO}`, {
        publishedAt: new Date(T0.getTime() + MINUTE),
        body: `후기예요. 지도는 https://api.cora.example/t/${code} 에서 보세요.`,
      });
      await submit(
        s.collaborationId,
        `https://blog.naver.com/${NAVER_ID}/${POST_NO}`,
      ).expect(200);
      return { ...s, code };
    }

    // 서로 다른 기기 7번, 같은 기기 2번 더, 검색 로봇 1번. 같은 기기는 하루 한 번이고 로봇은 세지 않아 7이다.
    async function clickSevenDevices(code: string) {
      for (const ua of BROWSERS) await click(code, ua).expect(302);
      await click(code, BROWSERS[0]).expect(302);
      await click(code, BROWSERS[0]).expect(302);
      await click(code, ROBOT).expect(302);
    }

    it('settles 7 counted clicks at 200 won each as 1400 and refunds the rest of the cap', async () => {
      const read = jest.spyOn(app.get(ViewCountPort), 'readAccountAverage');
      const s = await submittedBlog();
      clock.set(new Date(T0.getTime() + 2 * MINUTE));
      await clickSevenDevices(s.code);
      expect(await clickCount()).toBe(7);

      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      await confirmAsOwner(s.collaborationId);

      // 날마다 읽은 값은 그날 끝까지의 누적 클릭이다: 클릭 전의 첫날은 0, 마지막 날은 7이고 줄지 않는다.
      const snapshots = await snapshotsOf(s.collaborationId);
      const series = snapshots.map((row) => row.views);
      expect(series[0]).toBe(0);
      expect(series[series.length - 1]).toBe(7);
      expect(series).toEqual([...series].sort((a, b) => (a ?? 0) - (b ?? 0)));
      expect(snapshots[snapshots.length - 1].metrics).toMatchObject({
        v: 1,
        platform: 'NAVER_BLOG',
        viewsMetricName: 'clicks',
        clicks: 7,
        anomalies: [],
      });
      expect(await settlementOf(s.collaborationId)).toMatchObject({
        finalViews: 7,
        viewPayAmount: 7 * 200,
        payoutAmount: 1400,
        refundAmount: 60000 - 1400,
        // 클릭 수는 가게 인스타그램의 평소 조회수와 비교하지 않는다: 읽은 것(시각만)으로 기록하고 값은 비운다.
        usualViews: null,
        multiplierTenths: null,
      });
      expect(
        (await settlementOf(s.collaborationId)).usualReadAt,
      ).not.toBeNull();
      expect(read).not.toHaveBeenCalled();
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
    });

    it('stores zero clicks as a read value and never asks for a capture', async () => {
      const s = await submittedBlog();

      await scheduler.runDue(T0);
      clock.set(new Date(T0.getTime() + 3 * DAY));
      await scheduler.runDue(clock.now());

      const snapshots = await snapshotsOf(s.collaborationId);
      expect(snapshots.length).toBeGreaterThan(0);
      expect(snapshots.every((row) => row.views === 0)).toBe(true);
      expect(
        await prisma.notification.count({
          where: { kind: 'VIEW_EVIDENCE_REQUESTED' },
        }),
      ).toBe(0);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
    });

    it('says the click count was finished in the settlement notices, and names the unit in every response', async () => {
      const s = await submittedBlog();
      clock.set(new Date(T0.getTime() + 2 * MINUTE));
      await clickSevenDevices(s.code);
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());

      // 계산이 만들어졌을 때: 사장님과 크리에이터가 받는 알림 문구.
      expect(
        await prisma.notification.findMany({
          where: {
            kind: { in: ['VIEW_REPORT_REQUESTED', 'VIEW_REPORT_READY'] },
          },
          select: { kind: true, params: true },
        }),
      ).toEqual(
        expect.arrayContaining([
          { kind: 'VIEW_REPORT_REQUESTED', params: { unit: 'CLICK' } },
          { kind: 'VIEW_REPORT_READY', params: { unit: 'CLICK' } },
        ]),
      );

      const report = await request(server)
        .get(`/collaborations/${s.collaborationId}/view-report`)
        .set(auth)
        .expect(200);
      expect(report.body).toMatchObject({
        countUnit: 'CLICK',
        views: 7,
        calc: { viewPay: 1400, ratePerThousand: 200, cap: 60000 },
      });

      await confirmAsOwner(s.collaborationId);

      // 확정 뒤: 사장님에게 가는 환급 알림, 협업 모델의 단위와 링크 필드, 7일 결과, 크리에이터의 정산 내역.
      expect(
        (
          await prisma.notification.findFirstOrThrow({
            where: { kind: 'SETTLEMENT_REFUNDED' },
          })
        ).params,
      ).toMatchObject({ unit: 'CLICK' });
      const mine = await request(server)
        .get(`/collaborations/${s.collaborationId}`)
        .set(auth)
        .expect(200);
      expect(mine.body).toMatchObject({
        terms: { countUnit: 'CLICK' },
        // 공개 주소가 없는 시험 환경이라 주소는 null이다. 링크를 찾았는지는 크리에이터 응답에 없다.
        trackingUrl: null,
        trackingLinkFound: null,
      });
      const owners = await app
        .get(CollaborationsService)
        .get(s.ownerId, s.collaborationId);
      expect(owners).toMatchObject({
        terms: { countUnit: 'CLICK' },
        trackingUrl: null,
        // 네이버 글이라 RSS 본문으로 링크를 확인할 수 없다.
        trackingLinkFound: null,
      });
      expect(
        await app.get(StoreResultService).get(s.ownerId, s.collaborationId),
      ).toMatchObject({
        countUnit: 'CLICK',
        views: 7,
        payout: 1400,
        usualViews: null,
        multiplierTenths: null,
      });
      const wallet = await request(server).get('/wallet').set(auth).expect(200);
      expect(
        (wallet.body as { entries: Array<{ countUnit: string }> }).entries.map(
          (entry) => entry.countUnit,
        ),
      ).toEqual(expect.arrayContaining(['CLICK']));
    });

    it('names the view unit for a shorts collaboration', async () => {
      const s = await seed({
        format: 'SHORTS',
        rewardType: 'PER_VIEW',
        ratePerThousand: 10000,
        perViewCap: 100000,
        connected: false,
      });

      const model = await request(server)
        .get(`/collaborations/${s.collaborationId}`)
        .set(auth)
        .expect(200);

      expect(model.body).toMatchObject({
        terms: { countUnit: 'VIEW' },
        trackingUrl: null,
        trackingLinkFound: null,
      });
    });
  });

  describe('link submission', () => {
    it('rejects a request with no token', async () => {
      await request(server)
        .post(`/collaborations/${randomUUID()}/submission`)
        .send({ url: REELS_URL })
        .expect(401);
    });

    it('forbids a store account and hides other creators collaborations', async () => {
      const s = await seed();
      await prisma.user.update({
        where: { id: USER_A },
        data: { role: 'STORE' },
      });
      const forbidden = await submit(s.collaborationId, REELS_URL).expect(403);
      expect(codeOf(forbidden)).toBe('FORBIDDEN');

      await prisma.user.update({
        where: { id: USER_A },
        data: { role: 'CREATOR' },
      });
      // 다른 크리에이터의 협업은 없는 협업과 같다.
      await prisma.collaboration.update({
        where: { id: s.collaborationId },
        data: {
          creatorId: (
            await prisma.user.create({
              data: { id: randomUUID(), role: 'CREATOR' },
            })
          ).id,
        },
      });
      await submit(s.collaborationId, REELS_URL).expect(404);
      await submit(randomUUID(), REELS_URL).expect(404);
      await submit('not-a-uuid', REELS_URL).expect(404);
    });

    it('rejects a link that does not match the content format with 400', async () => {
      const s = await seed();
      const res = await submit(
        s.collaborationId,
        'https://www.youtube.com/shorts/abc123',
      ).expect(400);
      expect(messageOf(res)).toBe('링크 형식을 확인해 주세요.');
      await submit(s.collaborationId, 'http://instagram.com/reel/abc').expect(
        400,
      );
      await request(server)
        .post(`/collaborations/${s.collaborationId}/submission`)
        .set(auth)
        .send({})
        .expect(400);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('FUNDED');
    });

    it('rejects a link that is not owned by the creator', async () => {
      const s = await seed();
      const res = await submit(
        s.collaborationId,
        'https://www.instagram.com/reel/notmine/',
      ).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect(messageOf(res)).toBe('내 계정의 게시물만 제출할 수 있어요.');
      expect((await collaborationOf(s.collaborationId)).stage).toBe('FUNDED');
    });

    it('checks ownership with the connected instagram account', async () => {
      const s = await seed();
      const owned = jest.spyOn(app.get(PlatformMetricsPort), 'verifyOwnership');
      await submit(s.collaborationId, REELS_URL).expect(200);
      expect(owned).toHaveBeenCalledWith(
        expect.objectContaining({
          platform: 'INSTAGRAM',
          handle: 'moca_daily',
        }),
        expect.objectContaining({ platform: 'INSTAGRAM', postKey: 'C8abc123' }),
      );
    });

    it('moves to COUNTING and schedules eight snapshots and a settlement', async () => {
      const s = await seed();
      const res = await submit(s.collaborationId, REELS_URL).expect(200);
      // 응답은 협업 모델이다(원장 판단 R8).
      expect(res.body).toMatchObject({
        id: s.collaborationId,
        stage: 'COUNTING',
        role: 'CREATOR',
        submittedUrl: REELS_URL,
      });
      const row = await collaborationOf(s.collaborationId);
      expect(row).toMatchObject({
        stage: 'COUNTING',
        submittedUrl: REELS_URL,
        submittedAt: T0,
        countingEndsAt: new Date(T0.getTime() + 7 * DAY),
      });
      const snapshots = scheduler
        .pending()
        .filter((j) => j.name === 'view-snapshot')
        .sort((a, b) => a.runAt.getTime() - b.runAt.getTime());
      expect(snapshots).toHaveLength(8);
      snapshots.forEach((job, i) => {
        expect(job.jobKey).toBe(`view-snapshot:${s.collaborationId}:${i}`);
        expect(job.runAt).toEqual(new Date(T0.getTime() + i * DAY));
        expect(job.payload).toEqual({
          collaborationId: s.collaborationId,
          dayIndex: i,
        });
      });
      const settle = scheduler.pending().find((j) => j.name === 'settle');
      expect(settle?.jobKey).toBe(`settle:${s.collaborationId}`);
      expect(settle?.runAt).toEqual(new Date(T0.getTime() + 7 * DAY));
      // 제출했으니 미제출 환급과 기한 알림은 더 필요 없다.
      expect(
        jobKeys().filter((k) => k.startsWith('refund-unsubmitted')),
      ).toEqual([]);
      expect(jobKeys().filter((k) => k.startsWith('submit-reminder'))).toEqual(
        [],
      );
    });

    it('waits for the owner delivery confirmation before settling a voucher only collaboration', async () => {
      const s = await seed({ rewardType: 'VOUCHER' });
      const res = await submit(s.collaborationId, REELS_URL).expect(200);
      // 제출로는 끝나지 않고 확인을 기다린다. 낼 돈이 없으니 측정 기간(countingEndsAt)은 없다.
      expect(res.body).toMatchObject({
        id: s.collaborationId,
        stage: 'COUNTING',
        payoutStatus: 'NONE',
      });
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        submittedUrl: REELS_URL,
        countingEndsAt: null,
      });
      // 집계할 조회수도 보낼 돈도 없다. 작업은 48시간 뒤의 납품 자동 확인뿐이다.
      expect(
        scheduler.pending().filter((j) => j.name === 'view-snapshot'),
      ).toEqual([]);
      expect(jobKeys()).toEqual([`delivery-auto-confirm:${s.collaborationId}`]);

      // 사장님이 납품을 확인하면 그때 끝난다(서비스를 바로 부른다. HTTP 쪽은 deliveries e2e가 본다).
      await app
        .get(DeliveriesService)
        .confirmByCommissioner(s.ownerId, s.collaborationId);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'SETTLED',
        submittedUrl: REELS_URL,
      });
      expect(await prisma.settlement.count()).toBe(0);
      expect(await prisma.ledgerEntry.count()).toBe(0);
      expect(jobKeys()).toEqual([]);
    });

    it('counts no views for a fixed cash only collaboration', async () => {
      // 연동된 인스타그램 계정 없이도 제출된다(조회수를 읽지 않는다).
      const s = await seed({ rewardType: 'FIXED_ONLY', fixedCash: 30000 });
      const res = await submit(s.collaborationId, REELS_URL).expect(200);
      expect(res.body).toMatchObject({ stage: 'COUNTING' });
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        settlementMethod: 'FIXED',
        submittedAt: T0,
        countingEndsAt: new Date(T0.getTime() + 7 * DAY),
      });
      // 스냅샷 작업 없이 정산 작업만 측정 기간이 끝나는 날에 올라간다.
      expect(
        scheduler.pending().filter((j) => j.name === 'view-snapshot'),
      ).toEqual([]);
      const settle = scheduler.pending().filter((j) => j.name === 'settle');
      expect(settle).toHaveLength(1);
      expect(settle[0].runAt).toEqual(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(new Date(T0.getTime() + 6 * DAY));
      expect(await snapshotsOf(s.collaborationId)).toEqual([]);
    });

    it('tells the store owner once that the content is up and asks for the delivery confirmation', async () => {
      const s = await seed();
      await submit(s.collaborationId, REELS_URL).expect(200);
      const owner = pushTo(s.ownerId);
      // 가게 오퍼는 CONTENT_SUBMITTED 대신 확인 기한(제출 + 48시간, 한국 시간)을 담은 확인 요청이 간다.
      expect(owner.map((p) => p.body)).toEqual([
        '모카님이 콘텐츠를 올렸어요. 12월 3일 12시까지 확인해 주세요.',
      ]);
      const rows = await prisma.notification.findMany({
        where: { userId: s.ownerId },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        kind: 'DELIVERY_CONFIRM_REQUESTED',
        dedupeKey: `delivery-requested:${s.collaborationId}`,
        targetKind: 'COLLABORATION',
        targetId: s.collaborationId,
      });
    });

    it('rejects a second submission', async () => {
      const s = await seed();
      await submit(s.collaborationId, REELS_URL).expect(200);
      const res = await submit(s.collaborationId, REELS_URL).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      await submit(
        s.collaborationId,
        'https://www.instagram.com/reel/other/',
      ).expect(409);
      expect((await collaborationOf(s.collaborationId)).submittedUrl).toBe(
        REELS_URL,
      );
    });

    it('rejects a submission before the money is held', async () => {
      const s = await seed({ stage: 'AWAITING_PAYMENT' });
      const res = await submit(s.collaborationId, REELS_URL).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
    });

    it('goes back to FUNDED so the creator can try again when a job cannot be scheduled', async () => {
      const s = await seed();
      const original = scheduler.schedule.bind(scheduler);
      jest
        .spyOn(scheduler, 'schedule')
        .mockImplementationOnce(original)
        .mockRejectedValueOnce(new Error('redis down'));
      await submit(s.collaborationId, REELS_URL).expect(500);
      const row = await collaborationOf(s.collaborationId);
      expect(row).toMatchObject({
        stage: 'FUNDED',
        submittedUrl: null,
        submittedAt: null,
        countingEndsAt: null,
      });
      // 되돌리기 전에 올라간 조회수 작업은 남지 않는다.
      expect(
        scheduler.pending().filter((j) => j.name === 'view-snapshot'),
      ).toEqual([]);
      jest.restoreAllMocks();
      await submit(s.collaborationId, REELS_URL).expect(200);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
    });
  });

  describe('view snapshots', () => {
    it('stores the view count read on each day', async () => {
      const s = await seed();
      await submit(s.collaborationId, reelWithViews(4320)).expect(200);
      await scheduler.runDue(T0);
      let rows = await snapshotsOf(s.collaborationId);
      expect(rows.map((r) => [r.dayIndex, r.views])).toEqual([[0, 4320]]);
      expect(rows[0].takenAt).toEqual(T0);
      clock.set(new Date(T0.getTime() + DAY));
      await scheduler.runDue(clock.now());
      rows = await snapshotsOf(s.collaborationId);
      expect(rows.map((r) => r.dayIndex)).toEqual([0, 1]);
    });

    it('stores null and never zero when the count cannot be read', async () => {
      const s = await seed();
      await submit(s.collaborationId, UNAVAILABLE_REEL).expect(200);
      await scheduler.runDue(T0);
      const rows = await snapshotsOf(s.collaborationId);
      expect(rows.map((r) => [r.dayIndex, r.views])).toEqual([[0, null]]);
    });

    it('treats a creator whose instagram connection is gone as a read failure', async () => {
      const s = await seed();
      const read = jest.spyOn(app.get(PlatformMetricsPort), 'readMetrics');
      await submit(s.collaborationId, REELS_URL).expect(200);
      // 제출 뒤 연결이 풀렸다(진행 중이라 API로는 못 풀어 DB로 바꾼다).
      await prisma.snsConnection.updateMany({
        where: { creatorId: USER_A, platform: 'INSTAGRAM' },
        data: { status: 'REVOKED', accessTokenEnc: null },
      });
      await scheduler.runDue(T0);
      const rows = await snapshotsOf(s.collaborationId);
      expect(rows.map((r) => [r.dayIndex, r.views])).toEqual([[0, null]]);
      expect(read).not.toHaveBeenCalled();
    });

    it('does not take the same snapshot twice when the job runs twice', async () => {
      const s = await seed();
      await submit(s.collaborationId, reelWithViews(100)).expect(200);
      const read = jest.spyOn(app.get(PlatformMetricsPort), 'readMetrics');
      await scheduler.runDue(T0);
      // 같은 작업이 다시 도는 것을 흉내 낸다(큐가 재시도한 경우).
      const [job] = scheduler.jobs.filter(
        (j) => j.jobKey === `view-snapshot:${s.collaborationId}:0`,
      );
      await scheduler.registry.run(job.name, job.payload);
      expect(await snapshotsOf(s.collaborationId)).toHaveLength(1);
      expect(read).toHaveBeenCalledTimes(1);
    });

    it('asks for a capture after three unreadable days in a row instead of halting', async () => {
      const s = await seed();
      await submit(s.collaborationId, UNAVAILABLE_REEL).expect(200);
      await scheduler.runDue(T0);
      clock.set(new Date(T0.getTime() + DAY));
      await scheduler.runDue(clock.now());
      // 이틀 읽지 못했다: 아직 요청하지 않는다.
      expect(
        await prisma.notification.count({
          where: { kind: 'VIEW_EVIDENCE_REQUESTED' },
        }),
      ).toBe(0);

      clock.set(new Date(T0.getTime() + 2 * DAY));
      await scheduler.runDue(clock.now());
      // 멈추지 않고 크리에이터에게 캡처를 요청한다.
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(
        await prisma.notification.findMany({
          where: { kind: 'VIEW_EVIDENCE_REQUESTED' },
        }),
      ).toMatchObject([
        {
          userId: s.creatorId,
          dedupeKey: `evidence-request:${s.collaborationId}`,
        },
      ]);
      expect(alert).not.toHaveBeenCalled();
      expect(jobKeys()).toContain(`settle:${s.collaborationId}`);
      expect(await prisma.settlement.count()).toBe(0);
    });

    it('halts and alerts the operator three days after the period ends when no capture came', async () => {
      const s = await seed();
      await submit(s.collaborationId, UNAVAILABLE_REEL).expect(200);
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      // 0원으로 정산하지도 멈추지도 않고 캡처를 기다린다.
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(await prisma.settlement.count()).toBe(0);
      expect(jobKeys()).toContain(`evidence-halt:${s.collaborationId}`);
      expect(alert).not.toHaveBeenCalled();

      clock.set(new Date(T0.getTime() + 10 * DAY));
      await scheduler.runDue(clock.now());
      const row = await collaborationOf(s.collaborationId);
      expect(row).toMatchObject({
        stage: 'HALTED',
        stageBeforeHalt: 'COUNTING',
        haltedReason: 'VIEW_COUNT_UNAVAILABLE',
      });
      // 0원으로 정산하지 않는다: 정산 작업은 취소되고 정산도 없다.
      expect(jobKeys()).not.toContain(`settle:${s.collaborationId}`);
      expect(jobKeys()).not.toContain(`evidence-halt:${s.collaborationId}`);
      expect(await prisma.settlement.count()).toBe(0);
      expect(
        await prisma.ledgerEntry.count({
          where: { creditAccount: 'CREATOR_PAYABLE' },
        }),
      ).toBe(0);
      expect(alert).toHaveBeenCalledTimes(1);

      // 양쪽에 한 번씩 알린다.
      for (const userId of [s.ownerId, s.creatorId]) {
        const rows = await prisma.notification.findMany({
          where: { userId, kind: 'COLLABORATION_HALTED' },
        });
        expect(rows).toHaveLength(1);
        expect(rows[0].dedupeKey).toBe(
          `halted:${s.collaborationId}:${row.updatedAt.getTime()}`,
        );
      }
      // 남은 날의 작업은 지워져 더 돌지 않는다.
      expect(jobKeys().filter((k) => k.startsWith('view-snapshot'))).toEqual(
        [],
      );
    });

    it('does not halt when a readable day breaks the run', async () => {
      const s = await seed();
      const read = jest
        .spyOn(app.get(PlatformMetricsPort), 'readMetrics')
        .mockRejectedValueOnce(new SnsMetricUnavailableError())
        .mockRejectedValueOnce(new SnsMetricUnavailableError())
        .mockResolvedValueOnce(metricsOf(900))
        .mockRejectedValueOnce(new SnsMetricUnavailableError());
      await submit(s.collaborationId, REELS_URL).expect(200);
      for (let day = 0; day <= 3; day += 1) {
        clock.set(new Date(T0.getTime() + day * DAY));
        await scheduler.runDue(clock.now());
      }
      expect(read).toHaveBeenCalledTimes(4);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(alert).not.toHaveBeenCalled();
      const rows = await snapshotsOf(s.collaborationId);
      expect(rows.map((r) => r.views)).toEqual([null, null, 900, null]);
    });

    it('does nothing for a collaboration that is no longer counting', async () => {
      const s = await seed();
      await submit(s.collaborationId, reelWithViews(100)).expect(200);
      await prisma.collaboration.update({
        where: { id: s.collaborationId },
        data: { stage: 'CANCELLED' },
      });
      await scheduler.runDue(T0);
      expect(await snapshotsOf(s.collaborationId)).toHaveLength(0);
    });
  });
  describe('settlement', () => {
    // 제출 7일 뒤 = 2026-12-08(화) 12:00 KST. 지급일은 다음 주 수요일 2026-12-16 10:00 KST다.
    const PAYDAY = new Date('2026-12-16T01:00:00.000Z');

    it('settles 4320 views as 43200 paid and 56800 refunded', async () => {
      const s = await seed();
      await submitAndSettle(s, 4320);
      const row = await collaborationOf(s.collaborationId);
      expect(row.stage).toBe('SETTLED');
      const settlement = await prisma.settlement.findUniqueOrThrow({
        where: { collaborationId: s.collaborationId },
      });
      expect(settlement).toMatchObject({
        finalViews: 4320,
        payoutAmount: 43200,
        refundAmount: 56800,
        settledAt: new Date(T0.getTime() + 7 * DAY),
      });
      // 장부: 에스크로가 지급 예정분과 환급분으로 나뉘어 비고, 수수료는 그대로 남는다.
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(0);
      expect(await accountOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(43200);
      expect(await accountOf(s.collaborationId, 'STORE_REFUND')).toBe(56800);
      expect(await accountOf(s.collaborationId, 'FEE_REVENUE')).toBe(10000);
      // 지급은 바로 보내지 않고 지급일에 보낸다. 환급은 바로 나간다.
      const payouts = await prisma.payout.findMany();
      expect(payouts).toHaveLength(1);
      expect(payouts[0]).toMatchObject({
        collaborationId: s.collaborationId,
        amount: 43200,
        status: 'PENDING',
        scheduledFor: PAYDAY,
      });
      expect(payoutPort.sent).toHaveLength(0);
      const refunds = await prisma.refund.findMany();
      expect(refunds).toHaveLength(1);
      expect(refunds[0]).toMatchObject({ amount: 56800, status: 'DONE' });
      expect(pg.refunds).toHaveLength(1);
      expect(pg.refunds[0]).toMatchObject({
        pgTransactionId: `tx-${s.collaborationId}`,
        amount: 56800,
      });
      const job = jobKeys().filter((k) => k.startsWith('payout:'));
      expect(job).toEqual([`payout:${payouts[0].id}`]);
    });

    it('settles 12500 views as 25000 paid and 35000 refunded', async () => {
      // 캔버스 F4의 숫자: 1,000회당 2,000원, 상한 60,000원.
      const s = await seed({ ratePerThousand: 2000, perViewCap: 60000 });
      await submitAndSettle(s, 12500);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect(
        await prisma.settlement.findUniqueOrThrow({
          where: { collaborationId: s.collaborationId },
        }),
      ).toMatchObject({
        finalViews: 12500,
        payoutAmount: 25000,
        refundAmount: 35000,
      });
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(0);
      expect(await accountOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(25000);
      expect(await accountOf(s.collaborationId, 'STORE_REFUND')).toBe(35000);
      expect(await accountOf(s.collaborationId, 'FEE_REVENUE')).toBe(6000);
      expect(await prisma.payout.findMany()).toMatchObject([{ amount: 25000 }]);
      expect(await prisma.refund.findMany()).toMatchObject([{ amount: 35000 }]);
    });

    it('settles fixed cash plus view pay and refunds only the unused cap', async () => {
      // 고정 현금 30,000원 + 조회수 수당 상한 60,000원: 보관 90,000원 + 수수료 9,000원.
      const s = await seed({
        rewardType: 'PER_VIEW',
        fixedCash: 30000,
        ratePerThousand: 2000,
        perViewCap: 60000,
      });
      await submitAndSettle(s, 12500);
      expect(
        await prisma.settlement.findUniqueOrThrow({
          where: { collaborationId: s.collaborationId },
        }),
      ).toMatchObject({
        finalViews: 12500,
        payoutAmount: 55000,
        refundAmount: 35000,
      });
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(0);
      expect(await accountOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(55000);
      expect(await accountOf(s.collaborationId, 'STORE_REFUND')).toBe(35000);
      expect(await accountOf(s.collaborationId, 'FEE_REVENUE')).toBe(9000);
      expect(await prisma.payout.findMany()).toMatchObject([{ amount: 55000 }]);
      expect(await prisma.refund.findMany()).toMatchObject([{ amount: 35000 }]);
    });

    it('does not settle a fixed cash only collaboration before the period ends', async () => {
      const s = await seed({ rewardType: 'FIXED_ONLY', fixedCash: 30000 });
      await submit(s.collaborationId, REELS_URL).expect(200);
      clock.set(new Date(T0.getTime() + 7 * DAY - MINUTE));
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(await prisma.settlement.count()).toBe(0);
      expect(await prisma.payout.count()).toBe(0);
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(30000);
    });

    describe('delivery gate', () => {
      const FIXED = { rewardType: 'FIXED_ONLY', fixedCash: 30000 } as const;
      const payableOf = (id: string) =>
        prisma.ledgerEntry.count({
          where: {
            collaborationId: id,
            debitAccount: 'ESCROW',
            creditAccount: 'CREATOR_PAYABLE',
          },
        });
      const rowOf = (id: string) =>
        prisma.deliveryConfirmation.findUniqueOrThrow({
          where: { collaborationId: id },
        });
      // 제출 직후의 대기 행의 기한을 뒤로 민다(운영 재개의 기한 연장과 같다). 자동 확인 작업은 잠근 뒤 기한을 다시 봐 아무 일도 하지 않는다.
      const extendDeliveryDue = (id: string, at: Date) =>
        prisma.deliveryConfirmation.update({
          where: { collaborationId: id },
          data: { confirmDueAt: at },
        });
      // 납품 자동 확인 작업이 빠진 것을 흉내 낸다(Redis 유실, 재시도 소진).
      const dropAutoConfirmJob = (id: string) =>
        scheduler.cancel(`delivery-auto-confirm:${id}`);

      it('does not settle fixed cash before the delivery is confirmed', async () => {
        const s = await seed(FIXED);
        await submit(s.collaborationId, REELS_URL).expect(200);
        await extendDeliveryDue(
          s.collaborationId,
          new Date(T0.getTime() + 8 * DAY),
        );
        clock.set(new Date(T0.getTime() + 7 * DAY));
        await expect(
          app
            .get(SettlementsService)
            .settle(s.collaborationId, `settle:${s.collaborationId}`),
        ).rejects.toThrow();
        expect((await collaborationOf(s.collaborationId)).stage).toBe(
          'COUNTING',
        );
        expect(await prisma.settlement.count()).toBe(0);
        expect(await payableOf(s.collaborationId)).toBe(0);
        expect(await prisma.payout.count()).toBe(0);
        expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(30000);
        expect((await rowOf(s.collaborationId)).status).toBe('PENDING');
      });

      it('auto confirms an overdue pending delivery inside the settle job and then settles', async () => {
        const s = await seed(FIXED);
        await submit(s.collaborationId, REELS_URL).expect(200);
        await dropAutoConfirmJob(s.collaborationId);
        clock.set(new Date(T0.getTime() + 7 * DAY));
        await scheduler.runDue(clock.now());
        expect(await rowOf(s.collaborationId)).toMatchObject({
          status: 'CONFIRMED',
          confirmedBy: 'AUTO',
          confirmedAt: clock.now(),
        });
        expect((await collaborationOf(s.collaborationId)).stage).toBe(
          'SETTLED',
        );
        expect(await payableOf(s.collaborationId)).toBe(1);
        expect(await accountOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(
          30000,
        );
        expect(await prisma.payout.count()).toBe(1);
        // 크리에이터에게 납품 확인 알림이 한 번 나간다(자동 확인 작업이 했을 때와 같다).
        expect(
          await prisma.notification.count({
            where: { kind: 'DELIVERY_CONFIRMED' },
          }),
        ).toBe(1);
      });

      it('retries the settle job when the delivery is pending and not yet due', async () => {
        const s = await seed(FIXED);
        await submit(s.collaborationId, REELS_URL).expect(200);
        const newDue = new Date(T0.getTime() + 8 * DAY);
        await extendDeliveryDue(s.collaborationId, newDue);
        clock.set(new Date(T0.getTime() + 7 * DAY));
        const ran = await scheduler.runDue(clock.now(), {
          allowFailures: true,
        });
        // 던진 작업은 실패로 남아 큐가 다시 시도한다. 마지막 시도라면 운영자에게 알린다.
        const failed = ran.filter((j) => j.status === 'failed');
        expect(failed.map((j) => j.name)).toEqual(['settle']);
        expect(alert).toHaveBeenCalledWith(
          expect.objectContaining({
            subject: expect.stringContaining('납품 확인') as string,
          }),
        );
        expect(await payableOf(s.collaborationId)).toBe(0);

        // 기한이 지난 뒤 다시 돈 작업은 자동 확인하고 정산한다.
        clock.set(new Date(newDue.getTime() + MINUTE));
        await app
          .get(SettlementsService)
          .settle(s.collaborationId, `settle:${s.collaborationId}`);
        expect(await rowOf(s.collaborationId)).toMatchObject({
          status: 'CONFIRMED',
          confirmedBy: 'AUTO',
        });
        expect(await payableOf(s.collaborationId)).toBe(1);
      });

      it('settles a collaboration submitted before this change without a confirmation row as before', async () => {
        const s = await seed(FIXED);
        await submit(s.collaborationId, REELS_URL).expect(200);
        // 배포 전에 제출한 협업은 확인 행도 자동 확인 작업도 없다.
        await prisma.deliveryConfirmation.delete({
          where: { collaborationId: s.collaborationId },
        });
        await dropAutoConfirmJob(s.collaborationId);
        clock.set(new Date(T0.getTime() + 7 * DAY));
        await scheduler.runDue(clock.now());
        expect((await collaborationOf(s.collaborationId)).stage).toBe(
          'SETTLED',
        );
        expect(await payableOf(s.collaborationId)).toBe(1);
        expect(await accountOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(
          30000,
        );
        expect(
          await prisma.deliveryConfirmation.count({
            where: { collaborationId: s.collaborationId },
          }),
        ).toBe(0);
      });

      it('does nothing for a collaboration halted by a delivery dispute', async () => {
        const s = await seed(FIXED);
        await submit(s.collaborationId, REELS_URL).expect(200);
        await app
          .get(DeliveriesService)
          .dispute(s.ownerId, s.collaborationId, { reason: 'LINK_BROKEN' });
        expect((await collaborationOf(s.collaborationId)).stage).toBe('HALTED');
        // 때가 된 작업이 돌아도 조용히 끝난다(실패 없음).
        clock.set(new Date(T0.getTime() + 8 * DAY));
        await scheduler.runDue(clock.now());
        expect((await collaborationOf(s.collaborationId)).stage).toBe('HALTED');
        expect(await payableOf(s.collaborationId)).toBe(0);
        expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(30000);

        // 방어: 운영 재개 등으로 단계가 COUNTING으로 돌아와도 이의 행이 있으면 돈은 나가지 않고 작업은 조용히 끝난다.
        await prisma.collaboration.update({
          where: { id: s.collaborationId },
          data: {
            stage: 'COUNTING',
            haltedReason: null,
            stageBeforeHalt: null,
          },
        });
        await expect(
          app
            .get(SettlementsService)
            .settle(s.collaborationId, `settle:${s.collaborationId}`),
        ).resolves.toBeUndefined();
        expect((await collaborationOf(s.collaborationId)).stage).toBe(
          'COUNTING',
        );
        expect(await payableOf(s.collaborationId)).toBe(0);
        expect(await prisma.settlement.count()).toBe(0);
        expect((await rowOf(s.collaborationId)).status).toBe('DISPUTED');
      });
    });

    it('settles a fixed cash only collaboration on the day the period ends', async () => {
      const s = await seed({ rewardType: 'FIXED_ONLY', fixedCash: 30000 });
      await submitAndSettle(s, 'ignored');
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      // 조회수를 읽지 않아 finalViews가 없고, 3일 실패 규칙에 걸리지도 않는다.
      expect(
        await prisma.settlement.findUniqueOrThrow({
          where: { collaborationId: s.collaborationId },
        }),
      ).toMatchObject({
        finalViews: null,
        payoutAmount: 30000,
        refundAmount: 0,
        settledAt: new Date(T0.getTime() + 7 * DAY),
      });
      expect(await snapshotsOf(s.collaborationId)).toEqual([]);
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(0);
      expect(await accountOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(30000);
      expect(await accountOf(s.collaborationId, 'STORE_REFUND')).toBe(0);
      expect(await accountOf(s.collaborationId, 'FEE_REVENUE')).toBe(3000);
      expect(await prisma.payout.findMany()).toMatchObject([{ amount: 30000 }]);
      // 환급할 돈이 없으니 PG 환급도 없다.
      expect(pg.refunds).toHaveLength(0);
      expect(alert).not.toHaveBeenCalled();
      expect(
        await prisma.notification.count({
          where: { kind: 'SETTLEMENT_CONFIRMED' },
        }),
      ).toBe(1);
    });

    it('caps the view pay at the cap of the terms', async () => {
      const s = await seed({ ratePerThousand: 2000, perViewCap: 60000 });
      await submitAndSettle(s, 9999999);
      expect(
        await prisma.settlement.findUniqueOrThrow({
          where: { collaborationId: s.collaborationId },
        }),
      ).toMatchObject({ payoutAmount: 60000, refundAmount: 0 });
    });

    it('settles a legacy collaboration with the same amounts as before', async () => {
      // 조건 사본을 옛 모양(건당 10원)으로 넣는다: 4320회 → 43200 / 56800.
      const s = await seed({ legacyCopy: true });
      await submitAndSettle(s, 4320);
      expect(
        await prisma.settlement.findUniqueOrThrow({
          where: { collaborationId: s.collaborationId },
        }),
      ).toMatchObject({
        finalViews: 4320,
        payoutAmount: 43200,
        refundAmount: 56800,
      });
      expect(await accountOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(43200);
      expect(await accountOf(s.collaborationId, 'STORE_REFUND')).toBe(56800);
    });

    it('refuses to settle when the escrow balance differs from the copied burden', async () => {
      // 보관액(90,000)이 조건의 최대 현금 부담(100,000)과 다르면 확인할 때 돈을 움직이지 않고 되돌린다(계산은 확인 전 그대로다).
      const s = await seed({ paidEscrow: 90000 });
      await submit(s.collaborationId, reelWithViews(4320)).expect(200);
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      const before = await ledgerOf(s.collaborationId);
      await expect(confirmAsOwner(s.collaborationId)).rejects.toThrow(
        '최대 현금 부담',
      );
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(await settlementOf(s.collaborationId)).toMatchObject({
        status: 'UNCONFIRMED',
        settledAt: null,
        confirmedBy: null,
      });
      expect(await prisma.payout.count()).toBe(0);
      expect(await prisma.refund.count()).toBe(0);
      expect(await ledgerOf(s.collaborationId)).toHaveLength(before.length);
    });

    it('notifies the settlement once with the canvas text', async () => {
      const s = await seed();
      await submitAndSettle(s, 4320);
      // 계산이 만들어질 때의 알림(확인 요청)이 먼저, 확인 뒤의 정산 알림이 나중이다.
      // 그 앞에 제출 48시간 뒤의 납품 자동 확인 알림이 있다(돈은 옮기지 않는 알림이다).
      expect(pushTo(s.creatorId).map((p) => p.body)).toEqual([
        '납품이 확인됐어요.',
        '조회수 집계가 끝났어요. 계산을 확인해 보세요.',
        '정산 43,200원이 다음 주 수요일에 들어와요.',
      ]);
      expect(
        pushTo(s.ownerId)
          .map((p) => p.body)
          .filter((b) => b.startsWith('조회수 집계')),
      ).toEqual([
        '조회수 집계가 끝났어요. 자료를 확인해 주세요.',
        '조회수 집계가 끝났어요. 56,800원을 돌려드려요.',
      ]);
      const rows = await prisma.notification.findMany({
        where: {
          kind: { in: ['SETTLEMENT_CONFIRMED', 'SETTLEMENT_REFUNDED'] },
        },
      });
      expect(rows.map((r) => r.dedupeKey).sort()).toEqual([
        `settle-refund:${s.collaborationId}`,
        `settled:${s.collaborationId}`,
      ]);
    });

    it('sends the owner to the result screen from the settlement notice', async () => {
      const s = await seed();
      await submitAndSettle(s, 4320);
      expect(
        await prisma.notification.findMany({
          where: { kind: 'SETTLEMENT_REFUNDED' },
        }),
      ).toMatchObject([
        { targetKind: 'STORE_RESULT', targetId: s.collaborationId },
      ]);
    });

    it('says only that the settlement is over for a fixed cash only collaboration', async () => {
      const s = await seed({ rewardType: 'FIXED_ONLY', fixedCash: 30000 });
      await submitAndSettle(s, 'ignored');
      expect(
        pushTo(s.ownerId)
          .map((p) => p.body)
          .filter((b) => !b.includes('올렸어요')),
      ).toEqual(['정산이 끝났어요.']);
      expect(
        await prisma.notification.findMany({
          where: { kind: 'SETTLEMENT_REFUNDED' },
        }),
      ).toMatchObject([
        { targetKind: 'STORE_RESULT', targetId: s.collaborationId },
      ]);
    });

    it('sends no settlement notice to the owner of a voucher only collaboration', async () => {
      const s = await seed({ rewardType: 'VOUCHER' });
      await submit(s.collaborationId, REELS_URL).expect(200);
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect(
        await prisma.notification.count({
          where: { kind: 'SETTLEMENT_REFUNDED' },
        }),
      ).toBe(0);
    });

    describe('usual views of the store account', () => {
      it('saves the usual views and a 3.1 multiplier once when the collaboration settles', async () => {
        const s = await seed({
          ratePerThousand: 2000,
          perViewCap: 60000,
          instagram: 'https://www.instagram.com/haru_cup/',
        });
        const read = jest.spyOn(app.get(ViewCountPort), 'readAccountAverage');
        await submitAndSettle(s, 12500);
        // 12500 / 4000 = 3.125 → 31
        expect(await settlementOf(s.collaborationId)).toMatchObject({
          finalViews: 12500,
          usualViews: 4000,
          multiplierTenths: 31,
          usualReadAt: new Date(T0.getTime() + 7 * DAY),
        });
        expect(read).toHaveBeenCalledTimes(1);
        expect(read).toHaveBeenCalledWith('haru_cup');
        // 같은 작업이 다시 돌아도 다시 읽지 않는다.
        const job = settleJob(s.collaborationId);
        await scheduler.registry.run(job.name, job.payload);
        expect(read).toHaveBeenCalledTimes(1);
      });

      it('does not read the usual views again when the first read failed', async () => {
        const s = await seed({
          instagram: 'https://www.instagram.com/unavailable_store/',
        });
        const read = jest.spyOn(app.get(ViewCountPort), 'readAccountAverage');
        await submitAndSettle(s, 4320);
        const row = await settlementOf(s.collaborationId);
        expect(row).toMatchObject({ usualViews: null, multiplierTenths: null });
        expect(row.usualReadAt).not.toBeNull();
        const job = settleJob(s.collaborationId);
        await scheduler.registry.run(job.name, job.payload);
        expect(read).toHaveBeenCalledTimes(1);
      });

      it('leaves the comparison empty for a store without an instagram link', async () => {
        const s = await seed();
        const read = jest.spyOn(app.get(ViewCountPort), 'readAccountAverage');
        await submitAndSettle(s, 4320);
        const row = await settlementOf(s.collaborationId);
        expect(row).toMatchObject({ usualViews: null, multiplierTenths: null });
        expect(row.usualReadAt).not.toBeNull();
        expect(read).not.toHaveBeenCalled();
      });

      it('leaves the multiplier empty when the usual views are zero', async () => {
        const s = await seed({
          instagram: 'https://www.instagram.com/haru_cup/',
        });
        jest
          .spyOn(app.get(ViewCountPort), 'readAccountAverage')
          .mockResolvedValue(0);
        await submitAndSettle(s, 4320);
        expect(await settlementOf(s.collaborationId)).toMatchObject({
          usualViews: null,
          multiplierTenths: null,
        });
      });

      it('fails the confirmation steps on an unexpected error and fills the usual views on the retry', async () => {
        const s = await seed({
          ratePerThousand: 2000,
          perViewCap: 60000,
          instagram: 'https://www.instagram.com/haru_cup/',
        });
        // ViewCountUnavailableError만 "못 읽음"으로 삼킨다. 그 밖의 오류는 던져 다시 돌게 한다(돈은 이미 옮겨졌다).
        jest
          .spyOn(app.get(ViewCountPort), 'readAccountAverage')
          .mockRejectedValueOnce(new Error('boom'));
        await submit(s.collaborationId, reelWithViews(12500)).expect(200);
        clock.set(new Date(T0.getTime() + 7 * DAY));
        await scheduler.runDue(clock.now());
        clock.set(new Date(T0.getTime() + 9 * DAY));
        const ran = await scheduler.runDue(clock.now(), {
          allowFailures: true,
        });
        expect(
          ran.some(
            (j) =>
              j.name === 'settlement-auto-confirm' && j.status === 'failed',
          ),
        ).toBe(true);
        expect((await settlementOf(s.collaborationId)).usualReadAt).toBeNull();
        // 큐가 같은 작업을 다시 돌리면 이미 확인된 정산의 남은 단계를 이어서 한다.
        await scheduler.registry.run('settlement-auto-confirm', {
          collaborationId: s.collaborationId,
        });
        expect(await settlementOf(s.collaborationId)).toMatchObject({
          usualViews: 4000,
          multiplierTenths: 31,
        });
      });

      it('does not read the usual views for a fixed cash only collaboration', async () => {
        const s = await seed({
          rewardType: 'FIXED_ONLY',
          fixedCash: 30000,
          instagram: 'https://www.instagram.com/haru_cup/',
        });
        const read = jest.spyOn(app.get(ViewCountPort), 'readAccountAverage');
        await submitAndSettle(s, 'ignored');
        expect(read).not.toHaveBeenCalled();
        expect((await settlementOf(s.collaborationId)).usualReadAt).toBeNull();
      });
    });

    it('pays nothing and refunds the full cap for zero views', async () => {
      const s = await seed();
      await submitAndSettle(s, 0);
      expect(await prisma.settlement.findMany()).toMatchObject([
        { finalViews: 0, payoutAmount: 0, refundAmount: 100000 },
      ]);
      expect(await prisma.payout.count()).toBe(0);
      expect(await prisma.refund.findMany()).toMatchObject([
        { amount: 100000, status: 'DONE' },
      ]);
      expect(await accountOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(0);
      expect(await accountOf(s.collaborationId, 'STORE_REFUND')).toBe(100000);
      // 0원 지급의 정산 알림은 보내지 않는다.
      expect(
        await prisma.notification.count({
          where: { kind: 'SETTLEMENT_CONFIRMED' },
        }),
      ).toBe(0);
      expect(
        await prisma.notification.count({
          where: { kind: 'SETTLEMENT_REFUNDED' },
        }),
      ).toBe(1);
    });

    it('caps the payout at the cap', async () => {
      const s = await seed();
      await submitAndSettle(s, 5000000);
      expect(await prisma.settlement.findMany()).toMatchObject([
        { finalViews: 5000000, payoutAmount: 100000, refundAmount: 0 },
      ]);
      expect(await prisma.refund.count()).toBe(0);
      expect(pg.refunds).toHaveLength(0);
      expect(await prisma.payout.findMany()).toMatchObject([
        { amount: 100000, status: 'PENDING' },
      ]);
      // 돌려줄 돈이 0원이어도 G1로 가는 길이 이 알림뿐이라 금액 문장 없는 알림이 나간다.
      expect(
        await prisma.notification.findMany({
          where: { kind: 'SETTLEMENT_REFUNDED' },
        }),
      ).toMatchObject([
        {
          targetKind: 'STORE_RESULT',
          targetId: s.collaborationId,
          dedupeKey: `settle-refund:${s.collaborationId}`,
        },
      ]);
      expect(
        pushTo(s.ownerId)
          .map((p) => p.body)
          .filter((b) => b.startsWith('조회수 집계')),
      ).toEqual([
        '조회수 집계가 끝났어요. 자료를 확인해 주세요.',
        '조회수 집계가 끝났어요.',
      ]);
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(0);
    });

    it('does not pay or refund twice when the settle job runs twice', async () => {
      const s = await seed();
      await submitAndSettle(s, 4320);
      const entries = (await ledgerOf(s.collaborationId)).length;
      const job = settleJob(s.collaborationId);
      await scheduler.registry.run(job.name, job.payload);
      await scheduler.registry.run(job.name, job.payload);
      expect(await prisma.settlement.count()).toBe(1);
      expect(await prisma.payout.count()).toBe(1);
      expect(await prisma.refund.count()).toBe(1);
      expect(pg.refunds).toHaveLength(1);
      expect((await ledgerOf(s.collaborationId)).length).toBe(entries);
      expect(
        await prisma.notification.count({
          where: {
            kind: { in: ['SETTLEMENT_CONFIRMED', 'SETTLEMENT_REFUNDED'] },
          },
        }),
      ).toBe(2);
      expect(jobKeys().filter((k) => k.startsWith('payout:'))).toHaveLength(1);
    });

    it('finishes the refund and the notices when the job died after the settlement committed', async () => {
      const s = await seed();
      const refunds = app.get(RefundsService);
      jest
        .spyOn(refunds, 'execute')
        .mockRejectedValueOnce(new Error('process died'));
      await submit(s.collaborationId, reelWithViews(4320)).expect(200);
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      await expect(confirmAsOwner(s.collaborationId)).rejects.toThrow(
        'process died',
      );
      // 정산은 커밋됐고 환급은 아직 나가지 않았다.
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect(await prisma.refund.findMany()).toMatchObject([
        { amount: 56800, status: 'PENDING' },
      ]);
      expect(pg.refunds).toHaveLength(0);

      // 큐가 자동 확인 작업을 때가 되어 돌리면 이미 확인된 정산의 남은 단계를 이어서 한다.
      clock.set(new Date(T0.getTime() + 9 * DAY));
      await scheduler.runDue(clock.now());
      expect(await prisma.refund.findMany()).toMatchObject([
        { status: 'DONE' },
      ]);
      expect(pg.refunds).toHaveLength(1);
      expect(await prisma.payout.count()).toBe(1);
      expect(await prisma.settlement.count()).toBe(1);
      expect(
        await prisma.notification.count({
          where: { kind: 'SETTLEMENT_CONFIRMED' },
        }),
      ).toBe(1);
      expect(
        await prisma.notification.count({
          where: { kind: 'SETTLEMENT_REFUNDED' },
        }),
      ).toBe(1);
    });

    it('does nothing when the collaboration is not counting', async () => {
      const s = await seed();
      const job = settleJob(s.collaborationId);
      await scheduler.registry.run(job.name, job.payload);
      expect(await prisma.settlement.count()).toBe(0);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('FUNDED');
      expect(
        await prisma.ledgerEntry.count({
          where: { creditAccount: 'CREATOR_PAYABLE' },
        }),
      ).toBe(0);
    });

    it('uses the last readable snapshot when day 7 cannot be read', async () => {
      const s = await seed();
      jest
        .spyOn(app.get(PlatformMetricsPort), 'readMetrics')
        .mockResolvedValueOnce(metricsOf(100))
        .mockResolvedValueOnce(metricsOf(200))
        .mockResolvedValueOnce(metricsOf(300))
        .mockResolvedValueOnce(metricsOf(400))
        .mockResolvedValueOnce(metricsOf(500))
        .mockResolvedValueOnce(metricsOf(600))
        .mockResolvedValueOnce(metricsOf(700))
        .mockRejectedValue(new SnsMetricUnavailableError());
      await submit(s.collaborationId, REELS_URL).expect(200);
      for (let day = 0; day <= 7; day += 1) {
        clock.set(new Date(T0.getTime() + day * DAY));
        await scheduler.runDue(clock.now());
      }
      await confirmAsOwner(s.collaborationId);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect(await prisma.settlement.findMany()).toMatchObject([
        { finalViews: 700, payoutAmount: 7000, refundAmount: 93000 },
      ]);
    });

    it('takes the day 7 snapshot itself when its own job has not run yet', async () => {
      const s = await seed();
      await submit(s.collaborationId, reelWithViews(4320)).expect(200);
      await scheduler.cancel(`view-snapshot:${s.collaborationId}:7`);
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      const days = (await snapshotsOf(s.collaborationId)).map(
        (r) => r.dayIndex,
      );
      expect(days).toContain(7);
      expect(await prisma.settlement.findMany()).toMatchObject([
        { finalViews: 4320, payoutAmount: 43200 },
      ]);
    });

    it('waits for a capture instead of settling when no snapshot is readable at settlement time', async () => {
      const s = await seed();
      await submit(s.collaborationId, UNAVAILABLE_REEL).expect(200);
      await confirmDeliveryRow(s.collaborationId);
      const job = settleJob(s.collaborationId);
      await scheduler.registry.run(job.name, job.payload);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(await prisma.settlement.count()).toBe(0);
      expect(await prisma.payout.count()).toBe(0);
      expect(await prisma.refund.count()).toBe(0);
      expect(alert).not.toHaveBeenCalled();
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(100000);

      // 캡처가 오지 않으면 기한에 멈춘다.
      await scheduler.registry.run('evidence-missing-halt', {
        collaborationId: s.collaborationId,
      });
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'HALTED',
        stageBeforeHalt: 'COUNTING',
        haltedReason: 'VIEW_COUNT_UNAVAILABLE',
      });
      expect(await prisma.settlement.count()).toBe(0);
      expect(alert).toHaveBeenCalledTimes(1);
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(100000);
    });

    it('keeps every collaboration ledger balanced after each scenario', async () => {
      // 옛 금액(단가 10,000원, 상한 100,000원), 새 기본값(2,000원, 60,000원), 고정 현금만, 고정 현금 + 조회수 수당 모두.
      // burden은 최대 현금 부담이다.
      for (const [over, burden] of [
        [{}, 100000],
        [{ ratePerThousand: 2000, perViewCap: 60000 }, 60000],
        [{ rewardType: 'FIXED_ONLY', fixedCash: 30000 }, 30000],
        [
          {
            rewardType: 'PER_VIEW',
            fixedCash: 30000,
            ratePerThousand: 2000,
            perViewCap: 60000,
          },
          90000,
        ],
      ] as const) {
        for (const views of [0, 4320, 12500, 9999999]) {
          const s = await seed(over);
          await submitAndSettle(s, views);
          const entries = await ledgerOf(s.collaborationId);
          assertBalanced(entries);
          expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(0);
          // 낸 돈 전부(최대 현금 부담 + 수수료)가 지급 예정, 환급, 수수료로 남김없이 나뉜다.
          const total =
            (await accountOf(s.collaborationId, 'CREATOR_PAYABLE')) +
            (await accountOf(s.collaborationId, 'STORE_REFUND')) +
            (await accountOf(s.collaborationId, 'FEE_REVENUE'));
          expect(total).toBe(burden + Math.floor(burden / 10));
          scheduler.jobs.length = 0;
          clock.set(T0);
        }
      }
      // 시나리오 열여섯 개가 원격 DB에 줄지어 쓴다. 판본·오퍼 닫기 쿼리가 더해져 기본 30초로는 모자란다.
    }, 120000);
  });

  describe('payout', () => {
    const PAYDAY = new Date('2026-12-16T01:00:00.000Z');

    it('sends the payout on the payday and not before', async () => {
      const s = await seed();
      await registerAccount();
      await submitAndSettle(s, 4320);
      expect(payoutPort.sent).toHaveLength(0);

      // 지급일 10시 1분 전까지는 보내지 않는다.
      clock.set(new Date(PAYDAY.getTime() - MINUTE));
      await scheduler.runDue(clock.now());
      expect(payoutPort.sent).toHaveLength(0);
      expect((await prisma.payout.findFirstOrThrow()).status).toBe('PENDING');

      clock.set(PAYDAY);
      await scheduler.runDue(clock.now());
      expect(payoutPort.sent).toHaveLength(1);
      expect(payoutPort.sent[0]).toMatchObject({
        bankCode: '004',
        accountNumber: '110123456789',
        holderName: '김민지',
        amount: 43200,
      });
      const payout = await prisma.payout.findFirstOrThrow();
      expect(payout.status).toBe('DONE');
      expect(payout.externalId).toBe(`fake-payout-payout:${payout.id}`);
      expect(pushTo(s.creatorId).map((p) => p.body)).toContain(
        '43,200원이 지급됐어요.',
      );
      expect(
        await prisma.notification.findMany({ where: { kind: 'PAYOUT_DONE' } }),
      ).toMatchObject([{ dedupeKey: `payout-done:${payout.id}` }]);
    });

    it('logs PAYOUT_RESULT with the amount and a job request id, without account numbers', async () => {
      const lines: string[] = [];
      for (const level of ['log', 'warn', 'error'] as const) {
        jest.spyOn(Logger.prototype, level).mockImplementation((m: unknown) => {
          if (typeof m === 'string' && m.startsWith('{')) lines.push(m);
        });
      }
      const s = await seed();
      await registerAccount();
      await submitAndSettle(s, 4320);
      clock.set(PAYDAY);
      await scheduler.runDue(clock.now());
      const payout = await prisma.payout.findFirstOrThrow();
      const logged = lines
        .map((l) => JSON.parse(l) as Record<string, unknown>)
        .filter((e) => e.event === 'PAYOUT_RESULT');
      expect(logged).toEqual([
        expect.objectContaining({
          event: 'PAYOUT_RESULT',
          userId: s.creatorId,
          target: s.collaborationId,
          amount: 43200,
          ref: payout.id,
          result: 'ALLOWED',
          requestId: `job:payout-send:payout:${payout.id}`,
        }),
      ]);
      const all = lines.join('\n');
      expect(all).not.toContain('110123456789');
      expect(all).not.toContain('김민지');
    });

    it('still logs PAYOUT_RESULT as sent and then as DB_UPDATE_FAILED when saving DONE fails after the transfer', async () => {
      const lines: string[] = [];
      for (const level of ['log', 'warn', 'error'] as const) {
        jest.spyOn(Logger.prototype, level).mockImplementation((m: unknown) => {
          if (typeof m === 'string' && m.startsWith('{')) lines.push(m);
        });
      }
      const s = await seed();
      await registerAccount();
      await submitAndSettle(s, 4320);
      const payout = await prisma.payout.findFirstOrThrow();
      jest
        .spyOn(app.get(SettlementsRepository), 'markPayoutDone')
        .mockRejectedValueOnce(new Error('db down'));
      await expect(
        scheduler.registry.run('payout-send', { payoutId: payout.id }),
      ).rejects.toThrow('db down');
      // 송금은 나갔다. 로그에서 그 사실이 사라지지 않고, DB 반영 실패는 따로 남는다.
      expect(payoutPort.sent).toHaveLength(1);
      const logged = lines
        .map((l) => JSON.parse(l) as Record<string, unknown>)
        .filter((e) => e.event === 'PAYOUT_RESULT');
      expect(logged).toMatchObject([
        {
          result: 'ALLOWED',
          reason: 'SENT',
          amount: 43200,
          ref: payout.id,
        },
        {
          result: 'FAILED',
          reason: 'DB_UPDATE_FAILED',
          amount: 43200,
          ref: payout.id,
        },
      ]);
    });

    it('does not send twice when the payout job runs twice', async () => {
      const s = await seed();
      await registerAccount();
      await submitAndSettle(s, 4320);
      clock.set(PAYDAY);
      await scheduler.runDue(clock.now());
      const payout = await prisma.payout.findFirstOrThrow();
      await scheduler.registry.run('payout-send', { payoutId: payout.id });
      await scheduler.registry.run('payout-send', { payoutId: payout.id });
      expect(payoutPort.sent).toHaveLength(1);
      expect(
        await prisma.notification.count({ where: { kind: 'PAYOUT_DONE' } }),
      ).toBe(1);
    });

    it('sends the payout with the same key when the job died after sending', async () => {
      const s = await seed();
      await registerAccount();
      await submitAndSettle(s, 4320);
      const payout = await prisma.payout.findFirstOrThrow();
      // 송금은 나갔는데 DONE으로 바꾸기 전에 죽었다: 단계는 PENDING 그대로, 포트에는 기록이 있다.
      await payoutPort.send({
        bankCode: '004',
        accountNumber: '110123456789',
        holderName: '김민지',
        amount: 43200,
        idempotencyKey: `payout:${payout.id}`,
      });
      clock.set(PAYDAY);
      await scheduler.runDue(clock.now());
      expect(payoutPort.sent).toHaveLength(1);
      expect((await prisma.payout.findFirstOrThrow()).status).toBe('DONE');
    });

    it('waits without an account and sends on the next payday after registration', async () => {
      const s = await seed();
      await submitAndSettle(s, 4320);
      // 지급일이 왔지만 계좌가 없다: 그대로 두고 작업은 오류 없이 끝난다.
      clock.set(PAYDAY);
      await scheduler.runDue(clock.now());
      expect(payoutPort.sent).toHaveLength(0);
      expect((await prisma.payout.findFirstOrThrow()).status).toBe('PENDING');
      expect(alert).not.toHaveBeenCalled();

      // 목요일 12:00 KST에 계좌를 등록해도 바로 보내지 않는다. 그다음 수요일(12-23 10:00 KST)에 보낸다.
      clock.set(new Date('2026-12-17T03:00:00.000Z'));
      await registerAccount();
      expect(payoutPort.sent).toHaveLength(0);
      const moved = await prisma.payout.findFirstOrThrow();
      expect(moved.scheduledFor).toEqual(new Date('2026-12-23T01:00:00.000Z'));
      expect(moved.status).toBe('PENDING');

      clock.set(new Date('2026-12-23T00:59:00.000Z'));
      await scheduler.runDue(clock.now());
      expect(payoutPort.sent).toHaveLength(0);
      clock.set(new Date('2026-12-23T01:00:00.000Z'));
      await scheduler.runDue(clock.now());
      expect(payoutPort.sent).toHaveLength(1);
      expect((await prisma.payout.findFirstOrThrow()).status).toBe('DONE');
      expect(
        await prisma.notification.count({ where: { kind: 'PAYOUT_DONE' } }),
      ).toBe(1);
    });

    it('keeps the payday when the account is registered before it', async () => {
      const s = await seed();
      await submitAndSettle(s, 4320);
      clock.set(new Date('2026-12-09T03:00:00.000Z'));
      await registerAccount();
      const row = await prisma.payout.findFirstOrThrow();
      expect(row.scheduledFor).toEqual(PAYDAY);
      expect(payoutPort.sent).toHaveLength(0);
      clock.set(PAYDAY);
      await scheduler.runDue(clock.now());
      expect(payoutPort.sent).toHaveLength(1);
    });

    it('leaves the payout pending and does not fail the job when the account key is unreadable', async () => {
      const s = await seed();
      await registerAccount();
      await submitAndSettle(s, 4320);
      jest
        .spyOn(app.get(PayoutAccountsService), 'getForPayout')
        .mockRejectedValue(
          new AppError(
            'INTERNAL',
            'PAYOUT_ACCOUNT_KEY가 없거나 올바르지 않아요.',
          ),
        );
      clock.set(PAYDAY);
      const ran = await scheduler.runDue(clock.now());
      expect(ran.filter((j) => j.status === 'failed')).toEqual([]);
      expect(payoutPort.sent).toHaveLength(0);
      expect((await prisma.payout.findFirstOrThrow()).status).toBe('PENDING');
    });

    it('marks the payout failed and alerts the operator when the transfer fails', async () => {
      const s = await seed();
      await registerAccount('fail 김민지');
      await submitAndSettle(s, 4320);
      clock.set(PAYDAY);
      await scheduler.runDue(clock.now());
      expect((await prisma.payout.findFirstOrThrow()).status).toBe('FAILED');
      expect(alert).toHaveBeenCalledTimes(1);
      expect(
        await prisma.notification.count({ where: { kind: 'PAYOUT_DONE' } }),
      ).toBe(0);
    });

    it('does not move payouts that are not yet due when an account is registered', async () => {
      const s = await seed();
      await submitAndSettle(s, 4320);
      clock.set(new Date('2026-12-10T03:00:00.000Z'));
      await registerAccount();
      expect((await prisma.payout.findFirstOrThrow()).scheduledFor).toEqual(
        PAYDAY,
      );
      expect(jobKeys().filter((k) => k.startsWith('payout:'))).toHaveLength(1);
    });
  });
  describe('unsubmitted refund', () => {
    const DUE = new Date(T0.getTime() + 14 * DAY);

    it('refunds cap and fee 14 days after funding when nothing was submitted', async () => {
      const s = await seed();
      clock.set(DUE);
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(s.collaborationId)).stage).toBe('REFUNDED');
      // 장부: 에스크로와 수수료 수익이 모두 환급 계정으로 간다.
      expect(await accountOf(s.collaborationId, 'STORE_REFUND')).toBe(110000);
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(0);
      expect(await accountOf(s.collaborationId, 'FEE_REVENUE')).toBe(0);
      expect(await prisma.refund.findMany()).toMatchObject([
        { amount: 110000, status: 'DONE' },
      ]);
      expect(pg.refunds).toHaveLength(1);
      expect(pg.refunds[0]).toMatchObject({
        pgTransactionId: `tx-${s.collaborationId}`,
        amount: 110000,
      });
      expect(await prisma.payout.count()).toBe(0);
      // 사장님에게는 환급 문구, 크리에이터에게는 종료 문구.
      expect(pushTo(s.ownerId).map((p) => p.body)).toEqual([
        '기한 안에 콘텐츠가 올라오지 않아 110,000원을 돌려드려요.',
      ]);
      expect(pushTo(s.creatorId).map((p) => p.body)).toContain(
        '제출 기한이 지나 협업이 종료됐어요.',
      );
      const rows = await prisma.notification.findMany({
        where: { kind: { in: ['UNSUBMITTED_REFUNDED', 'UNSUBMITTED_ENDED'] } },
      });
      expect(rows.map((r) => r.dedupeKey)).toEqual([
        `unsubmitted:${s.collaborationId}`,
        `unsubmitted:${s.collaborationId}`,
      ]);
    });

    it('does not refund when a link was submitted on day 13', async () => {
      const s = await seed();
      clock.set(new Date(T0.getTime() + 13 * DAY));
      await submit(s.collaborationId, reelWithViews(100)).expect(200);
      clock.set(DUE);
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(await prisma.refund.count()).toBe(0);
      expect(pg.refunds).toHaveLength(0);
      expect(await accountOf(s.collaborationId, 'STORE_REFUND')).toBe(0);
      // 취소가 실패해 작업이 남아 있어도 처리기가 단계를 보고 아무 일도 하지 않는다.
      await scheduler.registry.run('refund-unsubmitted', {
        collaborationId: s.collaborationId,
      });
      expect(await prisma.refund.count()).toBe(0);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
    });

    it('does not refund twice when the job runs twice', async () => {
      const s = await seed();
      clock.set(DUE);
      await scheduler.runDue(clock.now());
      const entries = (await ledgerOf(s.collaborationId)).length;
      const payload = { collaborationId: s.collaborationId };
      await scheduler.registry.run('refund-unsubmitted', payload);
      await scheduler.registry.run('refund-unsubmitted', payload);
      expect(await prisma.refund.count()).toBe(1);
      expect(pg.refunds).toHaveLength(1);
      expect((await ledgerOf(s.collaborationId)).length).toBe(entries);
      expect(
        await prisma.notification.count({
          where: {
            kind: { in: ['UNSUBMITTED_REFUNDED', 'UNSUBMITTED_ENDED'] },
          },
        }),
      ).toBe(2);
    });

    it('finishes the refund and the notices when the job died after the stage moved', async () => {
      const s = await seed();
      jest
        .spyOn(app.get(RefundsService), 'execute')
        .mockRejectedValueOnce(new Error('process died'));
      clock.set(DUE);
      await scheduler.runDue(clock.now(), { allowFailures: true });
      expect((await collaborationOf(s.collaborationId)).stage).toBe('REFUNDED');
      expect(await prisma.refund.findMany()).toMatchObject([
        { amount: 110000, status: 'PENDING' },
      ]);
      expect(pg.refunds).toHaveLength(0);

      await scheduler.registry.run('refund-unsubmitted', {
        collaborationId: s.collaborationId,
      });
      expect(await prisma.refund.findMany()).toMatchObject([
        { status: 'DONE' },
      ]);
      expect(pg.refunds).toHaveLength(1);
      expect(
        await prisma.notification.count({
          where: {
            kind: { in: ['UNSUBMITTED_REFUNDED', 'UNSUBMITTED_ENDED'] },
          },
        }),
      ).toBe(2);
      expect(await accountOf(s.collaborationId, 'STORE_REFUND')).toBe(110000);
    });

    it('ends a voucher-only collaboration without money', async () => {
      const s = await seed({ rewardType: 'VOUCHER' });
      clock.set(DUE);
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(s.collaborationId)).stage).toBe('REFUNDED');
      expect(await prisma.ledgerEntry.count()).toBe(0);
      expect(await prisma.refund.count()).toBe(0);
      expect(pg.refunds).toHaveLength(0);
      // 양쪽 모두 종료 문구뿐이고 금액 문구는 없다. 크리에이터는 기한 전에 도는 기한 알림 둘도 받았다.
      expect(pushTo(s.ownerId).map((p) => p.body)).toEqual([
        '제출 기한이 지나 협업이 종료됐어요.',
      ]);
      expect(pushTo(s.creatorId).map((p) => p.body)).toEqual([
        '콘텐츠 제출 기한이 3일 남았어요.',
        '콘텐츠 제출 기한이 1일 남았어요.',
        '제출 기한이 지나 협업이 종료됐어요.',
      ]);
      expect(
        await prisma.notification.count({
          where: { kind: 'UNSUBMITTED_REFUNDED' },
        }),
      ).toBe(0);
      // 다시 돌아도 알림은 그대로다(종료 둘, 기한 알림 둘 + 제출 알림 없음).
      await scheduler.registry.run('refund-unsubmitted', {
        collaborationId: s.collaborationId,
      });
      expect(await prisma.notification.count()).toBe(4);
    });

    it('leaves a halted or settled collaboration alone', async () => {
      const s = await seed();
      await prisma.collaboration.update({
        where: { id: s.collaborationId },
        data: { stage: 'HALTED', stageBeforeHalt: 'FUNDED' },
      });
      clock.set(DUE);
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(s.collaborationId)).stage).toBe('HALTED');
      expect(await prisma.refund.count()).toBe(0);
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(100000);
    });

    it('does not touch a collaboration that an operator already refunded', async () => {
      const s = await seed();
      await prisma.collaboration.update({
        where: { id: s.collaborationId },
        data: { stage: 'REFUNDED' },
      });
      await scheduler.registry.run('refund-unsubmitted', {
        collaborationId: s.collaborationId,
      });
      expect(await prisma.refund.count()).toBe(0);
      expect(pg.refunds).toHaveLength(0);
    });
  });

  describe('submit reminders', () => {
    // 제출 기한은 2026-12-15 12:00 KST다. 알림은 3일 전(12-12)과 하루 전(12-14) 날의 10:00 KST에 간다.
    const THREE_DAYS = new Date('2026-12-12T01:00:00.000Z');
    const ONE_DAY = new Date('2026-12-14T01:00:00.000Z');

    it('reminds the creator 3 days and 1 day before the due date', async () => {
      const s = await seed();
      clock.set(new Date(THREE_DAYS.getTime() - MINUTE));
      await scheduler.runDue(clock.now());
      expect(pushTo(s.creatorId)).toHaveLength(0);

      clock.set(THREE_DAYS);
      await scheduler.runDue(clock.now());
      expect(pushTo(s.creatorId).map((p) => p.body)).toEqual([
        '콘텐츠 제출 기한이 3일 남았어요.',
      ]);

      clock.set(ONE_DAY);
      await scheduler.runDue(clock.now());
      expect(pushTo(s.creatorId).map((p) => p.body)).toEqual([
        '콘텐츠 제출 기한이 3일 남았어요.',
        '콘텐츠 제출 기한이 1일 남았어요.',
      ]);
      const rows = await prisma.notification.findMany({
        where: { kind: 'SUBMIT_REMINDER' },
        orderBy: { createdAt: 'asc' },
      });
      expect(rows.map((r) => r.dedupeKey)).toEqual([
        `reminder:${s.collaborationId}:3`,
        `reminder:${s.collaborationId}:1`,
      ]);
      expect(rows[0]).toMatchObject({
        userId: s.creatorId,
        targetKind: 'COLLABORATION',
        targetId: s.collaborationId,
      });
    });

    it('sends one reminder when the job runs twice', async () => {
      const s = await seed();
      clock.set(THREE_DAYS);
      await scheduler.runDue(clock.now());
      await scheduler.registry.run('submit-reminder', {
        collaborationId: s.collaborationId,
        daysLeft: 3,
      });
      expect(
        await prisma.notification.count({ where: { kind: 'SUBMIT_REMINDER' } }),
      ).toBe(1);
    });

    it('does not remind a creator who already submitted', async () => {
      const s = await seed();
      await submit(s.collaborationId, reelWithViews(100)).expect(200);
      clock.set(ONE_DAY);
      await scheduler.runDue(clock.now());
      // 작업이 남아 있어도 단계가 FUNDED가 아니면 보내지 않는다.
      await scheduler.registry.run('submit-reminder', {
        collaborationId: s.collaborationId,
        daysLeft: 1,
      });
      expect(
        await prisma.notification.count({ where: { kind: 'SUBMIT_REMINDER' } }),
      ).toBe(0);
    });
  });
  describe('fix round 1', () => {
    const settlePayload = (id: string) => ({ collaborationId: id });

    it('waits for a capture instead of settling on day 4 when days 5 to 7 are unreadable and settle runs before the day 7 snapshot', async () => {
      const s = await seed();
      jest
        .spyOn(app.get(PlatformMetricsPort), 'readMetrics')
        .mockResolvedValueOnce(metricsOf(100))
        .mockResolvedValueOnce(metricsOf(200))
        .mockResolvedValueOnce(metricsOf(300))
        .mockResolvedValueOnce(metricsOf(400))
        .mockResolvedValueOnce(metricsOf(500))
        .mockRejectedValue(new SnsMetricUnavailableError());
      await submit(s.collaborationId, REELS_URL).expect(200);
      // 0~6일의 작업을 돌린다(5, 6일은 읽지 못한다).
      clock.set(new Date(T0.getTime() + 6 * DAY));
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(alert).not.toHaveBeenCalled();

      // 7일째: 정산 작업이 7일째 스냅샷 작업보다 먼저 돈다. 4일째 값으로 정산하지 않고 캡처를 기다린다.
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.registry.run('settle', settlePayload(s.collaborationId));
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(await prisma.settlement.count()).toBe(0);
      expect(await prisma.payout.count()).toBe(0);
      expect(await prisma.refund.count()).toBe(0);
      expect(await accountOf(s.collaborationId, 'ESCROW')).toBe(100000);
      expect(
        await prisma.notification.count({
          where: { kind: 'VIEW_EVIDENCE_REQUESTED' },
        }),
      ).toBe(1);
      expect(alert).not.toHaveBeenCalled();

      // 기한(기간이 끝난 뒤 3일)에 멈춘다. 뒤늦게 도는 7일째 작업과 남은 작업은 취소돼 경보가 더 나가지 않는다.
      clock.set(new Date(T0.getTime() + 10 * DAY));
      await scheduler.runDue(clock.now());
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'HALTED',
        stageBeforeHalt: 'COUNTING',
        haltedReason: 'VIEW_COUNT_UNAVAILABLE',
      });
      expect(alert).toHaveBeenCalledTimes(1);
      await scheduler.runDue(clock.now());
      expect(alert).toHaveBeenCalledTimes(1);
      expect(
        await prisma.notification.count({
          where: { kind: 'COLLABORATION_HALTED' },
        }),
      ).toBe(2);
    });

    it('finishes the halt on a retried evidence deadline job when the halt notice failed', async () => {
      const s = await seed();
      await submit(s.collaborationId, UNAVAILABLE_REEL).expect(200);
      await confirmDeliveryRow(s.collaborationId);
      await scheduler.registry.run('settle', settlePayload(s.collaborationId));
      const payload = { collaborationId: s.collaborationId };
      jest
        .spyOn(app.get(NotificationsService), 'notify')
        .mockRejectedValueOnce(new Error('inbox down'));
      await expect(
        scheduler.registry.run('evidence-missing-halt', payload),
      ).rejects.toThrow('inbox down');
      expect((await collaborationOf(s.collaborationId)).stage).toBe('HALTED');
      expect(
        await prisma.notification.count({
          where: { kind: 'COLLABORATION_HALTED' },
        }),
      ).toBe(0);

      await scheduler.registry.run('evidence-missing-halt', payload);
      expect(
        await prisma.notification.count({
          where: { kind: 'COLLABORATION_HALTED' },
        }),
      ).toBe(2);
      expect(await prisma.settlement.count()).toBe(0);
    });

    it('sends no false alarm when the halt loses the race to another transition', async () => {
      const s = await seed();
      await submit(s.collaborationId, REELS_URL).expect(200);
      // 정산이 먼저 이겨 협업이 이미 COUNTING이 아니다: 읽어 둔 낡은 협업 객체로 멈추려 한다.
      const stale = await collaborationOf(s.collaborationId);
      await prisma.collaboration.update({
        where: { id: s.collaborationId },
        data: { stage: 'SETTLED' },
      });
      await app.get(SettlementsService).halt(stale);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect(alert).not.toHaveBeenCalled();
      expect(await prisma.notification.count()).toBe(1);
    });

    it('rejects a submission at or after the due time and accepts one just before it', async () => {
      const s = await seed();
      const due = new Date(T0.getTime() + 14 * DAY);
      clock.set(due);
      const res = await submit(s.collaborationId, REELS_URL).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect((await collaborationOf(s.collaborationId)).stage).toBe('FUNDED');
      clock.set(new Date(due.getTime() + DAY));
      await submit(s.collaborationId, REELS_URL).expect(409);

      clock.set(new Date(due.getTime() - 1));
      await submit(s.collaborationId, REELS_URL).expect(200);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
    });

    it('does not announce an unsubmitted end that another path already made for a voucher-only collaboration', async () => {
      const s = await seed({ rewardType: 'VOUCHER' });
      await prisma.collaboration.update({
        where: { id: s.collaborationId },
        data: { stage: 'REFUNDED' },
      });
      await scheduler.registry.run('refund-unsubmitted', {
        collaborationId: s.collaborationId,
      });
      expect(await prisma.notification.count()).toBe(0);
    });

    it('refunds through the payment that started the escrow even when another approved payment is older', async () => {
      const s = await seed();
      // 뒤늦게 승인돼 협업에 반영되지 못한 다른 결제. 승인 시각이 더 이르다.
      await prisma.payment.create({
        data: {
          collaborationId: s.collaborationId,
          amountEscrow: 100000,
          amountFee: 10000,
          feeRate: 10,
          method: 'CARD',
          status: 'APPROVED',
          pgTransactionId: 'tx-late',
          requestedAt: new Date(T0.getTime() - 2 * DAY),
          approvedAt: new Date(T0.getTime() - DAY),
        },
      });
      clock.set(new Date(T0.getTime() + 14 * DAY));
      await scheduler.runDue(clock.now());
      expect(pg.refunds).toHaveLength(1);
      expect(pg.refunds[0].pgTransactionId).toBe(`tx-${s.collaborationId}`);
    });

    describe('when the PG refund fails', () => {
      it('alerts the operator only on the final attempt, keeps the refund pending and finishes on a later retry', async () => {
        const s = await seed();
        const refund = jest
          .spyOn(pg, 'refund')
          .mockRejectedValue(new Error('pg down'));
        await submit(s.collaborationId, reelWithViews(4320)).expect(200);
        clock.set(new Date(T0.getTime() + 7 * DAY));
        await scheduler.runDue(clock.now());
        clock.set(new Date(T0.getTime() + 9 * DAY));
        // 환급은 확인 완료의 뒷단계라 자동 확인 작업이 한다(7일째 작업은 계산만 만든다).
        const payload = settlePayload(s.collaborationId);
        const run = (finalAttempt: boolean) =>
          scheduler.registry.run('settlement-auto-confirm', payload, {
            finalAttempt,
          });

        // 마지막이 아닌 시도: 던지고, 행은 PENDING, 운영자 알림 없음. 크리에이터 정산 알림은 이미 나갔다.
        await expect(run(false)).rejects.toThrow('pg down');
        expect(alert).not.toHaveBeenCalled();
        expect(await prisma.refund.findMany()).toMatchObject([
          { amount: 56800, status: 'PENDING' },
        ]);
        expect(
          await prisma.notification.count({
            where: { kind: 'SETTLEMENT_CONFIRMED' },
          }),
        ).toBe(1);
        expect(
          await prisma.notification.count({
            where: { kind: 'SETTLEMENT_REFUNDED' },
          }),
        ).toBe(0);

        // 마지막 시도: 운영자에게 한 번 알린다.
        await expect(run(true)).rejects.toThrow('pg down');
        expect(alert).toHaveBeenCalledTimes(1);
        expect(alert).toHaveBeenCalledWith(
          expect.objectContaining({
            subject: '환급을 보내지 못했어요. 확인해 주세요.',
          }),
        );

        // 나중 재시도(예: 운영자가 PG를 고친 뒤)는 같은 행으로 환급을 마친다.
        refund.mockRestore();
        await run(true);
        expect(await prisma.refund.findMany()).toMatchObject([
          { status: 'DONE' },
        ]);
        expect(pg.refunds).toHaveLength(1);
        expect(
          await prisma.notification.count({
            where: { kind: 'SETTLEMENT_REFUNDED' },
          }),
        ).toBe(1);
        expect(
          await prisma.notification.count({
            where: { kind: 'SETTLEMENT_CONFIRMED' },
          }),
        ).toBe(1);
        expect(alert).toHaveBeenCalledTimes(1);
      });

      it('still logs REFUND_RESULT as sent and then as DB_UPDATE_FAILED when saving DONE fails after the PG refund', async () => {
        const lines: string[] = [];
        for (const level of ['log', 'warn', 'error'] as const) {
          jest
            .spyOn(Logger.prototype, level)
            .mockImplementation((m: unknown) => {
              if (typeof m === 'string' && m.startsWith('{')) lines.push(m);
            });
        }
        const s = await seed();
        jest
          .spyOn(app.get(SettlementsRepository), 'markRefundDone')
          .mockRejectedValueOnce(new Error('db down'));
        await expect(
          scheduler.registry.run('refund-unsubmitted', {
            collaborationId: s.collaborationId,
          }),
        ).rejects.toThrow('db down');
        const refundId = (await prisma.refund.findFirstOrThrow()).id;
        // PG 환급은 나갔다. 로그에서 그 사실이 사라지지 않고, DB 반영 실패는 따로 남는다.
        expect(pg.refunds).toHaveLength(1);
        const logged = lines
          .map((l) => JSON.parse(l) as Record<string, unknown>)
          .filter((e) => e.event === 'REFUND_RESULT');
        expect(logged).toMatchObject([
          { result: 'ALLOWED', reason: 'SENT', amount: 110000, ref: refundId },
          {
            result: 'FAILED',
            reason: 'DB_UPDATE_FAILED',
            amount: 110000,
            ref: refundId,
          },
        ]);
      });

      it('does the same for an unsubmitted refund', async () => {
        const s = await seed();
        jest.spyOn(pg, 'refund').mockRejectedValueOnce(new Error('pg down'));
        const payload = { collaborationId: s.collaborationId };
        await expect(
          scheduler.registry.run('refund-unsubmitted', payload, {
            finalAttempt: false,
          }),
        ).rejects.toThrow('pg down');
        expect(alert).not.toHaveBeenCalled();
        expect(await prisma.refund.findMany()).toMatchObject([
          { amount: 110000, status: 'PENDING' },
        ]);
        await scheduler.registry.run('refund-unsubmitted', payload);
        expect(await prisma.refund.findMany()).toMatchObject([
          { status: 'DONE' },
        ]);
        expect(pg.refunds).toHaveLength(1);
        expect(await accountOf(s.collaborationId, 'STORE_REFUND')).toBe(110000);
      });
    });
  });
  describe('follow-up round (R43)', () => {
    const settlePayload = (id: string) => ({ collaborationId: id });

    it('completes the halt on a rerun when the operator alert fails on the first run', async () => {
      const s = await seed();
      await submit(s.collaborationId, UNAVAILABLE_REEL).expect(200);
      await confirmDeliveryRow(s.collaborationId);
      await scheduler.registry.run('settle', settlePayload(s.collaborationId));
      const payload = { collaborationId: s.collaborationId };
      alert.mockRejectedValueOnce(new Error('mail down'));
      await expect(
        scheduler.registry.run('evidence-missing-halt', payload),
      ).rejects.toThrow('mail down');
      // 알림이 실패했으므로 협업은 멈췄지만 다시 돌 작업은 그대로 남아 있다.
      expect((await collaborationOf(s.collaborationId)).stage).toBe('HALTED');
      expect(jobKeys()).toContain(`settle:${s.collaborationId}`);
      expect(jobKeys()).toContain(`evidence-halt:${s.collaborationId}`);
      expect(
        await prisma.notification.count({
          where: { kind: 'COLLABORATION_HALTED' },
        }),
      ).toBe(0);

      await scheduler.registry.run('evidence-missing-halt', payload);
      expect(alert).toHaveBeenCalledTimes(2);
      expect(
        await prisma.notification.count({
          where: { kind: 'COLLABORATION_HALTED' },
        }),
      ).toBe(2);
      expect(jobKeys().filter((k) => k.startsWith('view-snapshot'))).toEqual(
        [],
      );
      expect(jobKeys()).not.toContain(`settle:${s.collaborationId}`);
      expect(jobKeys()).not.toContain(`evidence-halt:${s.collaborationId}`);
    });

    it('keeps the remaining jobs when the inbox is down so a rerun can still notify', async () => {
      const s = await seed();
      await submit(s.collaborationId, UNAVAILABLE_REEL).expect(200);
      await confirmDeliveryRow(s.collaborationId);
      await scheduler.registry.run('settle', settlePayload(s.collaborationId));
      const payload = { collaborationId: s.collaborationId };
      jest
        .spyOn(app.get(NotificationsService), 'notify')
        .mockRejectedValueOnce(new Error('inbox down'));
      await expect(
        scheduler.registry.run('evidence-missing-halt', payload),
      ).rejects.toThrow('inbox down');
      expect(jobKeys()).toContain(`settle:${s.collaborationId}`);
      await scheduler.registry.run('evidence-missing-halt', payload);
      expect(
        await prisma.notification.count({
          where: { kind: 'COLLABORATION_HALTED' },
        }),
      ).toBe(2);
      expect(jobKeys()).not.toContain(`settle:${s.collaborationId}`);
    });

    it('waits for a capture instead of settling on day 4 when day 5 is unreadable, day 6 has no row and day 7 is unreadable', async () => {
      const s = await seed();
      jest
        .spyOn(app.get(PlatformMetricsPort), 'readMetrics')
        .mockResolvedValueOnce(metricsOf(100))
        .mockResolvedValueOnce(metricsOf(200))
        .mockResolvedValueOnce(metricsOf(300))
        .mockResolvedValueOnce(metricsOf(400))
        .mockResolvedValueOnce(metricsOf(500))
        .mockRejectedValue(new SnsMetricUnavailableError());
      await submit(s.collaborationId, REELS_URL).expect(200);
      // 6일째 작업이 시도를 다 쓰고 죽었다고 보고 지운다.
      await scheduler.cancel(`view-snapshot:${s.collaborationId}:6`);
      clock.set(new Date(T0.getTime() + 5 * DAY));
      await scheduler.runDue(clock.now());
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.registry.run('settle', settlePayload(s.collaborationId));

      const days = (await snapshotsOf(s.collaborationId)).map((r) => [
        r.dayIndex,
        r.views,
      ]);
      expect(days).toEqual([
        [0, 100],
        [1, 200],
        [2, 300],
        [3, 400],
        [4, 500],
        [5, null],
        [7, null],
      ]);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(jobKeys()).toContain(`evidence-halt:${s.collaborationId}`);
      expect(await prisma.settlement.count()).toBe(0);
      expect(await prisma.payout.count()).toBe(0);
      expect(await prisma.refund.count()).toBe(0);
      expect(alert).not.toHaveBeenCalled();
    });

    it('still settles on the day 7 count when days 5 and 6 have no row but day 7 is readable', async () => {
      const s = await seed();
      await submit(s.collaborationId, reelWithViews(4320)).expect(200);
      await scheduler.cancel(`view-snapshot:${s.collaborationId}:5`);
      await scheduler.cancel(`view-snapshot:${s.collaborationId}:6`);
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      expect(await prisma.settlement.findMany()).toMatchObject([
        { finalViews: 4320, payoutAmount: 43200 },
      ]);
    });

    it('records a day as unreadable instead of throwing on the final attempt of an unexpected read error', async () => {
      const s = await seed();
      await submit(s.collaborationId, REELS_URL).expect(200);
      jest
        .spyOn(app.get(PlatformMetricsPort), 'readMetrics')
        .mockRejectedValue(new Error('socket hang up'));
      const payload = { collaborationId: s.collaborationId, dayIndex: 0 };
      // 마지막이 아닌 시도는 던져 큐가 다시 시도하게 하고, 줄을 남기지 않는다.
      // 새 길은 원인 메시지(주소·토큰이 섞일 수 있다)를 숨기고 종류만 담아 던진다.
      await expect(
        scheduler.registry.run('view-snapshot', payload, {
          finalAttempt: false,
        }),
      ).rejects.toThrow(SnsReadFailedError);
      expect(await snapshotsOf(s.collaborationId)).toHaveLength(0);
      // 마지막 시도는 읽지 못한 날(null)로 기록한다. 0이 아니다.
      await scheduler.registry.run('view-snapshot', payload, {
        finalAttempt: true,
      });
      const rows = await snapshotsOf(s.collaborationId);
      expect(rows.map((r) => [r.dayIndex, r.views])).toEqual([[0, null]]);
    });
  });

  // 소프트 삭제된 협업(광고주 통합이 지운 옛 협업)의 돈 행은 작업이 집어 돈을 옮기거나 다시 예약하지 않는다(Ruling 23).
  // 행과 장부는 그대로 둔다. 살아 있는 가게 협업의 같은 행은 전과 같이 움직인다.
  describe('money rows of a deleted collaboration', () => {
    const PAYDAY = new Date('2026-12-16T01:00:00.000Z');
    const deleteCollaboration = (id: string) =>
      prisma.collaboration.update({
        where: { id },
        data: { deletedAt: clock.now() },
      });
    const pendingPayout = (collaborationId: string, scheduledFor: Date) =>
      prisma.payout.create({
        data: {
          collaborationId,
          amount: 43200,
          status: 'PENDING',
          idempotencyKey: `payout:${randomUUID()}`,
          scheduledFor,
        },
      });

    it('reschedules only the live overdue payout when an account is registered', async () => {
      const live = await seed({ stage: 'SETTLED' });
      const gone = await seed({ stage: 'SETTLED' });
      const livePayout = await pendingPayout(live.collaborationId, PAYDAY);
      const gonePayout = await pendingPayout(gone.collaborationId, PAYDAY);
      await deleteCollaboration(gone.collaborationId);

      clock.set(new Date('2026-12-17T03:00:00.000Z'));
      await registerAccount();

      const payoutOf = (id: string) =>
        prisma.payout.findUniqueOrThrow({ where: { id } });
      expect((await payoutOf(livePayout.id)).scheduledFor).toEqual(
        new Date('2026-12-23T01:00:00.000Z'),
      );
      expect((await payoutOf(gonePayout.id)).scheduledFor).toEqual(PAYDAY);
      expect(jobKeys()).toContain(`payout:${livePayout.id}`);
      expect(jobKeys()).not.toContain(`payout:${gonePayout.id}`);
    });

    it('does not send the payout of a deleted collaboration', async () => {
      const live = await seed({ stage: 'SETTLED' });
      const gone = await seed({ stage: 'SETTLED' });
      // 크리에이터 계정은 seed가 만든다. 지급 행을 만들기 전에 등록해 재예약이 끼지 않게 한다.
      await registerAccount();
      const livePayout = await pendingPayout(live.collaborationId, T0);
      const gonePayout = await pendingPayout(gone.collaborationId, T0);
      await deleteCollaboration(gone.collaborationId);

      await scheduler.registry.run('payout-send', { payoutId: gonePayout.id });
      await scheduler.registry.run('payout-send', { payoutId: livePayout.id });

      expect(payoutPort.sent).toHaveLength(1);
      expect(payoutPort.sent[0].idempotencyKey).toBe(`payout:${livePayout.id}`);
      expect(
        (
          await prisma.payout.findUniqueOrThrow({
            where: { id: gonePayout.id },
          })
        ).status,
      ).toBe('PENDING');
    });

    it('does not send the cancel refund of a deleted collaboration', async () => {
      const live = await seed();
      const gone = await seed();
      const refundOf = (collaborationId: string) =>
        prisma.refund.create({
          data: {
            collaborationId,
            amount: 1000,
            status: 'PENDING',
            idempotencyKey: cancelRefundKey(collaborationId),
          },
        });
      const liveRefund = await refundOf(live.collaborationId);
      const goneRefund = await refundOf(gone.collaborationId);
      await deleteCollaboration(gone.collaborationId);

      await scheduler.registry.run('cancel-refund', {
        collaborationId: gone.collaborationId,
      });
      await scheduler.registry.run('cancel-refund', {
        collaborationId: live.collaborationId,
      });

      expect(pg.refunds).toHaveLength(1);
      const statusOf = async (id: string) =>
        (await prisma.refund.findUniqueOrThrow({ where: { id } })).status;
      expect(await statusOf(liveRefund.id)).toBe('DONE');
      expect(await statusOf(goneRefund.id)).toBe('PENDING');
    });

    it('does not auto confirm the settlement of a deleted collaboration', async () => {
      const live = await seed();
      const gone = await seed({ stage: 'COUNTING' });
      await submit(live.collaborationId, reelWithViews(4320)).expect(200);
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      expect((await settlementOf(live.collaborationId)).status).toBe(
        'UNCONFIRMED',
      );
      await prisma.settlement.create({
        data: {
          collaborationId: gone.collaborationId,
          finalViews: 4320,
          payoutAmount: 43200,
          refundAmount: 56800,
          status: 'UNCONFIRMED',
          evidenceSource: 'CONNECTED_ACCOUNT',
          confirmDueAt: new Date(T0.getTime() + 9 * DAY),
        },
      });
      await deleteCollaboration(gone.collaborationId);
      const goneLedgerBefore = await ledgerOf(gone.collaborationId);

      clock.set(new Date(T0.getTime() + 9 * DAY));
      await scheduler.registry.run(
        'settlement-auto-confirm',
        { collaborationId: gone.collaborationId },
        { finalAttempt: true },
      );
      await scheduler.registry.run(
        'settlement-auto-confirm',
        { collaborationId: live.collaborationId },
        { finalAttempt: true },
      );

      expect((await settlementOf(gone.collaborationId)).status).toBe(
        'UNCONFIRMED',
      );
      expect(await ledgerOf(gone.collaborationId)).toEqual(goneLedgerBefore);
      expect((await settlementOf(live.collaborationId)).status).toBe(
        'CONFIRMED',
      );
      expect((await collaborationOf(live.collaborationId)).stage).toBe(
        'SETTLED',
      );
    });
  });
});
