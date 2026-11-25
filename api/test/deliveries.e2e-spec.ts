import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { scheduleSubmissionDeadlineJobs } from '../src/collaborations/collaboration-jobs';
import { CollaborationsRepository } from '../src/collaborations/collaborations.repository';
import { Clock } from '../src/common/clock';
import { JobScheduler } from '../src/jobs/job-scheduler';
import { PushPort } from '../src/integrations/push/push.port';
import { DeliveriesService } from '../src/settlements/deliveries.service';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { createOffer } from './helpers/create-offer';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { FakePushPort } from './support/fake-push.port';
import { OTHER, STRANGER, USER_A } from './support/fake-token-verifier';

// 링크 제출 뒤 사장님의 납품 확인과 48시간 자동 확인. 크리에이터는 user-a, 사장님은 user-b, 제3자는 user-c다.
const authCreator = { Authorization: 'Bearer user-a' };
const authOwner = { Authorization: 'Bearer user-b' };
const authStranger = { Authorization: 'Bearer user-c' };
// 한국 시간 낮 12시(화): 방해 금지 시간이 아니라 푸시가 나간다.
const T0 = new Date('2026-12-01T03:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const DUE = new Date(T0.getTime() + 48 * HOUR);
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
const REEL = 'https://www.instagram.com/reel/Cabc123xyz/';

jest.setTimeout(60000);

interface Seeded {
  collaborationId: string;
  offerId: string;
}

describe('delivery confirmation', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let scheduler: FakeJobScheduler;
  let push: FakePushPort;

  const submit = (id: string) =>
    request(server)
      .post(`/collaborations/${id}/submission`)
      .set(authCreator)
      .send({ url: REEL });
  const confirm = (id: string, auth: Record<string, string> = authOwner) =>
    request(server).post(`/collaborations/${id}/delivery/confirm`).set(auth);
  const rowOf = (id: string) =>
    prisma.deliveryConfirmation.findUnique({ where: { collaborationId: id } });
  const collaborationOf = (id: string) =>
    prisma.collaboration.findUniqueOrThrow({ where: { id } });
  const entriesOf = (id: string) =>
    prisma.keepEntry.findMany({ where: { collaborationId: id } });
  const pushTo = (userId: string) =>
    push.sent.filter((p) => p.userId === userId);
  const jobKeys = () => scheduler.pending().map((j) => j.jobKey);

  // 가게 오퍼 협업을 보관 중(FUNDED)으로 DB에 바로 만든다. 돈이 있으면 결제 승인 직후와 같은 장부를 채운다(보관액 100,000원).
  async function seed(method: 'NONE' | 'FIXED'): Promise<Seeded> {
    const fixedCash = method === 'FIXED' ? 100000 : 0;
    await prisma.user.create({ data: { id: OTHER, role: 'STORE' } });
    const store = await prisma.store.create({
      data: {
        ownerId: OTHER,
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
      voucherName: method === 'NONE' ? '식사권' : null,
      voucherValue: method === 'NONE' ? 40000 : null,
      voucherPeople: method === 'NONE' ? 2 : null,
      fixedCash,
      viewRatePerThousand: null,
      perViewCap: null,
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
        commissionerId: OTHER,
        creatorId: USER_A,
        offerId: offer.id,
        storeId: store.id,
        terms: { ...columns, pieces: 1 },
        settlementMethod: method,
        fundedAt: T0,
        submitDueAt: new Date(T0.getTime() + 14 * DAY),
      },
    });
    if (fixedCash > 0) {
      const fee = fixedCash / 10;
      const payment = await prisma.payment.create({
        data: {
          collaborationId: collaboration.id,
          amountEscrow: fixedCash,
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
          ['PG_IN', 'ESCROW', fixedCash, 'PAYMENT_ESCROW'],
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
    await scheduleSubmissionDeadlineJobs(
      scheduler,
      collaboration.id,
      new Date(T0.getTime() + 14 * DAY),
      T0,
    );
    return { collaborationId: collaboration.id, offerId: offer.id };
  }

  async function boot(): Promise<void> {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
    scheduler = app.get<FakeJobScheduler>(JobScheduler);
    push = app.get<FakePushPort>(PushPort);
  }
  async function reset(): Promise<void> {
    await truncateTestDb(prisma);
    scheduler.jobs.length = 0;
    push.sent.length = 0;
    clock.set(T0);
  }

  describe('with the switch on', () => {
    beforeAll(boot);
    beforeEach(reset);
    afterAll(async () => {
      await app.close();
      await prisma.$disconnect();
    });

    it('asks the owner to confirm the delivery when a link is submitted', async () => {
      const s = await seed('NONE');
      const res = await submit(s.collaborationId).expect(200);
      // 제공 혜택만이어도 제출로 끝나지 않고 확인을 기다린다. 낼 돈이 없으니 측정 기간(countingEndsAt)은 없다.
      expect(res.body).toMatchObject({ stage: 'COUNTING' });
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        submittedUrl: REEL,
        countingEndsAt: null,
      });
      expect(await rowOf(s.collaborationId)).toMatchObject({
        status: 'PENDING',
        confirmDueAt: DUE,
        confirmedAt: null,
        confirmedBy: null,
      });
      // 자동 확인 작업은 확인 기한에 한 번, 제출 기한 작업은 지워진다.
      const autoJobs = scheduler
        .pending()
        .filter((j) => j.name === 'delivery-auto-confirm');
      expect(autoJobs).toHaveLength(1);
      expect(autoJobs[0]).toMatchObject({
        jobKey: `delivery-auto-confirm:${s.collaborationId}`,
        payload: { collaborationId: s.collaborationId },
        runAt: DUE,
      });
      expect(
        jobKeys().filter((k) => k.startsWith('refund-unsubmitted')),
      ).toEqual([]);
      // 사장님에게는 CONTENT_SUBMITTED 대신 확인 요청이 간다.
      expect(pushTo(OTHER).map((p) => p.body)).toEqual([
        '모카님이 콘텐츠를 올렸어요. 12월 3일 12시까지 확인해 주세요.',
      ]);
      const rows = await prisma.notification.findMany({
        where: { userId: OTHER },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        kind: 'DELIVERY_CONFIRM_REQUESTED',
        targetKind: 'COLLABORATION',
        targetId: s.collaborationId,
        dedupeKey: `delivery-requested:${s.collaborationId}`,
      });
      expect(await entriesOf(s.collaborationId)).toEqual([]);
    });

    it('asks the owner to confirm a paid offer too and keeps its measurement jobs', async () => {
      const s = await seed('FIXED');
      await submit(s.collaborationId).expect(200);
      expect(await rowOf(s.collaborationId)).toMatchObject({
        status: 'PENDING',
        confirmDueAt: DUE,
      });
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        countingEndsAt: new Date(T0.getTime() + 7 * DAY),
      });
      expect(jobKeys()).toEqual(
        expect.arrayContaining([
          `delivery-auto-confirm:${s.collaborationId}`,
          `settle:${s.collaborationId}`,
        ]),
      );
    });

    it('settles a voucher only collaboration when the owner confirms the delivery', async () => {
      const s = await seed('NONE');
      await submit(s.collaborationId).expect(200);
      expect(await entriesOf(s.collaborationId)).toEqual([]);
      clock.advance(5 * HOUR);

      const res = await confirm(s.collaborationId).expect(200);
      expect(res.body).toMatchObject({
        id: s.collaborationId,
        stage: 'SETTLED',
      });
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'SETTLED',
      });
      expect(await rowOf(s.collaborationId)).toMatchObject({
        status: 'CONFIRMED',
        confirmedBy: 'COMMISSIONER',
        confirmedAt: new Date(T0.getTime() + 5 * HOUR),
      });
      // 보관함 줄은 확인 때 생긴다. 낼 돈이 없으니 장부와 정산 행은 만들지 않는다.
      expect((await entriesOf(s.collaborationId)).map((e) => e.kind)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);
      expect(await prisma.ledgerEntry.count()).toBe(0);
      expect(await prisma.settlement.count()).toBe(0);
      // 자동 확인 작업은 지워지고, 크리에이터에게 가게 이름으로 알린다.
      expect(
        jobKeys().filter((k) => k.startsWith('delivery-auto-confirm')),
      ).toEqual([]);
      expect(pushTo(USER_A).map((p) => p.body)).toEqual([
        '하루 한 컵이 납품을 확인했어요.',
      ]);
      expect(
        await prisma.notification.findMany({ where: { userId: USER_A } }),
      ).toMatchObject([
        {
          kind: 'DELIVERY_CONFIRMED',
          targetKind: 'COLLABORATION',
          targetId: s.collaborationId,
        },
      ]);
    });

    it('moves no money when the owner confirms the delivery of a paid offer', async () => {
      const s = await seed('FIXED');
      await submit(s.collaborationId).expect(200);
      const before = await prisma.ledgerEntry.count();

      const res = await confirm(s.collaborationId).expect(200);
      // 확인은 "언제 옮겨도 되는가"만 바꾼다: 단계·장부·정산 작업은 그대로다.
      expect(res.body).toMatchObject({ stage: 'COUNTING' });
      expect(await prisma.ledgerEntry.count()).toBe(before);
      expect(await prisma.settlement.count()).toBe(0);
      expect(await prisma.payout.count()).toBe(0);
      expect(await prisma.refund.count()).toBe(0);
      expect(jobKeys()).toContain(`settle:${s.collaborationId}`);
      expect(await rowOf(s.collaborationId)).toMatchObject({
        status: 'CONFIRMED',
        confirmedBy: 'COMMISSIONER',
      });
      expect(await entriesOf(s.collaborationId)).toEqual([]);
    });

    it('confirms the delivery automatically 48 hours after submission', async () => {
      const s = await seed('NONE');
      await submit(s.collaborationId).expect(200);

      // 기한 1초 전에는 아무 일도 없다.
      clock.set(new Date(DUE.getTime() - 1000));
      await scheduler.runDue(clock.now());
      expect((await rowOf(s.collaborationId))?.status).toBe('PENDING');

      clock.set(DUE);
      await scheduler.runDue(clock.now());
      expect(await rowOf(s.collaborationId)).toMatchObject({
        status: 'CONFIRMED',
        confirmedBy: 'AUTO',
        confirmedAt: DUE,
      });
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect(await entriesOf(s.collaborationId)).toHaveLength(2);
      // 자동 확인은 가게 이름 없이 알린다.
      expect(pushTo(USER_A).map((p) => p.body)).toEqual(['납품이 확인됐어요.']);
    });

    it('keeps a paid collaboration counting after the automatic confirmation', async () => {
      const s = await seed('FIXED');
      await submit(s.collaborationId).expect(200);
      clock.set(DUE);
      await scheduler.runDue(clock.now());
      expect(await rowOf(s.collaborationId)).toMatchObject({
        status: 'CONFIRMED',
        confirmedBy: 'AUTO',
      });
      // 돈이 있는 오퍼의 지급은 측정 7일과 정산이 정한다: 아직 아무것도 옮기지 않았다.
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(await prisma.settlement.count()).toBe(0);
      expect(jobKeys()).toContain(`settle:${s.collaborationId}`);
    });

    it('lets only one of the owner and the auto confirm win', async () => {
      const s = await seed('NONE');
      await submit(s.collaborationId).expect(200);
      clock.set(DUE);

      const deliveries = app.get(DeliveriesService);
      const [res, auto] = await Promise.all([
        confirm(s.collaborationId),
        deliveries.autoConfirm(s.collaborationId),
      ]);
      // 이긴 쪽은 하나뿐이다. 누가 이겼는지는 타이밍이 정하므로 응답이 아니라 상태로 본다:
      // 사장님이 이기면 200 + COMMISSIONER, 자동 확인이 이기면 사장님은 409 + AUTO다.
      expect([200, 409]).toContain(res.status);
      expect(['confirmed', 'skipped']).toContain(auto);
      const row = await rowOf(s.collaborationId);
      expect(row?.status).toBe('CONFIRMED');
      if (res.status === 200) {
        expect(row?.confirmedBy).toBe('COMMISSIONER');
        expect(auto).toBe('skipped');
      } else {
        expect(row?.confirmedBy).toBe('AUTO');
        expect(auto).toBe('confirmed');
      }
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect(await entriesOf(s.collaborationId)).toHaveLength(2);
      expect(
        await prisma.notification.count({
          where: { kind: 'DELIVERY_CONFIRMED' },
        }),
      ).toBe(1);
      expect(pushTo(USER_A)).toHaveLength(1);

      // 이미 확인한 뒤의 두 번째 누름은 상태가 맞지 않아 409다.
      await confirm(s.collaborationId).expect(409);
    });

    it('does nothing when the auto confirm job runs for a halted collaboration', async () => {
      const s = await seed('NONE');
      await submit(s.collaborationId).expect(200);
      await prisma.collaboration.update({
        where: { id: s.collaborationId },
        data: { stage: 'HALTED', stageBeforeHalt: 'COUNTING' },
      });
      clock.set(DUE);
      await scheduler.runDue(clock.now());
      expect((await rowOf(s.collaborationId))?.status).toBe('PENDING');
      expect((await collaborationOf(s.collaborationId)).stage).toBe('HALTED');
      await confirm(s.collaborationId).expect(409);
    });

    it('returns 404 to a stranger, 403 to the creator and 409 for a brand contract when confirming', async () => {
      const s = await seed('NONE');
      await submit(s.collaborationId).expect(200);

      const stranger = await confirm(s.collaborationId, authStranger);
      expect(stranger.status).toBe(404);
      const creator = await confirm(s.collaborationId, authCreator);
      expect(creator.status).toBe(403);
      expect((await rowOf(s.collaborationId))?.status).toBe('PENDING');

      // 브랜드 계약에는 확인 행이 없고 이 API의 대상이 아니다.
      const brandId = randomUUID();
      await prisma.user.create({ data: { id: STRANGER, role: 'BRAND' } });
      await prisma.collaboration.create({
        data: {
          id: brandId,
          kind: 'BRAND_CONTRACT',
          stage: 'PUBLISHED',
          commissionerId: STRANGER,
          creatorId: USER_A,
          terms: {},
          settlementMethod: 'FIXED',
        },
      });
      const brand = await confirm(brandId, authStranger);
      expect(brand.status).toBe(409);
      expect(await rowOf(brandId)).toBeNull();
    });

    it('returns 409 before the link is submitted and 404 for an id that is not a uuid', async () => {
      const s = await seed('NONE');
      await confirm(s.collaborationId).expect(409);
      await confirm('not-a-uuid').expect(404);
    });

    it('creates no confirmation row when the submit transition loses a race', async () => {
      const s = await seed('NONE');
      // 읽은 뒤 다른 요청이 먼저 단계를 옮긴 것처럼 조건부 갱신이 0행이 되게 한다.
      const spy = jest
        .spyOn(app.get(CollaborationsRepository), 'advance')
        .mockResolvedValueOnce(false);
      try {
        await submit(s.collaborationId).expect(409);
      } finally {
        spy.mockRestore();
      }
      expect(await rowOf(s.collaborationId)).toBeNull();
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'FUNDED',
        submittedUrl: null,
      });
      expect(
        jobKeys().filter((k) => k.startsWith('delivery-auto-confirm')),
      ).toEqual([]);
      expect(await prisma.notification.count()).toBe(0);
    });

    it('removes the confirmation row when the submission is undone because jobs failed', async () => {
      const s = await seed('NONE');
      const spy = jest
        .spyOn(scheduler, 'schedule')
        .mockRejectedValueOnce(new Error('queue down'));
      try {
        await submit(s.collaborationId).expect(500);
      } finally {
        spy.mockRestore();
      }
      expect(await rowOf(s.collaborationId)).toBeNull();
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'FUNDED',
        submittedUrl: null,
        submittedAt: null,
      });
      // 되돌린 뒤 다시 제출할 수 있다.
      await submit(s.collaborationId).expect(200);
      expect((await rowOf(s.collaborationId))?.status).toBe('PENDING');
    });
  });

  describe('with the switch off', () => {
    beforeAll(async () => {
      await boot();
      // 설정은 모듈이 불러와질 때 한 번 읽히므로(ConfigModule.forRoot) 환경변수를 바꾸는 대신 서비스가 읽는 값을 바꾼다.
      const config = app.get(ConfigService);
      const read = config.get.bind(config);
      jest
        .spyOn(config, 'get')
        .mockImplementation((key: string) =>
          key === 'DELIVERY_CONFIRMATION_ENABLED' ? false : read(key),
        );
    });
    beforeEach(reset);
    afterAll(async () => {
      jest.restoreAllMocks();
      await app.close();
      await prisma.$disconnect();
    });

    it('keeps the old voucher only path when delivery confirmation is switched off', async () => {
      const s = await seed('NONE');
      const res = await submit(s.collaborationId).expect(200);
      expect(res.body).toMatchObject({ stage: 'SETTLED' });
      expect(await rowOf(s.collaborationId)).toBeNull();
      expect(await entriesOf(s.collaborationId)).toHaveLength(2);
      expect(
        jobKeys().filter((k) => k.startsWith('delivery-auto-confirm')),
      ).toEqual([]);
      // 옛 길의 알림(CONTENT_SUBMITTED)이다.
      expect(pushTo(OTHER).map((p) => p.body)).toEqual([
        '모카님이 콘텐츠를 올렸어요.',
      ]);
    });

    it('creates no confirmation row for a paid offer when delivery confirmation is switched off', async () => {
      const s = await seed('FIXED');
      await submit(s.collaborationId).expect(200);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('COUNTING');
      expect(await rowOf(s.collaborationId)).toBeNull();
      expect(jobKeys()).toContain(`settle:${s.collaborationId}`);
      expect(
        jobKeys().filter((k) => k.startsWith('delivery-auto-confirm')),
      ).toEqual([]);
    });
  });
});
