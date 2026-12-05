import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { CollaborationStage, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { OperatorAlertPort } from '../src/core/integrations/operator-alert/operator-alert.port';
import { PushPort } from '../src/core/integrations/push/push.port';
import { JobScheduler } from '../src/core/jobs/job-scheduler';
import { OffersService } from '../src/collab/offers/offers.service';
import { OpsRunner } from '../src/admin/ops/ops.runner';
import { RealtimePublisher } from '../src/core/realtime/realtime-publisher';
import { settleJobKey } from '../src/money/settlements/job-keys';
import { seedBidCreator } from './helpers/bids';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { createOffer } from './helpers/create-offer';
import { flushMessages } from './helpers/flush-messages';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeJobScheduler } from './support/fake-job-scheduler';
import { FakePushPort } from './support/fake-push.port';
import { FakeRealtimePublisher } from './support/fake-realtime-publisher';
import { OTHER, STRANGER, USER_A } from './support/fake-token-verifier';

const authA = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
const T0 = new Date('2026-12-01T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
const HELD_MESSAGE = '진행 중인 협업이 있어요. 문의하기로 알려 주세요.';

jest.setTimeout(60000);

interface Seeded {
  collaborationId: string;
  roomId: string;
}

// user-a(맡기는 쪽)와 user-b(크리에이터) 사이의 협업·방·계약을 DB에 바로 만들어 차단과 신고를 확인한다.
describe('safety (block and report)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let scheduler: FakeJobScheduler;
  let realtime: FakeRealtimePublisher;
  let push: FakePushPort;
  let alert: jest.SpyInstance;

  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;
  const block = (roomId: string, auth = authA) =>
    request(server).post(`/conversations/${roomId}/block`).set(auth);
  const report = (body: Record<string, unknown>, auth = authA) =>
    request(server)
      .post('/reports')
      .set(auth)
      .send({ reason: 'SPAM', ...body });
  const sendText = (roomId: string, auth: Record<string, string>) =>
    request(server)
      .post(`/conversations/${roomId}/messages`)
      .set(auth)
      .send({ clientId: randomUUID(), kind: 'TEXT', text: '안녕하세요' });
  const detail = async (roomId: string, auth: Record<string, string>) =>
    (
      await request(server)
        .get(`/conversations/${roomId}`)
        .set(auth)
        .expect(200)
    ).body as { status: string; blockedByMe: boolean; canSend: boolean };
  const alertOf = (index: number) =>
    (alert.mock.calls as [{ subject: string; body: string }][])[index][0];
  const collaborationOf = (id: string) =>
    prisma.collaboration.findUniqueOrThrow({ where: { id } });
  const roomOf = (id: string) =>
    prisma.conversation.findUniqueOrThrow({ where: { id } });

  // 가게 주인(user-a)과 크리에이터(user-b).
  async function seedParties() {
    await prisma.user.createMany({
      data: [
        { id: USER_A, role: 'STORE' },
        { id: OTHER, role: 'CREATOR' },
      ],
    });
    await prisma.creatorProfile.create({
      data: { userId: OTHER, displayName: '하루 한 컵', ...REGION },
    });
  }

  // 가게(user-a의 가게)와 크리에이터(user-b)의 오퍼·협업·방.
  async function storeOfA() {
    return (
      (await prisma.store.findUnique({ where: { ownerId: USER_A } })) ??
      (await prisma.store.create({
        data: {
          ownerId: USER_A,
          status: 'PUBLISHED',
          onboardingStep: 'DONE',
          name: '한그릇 라멘',
          ...REGION,
          defaultFormat: 'REELS',
          publishedAt: T0,
        },
      }))
    );
  }

  // offerRoom이면 방이 오퍼에도 붙어 있다(제안 단계에 열린 방에 수락으로 협업이 붙은 모습).
  // 끝난 협업의 오퍼는 닫혀 있다(closedAt): 같은 쌍의 열린 오퍼는 하나뿐이라, 끝난 협업은 여럿 둘 수 있다.
  // withoutOffer면 오퍼 없이 협업만 만든다: 같은 쌍에 돈이 보관 중인 협업이 둘 필요한 시험용이다.
  async function seedStoreCollab(
    stage: CollaborationStage,
    offerStatus: 'SENT' | 'ACCEPTED' = 'ACCEPTED',
    over: { offerRoom?: boolean; withoutOffer?: boolean } = {},
  ): Promise<Seeded & { offerId: string; storeId: string }> {
    const store = await storeOfA();
    const ended = ['SETTLED', 'CANCELLED', 'REFUNDED'].includes(stage);
    const offer = over.withoutOffer
      ? null
      : await createOffer(prisma, {
          storeId: store.id,
          creatorId: OTHER,
          voucherName: '식사권',
          voucherValue: 40000,
          voucherPeople: 2,
          fixedCash: 30000,
          status: offerStatus,
          expiresAt: new Date(T0.getTime() + 7 * DAY),
          createdAt: T0,
          acceptedAt: offerStatus === 'ACCEPTED' ? T0 : null,
          paymentDueAt:
            offerStatus === 'ACCEPTED' && stage === 'AWAITING_PAYMENT'
              ? new Date(T0.getTime() + 3 * DAY)
              : null,
          closedAt: ended ? T0 : null,
        });
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage,
        commissionerId: USER_A,
        creatorId: OTHER,
        offerId: offer?.id ?? null,
        storeId: store.id,
        terms: { format: 'REELS', pieces: 1, fixedCash: 30000 },
        settlementMethod: 'FIXED',
      },
    });
    const room = await prisma.conversation.create({
      data: {
        collaborationId: collaboration.id,
        offerId: over.offerRoom ? (offer?.id ?? null) : null,
        status: 'OPEN',
        members: { create: [{ userId: USER_A }, { userId: OTHER }] },
      },
    });
    return {
      collaborationId: collaboration.id,
      roomId: room.id,
      offerId: offer?.id ?? '',
      storeId: store.id,
    };
  }

  // 제안 단계의 오퍼(사장님이 판본 1을 보내 크리에이터 차례)와 그 방. 방에는 협업이 없다.
  async function seedOfferRoom(): Promise<{ offerId: string; roomId: string }> {
    const store = await storeOfA();
    const offer = await createOffer(prisma, {
      storeId: store.id,
      creatorId: OTHER,
      voucherName: '식사권',
      voucherValue: 40000,
      voucherPeople: 2,
      status: 'SENT',
      expiresAt: new Date(T0.getTime() + 7 * DAY),
      createdAt: T0,
    });
    const room = await prisma.conversation.create({
      data: {
        offerId: offer.id,
        status: 'OPEN',
        members: { create: [{ userId: USER_A }, { userId: OTHER }] },
      },
    });
    return { offerId: offer.id, roomId: room.id };
  }

  // 두 사람과 무관한 방(user-c의 것도 아닌 제3자 둘).
  async function seedStrangersRoom(): Promise<{
    roomId: string;
    ownerId: string;
    creatorId: string;
  }> {
    const [ownerId, creatorId] = [randomUUID(), randomUUID()];
    await prisma.user.createMany({
      data: [
        { id: ownerId, role: 'STORE' },
        { id: creatorId, role: 'CREATOR' },
      ],
    });
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'FUNDED',
        commissionerId: ownerId,
        creatorId,
        terms: { format: 'REELS', pieces: 1, fixedCash: 30000 },
        settlementMethod: 'FIXED',
      },
    });
    const room = await prisma.conversation.create({
      data: {
        collaborationId: collaboration.id,
        status: 'OPEN',
        members: { create: [{ userId: ownerId }, { userId: creatorId }] },
      },
    });
    return { roomId: room.id, ownerId, creatorId };
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp([], { fakeRealtime: true });
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
    scheduler = app.get<FakeJobScheduler>(JobScheduler);
    realtime = app.get<FakeRealtimePublisher>(RealtimePublisher);
    push = app.get<FakePushPort>(PushPort);
    alert = jest
      .spyOn(app.get(OperatorAlertPort), 'alert')
      .mockResolvedValue(undefined);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(T0);
    scheduler.jobs.length = 0;
    realtime.sent.length = 0;
    push.sent.length = 0;
    alert.mockClear();
  });
  afterAll(async () => {
    alert.mockRestore();
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token', async () => {
    await request(server)
      .post(`/conversations/${randomUUID()}/block`)
      .expect(401);
    await request(server).post('/reports').expect(401);
  });

  // 결제 행을 바로 만든다.
  const insertPayment = (
    collaborationId: string,
    status: 'PENDING' | 'FAILED' | 'CANCELLED',
    requestedAt: Date,
  ) =>
    prisma.payment.create({
      data: {
        collaborationId,
        amountEscrow: 300000,
        amountFee: 30000,
        feeRate: 10,
        method: 'CARD',
        status,
        requestedAt,
      },
    });

  describe('block', () => {
    it('refuses to block while money is held in any collaboration between the two', async () => {
      await seedParties();
      // 끝난 협업과 결제한(돈이 보관 중인) 협업이 함께 있다. 하나라도 보관 중이면 전부 그대로다.
      const settled = await seedStoreCollab('SETTLED');
      await seedStoreCollab('FUNDED');
      const res = await block(settled.roomId).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect(messageOf(res)).toBe(HELD_MESSAGE);
      expect(await prisma.block.count()).toBe(0);
      expect((await collaborationOf(settled.collaborationId)).stage).toBe(
        'SETTLED',
      );
      expect((await roomOf(settled.roomId)).status).toBe('OPEN');
      // 멈춘 협업도 돈이 보관 중이다.
      await prisma.collaboration.updateMany({
        where: { stage: 'FUNDED' },
        data: { stage: 'HALTED', stageBeforeHalt: 'FUNDED' },
      });
      await block(settled.roomId, authB).expect(409);
      expect(await prisma.block.count()).toBe(0);
    });

    it('refuses to block a store collaboration that was paid', async () => {
      await seedParties();
      const funded = await seedStoreCollab('FUNDED');
      const res = await block(funded.roomId, authB).expect(409);
      expect(messageOf(res)).toBe(HELD_MESSAGE);
      expect(await prisma.block.count()).toBe(0);
      expect(
        (
          await prisma.offer.findUniqueOrThrow({
            where: { id: funded.offerId },
          })
        ).status,
      ).toBe('ACCEPTED');
    });

    it('closes every conversation between the two and rejects sends from both sides', async () => {
      await seedParties();
      const first = await seedStoreCollab('SETTLED');
      const second = await seedStoreCollab('SETTLED');
      const third = await seedOfferRoom();
      await sendText(first.roomId, authB).expect(201);
      const res = await block(first.roomId, authB).expect(200);
      expect(res.body).toMatchObject({
        id: first.roomId,
        status: 'CLOSED',
        blockedByMe: true,
        canSend: false,
      });
      for (const room of [first, second, third]) {
        expect(await roomOf(room.roomId)).toMatchObject({
          status: 'CLOSED',
          closedReason: 'BLOCKED',
        });
        await sendText(room.roomId, authA).expect(409);
        await sendText(room.roomId, authB).expect(409);
      }
      expect(await prisma.block.findMany()).toEqual([
        expect.objectContaining({ blockerId: OTHER, blockedId: USER_A }),
      ]);
    });

    it('shows the blocked side a closed room without saying who closed it', async () => {
      await seedParties();
      const room = await seedStoreCollab('SETTLED');
      await sendText(room.roomId, authA).expect(201);
      await flushMessages(app);
      push.sent.length = 0;
      realtime.sent.length = 0;
      await block(room.roomId, authB).expect(200);
      expect(await detail(room.roomId, authA)).toMatchObject({
        status: 'CLOSED',
        blockedByMe: false,
        canSend: false,
      });
      expect(await detail(room.roomId, authB)).toMatchObject({
        status: 'CLOSED',
        blockedByMe: true,
      });
      // 안내 줄도 알림도 푸시도 남기지 않는다: 차단 사실은 상대에게 보이지 않는다.
      const lines = await prisma.message.findMany({
        where: { conversationId: room.roomId },
      });
      expect(lines.map((m) => m.kind)).toEqual(['TEXT']);
      expect(await prisma.notification.count()).toBe(0);
      expect(push.sent).toEqual([]);
      // 두 사람의 화면은 닫힌 방을 다시 읽는다(메시지 이벤트는 없다).
      expect(realtime.receivedBy(USER_A, 'message.created')).toEqual([]);
      expect(
        realtime
          .receivedBy(USER_A, 'conversation.updated')
          .map((e) => e.payload),
      ).toContainEqual({ conversationId: room.roomId, reason: 'STATUS' });
      expect(
        realtime
          .receivedBy(OTHER, 'conversation.updated')
          .map((e) => e.payload),
      ).toContainEqual({ conversationId: room.roomId, reason: 'STATUS' });
    });

    // 가게 협업은 결제가 진행 중(60분 안의 대기 결제)이면 막는다: 막지 않으면 오퍼가 취소된 뒤 결제창에서 돈이 나가 수동 환급이 된다.
    describe('while a store payment is in progress', () => {
      it('refuses to block with the same 409 and changes nothing', async () => {
        await seedParties();
        const awaiting = await seedStoreCollab('AWAITING_PAYMENT');
        const payment = await insertPayment(
          awaiting.collaborationId,
          'PENDING',
          T0,
        );
        clock.set(new Date(T0.getTime() + 30 * 60 * 1000));
        for (const [auth, room] of [
          [authB, awaiting.roomId],
          [authA, awaiting.roomId],
        ] as const) {
          const res = await block(room, auth).expect(409);
          expect(codeOf(res)).toBe('CONFLICT');
          expect(messageOf(res)).toBe(HELD_MESSAGE);
        }
        expect(await prisma.block.count()).toBe(0);
        expect((await collaborationOf(awaiting.collaborationId)).stage).toBe(
          'AWAITING_PAYMENT',
        );
        expect(
          (
            await prisma.offer.findUniqueOrThrow({
              where: { id: awaiting.offerId },
            })
          ).status,
        ).toBe('ACCEPTED');
        expect((await roomOf(awaiting.roomId)).status).toBe('OPEN');
        expect(
          (
            await prisma.payment.findUniqueOrThrow({
              where: { id: payment.id },
            })
          ).status,
        ).toBe('PENDING');
      });

      it('allows the block once the 60 minute lock has passed and cancels the offer as before', async () => {
        await seedParties();
        const awaiting = await seedStoreCollab('AWAITING_PAYMENT');
        await insertPayment(awaiting.collaborationId, 'PENDING', T0);
        clock.set(new Date(T0.getTime() + 60 * 60 * 1000));
        await block(awaiting.roomId, authB).expect(200);
        expect((await collaborationOf(awaiting.collaborationId)).stage).toBe(
          'CANCELLED',
        );
        expect((await roomOf(awaiting.roomId)).status).toBe('CLOSED');
      });

      it.each(['FAILED', 'CANCELLED'] as const)(
        'does not count a %s payment as in progress',
        async (status) => {
          await seedParties();
          const awaiting = await seedStoreCollab('AWAITING_PAYMENT');
          await insertPayment(awaiting.collaborationId, status, T0);
          await block(awaiting.roomId, authB).expect(200);
          expect((await collaborationOf(awaiting.collaborationId)).stage).toBe(
            'CANCELLED',
          );
        },
      );
    });

    it('cancels a store offer that is waiting for payment together with its collaboration', async () => {
      await seedParties();
      const awaiting = await seedStoreCollab('AWAITING_PAYMENT');
      await block(awaiting.roomId, authB).expect(200);
      expect(
        await prisma.offer.findUniqueOrThrow({
          where: { id: awaiting.offerId },
        }),
      ).toMatchObject({ status: 'CANCELLED' });
      expect(
        (
          await prisma.offer.findUniqueOrThrow({
            where: { id: awaiting.offerId },
          })
        ).closedAt,
      ).not.toBeNull();
      expect((await collaborationOf(awaiting.collaborationId)).stage).toBe(
        'CANCELLED',
      );
      expect((await roomOf(awaiting.roomId)).status).toBe('CLOSED');
    });

    it('ends an open offer that nobody answered yet so it cannot be accepted after the block', async () => {
      await seedParties();
      const store = await prisma.store.create({
        data: {
          ownerId: USER_A,
          status: 'PUBLISHED',
          onboardingStep: 'DONE',
          name: '한그릇 라멘',
          ...REGION,
          defaultFormat: 'REELS',
          publishedAt: T0,
        },
      });
      const application = await prisma.application.create({
        data: { storeId: store.id, creatorId: OTHER, status: 'OFFERED' },
      });
      const offer = await createOffer(prisma, {
        storeId: store.id,
        creatorId: OTHER,
        applicationId: application.id,
        voucherName: '식사권',
        voucherValue: 40000,
        voucherPeople: 2,
        status: 'SENT',
        expiresAt: new Date(T0.getTime() + 7 * DAY),
        createdAt: T0,
      });
      // 그 오퍼의 방이 아닌 두 사람 사이의 다른 방(끝난 협업의 방)에서 차단한다.
      const room = await seedStoreCollab('SETTLED');
      await block(room.roomId, authB).expect(200);
      // 차례인 크리에이터가 차단했으므로 받은 쪽이 끝낸 것(DECLINED)이다(설계 R14).
      expect(
        await prisma.offer.findUniqueOrThrow({ where: { id: offer.id } }),
      ).toMatchObject({
        status: 'DECLINED',
        endReason: 'BLOCKED',
        endedBy: 'CREATOR',
      });
      expect(
        (
          await prisma.application.findUniqueOrThrow({
            where: { id: application.id },
          })
        ).status,
      ).toBe('CLOSED');
      const accept = await request(server)
        .post(`/offers/${offer.id}/accept`)
        .set(authB)
        .send({ version: 1 });
      expect(accept.status).toBe(409);
      expect(
        await prisma.collaboration.count({ where: { offerId: offer.id } }),
      ).toBe(0);
    });

    it('is idempotent and answers 404 for a room the caller does not belong to', async () => {
      await seedParties();
      const room = await seedStoreCollab('SETTLED');
      await block(room.roomId).expect(200);
      await block(room.roomId).expect(200);
      expect(await prisma.block.count()).toBe(1);
      const stranger = await seedStrangersRoom();
      const res = await block(stranger.roomId).expect(404);
      expect(codeOf(res)).toBe('NOT_FOUND');
      await block('not-a-uuid').expect(404);
      await block(randomUUID()).expect(404);
      await request(server)
        .post(`/conversations/${room.roomId}/block`)
        .set({ Authorization: 'Bearer user-c' })
        .expect(404);
      expect(await prisma.block.count()).toBe(1);
    });

    it('does not roll the room back when delivery to the screens fails', async () => {
      await seedParties();
      const room = await seedStoreCollab('SETTLED');
      realtime.fail = true;
      await block(room.roomId).expect(200);
      realtime.fail = false;
      expect((await roomOf(room.roomId)).status).toBe('CLOSED');
    });
  });

  describe('report', () => {
    it('stores a report and emails the operator once', async () => {
      await seedParties();
      const room = await seedStoreCollab('SETTLED');
      const res = await report({
        targetKind: 'CONVERSATION',
        targetId: room.roomId,
        reason: 'ABUSE',
        detail: '  욕설을 했어요.  ',
      }).expect(201);
      const { id } = res.body as { id: string };
      expect(
        await prisma.report.findUniqueOrThrow({ where: { id } }),
      ).toMatchObject({
        reporterId: USER_A,
        targetKind: 'CONVERSATION',
        targetId: room.roomId,
        reason: 'ABUSE',
        detail: '욕설을 했어요.',
        resolvedAt: null,
      });
      expect(alert).toHaveBeenCalledTimes(1);
      const sent = alertOf(0);
      expect(sent.subject).toBe('[Cora] 신고 접수 · 부적절한 말');
      expect(sent.body).toContain(id);
      expect(sent.body).toContain(`CONVERSATION ${room.roomId}`);
      expect(sent.body).toContain(USER_A);
      expect(sent.body).toContain('욕설을 했어요.');
      // 돈이 보관 중이 아니면 협업은 그대로이고 아무에게도 알림이 가지 않는다.
      expect((await collaborationOf(room.collaborationId)).stage).toBe(
        'SETTLED',
      );
      expect(await prisma.notification.count()).toBe(0);
    });

    it('refuses a second report on the same target', async () => {
      await seedParties();
      const room = await seedStoreCollab('SETTLED');
      const body = { targetKind: 'CONVERSATION', targetId: room.roomId };
      await report(body).expect(201);
      const again = await report({ ...body, reason: 'FRAUD' }).expect(409);
      expect(codeOf(again)).toBe('CONFLICT');
      expect(messageOf(again)).toBe('이미 신고했어요.');
      expect(await prisma.report.count()).toBe(1);
      expect(alert).toHaveBeenCalledTimes(1);
      // 같은 대상이라도 상대(user-b)는 따로 신고할 수 있다.
      await report(body, authB).expect(201);
      expect(await prisma.report.count()).toBe(2);
    });

    it('reports the other user of a room I belong to', async () => {
      await seedParties();
      await seedStoreCollab('SETTLED');
      const res = await report({
        targetKind: 'USER',
        targetId: OTHER,
        reason: 'FRAUD',
      }).expect(201);
      expect(
        await prisma.report.findUniqueOrThrow({
          where: { id: (res.body as { id: string }).id },
        }),
      ).toMatchObject({ targetKind: 'USER', targetId: OTHER, reason: 'FRAUD' });
      expect(alertOf(0).subject).toBe('[Cora] 신고 접수 · 사기 의심');
    });

    it('answers 404 for rooms and users that are not mine', async () => {
      await seedParties();
      await seedStoreCollab('SETTLED');
      const stranger = await seedStrangersRoom();
      for (const body of [
        { targetKind: 'CONVERSATION', targetId: stranger.roomId },
        { targetKind: 'CONVERSATION', targetId: randomUUID() },
        { targetKind: 'CONVERSATION', targetId: 'nope' },
        { targetKind: 'USER', targetId: stranger.creatorId },
        { targetKind: 'USER', targetId: USER_A },
        { targetKind: 'USER', targetId: 'nope' },
      ]) {
        const res = await report(body).expect(404);
        expect(codeOf(res)).toBe('NOT_FOUND');
      }
      expect(await prisma.report.count()).toBe(0);
      expect(alert).not.toHaveBeenCalled();
    });

    it('validates the reason and the length of the detail', async () => {
      await seedParties();
      const room = await seedStoreCollab('SETTLED');
      const base = { targetKind: 'CONVERSATION', targetId: room.roomId };
      await report({ ...base, reason: 'RUDE' }).expect(400);
      await report({ ...base, detail: 'a'.repeat(501) }).expect(400);
      await report({ targetKind: 'CONTENT', targetId: room.roomId }).expect(
        400,
      );
      expect(await prisma.report.count()).toBe(0);
      await report({ ...base, detail: '가'.repeat(500) }).expect(201);
    });

    it('does not fail the report when the operator mail cannot be sent', async () => {
      await seedParties();
      const room = await seedStoreCollab('SETTLED');
      alert.mockRejectedValueOnce(new Error('smtp down'));
      await report({
        targetKind: 'CONVERSATION',
        targetId: room.roomId,
      }).expect(201);
      expect(await prisma.report.count()).toBe(1);
    });
  });

  describe('report of a collaboration that holds money', () => {
    it('halts a money-held collaboration when its conversation is reported', async () => {
      await seedParties();
      const room = await seedStoreCollab('FUNDED');
      await scheduler.schedule(
        'settle',
        { collaborationId: room.collaborationId },
        new Date(T0.getTime() + 7 * DAY),
        settleJobKey(room.collaborationId),
      );
      const someoneElse = randomUUID();
      await scheduler.schedule(
        'settle',
        { collaborationId: someoneElse },
        new Date(T0.getTime() + 7 * DAY),
        settleJobKey(someoneElse),
      );
      await report({
        targetKind: 'CONVERSATION',
        targetId: room.roomId,
        reason: 'FRAUD',
      }).expect(201);
      expect(await collaborationOf(room.collaborationId)).toMatchObject({
        stage: 'HALTED',
        stageBeforeHalt: 'FUNDED',
        haltedReason: 'REPORTED',
      });
      // 등록된 작업은 취소되고 남의 작업은 그대로다.
      expect(scheduler.pending().map((j) => j.jobKey)).toEqual([
        settleJobKey(someoneElse),
      ]);
      expect(alert).toHaveBeenCalledTimes(1);
      const sent = alertOf(0);
      expect(sent.subject).toBe('[Cora] 신고 접수 · 사기 의심 · 협업 멈춤');
      expect(sent.body).toContain(room.collaborationId);
      // 양쪽에 같은 알림이 가고, 누가 신고했는지는 어디에도 없다.
      const notes = await prisma.notification.findMany({
        orderBy: { role: 'asc' },
      });
      expect(
        notes.map((n) => [n.userId, n.role, n.kind, n.targetKind, n.targetId]),
      ).toEqual([
        [
          USER_A,
          'STORE',
          'COLLABORATION_HALTED',
          'COLLABORATION',
          room.collaborationId,
        ],
        [
          OTHER,
          'CREATOR',
          'COLLABORATION_HALTED',
          'COLLABORATION',
          room.collaborationId,
        ],
      ]);
      for (const note of notes) {
        expect(note.actorUserId).toBeNull();
        expect(note.actorName).toBeNull();
        expect(JSON.stringify(note.params)).not.toContain(USER_A);
      }
      expect(push.sent.map((p) => p.userId).sort()).toEqual(
        [USER_A, OTHER].sort(),
      );
      // 두 사람의 화면이 방을 다시 읽는다.
      for (const user of [USER_A, OTHER]) {
        expect(
          realtime
            .receivedBy(user, 'conversation.updated')
            .map((e) => e.payload),
        ).toContainEqual({ conversationId: room.roomId, reason: 'STATUS' });
      }
      // 같은 방을 다시 신고하면(상대가) 이미 멈춘 협업은 다시 멈추지 않고 알림도 늘지 않는다.
      await report(
        { targetKind: 'CONVERSATION', targetId: room.roomId },
        authB,
      ).expect(201);
      expect(await prisma.notification.count()).toBe(2);
      expect(alertOf(1).subject).not.toContain('협업 멈춤');
    });

    it('lets an operator resume a collaboration that was halted by a report', async () => {
      await seedParties();
      const room = await seedStoreCollab('FUNDED');
      // 결제한 협업을 다시 열면 제출 기한 작업을 다시 올리므로 기한이 있어야 한다.
      await prisma.collaboration.update({
        where: { id: room.collaborationId },
        data: { fundedAt: T0, submitDueAt: new Date(T0.getTime() + 14 * DAY) },
      });
      await report({
        targetKind: 'CONVERSATION',
        targetId: room.roomId,
      }).expect(201);
      const result = await app
        .get(OpsRunner)
        .run([
          'resume',
          '--collaboration',
          room.collaborationId,
          '--operator',
          '김운영',
          '--reason',
          '신고 확인 끝',
        ]);
      expect(result.exitCode).toBe(0);
      expect(await collaborationOf(room.collaborationId)).toMatchObject({
        stage: 'FUNDED',
        stageBeforeHalt: null,
        haltedReason: null,
      });
    });

    it('sends the halted notice again when a resumed collaboration is halted a second time', async () => {
      await seedParties();
      const room = await seedStoreCollab('FUNDED');
      await prisma.collaboration.update({
        where: { id: room.collaborationId },
        data: { fundedAt: T0, submitDueAt: new Date(T0.getTime() + 14 * DAY) },
      });
      const resume = () =>
        app
          .get(OpsRunner)
          .run([
            'resume',
            '--collaboration',
            room.collaborationId,
            '--operator',
            '김운영',
            '--reason',
            '신고 확인 끝',
          ]);
      const halted = () =>
        prisma.notification.findMany({
          where: { kind: 'COLLABORATION_HALTED' },
        });
      await report({
        targetKind: 'CONVERSATION',
        targetId: room.roomId,
      }).expect(201);
      expect(await halted()).toHaveLength(2);
      expect((await resume()).exitCode).toBe(0);
      // 풀었다가 다른 신고(상대의 신고)로 다시 멈추면 양쪽에 새 알림이 간다.
      await report(
        { targetKind: 'CONVERSATION', targetId: room.roomId },
        authB,
      ).expect(201);
      expect((await collaborationOf(room.collaborationId)).stage).toBe(
        'HALTED',
      );
      const rows = await halted();
      expect(rows).toHaveLength(4);
      expect(new Set(rows.map((n) => n.dedupeKey)).size).toBe(2);
      for (const userId of [USER_A, OTHER]) {
        expect(rows.filter((n) => n.userId === userId)).toHaveLength(2);
      }
      expect(push.sent).toHaveLength(4);
    });

    it('sends the halted notice for a report even after an earlier view-count halt was resumed', async () => {
      await seedParties();
      const counting = await seedStoreCollab('COUNTING');
      await prisma.collaboration.update({
        where: { id: counting.collaborationId },
        data: {
          submittedUrl: 'https://www.instagram.com/reel/C8abc123/',
          submittedAt: T0,
          countingEndsAt: new Date(T0.getTime() + 7 * DAY),
        },
      });
      // 조회수 실패 멈춤이 남긴 알림(옛 키 모양과 새 키 모양 모두 이 신고의 키와 다르다).
      for (const [userId, role] of [
        [USER_A, 'STORE'],
        [OTHER, 'CREATOR'],
      ] as const) {
        await prisma.notification.create({
          data: {
            userId,
            role,
            kind: 'COLLABORATION_HALTED',
            tab: 'COLLABORATION',
            params: {},
            targetKind: 'COLLABORATION',
            targetId: counting.collaborationId,
            dedupeKey: `halted:${counting.collaborationId}`,
          },
        });
      }
      await report({
        targetKind: 'CONVERSATION',
        targetId: counting.roomId,
      }).expect(201);
      expect(
        await prisma.notification.count({
          where: { kind: 'COLLABORATION_HALTED' },
        }),
      ).toBe(4);
    });

    it('leaves an audit row when a report halts a collaboration', async () => {
      await seedParties();
      const room = await seedStoreCollab('FUNDED');
      const settled = await seedStoreCollab('SETTLED');
      const { id } = (
        await report({ targetKind: 'USER', targetId: OTHER }).expect(201)
      ).body as { id: string };
      const rows = await prisma.opsAuditLog.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        command: 'report-halt',
        collaborationId: room.collaborationId,
        operator: 'system',
        reason: 'REPORTED',
        detail: { reportId: id, from: 'FUNDED' },
      });
      expect(rows[0].createdAt).toEqual(T0);
      // 멈추지 않은 신고에는 기록이 없다.
      await report(
        { targetKind: 'CONVERSATION', targetId: settled.roomId },
        authB,
      ).expect(201);
      expect(await prisma.opsAuditLog.count()).toBe(1);
    });

    it('does not wait for the operator mail before answering the report', async () => {
      await seedParties();
      const room = await seedStoreCollab('SETTLED');
      alert.mockReturnValueOnce(new Promise<void>(() => undefined));
      await report({
        targetKind: 'CONVERSATION',
        targetId: room.roomId,
      }).expect(201);
      expect(alert).toHaveBeenCalledTimes(1);
      expect(await prisma.report.count()).toBe(1);
    });

    it('does not halt when no money is held', async () => {
      await seedParties();
      const settled = await seedStoreCollab('SETTLED');
      const awaiting = await seedStoreCollab('AWAITING_PAYMENT');
      await report({
        targetKind: 'CONVERSATION',
        targetId: settled.roomId,
      }).expect(201);
      await report({ targetKind: 'USER', targetId: OTHER }).expect(201);
      expect((await collaborationOf(settled.collaborationId)).stage).toBe(
        'SETTLED',
      );
      expect((await collaborationOf(awaiting.collaborationId)).stage).toBe(
        'AWAITING_PAYMENT',
      );
      expect(await prisma.notification.count()).toBe(0);
      for (const call of alert.mock.calls as [{ subject: string }][]) {
        expect(call[0].subject).not.toContain('협업 멈춤');
      }
    });

    it('halts every money-held collaboration between the two when the user is reported', async () => {
      await seedParties();
      const counting = await seedStoreCollab('COUNTING');
      const settled = await seedStoreCollab('SETTLED');
      await report(
        { targetKind: 'USER', targetId: OTHER, reason: 'SPAM' },
        authA,
      ).expect(201);
      expect(await collaborationOf(counting.collaborationId)).toMatchObject({
        stage: 'HALTED',
        stageBeforeHalt: 'COUNTING',
        haltedReason: 'REPORTED',
      });
      expect((await collaborationOf(settled.collaborationId)).stage).toBe(
        'SETTLED',
      );
      expect(alertOf(0).subject).toBe(
        '[Cora] 신고 접수 · 광고·스팸 · 협업 멈춤',
      );
    });

    it('halts only the collaboration of the reported room when two rooms exist', async () => {
      await seedParties();
      const first = await seedStoreCollab('FUNDED');
      const second = await seedStoreCollab('COUNTING', 'ACCEPTED', {
        withoutOffer: true,
      });
      await report({
        targetKind: 'CONVERSATION',
        targetId: first.roomId,
      }).expect(201);
      expect((await collaborationOf(first.collaborationId)).stage).toBe(
        'HALTED',
      );
      expect((await collaborationOf(second.collaborationId)).stage).toBe(
        'COUNTING',
      );
    });

    it('halts a counting store collaboration and cancels its settlement jobs', async () => {
      await seedParties();
      const counting = await seedStoreCollab('COUNTING');
      await prisma.collaboration.update({
        where: { id: counting.collaborationId },
        data: {
          submittedUrl: 'https://www.instagram.com/reel/C8abc123/',
          submittedAt: T0,
          countingEndsAt: new Date(T0.getTime() + 7 * DAY),
        },
      });
      await scheduler.schedule(
        'settle',
        { collaborationId: counting.collaborationId },
        new Date(T0.getTime() + 7 * DAY),
        settleJobKey(counting.collaborationId),
      );
      await report(
        { targetKind: 'CONVERSATION', targetId: counting.roomId },
        authB,
      ).expect(201);
      expect(await collaborationOf(counting.collaborationId)).toMatchObject({
        stage: 'HALTED',
        stageBeforeHalt: 'COUNTING',
        haltedReason: 'REPORTED',
      });
      expect(scheduler.pending()).toEqual([]);
      const notes = await prisma.notification.findMany();
      expect(notes.map((n) => n.role).sort()).toEqual(['CREATOR', 'STORE']);
    });

    it('does not halt a collaboration whose view report is still waiting to be confirmed, and says so in the mail', async () => {
      await seedParties();
      const counting = await seedStoreCollab('COUNTING');
      await prisma.settlement.create({
        data: {
          collaborationId: counting.collaborationId,
          payoutAmount: 0,
          refundAmount: 0,
          status: 'UNCONFIRMED',
        },
      });
      await report({
        targetKind: 'CONVERSATION',
        targetId: counting.roomId,
      }).expect(201);
      expect((await collaborationOf(counting.collaborationId)).stage).toBe(
        'COUNTING',
      );
      const sent = alertOf(0);
      expect(sent.subject).not.toContain('협업 멈춤');
      expect(sent.body).toContain('멈추지 못한 협업');
      expect(await prisma.notification.count()).toBe(0);
    });
  });

  describe('offer rooms', () => {
    const offerOf = (id: string) =>
      prisma.offer.findUniqueOrThrow({ where: { id } });
    const codesIn = async (roomId: string) =>
      (
        await prisma.message.findMany({
          where: { conversationId: roomId },
          orderBy: { seq: 'asc' },
        })
      ).map((m) => m.systemCode);
    const proposal = async (offerId: string, auth: Record<string, string>) =>
      (await request(server).get(`/offers/${offerId}`).set(auth).expect(200))
        .body as { group: string; endKind: string; endReason: string | null };
    const endedRows = async (auth: Record<string, string>) =>
      (
        await request(server)
          .get('/offers/proposals?tab=ended')
          .set(auth)
          .expect(200)
      ).body as {
        offerId: string;
        endKind: string;
        endReason: string | null;
      }[];

    it('ends the open offer and closes the room when a member blocks in an offer room', async () => {
      await seedParties();
      const { offerId, roomId } = await seedOfferRoom();
      // 사장님이 판본 1을 쓴 쪽이라, 사장님의 차단은 쓴 쪽이 끝낸 것(CANCELLED)이다.
      const res = await block(roomId, authA).expect(200);
      expect(res.body).toMatchObject({
        id: roomId,
        status: 'CLOSED',
        blockedByMe: true,
        canSend: false,
      });
      expect(await offerOf(offerId)).toMatchObject({
        status: 'CANCELLED',
        endReason: 'BLOCKED',
        endedBy: 'STORE',
        respondedAt: T0,
        declinedAt: null,
      });
      expect(await roomOf(roomId)).toMatchObject({
        status: 'CLOSED',
        closedReason: 'BLOCKED',
        collaborationId: null,
      });
      // 방에는 여느 끝난 제안과 같은 줄 하나만 남는다.
      expect(await codesIn(roomId)).toEqual(['OFFER_ENDED']);
      await sendText(roomId, authA).expect(409);
      await sendText(roomId, authB).expect(409);
      // 끝난 제안은 받을 수도, 다시 판본을 낼 수도 없다.
      await request(server)
        .post(`/offers/${offerId}/accept`)
        .set(authB)
        .send({ version: 1 })
        .expect(409);
      expect(await prisma.collaboration.count()).toBe(0);
      // 차단한 사장님의 제안함에는 차단으로 끝났다고 남는다.
      expect(await proposal(offerId, authA)).toMatchObject({
        group: 'ENDED',
        endKind: 'ENDED',
        endReason: 'BLOCKED',
      });
      // 두 사람의 화면은 줄과 닫힌 방을 다시 읽는다.
      for (const user of [USER_A, OTHER]) {
        expect(realtime.receivedBy(user, 'message.created')).toHaveLength(1);
        expect(
          realtime
            .receivedBy(user, 'conversation.updated')
            .map((e) => e.payload),
        ).toContainEqual({ conversationId: roomId, reason: 'STATUS' });
      }
      // 다시 차단해도 줄은 늘지 않는다.
      await block(roomId, authA).expect(200);
      expect(await codesIn(roomId)).toEqual(['OFFER_ENDED']);
    });

    it('does not tell the other side that they were blocked', async () => {
      await seedParties();
      const { offerId, roomId } = await seedOfferRoom();
      // 차례인 크리에이터의 차단은 받은 쪽이 끝낸 것(DECLINED)이다. 거절과 달리 되돌릴 30초가 없다.
      await block(roomId, authB).expect(200);
      expect(await offerOf(offerId)).toMatchObject({
        status: 'DECLINED',
        endReason: 'BLOCKED',
        endedBy: 'CREATOR',
        declinedAt: null,
      });
      await flushMessages(app);
      // 사장님(차단당한 쪽)은 여느 종료와 같은 것만 본다: 닫힌 방, "제안이 종료됐어요." 줄, 크리에이터가 "이유 없이"를
      // 골라 끝낸 것과 같은 사유(NO_REASON). 사유를 비우면 사유 없는 끝이 사장님 자신의 취소뿐이라 차단이 드러난다.
      const room = await detail(roomId, authA);
      expect(room).toMatchObject({
        status: 'CLOSED',
        blockedByMe: false,
        canSend: false,
      });
      const lines = (
        await request(server)
          .get(`/conversations/${roomId}/messages`)
          .set(authA)
          .expect(200)
      ).body as { kind: string; text: string | null }[];
      expect(lines.map((m) => m.text)).toEqual(['제안이 종료됐어요.']);
      const seen = await proposal(offerId, authA);
      expect(seen).toMatchObject({
        group: 'ENDED',
        endKind: 'ENDED',
        endReason: 'NO_REASON',
      });
      const rows = await endedRows(authA);
      expect(rows).toEqual([
        expect.objectContaining({
          offerId,
          endKind: 'ENDED',
          endReason: 'NO_REASON',
        }),
      ]);
      // 알림은 여느 종료와 같은 "제안이 종료됐어요" 하나뿐이다. 차단한 쪽에는 아무것도 가지 않는다.
      const notices = await prisma.notification.findMany();
      expect(notices).toEqual([
        expect.objectContaining({
          userId: USER_A,
          role: 'STORE',
          kind: 'OFFER_ENDED',
          actorName: '하루 한 컵',
          targetKind: 'PROPOSAL',
          targetId: offerId,
          dedupeKey: `offer-ended:${offerId}`,
        }),
      ]);
      expect(push.sent.map((p) => p.body)).toEqual([
        '하루 한 컵님과의 제안이 종료됐어요.',
      ]);
      // 사장님이 받는 어떤 응답에도 차단이라는 말이 없다.
      const everything = JSON.stringify([
        room,
        lines,
        seen,
        rows,
        realtime.receivedBy(USER_A, 'message.created'),
        push.sent,
      ]);
      expect(everything).not.toContain('BLOCKED');
      expect(everything).not.toContain('차단');
      // 차단한 크리에이터는 자기 제안함에서 차단으로 끝났다고 본다.
      expect(await proposal(offerId, authB)).toMatchObject({
        endReason: 'BLOCKED',
      });
      expect((await endedRows(authB))[0]).toMatchObject({
        endReason: 'BLOCKED',
      });
    });

    it('settles a decline still in its undo window when the decliner blocks', async () => {
      await seedParties();
      const { offerId, roomId } = await seedOfferRoom();
      await request(server)
        .post(`/offers/${offerId}/decline`)
        .set(authB)
        .expect(200);
      const declinedAt = (await offerOf(offerId)).declinedAt;
      expect(declinedAt).toEqual(T0);
      // 되돌리기 30초 안에 거절한 크리에이터가 그 방에서 차단한다.
      clock.set(new Date(T0.getTime() + 10_000));
      await block(roomId, authB).expect(200);
      // 거절이 지금 확정된다(사유·끝낸 쪽은 거절 그대로). 되돌릴 수 없다.
      expect(await offerOf(offerId)).toMatchObject({
        status: 'DECLINED',
        endReason: 'NO_REASON',
        endedBy: 'CREATOR',
        respondedAt: T0,
      });
      await request(server)
        .post(`/offers/${offerId}/undo-decline`)
        .set(authB)
        .expect(409);
      expect((await offerOf(offerId)).status).toBe('DECLINED');
      // 방은 여느 확정된 거절과 같이 "제안이 종료됐어요." 줄 하나와 함께 닫힌다.
      expect((await roomOf(roomId)).status).toBe('CLOSED');
      expect(await codesIn(roomId)).toEqual(['OFFER_ENDED']);
      // 사장님은 기다리는 제안이 아니라 끝난 제안(여느 거절)을 보고, 여느 거절 알림 하나를 받는다.
      const seen = await proposal(offerId, authA);
      expect(seen).toMatchObject({
        group: 'ENDED',
        endKind: 'ENDED',
        endReason: 'NO_REASON',
      });
      await flushMessages(app);
      const notices = await prisma.notification.findMany();
      expect(notices).toEqual([
        expect.objectContaining({
          userId: USER_A,
          role: 'STORE',
          kind: 'OFFER_DECLINED',
          dedupeKey: `decline:${offerId}`,
        }),
      ]);
      // 30초 뒤에 도는 거절 알림 작업은 두 번째 알림도 두 번째 줄도 만들지 않는다.
      clock.set(new Date(T0.getTime() + 40_000));
      await app
        .get(OffersService)
        .sendDeclineNotice(offerId, declinedAt as Date);
      expect(await prisma.notification.count()).toBe(1);
      expect(await codesIn(roomId)).toEqual(['OFFER_ENDED']);
      // 사장님이 받는 어떤 응답에도 차단이라는 말이 없다.
      const room = await detail(roomId, authA);
      expect(room).toMatchObject({ status: 'CLOSED', blockedByMe: false });
      const everything = JSON.stringify([
        room,
        seen,
        await endedRows(authA),
        realtime.receivedBy(USER_A, 'message.created'),
        push.sent,
      ]);
      expect(everything).not.toContain('BLOCKED');
      expect(everything).not.toContain('차단');
    });

    it('expires instead of blocking an open offer whose answer time already ran out', async () => {
      await seedParties();
      const { offerId, roomId } = await seedOfferRoom();
      clock.set(new Date(T0.getTime() + 8 * DAY));
      await block(roomId, authB).expect(200);
      expect(await offerOf(offerId)).toMatchObject({
        status: 'EXPIRED',
        endReason: null,
        endedBy: null,
      });
      expect(await codesIn(roomId)).toEqual(['OFFER_ENDED']);
      expect((await roomOf(roomId)).status).toBe('CLOSED');
      expect(await prisma.notification.count()).toBe(0);
    });

    it('stores a report on an offer room and alerts the operator without halting anything', async () => {
      await seedParties();
      const { offerId, roomId } = await seedOfferRoom();
      // 두 사람 사이에 돈이 보관 중인 다른 협업이 있어도, 돈이 없는 오퍼 방의 신고는 아무것도 멈추지 않는다.
      const held = await seedStoreCollab('FUNDED', 'ACCEPTED', {
        withoutOffer: true,
      });
      const res = await report(
        { targetKind: 'CONVERSATION', targetId: roomId, reason: 'ABUSE' },
        authB,
      ).expect(201);
      const { id } = res.body as { id: string };
      expect(
        await prisma.report.findUniqueOrThrow({ where: { id } }),
      ).toMatchObject({
        reporterId: OTHER,
        targetKind: 'CONVERSATION',
        targetId: roomId,
        reason: 'ABUSE',
      });
      expect(alert).toHaveBeenCalledTimes(1);
      expect(alertOf(0).subject).toBe('[Cora] 신고 접수 · 부적절한 말');
      expect(alertOf(0).body).toContain(`CONVERSATION ${roomId}`);
      expect(alertOf(0).body).not.toContain('멈춘 협업');
      expect(alertOf(0).body).not.toContain('멈추지 못한 협업');
      expect((await collaborationOf(held.collaborationId)).stage).toBe(
        'FUNDED',
      );
      expect(await prisma.opsAuditLog.count()).toBe(0);
      expect((await offerOf(offerId)).status).toBe('SENT');
      expect((await roomOf(roomId)).status).toBe('OPEN');
      expect(await prisma.notification.count()).toBe(0);
    });

    it('keeps the existing block rule for a room whose collaboration holds money', async () => {
      await seedParties();
      // 제안 단계에 열린 방에 수락으로 협업이 붙었다.
      const accepted = await seedStoreCollab('AWAITING_PAYMENT', 'ACCEPTED', {
        offerRoom: true,
      });
      await prisma.collaboration.update({
        where: { id: accepted.collaborationId },
        data: { stage: 'FUNDED' },
      });
      // 결제한 협업이 있으면 지금처럼 막는다.
      const res = await block(accepted.roomId, authB).expect(409);
      expect(messageOf(res)).toBe(HELD_MESSAGE);
      expect(await prisma.block.count()).toBe(0);
      expect((await offerOf(accepted.offerId)).status).toBe('ACCEPTED');
      expect((await roomOf(accepted.roomId)).status).toBe('OPEN');
      expect(await codesIn(accepted.roomId)).toEqual([]);
      // 결제 전(AWAITING_PAYMENT)이면 지금처럼 오퍼와 협업을 함께 취소하고 방을 닫는다. 수락된 제안이라 종료 사유도 종료 줄도 없다.
      await prisma.collaboration.update({
        where: { id: accepted.collaborationId },
        data: { stage: 'AWAITING_PAYMENT' },
      });
      await block(accepted.roomId, authB).expect(200);
      expect(await offerOf(accepted.offerId)).toMatchObject({
        status: 'CANCELLED',
        endReason: null,
        endedBy: null,
      });
      expect((await collaborationOf(accepted.collaborationId)).stage).toBe(
        'CANCELLED',
      );
      expect(await roomOf(accepted.roomId)).toMatchObject({
        status: 'CLOSED',
        closedReason: 'BLOCKED',
      });
      expect(await codesIn(accepted.roomId)).toEqual([]);
      expect(await prisma.notification.count()).toBe(0);
    });
  });

  describe('visibility after a block', () => {
    it('stops showing the blocked user a conversation list entry as normal and keeps the room readable', async () => {
      await seedParties();
      const room = await seedStoreCollab('SETTLED');
      await sendText(room.roomId, authB).expect(201);
      await block(room.roomId, authA).expect(200);
      const list = (
        await request(server).get('/conversations').set(authB).expect(200)
      ).body as { id: string; status: string }[];
      expect(list).toEqual([
        expect.objectContaining({ id: room.roomId, status: 'CLOSED' }),
      ]);
      const read = await request(server)
        .get(`/conversations/${room.roomId}/messages`)
        .set(authB)
        .expect(200);
      expect(read.body as unknown[]).toHaveLength(1);
    });
  });
  // 광고주가 대표 게시물을 신고한다. 서로 다른 세 광고주가 열린 신고를 하면 그 게시물이 숨겨진다(hidden_at).
  describe('featured post reports', () => {
    const authC = { Authorization: 'Bearer user-c' };
    const STORES = [
      ['user-a', USER_A],
      ['user-b', OTHER],
      ['user-c', STRANGER],
    ] as const;

    const reportPost = (
      postId: string,
      body: Record<string, unknown> = {},
      headers: Record<string, string> = authA,
    ) =>
      request(server)
        .post(`/featured-posts/${postId}/reports`)
        .set(headers)
        .send({ reason: 'COPYRIGHT', ...body });
    const subjects = () =>
      (alert.mock.calls as [{ subject: string }][]).map(([a]) => a.subject);
    const hiddenAtOf = async (postId: string) =>
      (await prisma.featuredPost.findUniqueOrThrow({ where: { id: postId } }))
        .hiddenAt;

    // 광고주(공개된 가게 하나)를 DB에 바로 만든다.
    async function seedStoreOwner(
      ownerId: string,
      industry: 'FOOD_CAFE' | 'BEAUTY' = 'FOOD_CAFE',
    ) {
      await prisma.user.upsert({
        where: { id: ownerId },
        update: { role: 'STORE' },
        create: { id: ownerId, role: 'STORE' },
      });
      await prisma.store.create({
        data: {
          ownerId,
          status: 'PUBLISHED',
          onboardingStep: 'DONE',
          name: `가게 ${ownerId.slice(0, 4)}`,
          industry,
          ...REGION,
          defaultFormat: 'REELS',
          publishedAt: T0,
        },
      });
    }
    // user-a, user-b, user-c를 모두 광고주로 만든다(서로 다른 신고자 셋).
    async function seedThreeStores() {
      for (const [, id] of STORES) await seedStoreOwner(id);
    }
    // 대표 게시물 하나를 가진 크리에이터(토큰이 없는 새 사용자). 게시물 id를 돌려준다.
    async function seedPost(
      over: Parameters<typeof seedBidCreator>[1] = { name: '민지' },
    ) {
      const creatorId = await seedBidCreator(prisma, over);
      const post = await prisma.featuredPost.findFirstOrThrow({
        where: { creatorId, position: 1 },
      });
      return { creatorId, postId: post.id };
    }
    // 다른 광고주 n명이 이미 한 열린 신고(또는 처리 완료한 신고)를 DB에 바로 넣는다.
    async function seedReports(
      postId: string,
      count: number,
      resolved = false,
    ) {
      for (let i = 0; i < count; i += 1) {
        const reporterId = randomUUID();
        await prisma.user.create({ data: { id: reporterId, role: 'STORE' } });
        await prisma.report.create({
          data: {
            reporterId,
            targetKind: 'FEATURED_POST',
            targetId: postId,
            reason: 'SPAM',
            resolvedAt: resolved ? T0 : null,
            resolvedBy: resolved ? '김운영' : null,
          },
        });
      }
    }

    it('accepts one report per store and rejects a repeat', async () => {
      await seedThreeStores();
      const { postId } = await seedPost();

      const first = await reportPost(postId, {
        reason: 'INAPPROPRIATE_CONTENT',
        note: '내 사진을 가져다 썼어요.',
      }).expect(201);
      const repeat = await reportPost(postId, { reason: 'SPAM' }).expect(409);

      expect((first.body as { reportId: string }).reportId).toMatch(
        /^[0-9a-f-]{36}$/,
      );
      expect(codeOf(repeat)).toBe('CONFLICT');
      expect(messageOf(repeat)).toBe('이미 신고한 콘텐츠예요.');
      const rows = await prisma.report.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        id: (first.body as { reportId: string }).reportId,
        reporterId: USER_A,
        targetKind: 'FEATURED_POST',
        targetId: postId,
        reason: 'INAPPROPRIATE_CONTENT',
        detail: '내 사진을 가져다 썼어요.',
        resolvedAt: null,
      });
    });

    it('does not hide after two distinct reporters', async () => {
      await seedThreeStores();
      const { postId } = await seedPost();

      await reportPost(postId, {}, authA).expect(201);
      await reportPost(postId, {}, authB).expect(201);

      expect(await hiddenAtOf(postId)).toBeNull();
      expect(subjects()).toEqual([
        `[Cora] 신고 접수 · 대표 게시물 ${postId.slice(0, 8)}`,
        `[Cora] 신고 접수 · 대표 게시물 ${postId.slice(0, 8)}`,
      ]);
    });

    it('does not count resolved reports toward hiding', async () => {
      await seedThreeStores();
      const { postId } = await seedPost();
      await seedReports(postId, 2, true);

      await reportPost(postId, {}, authA).expect(201);

      expect(await hiddenAtOf(postId)).toBeNull();
    });

    it('hides after the third distinct reporter and alerts twice', async () => {
      await seedThreeStores();
      const { postId } = await seedPost();
      const tag = postId.slice(0, 8);

      await reportPost(postId, {}, authA).expect(201);
      await reportPost(postId, {}, authB).expect(201);
      expect(await hiddenAtOf(postId)).toBeNull();
      alert.mockClear();
      await reportPost(
        postId,
        { reason: 'COPYRIGHT', note: '비밀 메모 문장' },
        authC,
      ).expect(201);

      expect(await hiddenAtOf(postId)).toEqual(T0);
      expect(subjects()).toEqual([
        `[Cora] 신고 접수 · 대표 게시물 ${tag}`,
        `[Cora] 대표 게시물 숨김 · ${tag}`,
      ]);
      const body = alertOf(1).body;
      expect(body).toContain(postId);
      expect(body).toContain('열린 신고 수: 3');
      expect(body).toContain('unhide-content --post');
      expect(body).toContain('delete-content --post');
      // 신고 글은 알림에 넣지 않는다.
      expect(alertOf(0).body).toContain('다른 사람의 콘텐츠');
      expect(JSON.stringify(alert.mock.calls)).not.toContain('비밀 메모 문장');
    });

    it('hides once and alerts once when two third-and-later reports race', async () => {
      for (const existing of [1, 2]) {
        await truncateTestDb(prisma);
        alert.mockClear();
        await seedThreeStores();
        const { postId } = await seedPost();
        await seedReports(postId, existing);

        const [a, c] = await Promise.all([
          reportPost(postId, {}, authA),
          reportPost(postId, {}, authC),
        ]);

        expect([a.status, c.status]).toEqual([201, 201]);
        expect(await hiddenAtOf(postId)).toEqual(T0);
        expect(subjects().filter((s) => s.includes('숨김'))).toHaveLength(1);
        expect(subjects().filter((s) => s.includes('신고 접수'))).toHaveLength(
          2,
        );
      }
    });

    it('returns 404 when reporting a post of a creator who avoids my industry', async () => {
      await seedThreeStores();
      const { postId } = await seedPost({
        name: '민지',
        principles: { fields: [], blockedIndustries: ['FOOD_CAFE'] },
      });

      const res = await reportPost(postId).expect(404);

      expect(codeOf(res)).toBe('NOT_FOUND');
      expect(await prisma.report.count()).toBe(0);
    });

    it('returns 404 when reporting a post of a creator who switched role to STORE', async () => {
      await seedThreeStores();
      const { creatorId, postId } = await seedPost({ name: '역할 바꿈' });
      await prisma.user.update({
        where: { id: creatorId },
        data: { role: 'STORE' },
      });

      const res = await reportPost(postId).expect(404);

      expect(codeOf(res)).toBe('NOT_FOUND');
      expect(await prisma.report.count()).toBe(0);
    });

    it('returns 404 for a hidden, deleted, unknown or malformed post', async () => {
      await seedThreeStores();
      const hidden = await seedPost({
        name: '숨김',
        posts: [{ hidden: true }],
      });
      const deleted = await seedPost({
        name: '삭제',
        posts: [{ deleted: true }, {}],
      });
      const gone = await prisma.featuredPost.findFirstOrThrow({
        where: { creatorId: deleted.creatorId, deletedAt: { not: null } },
      });

      for (const id of [hidden.postId, gone.id, randomUUID(), 'not-a-uuid']) {
        expect(codeOf(await reportPost(id).expect(404))).toBe('NOT_FOUND');
      }
      expect(await prisma.report.count()).toBe(0);
    });

    it('refuses a creator reporter and rejects bad bodies', async () => {
      await seedThreeStores();
      const { postId } = await seedPost();
      await prisma.user.update({
        where: { id: STRANGER },
        data: { role: 'CREATOR' },
      });

      expect(codeOf(await reportPost(postId, {}, authC).expect(403))).toBe(
        'FORBIDDEN',
      );
      await reportPost(postId, { reason: 'ABUSE' }).expect(400);
      await reportPost(postId, { note: '가'.repeat(201) }).expect(400);
      await request(server)
        .post(`/featured-posts/${postId}/reports`)
        .send({ reason: 'SPAM' })
        .expect(401);
      expect(await prisma.report.count()).toBe(0);
    });

    it('shows the hidden post to its owner as under review', async () => {
      await prisma.user.create({ data: { id: OTHER, role: 'CREATOR' } });
      await seedBidCreator(prisma, {
        userId: OTHER,
        name: '민지',
        posts: [{}, {}],
      });
      await seedStoreOwner(USER_A);
      const first = await prisma.featuredPost.findFirstOrThrow({
        where: { creatorId: OTHER, position: 1 },
      });
      await seedReports(first.id, 2);

      await reportPost(first.id, {}, authA).expect(201);

      const mine = await request(server)
        .get('/creators/me/featured-posts')
        .set(authB)
        .expect(200);
      expect(
        (mine.body as { id: string; underReview: boolean }[]).map((p) => [
          p.id === first.id,
          p.underReview,
        ]),
      ).toEqual([
        [true, true],
        [false, false],
      ]);
    });
  });
});
