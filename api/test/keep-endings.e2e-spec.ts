import { randomUUID } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import {
  CollaborationStage,
  ContentFormat,
  PrismaClient,
} from '@prisma/client';
import request from 'supertest';
import { scheduleSubmissionDeadlineJobs } from '../src/collaborations/collaboration-jobs';
import { Clock } from '../src/common/clock';
import { CollaborationEndingsService } from '../src/keep/collaboration-endings.service';
import { KeepRepository } from '../src/keep/keep.repository';
import { LedgerService } from '../src/ledger/ledger.service';
import { OperatorAlertPort } from '../src/integrations/operator-alert/operator-alert.port';
import { JobScheduler } from '../src/jobs/job-scheduler';
import { OpsRunner } from '../src/ops/ops.runner';
import { SettlementsService } from '../src/settlements/settlements.service';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { createOffer } from './helpers/create-offer';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { OTHER, USER_A } from './support/fake-token-verifier';

jest.setTimeout(90000);

// 협업이 끝나는 모든 길이 양쪽 보관함 줄을 규칙대로 한 번만 만드는지 확인한다.
// 브랜드 계약 시험: user-a는 브랜드, user-b는 크리에이터. 가게 협업 시험: user-a는 크리에이터, user-b는 사장님이다.
const authA = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
const CAMPAIGN = {
  headline: '나만의 아침 루틴 속 작은 포인트',
  fee: 350000,
  budget: 1000000,
  productProvided: true,
  format: 'REELS',
  startFrom: '2026-11-20',
  trialDays: 'D7',
  mustInclude: ['제품 로고가 보이게'],
  notRequired: ['FACE'],
};
const PRINCIPLES = {
  fields: ['ACCESSORY'],
  blockedIndustries: [] as string[],
  faceOk: true,
  scriptOk: true,
  honestReview: true,
  feeBand: 'W300K',
  trialDays: 'ANY',
};
const PERFORMANCE = { ratePer1000: 2000, cap: 60000 };
const REEL = 'https://www.instagram.com/reel/Cabc123xyz/';
// 가짜 조회수는 주소의 views 값을 그대로 읽는다(12,500회 × 1,000회당 2,000원 = 25,000원).
const REEL_12500 = `${REEL}?views=12500`;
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

  const setRole = (auth: Record<string, string>, role: string) =>
    request(server).patch('/me/role').set(auth).send({ role }).expect(200);
  const decide = (auth: Record<string, string>, body: object) =>
    request(server).put('/discovery/decisions').set(auth).send(body);
  const confirm = (auth: Record<string, string>, id: string, version: number) =>
    request(server)
      .post(`/collaborations/${id}/terms/${version}/confirm`)
      .set(auth);
  const propose = (id: string, body: Record<string, unknown>) =>
    request(server).post(`/collaborations/${id}/terms`).set(authA).send(body);
  const getContract = (auth: Record<string, string>, id: string) =>
    request(server).get(`/collaborations/${id}/contract`).set(auth);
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
  const jobsOf = (key: string) =>
    scheduler.jobs.filter((j) => j.jobKey === key);

  // 제출한 날(NOON)부터 하루씩 지정한 날까지 작업을 돌린다.
  async function runDays(from: number, to: number): Promise<void> {
    for (let day = from; day <= to; day += 1) {
      clock.set(new Date(NOON.getTime() + day * DAY));
      await scheduler.runDue(clock.now());
    }
  }

  // ---- 브랜드 계약 -------------------------------------------------------

  // 브랜드(user-a)·캠페인·크리에이터(user-b)를 만들고 크리에이터가 먼저 관심을 보낸 상태까지.
  async function brandAndCreator(): Promise<string> {
    await setRole(authA, 'BRAND');
    await request(server)
      .put('/brands/me')
      .set(authA)
      .send({
        name: '느린결',
        tagline: '천천히 쓰는 물건',
        industry: 'ACCESSORY',
      })
      .expect(200);
    const created = await request(server)
      .post('/campaigns')
      .set(authA)
      .send(CAMPAIGN)
      .expect(201);
    await setRole(authB, 'CREATOR');
    await request(server)
      .put('/creators/me')
      .set(authB)
      .send({ displayName: '하루 한 컵', ...REGION })
      .expect(200);
    await request(server)
      .put('/creators/me/principles')
      .set(authB)
      .send(PRINCIPLES)
      .expect(200);
    return (created.body as { id: string }).id;
  }

  // 서로 관심을 보내 MATCHED 협업을 만든다.
  async function matched(): Promise<string> {
    const campaignId = await brandAndCreator();
    await decide(authB, {
      targetKind: 'CAMPAIGN',
      targetId: campaignId,
      decision: 'LIKE',
      note: '아침 한 컵',
    }).expect(200);
    const res = await decide(authA, {
      targetKind: 'CREATOR',
      targetId: OTHER,
      decision: 'LIKE',
    }).expect(200);
    return (res.body as { collaborationId: string }).collaborationId;
  }

  // 판본 1(제작비 350,000원, 지급 7일)을 양쪽이 확인해 합의한 상태(AGREED)까지. 지급 조건이나 성과 추가를 바꾸면 판본 2를 낸다.
  async function agreed(
    opts: { payoutDays?: number; performance?: boolean } = {},
  ): Promise<string> {
    const id = await matched();
    if ((opts.payoutDays ?? 7) === 7 && !opts.performance) {
      await confirm(authA, id, 1).expect(200);
      await confirm(authB, id, 1).expect(200);
      return id;
    }
    if (opts.performance) {
      await prisma.instagramConnection.create({
        data: {
          creatorId: OTHER,
          handle: 'haru_cup',
          followers: 12400,
          refreshedAt: NOON,
        },
      });
    }
    await propose(id, {
      baseVersion: 1,
      fee: 350000,
      productProvided: true,
      performance: opts.performance ? PERFORMANCE : null,
      ...(opts.payoutDays ? { payoutDays: opts.payoutDays } : {}),
    }).expect(201);
    await confirm(authB, id, 2).expect(200);
    return id;
  }

  // 계약을 체결(결제 승인)하고 협업을 APPROVED로 옮겨 둔다. 체결 시각은 NOON이다.
  async function approvedContract(
    opts: { payoutDays?: number; performance?: boolean } = {},
  ): Promise<string> {
    const id = await agreed(opts);
    const contract = (await getContract(authB, id).expect(200)).body as {
      termsVersion: number;
      myConsentTexts: string[];
    };
    await request(server)
      .post(`/collaborations/${id}/contract/creator-consent`)
      .set(authB)
      .send({
        termsVersion: contract.termsVersion,
        accepted: contract.myConsentTexts,
      })
      .expect(200);
    const brandTexts = (
      (await getContract(authA, id).expect(200)).body as {
        myConsentTexts: string[];
      }
    ).myConsentTexts;
    const paid = await request(server)
      .post(`/collaborations/${id}/contract/brand-consent`)
      .set(authA)
      .send({
        termsVersion: contract.termsVersion,
        accepted: brandTexts,
        method: 'CARD',
      })
      .expect(201);
    await request(server)
      .post(
        `/dev/fake-payments/${(paid.body as { paymentId: string }).paymentId}/approve`,
      )
      .set(authA)
      .send()
      .expect(200);
    await prisma.collaboration.update({
      where: { id },
      data: { stage: 'APPROVED' },
    });
    return id;
  }

  // 성과 추가가 있는 계약(지급 조건 14일)을 링크 제출부터 측정 기간 끝(계산 만들기)까지 진행한다.
  async function calculated(): Promise<string> {
    const id = await approvedContract({ performance: true, payoutDays: 14 });
    await submit(id, REEL_12500).expect(200);
    await runDays(0, 14);
    return id;
  }

  // ---- 가게 협업 ---------------------------------------------------------

  // 크리에이터는 user-a, 사장님은 user-b다. 협업을 DB에 바로 만들고, 돈이 있으면 결제 승인 직후와 같게 결제·장부를 채운다.
  async function seedStore(
    over: {
      stage?: CollaborationStage;
      method?: 'NONE' | 'FIXED';
      paymentDueAt?: Date;
    } = {},
  ): Promise<{ collaborationId: string; offerId: string }> {
    const method = over.method ?? 'FIXED';
    const fixedCash = method === 'FIXED' ? 100000 : 0;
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
    await prisma.instagramConnection.upsert({
      where: { creatorId: USER_A },
      update: {},
      create: {
        creatorId: USER_A,
        handle: 'moca_daily',
        followers: 1200,
        refreshedAt: NOON,
      },
    });
    const columns = {
      format: 'REELS' as ContentFormat,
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
    if (method === 'FIXED' && !awaiting) {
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
          requestedAt: NOON,
          approvedAt: NOON,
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
      // 돈이 있는 가게 협업(고정 현금만): 링크 제출 7일 뒤 정산 작업이 끝낸다. 조회수 정산의 가게 쪽은 브랜드 계약 시험이 지난다.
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

    it('creates completed entries when a brand contract is paid out on day N', async () => {
      const id = await approvedContract({ payoutDays: 14 });
      await submit(id, REEL).expect(200);
      await runDays(0, 13);
      expect(await entriesOf(id)).toEqual([]);
      await runDays(14, 14);

      expect((await collaborationOf(id)).stage).toBe('SETTLED');
      const entries = await entriesOf(id);
      expect(entries).toHaveLength(2);
      expect(entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ownerId: USER_A,
            counterpartId: OTHER,
            kind: 'COMPLETED',
            dropReason: null,
            wantAgain: null,
            endedAt: new Date(NOON.getTime() + 14 * DAY),
          }),
          expect.objectContaining({
            ownerId: OTHER,
            counterpartId: USER_A,
            kind: 'COMPLETED',
          }),
        ]),
      );
    });

    it('creates no entries while view evidence is unconfirmed and creates them once it is confirmed', async () => {
      const id = await calculated();
      expect((await collaborationOf(id)).stage).toBe('PUBLISHED');
      expect(await prisma.settlement.count()).toBe(1);
      expect(await entriesOf(id)).toEqual([]);

      await request(server)
        .put('/payout-account')
        .set(authB)
        .send({
          bankCode: '004',
          accountNumber: '110123456789',
          holderName: '김민지',
        })
        .expect(200);
      await confirmReport(authA, id).expect(200);
      expect((await collaborationOf(id)).stage).toBe('SETTLED');
      expect((await entriesOf(id)).map((e) => e.kind)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);
    });

    it('creates completed entries when view evidence is auto-confirmed after 48 hours', async () => {
      const id = await calculated();
      expect(await entriesOf(id)).toEqual([]);
      clock.set(new Date(NOON.getTime() + 14 * DAY + 48 * HOUR));
      await scheduler.runDue(clock.now());

      expect((await collaborationOf(id)).stage).toBe('SETTLED');
      expect((await entriesOf(id)).map((e) => e.kind)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);
    });

    it('creates entries when an operator resolves a view evidence dispute', async () => {
      const id = await calculated();
      await dispute(authA, id).expect(200);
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
      const halted = await approvedContract({
        performance: true,
        payoutDays: 7,
      });
      await submit(halted, `${REEL}?unavailable`).expect(200);
      await runDays(0, 7);
      clock.set(new Date(NOON.getTime() + 10 * DAY));
      await scheduler.runDue(clock.now());
      expect((await collaborationOf(halted)).stage).toBe('HALTED');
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

      // 가게 협업은 같은 두 사용자의 역할이 반대라 DB를 비우고 새로 만든다.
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
      const id = await approvedContract({ payoutDays: 14 });
      await submit(id, REEL).expect(200);
      await runDays(0, 14);
      expect(await entriesOf(id)).toHaveLength(2);
      const before = await entriesOf(id);

      // 같은 작업이 다시 돌아도(큐의 재시도) 줄은 그대로 두 개다.
      await app.get(SettlementsService).settleFixed(id, `settle:${id}`);
      await app.get(SettlementsService).settle(id, `settle:${id}`);
      const after = await entriesOf(id);
      expect(after).toHaveLength(2);
      expect(after.map((e) => e.id)).toEqual(before.map((e) => e.id));
    });

    it('does not touch the existing rows when the ending is reported again directly', async () => {
      const id = await approvedContract({ payoutDays: 14 });
      await submit(id, REEL).expect(200);
      await runDays(0, 14);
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
      const id = await approvedContract({ payoutDays: 14 });
      await submit(id, REEL).expect(200);
      await runDays(0, 13);
      clock.set(new Date(NOON.getTime() + 14 * DAY));
      const failing = jest
        .spyOn(app.get(KeepRepository), 'insertEntries')
        .mockRejectedValueOnce(new Error('보관함 저장 실패'));
      await expect(
        app.get(SettlementsService).settleFixed(id, `settle:${id}`),
      ).rejects.toThrow('보관함 저장 실패');
      failing.mockRestore();

      // 줄 하나가 없다고 돈만 움직이거나 단계만 끝난 협업이 남지 않는다.
      expect((await collaborationOf(id)).stage).toBe('PUBLISHED');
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
      await app.get(SettlementsService).settleFixed(id, `settle:${id}`);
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

    it('creates entries when an operator force refunds a halted brand contract', async () => {
      const id = await approvedContract({ performance: true, payoutDays: 14 });
      await submit(id, REEL_12500).expect(200);
      await runDays(0, 2);
      await ops('halt', '--collaboration', id);
      expect(await entriesOf(id)).toEqual([]);

      const refunded = await ops('force-refund', '--collaboration', id);
      expect(refunded.exitCode).toBe(0);
      expect((await collaborationOf(id)).stage).toBe('REFUNDED');
      const entries = await entriesOf(id);
      expect(entries.map((e) => [e.kind, e.dropReason])).toEqual([
        ['DROPPED', 'HALTED_REFUND'],
        ['DROPPED', 'HALTED_REFUND'],
      ]);
      // 환급으로 끝난 협업도 줄이 두 개이고 같은 협업의 장부는 그대로 맞는다.
      expect(entries.map((e) => e.ownerId).sort()).toEqual(
        [USER_A, OTHER].sort(),
      );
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

    it('creates nothing for a declined message request', async () => {
      // 메시지 요청 거절(INQUIRY → DROPPED, REQUEST_DECLINED).
      const campaignId = await brandAndCreator();
      await decide(authA, {
        targetKind: 'CREATOR',
        targetId: OTHER,
        decision: 'LIKE',
        note: '아침 사진이 좋았어요',
      }).expect(200);
      const inquiry = (
        await request(server)
          .post(`/discovery/received-proposals/${campaignId}/inquiry`)
          .set(authB)
          .send({ message: '조건이 궁금해요.' })
          .expect(201)
      ).body as { collaborationId: string; conversationId: string };
      await request(server)
        .post(`/conversations/${inquiry.conversationId}/request/decline`)
        .set(authA)
        .expect(204);
      expect((await collaborationOf(inquiry.collaborationId)).stage).toBe(
        'DROPPED',
      );
      expect(await entriesOf(inquiry.collaborationId)).toEqual([]);
    });

    it('creates nothing when a block ends a negotiation', async () => {
      const id = await matched();
      const room = await prisma.conversation.findUniqueOrThrow({
        where: { collaborationId: id },
      });
      await request(server)
        .post(`/conversations/${room.id}/block`)
        .set(authB)
        .expect(200);
      expect(await collaborationOf(id)).toMatchObject({
        stage: 'DROPPED',
        dropReason: 'BLOCKED',
      });
      expect(await entriesOf(id)).toEqual([]);
    });

    it('does not create keep entries when a collaboration is dropped from INQUIRY', async () => {
      // drop은 stageBeforeHalt를 채우지 않는다: 끝내기 직전의 단계를 onEnded에 넘겨야 이 규칙이 동작한다.
      const campaignId = await brandAndCreator();
      await decide(authA, {
        targetKind: 'CREATOR',
        targetId: OTHER,
        decision: 'LIKE',
        note: '아침 사진이 좋았어요',
      }).expect(200);
      const inquiry = (
        await request(server)
          .post(`/discovery/received-proposals/${campaignId}/inquiry`)
          .set(authB)
          .send({ message: '조건이 궁금해요.' })
          .expect(201)
      ).body as { collaborationId: string };
      await request(server)
        .post(`/collaborations/${inquiry.collaborationId}/drop`)
        .set(authB)
        .send({ reason: 'BUDGET' })
        .expect(200);
      expect(await collaborationOf(inquiry.collaborationId)).toMatchObject({
        stage: 'DROPPED',
        dropReason: 'BUDGET',
      });
      expect(await entriesOf(inquiry.collaborationId)).toEqual([]);
    });
  });

  describe('dropping a negotiation', () => {
    it('stores the drop reason only on the side that dropped the negotiation', async () => {
      const id = await matched();
      await request(server)
        .post(`/collaborations/${id}/drop`)
        .set(authB)
        .send({ reason: 'BUDGET' })
        .expect(200);

      const entries = await entriesOf(id);
      expect(entries).toHaveLength(2);
      // 그만둔 크리에이터(user-b)의 줄에만 고른 사유가 있고, 상대(브랜드)는 ENDED_BY_OTHER다.
      expect(entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ownerId: OTHER,
            counterpartId: USER_A,
            kind: 'DROPPED',
            dropReason: 'BUDGET',
          }),
          expect.objectContaining({
            ownerId: USER_A,
            counterpartId: OTHER,
            kind: 'DROPPED',
            dropReason: 'ENDED_BY_OTHER',
          }),
        ]),
      );
    });

    it('also records a drop from the brand side after the terms are agreed', async () => {
      const id = await agreed();
      await request(server)
        .post(`/collaborations/${id}/drop`)
        .set(authA)
        .send({ reason: 'DIRECTION' })
        .expect(200);
      const entries = await entriesOf(id);
      expect(entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ownerId: USER_A,
            kind: 'DROPPED',
            dropReason: 'DIRECTION',
          }),
          expect.objectContaining({
            ownerId: OTHER,
            kind: 'DROPPED',
            dropReason: 'ENDED_BY_OTHER',
          }),
        ]),
      );
    });

    it('rolls the ending back when the entries cannot be created', async () => {
      const id = await matched();
      const spy = jest
        .spyOn(app.get(KeepRepository), 'insertEntries')
        .mockRejectedValueOnce(new Error('보관함 저장 실패'));
      await request(server)
        .post(`/collaborations/${id}/drop`)
        .set(authB)
        .send({ reason: 'BUDGET' })
        .expect(500);
      spy.mockRestore();
      // 줄 없이 끝난 협업이 남지 않는다: 같은 요청을 다시 하면 그대로 끝나고 줄이 생긴다.
      expect((await collaborationOf(id)).stage).toBe('MATCHED');
      expect(await entriesOf(id)).toEqual([]);
      await request(server)
        .post(`/collaborations/${id}/drop`)
        .set(authB)
        .send({ reason: 'BUDGET' })
        .expect(200);
      expect(await entriesOf(id)).toHaveLength(2);
    });
  });

  describe('draft file cleanup', () => {
    it('schedules draft cleanup 90 days after a settled brand contract with drafts', async () => {
      const id = await approvedContract({ payoutDays: 14 });
      await prisma.draftVersion.create({
        data: {
          collaborationId: id,
          version: 1,
          status: 'SUBMITTED',
          submittedAt: NOON,
        },
      });
      await submit(id, REEL).expect(200);
      await runDays(0, 14);
      expect((await collaborationOf(id)).stage).toBe('SETTLED');

      const endedAt = new Date(NOON.getTime() + 14 * DAY);
      expect(jobsOf(`draft-cleanup:${id}`)).toEqual([
        expect.objectContaining({
          name: 'draft-file-cleanup',
          payload: { collaborationId: id },
          runAt: new Date(endedAt.getTime() + 90 * DAY),
          status: 'pending',
        }),
      ]);
    });

    it('schedules cleanup for an uploading draft too and nothing for abandoned drafts or none', async () => {
      const uploading = await approvedContract({ payoutDays: 14 });
      await prisma.draftVersion.create({
        data: { collaborationId: uploading, version: 1, status: 'UPLOADING' },
      });
      await submit(uploading, REEL).expect(200);
      await runDays(0, 14);
      expect(jobsOf(`draft-cleanup:${uploading}`)).toHaveLength(1);

      await truncateTestDb(prisma);
      scheduler.jobs.length = 0;
      clock.set(NOON);
      const abandoned = await approvedContract({ payoutDays: 14 });
      await prisma.draftVersion.create({
        data: { collaborationId: abandoned, version: 1, status: 'ABANDONED' },
      });
      await submit(abandoned, REEL).expect(200);
      await runDays(0, 14);
      expect((await collaborationOf(abandoned)).stage).toBe('SETTLED');
      expect(jobsOf(`draft-cleanup:${abandoned}`)).toHaveLength(0);

      await truncateTestDb(prisma);
      scheduler.jobs.length = 0;
      clock.set(NOON);
      const none = await approvedContract({ payoutDays: 14 });
      await submit(none, REEL).expect(200);
      await runDays(0, 14);
      expect((await collaborationOf(none)).stage).toBe('SETTLED');
      expect(jobsOf(`draft-cleanup:${none}`)).toHaveLength(0);
    });

    it('registers the cleanup once when the settle jobs run again after the contract settled', async () => {
      const id = await approvedContract({ payoutDays: 14 });
      await prisma.draftVersion.create({
        data: {
          collaborationId: id,
          version: 1,
          status: 'SUBMITTED',
          submittedAt: NOON,
        },
      });
      await submit(id, REEL).expect(200);
      await runDays(0, 14);
      await app.get(SettlementsService).settleFixed(id, `settle:${id}`);
      expect(jobsOf(`draft-cleanup:${id}`)).toHaveLength(1);
      expect(await entriesOf(id)).toHaveLength(2);
    });

    // 초안이 있는 브랜드 계약을 14일째 정산 직전까지 진행한다.
    async function draftedContractBeforePayout(): Promise<string> {
      const id = await approvedContract({ payoutDays: 14 });
      await prisma.draftVersion.create({
        data: {
          collaborationId: id,
          version: 1,
          status: 'SUBMITTED',
          submittedAt: NOON,
        },
      });
      await submit(id, REEL).expect(200);
      await runDays(0, 13);
      return id;
    }

    it('registers the cleanup only after the settlement has been committed', async () => {
      const id = await draftedContractBeforePayout();
      // 등록하는 순간 다른 연결(이 시험의 prisma)에서 읽은 단계: 커밋 전이면 아직 PUBLISHED로 보인다.
      const stagesSeen: string[] = [];
      const original = scheduler.schedule.bind(scheduler);
      const spy = jest
        .spyOn(scheduler, 'schedule')
        .mockImplementation(async (...args: Parameters<typeof original>) => {
          if (args[0] === 'draft-file-cleanup') {
            stagesSeen.push((await collaborationOf(id)).stage);
          }
          await original(...args);
        });
      await runDays(14, 14);
      spy.mockRestore();

      expect(stagesSeen).toEqual(['SETTLED']);
      expect(jobsOf(`draft-cleanup:${id}`)).toHaveLength(1);
    });

    it('leaves no cleanup job behind when the settlement is rolled back', async () => {
      const id = await draftedContractBeforePayout();
      clock.set(new Date(NOON.getTime() + 14 * DAY));
      // 보관함 줄을 만든 다음 장부에서 실패해 정산 전체가 되돌아간다.
      const failing = jest
        .spyOn(app.get(LedgerService), 'post')
        .mockRejectedValueOnce(new Error('장부 저장 실패'));
      await expect(
        app.get(SettlementsService).settleFixed(id, `settle:${id}`),
      ).rejects.toThrow('장부 저장 실패');
      failing.mockRestore();

      expect((await collaborationOf(id)).stage).toBe('PUBLISHED');
      expect(await entriesOf(id)).toEqual([]);
      expect(jobsOf(`draft-cleanup:${id}`)).toEqual([]);
    });

    it('still settles and schedules the payout when the cleanup job cannot be scheduled', async () => {
      const id = await draftedContractBeforePayout();
      const original = scheduler.schedule.bind(scheduler);
      const spy = jest
        .spyOn(scheduler, 'schedule')
        .mockImplementation((...args: Parameters<typeof original>) =>
          args[0] === 'draft-file-cleanup'
            ? Promise.reject(new Error('Redis 장애'))
            : original(...args),
        );
      const quiet = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      await runDays(14, 14);
      spy.mockRestore();
      quiet.mockRestore();

      expect((await collaborationOf(id)).stage).toBe('SETTLED');
      expect(await entriesOf(id)).toHaveLength(2);
      expect(
        await prisma.payout.count({ where: { collaborationId: id } }),
      ).toBe(1);
      expect(jobsOf(`draft-cleanup:${id}`)).toEqual([]);
    });

    it('registers the cleanup when an operator force refunds a halted brand contract with a draft', async () => {
      const id = await approvedContract({ performance: true, payoutDays: 14 });
      await prisma.draftVersion.create({
        data: {
          collaborationId: id,
          version: 1,
          status: 'SUBMITTED',
          submittedAt: NOON,
        },
      });
      await submit(id, REEL_12500).expect(200);
      await runDays(0, 2);
      await ops('halt', '--collaboration', id);
      expect(jobsOf(`draft-cleanup:${id}`)).toEqual([]);

      const refunded = await ops('force-refund', '--collaboration', id);
      expect(refunded.exitCode).toBe(0);
      expect((await collaborationOf(id)).stage).toBe('REFUNDED');
      expect(jobsOf(`draft-cleanup:${id}`)).toEqual([
        expect.objectContaining({
          name: 'draft-file-cleanup',
          runAt: new Date(clock.now().getTime() + 90 * DAY),
          status: 'pending',
        }),
      ]);
    });

    it('registers the cleanup when an operator forces a payout on a halted brand contract with a draft', async () => {
      const id = await approvedContract({ performance: true, payoutDays: 14 });
      await prisma.draftVersion.create({
        data: { collaborationId: id, version: 1, status: 'UPLOADING' },
      });
      await submit(id, REEL_12500).expect(200);
      await runDays(0, 2);
      await ops('halt', '--collaboration', id);

      const paid = await ops(
        'force-payout',
        '--collaboration',
        id,
        '--amount',
        '10000',
      );
      expect(paid.exitCode).toBe(0);
      expect((await collaborationOf(id)).stage).toBe('SETTLED');
      expect(jobsOf(`draft-cleanup:${id}`)).toHaveLength(1);
    });
  });
});
