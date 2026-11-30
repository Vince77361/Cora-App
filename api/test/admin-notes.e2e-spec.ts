import { randomBytes, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import {
  CollaborationStage,
  ConversationStatus,
  OperatorRole,
  PrismaClient,
} from '@prisma/client';
import request from 'supertest';
import { newTotpSecret } from '../src/admin/admin/operator-credentials';
import { hashSessionToken } from '../src/admin/admin/operators.repository';
import { SecretBox } from '../src/core/common/crypto/secret-box';
import type { MessageNotifier } from '../src/collab/conversations/message-notifier';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { createOffer } from './helpers/create-offer';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import type { FakePushPort } from './support/fake-push.port';

const T0 = new Date('2026-12-01T03:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const HOST = 'admin.cora.test';
const ORIGIN = `http://${HOST}`;
const REASON = '신고 확인 뒤 양쪽에 안내';
const NOTE = '두 분 모두 연락처 교환은 삼가 주세요.';
const MEDIATE_DENIED = '신고나 분쟁이 있는 대화만 볼 수 있어요.';
const ROOM_CLOSED = '지금은 이 대화방에 메시지를 보낼 수 없어요.';
// 시험이 만드는 키다(실제 비밀값이 아니다). 파일에 쓰지 않고 이 실행의 process.env에만 둔다.
const TEST_TOTP_KEY = randomBytes(32).toString('base64');
const box = new SecretBox(TEST_TOTP_KEY);

const stepOf = (d: Date) => Math.floor(d.getTime() / 30_000);

interface AdminApp {
  app: INestApplication;
  clock: FakeClock;
  push: FakePushPort;
  notifier: MessageNotifier;
}

// AdminModule.register는 AppModule을 불러오는 순간 process.env를 읽어 굳는다(admin-commands.e2e-spec과 같은 방식).
// 값을 바꾸고 레지스트리를 비운 뒤 앱 모듈을 새로 불러와 실제 AppModule로 켜진 앱을 만든다.
// 연결 여부는 가짜(아무도 연결돼 있지 않다)라 운영팀 메시지의 푸시가 두 사람에게 가는지 FakePushPort로 본다.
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
    const pushModule = jest.requireActual<{
      PushPort: abstract new () => unknown;
    }>('../src/core/integrations/push/push.port');
    const notifierModule = jest.requireActual<{
      MessageNotifier: new (...args: never[]) => unknown;
    }>('../src/collab/conversations/message-notifier');
    const app = await helper.createTestApp([], { fakeRealtime: true });
    return {
      app,
      clock: app.get<FakeClock>(clockModule.Clock),
      push: app.get<FakePushPort>(pushModule.PushPort),
      notifier: app.get<MessageNotifier>(notifierModule.MessageNotifier),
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

interface Room {
  id: string;
  collaborationId: string;
  ownerId: string;
  creatorId: string;
}

// 관리자 웹의 대화 보기(W7)와 운영팀 메시지(설계 6장): 역할 → 열람 조건(신고·멈춤·이의) → Task 7의 명령 경로.
describe('admin web conversations and operator notes (e2e)', () => {
  let prisma: PrismaClient;
  let admin: AdminApp;

  const http = () => request(httpOf(admin.app));
  const read = (cookie: string, id: string, query = '') =>
    http()
      .get(`/admin/api/conversations/${id}${query}`)
      .set('Host', HOST)
      .set('Cookie', cookie);
  // 브라우저가 같은 출처에서 보내는 요청 모양.
  const note = (cookie: string, id: string, body: Record<string, unknown>) =>
    http()
      .post(`/admin/api/conversations/${id}/notes`)
      .set('Host', HOST)
      .set('Cookie', cookie)
      .set('X-Cora-Admin', '1')
      .set('Origin', ORIGIN)
      .send(body);
  const errorOf = (res: request.Response) =>
    (res.body as { error: { code: string; message: string } }).error;
  const resultOf = (res: request.Response) =>
    res.body as { exitCode: number; lines: string[] };

  // 운영자와 살아 있는 세션 행을 바로 만든다(로그인 흐름은 admin-auth 시험이 본다).
  async function sessionOf(
    role: OperatorRole,
  ): Promise<{ operatorId: string; cookie: string }> {
    const secret = newTotpSecret();
    const op = await prisma.operator.create({
      data: {
        login: `ops.${role.toLowerCase()}.${randomUUID().slice(0, 6)}`,
        displayName: `${role} 운영자`,
        role,
        passwordHash: 'not-used-in-this-test',
        totpSecretSealed: box.seal(secret),
        totpLastStep: BigInt(stepOf(admin.clock.now())),
      },
    });
    const token = randomBytes(32).toString('base64url');
    await prisma.operatorSession.create({
      data: {
        operatorId: op.id,
        tokenHash: hashSessionToken(token),
        lastSeenAt: admin.clock.now(),
        expiresAt: new Date(admin.clock.now().getTime() + 8 * HOUR),
        ip: '127.0.0.1',
      },
    });
    return { operatorId: op.id, cookie: `cora_admin=${token}` };
  }

  // 가게 오퍼 협업과 그 대화방(두 사람, 메시지 하나). 신고·멈춤·이의는 없다.
  async function seedRoom(
    opts: {
      status?: ConversationStatus;
      stage?: CollaborationStage;
    } = {},
  ): Promise<Room> {
    const ownerId = randomUUID();
    const creatorId = randomUUID();
    await prisma.user.create({ data: { id: ownerId, role: 'STORE' } });
    await prisma.user.create({ data: { id: creatorId, role: 'CREATOR' } });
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
    const offer = await createOffer(prisma, {
      storeId: store.id,
      creatorId,
      status: 'ACCEPTED',
      expiresAt: new Date(T0.getTime() + 7 * DAY),
      createdAt: T0,
      acceptedAt: T0,
    });
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: opts.stage ?? 'FUNDED',
        commissionerId: ownerId,
        creatorId,
        offerId: offer.id,
        storeId: store.id,
        terms: { format: 'REELS', pieces: 1 },
        settlementMethod: 'PER_VIEW',
        fundedAt: T0,
        submitDueAt: new Date(T0.getTime() + 14 * DAY),
      },
    });
    const room = await prisma.conversation.create({
      data: {
        collaborationId: collaboration.id,
        offerId: offer.id,
        status: opts.status ?? 'OPEN',
        closedReason: opts.status === 'CLOSED' ? 'BLOCKED' : null,
        lastSeq: 1,
        members: { create: [{ userId: ownerId }, { userId: creatorId }] },
      },
    });
    await prisma.message.create({
      data: {
        conversationId: room.id,
        seq: 1,
        senderId: creatorId,
        clientId: randomUUID(),
        kind: 'TEXT',
        text: '촬영은 언제 하면 될까요?',
      },
    });
    return {
      id: room.id,
      collaborationId: collaboration.id,
      ownerId,
      creatorId,
    };
  }

  // 다른 사람이 낸 신고. 처리 여부와 상관없이 열람 조건이 된다.
  async function report(
    targetKind: 'USER' | 'CONVERSATION',
    targetId: string,
    resolved = false,
  ) {
    const reporterId = randomUUID();
    await prisma.user.create({ data: { id: reporterId, role: 'CREATOR' } });
    await prisma.report.create({
      data: {
        reporterId,
        targetKind,
        targetId,
        reason: 'ABUSE',
        resolvedAt: resolved ? T0 : null,
        resolvedBy: resolved ? '김운영' : null,
      },
    });
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    process.env.ADMIN_TOTP_KEY = TEST_TOTP_KEY;
    admin = await createAdminApp(ON_ENV);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    admin.clock.set(T0);
    admin.push.sent.length = 0;
  });
  afterAll(async () => {
    await admin.app.close();
    await prisma.$disconnect();
    delete process.env.ADMIN_TOTP_KEY;
  });

  it('posts an operator note into an open room and records the audit', async () => {
    const s = await sessionOf('OPERATOR');
    const room = await seedRoom();
    await report('CONVERSATION', room.id);
    // 한 사람은 이 방의 알림을 꺼 두었다. 운영팀 메시지는 그래도 간다(설계 Q4).
    await prisma.conversationMember.updateMany({
      where: { conversationId: room.id, userId: room.ownerId },
      data: { mutedAt: T0 },
    });

    const res = await note(s.cookie, room.id, {
      text: `  ${NOTE}  `,
      reason: REASON,
    }).expect(200);
    expect(resultOf(res).exitCode).toBe(0);

    const lines = await prisma.message.findMany({
      where: { conversationId: room.id, kind: 'SYSTEM' },
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      seq: 2,
      senderId: null,
      systemCode: 'OPERATOR_NOTE',
      systemParams: { text: NOTE },
    });
    const audits = await prisma.opsAuditLog.findMany();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      command: 'post-note',
      collaborationId: room.collaborationId,
      operatorId: s.operatorId,
      reason: REASON,
      detail: { conversationId: room.id, length: Array.from(NOTE).length },
    });
    // 글은 메시지 행에만 있다(감사 기록에 사본을 두지 않는다).
    expect(JSON.stringify(audits[0])).not.toContain(NOTE);

    // 두 사람이 앱에서 보는 글(받는 사람마다 만든 안내 줄)과 푸시.
    await admin.notifier.flush();
    expect(admin.push.sent.map((p) => p.userId).sort()).toEqual(
      [room.ownerId, room.creatorId].sort(),
    );
    for (const sent of admin.push.sent) {
      expect(sent).toMatchObject({
        title: 'Cora 운영팀',
        body: 'Cora 운영팀이 메시지를 보냈어요.',
      });
    }
    const viewed = await read(s.cookie, room.id).expect(200);
    // 대화 보기에도 앱과 같은 문구로 보인다(저장된 코드·값 원문이 아니다, Ruling A14).
    const viewedText = resultOf(viewed).lines.join('\n');
    expect(viewedText).toContain(`[안내] Cora 운영팀: ${NOTE}`);
    expect(viewedText).not.toContain('[OPERATOR_NOTE]');
  });

  it('refuses an operator note in a closed or requested room', async () => {
    const s = await sessionOf('OPERATOR');
    for (const status of ['CLOSED', 'REQUESTED'] as const) {
      const room = await seedRoom({ status });
      await report('CONVERSATION', room.id);
      const res = await note(s.cookie, room.id, {
        text: NOTE,
        reason: REASON,
      }).expect(409);
      expect(errorOf(res)).toMatchObject({
        code: 'CONFLICT',
        message: ROOM_CLOSED,
      });
      expect(
        await prisma.message.count({
          where: { conversationId: room.id, kind: 'SYSTEM' },
        }),
      ).toBe(0);
    }
    expect(await prisma.opsAuditLog.count()).toBe(0);
  });

  it('forbids reading a room without a report, halt or dispute', async () => {
    const s = await sessionOf('OPERATOR');
    const room = await seedRoom();
    // 다른 방(다른 사람들)에 걸린 신고는 이 방을 열지 않는다.
    const other = await seedRoom();
    await report('CONVERSATION', other.id);
    for (const id of [room.id, randomUUID(), 'not-a-uuid']) {
      const res = await read(s.cookie, id).expect(403);
      expect(errorOf(res)).toMatchObject({
        code: 'FORBIDDEN',
        message: MEDIATE_DENIED,
      });
      const posted = await note(s.cookie, id, {
        text: NOTE,
        reason: REASON,
      }).expect(403);
      expect(errorOf(posted).message).toBe(MEDIATE_DENIED);
    }
    expect(await prisma.opsAuditLog.count()).toBe(0);
    expect(await prisma.message.count({ where: { kind: 'SYSTEM' } })).toBe(0);
  });

  it('allows reading a room whose member was reported', async () => {
    const s = await sessionOf('OPERATOR');
    const room = await seedRoom();
    // 처리된 신고도 조건이 된다(처리 여부 무관).
    await report('USER', room.creatorId, true);
    const res = await read(s.cookie, room.id, '?limit=10').expect(200);
    expect(resultOf(res).exitCode).toBe(0);
    expect(resultOf(res).lines[0]).toContain(room.id);
    expect(resultOf(res).lines[1]).toContain('촬영은 언제 하면 될까요?');
    const audits = await prisma.opsAuditLog.findMany();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      command: 'show-conversation',
      operatorId: s.operatorId,
      detail: { conversationId: room.id, limit: 10, messageCount: 1 },
    });
    // 한도 밖의 limit은 명령까지 가지 않는다.
    await read(s.cookie, room.id, '?limit=201').expect(400);
    await read(s.cookie, room.id, '?limit=0').expect(400);
  });

  it('allows reading a room whose collaboration is halted or whose settlement is disputed', async () => {
    const s = await sessionOf('OPERATOR');
    const halted = await seedRoom({ stage: 'HALTED' });
    await read(s.cookie, halted.id).expect(200);
    const disputed = await seedRoom({ stage: 'COUNTING' });
    await prisma.settlement.create({
      data: {
        collaborationId: disputed.collaborationId,
        payoutAmount: 0,
        refundAmount: 0,
        status: 'DISPUTED',
      },
    });
    await read(s.cookie, disputed.id).expect(200);
  });

  // canMediate 경계(T8 Minor 3). (가) 묶음이 방과 협업의 연결이나 신고 대상 종류를 바꿀 때 이 질의가 어긋나지 않게 묶어 둔다.
  it('opens an offer-stage room without a collaboration only through a report', async () => {
    const s = await sessionOf('OPERATOR');
    const room = await seedRoom();
    // 같은 가게가 다른 크리에이터에게 보낸 제안 단계 오퍼와 그 방(협업이 아직 없다, K5).
    const store = await prisma.store.findFirstOrThrow({
      where: { ownerId: room.ownerId },
    });
    const creatorId = randomUUID();
    await prisma.user.create({ data: { id: creatorId, role: 'CREATOR' } });
    const offer = await createOffer(prisma, {
      storeId: store.id,
      creatorId,
      status: 'SENT',
      expiresAt: new Date(T0.getTime() + 7 * DAY),
      createdAt: T0,
    });
    const offerRoom = await prisma.conversation.create({
      data: {
        offerId: offer.id,
        status: 'OPEN',
        members: {
          create: [{ userId: room.ownerId }, { userId: creatorId }],
        },
      },
    });
    await read(s.cookie, offerRoom.id).expect(403);
    await report('CONVERSATION', offerRoom.id);
    await read(s.cookie, offerRoom.id).expect(200);
  });

  it('does not open a room through a deleted report or a deleted halted collaboration', async () => {
    const s = await sessionOf('OPERATOR');
    const room = await seedRoom();
    await report('CONVERSATION', room.id);
    await report('USER', room.creatorId);
    await prisma.report.updateMany({ data: { deletedAt: T0 } });
    await read(s.cookie, room.id).expect(403);

    // 지운 협업은 멈춤이어도 방을 열지 않는다(M1).
    const halted = await seedRoom({ stage: 'HALTED' });
    await prisma.collaboration.update({
      where: { id: halted.collaborationId },
      data: { deletedAt: T0 },
    });
    const res = await read(s.cookie, halted.id).expect(403);
    expect(errorOf(res).message).toBe(MEDIATE_DENIED);
  });

  it('still opens a room through a report on a member who has left it', async () => {
    const s = await sessionOf('OPERATOR');
    const room = await seedRoom();
    // 신고된 뒤 방을 나간 사람도 그 방의 사람이다(canMediate가 멤버 행의 deleted_at을 거르지 않는다 — 지금 동작을 고정).
    await prisma.conversationMember.updateMany({
      where: { conversationId: room.id, userId: room.creatorId },
      data: { deletedAt: T0 },
    });
    await report('USER', room.creatorId);
    await read(s.cookie, room.id).expect(200);
  });

  it('forbids a viewer from reading conversations', async () => {
    const s = await sessionOf('VIEWER');
    const room = await seedRoom();
    await report('CONVERSATION', room.id);
    // 열람 조건이 맞는 방도, 조건이 없는 방도 같은 역할 거절이다(보는 사람이 방의 사정을 알지 못한다).
    const plain = await seedRoom();
    for (const id of [room.id, plain.id]) {
      const res = await read(s.cookie, id).expect(403);
      expect(errorOf(res)).toMatchObject({
        code: 'FORBIDDEN',
        message: '이 명령을 실행할 권한이 없어요.',
      });
      const posted = await note(s.cookie, id, {
        text: NOTE,
        reason: REASON,
      }).expect(403);
      expect(errorOf(posted).message).toBe('이 명령을 실행할 권한이 없어요.');
    }
    expect(await prisma.opsAuditLog.count()).toBe(0);
  });

  it('rejects an empty, over-long or control-character note before running the command', async () => {
    const s = await sessionOf('OPERATOR');
    const room = await seedRoom();
    await report('CONVERSATION', room.id);
    for (const text of ['   ', '가'.repeat(501), `${NOTE}\u0000`]) {
      const res = await note(s.cookie, room.id, {
        text,
        reason: REASON,
      }).expect(400);
      expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    }
    // 사유는 한 줄 5자 이상이다.
    await note(s.cookie, room.id, { text: NOTE, reason: '짧음' }).expect(400);
    await note(s.cookie, room.id, { text: NOTE }).expect(400);
    expect(await prisma.opsAuditLog.count()).toBe(0);
  });
});
