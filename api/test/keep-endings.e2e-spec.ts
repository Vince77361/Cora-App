import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import {
  CollaborationStage,
  ContentFormat,
  PrismaClient,
} from '@prisma/client';
import request from 'supertest';
import { scheduleSubmissionDeadlineJobs } from '../src/collab/collaborations/collaboration-jobs';
import { Clock } from '../src/core/common/clock';
import { CollaborationEndingsService } from '../src/collab/keep/collaboration-endings.service';
import { KeepRepository } from '../src/collab/keep/keep.repository';
import { OperatorAlertPort } from '../src/core/integrations/operator-alert/operator-alert.port';
import { JobScheduler } from '../src/core/jobs/job-scheduler';
import { OpsRunner } from '../src/admin/ops/ops.runner';
import { VIEW_COUNT_HALT_REASON } from '../src/money/settlements/job-keys';
import { SettlementsService } from '../src/money/settlements/settlements.service';
import { connectInstagram } from './helpers/connect-instagram';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { createOffer } from './helpers/create-offer';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { OTHER, USER_A } from './support/fake-token-verifier';

jest.setTimeout(90000);

// 협업이 끝나는 모든 길이 양쪽 보관함 줄을 규칙대로 한 번만 만드는지 확인한다.
// 가게 협업 시험: user-a는 크리에이터, user-b는 사장님이다.
const authA = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
const REEL = 'https://www.instagram.com/reel/Cabc123xyz/';
// 가짜 조회수는 주소의 views 값을 그대로 읽는다(12,500회 × 1,000회당 2,000원 = 25,000원).
// 가짜 지표 어댑터의 시나리오 문법: 게시물 키에 views-N이 있으면 그 조회수, unavailable이면 못 읽는다.
const REEL_12500 = 'https://www.instagram.com/reel/views-12500/';
const NOON = new Date('2026-11-11T03:00:00.000Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WHO = ['--operator', '김운영', '--reason', '운영 확인 후 처리'];

describe('keep entries when a collaboration ends', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let scheduler: FakeJobScheduler;
  let alert: jest.SpyInstance;

  const submit = (id: string, url: string, auth = authB) =>
    request(server)
      .post(`/collaborations/${id}/submission`)
      .set(auth)
      .send({ url });
  const collaborationOf = (id: string) =>
    prisma.collaboration.findUniqueOrThrow({ where: { id } });
  const entriesOf = (collaborationId: string) =>
    prisma.keepEntry.findMany({
      where: { collaborationId },
      orderBy: { ownerId: 'asc' },
    });
  const ops = (...args: string[]) => app.get(OpsRunner).run([...args, ...WHO]);
  const confirmReport = (auth: Record<string, string>, id: string) =>
    request(server).post(`/collaborations/${id}/view-report/confirm`).set(auth);
  const dispute = (auth: Record<string, string>, id: string) =>
    request(server)
      .post(`/collaborations/${id}/view-report/dispute`)
      .set(auth)
      .send({ reason: '조회수가 실제와 달라요' });

  // 제출한 날(NOON)부터 하루씩 지정한 날까지 작업을 돌린다.
  async function runDays(from: number, to: number): Promise<void> {
    for (let day = from; day <= to; day += 1) {
      clock.set(new Date(NOON.getTime() + day * DAY));
      await scheduler.runDue(clock.now());
    }
  }

  // ---- 가게 협업 ---------------------------------------------------------

  // 크리에이터는 user-a, 사장님은 user-b다. 협업을 DB에 바로 만들고, 돈이 있으면 결제 승인 직후와 같게 결제·장부를 채운다.
  async function seedStore(
    over: {
      stage?: CollaborationStage;
      method?: 'NONE' | 'FIXED' | 'PER_VIEW';
      paymentDueAt?: Date;
    } = {},
  ): Promise<{ collaborationId: string; offerId: string }> {
    const method = over.method ?? 'FIXED';
    const fixedCash = method === 'FIXED' ? 100000 : 0;
    // 조회수 수당(PER_VIEW): 1,000회당 2,000원, 상한 60,000원. 보관액은 상한만큼이다.
    const perView = method === 'PER_VIEW';
    const perViewCap = perView ? 60000 : 0;
    const escrow = fixedCash + perViewCap;
    const awaiting = over.stage === 'AWAITING_PAYMENT';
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
        publishedAt: NOON,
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
    // 크리에이터가 인스타그램을 새 SNS 연결 API로 연결해 둔다(조회수 수당의 소유 확인·조회수 읽기가 이 연결을 쓴다).
    await connectInstagram(server, authA, 'moca_daily');
    const columns = {
      format: 'REELS' as ContentFormat,
      voucherName: method === 'NONE' ? '식사권' : null,
      voucherValue: method === 'NONE' ? 40000 : null,
      voucherPeople: method === 'NONE' ? 2 : null,
      fixedCash,
      viewRatePerThousand: perView ? 2000 : null,
      perViewCap: perView ? perViewCap : null,
      usageRights: 'STORE_REPOST_3M' as const,
    };
    const offer = await createOffer(prisma, {
      storeId: store.id,
      creatorId: USER_A,
      ...columns,
      status: 'ACCEPTED',
      expiresAt: new Date(NOON.getTime() + 7 * DAY),
      createdAt: NOON,
      acceptedAt: NOON,
      paymentDueAt: over.paymentDueAt ?? null,
    });
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: over.stage ?? 'FUNDED',
        commissionerId: OTHER,
        creatorId: USER_A,
        offerId: offer.id,
        storeId: store.id,
        terms: { ...columns, pieces: 1 },
        settlementMethod: method,
        createdAt: NOON,
        fundedAt: awaiting ? null : NOON,
        submitDueAt: awaiting ? null : new Date(NOON.getTime() + 14 * DAY),
      },
    });
    if (escrow > 0 && !awaiting) {
      const fee = escrow / 10;
      const payment = await prisma.payment.create({
        data: {
          collaborationId: collaboration.id,
          amountEscrow: escrow,
          amountFee: fee,
          feeRate: 10,
          method: 'CARD',
          status: 'APPROVED',
          pgTransactionId: `tx-${collaboration.id}`,
          requestedAt: NOON,
          approvedAt: NOON,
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
    if (!awaiting) {
      await scheduleSubmissionDeadlineJobs(
        scheduler,
        collaboration.id,
        new Date(NOON.getTime() + 14 * DAY),
        NOON,
      );
    }
    return { collaborationId: collaboration.id, offerId: offer.id };
  }

  // 조회수 수당이 있는 가게 협업을 링크 제출부터 측정 기간 끝(7일째 계산 만들기)까지 진행한다. 계산은 확인 전이라 돈이 움직이지 않는다.
  async function calculated(): Promise<string> {
    const { collaborationId } = await seedStore({ method: 'PER_VIEW' });
    await submit(collaborationId, REEL_12500, authA).expect(200);
    await runDays(0, 7);
    return collaborationId;
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp([], { fakeRealtime: true });
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
    scheduler = app.get<FakeJobScheduler>(JobScheduler);
    alert = jest
      .spyOn(app.get(OperatorAlertPort), 'alert')
      .mockResolvedValue(undefined);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(NOON);
    scheduler.jobs.length = 0;
    alert.mockClear();
  });
  afterAll(async () => {
    alert.mockRestore();
    await app.close();
    await prisma.$disconnect();
  });

  describe('settlement', () => {
    it('creates completed entries for both sides when a fixed cash store collaboration settles after its counting period', async () => {
      // 돈이 있는 가게 협업(고정 현금만): 링크 제출 7일 뒤 정산 작업이 끝낸다. 조회수 수당이 있는 가게 협업은 아래 조회 자료 확인 시험이 지난다.
      const { collaborationId } = await seedStore({ method: 'FIXED' });
      await submit(collaborationId, REEL, authA).expect(200);
      expect(await entriesOf(collaborationId)).toEqual([]);
      clock.set(new Date(NOON.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());

      expect((await collaborationOf(collaborationId)).stage).toBe('SETTLED');
      const entries = await entriesOf(collaborationId);
      expect(entries).toHaveLength(2);
      expect(entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ownerId: OTHER,
            counterpartId: USER_A,
            kind: 'COMPLETED',
            dropReason: null,
            endedAt: clock.now(),
          }),
          expect.objectContaining({
            ownerId: USER_A,
            counterpartId: OTHER,
            kind: 'COMPLETED',
            dropReason: null,
            endedAt: clock.now(),
          }),
        ]),
      );
    });

    it('creates completed entries when the delivery of a voucher only offer is confirmed', async () => {
      const { collaborationId } = await seedStore({ method: 'NONE' });
      await submit(collaborationId, REEL, authA).expect(200);
      // 제출만으로는 끝나지 않는다: 확인을 기다리는 동안 보관함 줄이 없다.
      expect((await collaborationOf(collaborationId)).stage).toBe('COUNTING');
      expect(await entriesOf(collaborationId)).toEqual([]);
      await request(server)
        .post(`/collaborations/${collaborationId}/delivery/confirm`)
        .set(authB)
        .expect(200);
      expect((await collaborationOf(collaborationId)).stage).toBe('SETTLED');
      expect((await entriesOf(collaborationId)).map((e) => e.kind)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);
    });

    it('creates no entries while view evidence is unconfirmed and creates them once it is confirmed', async () => {
      const id = await calculated();
      expect((await collaborationOf(id)).stage).toBe('COUNTING');
      expect(await prisma.settlement.count()).toBe(1);
      expect(await entriesOf(id)).toEqual([]);

      await request(server)
        .put('/payout-account')
        .set(authA)
        .send({
          bankCode: '004',
          accountNumber: '110123456789',
          holderName: '김민지',
        })
        .expect(200);
      await confirmReport(authB, id).expect(200);
      expect((await collaborationOf(id)).stage).toBe('SETTLED');
      expect((await entriesOf(id)).map((e) => e.kind)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);
    });

    it('creates completed entries when view evidence is auto-confirmed after 48 hours', async () => {
      const id = await calculated();
      expect(await entriesOf(id)).toEqual([]);
      clock.set(new Date(NOON.getTime() + 7 * DAY + 48 * HOUR));
      await scheduler.runDue(clock.now());

      expect((await collaborationOf(id)).stage).toBe('SETTLED');
      expect((await entriesOf(id)).map((e) => e.kind)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);
    });

    it('creates entries when an operator resolves a view evidence dispute', async () => {
      const id = await calculated();
      await dispute(authB, id).expect(200);
      expect((await collaborationOf(id)).stage).toBe('HALTED');
      expect(await entriesOf(id)).toEqual([]);

      const resolved = await ops(
        'resolve-dispute',
        '--collaboration',
        id,
        '--views',
        '20000',
      );
      expect(resolved.exitCode).toBe(0);
      expect((await collaborationOf(id)).stage).toBe('SETTLED');
      expect((await entriesOf(id)).map((e) => e.kind)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);
    });

    it('creates entries when an operator settles a halted collaboration with views or forces a payout', async () => {
      const { collaborationId: halted } = await seedStore({
        method: 'PER_VIEW',
      });
      await submit(
        halted,
        'https://www.instagram.com/reel/unavailable/',
        authA,
      ).expect(200);
      // 가게 협업은 조회수를 읽지 못하면 멈추는 대신 캡처를 요청한다. 운영자가 조회수로 재개하는 길을 보려고
      // 조회수를 읽지 못해 멈춘 상태를 DB에 바로 만든다(ops 시험과 같다).
      await prisma.collaboration.update({
        where: { id: halted },
        data: {
          stage: 'HALTED',
          stageBeforeHalt: 'COUNTING',
          haltedReason: VIEW_COUNT_HALT_REASON,
        },
      });
      expect(await entriesOf(halted)).toEqual([]);
      const resumed = await ops(
        'resume-settlement',
        '--collaboration',
        halted,
        '--views',
        '12500',
      );
      expect(resumed.exitCode).toBe(0);
      expect((await entriesOf(halted)).map((e) => e.kind)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);

      // 같은 두 사용자로 협업을 새로 만들려고 DB를 비운다.
      await truncateTestDb(prisma);
      scheduler.jobs.length = 0;
      const { collaborationId } = await seedStore({ method: 'FIXED' });
      const forced = await ops(
        'force-payout',
        '--collaboration',
        collaborationId,
        '--amount',
        '50000',
      );
      expect(forced.exitCode).toBe(0);
      expect((await collaborationOf(collaborationId)).stage).toBe('SETTLED');
      expect((await entriesOf(collaborationId)).map((e) => e.kind)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);
    });

    it('keeps the same two entries when the settle jobs run again after the contract settled', async () => {
      const { collaborationId: id } = await seedStore({ method: 'FIXED' });
      await submit(id, REEL, authA).expect(200);
      await runDays(0, 7);
      expect(await entriesOf(id)).toHaveLength(2);
      const before = await entriesOf(id);

      // 같은 작업이 다시 돌아도(큐의 재시도) 줄은 그대로 두 개다.
      await app.get(SettlementsService).settle(id, `settle:${id}`);
      await app.get(SettlementsService).settle(id, `settle:${id}`);
      const after = await entriesOf(id);
      expect(after).toHaveLength(2);
      expect(after.map((e) => e.id)).toEqual(before.map((e) => e.id));
    });

    it('does not touch the existing rows when the ending is reported again directly', async () => {
      const { collaborationId: id } = await seedStore({ method: 'FIXED' });
      await submit(id, REEL, authA).expect(200);
      await runDays(0, 7);
      // 줄을 지우고 onEnded를 직접 두 번 부른다: 처음은 두 줄을 넣고, 두 번째는 진짜 ON CONFLICT DO NOTHING 경로로 0줄을 넣는다.
      await prisma.keepEntry.deleteMany({ where: { collaborationId: id } });
      const insert = jest.spyOn(app.get(KeepRepository), 'insertEntries');
      const endings = app.get(CollaborationEndingsService);
      await endings.onEnded(id);
      const first = await entriesOf(id);
      expect(first).toHaveLength(2);
      await expect(endings.onEnded(id)).resolves.toBeUndefined();
      const second = await entriesOf(id);
      const inserted = insert.mock.results.map(
        (r) => r.value as Promise<number>,
      );
      insert.mockRestore();

      expect(second.map((e) => e.id)).toEqual(first.map((e) => e.id));
      await expect(Promise.all(inserted)).resolves.toEqual([2, 0]);
    });

    it('rolls the stage, settlement, ledger and payout back together when the entries cannot be created', async () => {
      const { collaborationId: id } = await seedStore({ method: 'FIXED' });
      await submit(id, REEL, authA).expect(200);
      await runDays(0, 6);
      clock.set(new Date(NOON.getTime() + 7 * DAY));
      const failing = jest
        .spyOn(app.get(KeepRepository), 'insertEntries')
        .mockRejectedValueOnce(new Error('보관함 저장 실패'));
      await expect(
        app.get(SettlementsService).settle(id, `settle:${id}`),
      ).rejects.toThrow('보관함 저장 실패');
      failing.mockRestore();

      // 줄 하나가 없다고 돈만 움직이거나 단계만 끝난 협업이 남지 않는다.
      expect((await collaborationOf(id)).stage).toBe('COUNTING');
      expect(await entriesOf(id)).toEqual([]);
      expect(
        await prisma.settlement.count({ where: { collaborationId: id } }),
      ).toBe(0);
      expect(
        await prisma.ledgerEntry.count({
          where: { collaborationId: id, idempotencyKey: `settle:${id}` },
        }),
      ).toBe(0);
      expect(
        await prisma.payout.count({ where: { collaborationId: id } }),
      ).toBe(0);

      // 다시 돌면(큐의 재시도) 그대로 정산되고 줄이 생긴다.
      await app.get(SettlementsService).settle(id, `settle:${id}`);
      expect((await collaborationOf(id)).stage).toBe('SETTLED');
      expect(await entriesOf(id)).toHaveLength(2);
      expect(
        await prisma.settlement.count({ where: { collaborationId: id } }),
      ).toBe(1);
      expect(
        await prisma.payout.count({ where: { collaborationId: id } }),
      ).toBe(1);
    });
  });

  describe('cancel, refund and halted refund', () => {
    it('creates entries with the two common reasons for a funded store cancel and an unsubmitted refund', async () => {
      // 결제 뒤 크리에이터가 그만둔다 → 진행 중 취소.
      const cancelled = await seedStore({ method: 'FIXED' });
      await request(server)
        .post(`/collaborations/${cancelled.collaborationId}/cancel`)
        .set(authA)
        .expect(200);
      expect((await collaborationOf(cancelled.collaborationId)).stage).toBe(
        'CANCELLED',
      );
      const cancelledEntries = await entriesOf(cancelled.collaborationId);
      expect(cancelledEntries).toHaveLength(2);
      expect(cancelledEntries.map((e) => [e.kind, e.dropReason])).toEqual([
        ['DROPPED', 'CANCELLED_IN_PROGRESS'],
        ['DROPPED', 'CANCELLED_IN_PROGRESS'],
      ]);

      // 기한 안에 올리지 못해 환급된다 → 기한 안에 올리지 못함.
      await truncateTestDb(prisma);
      scheduler.jobs.length = 0;
      const unsubmitted = await seedStore({ method: 'FIXED' });
      clock.set(new Date(NOON.getTime() + 14 * DAY));
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(unsubmitted.collaborationId)).stage).toBe(
        'REFUNDED',
      );
      expect(
        (await entriesOf(unsubmitted.collaborationId)).map((e) => [
          e.kind,
          e.dropReason,
        ]),
      ).toEqual([
        ['DROPPED', 'MISSED_DEADLINE'],
        ['DROPPED', 'MISSED_DEADLINE'],
      ]);
    });

    it('creates the missed deadline entries for a voucher only offer ended without money', async () => {
      const { collaborationId } = await seedStore({ method: 'NONE' });
      clock.set(new Date(NOON.getTime() + 14 * DAY));
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(collaborationId)).stage).toBe('REFUNDED');
      expect(
        (await entriesOf(collaborationId)).map((e) => e.dropReason),
      ).toEqual(['MISSED_DEADLINE', 'MISSED_DEADLINE']);
    });

    it('creates the in progress cancel entries when the creator accepts the store cancel request', async () => {
      const { collaborationId } = await seedStore({ method: 'FIXED' });
      const created = await request(server)
        .post(`/collaborations/${collaborationId}/cancel-requests`)
        .set(authB)
        .expect(201);
      expect(await entriesOf(collaborationId)).toEqual([]);
      const requestId = (created.body as { cancelRequest: { id: string } })
        .cancelRequest.id;
      await request(server)
        .post(
          `/collaborations/${collaborationId}/cancel-requests/${requestId}/accept`,
        )
        .set(authA)
        .expect(200);
      expect(
        (await entriesOf(collaborationId)).map((e) => e.dropReason),
      ).toEqual(['CANCELLED_IN_PROGRESS', 'CANCELLED_IN_PROGRESS']);
    });

    // 납품 이의: 링크 제출 → 사장님(user-b)이 문제가 있어요 → 협업이 멈춘다.
    async function disputedDelivery(method: 'FIXED' | 'NONE'): Promise<string> {
      const { collaborationId } = await seedStore({ method });
      await submit(collaborationId, REEL, authA).expect(200);
      await request(server)
        .post(`/collaborations/${collaborationId}/delivery/dispute`)
        .set(authB)
        .send({ reason: 'LINK_BROKEN' })
        .expect(200);
      expect((await collaborationOf(collaborationId)).stage).toBe('HALTED');
      return collaborationId;
    }
    const reasonsOf = async (id: string) =>
      (await entriesOf(id)).map((e) => [e.kind, e.dropReason]);

    it('maps a store refund after a delivery dispute to HALTED_REFUND', async () => {
      // resolve-delivery reject는 안에서 force-refund 길(보관액 + 수수료 전액 환급)을 실제로 지난다.
      const money = await disputedDelivery('FIXED');
      const rejected = await ops(
        'resolve-delivery',
        '--collaboration',
        money,
        '--decision',
        'reject',
      );
      expect(rejected.exitCode).toBe(0);
      expect((await collaborationOf(money)).stage).toBe('REFUNDED');
      expect(await reasonsOf(money)).toEqual([
        ['DROPPED', 'HALTED_REFUND'],
        ['DROPPED', 'HALTED_REFUND'],
      ]);
      expect((await entriesOf(money)).map((e) => e.ownerId).sort()).toEqual(
        [USER_A, OTHER].sort(),
      );

      // 제공 혜택만 협업도 돈 없이 같은 사유로 끝난다.
      await truncateTestDb(prisma);
      scheduler.jobs.length = 0;
      const voucher = await disputedDelivery('NONE');
      expect(
        (
          await ops(
            'resolve-delivery',
            '--collaboration',
            voucher,
            '--decision',
            'reject',
          )
        ).exitCode,
      ).toBe(0);
      expect((await collaborationOf(voucher)).stage).toBe('REFUNDED');
      expect(await reasonsOf(voucher)).toEqual([
        ['DROPPED', 'HALTED_REFUND'],
        ['DROPPED', 'HALTED_REFUND'],
      ]);
    });

    it('maps a force refund of a disputed delivery to HALTED_REFUND', async () => {
      // 운영자가 resolve-delivery 대신 force-refund를 바로 써도 같다. 협업의 멈춤 사유는 종료 갱신에서 지워지므로
      // 판정은 확인 행(DISPUTED)이 한다(설계 R19).
      const id = await disputedDelivery('FIXED');
      expect((await ops('force-refund', '--collaboration', id)).exitCode).toBe(
        0,
      );
      expect(await collaborationOf(id)).toMatchObject({
        stage: 'REFUNDED',
        haltedReason: null,
        stageBeforeHalt: null,
      });
      expect(await reasonsOf(id)).toEqual([
        ['DROPPED', 'HALTED_REFUND'],
        ['DROPPED', 'HALTED_REFUND'],
      ]);
    });

    it('creates entries when an operator force refunds a funded store collaboration', async () => {
      const { collaborationId } = await seedStore({ method: 'FIXED' });
      const refunded = await ops(
        'force-refund',
        '--collaboration',
        collaborationId,
      );
      expect(refunded.exitCode).toBe(0);
      expect(
        (await entriesOf(collaborationId)).map((e) => e.dropReason),
      ).toEqual(['MISSED_DEADLINE', 'MISSED_DEADLINE']);
    });
  });

  describe('endings that leave no entries', () => {
    it('creates nothing when an offer is cancelled or expires before payment', async () => {
      const cancelled = await seedStore({
        stage: 'AWAITING_PAYMENT',
        paymentDueAt: new Date(NOON.getTime() + 3 * DAY),
      });
      await request(server)
        .post(`/offers/${cancelled.offerId}/cancel`)
        .set(authB)
        .send()
        .expect(200);
      expect((await collaborationOf(cancelled.collaborationId)).stage).toBe(
        'CANCELLED',
      );
      expect(await entriesOf(cancelled.collaborationId)).toEqual([]);

      await truncateTestDb(prisma);
      scheduler.jobs.length = 0;
      const expired = await seedStore({
        stage: 'AWAITING_PAYMENT',
        paymentDueAt: new Date(NOON.getTime() + 3 * DAY),
      });
      clock.set(new Date(NOON.getTime() + 4 * DAY));
      await scheduler.schedule(
        'payment-due-expiry',
        { offerId: expired.offerId },
        clock.now(),
        `payment-due:${expired.offerId}`,
      );
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(expired.collaborationId)).stage).toBe(
        'CANCELLED',
      );
      expect(await entriesOf(expired.collaborationId)).toEqual([]);
      expect(await prisma.keepEntry.count()).toBe(0);
    });
  });
});
