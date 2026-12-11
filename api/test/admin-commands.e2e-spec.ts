import { randomBytes, randomUUID } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import { CollaborationStage, OperatorRole, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { DEDICATED_ROUTE_COMMANDS } from '../src/admin/admin/admin-commands.service';
import { ROLE_COMMANDS } from '../src/admin/admin/admin-roles';
import {
  hashPassword,
  newTotpSecret,
  totpAt,
} from '../src/admin/admin/operator-credentials';
import { hashSessionToken } from '../src/admin/admin/operators.repository';
import { SecretBox } from '../src/core/common/crypto/secret-box';
import type { FakePaymentAdapter } from '../src/core/integrations/payment/fake-payment.adapter';
import { COMMAND_SPECS } from '../src/admin/ops/commands/command-specs';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { createOffer } from './helpers/create-offer';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';

const T0 = new Date('2026-12-01T03:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const HOST = 'admin.cora.test';
const ORIGIN = `http://${HOST}`;
const PASSWORD = 'correct horse battery';
const REASON = '사장님과 통화 후 처리';
const STEP_UP_FAILED = '인증 코드를 확인해 주세요.';
// 시험이 만드는 키다(실제 비밀값이 아니다). 파일에 쓰지 않고 이 실행의 process.env에만 둔다.
const TEST_TOTP_KEY = randomBytes(32).toString('base64');
const box = new SecretBox(TEST_TOTP_KEY);

const stepOf = (d: Date) => Math.floor(d.getTime() / 30_000);

interface AdminApp {
  app: INestApplication;
  clock: FakeClock;
  pg: FakePaymentAdapter;
  // 새로 불러온 레지스트리의 Logger. 앱 코드(securityLog 등)는 이 클래스를 쓰므로 로그를 가로챌 때 이것을 감싼다.
  Logger: typeof Logger;
}

// AdminModule.register는 AppModule을 불러오는 순간 process.env를 읽어 굳는다(admin-auth.e2e-spec과 같은 방식).
// 값을 바꾸고 레지스트리를 비운 뒤 앱 모듈을 새로 불러와 실제 AppModule로 켜진 앱을 만든다.
// 결제 포트는 NODE_ENV=test에서 가짜 구현이므로 새 레지스트리의 PaymentPort로 꺼내 환급 요청을 본다.
async function createAdminApp(env: Record<string, string>): Promise<AdminApp> {
  const before: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    before[key] = process.env[key];
    process.env[key] = value;
  }
  jest.resetModules();
  try {
    const helper = jest.requireActual<{
      createTestApp: typeof createTestApp;
    }>('./helpers/create-test-app');
    const clockModule = jest.requireActual<{
      Clock: abstract new () => unknown;
    }>('../src/core/common/clock');
    const paymentModule = jest.requireActual<{
      PaymentPort: abstract new () => unknown;
    }>('../src/core/integrations/payment/payment.port');
    const common = jest.requireActual<{ Logger: typeof Logger }>(
      '@nestjs/common',
    );
    const app = await helper.createTestApp([]);
    return {
      app,
      clock: app.get<FakeClock>(clockModule.Clock),
      pg: app.get<FakePaymentAdapter>(paymentModule.PaymentPort),
      Logger: common.Logger,
    };
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const ON_ENV = {
  ADMIN_WEB_ENABLED: 'on',
  ADMIN_WEB_ALLOWED_IPS: '',
  ADMIN_TOTP_KEY: TEST_TOTP_KEY,
};

jest.setTimeout(90000);

interface Session {
  operatorId: string;
  login: string;
  secret: string;
  cookie: string;
}

interface CommandResult {
  exitCode: number;
  lines: string[];
}

// 관리자 웹이 명령을 실행하는 경로(설계 3.7~3.9): 역할 → 확인 코드 → 명령줄 → 기존 OpsRunner.
describe('admin web commands (e2e)', () => {
  let prisma: PrismaClient;
  let admin: AdminApp;
  let clock: FakeClock;

  const http = () => request(httpOf(admin.app));
  const list = (s: Session) =>
    http().get('/admin/api/commands').set('Host', HOST).set('Cookie', s.cookie);
  // 브라우저가 같은 출처에서 보내는 명령 요청 모양.
  const run = (s: Session, name: string, body: Record<string, unknown>) =>
    http()
      .post(`/admin/api/commands/${name}`)
      .set('Host', HOST)
      .set('Cookie', s.cookie)
      .set('X-Cora-Admin', '1')
      .set('Origin', ORIGIN)
      .send(body);
  // 로그인 때 쓴 칸 다음 칸의 코드(인증 앱에 새로 뜬 코드). 쓸 때마다 시계를 한 칸 넘긴다.
  const freshCode = (s: Session) => {
    clock.advance(30_000);
    return totpAt(s.secret, stepOf(clock.now()));
  };
  const errorOf = (res: request.Response) =>
    (res.body as { error: { code: string; message: string } }).error;
  const resultOf = (res: request.Response) => res.body as CommandResult;

  // 운영자와 살아 있는 세션 행을 바로 만든다. TOTP 비밀값을 봉인해 넣고, 마지막으로 쓴 칸을 지금 칸으로 둬
  // 방금 이 칸의 코드로 로그인한 것과 같은 상태로 만든다(로그인 HTTP 흐름은 admin-auth 시험과 아래 한 시험이 본다).
  async function sessionOf(role: OperatorRole): Promise<Session> {
    const login = `ops.${role.toLowerCase()}.${randomUUID().slice(0, 6)}`;
    const secret = newTotpSecret();
    const op = await prisma.operator.create({
      data: {
        login,
        displayName: `${role} 운영자`,
        role,
        passwordHash: 'not-used-in-this-test',
        totpSecretSealed: box.seal(secret),
        totpLastStep: BigInt(stepOf(clock.now())),
      },
    });
    const token = randomBytes(32).toString('base64url');
    await prisma.operatorSession.create({
      data: {
        operatorId: op.id,
        tokenHash: hashSessionToken(token),
        lastSeenAt: clock.now(),
        expiresAt: new Date(clock.now().getTime() + 8 * HOUR),
        ip: '127.0.0.1',
      },
    });
    return { operatorId: op.id, login, secret, cookie: `cora_admin=${token}` };
  }

  const collaborationOf = (id: string) =>
    prisma.collaboration.findUniqueOrThrow({ where: { id } });
  const balanceOf = async (id: string, account: string) =>
    (
      await prisma.ledgerEntry.findMany({ where: { collaborationId: id } })
    ).reduce(
      (sum, r) =>
        sum +
        (r.creditAccount === account ? r.amount : 0) -
        (r.debitAccount === account ? r.amount : 0),
      0,
    );
  const lastStepOf = async (operatorId: string) =>
    (await prisma.operator.findUniqueOrThrow({ where: { id: operatorId } }))
      .totpLastStep;

  // 보관이 시작된 가게 오퍼 협업(보관 10만 원, 수수료 1만 원)과 그 결제·장부를 DB에 바로 만든다(ops.e2e-spec의 seed와 같은 모양).
  async function seedFunded(
    stage: CollaborationStage = 'COUNTING',
  ): Promise<{ id: string; creatorId: string }> {
    const ownerId = randomUUID();
    const creatorId = randomUUID();
    await prisma.user.create({ data: { id: ownerId, role: 'STORE' } });
    await prisma.user.create({ data: { id: creatorId, role: 'CREATOR' } });
    await prisma.creatorProfile.create({
      data: {
        userId: creatorId,
        displayName: '모카',
        regionSido: '서울특별시',
        regionSigungu: '성동구',
        bio: '연락은 010-0000-1234로 주세요',
      },
    });
    const store = await prisma.store.create({
      data: {
        ownerId,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '하루 한 컵',
        neighborhood: '성수동',
        regionSido: '서울특별시',
        regionSigungu: '성동구',
        defaultFormat: 'REELS',
        publishedAt: T0,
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
      creatorId,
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
        creatorId,
        offerId: offer.id,
        storeId: store.id,
        terms: { ...columns, pieces: 1 },
        settlementMethod: 'PER_VIEW',
        fundedAt: T0,
        submitDueAt: new Date(T0.getTime() + 14 * DAY),
        submittedUrl: counting
          ? 'https://www.instagram.com/reel/C8abc123/'
          : null,
        submittedAt: counting ? T0 : null,
        countingEndsAt: counting ? new Date(T0.getTime() + 7 * DAY) : null,
      },
    });
    const payment = await prisma.payment.create({
      data: {
        collaborationId: collaboration.id,
        amountEscrow: 100000,
        amountFee: 10000,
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
      data: (
        [
          ['ESCROW', 100000, 'PAYMENT_ESCROW'],
          ['FEE_REVENUE', 10000, 'PAYMENT_FEE'],
        ] as const
      ).map(([credit, amount, reason]) => ({
        collaborationId: collaboration.id,
        batchId,
        debitAccount: 'PG_IN' as const,
        creditAccount: credit,
        amount,
        reason,
        idempotencyKey: `payment:${payment.id}`,
      })),
    });
    return { id: collaboration.id, creatorId };
  }

  // 사장님이 납품에 이의해 멈춘 협업: HALTED(DELIVERY_DISPUTED, 멈추기 전 COUNTING) + 이의 행.
  async function seedDisputed(): Promise<string> {
    const { id } = await seedFunded('COUNTING');
    await prisma.collaboration.update({
      where: { id },
      data: {
        stage: 'HALTED',
        stageBeforeHalt: 'COUNTING',
        haltedReason: 'DELIVERY_DISPUTED',
      },
    });
    await prisma.deliveryConfirmation.create({
      data: {
        collaborationId: id,
        status: 'DISPUTED',
        confirmDueAt: new Date(T0.getTime() + 48 * HOUR),
        disputeReason: 'LINK_BROKEN',
        disputedAt: T0,
      },
    });
    return id;
  }

  // 돈이 움직이지 않았다: 단계 그대로, 보관액 그대로, 환급 행·PG 환급 요청·감사 기록 없음.
  async function expectNoMoneyMoved(id: string, stage: CollaborationStage) {
    expect((await collaborationOf(id)).stage).toBe(stage);
    expect(await balanceOf(id, 'ESCROW')).toBe(100000);
    expect(await balanceOf(id, 'STORE_REFUND')).toBe(0);
    expect(await prisma.refund.count()).toBe(0);
    expect(await prisma.payout.count()).toBe(0);
    expect(admin.pg.refunds).toHaveLength(0);
    expect(await prisma.opsAuditLog.count()).toBe(0);
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    process.env.ADMIN_TOTP_KEY = TEST_TOTP_KEY;
    admin = await createAdminApp(ON_ENV);
    clock = admin.clock;
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(T0);
    admin.pg.refunds.length = 0;
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await admin.app.close();
    await prisma.$disconnect();
    delete process.env.ADMIN_TOTP_KEY;
  });

  it('lets an admin force a refund with a fresh TOTP code and records the operator id', async () => {
    const lines: string[] = [];
    const capture = (m: unknown) => void lines.push(String(m));
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(admin.Logger.prototype, level).mockImplementation(capture);
      jest.spyOn(admin.Logger, level).mockImplementation(capture);
    }
    const s = await sessionOf('ADMIN');
    const { id } = await seedFunded();
    const code = freshCode(s);

    const res = await run(s, 'force-refund', {
      values: { collaboration: id },
      reason: REASON,
      stepUpCode: code,
    }).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(resultOf(res)).toEqual({
      exitCode: 0,
      lines: [
        '전액을 환급해요. 보관액 100,000원 + 수수료 10,000원 = 110,000원. (REFUNDED)',
      ],
    });

    expect((await collaborationOf(id)).stage).toBe('REFUNDED');
    expect(await balanceOf(id, 'ESCROW')).toBe(0);
    expect(await balanceOf(id, 'FEE_REVENUE')).toBe(0);
    expect(await balanceOf(id, 'STORE_REFUND')).toBe(110000);
    const refunds = await prisma.refund.findMany();
    expect(refunds).toEqual([
      expect.objectContaining({ amount: 110000, status: 'DONE' }),
    ]);
    expect(admin.pg.refunds).toEqual([
      expect.objectContaining({
        amount: 110000,
        idempotencyKey: `refund:${refunds[0].id}`,
      }),
    ]);
    const audits = await prisma.opsAuditLog.findMany();
    expect(audits).toEqual([
      expect.objectContaining({
        command: 'force-refund',
        collaborationId: id,
        operator: `web:${s.login}`,
        operatorId: s.operatorId,
        reason: REASON,
      }),
    ]);
    // 쓴 코드의 칸이 남아 같은 코드로 다시 실행할 수 없다.
    expect(await lastStepOf(s.operatorId)).toBe(BigInt(stepOf(clock.now())));
    // 확인 코드는 어떤 로그에도 남지 않는다.
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).not.toContain(code);
  });

  it('refuses a money command without a step-up code and moves no money', async () => {
    const s = await sessionOf('ADMIN');
    const { id } = await seedFunded();
    const before = await lastStepOf(s.operatorId);

    const missing = await run(s, 'force-refund', {
      values: { collaboration: id },
      reason: REASON,
    }).expect(401);
    expect(errorOf(missing)).toMatchObject({
      code: 'UNAUTHENTICATED',
      message: STEP_UP_FAILED,
    });
    const wrong = await run(s, 'force-refund', {
      values: { collaboration: id },
      reason: REASON,
      stepUpCode:
        totpAt(s.secret, stepOf(clock.now())) === '000000'
          ? '111111'
          : '000000',
    }).expect(401);
    expect(errorOf(wrong).message).toBe(STEP_UP_FAILED);
    // 형식이 틀린 코드는 요청 검사에서 막힌다.
    await run(s, 'force-refund', {
      values: { collaboration: id },
      reason: REASON,
      stepUpCode: '12345',
    }).expect(400);

    await expectNoMoneyMoved(id, 'COUNTING');
    expect(await lastStepOf(s.operatorId)).toBe(before);
    // 세션은 그대로 살아 있다(확인 코드가 틀려도 로그아웃시키지 않는다).
    await list(s).expect(200);
  });

  it('locks step-up after many parallel wrong codes so that even the right code is refused', async () => {
    const s = await sessionOf('ADMIN');
    const { id } = await seedFunded();
    const wrong =
      totpAt(s.secret, stepOf(clock.now()) + 1) === '000000'
        ? '111111'
        : '000000';
    // 훔친 세션이 잠금 창 하나에 추측을 한꺼번에 보내도 세는 것은 5번까지이고 그다음은 잠긴다.
    const guesses = await Promise.all(
      Array.from({ length: 10 }, () =>
        run(s, 'force-refund', {
          values: { collaboration: id },
          reason: REASON,
          stepUpCode: wrong,
        }),
      ),
    );
    expect(guesses.map((r) => r.status)).toEqual(Array(10).fill(401));
    expect(
      await prisma.operator.findUniqueOrThrow({ where: { id: s.operatorId } }),
    ).toMatchObject({ failedCount: 5 });

    const right = await run(s, 'force-refund', {
      values: { collaboration: id },
      reason: REASON,
      stepUpCode: freshCode(s),
    }).expect(401);
    expect(errorOf(right).message).toBe(STEP_UP_FAILED);
    await expectNoMoneyMoved(id, 'COUNTING');
  });

  it('refuses a money command with the code used to log in', async () => {
    const login = 'ops.admin.login';
    const secret = newTotpSecret();
    const op = await prisma.operator.create({
      data: {
        login,
        displayName: '관리자',
        role: 'ADMIN',
        passwordHash: await hashPassword(PASSWORD),
        totpSecretSealed: box.seal(secret),
      },
    });
    const code = totpAt(secret, stepOf(clock.now()));
    const loggedIn = await http()
      .post('/admin/api/session')
      .set('Host', HOST)
      .set('X-Cora-Admin', '1')
      .send({ login, password: PASSWORD, code })
      .expect(204);
    const setCookie = loggedIn.headers['set-cookie'] as unknown as string[];
    const token = /^cora_admin=([^;]+);/.exec(setCookie[0])![1];
    const s: Session = {
      operatorId: op.id,
      login,
      secret,
      cookie: `cora_admin=${token}`,
    };
    const { id } = await seedFunded();

    const reused = await run(s, 'force-refund', {
      values: { collaboration: id },
      reason: REASON,
      stepUpCode: code,
    }).expect(401);
    expect(errorOf(reused).message).toBe(STEP_UP_FAILED);
    await expectNoMoneyMoved(id, 'COUNTING');

    // 인증 앱에 새로 뜬 코드로는 된다.
    const ok = await run(s, 'force-refund', {
      values: { collaboration: id },
      reason: REASON,
      stepUpCode: freshCode(s),
    }).expect(200);
    expect(resultOf(ok).exitCode).toBe(0);
    expect((await collaborationOf(id)).stage).toBe('REFUNDED');
  });

  it('forbids an operator from forcing a payout', async () => {
    const lines: string[] = [];
    jest
      .spyOn(admin.Logger.prototype, 'warn')
      .mockImplementation((m: unknown) => void lines.push(String(m)));
    const s = await sessionOf('OPERATOR');
    const { id } = await seedFunded();
    const before = await lastStepOf(s.operatorId);

    const res = await run(s, 'force-payout', {
      values: { collaboration: id, amount: 50000 },
      reason: REASON,
      stepUpCode: freshCode(s),
    }).expect(403);
    expect(errorOf(res).code).toBe('FORBIDDEN');
    await expectNoMoneyMoved(id, 'COUNTING');
    // 역할에서 막혀 확인 코드는 쓰이지 않았다.
    expect(await lastStepOf(s.operatorId)).toBe(before);
    expect(
      lines
        .filter((l) => l.includes('ADMIN_DENIED'))
        .map((l) => JSON.parse(l) as Record<string, unknown>),
    ).toEqual([
      expect.objectContaining({
        userId: s.operatorId,
        result: 'DENIED',
        reason: 'ROLE',
      }),
    ]);
    const names = (await list(s).expect(200)).body as { name: string }[];
    expect(names.map((c) => c.name)).not.toContain('force-payout');
  });

  it('lets only an admin resolve a delivery dispute and demands a step-up code for both decisions', async () => {
    const operator = await sessionOf('OPERATOR');
    const s = await sessionOf('ADMIN');
    const rejected = await seedDisputed();
    const confirmed = await seedDisputed();

    for (const decision of ['confirm', 'reject']) {
      await run(operator, 'resolve-delivery', {
        values: { collaboration: rejected, decision },
        reason: REASON,
        stepUpCode: freshCode(operator),
      }).expect(403);
      const res = await run(s, 'resolve-delivery', {
        values: { collaboration: rejected, decision },
        reason: REASON,
      }).expect(401);
      expect(errorOf(res).message).toBe(STEP_UP_FAILED);
    }
    await expectNoMoneyMoved(rejected, 'HALTED');
    await expectNoMoneyMoved(confirmed, 'HALTED');

    const reject = await run(s, 'resolve-delivery', {
      values: { collaboration: rejected, decision: 'reject' },
      reason: REASON,
      stepUpCode: freshCode(s),
    }).expect(200);
    expect(resultOf(reject).exitCode).toBe(0);
    expect((await collaborationOf(rejected)).stage).toBe('REFUNDED');
    expect(await balanceOf(rejected, 'STORE_REFUND')).toBe(110000);

    const confirm = await run(s, 'resolve-delivery', {
      values: { collaboration: confirmed, decision: 'confirm' },
      reason: REASON,
      stepUpCode: freshCode(s),
    }).expect(200);
    expect(resultOf(confirm).exitCode).toBe(0);
    expect((await collaborationOf(confirmed)).stage).toBe('COUNTING');
    expect(
      await prisma.opsAuditLog.findMany({ orderBy: { createdAt: 'asc' } }),
    ).toEqual([
      expect.objectContaining({
        command: 'resolve-delivery',
        operatorId: s.operatorId,
      }),
      expect.objectContaining({
        command: 'resolve-delivery',
        operatorId: s.operatorId,
      }),
    ]);
  });

  it('lets an operator clear a creator text but forbids a viewer', async () => {
    const viewer = await sessionOf('VIEWER');
    const operator = await sessionOf('OPERATOR');
    const { creatorId } = await seedFunded();
    const body = { values: { user: creatorId, field: 'bio' }, reason: REASON };

    await run(viewer, 'clear-creator-text', body).expect(403);
    expect(
      (
        await prisma.creatorProfile.findUniqueOrThrow({
          where: { userId: creatorId },
        })
      ).bio,
    ).not.toBeNull();

    const res = await run(operator, 'clear-creator-text', body).expect(200);
    expect(resultOf(res).exitCode).toBe(0);
    expect(
      (
        await prisma.creatorProfile.findUniqueOrThrow({
          where: { userId: creatorId },
        })
      ).bio,
    ).toBeNull();
    expect(await prisma.opsAuditLog.findMany()).toEqual([
      expect.objectContaining({
        command: 'clear-creator-text',
        operator: `web:${operator.login}`,
        operatorId: operator.operatorId,
      }),
    ]);
  });

  it('lets an operator suspend the user of a user report by report id, and forbids a viewer', async () => {
    const viewer = await sessionOf('VIEWER');
    const operator = await sessionOf('OPERATOR');
    const { creatorId } = await seedFunded();
    const reporter = randomUUID();
    await prisma.user.create({ data: { id: reporter, role: 'STORE' } });
    const report = await prisma.report.create({
      data: {
        reporterId: reporter,
        targetKind: 'USER',
        targetId: creatorId,
        reason: 'ABUSE',
      },
    });
    const body = { values: { report: report.id }, reason: REASON };

    // 보기 역할은 목록에도 없고 실행도 403이다. 웹은 사용자 id를 받지 않는다(신고 id만).
    const viewerList = (await list(viewer).expect(200)).body as {
      name: string;
    }[];
    expect(viewerList.map((c) => c.name)).not.toContain(
      'suspend-reported-user',
    );
    await run(viewer, 'suspend-reported-user', body).expect(403);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: creatorId } }))
        .suspendedAt,
    ).toBeNull();
    await run(operator, 'suspend-reported-user', {
      values: { user: creatorId },
      reason: REASON,
    }).expect(400);

    const operatorList = (await list(operator).expect(200)).body as {
      name: string;
    }[];
    expect(operatorList.map((c) => c.name)).toContain('suspend-reported-user');
    const res = await run(operator, 'suspend-reported-user', body).expect(200);
    expect(resultOf(res).exitCode).toBe(0);
    // 웹 응답에 대상 사용자 id 전체가 없다(앞 8자만). 감사 기록 화면의 응답에도 detail(사용자 id)이 없다.
    expect(resultOf(res).lines.join('\n')).not.toContain(creatorId);
    expect(resultOf(res).lines.join('\n')).toContain(
      `${creatorId.slice(0, 8)}…`,
    );
    const auditPage = await http()
      .get('/admin/api/audit-logs')
      .set('Host', HOST)
      .set('Cookie', operator.cookie)
      .expect(200);
    expect(JSON.stringify(auditPage.body)).not.toContain(creatorId);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: creatorId } }))
        .suspendedAt,
    ).not.toBeNull();
    expect(await prisma.opsAuditLog.findMany()).toEqual([
      expect.objectContaining({
        command: 'suspend-user',
        operator: `web:${operator.login}`,
        operatorId: operator.operatorId,
        detail: { userId: creatorId, changed: true, reportId: report.id },
      }),
    ]);
  });

  it('does not list a role-table command that is not in the command specs yet', async () => {
    const s = await sessionOf('ADMIN');
    const res = await list(s).expect(200);
    const listed = (res.body as { name: string }[]).map((c) => c.name);
    const known = new Set(COMMAND_SPECS.map((c) => c.name));
    // 역할 표에는 있지만 명령이 아직 없는 것(지금은 Task 8의 post-note).
    const missing = [...ROLE_COMMANDS.ADMIN].filter((n) => !known.has(n));
    // 대화 명령은 전용 경로(Task 8)로만 실행하므로 일반 목록에서도 빠진다.
    expect(listed.sort()).toEqual(
      [...ROLE_COMMANDS.ADMIN]
        .filter((n) => known.has(n) && !DEDICATED_ROUTE_COMMANDS.has(n))
        .sort(),
    );
    for (const name of missing) {
      expect(listed).not.toContain(name);
      await run(s, name, { values: {}, reason: REASON }).expect(404);
    }
    expect(res.body).toEqual(
      expect.arrayContaining([
        {
          name: 'resolve-delivery',
          summary: COMMAND_SPECS.find((c) => c.name === 'resolve-delivery')!
            .summary,
          readOnly: false,
          needsStepUp: true,
          flags: [
            {
              name: 'collaboration',
              kind: 'uuid',
              help: '협업 id',
              optional: false,
              choices: null,
            },
            {
              name: 'decision',
              kind: 'text',
              help: 'confirm 또는 reject',
              optional: false,
              choices: ['confirm', 'reject'],
            },
          ],
        },
      ]),
    );
  });

  it('forbids a viewer from halting', async () => {
    const s = await sessionOf('VIEWER');
    const { id } = await seedFunded();
    const res = await run(s, 'halt', {
      values: { collaboration: id },
      reason: REASON,
    }).expect(403);
    expect(errorOf(res).code).toBe('FORBIDDEN');
    await expectNoMoneyMoved(id, 'COUNTING');
    const listed = (await list(s).expect(200)).body as { name: string }[];
    expect(listed).toEqual([]);
  });

  it('answers 404 to show on the generic path so a viewer sees dispute reasons only masked in the detail', async () => {
    const s = await sessionOf('VIEWER');
    const { id, creatorId } = await seedFunded();
    const reason = '조회수가 이상해요. 010-0000-7777로 연락 주세요';
    await prisma.settlementDispute.create({
      data: { collaborationId: id, raisedById: creatorId, reason },
    });
    // show의 전용 경로는 협업 상세다(Ruling A12 가림). 일반 경로로는 가림 없는 줄을 받을 수 없다.
    for (const role of ['VIEWER', 'OPERATOR', 'ADMIN'] as const) {
      const who = role === 'VIEWER' ? s : await sessionOf(role);
      const res = await run(who, 'show', {
        values: { collaboration: id },
      }).expect(404);
      expect(JSON.stringify(res.body)).not.toContain('010-0000-7777');
    }
    const detail = await http()
      .get(`/admin/api/collaborations/${id}`)
      .set('Host', HOST)
      .set('Cookie', s.cookie)
      .expect(200);
    const lines = (detail.body as { showLines: string[] }).showLines.join('\n');
    expect(lines).toContain('사유: (운영자만 볼 수 있어요)');
    expect(lines).not.toContain('010-0000-7777');
  });

  it('hides cli-only commands from the list and answers 404 when called', async () => {
    const s = await sessionOf('ADMIN');
    const listed = ((await list(s).expect(200)).body as { name: string }[]).map(
      (c) => c.name,
    );
    const cliOnly = COMMAND_SPECS.filter((c) => c.cliOnly).map((c) => c.name);
    expect(cliOnly).toEqual(
      expect.arrayContaining(['operator-add', 'operator-disable']),
    );
    for (const name of cliOnly) {
      expect(listed).not.toContain(name);
    }
    await run(s, 'operator-add', {
      values: { login: 'ops.evil', name: '침입자', role: 'ADMIN' },
      reason: REASON,
      stepUpCode: freshCode(s),
    }).expect(404);
    await run(s, 'operator-reset', {
      values: { login: s.login },
      reason: REASON,
    }).expect(404);
    await run(s, 'no-such-command', { values: {}, reason: REASON }).expect(404);
    expect(await prisma.operator.count()).toBe(1);
    expect(await prisma.opsAuditLog.count()).toBe(0);
  });

  it('ignores operator and reason keys inside values', async () => {
    const s = await sessionOf('ADMIN');
    const { id } = await seedFunded();
    const before = await lastStepOf(s.operatorId);
    for (const key of ['operator', 'reason', 'operator-id']) {
      const res = await run(s, 'force-refund', {
        values: { collaboration: id, [key]: 'cli:someone-else' },
        reason: REASON,
        stepUpCode: totpAt(s.secret, stepOf(clock.now()) + 1),
      }).expect(400);
      expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    }
    // 본문 맨 위의 operator·role도 받지 않는다(서버가 세션의 운영자로 채운다).
    await run(s, 'halt', {
      values: { collaboration: id },
      reason: REASON,
      operator: 'cli:someone-else',
      role: 'ADMIN',
    }).expect(400);
    // 값은 문자열·정수만 받는다.
    for (const bad of [[id], { id }, true, 1.5, null]) {
      await run(s, 'halt', {
        values: { collaboration: bad },
        reason: REASON,
      }).expect(400);
    }
    await run(s, 'halt', { values: [id], reason: REASON }).expect(400);
    await expectNoMoneyMoved(id, 'COUNTING');
    expect(await lastStepOf(s.operatorId)).toBe(before);
  });

  it('does not read a value starting with two dashes as another option', async () => {
    const s = await sessionOf('OPERATOR');
    const { id, creatorId } = await seedFunded();

    const badId = await run(s, 'halt', {
      values: { collaboration: '--operator=cli:someone-else' },
      reason: REASON,
    }).expect(400);
    expect(errorOf(badId).message).toBe(
      '--collaboration는 id(UUID) 형식이어야 해요.',
    );
    const badField = await run(s, 'clear-creator-text', {
      values: { user: creatorId, field: `--reason=${REASON}` },
      reason: REASON,
    }).expect(400);
    expect(errorOf(badField).message).toBe(
      '--field는 bio 또는 blog 중 하나여야 해요.',
    );
    expect(await prisma.opsAuditLog.count()).toBe(0);

    // 사유가 --로 시작해도 사유 그대로 남고, 실행한 사람은 세션의 운영자다.
    const reason = '--operator=cli:someone-else 로 남기려는 시도';
    const res = await run(s, 'halt', {
      values: { collaboration: id },
      reason,
    }).expect(200);
    expect(resultOf(res).exitCode).toBe(0);
    expect((await collaborationOf(id)).stage).toBe('HALTED');
    expect(await prisma.opsAuditLog.findMany()).toEqual([
      expect.objectContaining({
        command: 'halt',
        operator: `web:${s.login}`,
        operatorId: s.operatorId,
        reason,
      }),
    ]);
  });

  it('answers 404 to an operator calling show-conversation on the generic path and does not list it', async () => {
    const s = await sessionOf('OPERATOR');
    // 신고·멈춤·이의가 없는 보통 대화방. 설계 6.2에 따라 웹에서는 열 수 없어야 한다.
    const { id } = await seedFunded();
    const room = await prisma.conversation.create({
      data: { collaborationId: id, status: 'OPEN' },
    });
    const listed = ((await list(s).expect(200)).body as { name: string }[]).map(
      (c) => c.name,
    );
    expect(listed).not.toContain('show-conversation');
    expect(listed).not.toContain('post-note');
    const res = await run(s, 'show-conversation', {
      values: { conversation: room.id },
      reason: REASON,
    }).expect(404);
    expect(errorOf(res)).toMatchObject({
      code: 'NOT_FOUND',
      message: '모르는 명령이에요.',
    });
    await run(s, 'post-note', {
      values: { conversation: room.id, text: '운영팀입니다' },
      reason: REASON,
    }).expect(404);
    // 대화를 읽은 감사 기록이 남지 않았다(실행되지 않았다).
    expect(await prisma.opsAuditLog.count()).toBe(0);
  });

  it('rejects a reason with control characters before using the step-up code', async () => {
    const s = await sessionOf('ADMIN');
    const { id } = await seedFunded();
    const before = await lastStepOf(s.operatorId);
    for (const reason of [`${REASON}\u0000`, `${REASON}\n두 번째 줄`]) {
      const res = await run(s, 'force-refund', {
        values: { collaboration: id },
        reason,
        stepUpCode: totpAt(s.secret, stepOf(clock.now()) + 1),
      }).expect(400);
      expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    }
    await expectNoMoneyMoved(id, 'COUNTING');
    expect(await lastStepOf(s.operatorId)).toBe(before);
  });

  it('returns the rule message when the command is refused', async () => {
    const s = await sessionOf('ADMIN');
    const { id } = await seedFunded();
    await run(s, 'force-refund', {
      values: { collaboration: id },
      reason: REASON,
      stepUpCode: freshCode(s),
    }).expect(200);

    const again = await run(s, 'force-refund', {
      values: { collaboration: id },
      reason: REASON,
      stepUpCode: freshCode(s),
    }).expect(200);
    expect(resultOf(again)).toEqual({
      exitCode: 1,
      lines: [
        'REFUNDED 단계에서는 쓸 수 없어요. 돈을 보관 중인 FUNDED·COUNTING·HALTED 단계만 가능해요.',
      ],
    });
    expect(admin.pg.refunds).toHaveLength(1);
    expect(await prisma.refund.count()).toBe(1);
  });
});
