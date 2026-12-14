import { randomUUID } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import {
  CollaborationStage,
  Payment,
  PrismaClient,
  TransferStatus,
} from '@prisma/client';
import request from 'supertest';
import { scheduleSubmissionDeadlineJobs } from '../src/collab/collaborations/collaboration-jobs';
import { CreatorsRepository } from '../src/accounts/creators/creators.repository';
import { StoresRepository } from '../src/accounts/stores/stores.repository';
import { StoresService } from '../src/accounts/stores/stores.service';
import { Clock } from '../src/core/common/clock';
import { FakePaymentAdapter } from '../src/core/integrations/payment/fake-payment.adapter';
import { PaymentPort } from '../src/core/integrations/payment/payment.port';
import { FakePayoutAdapter } from '../src/core/integrations/payout/fake-payout.adapter';
import { PayoutPort } from '../src/core/integrations/payout/payout.port';
import { JobScheduler } from '../src/core/jobs/job-scheduler';
import { assertBalanced } from '../src/money/ledger/ledger-postings';
import { LedgerService } from '../src/money/ledger/ledger.service';
import { PushPort } from '../src/core/integrations/push/push.port';
import { StoragePort } from '../src/core/integrations/storage/storage.port';
import { parseOpsArgs } from '../src/admin/ops/ops-args';
import { OpsRunner } from '../src/admin/ops/ops.runner';
import { VIEW_COUNT_HALT_REASON } from '../src/money/settlements/job-keys';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { FakePushPort } from './support/fake-push.port';
import { FakeStoragePort } from './support/fake-storage.port';
import { USER_A } from './support/fake-token-verifier';
import { createOffer } from './helpers/create-offer';
import { sha256Hex } from '../src/admin/admin/operator-credentials';

