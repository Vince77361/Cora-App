import { randomBytes, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import {
  CollaborationKind,
  CollaborationStage,
  OperatorRole,
  PrismaClient,
} from '@prisma/client';
import request from 'supertest';
import { hashSessionToken } from '../src/admin/admin/operators.repository';
import { createOffer } from './helpers/create-offer';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';

const T0 = new Date('2026-12-01T03:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// 시험이 만드는 키다(실제 비밀값이 아니다). 파일에 쓰지 않고 이 실행의 process.env에만 둔다.
const TEST_TOTP_KEY = randomBytes(32).toString('base64');
const READ_PATHS = [
  '/admin/api/todo',
  '/admin/api/collaborations',
  `/admin/api/collaborations/${randomUUID()}`,
  '/admin/api/reports',
  '/admin/api/audit-logs',
];

interface AdminApp {
  app: INestApplication;
  clock: FakeClock;
  // 새 레지스트리의 OpsRunner(클래스 정체성이 달라 맨 위 import로는 app.get이 못 찾는다).
  showLines: (collaborationId: string) => Promise<string[]>;
}

// AdminModule.register는 AppModule을 불러오는 순간 process.env를 읽어 굳는다(admin-auth.e2e-spec과 같은 방식).
// 값을 바꾸고 레지스트리를 비운 뒤 앱 모듈을 새로 불러와 실제 AppModule로 켜진 앱을 만든다.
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
    const runnerModule = jest.requireActual<{
      OpsRunner: abstract new (...args: never[]) => {
        run: (argv: string[]) => Promise<{ output: string[] }>;
      };
    }>('../src/admin/ops/ops.runner');
    const app = await helper.createTestApp([]);
    return {
      app,
      clock: app.get<FakeClock>(clockModule.Clock),
      showLines: async (id) =>
        (
          await app
            .get(runnerModule.OpsRunner)
            .run(['show', `--collaboration=${id}`])
        ).output,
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

describe('admin web read API (e2e)', () => {
  let prisma: PrismaClient;
  let admin: AdminApp;
  let clock: FakeClock;

  const get = (path: string, cookie?: string) => {
    const req = request(httpOf(admin.app)).get(path);
    return cookie ? req.set('Cookie', cookie) : req;
  };

  // 설정 흐름은 admin-auth 시험이 확인한다. 여기서는 운영자와 살아 있는 세션 행을 바로 만들고 그 쿠키를 쓴다.
  async function sessionOf(role: OperatorRole): Promise<string> {
    const op = await prisma.operator.create({
      data: {
        login: `ops.${role.toLowerCase()}.${randomUUID().slice(0, 6)}`,
        displayName: `${role} 운영자`,
        role,
        passwordHash: 'not-used-in-this-test',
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
    return `cora_admin=${token}`;
  }

  async function newUser(role: 'STORE' | 'CREATOR') {
    const id = randomUUID();
    await prisma.user.create({ data: { id, role } });
    return id;
  }

  let storeOwnerId: string;
  let storeId: string;
  let creatorId: string;

  async function seedParties() {
    storeOwnerId = await newUser('STORE');
    creatorId = await newUser('CREATOR');
    await prisma.creatorProfile.create({
      data: { userId: creatorId, displayName: '성수 먹방러', nationwide: true },
    });
    const store = await prisma.store.create({
      data: {
        ownerId: storeOwnerId,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '하루 한 컵',
        neighborhood: '성수동',
        // 응답에 나오면 안 되는 값(주소 안 가짜 번호).
        address: '서울 성동구 연무장길 1 (010-0000-1111)',
        publishedAt: T0,
      },
    });
    storeId = store.id;
  }

  async function seedCollab(
    opts: {
      stage?: CollaborationStage;
      kind?: CollaborationKind;
      haltedReason?: string | null;
      voucherOnly?: boolean;
      submitDueAt?: Date | null;
      countingEndsAt?: Date | null;
    } = {},
  ) {
    const stage = opts.stage ?? 'FUNDED';
    return prisma.collaboration.create({
      data: {
        kind: opts.kind ?? 'STORE_OFFER',
        stage,
        commissionerId: storeOwnerId,
        creatorId,
        storeId,
        terms: {},
        settlementMethod: opts.voucherOnly ? 'NONE' : 'FIXED',
        fundedAt: T0,
        submitDueAt:
          opts.submitDueAt === undefined
            ? new Date(T0.getTime() + 14 * DAY)
            : opts.submitDueAt,
        countingEndsAt: opts.countingEndsAt ?? null,
        haltedReason:
          opts.haltedReason === undefined
            ? stage === 'HALTED'
              ? 'OPERATOR_HALT'
              : null
            : opts.haltedReason,
        stageBeforeHalt: stage === 'HALTED' ? 'COUNTING' : null,
      },
    });
  }

  async function seedReport(opts: {
    resolved?: boolean;
    detail?: string;
    conversationId?: string;
  }) {
    const reporterId = await newUser('CREATOR');
    return prisma.report.create({
      data: {
        reporterId,
        targetKind: opts.conversationId ? 'CONVERSATION' : 'USER',
        targetId: opts.conversationId ?? storeOwnerId,
        reason: 'ABUSE',
        detail: opts.detail ?? '대화에서 욕설을 했어요.',
        resolvedAt: opts.resolved ? T0 : null,
        resolvedBy: opts.resolved ? '김운영' : null,
      },
    });
  }

  type Group<T> = { count: number; items: T[] };
  type Row = {
    id: string;
    stage: string;
    stageLabel: string;
    title: string;
    dueAt: string | null;
  };
  type Todo = Record<string, Group<{ id: string }>> & {
    haltedCollaborations: Group<Row>;
    deliveryDisputes: Group<Row>;
    openReports: Group<{ id: string; detail: string | null }>;
    payoutsToRetry: Group<{ id: string; collaborationId: string }>;
  };
  const ids = (group: Group<{ id: string }>) =>
    group.items.map((i) => i.id).sort();

  beforeAll(async () => {
    prisma = new PrismaClient();
    admin = await createAdminApp(ON_ENV);
    clock = admin.clock;
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(T0);
    await seedParties();
  });
  afterAll(async () => {
    await admin.app.close();
    await prisma.$disconnect();
  });

  it('lists halted collaborations, open reports and failed payouts in the todo', async () => {
    const cookie = await sessionOf('VIEWER');
    const halted = await seedCollab({ stage: 'HALTED' });
    // 사유가 비어 있는 멈춤도 멈춘 협업 묶음에 든다(사유 비교가 NULL을 빼지 않게).
    const haltedNoReason = await seedCollab({
      stage: 'HALTED',
      haltedReason: null,
    });
    await seedCollab({ stage: 'COUNTING' });
    const open = await seedReport({});
    await seedReport({ resolved: true });
    const paid = await seedCollab({ stage: 'SETTLED' });
    const payout = (status: 'PENDING' | 'DONE' | 'FAILED', at: Date) =>
      prisma.payout.create({
        data: {
          collaborationId: paid.id,
          amount: 27000,
          status,
          idempotencyKey: randomUUID(),
          scheduledFor: at,
        },
      });
    const failed = await payout('FAILED', new Date(T0.getTime() + DAY));
    const overdue = await payout('PENDING', new Date(T0.getTime() - HOUR));
    await payout('PENDING', new Date(T0.getTime() + DAY));
    await payout('DONE', new Date(T0.getTime() - DAY));
    const refund = await prisma.refund.create({
      data: {
        collaborationId: paid.id,
        amount: 3000,
        status: 'FAILED',
        idempotencyKey: randomUUID(),
      },
    });
    await prisma.refund.create({
      data: {
        collaborationId: paid.id,
        amount: 3000,
        status: 'DONE',
        idempotencyKey: randomUUID(),
      },
    });
    await prisma.settlement.create({
      data: {
        collaborationId: halted.id,
        payoutAmount: 0,
        refundAmount: 0,
        status: 'DISPUTED',
      },
    });
    await prisma.settlement.create({
      data: {
        collaborationId: haltedNoReason.id,
        payoutAmount: 0,
        refundAmount: 0,
        status: 'UNCONFIRMED',
        evidenceSource: 'CAPTURE',
        confirmDueAt: new Date(T0.getTime() + DAY),
      },
    });

    const res = await get('/admin/api/todo', cookie).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const todo = res.body as Todo;
    expect(Object.keys(todo).sort()).toEqual(
      [
        'deliveryDisputes',
        'disputedSettlements',
        'haltedCollaborations',
        'openReports',
        'payoutsToRetry',
        'refundsToRetry',
        'unconfirmedCaptureSettlements',
      ].sort(),
    );
    expect(todo.haltedCollaborations.count).toBe(2);
    expect(ids(todo.haltedCollaborations)).toEqual(
      [halted.id, haltedNoReason.id].sort(),
    );
    expect(todo.haltedCollaborations.items[0]).toMatchObject({
      stage: 'HALTED',
      stageLabel: '멈춤',
      title: '하루 한 컵',
    });
    expect(todo.openReports).toMatchObject({ count: 1 });
    expect(ids(todo.openReports)).toEqual([open.id]);
    expect(todo.payoutsToRetry.count).toBe(2);
    expect(ids(todo.payoutsToRetry)).toEqual([failed.id, overdue.id].sort());
    expect(todo.payoutsToRetry.items[0].collaborationId).toBe(paid.id);
    expect(todo.refundsToRetry.count).toBe(1);
    expect(ids(todo.refundsToRetry)).toEqual([refund.id]);
    expect(todo.disputedSettlements.count).toBe(1);
    expect(todo.unconfirmedCaptureSettlements.count).toBe(1);
    expect(todo.deliveryDisputes).toEqual({ count: 0, items: [] });
  });

  // 소프트 삭제된 협업(광고주 통합이 지운 옛 브랜드 협업)의 돈 행은 처리할 수 없으니 할 일에서 뺀다(Ruling 23). 행은 그대로 둔다.
  it('leaves the money rows of a deleted collaboration out of the todo and keeps those of a live store collaboration', async () => {
    const cookie = await sessionOf('VIEWER');
    const live = await seedCollab({ stage: 'SETTLED' });
    const liveDisputed = await seedCollab({ stage: 'HALTED' });
    const liveCapture = await seedCollab({ stage: 'COUNTING' });
    const gone = await seedCollab({ stage: 'SETTLED' });
    const goneDisputed = await seedCollab({ stage: 'HALTED' });
    const goneCapture = await seedCollab({ stage: 'COUNTING' });
    const moneyRows = async (
      paid: { id: string },
      disputed: { id: string },
      capture: { id: string },
    ) => {
      const payout = (status: 'PENDING' | 'FAILED', at: Date) =>
        prisma.payout.create({
          data: {
            collaborationId: paid.id,
            amount: 27000,
            status,
            idempotencyKey: randomUUID(),
            scheduledFor: at,
          },
        });
      const failed = await payout('FAILED', new Date(T0.getTime() + DAY));
      const overdue = await payout('PENDING', new Date(T0.getTime() - HOUR));
      const refund = await prisma.refund.create({
        data: {
          collaborationId: paid.id,
          amount: 3000,
          status: 'FAILED',
          idempotencyKey: randomUUID(),
        },
      });
      const disputedSettlement = await prisma.settlement.create({
        data: {
          collaborationId: disputed.id,
          payoutAmount: 0,
          refundAmount: 0,
          status: 'DISPUTED',
        },
      });
      const captureSettlement = await prisma.settlement.create({
        data: {
          collaborationId: capture.id,
          payoutAmount: 0,
          refundAmount: 0,
          status: 'UNCONFIRMED',
          evidenceSource: 'CAPTURE',
          confirmDueAt: new Date(T0.getTime() + DAY),
        },
      });
      return {
        payouts: [failed.id, overdue.id].sort(),
        refund: refund.id,
        disputed: disputedSettlement.id,
        capture: captureSettlement.id,
      };
    };
    const kept = await moneyRows(live, liveDisputed, liveCapture);
    await moneyRows(gone, goneDisputed, goneCapture);
    await prisma.collaboration.updateMany({
      where: { id: { in: [gone.id, goneDisputed.id, goneCapture.id] } },
      data: { deletedAt: T0 },
    });

    const todo = (await get('/admin/api/todo', cookie).expect(200))
      .body as Todo;
    expect(todo.payoutsToRetry.count).toBe(2);
    expect(ids(todo.payoutsToRetry)).toEqual(kept.payouts);
    expect(todo.refundsToRetry.count).toBe(1);
    expect(ids(todo.refundsToRetry)).toEqual([kept.refund]);
    expect(todo.disputedSettlements.count).toBe(1);
    expect(ids(todo.disputedSettlements)).toEqual([kept.disputed]);
    expect(todo.unconfirmedCaptureSettlements.count).toBe(1);
    expect(ids(todo.unconfirmedCaptureSettlements)).toEqual([kept.capture]);
    // 행은 지우지 않는다.
    expect(await prisma.payout.count()).toBe(4);
    expect(await prisma.refund.count()).toBe(2);
    expect(await prisma.settlement.count()).toBe(4);
  });

  it('lists a delivery dispute in its own todo group and not in the halted group', async () => {
    const cookie = await sessionOf('VIEWER');
    const disputed = await seedCollab({
      stage: 'HALTED',
      haltedReason: 'DELIVERY_DISPUTED',
    });
    await prisma.deliveryConfirmation.create({
      data: {
        collaborationId: disputed.id,
        status: 'DISPUTED',
        confirmDueAt: new Date(T0.getTime() + DAY),
        disputeReason: 'NOT_AS_AGREED',
        disputedAt: T0,
      },
    });
    const halted = await seedCollab({ stage: 'HALTED' });

    const todo = (await get('/admin/api/todo', cookie).expect(200))
      .body as Todo;
    expect(todo.deliveryDisputes.count).toBe(1);
    expect(ids(todo.deliveryDisputes)).toEqual([disputed.id]);
    expect(todo.haltedCollaborations.count).toBe(1);
    expect(ids(todo.haltedCollaborations)).toEqual([halted.id]);
  });

  it('shows the confirm due time as the deadline of a voucher only collaboration waiting for delivery confirmation', async () => {
    const cookie = await sessionOf('VIEWER');
    const confirmDueAt = new Date(T0.getTime() + 3 * DAY);
    const voucher = await seedCollab({
      stage: 'COUNTING',
      voucherOnly: true,
      countingEndsAt: null,
    });
    await prisma.deliveryConfirmation.create({
      data: { collaborationId: voucher.id, status: 'PENDING', confirmDueAt },
    });
    // 확인이 끝난 집계 중 협업은 집계 끝 시각이 기한이고 꼬리가 붙지 않는다.
    const countingEndsAt = new Date(T0.getTime() + 7 * DAY);
    const counting = await seedCollab({ stage: 'COUNTING', countingEndsAt });
    await prisma.deliveryConfirmation.create({
      data: {
        collaborationId: counting.id,
        status: 'CONFIRMED',
        confirmDueAt,
        confirmedAt: T0,
        confirmedBy: 'COMMISSIONER',
      },
    });
    const funded = await seedCollab({ stage: 'FUNDED' });

    const res = await get('/admin/api/collaborations', cookie).expect(200);
    const rows = (res.body as { items: Row[] }).items;
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(voucher.id)).toMatchObject({
      stage: 'COUNTING',
      stageLabel: '집계 중 · 납품 확인 대기',
      dueAt: confirmDueAt.toISOString(),
    });
    expect(byId.get(counting.id)).toMatchObject({
      stageLabel: '집계 중',
      dueAt: countingEndsAt.toISOString(),
    });
    expect(byId.get(funded.id)).toMatchObject({
      dueAt: funded.submitDueAt!.toISOString(),
    });
  });

  it('pages collaborations by cursor and filters by stage', async () => {
    const cookie = await sessionOf('VIEWER');
    // 52개 진행 중 + 멈춤 2개 + 끝남 1개 = 55개. 한 쪽은 50개다.
    await prisma.collaboration.createMany({
      data: Array.from({ length: 52 }, () => ({
        kind: 'STORE_OFFER' as const,
        stage: 'FUNDED' as const,
        commissionerId: storeOwnerId,
        creatorId,
        storeId,
        terms: {},
        settlementMethod: 'FIXED' as const,
      })),
    });
    const h1 = await seedCollab({ stage: 'HALTED' });
    const h2 = await seedCollab({
      stage: 'HALTED',
      haltedReason: 'DELIVERY_DISPUTED',
    });
    const done = await seedCollab({ stage: 'SETTLED' });

    type Page = { items: Row[]; nextCursor: string | null };
    const first = (await get('/admin/api/collaborations', cookie).expect(200))
      .body as Page;
    expect(first.items).toHaveLength(50);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = (
      await get(
        `/admin/api/collaborations?cursor=${encodeURIComponent(first.nextCursor!)}`,
        cookie,
      ).expect(200)
    ).body as Page;
    expect(second.items).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    const all = [...first.items, ...second.items].map((r) => r.id);
    expect(new Set(all).size).toBe(55);

    const halted = (
      await get('/admin/api/collaborations?stage=halted', cookie).expect(200)
    ).body as Page;
    expect(halted.items.map((r) => r.id).sort()).toEqual([h1.id, h2.id].sort());
    const ended = (
      await get('/admin/api/collaborations?stage=ended', cookie).expect(200)
    ).body as Page;
    expect(ended.items.map((r) => r.id)).toEqual([done.id]);
    const active = (
      await get('/admin/api/collaborations?stage=active', cookie).expect(200)
    ).body as Page;
    expect(active.items).toHaveLength(50);
    expect(active.items.every((r) => r.stage === 'FUNDED')).toBe(true);

    // id 앞부분 검색(대문자로 쳐도 찾는다).
    const byPrefix = (
      await get(
        `/admin/api/collaborations?q=${h1.id.slice(0, 8).toUpperCase()}`,
        cookie,
      ).expect(200)
    ).body as Page;
    expect(byPrefix.items.map((r) => r.id)).toEqual([h1.id]);

    await get('/admin/api/collaborations?stage=FUNDED', cookie).expect(400);
    await get('/admin/api/collaborations?q=abc%25', cookie).expect(400);
    await get('/admin/api/collaborations?cursor=not-a-cursor', cookie).expect(
      400,
    );
    await get('/admin/api/collaborations?name=x', cookie).expect(400);
  });

  it('lists collaborations without reading campaign or brand names', async () => {
    const cookie = await sessionOf('VIEWER');
    const store = await seedCollab({ stage: 'HALTED' });
    // 통합 마이그레이션이 남긴 옛 브랜드 협업: 맡긴 쪽은 역할이 빈 옛 브랜드 계정이고 행은 소프트 삭제됐다.
    const oldBrandOwner = randomUUID();
    await prisma.user.create({ data: { id: oldBrandOwner } });
    const oldBrand = await prisma.collaboration.create({
      data: {
        kind: 'BRAND_CONTRACT',
        stage: 'HALTED',
        stageBeforeHalt: 'PUBLISHED',
        haltedReason: 'OPERATOR_HALT',
        commissionerId: oldBrandOwner,
        creatorId,
        terms: {},
        settlementMethod: 'FIXED',
        fundedAt: T0,
        deletedAt: T0,
      },
    });

    type Page = { items: Row[]; nextCursor: string | null };
    const page = (await get('/admin/api/collaborations', cookie).expect(200))
      .body as Page;
    expect(page.items.map((r) => [r.id, r.title])).toEqual([
      [store.id, '하루 한 컵'],
    ]);
    const todo = (await get('/admin/api/todo', cookie).expect(200))
      .body as Todo;
    expect(todo.haltedCollaborations.items.map((r) => r.id)).toEqual([
      store.id,
    ]);
    expect(todo.haltedCollaborations.items[0].title).toBe('하루 한 컵');
    await get(`/admin/api/collaborations/${oldBrand.id}`, cookie).expect(404);
  });

  it('returns the show output lines for a collaboration', async () => {
    const cookie = await sessionOf('VIEWER');
    const c = await seedCollab({ stage: 'HALTED' });
    await prisma.payment.create({
      data: {
        collaborationId: c.id,
        amountEscrow: 30000,
        amountFee: 3000,
        feeRate: 10,
        method: 'CARD',
        status: 'APPROVED',
        pgTransactionId: `pg-${randomUUID()}`,
        requestedAt: T0,
        approvedAt: T0,
      },
    });
    const audit = await prisma.opsAuditLog.create({
      data: {
        command: 'halt',
        collaborationId: c.id,
        operator: '김운영',
        reason: '신고 확인 중',
        detail: {},
      },
    });
    const room = await prisma.conversation.create({
      data: { collaborationId: c.id, status: 'OPEN' },
    });

    const res = await get(`/admin/api/collaborations/${c.id}`, cookie).expect(
      200,
    );
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.body as {
      row: Row & { escrowAmount: number | null };
      haltedReason: string | null;
      showLines: string[];
      audit: { id: string; command: string; reason: string }[];
      conversationId: string | null;
    };
    expect(body.showLines).toEqual(await admin.showLines(c.id));
    expect(body.showLines[0]).toBe(`협업 ${c.id}`);
    expect(body.row).toMatchObject({
      id: c.id,
      stageLabel: '멈춤',
      escrowAmount: 30000,
    });
    expect(body.haltedReason).toBe('OPERATOR_HALT');
    expect(body.audit).toEqual([
      expect.objectContaining({
        id: audit.id,
        command: 'halt',
        reason: '신고 확인 중',
      }),
    ]);
    expect(body.conversationId).toBe(room.id);

    // 보관액은 보관을 시작시킨 결제(PG 거래가 있고 승인 시각 = 보관 시작)만 근거로 한다. 아니면 null이다.
    const escrowOf = async (id: string) =>
      (
        (await get(`/admin/api/collaborations/${id}`, cookie).expect(200))
          .body as { row: { escrowAmount: number | null } }
      ).row.escrowAmount;
    const approved = (
      collaborationId: string,
      over: { approvedAt: Date; pgTransactionId: string | null },
    ) =>
      prisma.payment.create({
        data: {
          collaborationId,
          amountEscrow: 50000,
          amountFee: 5000,
          feeRate: 10,
          method: 'CARD',
          status: 'APPROVED',
          requestedAt: T0,
          ...over,
        },
      });
    const lateOnly = await seedCollab({});
    await approved(lateOnly.id, {
      approvedAt: new Date(T0.getTime() + HOUR),
      pgTransactionId: `pg-${randomUUID()}`,
    });
    expect(await escrowOf(lateOnly.id)).toBeNull();
    const noPg = await seedCollab({});
    await approved(noPg.id, { approvedAt: T0, pgTransactionId: null });
    expect(await escrowOf(noPg.id)).toBeNull();

    await get(`/admin/api/collaborations/${randomUUID()}`, cookie).expect(404);
    await get('/admin/api/collaborations/not-a-uuid', cookie).expect(400);
  });

  it('hides the reporter note from a viewer', async () => {
    const c = await seedCollab({ stage: 'HALTED' });
    const room = await prisma.conversation.create({
      data: { collaborationId: c.id, status: 'OPEN' },
    });
    const report = await seedReport({
      conversationId: room.id,
      detail: '반말과 욕설을 했어요.',
    });
    type ReportRow = {
      id: string;
      targetKind: string;
      reason: string;
      collaborationId: string | null;
      conversationId: string | null;
      detail: string | null;
    };
    const reportsOf = async (cookie: string) =>
      (
        (await get('/admin/api/reports?resolved=false', cookie).expect(200))
          .body as { items: ReportRow[] }
      ).items;

    const viewer = await sessionOf('VIEWER');
    expect(await reportsOf(viewer)).toEqual([
      expect.objectContaining({
        id: report.id,
        targetKind: 'CONVERSATION',
        reason: 'ABUSE',
        collaborationId: c.id,
        conversationId: room.id,
        detail: null,
      }),
    ]);
    const viewerTodo = (await get('/admin/api/todo', viewer).expect(200))
      .body as Todo;
    expect(viewerTodo.openReports.items[0].detail).toBeNull();

    const operator = await sessionOf('OPERATOR');
    expect((await reportsOf(operator))[0].detail).toBe('반말과 욕설을 했어요.');
    const operatorTodo = (await get('/admin/api/todo', operator).expect(200))
      .body as Todo;
    expect(operatorTodo.openReports.items[0].detail).toBe(
      '반말과 욕설을 했어요.',
    );

    // 처리된 신고는 다른 탭에 있다.
    const resolved = (
      await get('/admin/api/reports?resolved=true', operator).expect(200)
    ).body as { items: ReportRow[] };
    expect(resolved.items).toEqual([]);
    await get('/admin/api/reports?resolved=maybe', operator).expect(400);
  });

  it('gives the room id of a conversation report even for an offer-stage room without a collaboration', async () => {
    // 제안 단계의 오퍼 방(협업 없음)은 이 id로만 대화 보기에 닿는다(Ruling A11 개정).
    const creatorId = await newUser('CREATOR');
    const offer = await createOffer(prisma, {
      storeId,
      creatorId,
      status: 'SENT',
      expiresAt: new Date(T0.getTime() + 7 * DAY),
    });
    const room = await prisma.conversation.create({
      data: { offerId: offer.id, status: 'OPEN' },
    });
    const roomReport = await seedReport({ conversationId: room.id });
    const userReport = await seedReport({});
    const items = (
      (
        await get(
          '/admin/api/reports?resolved=false',
          await sessionOf('VIEWER'),
        ).expect(200)
      ).body as {
        items: {
          id: string;
          collaborationId: string | null;
          conversationId: string | null;
        }[];
      }
    ).items;
    expect(items.find((r) => r.id === roomReport.id)).toMatchObject({
      collaborationId: null,
      conversationId: room.id,
    });
    expect(items.find((r) => r.id === userReport.id)).toMatchObject({
      collaborationId: null,
      conversationId: null,
    });
  });

  it('never includes phone numbers, emails or account numbers', async () => {
    const cookie = await sessionOf('ADMIN');
    const c = await seedCollab({ stage: 'HALTED' });
    const room = await prisma.conversation.create({
      data: { collaborationId: c.id, status: 'OPEN' },
    });
    // 신고자가 글에 연락처를 적어도 응답에는 가려서 낸다.
    await seedReport({
      conversationId: room.id,
      detail: '자기 번호 010-0000-2222로 따로 연락하래요. 메일 bad@example.com',
    });
    await seedReport({ resolved: true, detail: '010 0000 3333 계좌로 입금' });
    await prisma.payoutAccount.create({
      data: {
        creatorId,
        bankCode: '004',
        accountNumberEnc: 'sealed-not-real',
        accountLast4: '4444',
        holderName: '010-0000-4444',
      },
    });
    await prisma.payout.create({
      data: {
        collaborationId: c.id,
        amount: 27000,
        status: 'FAILED',
        idempotencyKey: randomUUID(),
        scheduledFor: T0,
      },
    });
    await prisma.opsAuditLog.create({
      data: {
        command: 'halt',
        collaborationId: c.id,
        operator: '김운영',
        reason: '신고 확인 중',
        detail: { note: '010-0000-5555' },
      },
    });

    const bodies = await Promise.all(
      [
        '/admin/api/todo',
        '/admin/api/collaborations',
        `/admin/api/collaborations/${c.id}`,
        '/admin/api/reports?resolved=false',
        '/admin/api/reports?resolved=true',
        '/admin/api/audit-logs',
      ].map(async (path) =>
        JSON.stringify((await get(path, cookie).expect(200)).body),
      ),
    );
    const all = bodies.join('\n');
    expect(all).not.toMatch(/010[-\s.]?0000/);
    expect(all).not.toMatch(/@example\.com/);
    expect(all).not.toContain('sealed-not-real');
    expect(all).not.toContain('연무장길');
    // 가린 자리는 남는다(운영자가 연락처가 적혀 있었다는 사실은 본다).
    expect(all).toContain('[연락처 가림]');

    // 정산 이의 사유(사용자가 쓴 글)는 show 출력에서 VIEWER에게만 가린다. CLI 출력과 운영자 화면은 원문 그대로다.
    const disputedCollab = await seedCollab({ stage: 'COUNTING' });
    const disputeReason =
      '조회수가 이상해요. 010-0000-6666이나 dispute@example.com으로 연락 주세요';
    await prisma.settlementDispute.create({
      data: {
        collaborationId: disputedCollab.id,
        raisedById: creatorId,
        reason: disputeReason,
      },
    });
    const detailOf = async (role: OperatorRole) => {
      const res = await get(
        `/admin/api/collaborations/${disputedCollab.id}`,
        await sessionOf(role),
      ).expect(200);
      return res.body as { showLines: string[] };
    };
    const viewerDetail = await detailOf('VIEWER');
    const viewerJson = JSON.stringify(viewerDetail);
    expect(viewerJson).not.toMatch(/010[-\s.]?0000/);
    expect(viewerJson).not.toMatch(/@example\.com/);
    expect(viewerDetail.showLines.join('\n')).toContain(
      '사유: (운영자만 볼 수 있어요)',
    );
    const operatorDetail = await detailOf('OPERATOR');
    expect(operatorDetail.showLines.join('\n')).toContain(
      `사유: ${disputeReason}`,
    );
    expect(operatorDetail.showLines).toEqual(
      await admin.showLines(disputedCollab.id),
    );
  });

  it('answers 401 without a session', async () => {
    for (const path of READ_PATHS) {
      const res = await get(path).expect(401);
      expect(res.headers['cache-control']).toBe('no-store');
      // 앱 사용자 토큰으로는 들어올 수 없다.
      await request(httpOf(admin.app))
        .get(path)
        .set('Authorization', 'Bearer user-a')
        .expect(401);
    }
  });

  it('lists audit logs from the newest, a hundred a page', async () => {
    const cookie = await sessionOf('VIEWER');
    const c = await seedCollab({});
    await prisma.opsAuditLog.createMany({
      data: Array.from({ length: 101 }, (_, i) => ({
        command: 'show-conversation',
        collaborationId: c.id,
        operator: 'web:ops.kim',
        reason: `확인 ${i}`,
        detail: {},
        createdAt: new Date(T0.getTime() + i * 1000),
      })),
    });
    type Page = {
      items: { reason: string; createdAt: string }[];
      nextCursor: string | null;
    };
    const first = (await get('/admin/api/audit-logs', cookie).expect(200))
      .body as Page;
    expect(first.items).toHaveLength(100);
    expect(first.items[0].reason).toBe('확인 100');
    const second = (
      await get(
        `/admin/api/audit-logs?cursor=${encodeURIComponent(first.nextCursor!)}`,
        cookie,
      ).expect(200)
    ).body as Page;
    expect(second.items.map((i) => i.reason)).toEqual(['확인 0']);
    expect(second.nextCursor).toBeNull();
  });
});