const auth = { Authorization: 'Bearer user-a' };
// 한국 시간 낮 12시(화): 방해 금지 시간이 아니다.
const T0 = new Date('2026-12-01T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
const WHO = ['--operator', '김운영', '--reason', '운영 확인 후 처리'];

interface Seeded {
  collaborationId: string;
  paymentId: string;
  ownerId: string;
}

jest.setTimeout(60000);

// 운영 명령을 명령줄 그대로(OpsRunner.run) 실행해 DB·장부·작업 큐·포트의 결과를 확인한다.
describe('ops commands', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let clock: FakeClock;
  let scheduler: FakeJobScheduler;
  let push: FakePushPort;
  let pg: FakePaymentAdapter;
  let payoutPort: FakePayoutAdapter;
  let runner: OpsRunner;

  const ops = (...args: string[]) => runner.run(args);
  const withWho = (...args: string[]) => ops(...args, ...WHO);
  const collaborationOf = (id: string) =>
    prisma.collaboration.findUniqueOrThrow({ where: { id } });
  const audits = () =>
    prisma.opsAuditLog.findMany({ orderBy: { createdAt: 'asc' } });
  const ledgerOf = (id: string) =>
    prisma.ledgerEntry.findMany({ where: { collaborationId: id } });
  const balanceOf = async (id: string, account: string) =>
    (await ledgerOf(id)).reduce(
      (sum, r) =>
        sum +
        (r.creditAccount === account ? r.amount : 0) -
        (r.debitAccount === account ? r.amount : 0),
      0,
    );
  const jobKeys = () => scheduler.pending().map((j) => j.jobKey);
  const text = (r: { output: string[] }) => r.output.join('\n');

  async function expectEveryLedgerBalanced(): Promise<void> {
    const rows = await prisma.ledgerEntry.findMany();
    const by = new Map<string, typeof rows>();
    for (const row of rows) {
      by.set(row.collaborationId, [
        ...(by.get(row.collaborationId) ?? []),
        row,
      ]);
    }
    for (const entries of by.values()) assertBalanced(entries);
  }

  // 보관이 시작된 가게 오퍼 협업(상한 10만 원, 건당 10원, 수수료 1만 원)과 그 결제·장부를 DB에 바로 만든다.
  async function seed(
    stage: CollaborationStage = 'COUNTING',
    // 고정 현금만 있는 협업(30,000원, 수수료 3,000원, 조회수 수당 없음)을 만든다.
    fixedOnly = false,
    // 제공 혜택만 있는 협업(정산 방식 NONE, 결제·장부 없음, 측정 기간 없음)을 만든다.
    voucherOnly = false,
  ): Promise<Seeded> {
    const escrow = voucherOnly ? 0 : fixedOnly ? 30000 : 100000;
    const fee = escrow / 10;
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
    // 단가는 옛 협업과 같은 금액이 나오도록 10,000원(1,000회당)이다. 이 파일의 숫자는 이 값에 맞춰져 있다.
    const columns = {
      format: 'REELS' as const,
      voucherName: voucherOnly ? '식사권' : null,
      voucherValue: voucherOnly ? 40000 : null,
      voucherPeople: voucherOnly ? 2 : null,
      fixedCash: fixedOnly ? 30000 : 0,
      viewRatePerThousand: fixedOnly || voucherOnly ? null : 10000,
      perViewCap: fixedOnly || voucherOnly ? null : 100000,
      usageRights: 'STORE_REPOST_3M' as const,
    };
    const terms = { ...columns, pieces: 1 };
    const offer = await createOffer(prisma, {
      storeId: store.id,
      creatorId: USER_A,
      ...columns,
      status: 'ACCEPTED',
      expiresAt: new Date(T0.getTime() + 7 * DAY),
      createdAt: T0,
      acceptedAt: T0,
    });
    const counting = stage === 'COUNTING' || stage === 'HALTED';
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage,
        commissionerId: ownerId,
        creatorId: USER_A,
        offerId: offer.id,
        storeId: store.id,
        terms,
        settlementMethod: voucherOnly
          ? 'NONE'
          : fixedOnly
            ? 'FIXED'
            : 'PER_VIEW',
        fundedAt: T0,
        submitDueAt: new Date(T0.getTime() + 14 * DAY),
        submittedUrl: counting
          ? 'https://www.instagram.com/reel/C8abc123/'
          : null,
        submittedAt: counting ? T0 : null,
        // 제공 혜택만은 측정 기간이 없다(링크 제출이 countingEndsAt을 넣지 않는다).
        countingEndsAt:
          counting && !voucherOnly ? new Date(T0.getTime() + 7 * DAY) : null,
      },
    });
    if (voucherOnly) {
      return {
        collaborationId: collaboration.id,
        paymentId: '',
        ownerId,
      };
    }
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
        ['ESCROW', escrow, 'PAYMENT_ESCROW'],
        ['FEE_REVENUE', fee, 'PAYMENT_FEE'],
      ].map(([credit, amount, reason]) => ({
        collaborationId: collaboration.id,
        batchId,
        debitAccount: 'PG_IN' as const,
        creditAccount: credit as 'ESCROW',
        amount: amount as number,
        reason: reason as string,
        idempotencyKey: `payment:${payment.id}`,
      })),
    });
    return {
      collaborationId: collaboration.id,
      paymentId: payment.id,
      ownerId,
    };
  }

  const halted = (id: string, reason: string, before: CollaborationStage) =>
    prisma.collaboration.update({
      where: { id },
      data: { stage: 'HALTED', stageBeforeHalt: before, haltedReason: reason },
    });
  const HOUR = 60 * 60 * 1000;
  const DUE = new Date(T0.getTime() + 48 * HOUR);
  // 납품 확인 행을 DB에 바로 만든다(링크 제출 48시간 뒤가 기한).
  const addDelivery = (
    id: string,
    status: 'PENDING' | 'CONFIRMED' | 'DISPUTED',
    over: { confirmDueAt?: Date } = {},
  ) =>
    prisma.deliveryConfirmation.create({
      data: {
        collaborationId: id,
        status,
        confirmDueAt: over.confirmDueAt ?? DUE,
        ...(status === 'DISPUTED'
          ? { disputeReason: 'LINK_BROKEN' as const, disputedAt: T0 }
          : {}),
        ...(status === 'CONFIRMED'
          ? { confirmedAt: T0, confirmedBy: 'COMMISSIONER' as const }
          : {}),
      },
    });
  const deliveryOf = (id: string) =>
    prisma.deliveryConfirmation.findUnique({ where: { collaborationId: id } });
  const keepOf = (id: string) =>
    prisma.keepEntry.findMany({ where: { collaborationId: id } });
  // 사장님이 이의해 멈춘 협업: HALTED(DELIVERY_DISPUTED, 멈추기 전 COUNTING) + 이의 행.
  async function seedDisputed(kind: 'perView' | 'fixed' | 'voucher') {
    const s = await seed('COUNTING', kind === 'fixed', kind === 'voucher');
    await halted(s.collaborationId, 'DELIVERY_DISPUTED', 'COUNTING');
    await addDelivery(s.collaborationId, 'DISPUTED');
    return s;
  }
  const registerAccount = (holderName = '김민지') =>
    request(httpOf(app))
      .put('/payout-account')
      .set(auth)
      .send({ bankCode: '004', accountNumber: '110123456789', holderName })
      .expect(200);

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    clock = app.get<FakeClock>(Clock);
    scheduler = app.get<FakeJobScheduler>(JobScheduler);
    push = app.get<FakePushPort>(PushPort);
    pg = app.get<FakePaymentAdapter>(PaymentPort);
    payoutPort = app.get<FakePayoutAdapter>(PayoutPort);
    runner = app.get(OpsRunner);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    scheduler.jobs.length = 0;
    push.sent.length = 0;
    pg.refunds.length = 0;
    payoutPort.sent.length = 0;
    clock.set(T0);
  });
  afterEach(async () => {
    // 어떤 명령이 끝나도(거절되어도) 모든 협업의 장부는 불변식을 지킨다.
    await expectEveryLedgerBalanced();
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('input', () => {
    it('refuses a command without operator and reason before touching anything', async () => {
      const s = await seed();
      const noOperator = await ops(
        'halt',
        '--collaboration',
        s.collaborationId,
        '--reason',
        '확인',
      );
      expect(noOperator.exitCode).toBe(1);
      expect(text(noOperator)).toContain('--operator');
      const noReason = await ops(
        'halt',
        '--collaboration',
        s.collaborationId,
        '--operator',
        '김운영',
      );
      expect(noReason.exitCode).toBe(1);
      expect(text(noReason)).toContain('--reason');
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
      });
      expect(await audits()).toHaveLength(0);
    });

    it('refuses unknown commands, bad ids and non-integer amounts', async () => {
      expect((await ops('erase-everything', ...WHO)).exitCode).toBe(1);
      expect((await withWho('halt', '--collaboration', 'abc')).exitCode).toBe(
        1,
      );
      const s = await seed();
      const bad = await withWho(
        'force-payout',
        '--collaboration',
        s.collaborationId,
        '--amount',
        '1.5',
      );
      expect(bad.exitCode).toBe(1);
      expect(
        (await withWho('halt', '--collaboration', randomUUID())).exitCode,
      ).toBe(1);
      expect(await audits()).toHaveLength(0);
    });
  });

  describe('halt and resume', () => {
    it('halts a counting collaboration and cancels its settle job', async () => {
      const s = await seed('COUNTING');
      const key = `settle:${s.collaborationId}`;
      await scheduler.schedule(
        'settle',
        { collaborationId: s.collaborationId },
        new Date(T0.getTime() + 7 * DAY),
        key,
      );
      const r = await withWho('halt', '--collaboration', s.collaborationId);
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'HALTED',
        stageBeforeHalt: 'COUNTING',
      });
      expect(jobKeys()).not.toContain(key);
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'halt',
        collaborationId: s.collaborationId,
        operator: '김운영',
        reason: '운영 확인 후 처리',
      });
      // 같은 명령을 또 실행해도 아무것도 바뀌지 않고 기록도 늘지 않는다.
      expect(
        (await withWho('halt', '--collaboration', s.collaborationId)).exitCode,
      ).toBe(1);
      expect(await audits()).toHaveLength(1);
      // 멈춘 협업의 돈은 그대로 보관 중이다.
      expect(await balanceOf(s.collaborationId, 'ESCROW')).toBe(100000);
    });

    it('refuses to halt a collaboration that holds no money', async () => {
      const s = await seed('AWAITING_PAYMENT');
      const r = await withWho('halt', '--collaboration', s.collaborationId);
      expect(r.exitCode).toBe(1);
      expect(await audits()).toHaveLength(0);
    });

    const jobAt = (name: string, key: string) =>
      scheduler.pending().find((j) => j.name === name && j.jobKey === key)
        ?.runAt;

    it('resumes a halted collaboration to its previous stage without settling early', async () => {
      const s = await seed('COUNTING');
      await withWho('halt', '--collaboration', s.collaborationId);
      const r = await withWho('resume', '--collaboration', s.collaborationId);
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        stageBeforeHalt: null,
        haltedReason: null,
      });
      // 집계 첫날에 재개: 정산은 원래 시각(7일째)이고 8번의 조회수 작업이 원래 시각으로 다시 올라간다.
      expect(jobAt('settle', `settle:${s.collaborationId}`)?.getTime()).toBe(
        T0.getTime() + 7 * DAY,
      );
      for (let day = 0; day <= 7; day += 1) {
        expect(
          jobAt(
            'view-snapshot',
            `view-snapshot:${s.collaborationId}:${day}`,
          )?.getTime(),
        ).toBe(T0.getTime() + day * DAY);
      }
      expect((await audits()).map((a) => a.command)).toEqual([
        'halt',
        'resume',
      ]);
    });

    it('resumes on day 4 by re-registering only the unrecorded snapshot days and settling on day 7', async () => {
      const s = await seed('COUNTING');
      await prisma.viewSnapshot.createMany({
        data: [0, 1, 2, 3].map((dayIndex) => ({
          collaborationId: s.collaborationId,
          dayIndex,
          views: 100 * (dayIndex + 1),
          takenAt: new Date(T0.getTime() + dayIndex * DAY),
        })),
      });
      await withWho('halt', '--collaboration', s.collaborationId);
      clock.set(new Date(T0.getTime() + 4 * DAY));
      await withWho('resume', '--collaboration', s.collaborationId);
      const snapshotKeys = scheduler
        .pending()
        .filter((j) => j.name === 'view-snapshot')
        .map((j) => j.jobKey)
        .sort();
      expect(snapshotKeys).toEqual(
        [4, 5, 6, 7].map((d) => `view-snapshot:${s.collaborationId}:${d}`),
      );
      expect(jobAt('settle', `settle:${s.collaborationId}`)?.getTime()).toBe(
        T0.getTime() + 7 * DAY,
      );
      // 아직 정산되지 않았다.
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
      });
    });

    it('settles a halted and resumed fixed cash only collaboration with the fixed cash on the due day', async () => {
      const s = await seed('COUNTING', true);
      await withWho('halt', '--collaboration', s.collaborationId);
      expect(
        (await withWho('resume', '--collaboration', s.collaborationId))
          .exitCode,
      ).toBe(0);
      // 조회수를 세지 않으니 조회수 작업은 다시 올리지 않고 정산만 원래 시각에 올린다.
      expect(
        scheduler.pending().filter((j) => j.name === 'view-snapshot'),
      ).toEqual([]);
      expect(jobAt('settle', `settle:${s.collaborationId}`)?.getTime()).toBe(
        T0.getTime() + 7 * DAY,
      );
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'SETTLED',
      });
      expect(
        await prisma.settlement.findUniqueOrThrow({
          where: { collaborationId: s.collaborationId },
        }),
      ).toMatchObject({
        finalViews: null,
        payoutAmount: 30000,
        refundAmount: 0,
      });
      expect(await balanceOf(s.collaborationId, 'ESCROW')).toBe(0);
      expect(await prisma.viewSnapshot.count()).toBe(0);
      // 조회수를 읽지 못해 멈췄다는 거짓 알림이 가지 않는다.
      expect(
        await prisma.notification.count({
          where: { kind: 'COLLABORATION_HALTED' },
        }),
      ).toBe(0);
    });

    it('settles right away when a counting collaboration resumes after its settle time', async () => {
      const s = await seed('COUNTING');
      await withWho('halt', '--collaboration', s.collaborationId);
      clock.set(new Date(T0.getTime() + 8 * DAY));
      await withWho('resume', '--collaboration', s.collaborationId);
      expect(jobAt('settle', `settle:${s.collaborationId}`)?.getTime()).toBe(
        clock.now().getTime(),
      );
    });

    it('resumes a collaboration halted by a report the same way', async () => {
      const s = await seed('COUNTING');
      await halted(s.collaborationId, 'REPORT', 'COUNTING');
      const r = await withWho('resume', '--collaboration', s.collaborationId);
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
      });
    });

    it('refuses to resume a collaboration that is not halted', async () => {
      const s = await seed('COUNTING');
      const r = await withWho('resume', '--collaboration', s.collaborationId);
      expect(r.exitCode).toBe(1);
      expect(await audits()).toHaveLength(0);
    });

    it('re-registers the submission deadline jobs when a funded collaboration resumes', async () => {
      const s = await seed('FUNDED');
      await scheduleSubmissionDeadlineJobs(
        scheduler,
        s.collaborationId,
        new Date(T0.getTime() + 14 * DAY),
        T0,
      );
      await withWho('halt', '--collaboration', s.collaborationId);
      expect(jobKeys().filter((k) => k.includes(s.collaborationId))).toEqual(
        [],
      );
      await withWho('resume', '--collaboration', s.collaborationId);
      expect(jobKeys().sort()).toEqual(
        [
          `refund-unsubmitted:${s.collaborationId}`,
          `submit-reminder:${s.collaborationId}:1`,
          `submit-reminder:${s.collaborationId}:3`,
        ].sort(),
      );
    });

    it('refunds right away when a collaboration resumes after its submission deadline', async () => {
      const s = await seed('FUNDED');
      await withWho('halt', '--collaboration', s.collaborationId);
      clock.set(new Date(T0.getTime() + 15 * DAY));
      await withWho('resume', '--collaboration', s.collaborationId);
      const due = scheduler
        .pending()
        .find((j) => j.name === 'refund-unsubmitted');
      expect(due).toBeDefined();
      await scheduler.runDue(clock.now());
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'REFUNDED',
      });
      expect(pg.refunds).toHaveLength(1);
      expect(pg.refunds[0].amount).toBe(110000);
    });
  });

  describe('resume with the delivery confirmation', () => {
    const jobAt = (name: string, key: string) =>
      scheduler.pending().find((j) => j.name === name && j.jobKey === key)
        ?.runAt;

    it('refuses resume for a collaboration halted by a delivery dispute', async () => {
      const s = await seedDisputed('perView');
      const r = await withWho('resume', '--collaboration', s.collaborationId);
      expect(r.exitCode).toBe(1);
      expect(text(r)).toContain('납품 이의는 resolve-delivery로만 풀어요.');
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'HALTED',
        haltedReason: 'DELIVERY_DISPUTED',
      });
      expect(await audits()).toHaveLength(0);
      expect(scheduler.pending()).toEqual([]);

      // 멈춤 사유가 지워졌거나 달라도 이의 행(DISPUTED)이 있으면 같다: 사유 글자 하나에 기대지 않는다.
      await prisma.collaboration.update({
        where: { id: s.collaborationId },
        data: { haltedReason: 'REPORTED' },
      });
      const again = await withWho(
        'resume',
        '--collaboration',
        s.collaborationId,
      );
      expect(again.exitCode).toBe(1);
      expect(text(again)).toContain('resolve-delivery');
      expect((await collaborationOf(s.collaborationId)).stage).toBe('HALTED');
    });

    it('resumes a voucher only collaboration halted by a report while the delivery is pending', async () => {
      // 제공 혜택만 오퍼는 countingEndsAt이 없어도 풀 수 있고, 자동 확인 작업이 다시 올라가 협업을 끝낸다(설계 4.3.1 ③).
      const s = await seed('COUNTING', false, true);
      await addDelivery(s.collaborationId, 'PENDING');
      await halted(s.collaborationId, 'REPORTED', 'COUNTING');
      clock.set(new Date(T0.getTime() + 6 * HOUR));

      const r = await withWho('resume', '--collaboration', s.collaborationId);
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        stageBeforeHalt: null,
        haltedReason: null,
      });
      // 원래 기한(제출 + 48시간)이 지금 + 24시간보다 늦어 그대로다. 정산 작업은 올리지 않는다(낼 돈이 없다).
      expect(
        jobAt(
          'delivery-auto-confirm',
          `delivery-auto-confirm:${s.collaborationId}`,
        ),
      ).toEqual(DUE);
      expect(scheduler.pending().map((j) => j.name)).toEqual([
        'delivery-auto-confirm',
      ]);

      clock.set(DUE);
      await scheduler.runDue(clock.now());
      expect(await deliveryOf(s.collaborationId)).toMatchObject({
        status: 'CONFIRMED',
        confirmedBy: 'AUTO',
      });
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect((await keepOf(s.collaborationId)).map((e) => e.kind)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);
    });

    it('gives the owner at least 24 hours to confirm after a halted collaboration resumes', async () => {
      // 멈춰 있는 동안 기한이 지났다: 지금 + 24시간으로 늘려 사장님이 이의할 기회를 잃지 않게 한다.
      const late = await seed('COUNTING', false, true);
      await addDelivery(late.collaborationId, 'PENDING');
      await halted(late.collaborationId, 'REPORTED', 'COUNTING');
      clock.set(new Date(T0.getTime() + 5 * DAY));
      expect(
        (await withWho('resume', '--collaboration', late.collaborationId))
          .exitCode,
      ).toBe(0);
      const extended = new Date(clock.now().getTime() + 24 * HOUR);
      expect(await deliveryOf(late.collaborationId)).toMatchObject({
        status: 'PENDING',
        confirmDueAt: extended,
      });
      expect(
        jobAt(
          'delivery-auto-confirm',
          `delivery-auto-confirm:${late.collaborationId}`,
        ),
      ).toEqual(extended);
      // 새 기한 전에는 읽을 때 확인도 하지 않는다: 아직 PENDING이다.
      clock.set(new Date(extended.getTime() - 1));
      await scheduler.runDue(clock.now());
      expect((await deliveryOf(late.collaborationId))?.status).toBe('PENDING');
      expect((await collaborationOf(late.collaborationId)).stage).toBe(
        'COUNTING',
      );
      // 기록에도 남는다.
      const audit = (await audits()).find((a) => a.command === 'resume');
      expect(audit?.detail).toMatchObject({
        confirmDueAt: extended.toISOString(),
        previousConfirmDueAt: DUE.toISOString(),
      });
    });

    it('schedules the settle job no earlier than the extended confirmation deadline when fixed cash resumes', async () => {
      // 측정은 7일째 끝나는데 6.5일째에 풀면 새 확인 기한(7.5일째)이 정산보다 늦다: 정산 작업을 그 뒤로 올려
      // 관문의 "기한 전" 가지(큐 재시도 5번을 다 쓴다)를 만나지 않게 한다(설계 4.3.1 ③).
      const s = await seed('COUNTING', true);
      await addDelivery(s.collaborationId, 'PENDING');
      await halted(s.collaborationId, 'REPORTED', 'COUNTING');
      clock.set(new Date(T0.getTime() + 6.5 * DAY));
      expect(
        (await withWho('resume', '--collaboration', s.collaborationId))
          .exitCode,
      ).toBe(0);
      const extended = new Date(clock.now().getTime() + 24 * HOUR);
      expect(extended.getTime()).toBeGreaterThan(T0.getTime() + 7 * DAY);
      expect(jobAt('settle', `settle:${s.collaborationId}`)).toEqual(extended);
      expect(
        jobAt(
          'delivery-auto-confirm',
          `delivery-auto-confirm:${s.collaborationId}`,
        ),
      ).toEqual(extended);

      clock.set(extended);
      await scheduler.runDue(clock.now());
      expect((await deliveryOf(s.collaborationId))?.status).toBe('CONFIRMED');
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect(await balanceOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(30000);
    });

    it('resumes as before when the delivery is already confirmed or has no row', async () => {
      const confirmed = await seed('COUNTING', true);
      await addDelivery(confirmed.collaborationId, 'CONFIRMED');
      await halted(confirmed.collaborationId, 'REPORTED', 'COUNTING');
      clock.set(new Date(T0.getTime() + 2 * DAY));
      await withWho('resume', '--collaboration', confirmed.collaborationId);
      expect(
        jobAt('settle', `settle:${confirmed.collaborationId}`)?.getTime(),
      ).toBe(T0.getTime() + 7 * DAY);
      expect(
        scheduler.pending().filter((j) => j.name === 'delivery-auto-confirm'),
      ).toEqual([]);
    });
  });

  describe('resolve-delivery', () => {
    it('confirms a disputed delivery and resumes counting with the remaining jobs', async () => {
      const s = await seedDisputed('perView');
      const r = await withWho(
        'resolve-delivery',
        '--collaboration',
        s.collaborationId,
        '--decision',
        'confirm',
      );
      expect(r.exitCode).toBe(0);
      expect(await deliveryOf(s.collaborationId)).toMatchObject({
        status: 'CONFIRMED',
        confirmedBy: 'OPERATOR',
        confirmedAt: T0,
        // 이의 기록은 지우지 않는다.
        disputeReason: 'LINK_BROKEN',
      });
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
        stageBeforeHalt: null,
        haltedReason: null,
      });
      const settleAt = scheduler
        .pending()
        .find((j) => j.jobKey === `settle:${s.collaborationId}`)?.runAt;
      expect(settleAt?.getTime()).toBe(T0.getTime() + 7 * DAY);
      expect(
        scheduler.pending().filter((j) => j.name === 'view-snapshot'),
      ).toHaveLength(8);
      // 돈은 아직 움직이지 않는다: 정산 작업이 7일째에 한다.
      expect(await balanceOf(s.collaborationId, 'ESCROW')).toBe(100000);
      expect(await keepOf(s.collaborationId)).toEqual([]);
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'resolve-delivery',
        collaborationId: s.collaborationId,
        operator: '김운영',
        reason: '운영 확인 후 처리',
        detail: expect.objectContaining({
          decision: 'confirm',
          from: 'HALTED',
          to: 'COUNTING',
        }) as unknown,
      });
    });

    it('settles fixed cash through the settle job after the operator confirms', async () => {
      const s = await seedDisputed('fixed');
      expect(
        (
          await withWho(
            'resolve-delivery',
            '--collaboration',
            s.collaborationId,
            '--decision',
            'confirm',
          )
        ).exitCode,
      ).toBe(0);
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect(await balanceOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(30000);
    });

    it('settles a disputed voucher only collaboration when the operator confirms', async () => {
      const s = await seedDisputed('voucher');
      const r = await withWho(
        'resolve-delivery',
        '--collaboration',
        s.collaborationId,
        '--decision',
        'confirm',
      );
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'SETTLED',
        stageBeforeHalt: null,
        haltedReason: null,
      });
      expect(await deliveryOf(s.collaborationId)).toMatchObject({
        status: 'CONFIRMED',
        confirmedBy: 'OPERATOR',
      });
      // 완료한 협업이 양쪽 보관함에 생기고, 돈은 없다.
      expect(
        (await keepOf(s.collaborationId)).map((e) => [e.kind, e.dropReason]),
      ).toEqual([
        ['COMPLETED', null],
        ['COMPLETED', null],
      ]);
      expect(await ledgerOf(s.collaborationId)).toEqual([]);
      expect(scheduler.pending()).toEqual([]);
    });

    it('refunds escrow and fee when the operator rejects a disputed delivery', async () => {
      const s = await seedDisputed('perView');
      const r = await withWho(
        'resolve-delivery',
        '--collaboration',
        s.collaborationId,
        '--decision',
        'reject',
      );
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'REFUNDED',
        stageBeforeHalt: null,
        haltedReason: null,
      });
      expect(await balanceOf(s.collaborationId, 'ESCROW')).toBe(0);
      expect(await balanceOf(s.collaborationId, 'FEE_REVENUE')).toBe(0);
      expect(await balanceOf(s.collaborationId, 'STORE_REFUND')).toBe(110000);
      expect(pg.refunds).toEqual([expect.objectContaining({ amount: 110000 })]);
      // 확인 행은 DISPUTED 그대로다(보관함 사유 판정의 재료, R19).
      expect((await deliveryOf(s.collaborationId))?.status).toBe('DISPUTED');
      expect(
        (await keepOf(s.collaborationId)).map((e) => [e.kind, e.dropReason]),
      ).toEqual([
        ['DROPPED', 'HALTED_REFUND'],
        ['DROPPED', 'HALTED_REFUND'],
      ]);
      expect((await audits()).map((a) => [a.command, a.detail])).toEqual([
        [
          'resolve-delivery',
          expect.objectContaining({
            decision: 'reject',
            escrow: 100000,
            fee: 10000,
          }) as unknown,
        ],
      ]);
    });

    it('ends a disputed voucher only collaboration without money when rejected', async () => {
      const s = await seedDisputed('voucher');
      const r = await withWho(
        'resolve-delivery',
        '--collaboration',
        s.collaborationId,
        '--decision',
        'reject',
      );
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'REFUNDED',
        stageBeforeHalt: null,
        haltedReason: null,
      });
      expect(await ledgerOf(s.collaborationId)).toEqual([]);
      expect(await prisma.refund.count()).toBe(0);
      expect(pg.refunds).toEqual([]);
      expect((await deliveryOf(s.collaborationId))?.status).toBe('DISPUTED');
      expect(
        (await keepOf(s.collaborationId)).map((e) => e.dropReason),
      ).toEqual(['HALTED_REFUND', 'HALTED_REFUND']);
    });

    it('refuses to resolve a collaboration that is not halted by a delivery dispute', async () => {
      const notHalted = await seed('COUNTING');
      await addDelivery(notHalted.collaborationId, 'PENDING');
      const halted1 = await seed('COUNTING', false, true);
      await prisma.collaboration.update({
        where: { id: halted1.collaborationId },
        data: {
          stage: 'HALTED',
          stageBeforeHalt: 'COUNTING',
          haltedReason: 'REPORTED',
        },
      });
      await addDelivery(halted1.collaborationId, 'PENDING');
      const noRow = await seed('COUNTING', true);
      await halted(noRow.collaborationId, 'REPORTED', 'COUNTING');
      for (const s of [notHalted, halted1, noRow]) {
        for (const decision of ['confirm', 'reject']) {
          const r = await withWho(
            'resolve-delivery',
            '--collaboration',
            s.collaborationId,
            '--decision',
            decision,
          );
          expect(r.exitCode).toBe(1);
          expect(text(r)).toMatch(/멈춘 협업이 아니에요|이의/);
        }
      }
      expect(await audits()).toHaveLength(0);
      expect(pg.refunds).toEqual([]);
      expect(await prisma.refund.count()).toBe(0);
    });

    it('records the decision in the audit log and the ledger only once when run twice', async () => {
      const refund = await seedDisputed('perView');
      const run = () =>
        withWho(
          'resolve-delivery',
          '--collaboration',
          refund.collaborationId,
          '--decision',
          'reject',
        );
      expect((await run()).exitCode).toBe(0);
      const ledgerAfterFirst = (await ledgerOf(refund.collaborationId)).length;
      // 결제 줄 2개 위에 환급 줄이 더해졌다.
      expect(ledgerAfterFirst).toBeGreaterThan(2);
      expect((await run()).exitCode).toBe(1);
      expect(
        await prisma.opsAuditLog.count({
          where: { command: 'resolve-delivery' },
        }),
      ).toBe(1);
      expect(await ledgerOf(refund.collaborationId)).toHaveLength(
        ledgerAfterFirst,
      );
      expect(await prisma.refund.count()).toBe(1);
      expect(pg.refunds).toHaveLength(1);

      const confirm = await seedDisputed('fixed');
      const before = (await ledgerOf(confirm.collaborationId)).length;
      for (let i = 0; i < 2; i += 1) {
        const r = await withWho(
          'resolve-delivery',
          '--collaboration',
          confirm.collaborationId,
          '--decision',
          'confirm',
        );
        expect(r.exitCode).toBe(i === 0 ? 0 : 1);
      }
      expect(
        await prisma.opsAuditLog.count({
          where: {
            command: 'resolve-delivery',
            collaborationId: confirm.collaborationId,
          },
        }),
      ).toBe(1);
      expect(await ledgerOf(confirm.collaborationId)).toHaveLength(before);
      // 두 번째 실행이 작업을 겹쳐 올리지도 않는다.
      expect(
        scheduler
          .pending()
          .filter((j) => j.jobKey === `settle:${confirm.collaborationId}`),
      ).toHaveLength(1);
    });

    it('lets only one of two simultaneous resolve-delivery commands win', async () => {
      const s = await seedDisputed('perView');
      const results = await Promise.all(
        ['reject', 'reject'].map((decision) =>
          withWho(
            'resolve-delivery',
            '--collaboration',
            s.collaborationId,
            '--decision',
            decision,
          ),
        ),
      );
      expect(results.map((r) => r.exitCode).sort()).toEqual([0, 1]);
      expect(await prisma.refund.count()).toBe(1);
      expect(await balanceOf(s.collaborationId, 'STORE_REFUND')).toBe(110000);
      const mixed = await seedDisputed('voucher');
      const outcomes = await Promise.all(
        ['confirm', 'reject'].map((decision) =>
          withWho(
            'resolve-delivery',
            '--collaboration',
            mixed.collaborationId,
            '--decision',
            decision,
          ),
        ),
      );
      expect(outcomes.map((r) => r.exitCode).sort()).toEqual([0, 1]);
      expect(
        await prisma.opsAuditLog.count({
          where: { collaborationId: mixed.collaborationId },
        }),
      ).toBe(1);
    });

    it('notifies the creator once when the operator confirms a disputed delivery', async () => {
      const s = await seedDisputed('voucher');
      await withWho(
        'resolve-delivery',
        '--collaboration',
        s.collaborationId,
        '--decision',
        'confirm',
      );
      // 두 번째 실행은 거절돼 알림이 늘지 않는다.
      await withWho(
        'resolve-delivery',
        '--collaboration',
        s.collaborationId,
        '--decision',
        'confirm',
      );
      const notices = await prisma.notification.findMany();
      expect(notices).toHaveLength(1);
      expect(notices[0]).toMatchObject({
        userId: USER_A,
        kind: 'DELIVERY_CONFIRMED',
      });
      // 운영 확인이라 가게 이름 없이 말한다(설계 4.5).
      expect(push.sent.map((p) => [p.userId, p.body])).toEqual([
        [USER_A, '납품이 확인됐어요.'],
      ]);
    });

    it('sends no notification when the operator rejects a disputed delivery', async () => {
      // 운영 명령은 알림을 보내지 않는다(설계 4.5): 이의 때 안내한 대로 운영자가 직접 연락한다. 돈이 있든 없든 같다.
      for (const kind of ['perView', 'voucher'] as const) {
        const s = await seedDisputed(kind);
        const r = await withWho(
          'resolve-delivery',
          '--collaboration',
          s.collaborationId,
          '--decision',
          'reject',
        );
        expect(r.exitCode).toBe(0);
        expect(await prisma.notification.count()).toBe(0);
        expect(push.sent).toEqual([]);
        await truncateTestDb(prisma);
      }
    });

    it('runs resolve-delivery through OpsRunner.execute and logs the collaboration as the target', async () => {
      const lines: string[] = [];
      for (const level of ['log', 'warn', 'error'] as const) {
        jest.spyOn(Logger.prototype, level).mockImplementation((m: unknown) => {
          if (typeof m === 'string' && m.startsWith('{')) lines.push(m);
        });
      }
      const s = await seedDisputed('voucher');
      const parsed = parseOpsArgs([
        'resolve-delivery',
        '--collaboration',
        s.collaborationId,
        '--decision',
        'confirm',
        ...WHO,
      ]);
      if (!parsed.ok) throw new Error(parsed.error);
      const first = await runner.execute(parsed.command);
      expect(first.exitCode).toBe(0);
      // 거절된 두 번째 실행도 같은 대상으로 남는다.
      expect((await runner.execute(parsed.command)).exitCode).toBe(1);
      const events = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
      const logged = events.filter((e) => e.event === 'OPS_COMMAND');
      expect(logged).toMatchObject([
        {
          target: s.collaborationId,
          result: 'ALLOWED',
          reason: 'resolve-delivery',
        },
        {
          target: s.collaborationId,
          result: 'DENIED',
          reason: 'resolve-delivery',
        },
      ]);
      expect(String(logged[0].requestId)).toMatch(/^ops:resolve-delivery:/);
      // 자유 입력(운영자 이름·사유)은 로그에 없다.
      expect(lines.join('\n')).not.toContain('김운영');
    });
  });

  describe('resume-settlement', () => {
    it('settles a view-count halt with the given views', async () => {
      const s = await seed('COUNTING');
      await halted(s.collaborationId, VIEW_COUNT_HALT_REASON, 'COUNTING');
      const r = await withWho(
        'resume-settlement',
        '--collaboration',
        s.collaborationId,
        '--views',
        '5000',
      );
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'SETTLED',
        haltedReason: null,
        stageBeforeHalt: null,
      });
      expect(
        await prisma.settlement.findFirstOrThrow({
          where: { collaborationId: s.collaborationId },
        }),
      ).toMatchObject({
        finalViews: 5000,
        payoutAmount: 50000,
        refundAmount: 50000,
      });
      expect(await prisma.payout.findMany()).toEqual([
        expect.objectContaining({ amount: 50000, status: 'PENDING' }),
      ]);
      expect(await prisma.refund.findMany()).toEqual([
        expect.objectContaining({ amount: 50000, status: 'DONE' }),
      ]);
      expect(pg.refunds).toHaveLength(1);
      expect(await balanceOf(s.collaborationId, 'ESCROW')).toBe(0);
      expect(await balanceOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(50000);
      expect(await balanceOf(s.collaborationId, 'STORE_REFUND')).toBe(50000);
      expect(push.sent.filter((p) => p.userId === USER_A)).toHaveLength(1);
      expect((await audits())[0]).toMatchObject({
        command: 'resume-settlement',
      });
      // 두 번 실행해도 지급·환급이 늘지 않는다.
      expect(
        (
          await withWho(
            'resume-settlement',
            '--collaboration',
            s.collaborationId,
            '--views',
            '5000',
          )
        ).exitCode,
      ).toBe(1);
      expect(await prisma.payout.count()).toBe(1);
      expect(await prisma.refund.count()).toBe(1);
    });

    it('lets resume-settlement settle a view-count halt while the delivery row is disputed', async () => {
      // 운영자의 명시적 결정이라 납품 확인 관문을 지나지 않는다(설계 4.4).
      const s = await seed('COUNTING');
      await halted(s.collaborationId, VIEW_COUNT_HALT_REASON, 'COUNTING');
      await prisma.deliveryConfirmation.create({
        data: {
          collaborationId: s.collaborationId,
          status: 'DISPUTED',
          confirmDueAt: new Date(T0.getTime() + 48 * 60 * 60 * 1000),
          disputeReason: 'LINK_BROKEN',
          disputedAt: T0,
        },
      });
      const r = await withWho(
        'resume-settlement',
        '--collaboration',
        s.collaborationId,
        '--views',
        '5000',
      );
      expect(r.exitCode).toBe(0);
      expect((await collaborationOf(s.collaborationId)).stage).toBe('SETTLED');
      expect(await balanceOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(50000);
    });

    it('caps the payout at the escrow and refuses a halt that was not a view-count halt', async () => {
      const s = await seed('COUNTING');
      await halted(s.collaborationId, 'OPERATOR_HALT', 'COUNTING');
      const refused = await withWho(
        'resume-settlement',
        '--collaboration',
        s.collaborationId,
        '--views',
        '5000',
      );
      expect(refused.exitCode).toBe(1);
      expect(await audits()).toHaveLength(0);

      await halted(s.collaborationId, VIEW_COUNT_HALT_REASON, 'COUNTING');
      await withWho(
        'resume-settlement',
        '--collaboration',
        s.collaborationId,
        '--views',
        '999999',
      );
      expect(await prisma.settlement.findFirstOrThrow()).toMatchObject({
        payoutAmount: 100000,
        refundAmount: 0,
      });
      expect(await prisma.refund.count()).toBe(0);
    });
  });

  describe('force-refund', () => {
    it('refunds cap and fee, ends the collaboration and writes an audit row', async () => {
      const s = await seed('COUNTING');
      await scheduler.schedule(
        'settle',
        { collaborationId: s.collaborationId },
        new Date(T0.getTime() + 7 * DAY),
        `settle:${s.collaborationId}`,
      );
      const r = await withWho(
        'force-refund',
        '--collaboration',
        s.collaborationId,
      );
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'REFUNDED',
      });
      expect(await balanceOf(s.collaborationId, 'ESCROW')).toBe(0);
      expect(await balanceOf(s.collaborationId, 'FEE_REVENUE')).toBe(0);
      expect(await balanceOf(s.collaborationId, 'STORE_REFUND')).toBe(110000);
      const refunds = await prisma.refund.findMany();
      expect(refunds).toEqual([
        expect.objectContaining({ amount: 110000, status: 'DONE' }),
      ]);
      expect(pg.refunds).toEqual([
        expect.objectContaining({
          amount: 110000,
          pgTransactionId: `tx-${s.collaborationId}`,
          idempotencyKey: `refund:${refunds[0].id}`,
        }),
      ]);
      expect(jobKeys()).toEqual([]);
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'force-refund',
        operator: '김운영',
        reason: '운영 확인 후 처리',
        detail: expect.objectContaining({
          escrow: 100000,
          fee: 10000,
        }) as unknown,
      });
      // 두 번째 실행은 거절되고 환급은 한 번뿐이다.
      expect(
        (await withWho('force-refund', '--collaboration', s.collaborationId))
          .exitCode,
      ).toBe(1);
      expect(pg.refunds).toHaveLength(1);
      expect(await prisma.refund.count()).toBe(1);
    });

    it('logs OPS_COMMAND and REFUND_RESULT with the command name, the collaboration and no free text', async () => {
      const lines: string[] = [];
      for (const level of ['log', 'warn', 'error'] as const) {
        jest.spyOn(Logger.prototype, level).mockImplementation((m: unknown) => {
          if (typeof m === 'string' && m.startsWith('{')) lines.push(m);
        });
      }
      const s = await seed('COUNTING');
      expect(
        (await withWho('force-refund', '--collaboration', s.collaborationId))
          .exitCode,
      ).toBe(0);
      // 거절된 두 번째 실행도 남는다.
      await withWho('force-refund', '--collaboration', s.collaborationId);
      const events = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
      const ops = events.filter((e) => e.event === 'OPS_COMMAND');
      expect(ops).toMatchObject([
        {
          target: s.collaborationId,
          result: 'ALLOWED',
          reason: 'force-refund',
        },
        { target: s.collaborationId, result: 'DENIED', reason: 'force-refund' },
      ]);
      expect(String(ops[0].requestId)).toMatch(/^ops:force-refund:/);
      expect(events).toContainEqual(
        expect.objectContaining({
          event: 'REFUND_RESULT',
          target: s.collaborationId,
          amount: 110000,
          result: 'ALLOWED',
          requestId: ops[0].requestId,
        }),
      );
      // 운영자 이름과 사유 같은 자유 입력은 로그에 없다.
      expect(lines.join('\n')).not.toContain('김운영');
      expect(lines.join('\n')).not.toContain('운영 확인 후 처리');
    });

    it('refunds a halted collaboration and lets only one of two simultaneous commands win', async () => {
      const s = await seed('COUNTING');
      await withWho('halt', '--collaboration', s.collaborationId);
      const results = await Promise.all([
        withWho('force-refund', '--collaboration', s.collaborationId),
        withWho('force-refund', '--collaboration', s.collaborationId),
      ]);
      expect(results.map((r) => r.exitCode).sort()).toEqual([0, 1]);
      expect(await prisma.refund.count()).toBe(1);
      expect(await balanceOf(s.collaborationId, 'STORE_REFUND')).toBe(110000);
      expect(
        await prisma.opsAuditLog.count({ where: { command: 'force-refund' } }),
      ).toBe(1);
    });

    it('keeps the refund pending and tells the operator how to retry when the PG fails', async () => {
      const s = await seed('COUNTING');
      jest.spyOn(pg, 'refund').mockRejectedValueOnce(new Error('PG 연결 실패'));
      const r = await withWho(
        'force-refund',
        '--collaboration',
        s.collaborationId,
      );
      expect(r.exitCode).toBe(1);
      expect(text(r)).toMatch(/retry-refund --refund/);
      const refund = await prisma.refund.findFirstOrThrow();
      expect(refund.status).toBe('PENDING');
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'REFUNDED',
      });
      // retry-refund가 같은 키로 이어서 보낸다.
      const retried = await withWho('retry-refund', '--refund', refund.id);
      expect(retried.exitCode).toBe(0);
      expect(await prisma.refund.findFirstOrThrow()).toMatchObject({
        status: 'DONE',
      });
      expect(pg.refunds).toHaveLength(1);
      expect(pg.refunds[0].idempotencyKey).toBe(`refund:${refund.id}`);
    });
  });

  describe('force-payout', () => {
    it('refuses a forced payout above the escrow balance', async () => {
      const s = await seed('COUNTING');
      const r = await withWho(
        'force-payout',
        '--collaboration',
        s.collaborationId,
        '--amount',
        '100001',
      );
      expect(r.exitCode).toBe(1);
      expect(text(r)).toContain('보관액');
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
      });
      expect(await audits()).toHaveLength(0);
      expect(await prisma.payout.count()).toBe(0);
      expect(await ledgerOf(s.collaborationId)).toHaveLength(2);
    });

    it('pays within the escrow, refunds the rest and settles', async () => {
      const s = await seed('HALTED');
      await prisma.collaboration.update({
        where: { id: s.collaborationId },
        data: { stageBeforeHalt: 'COUNTING', haltedReason: 'OPERATOR_HALT' },
      });
      const r = await withWho(
        'force-payout',
        '--collaboration',
        s.collaborationId,
        '--amount',
        '30000',
      );
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'SETTLED',
        haltedReason: null,
      });
      expect(await balanceOf(s.collaborationId, 'ESCROW')).toBe(0);
      expect(await balanceOf(s.collaborationId, 'CREATOR_PAYABLE')).toBe(30000);
      expect(await balanceOf(s.collaborationId, 'STORE_REFUND')).toBe(70000);
      // 수수료는 정산처럼 수익으로 남는다.
      expect(await balanceOf(s.collaborationId, 'FEE_REVENUE')).toBe(10000);
      expect(await prisma.payout.findFirstOrThrow()).toMatchObject({
        amount: 30000,
        status: 'PENDING',
        idempotencyKey: `force-payout:${s.collaborationId}`,
      });
      expect(await prisma.refund.findFirstOrThrow()).toMatchObject({
        amount: 70000,
        status: 'DONE',
      });
      expect(await prisma.settlement.findFirstOrThrow()).toMatchObject({
        finalViews: null,
        payoutAmount: 30000,
        refundAmount: 70000,
      });
      expect(pg.refunds).toHaveLength(1);
      expect(push.sent.filter((p) => p.userId === USER_A)).toHaveLength(1);
      expect((await audits()).map((a) => a.command)).toEqual(['force-payout']);
      expect(
        (
          await withWho(
            'force-payout',
            '--collaboration',
            s.collaborationId,
            '--amount',
            '30000',
          )
        ).exitCode,
      ).toBe(1);
      expect(await prisma.payout.count()).toBe(1);
    });

    it('lets force-payout move money while the delivery is pending or disputed', async () => {
      // 운영자의 명시적 결정이라 납품 확인 관문을 지나지 않는다(설계 4.4): 확인 행이 대기·이의여도 지급 줄이 써진다.
      const due = new Date(T0.getTime() + 48 * 60 * 60 * 1000);
      const pending = await seed('COUNTING');
      await prisma.deliveryConfirmation.create({
        data: { collaborationId: pending.collaborationId, confirmDueAt: due },
      });
      expect(
        (
          await withWho(
            'force-payout',
            '--collaboration',
            pending.collaborationId,
            '--amount',
            '30000',
          )
        ).exitCode,
      ).toBe(0);
      expect(await balanceOf(pending.collaborationId, 'CREATOR_PAYABLE')).toBe(
        30000,
      );

      const disputed = await seed('HALTED');
      await prisma.collaboration.update({
        where: { id: disputed.collaborationId },
        data: {
          stageBeforeHalt: 'COUNTING',
          haltedReason: 'DELIVERY_DISPUTED',
        },
      });
      await prisma.deliveryConfirmation.create({
        data: {
          collaborationId: disputed.collaborationId,
          status: 'DISPUTED',
          confirmDueAt: due,
          disputeReason: 'LINK_BROKEN',
          disputedAt: T0,
        },
      });
      expect(
        (
          await withWho(
            'force-payout',
            '--collaboration',
            disputed.collaborationId,
            '--amount',
            '30000',
          )
        ).exitCode,
      ).toBe(0);
      expect(await balanceOf(disputed.collaborationId, 'CREATOR_PAYABLE')).toBe(
        30000,
      );
      expect((await collaborationOf(disputed.collaborationId)).stage).toBe(
        'SETTLED',
      );
    });

    it('rejects a zero amount and points to force-refund', async () => {
      const s = await seed('COUNTING');
      const r = await withWho(
        'force-payout',
        '--collaboration',
        s.collaborationId,
        '--amount',
        '0',
      );
      expect(r.exitCode).toBe(1);
      expect(text(r)).toContain('force-refund');
    });
  });

  describe('retry-payout and retry-refund', () => {
    const failedPayout = async (
      collaborationId: string,
      status: TransferStatus = 'FAILED',
    ) =>
      prisma.payout.create({
        data: {
          collaborationId,
          amount: 50000,
          status,
          idempotencyKey: `settle-payout:${collaborationId}`,
          scheduledFor: new Date(T0.getTime() - DAY),
        },
      });

    it('sends a failed payout again with the same key and refuses one that is not failed', async () => {
      const s = await seed('SETTLED');
      await registerAccount();
      const payout = await failedPayout(s.collaborationId);
      const r = await withWho('retry-payout', '--payout', payout.id);
      expect(r.exitCode).toBe(0);
      expect(
        await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } }),
      ).toMatchObject({ status: 'DONE' });
      expect(payoutPort.sent).toEqual([
        expect.objectContaining({
          amount: 50000,
          idempotencyKey: `payout:${payout.id}`,
        }),
      ]);
      expect((await audits())[0]).toMatchObject({
        command: 'retry-payout',
        collaborationId: s.collaborationId,
      });
      expect(
        (await withWho('retry-payout', '--payout', payout.id)).exitCode,
      ).toBe(1);
      expect(payoutPort.sent).toHaveLength(1);
    });

    it('resends a pending payout whose send job gave up and marks it done once', async () => {
      const s = await seed('SETTLED');
      await registerAccount();
      // 송금 작업이 시도를 다 써서 작업 없이 PENDING으로 남은 지급(지급일은 이미 지났다).
      const payout = await failedPayout(s.collaborationId, 'PENDING');
      expect(scheduler.pending()).toHaveLength(0);
      const r = await withWho('retry-payout', '--payout', payout.id);
      expect(r.exitCode).toBe(0);
      expect(
        await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } }),
      ).toMatchObject({ status: 'DONE' });
      expect(payoutPort.sent).toEqual([
        expect.objectContaining({
          amount: 50000,
          idempotencyKey: `payout:${payout.id}`,
        }),
      ]);
      expect(
        await prisma.notification.count({
          where: { userId: USER_A, kind: 'PAYOUT_DONE' },
        }),
      ).toBe(1);
      expect(await audits()).toHaveLength(1);
      expect((await audits())[0]).toMatchObject({
        command: 'retry-payout',
        collaborationId: s.collaborationId,
      });
      // 이미 DONE이라 다시 실행하면 거절되고 송금은 한 번뿐이다.
      expect(
        (await withWho('retry-payout', '--payout', payout.id)).exitCode,
      ).toBe(1);
      expect(payoutPort.sent).toHaveLength(1);
      expect(await audits()).toHaveLength(1);
    });

    it('refuses to resend a pending payout before its payday', async () => {
      const s = await seed('SETTLED');
      await registerAccount();
      const payout = await prisma.payout.create({
        data: {
          collaborationId: s.collaborationId,
          amount: 50000,
          status: 'PENDING',
          idempotencyKey: `settle-payout:${s.collaborationId}`,
          scheduledFor: new Date(T0.getTime() + DAY),
        },
      });
      const r = await withWho('retry-payout', '--payout', payout.id);
      expect(r.exitCode).toBe(1);
      expect(text(r)).toContain('지급일');
      expect(payoutPort.sent).toHaveLength(0);
      expect(await audits()).toHaveLength(0);
      expect(
        await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } }),
      ).toMatchObject({ status: 'PENDING' });
    });

    it('marks the payout failed again and warns when the bank rejects it again', async () => {
      const s = await seed('SETTLED');
      await registerAccount('fail 김민지');
      const payout = await failedPayout(s.collaborationId);
      const r = await withWho('retry-payout', '--payout', payout.id);
      expect(r.exitCode).toBe(1);
      expect(text(r)).toContain('다시 실패');
      expect(
        await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } }),
      ).toMatchObject({ status: 'FAILED' });
    });

    it('sends pending and failed refunds again with the same key and refuses a finished one', async () => {
      const s = await seed('REFUNDED');
      const refund = await prisma.refund.create({
        data: {
          collaborationId: s.collaborationId,
          amount: 50000,
          status: 'FAILED',
          idempotencyKey: `settle-refund:${s.collaborationId}`,
        },
      });
      const r = await withWho('retry-refund', '--refund', refund.id);
      expect(r.exitCode).toBe(0);
      expect(
        await prisma.refund.findUniqueOrThrow({ where: { id: refund.id } }),
      ).toMatchObject({ status: 'DONE' });
      expect(pg.refunds).toEqual([
        expect.objectContaining({
          amount: 50000,
          idempotencyKey: `refund:${refund.id}`,
        }),
      ]);
      expect(
        (await withWho('retry-refund', '--refund', refund.id)).exitCode,
      ).toBe(1);
      expect(pg.refunds).toHaveLength(1);
      expect((await audits()).map((a) => a.command)).toEqual(['retry-refund']);
    });
  });

  describe('refund-payment', () => {
    const secondPayment = (
      collaborationId: string,
      over: Partial<Payment> = {},
    ) =>
      prisma.payment.create({
        data: {
          collaborationId,
          amountEscrow: 100000,
          amountFee: 10000,
          feeRate: 10,
          method: 'CARD',
          status: 'APPROVED',
          pgTransactionId: `late-${randomUUID()}`,
          requestedAt: T0,
          approvedAt: new Date(T0.getTime() + 60 * 60 * 1000),
          ...over,
        },
      });

    it('refunds a late approved payment without touching the collaboration or its escrow', async () => {
      const s = await seed('COUNTING');
      const late = await secondPayment(s.collaborationId);
      const r = await withWho('refund-payment', '--payment', late.id);
      expect(r.exitCode).toBe(0);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
      });
      // 원래 보관액은 그대로이고, 이 결제의 돈은 들어왔다 바로 나갔다.
      expect(await balanceOf(s.collaborationId, 'ESCROW')).toBe(100000);
      expect(await balanceOf(s.collaborationId, 'FEE_REVENUE')).toBe(10000);
      expect(await balanceOf(s.collaborationId, 'STORE_REFUND')).toBe(110000);
      const keys = (await ledgerOf(s.collaborationId)).map(
        (l) => l.idempotencyKey,
      );
      expect(keys).toEqual(
        expect.arrayContaining([
          `payment:${late.id}`,
          `late-refund:${late.id}`,
        ]),
      );
      const refund = await prisma.refund.findFirstOrThrow();
      expect(refund).toMatchObject({
        amount: 110000,
        status: 'DONE',
        idempotencyKey: `late-refund:${late.id}`,
      });
      expect(pg.refunds).toEqual([
        expect.objectContaining({
          amount: 110000,
          pgTransactionId: late.pgTransactionId,
          idempotencyKey: `refund:${refund.id}`,
        }),
      ]);
      expect((await audits())[0]).toMatchObject({ command: 'refund-payment' });
      // 이미 환불한 결제는 다시 환불하지 않는다.
      expect(
        (await withWho('refund-payment', '--payment', late.id)).exitCode,
      ).toBe(1);
      expect(pg.refunds).toHaveLength(1);
    });

    it('refuses the payment that funded the collaboration and payments that are not approved', async () => {
      const s = await seed('COUNTING');
      const funding = await withWho('refund-payment', '--payment', s.paymentId);
      expect(funding.exitCode).toBe(1);
      expect(text(funding)).toContain('force-refund');
      const pending = await secondPayment(s.collaborationId, {
        status: 'PENDING',
        pgTransactionId: null,
        approvedAt: null,
      });
      expect(
        (await withWho('refund-payment', '--payment', pending.id)).exitCode,
      ).toBe(1);
      expect(await audits()).toHaveLength(0);
      expect(await prisma.refund.count()).toBe(0);
    });

    it('refunds an approved payment of a collaboration that already ended', async () => {
      const s = await seed('CANCELLED');
      await prisma.ledgerEntry.deleteMany();
      await prisma.payment.deleteMany();
      const late = await secondPayment(s.collaborationId);
      const r = await withWho('refund-payment', '--payment', late.id);
      expect(r.exitCode).toBe(0);
      expect(await balanceOf(s.collaborationId, 'STORE_REFUND')).toBe(110000);
      expect(await balanceOf(s.collaborationId, 'ESCROW')).toBe(0);
    });
  });

  describe('show', () => {
    it('prints stage, ledger balances and payments, payouts and refunds without account numbers or audit rows', async () => {
      const s = await seed('SETTLED');
      await registerAccount();
      const payout = await prisma.payout.create({
        data: {
          collaborationId: s.collaborationId,
          amount: 50000,
          status: 'FAILED',
          idempotencyKey: 'p1',
          scheduledFor: T0,
        },
      });
      const refund = await prisma.refund.create({
        data: {
          collaborationId: s.collaborationId,
          amount: 7,
          status: 'PENDING',
          idempotencyKey: 'r1',
        },
      });
      const r = await ops('show', '--collaboration', s.collaborationId);
      expect(r.exitCode).toBe(0);
      const out = text(r);
      expect(out).toContain('SETTLED');
      expect(out).toMatch(/ESCROW\s+100,000원/);
      expect(out).toMatch(/FEE_REVENUE\s+10,000원/);
      expect(out).toContain(`${s.paymentId} APPROVED`);
      expect(out).toContain('[보관을 시작시킨 결제]');
      expect(out).toContain(`${payout.id} FAILED 50,000원`);
      expect(out).toContain(`${refund.id} PENDING 7원`);
      expect(out).not.toContain('110123456789');
      expect(out).not.toContain('6789');
      expect(await audits()).toHaveLength(0);
      expect(
        (await ops('show', '--collaboration', randomUUID())).exitCode,
      ).toBe(1);
      // 읽기 전용이라 operator·reason을 받지 않는다.
      expect(
        (await ops('show', '--collaboration', s.collaborationId, ...WHO))
          .exitCode,
      ).toBe(1);
    });
    it('shows the counting unit, the tracking link without its full code, and the bound channel', async () => {
      const views = await seed('COUNTING');
      const viewsOut = text(
        await ops('show', '--collaboration', views.collaborationId),
      );
      expect(viewsOut).toContain('세는 단위: 조회수');
      expect(viewsOut).not.toContain('추적 링크');

      const blog = await seed('COUNTING');
      await prisma.collaboration.update({
        where: { id: blog.collaborationId },
        data: {
          terms: { format: 'BLOG', pieces: 1, fixedCash: 0 },
          trackingLinkFound: true,
        },
      });
      const noLink = text(
        await ops('show', '--collaboration', blog.collaborationId),
      );
      expect(noLink).toContain('세는 단위: 클릭');
      expect(noLink).toContain('추적 링크: 없음');
      const link = await prisma.trackingLink.create({
        data: {
          collaborationId: blog.collaborationId,
          code: 'Zq8xKfR2mP',
          destinationUrl: 'https://map.naver.com/p/entry/place/1',
        },
      });
      await prisma.trackingClick.createMany({
        data: [
          {
            trackingLinkId: link.id,
            day: new Date('2026-12-01'),
            fingerprint: 'a',
          },
          {
            trackingLinkId: link.id,
            day: new Date('2026-12-02'),
            fingerprint: 'b',
          },
        ],
      });
      const withLink = text(
        await ops('show', '--collaboration', blog.collaborationId),
      );
      expect(withLink).toContain(
        '추적 링크 Zq8x… / 누적 클릭 2 / 글에서 링크 찾음',
      );
      expect(withLink).not.toContain('Zq8xKfR2mP');
      // 30일 정리로 클릭 행이 지워진 뒤에도 스냅샷의 누적 값이 보인다.
      await prisma.viewSnapshot.create({
        data: {
          collaborationId: blog.collaborationId,
          dayIndex: 7,
          takenAt: T0,
          views: 5,
        },
      });
      await prisma.trackingClick.deleteMany({
        where: { trackingLinkId: link.id },
      });
      expect(
        text(await ops('show', '--collaboration', blog.collaborationId)),
      ).toContain('누적 클릭 5');
      expect(withLink).not.toContain('KfR2');

      const shorts = await seed('COUNTING');
      await prisma.collaboration.update({
        where: { id: shorts.collaborationId },
        data: { platform: 'YOUTUBE', postKey: 'abcdefghijk' },
      });
      expect(
        text(await ops('show', '--collaboration', shorts.collaborationId)),
      ).toContain('현재 묶인 유튜브 채널 없음');
      await prisma.creatorChannelBinding.create({
        data: { creatorId: USER_A, platform: 'YOUTUBE', externalId: 'UCmoca' },
      });
      expect(
        text(await ops('show', '--collaboration', shorts.collaborationId)),
      ).toContain('현재 묶인 유튜브 채널 UCmoca');
    });

    it('shows the delivery confirmation line in show', async () => {
      const none = await seed('COUNTING');
      expect(
        text(await ops('show', '--collaboration', none.collaborationId)),
      ).toContain('납품 확인: 없음');

      const pending = await seed('COUNTING', true);
      await addDelivery(pending.collaborationId, 'PENDING');
      expect(
        text(await ops('show', '--collaboration', pending.collaborationId)),
      ).toContain('납품 확인: PENDING / 기한 2026-12-03 12:00 KST / -');

      const disputed = await seedDisputed('voucher');
      expect(
        text(await ops('show', '--collaboration', disputed.collaborationId)),
      ).toContain('납품 확인: DISPUTED / 기한 2026-12-03 12:00 KST / -');
      await withWho(
        'resolve-delivery',
        '--collaboration',
        disputed.collaborationId,
        '--decision',
        'confirm',
      );
      const out = text(
        await ops('show', '--collaboration', disputed.collaborationId),
      );
      expect(out).toContain(
        '납품 확인: CONFIRMED / 기한 2026-12-03 12:00 KST / OPERATOR',
      );
      // 읽기 전용이라 운영 기록은 resolve-delivery 한 줄뿐이다.
      expect(await audits()).toHaveLength(1);
    });

    it('prints the settlement status, evidence source, capture and dispute reason', async () => {
      const s = await seed('COUNTING');
      await prisma.settlement.create({
        data: {
          collaborationId: s.collaborationId,
          finalViews: 10000,
          payoutAmount: 100000,
          refundAmount: 0,
          status: 'DISPUTED',
          evidenceSource: 'CAPTURE',
          settledAt: null,
          confirmDueAt: null,
        },
      });
      await prisma.viewEvidence.create({
        data: {
          collaborationId: s.collaborationId,
          filePath: `evidence/${USER_A}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`,
          statedViews: 10000,
          submittedById: USER_A,
        },
      });
      await prisma.settlementDispute.create({
        data: {
          collaborationId: s.collaborationId,
          raisedById: USER_A,
          reason: '캡처 조회수가 달라요',
        },
      });
      const out = text(await ops('show', '--collaboration', s.collaborationId));
      expect(out).toContain('DISPUTED');
      expect(out).toContain('자료 출처 CAPTURE');
      expect(out).toContain('조회수 캡처 1건');
      expect(out).toContain('조회수 10000');
      expect(out).toContain('운영자 확인 전');
      expect(out).toContain('이의 1건');
      expect(out).toContain('사유: 캡처 조회수가 달라요');
      expect(out).toContain('처리 전');
      // 비공개 파일의 경로는 출력하지 않는다.
      expect(out).not.toContain('evidence/');
    });
  });

  describe('resolve-report and show-conversation', () => {
    // 협업(seed)의 대화방과 메시지 셋(크리에이터 글, 사장님 글, 안내 줄)을 DB에 바로 만든다.
    async function seedRoom(s: Seeded) {
      const room = await prisma.conversation.create({
        data: {
          collaborationId: s.collaborationId,
          status: 'OPEN',
          lastSeq: 3,
          members: { create: [{ userId: USER_A }, { userId: s.ownerId }] },
        },
      });
      await prisma.message.createMany({
        data: [
          {
            conversationId: room.id,
            seq: 1,
            senderId: USER_A,
            clientId: randomUUID(),
            kind: 'TEXT',
            text: '촬영은 언제 하면 될까요?',
          },
          {
            conversationId: room.id,
            seq: 2,
            senderId: s.ownerId,
            clientId: randomUUID(),
            kind: 'TEXT',
            text: '다음 주 화요일이요.',
          },
          {
            conversationId: room.id,
            seq: 3,
            kind: 'SYSTEM',
            systemCode: 'TERMS_AGREED',
            systemParams: { version: 2 },
          },
        ],
      });
      return room;
    }
    const reportOf = (roomId: string) =>
      prisma.report.create({
        data: {
          reporterId: USER_A,
          targetKind: 'CONVERSATION',
          targetId: roomId,
          reason: 'ABUSE',
        },
      });

    it('marks a report resolved with the operator and leaves a halted collaboration alone', async () => {
      const s = await seed('COUNTING');
      const room = await seedRoom(s);
      await halted(s.collaborationId, 'REPORTED', 'COUNTING');
      const report = await reportOf(room.id);
      const r = await withWho('resolve-report', '--report', report.id);
      expect(r.exitCode).toBe(0);
      expect(text(r)).toContain('처리 완료');
      expect(
        await prisma.report.findUniqueOrThrow({ where: { id: report.id } }),
      ).toMatchObject({ resolvedAt: T0, resolvedBy: '김운영' });
      // 신고로 멈춘 협업은 확인한 뒤 resume으로 따로 푼다.
      expect((await collaborationOf(s.collaborationId)).stage).toBe('HALTED');
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'resolve-report',
        collaborationId: s.collaborationId,
        operator: '김운영',
        reason: '운영 확인 후 처리',
      });
      // 같은 신고를 다시 처리하면 거절되고 처리 시각도 기록도 그대로다.
      clock.set(new Date(T0.getTime() + DAY));
      expect(
        (await withWho('resolve-report', '--report', report.id)).exitCode,
      ).toBe(1);
      expect(
        (await prisma.report.findUniqueOrThrow({ where: { id: report.id } }))
          .resolvedAt,
      ).toEqual(T0);
      expect(await audits()).toHaveLength(1);
    });

    it('refuses to resolve an unknown report or one without operator and reason', async () => {
      expect(
        (await withWho('resolve-report', '--report', randomUUID())).exitCode,
      ).toBe(1);
      const s = await seed('COUNTING');
      const report = await reportOf((await seedRoom(s)).id);
      expect(
        (await ops('resolve-report', '--report', report.id, '--operator', 'x'))
          .exitCode,
      ).toBe(1);
      expect(
        (await prisma.report.findUniqueOrThrow({ where: { id: report.id } }))
          .resolvedAt,
      ).toBeNull();
      expect(await audits()).toHaveLength(0);
    });

    it('prints the latest messages in order and records that the conversation was read', async () => {
      const s = await seed('COUNTING');
      const room = await seedRoom(s);
      const r = await withWho('show-conversation', '--conversation', room.id);
      expect(r.exitCode).toBe(0);
      const lines = r.output;
      expect(lines[0]).toContain(room.id);
      expect(lines[0]).toContain(s.collaborationId);
      expect(lines[1]).toContain('#1');
      expect(lines[1]).toContain('[크리에이터] 촬영은 언제 하면 될까요?');
      expect(lines[2]).toContain('[맡긴 쪽] 다음 주 화요일이요.');
      // 안내 줄은 저장된 코드·값이 아니라 앱과 같은 문구다(Ruling A14).
      expect(lines[3]).toContain('[안내] 양쪽이 조건 버전 2를 확인했어요.');
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'show-conversation',
        collaborationId: s.collaborationId,
        operator: '김운영',
        reason: '운영 확인 후 처리',
        detail: { conversationId: room.id, limit: 50, messageCount: 3 },
      });
      // 읽을 때마다 한 줄씩 남는다.
      await withWho('show-conversation', '--conversation', room.id);
      expect(await audits()).toHaveLength(2);
    });

    it('prints an offer room without a collaboration in show-conversation', async () => {
      // 제안 단계의 오퍼 방: 협업 없이 오퍼만 있고, 두 사람은 참가자에서 읽는다.
      const ownerId = randomUUID();
      await prisma.user.createMany({
        data: [
          { id: ownerId, role: 'STORE' },
          { id: USER_A, role: 'CREATOR' },
        ],
      });
      const store = await prisma.store.create({
        data: {
          ownerId,
          status: 'PUBLISHED',
          onboardingStep: 'DONE',
          name: '한그릇 라멘',
          ...REGION,
          defaultFormat: 'REELS',
          publishedAt: T0,
        },
      });
      const offer = await createOffer(prisma, {
        storeId: store.id,
        creatorId: USER_A,
        status: 'SENT',
        voucherName: '식사권',
        voucherValue: 40000,
        voucherPeople: 2,
        expiresAt: new Date(T0.getTime() + 7 * DAY),
      });
      const room = await prisma.conversation.create({
        data: {
          offerId: offer.id,
          status: 'OPEN',
          lastSeq: 2,
          members: { create: [{ userId: ownerId }, { userId: USER_A }] },
        },
      });
      await prisma.message.createMany({
        data: [
          {
            conversationId: room.id,
            seq: 1,
            senderId: ownerId,
            clientId: randomUUID(),
            kind: 'TEXT',
            text: '조건 보시고 편하게 물어보세요.',
          },
          {
            conversationId: room.id,
            seq: 2,
            senderId: USER_A,
            clientId: randomUUID(),
            kind: 'TEXT',
            text: '촬영은 평일 저녁도 되나요?',
          },
        ],
      });
      const r = await withWho('show-conversation', '--conversation', room.id);
      expect(r.exitCode).toBe(0);
      expect(r.output[0]).toContain(room.id);
      expect(r.output[0]).toContain(`협업 없음(제안 중 · 오퍼 ${offer.id})`);
      expect(r.output[1]).toContain('[맡긴 쪽] 조건 보시고 편하게 물어보세요.');
      expect(r.output[2]).toContain('[크리에이터] 촬영은 평일 저녁도 되나요?');
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'show-conversation',
        collaborationId: null,
        detail: { conversationId: room.id, messageCount: 2 },
      });
    });

    it('prints the offer of an accepted store offer room next to its collaboration', async () => {
      const s = await seed('COUNTING');
      const room = await seedRoom(s);
      const { offerId } = await collaborationOf(s.collaborationId);
      await prisma.conversation.update({
        where: { id: room.id },
        data: { offerId },
      });
      const r = await withWho('show-conversation', '--conversation', room.id);
      expect(r.exitCode).toBe(0);
      expect(r.output[0]).toContain(
        `협업 ${s.collaborationId} · 오퍼 ${offerId}`,
      );
    });

    it('prints only the last messages when a limit is given', async () => {
      const s = await seed('COUNTING');
      const room = await seedRoom(s);
      const r = await withWho(
        'show-conversation',
        '--conversation',
        room.id,
        '--limit',
        '2',
      );
      expect(r.exitCode).toBe(0);
      expect(r.output).toHaveLength(3);
      expect(r.output[1]).toContain('#2');
      expect(r.output[2]).toContain('#3');
      expect((await audits())[0].detail).toMatchObject({
        limit: 2,
        messageCount: 2,
      });
    });

    it('refuses a missing room, a bad limit or a missing operator without reading or recording anything', async () => {
      const s = await seed('COUNTING');
      const room = await seedRoom(s);
      expect(
        (await withWho('show-conversation', '--conversation', randomUUID()))
          .exitCode,
      ).toBe(1);
      for (const limit of ['0', '201', '1.5']) {
        const r = await withWho(
          'show-conversation',
          '--conversation',
          room.id,
          '--limit',
          limit,
        );
        expect(r.exitCode).toBe(1);
        expect(r.output.join('\n')).not.toContain('촬영은');
      }
      const noReason = await ops(
        'show-conversation',
        '--conversation',
        room.id,
        '--operator',
        '김운영',
      );
      expect(noReason.exitCode).toBe(1);
      expect(noReason.output.join('\n')).not.toContain('촬영은');
      expect(await audits()).toHaveLength(0);
    });
  });

  describe('place-link commands', () => {
    async function seedStore(): Promise<string> {
      const ownerId = randomUUID();
      await prisma.user.create({ data: { id: ownerId, role: 'STORE' } });
      const store = await prisma.store.create({
        data: {
          ownerId,
          status: 'PUBLISHED',
          onboardingStep: 'DONE',
          name: '하루 한 컵',
          ...REGION,
          publishedAt: T0,
        },
      });
      return store.id;
    }
    const linkOf = (
      storeId: string,
      source: 'NAVER_PLACE',
      externalId: string,
    ) =>
      prisma.storePlaceLink.findUnique({
        where: {
          storeId_source_externalId: { storeId, source, externalId },
        },
      });

    it('revokes a linked row and writes one audit row with the link id only', async () => {
      const storeId = await seedStore();
      const link = await prisma.storePlaceLink.create({
        data: {
          storeId,
          source: 'NAVER_PLACE',
          externalId: '5001',
          method: 'SCORE_AUTO',
          status: 'LINKED',
          score: 90,
        },
      });

      const r = await withWho('place-link-revoke', '--link', link.id);

      expect(r.exitCode).toBe(0);
      expect((await linkOf(storeId, 'NAVER_PLACE', '5001'))?.status).toBe(
        'REVOKED',
      );
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'place-link-revoke',
        collaborationId: null,
        operator: '김운영',
        detail: { linkId: link.id },
      });
    });

    it('refuses to revoke a rejected row or an unknown id and writes no audit row', async () => {
      const storeId = await seedStore();
      const rejected = await prisma.storePlaceLink.create({
        data: {
          storeId,
          source: 'NAVER_PLACE',
          externalId: '5002',
          method: 'CONFIRM_CARD',
          status: 'REJECTED',
        },
      });

      const wrongState = await withWho(
        'place-link-revoke',
        '--link',
        rejected.id,
      );
      const missing = await withWho(
        'place-link-revoke',
        '--link',
        randomUUID(),
      );

      expect(wrongState.exitCode).toBe(1);
      expect(missing.exitCode).toBe(1);
      expect(text(missing)).toContain('연결을 찾을 수 없어요.');
      expect((await linkOf(storeId, 'NAVER_PLACE', '5002'))?.status).toBe(
        'REJECTED',
      );
      expect(await audits()).toHaveLength(0);
    });

    it('links a place as an operator, revives a rejected row and audits without the external id', async () => {
      const storeId = await seedStore();
      await prisma.storePlaceLink.create({
        data: {
          storeId,
          source: 'NAVER_PLACE',
          externalId: '5003',
          method: 'CONFIRM_CARD',
          status: 'REJECTED',
          score: 60,
        },
      });

      const fresh = await withWho(
        'place-link-link',
        '--store',
        storeId,
        '--source',
        'NAVER_PLACE',
        '--external',
        '5004',
      );
      const revived = await withWho(
        'place-link-link',
        '--store',
        storeId,
        '--source',
        'NAVER_PLACE',
        '--external',
        '5003',
      );

      expect(fresh.exitCode).toBe(0);
      expect(revived.exitCode).toBe(0);
      expect(await linkOf(storeId, 'NAVER_PLACE', '5004')).toMatchObject({
        method: 'OPERATOR',
        status: 'LINKED',
        score: null,
        confirmedBy: null,
      });
      expect(await linkOf(storeId, 'NAVER_PLACE', '5003')).toMatchObject({
        method: 'OPERATOR',
        status: 'LINKED',
        score: null,
      });
      expect(await prisma.storePlaceLink.count({ where: { storeId } })).toBe(2);
      const rows = await audits();
      expect(rows.map((a) => a.command)).toEqual([
        'place-link-link',
        'place-link-link',
      ]);
      expect(rows[0].detail).toEqual({ storeId, source: 'NAVER_PLACE' });
    });

    it('refuses to link a place already linked to another store or to a missing store', async () => {
      const storeId = await seedStore();
      const otherId = await seedStore();
      await prisma.storePlaceLink.create({
        data: {
          storeId: otherId,
          source: 'NAVER_PLACE',
          externalId: '5005',
          method: 'SCORE_AUTO',
          status: 'LINKED',
        },
      });

      const taken = await withWho(
        'place-link-link',
        '--store',
        storeId,
        '--source',
        'NAVER_PLACE',
        '--external',
        '5005',
      );
      const noStore = await withWho(
        'place-link-link',
        '--store',
        randomUUID(),
        '--source',
        'NAVER_PLACE',
        '--external',
        '5006',
      );
      const noWho = await ops(
        'place-link-link',
        '--store',
        storeId,
        '--source',
        'NAVER_PLACE',
        '--external',
        '5007',
      );

      expect(taken.exitCode).toBe(1);
      expect(text(taken)).toContain('다른 가게에 이미 연결된 곳이에요.');
      expect(noStore.exitCode).toBe(1);
      expect(text(noStore)).toContain('가게를 찾을 수 없어요.');
      expect(noWho.exitCode).toBe(1);
      expect(await prisma.storePlaceLink.count({ where: { storeId } })).toBe(0);
      expect(await audits()).toHaveLength(0);
    });
  });

  describe('unbind-channel', () => {
    async function seedBound(): Promise<string> {
      const userId = randomUUID();
      await prisma.user.create({ data: { id: userId, role: 'CREATOR' } });
      await prisma.creatorChannelBinding.create({
        data: { creatorId: userId, platform: 'YOUTUBE', externalId: 'UCmoca' },
      });
      return userId;
    }
    const liveBindings = (creatorId: string) =>
      prisma.creatorChannelBinding.count({
        where: { creatorId, deletedAt: null },
      });

    it('unbinds the channel so another creator can bind it, and writes an audit row without the channel id', async () => {
      const userId = await seedBound();
      const r = await withWho(
        'unbind-channel',
        '--creator',
        userId,
        '--platform',
        'YOUTUBE',
      );
      expect(r.exitCode).toBe(0);
      expect(text(r)).toContain('채널 묶기를 풀었어요');
      expect(await liveBindings(userId)).toBe(0);
      // 행은 남고(soft delete) 같은 채널을 다른 사람이 바로 묶을 수 있다.
      expect(
        await prisma.creatorChannelBinding.count({
          where: { creatorId: userId },
        }),
      ).toBe(1);
      const other = randomUUID();
      await prisma.user.create({ data: { id: other, role: 'CREATOR' } });
      await prisma.creatorChannelBinding.create({
        data: { creatorId: other, platform: 'YOUTUBE', externalId: 'UCmoca' },
      });
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'unbind-channel',
        collaborationId: null,
        operator: '김운영',
        detail: { creatorId: userId, platform: 'YOUTUBE', unbound: true },
      });
      expect(JSON.stringify(rows[0].detail)).not.toContain('UCmoca');
    });

    it('answers calmly when nothing is bound, and refuses without operator and reason', async () => {
      const userId = randomUUID();
      await prisma.user.create({ data: { id: userId, role: 'CREATOR' } });
      const none = await withWho(
        'unbind-channel',
        '--creator',
        userId,
        '--platform',
        'YOUTUBE',
      );
      expect(none.exitCode).toBe(0);
      expect(text(none)).toContain('묶인 채널이 없어요');
      expect((await audits())[0].detail).toMatchObject({ unbound: false });
      const noWho = await ops(
        'unbind-channel',
        '--creator',
        userId,
        '--platform',
        'YOUTUBE',
      );
      expect(noWho.exitCode).toBe(1);
      expect(await audits()).toHaveLength(1);
    });
  });

  describe('clear-creator-text', () => {
    async function seedCreatorText(): Promise<string> {
      const userId = randomUUID();
      await prisma.user.create({ data: { id: userId, role: 'CREATOR' } });
      await prisma.creatorProfile.create({
        data: {
          userId,
          displayName: '모카',
          ...REGION,
          bio: '성수동 맛집을 찍어요.',
          naverBlogId: 'moca_blog',
        },
      });
      return userId;
    }
    const profileOf = (userId: string) =>
      prisma.creatorProfile.findUniqueOrThrow({ where: { userId } });

    it('clears only the bio and writes an audit row without the cleared text', async () => {
      const userId = await seedCreatorText();

      const r = await withWho(
        'clear-creator-text',
        '--user',
        userId,
        '--field',
        'bio',
      );

      expect(r.exitCode).toBe(0);
      expect(text(r)).toContain('소개');
      expect(await profileOf(userId)).toMatchObject({
        bio: null,
        naverBlogId: 'moca_blog',
        displayName: '모카',
      });
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'clear-creator-text',
        collaborationId: null,
        operator: '김운영',
        detail: { userId, field: 'bio', hadValue: true },
      });
      expect(JSON.stringify(rows[0].detail)).not.toContain('맛집');
    });

    it('clears only the blog id', async () => {
      const userId = await seedCreatorText();

      const r = await withWho(
        'clear-creator-text',
        '--user',
        userId,
        '--field',
        'blog',
      );

      expect(r.exitCode).toBe(0);
      expect(await profileOf(userId)).toMatchObject({
        bio: '성수동 맛집을 찍어요.',
        naverBlogId: null,
      });
      expect((await audits())[0].detail).toMatchObject({ field: 'blog' });
    });

    it('refuses without operator and reason, for an unknown field and for a missing profile', async () => {
      const userId = await seedCreatorText();

      const noWho = await ops(
        'clear-creator-text',
        '--user',
        userId,
        '--field',
        'bio',
      );
      const badField = await withWho(
        'clear-creator-text',
        '--user',
        userId,
        '--field',
        'photo',
      );
      const missing = await withWho(
        'clear-creator-text',
        '--user',
        randomUUID(),
        '--field',
        'bio',
      );

      expect(noWho.exitCode).toBe(1);
      expect(badField.exitCode).toBe(1);
      expect(missing.exitCode).toBe(1);
      expect(text(missing)).toContain('프로필');
      expect(await profileOf(userId)).toMatchObject({
        bio: '성수동 맛집을 찍어요.',
        naverBlogId: 'moca_blog',
      });
      expect(await audits()).toHaveLength(0);
    });
  });

  describe('suspend-user and unsuspend-user', () => {
    const me = () => request(httpOf(app)).get('/me').set(auth);
    const userOf = (id: string) =>
      prisma.user.findUniqueOrThrow({ where: { id } });

    it('blocks the suspended user on every path but sign-out and withdrawal, and lifts it again', async () => {
      const s = await seed('COUNTING');
      await me().expect(200);

      const r = await withWho('suspend-user', '--user', USER_A);

      expect(r.exitCode).toBe(0);
      const suspended = await userOf(USER_A);
      expect(suspended.suspendedAt).toEqual(T0);
      const blocked = await me().expect(403);
      expect(blocked.body).toMatchObject({
        error: {
          code: 'FORBIDDEN',
          details: { reason: 'ACCOUNT_SUSPENDED' },
        },
      });
      await request(httpOf(app)).get('/offers/received').set(auth).expect(403);
      // 로그아웃(푸시 기기 등록 해제)과 회원 탈퇴 요청은 열려 있다.
      await request(httpOf(app))
        .delete('/devices/never-registered')
        .set(auth)
        .expect(204);
      // 다른 사용자는 영향이 없다.
      await request(httpOf(app))
        .get('/me')
        .set({ Authorization: 'Bearer user-b' })
        .expect(200);

      const lifted = await withWho('unsuspend-user', '--user', USER_A);

      expect(lifted.exitCode).toBe(0);
      expect((await userOf(USER_A)).suspendedAt).toBeNull();
      await me().expect(200);
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
      });
    });

    it('leaves the collaboration, the ledger and the queued jobs exactly as they were', async () => {
      const s = await seed('COUNTING');
      const stageBefore = await collaborationOf(s.collaborationId);
      const ledgerBefore = await ledgerOf(s.collaborationId);
      const jobsBefore = jobKeys();

      // 크리에이터와 광고주(가게 사장님) 모두를 정지한다.
      expect((await withWho('suspend-user', '--user', USER_A)).exitCode).toBe(
        0,
      );
      expect(
        (await withWho('suspend-user', '--user', s.ownerId)).exitCode,
      ).toBe(0);

      expect(await collaborationOf(s.collaborationId)).toEqual(stageBefore);
      expect(await ledgerOf(s.collaborationId)).toEqual(ledgerBefore);
      expect(jobKeys()).toEqual(jobsBefore);
      expect(push.sent).toHaveLength(0);
    });

    it('is idempotent and writes an audit row with the reason each time', async () => {
      await seed('COUNTING');
      await withWho('suspend-user', '--user', USER_A);
      clock.advance(60_000);
      const again = await withWho('suspend-user', '--user', USER_A);

      expect(again.exitCode).toBe(0);
      expect(text(again)).toContain('이미 이용이 정지돼 있어요');
      expect((await userOf(USER_A)).suspendedAt).toEqual(T0);
      const rows = await audits();
      expect(rows.map((r) => [r.command, r.reason, r.detail])).toEqual([
        [
          'suspend-user',
          '운영 확인 후 처리',
          { userId: USER_A, changed: true },
        ],
        [
          'suspend-user',
          '운영 확인 후 처리',
          { userId: USER_A, changed: false },
        ],
      ]);
    });

    it('refuses a withdrawn user, an unknown user and a call without operator and reason', async () => {
      const gone = randomUUID();
      await prisma.user.create({
        data: { id: gone, role: 'CREATOR', deletedAt: T0 },
      });

      const withdrawn = await withWho('suspend-user', '--user', gone);
      const unknown = await withWho('suspend-user', '--user', randomUUID());
      const noWho = await ops('suspend-user', '--user', randomUUID());

      expect(withdrawn.exitCode).toBe(1);
      expect(unknown.exitCode).toBe(1);
      expect(noWho.exitCode).toBe(1);
      expect((await userOf(gone)).suspendedAt).toBeNull();
      expect(await audits()).toHaveLength(0);
    });

    it('keeps a suspended user out of the cards, the store list and new offers', async () => {
      const s = await seed('COUNTING');
      const creators = app.get(CreatorsRepository);
      const stores = app.get(StoresRepository);
      expect((await creators.listForCards()).map((c) => c.userId)).toContain(
        USER_A,
      );
      expect(await creators.findReachableByUserId(USER_A)).not.toBeNull();
      expect((await stores.listPublished(randomUUID())).length).toBe(1);

      await withWho('suspend-user', '--user', USER_A);
      await withWho('suspend-user', '--user', s.ownerId);

      expect(
        (await creators.listForCards()).map((c) => c.userId),
      ).not.toContain(USER_A);
      expect(await creators.findReachableByUserId(USER_A)).toBeNull();
      // 이미 있는 행을 읽는 길(상대 화면의 프로필)은 그대로다.
      expect(await creators.findActiveByUserId(USER_A)).not.toBeNull();
      expect(await stores.listPublished(randomUUID())).toEqual([]);
      // 새 지원·제안이 만들어지는 길은 정지된 사장님의 가게를 없는 가게로 본다. 이미 있는 오퍼 카드는 그대로 읽힌다.
      const storesService = app.get(StoresService);
      const store = await prisma.store.findFirstOrThrow({
        where: { ownerId: s.ownerId },
      });
      expect(await storesService.isReachable(store.id)).toBe(false);
      await expect(storesService.requirePublished(store.id)).rejects.toThrow(
        '가게를 찾을 수 없어요.',
      );
      expect(await storesService.getOfferCard(store.id)).not.toBeNull();

      await withWho('unsuspend-user', '--user', USER_A);
      await withWho('unsuspend-user', '--user', s.ownerId);
      expect((await creators.listForCards()).map((c) => c.userId)).toContain(
        USER_A,
      );
      expect((await stores.listPublished(randomUUID())).length).toBe(1);
      expect(await storesService.isReachable(store.id)).toBe(true);
    });

    it('suspends the user a user report points at, from the report id alone', async () => {
      await seed('COUNTING');
      const reporter = randomUUID();
      await prisma.user.create({ data: { id: reporter, role: 'STORE' } });
      const report = await prisma.report.create({
        data: {
          reporterId: reporter,
          targetKind: 'USER',
          targetId: USER_A,
          reason: 'ABUSE',
        },
      });
      const roomReport = await prisma.report.create({
        data: {
          reporterId: reporter,
          targetKind: 'CONVERSATION',
          targetId: randomUUID(),
          reason: 'ABUSE',
        },
      });

      const wrongKind = await withWho(
        'suspend-reported-user',
        '--report',
        roomReport.id,
      );
      expect(wrongKind.exitCode).toBe(1);
      expect((await userOf(USER_A)).suspendedAt).toBeNull();

      const r = await withWho('suspend-reported-user', '--report', report.id);

      expect(r.exitCode).toBe(0);
      expect((await userOf(USER_A)).suspendedAt).toEqual(T0);
      await me().expect(403);
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'suspend-user',
        detail: { userId: USER_A, changed: true, reportId: report.id },
      });
      // 신고를 처리 완료로 표시하지는 않는다.
      expect(
        (await prisma.report.findUniqueOrThrow({ where: { id: report.id } }))
          .resolvedAt,
      ).toBeNull();
    });
  });

  describe('ledger check', () => {
    it('rolls every change back when the closing ledger check fails', async () => {
      const s = await seed('COUNTING');
      jest
        .spyOn(app.get(LedgerService), 'assertCollaborationBalanced')
        .mockRejectedValueOnce(new Error('장부 오류: 가짜 불일치'));
      await expect(
        withWho('force-refund', '--collaboration', s.collaborationId),
      ).rejects.toThrow('가짜 불일치');
      expect(await collaborationOf(s.collaborationId)).toMatchObject({
        stage: 'COUNTING',
      });
      expect(await ledgerOf(s.collaborationId)).toHaveLength(2);
      expect(await prisma.refund.count()).toBe(0);
      expect(await audits()).toHaveLength(0);
      expect(pg.refunds).toHaveLength(0);
    });

    it('checks every collaboration and reports the ones that do not balance', async () => {
      const a = await seed('COUNTING');
      const b = await seed('COUNTING');
      const ledger = app.get(LedgerService);
      await expect(ledger.checkAll()).resolves.toEqual({
        checked: 2,
        failures: [],
      });
      // 운영자가 DB를 직접 고쳐 없는 돈을 내보낸 것처럼 에스크로 밖으로 줄을 하나 더하면 그 협업만 어긋난다.
      await prisma.ledgerEntry.create({
        data: {
          collaborationId: b.collaborationId,
          batchId: randomUUID(),
          debitAccount: 'ESCROW',
          creditAccount: 'STORE_REFUND',
          amount: 200000,
          reason: 'HAND_EDIT',
          idempotencyKey: 'hand-edit',
        },
      });
      const result = await ledger.checkAll();
      expect(result.checked).toBe(2);
      expect(result.failures).toHaveLength(1);
      expect(result.failures[0].collaborationId).toBe(b.collaborationId);
      expect(result.failures[0].collaborationId).not.toBe(a.collaborationId);
      // 이 시나리오의 afterEach 검산이 통과하도록 되돌린다.
      await prisma.ledgerEntry.deleteMany({
        where: { collaborationId: b.collaborationId },
      });
    });
  });

  describe('operator accounts', () => {
    const setupCodeOf = (r: { output: string[] }) =>
      /설정 코드: ([A-Z2-9]{24})/.exec(text(r))?.[1];

    it('creates an operator with only the setup code hash and audits it in the same run', async () => {
      const r = await withWho(
        'operator-add',
        '--login',
        'kim.ops',
        '--name',
        '김운영',
        '--role',
        'OPERATOR',
      );

      expect(r.exitCode).toBe(0);
      const code = setupCodeOf(r);
      expect(code).toBeDefined();
      const row = await prisma.operator.findUniqueOrThrow({
        where: { login: 'kim.ops' },
      });
      expect(row).toMatchObject({
        displayName: '김운영',
        role: 'OPERATOR',
        passwordHash: null,
        setupTokenHash: sha256Hex(code!),
        setupExpiresAt: new Date(T0.getTime() + DAY),
      });
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'operator-add',
        collaborationId: null,
        operatorId: null,
        detail: { login: 'kim.ops', role: 'OPERATOR' },
      });
      expect(JSON.stringify(rows)).not.toContain(code!);

      const dup = await withWho(
        'operator-add',
        '--login',
        'kim.ops',
        '--name',
        '다른 사람',
        '--role',
        'ADMIN',
      );
      expect(dup.exitCode).toBe(1);
      expect(text(dup)).toContain('이미');
      expect(await audits()).toHaveLength(1);
    });

    it('disables and resets an operator, ending their sessions', async () => {
      await withWho(
        'operator-add',
        '--login',
        'kim.ops',
        '--name',
        '김운영',
        '--role',
        'ADMIN',
      );
      const op = await prisma.operator.findUniqueOrThrow({
        where: { login: 'kim.ops' },
      });
      const session = (tokenHash: string) =>
        prisma.operatorSession.create({
          data: {
            operatorId: op.id,
            tokenHash,
            ip: '127.0.0.1',
            createdAt: T0,
            lastSeenAt: T0,
            expiresAt: new Date(T0.getTime() + DAY),
          },
        });
      await session('a'.repeat(64));
      await prisma.operator.update({
        where: { id: op.id },
        data: { passwordHash: 'scrypt$x', totpSecretSealed: 'sealed' },
      });

      const reset = await withWho('operator-reset', '--login', 'kim.ops');
      expect(reset.exitCode).toBe(0);
      const code = setupCodeOf(reset);
      expect(
        await prisma.operator.findUniqueOrThrow({ where: { id: op.id } }),
      ).toMatchObject({
        passwordHash: null,
        totpSecretSealed: null,
        setupTokenHash: sha256Hex(code!),
      });

      await session('b'.repeat(64));
      const off = await withWho('operator-disable', '--login', 'kim.ops');
      expect(off.exitCode).toBe(0);
      expect(
        await prisma.operator.findUniqueOrThrow({ where: { id: op.id } }),
      ).toMatchObject({ disabledAt: T0, setupTokenHash: null });
      expect(
        await prisma.operatorSession.count({
          where: { operatorId: op.id, revokedAt: null },
        }),
      ).toBe(0);
      expect((await audits()).map((a) => a.command)).toEqual([
        'operator-add',
        'operator-reset',
        'operator-disable',
      ]);
      expect(
        (await withWho('operator-disable', '--login', 'nobody')).exitCode,
      ).toBe(1);
    });
  });
  // 신고로 숨겨진 대표 게시물을 다루는 명령(unhide-content, delete-content, resolve-content-reports).
  describe('featured post content commands', () => {
    let storage: FakeStoragePort;
    const creatorId = '55555555-5555-4555-8555-555555555551';
    const files = (position: number) => ({
      mediaPath: `featured-posts/${creatorId}/${position}.jpg`,
      thumbnailPath: `featured-posts/${creatorId}/${position}-poster.jpg`,
      videoPath: `featured-videos/${creatorId}/${position}.mp4`,
    });

    beforeAll(() => {
      storage = app.get<FakeStoragePort>(StoragePort);
    });
    beforeEach(() => {
      storage.removed.length = 0;
    });

    // 크리에이터와 대표 게시물 셋(1번은 영상). hiddenFirst면 1번이 숨겨져 있다.
    async function seedPosts(hiddenFirst: boolean) {
      await prisma.user.create({ data: { id: creatorId, role: 'CREATOR' } });
      const ids: string[] = [];
      for (const position of [1, 2, 3]) {
        const row = await prisma.featuredPost.create({
          data: {
            creatorId,
            position,
            source: 'GALLERY',
            kind: position === 1 ? 'VIDEO' : 'PHOTO',
            ...(position === 1
              ? files(1)
              : { mediaPath: files(position).mediaPath }),
            durationSec: position === 1 ? 12 : null,
            caption: `게시물 ${position}`,
            hiddenAt: hiddenFirst && position === 1 ? T0 : null,
          },
        });
        ids.push(row.id);
      }
      return ids;
    }
    // 서로 다른 광고주의 신고. resolved면 이미 처리 완료한 신고다.
    async function seedReports(postId: string, open: number, resolved = 0) {
      for (let i = 0; i < open + resolved; i += 1) {
        const reporterId = randomUUID();
        await prisma.user.create({ data: { id: reporterId, role: 'STORE' } });
        await prisma.report.create({
          data: {
            reporterId,
            targetKind: 'FEATURED_POST',
            targetId: postId,
            reason: 'COPYRIGHT',
            detail: '내 사진이에요',
            ...(i >= open
              ? {
                  resolvedAt: new Date('2026-11-30T00:00:00Z'),
                  resolvedBy: '이전',
                }
              : {}),
          },
        });
      }
    }
    const reportsOf = (postId: string) =>
      prisma.report.findMany({
        where: { targetId: postId },
        orderBy: { createdAt: 'asc' },
      });
    const postOf = (id: string) =>
      prisma.featuredPost.findUniqueOrThrow({ where: { id } });

    it('unhides a post and resolves its open reports with an audit row', async () => {
      const [first] = await seedPosts(true);
      await seedReports(first, 3, 1);

      const r = await withWho('unhide-content', '--post', first);

      expect(r.exitCode).toBe(0);
      expect(text(r)).toContain('숨김을 풀');
      expect((await postOf(first)).hiddenAt).toBeNull();
      const reports = await reportsOf(first);
      expect(reports.filter((x) => x.resolvedBy === '김운영')).toHaveLength(3);
      expect(
        reports
          .filter((x) => x.resolvedBy === '김운영')
          .every((x) => +x.resolvedAt! === +T0),
      ).toBe(true);
      // 먼저 처리한 신고는 그대로다.
      expect(reports.filter((x) => x.resolvedBy === '이전')).toHaveLength(1);
      expect(await audits()).toEqual([
        expect.objectContaining({
          command: 'unhide-content',
          collaborationId: null,
          operator: '김운영',
          reason: '운영 확인 후 처리',
          detail: {
            targetKind: 'FEATURED_POST',
            targetId: first,
            creatorId,
            resolvedReports: 3,
          },
        }),
      ]);
      // 숨겨져 있지 않은 게시물은 다시 풀 수 없다: 기록도 늘지 않는다.
      expect((await withWho('unhide-content', '--post', first)).exitCode).toBe(
        1,
      );
      expect(await audits()).toHaveLength(1);
    });

    it('deletes a post, closes the position gap and removes its files with an audit row', async () => {
      const [first, second, third] = await seedPosts(true);
      await seedReports(first, 3);

      const r = await withWho('delete-content', '--post', first);

      expect(r.exitCode).toBe(0);
      expect(text(r)).toContain('지웠어요');
      expect(+(await postOf(first)).deletedAt!).toBe(+T0);
      const live = await prisma.featuredPost.findMany({
        where: { creatorId, deletedAt: null },
        orderBy: { position: 'asc' },
      });
      expect(live.map((x) => [x.id, x.position])).toEqual([
        [second, 1],
        [third, 2],
      ]);
      // 사진·첫 화면 그림은 photos, 영상은 portfolio에서 지운다.
      expect(storage.removed).toEqual([
        {
          bucket: 'photos',
          paths: [files(1).mediaPath, files(1).thumbnailPath],
        },
        { bucket: 'portfolio', paths: [files(1).videoPath] },
      ]);
      expect(
        (await reportsOf(first)).every((x) => x.resolvedBy === '김운영'),
      ).toBe(true);
      expect(await audits()).toEqual([
        expect.objectContaining({
          command: 'delete-content',
          collaborationId: null,
          operator: '김운영',
          detail: {
            targetKind: 'FEATURED_POST',
            targetId: first,
            creatorId,
            resolvedReports: 3,
            removedFiles: 3,
          },
        }),
      ]);
      // 이미 지운 게시물은 거절된다.
      expect((await withWho('delete-content', '--post', first)).exitCode).toBe(
        1,
      );
      expect(await audits()).toHaveLength(1);
    });

    it('still deletes the post when removing its files fails', async () => {
      const [first] = await seedPosts(false);
      jest
        .spyOn(storage, 'remove')
        .mockRejectedValue(new Error('storage down'));

      const r = await withWho('delete-content', '--post', first);

      expect(r.exitCode).toBe(0);
      expect(text(r)).toContain('파일을 지우지 못했어요');
      expect((await postOf(first)).deletedAt).not.toBeNull();
      expect(await audits()).toHaveLength(1);
    });

    it('resolves open reports without hiding', async () => {
      const [first, second] = await seedPosts(true);
      await seedReports(first, 2);
      await seedReports(second, 2);

      const r = await withWho('resolve-content-reports', '--post', second);

      expect(r.exitCode).toBe(0);
      expect(
        (await reportsOf(second)).every((x) => x.resolvedBy === '김운영'),
      ).toBe(true);
      // 그 게시물은 숨겨지지도 지워지지도 않고, 다른 게시물의 신고와 숨김은 그대로다.
      expect(await postOf(second)).toMatchObject({
        hiddenAt: null,
        deletedAt: null,
      });
      expect((await reportsOf(first)).every((x) => x.resolvedAt === null)).toBe(
        true,
      );
      expect((await postOf(first)).hiddenAt).not.toBeNull();
      expect(await audits()).toEqual([
        expect.objectContaining({
          command: 'resolve-content-reports',
          detail: {
            targetKind: 'FEATURED_POST',
            targetId: second,
            creatorId,
            resolvedReports: 2,
          },
        }),
      ]);
      // 열린 신고가 없으면 거절된다.
      expect(
        (await withWho('resolve-content-reports', '--post', second)).exitCode,
      ).toBe(1);
      // 숨겨진 게시물의 신고만 닫아도 숨김은 풀리지 않는다.
      expect(
        (await withWho('resolve-content-reports', '--post', first)).exitCode,
      ).toBe(0);
      expect((await postOf(first)).hiddenAt).not.toBeNull();
    });

    it('refuses unknown posts and missing operator or reason before touching anything', async () => {
      const [first] = await seedPosts(true);
      await seedReports(first, 1);
      for (const name of [
        'unhide-content',
        'delete-content',
        'resolve-content-reports',
      ]) {
        expect((await withWho(name, '--post', randomUUID())).exitCode).toBe(1);
        expect(
          (await ops(name, '--post', first, '--operator', 'x')).exitCode,
        ).toBe(1);
        expect((await ops(name, '--post', 'not-a-uuid', ...WHO)).exitCode).toBe(
          1,
        );
      }
      expect((await postOf(first)).hiddenAt).not.toBeNull();
      expect((await reportsOf(first))[0].resolvedAt).toBeNull();
      expect(await audits()).toHaveLength(0);
    });
  });
  describe('resume-deletion', () => {
    const requestedBy = async (status: 'BLOCKED' | 'DONE' | 'REQUESTED') => {
      const userId = randomUUID();
      const now = clock.now();
      await prisma.user.create({ data: { id: userId, deletedAt: now } });
      await prisma.accountDeletion.create({
        data: {
          userId,
          status,
          requestedAt: now,
          lastErrorCode: status === 'BLOCKED' ? 'BLOCKED:MONEY_HELD' : null,
        },
      });
      return userId;
    };

    it('reopens a blocked deletion, schedules the job again and records the audit', async () => {
      const userId = await requestedBy('BLOCKED');
      const res = await withWho('resume-deletion', '--user', userId);
      expect(res.exitCode).toBe(0);
      const row = await prisma.accountDeletion.findUniqueOrThrow({
        where: { userId },
      });
      expect(row).toMatchObject({ status: 'REQUESTED', lastErrorCode: null });
      expect(jobKeys()).toContain(`account-deletion:${userId}`);
      const [audit] = await audits();
      expect(audit).toMatchObject({
        command: 'resume-deletion',
        operator: '김운영',
      });
      expect(audit.detail).toEqual({ userId, previousStatus: 'BLOCKED' });
    });

    it('schedules the job again for a deletion that ran out of retries without changing its status', async () => {
      const userId = await requestedBy('REQUESTED');
      expect(
        (await withWho('resume-deletion', '--user', userId)).exitCode,
      ).toBe(0);
      expect(
        (await prisma.accountDeletion.findUniqueOrThrow({ where: { userId } }))
          .status,
      ).toBe('REQUESTED');
      expect(jobKeys()).toContain(`account-deletion:${userId}`);
    });

    it('refuses a finished deletion, an unknown user and a missing operator or reason', async () => {
      const done = await requestedBy('DONE');
      expect((await withWho('resume-deletion', '--user', done)).exitCode).toBe(
        1,
      );
      expect(
        (await withWho('resume-deletion', '--user', randomUUID())).exitCode,
      ).toBe(1);
      expect(
        (await ops('resume-deletion', '--user', done, '--operator', 'x'))
          .exitCode,
      ).toBe(1);
      expect(await audits()).toHaveLength(0);
      expect(jobKeys()).not.toContain(`account-deletion:${done}`);
    });
  });
});
