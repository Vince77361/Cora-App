import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import {
  CollaborationStage,
  ConversationStatus,
  PrismaClient,
} from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { ConversationsService } from '../src/collab/conversations/conversations.service';
import {
  MessageCreated,
  MessageEvents,
} from '../src/collab/conversations/message-events';
import { PushPort } from '../src/core/integrations/push/push.port';
import { PresenceService } from '../src/core/realtime/presence.service';
import { RealtimePublisher } from '../src/core/realtime/realtime-publisher';
import { addVersion, createOffer } from './helpers/create-offer';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { setCardPost } from './helpers/featured-posts';
import { flushMessages } from './helpers/flush-messages';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakePresence } from './support/fake-presence';
import { FakePushPort } from './support/fake-push.port';
import { FakeRealtimePublisher } from './support/fake-realtime-publisher';
import { OTHER, STRANGER, USER_A } from './support/fake-token-verifier';

// user-a는 가게 주인, user-b는 크리에이터다.
const authOwner = { Authorization: 'Bearer user-a' };
const authCreator = { Authorization: 'Bearer user-b' };
const authStranger = { Authorization: 'Bearer user-c' };
const DAY = 24 * 60 * 60 * 1000;
// 수락된 판본의 조건 사본(가게 협업의 terms 칸).
const STORE_TERMS = {
  format: 'REELS',
  pieces: 1,
  voucherName: '식사권',
  voucherValue: 40000,
  voucherPeople: 2,
  fixedCash: 100000,
  viewRatePerThousand: null,
  perViewCap: null,
  usageRights: 'NONE',
};
const T0 = new Date('2026-12-01T00:00:00.000Z');

interface Msg {
  id: string;
  seq: number;
  kind: string;
  mine: boolean;
  clientId: string | null;
  text: string | null;
  card: { title: string; photoUrl: string | null } | null;
  createdAt: string;
}
interface Summary {
  id: string;
  kind: string;
  status: string;
  section: string;
  counterpart: { userId: string; name: string; photoUrl: string | null };
  contextLabel: string;
  lastMessage: { kind: string; preview: string; at: string } | null;
  unreadCount: number;
  muted: boolean;
  stageLabel: string | null;
}
interface OfferHead {
  version: number;
  format: string;
  pieces: number;
  maxCashBurden: number;
  myTurn: boolean;
}
interface Detail extends Summary {
  collaborationId: string | null;
  offerId: string | null;
  offerHead: OfferHead | null;
  stage: string | null;
  myRole: string;
  requestedByMe: boolean;
  blockedByMe: boolean;
  lastSeq: number;
  lastReadSeq: number;
  storeTerms: { format: string; fixedCash: number } | null;
  contractStatus: string;
  canSend: boolean;
  canSendContentCard: boolean;
}
// 광고주 통합으로 방 머리에서 빠진 브랜드 계약의 칸(조건 버전, 캠페인 조건, 조건 제안·그만두기·관심 보내기).
const RETIRED_HEAD_FIELDS = [
  'terms',
  'campaignTerms',
  'canProposeTerms',
  'canDrop',
  'canLikeCampaign',
];

describe('conversations', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let realtime: FakeRealtimePublisher;
  let presence: FakePresence;
  let push: FakePushPort;

  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const send = (
    auth: Record<string, string>,
    roomId: string,
    body: Record<string, unknown>,
  ) =>
    request(server)
      .post(`/conversations/${roomId}/messages`)
      .set(auth)
      .send(body);
  const text = (body = '안녕하세요', clientId = randomUUID()) => ({
    clientId,
    kind: 'TEXT',
    text: body,
  });
  const messages = async (
    auth: Record<string, string>,
    roomId: string,
    query = '',
  ) =>
    (
      await request(server)
        .get(`/conversations/${roomId}/messages${query}`)
        .set(auth)
        .expect(200)
    ).body as Msg[];
  const detail = async (auth: Record<string, string>, roomId: string) =>
    (
      await request(server)
        .get(`/conversations/${roomId}`)
        .set(auth)
        .expect(200)
    ).body as Detail;
  const list = async (auth: Record<string, string>) =>
    (await request(server).get('/conversations').set(auth).expect(200))
      .body as Summary[];

  // 가게 주인(user-a)과 크리에이터(user-b), 가게 하나. 둘 사이의 협업과 방은 seedRoom이 만든다.
  async function seedParties(): Promise<{ storeId: string }> {
    await prisma.user.createMany({
      data: [
        { id: USER_A, role: 'STORE' },
        { id: OTHER, role: 'CREATOR' },
      ],
    });
    await prisma.creatorProfile.create({
      data: {
        userId: OTHER,
        displayName: '하루 한 컵',
        regionSido: '서울특별시',
      },
    });
    await setCardPost(prisma, OTHER, {
      caption: '출근길 한 컵',
      mediaPath: `featured-posts/${OTHER}/card.jpg`,
    });
    const store = await prisma.store.create({
      data: {
        ownerId: USER_A,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '한그릇 라멘',
        industry: 'FOOD_CAFE',
        regionSido: '서울특별시',
        defaultFormat: 'REELS',
        publishedAt: T0,
      },
    });
    return { storeId: store.id };
  }

  // 수락된 가게 오퍼의 협업(기본 FUNDED)과 그 방.
  async function seedRoom(
    storeId: string,
    over: { stage?: CollaborationStage; status?: ConversationStatus } = {},
  ): Promise<{ collaborationId: string; roomId: string }> {
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: over.stage ?? 'FUNDED',
        commissionerId: USER_A,
        creatorId: OTHER,
        storeId,
        terms: STORE_TERMS,
        settlementMethod: 'FIXED',
      },
    });
    const room = await prisma.conversation.create({
      data: {
        collaborationId: collaboration.id,
        status: over.status ?? 'OPEN',
        members: { create: [{ userId: USER_A }, { userId: OTHER }] },
      },
    });
    return { collaborationId: collaboration.id, roomId: room.id };
  }

  // 두 사람과 무관한 방(user-a는 참가자가 아니다).
  async function seedStrangersRoom(): Promise<string> {
    const [owner, creator] = [randomUUID(), randomUUID()];
    await prisma.user.createMany({
      data: [
        { id: owner, role: 'STORE' },
        { id: creator, role: 'CREATOR' },
      ],
    });
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: 'FUNDED',
        commissionerId: owner,
        creatorId: creator,
        terms: STORE_TERMS,
        settlementMethod: 'FIXED',
      },
    });
    const room = await prisma.conversation.create({
      data: {
        collaborationId: collaboration.id,
        status: 'OPEN',
        members: { create: [{ userId: owner }, { userId: creator }] },
      },
    });
    return room.id;
  }

  // 제안 단계의 가게 오퍼 방: 가게 주인(user-a)과 크리에이터(user-b) 사이에 협업 없이 오퍼만 가진 방.
  // 오퍼가 생길 때 방을 여는 일은 다음 작업(openForOffer)이라 여기서는 DB에 바로 만든다.
  async function seedOfferRoom(): Promise<{
    storeId: string;
    offerId: string;
    roomId: string;
  }> {
    await prisma.user.createMany({
      data: [
        { id: USER_A, role: 'STORE' },
        { id: OTHER, role: 'CREATOR' },
      ],
    });
    await prisma.creatorProfile.create({
      data: {
        userId: OTHER,
        displayName: '하루 한 컵',
        regionSido: '서울특별시',
      },
    });
    await setCardPost(prisma, OTHER, {
      caption: '출근길 한 컵',
      mediaPath: `featured-posts/${OTHER}/card.jpg`,
    });
    const store = await prisma.store.create({
      data: {
        ownerId: USER_A,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '한그릇 라멘',
        industry: 'FOOD_CAFE',
        regionSido: '서울특별시',
        defaultFormat: 'REELS',
        publishedAt: T0,
      },
    });
    const offer = await createOffer(prisma, {
      storeId: store.id,
      creatorId: OTHER,
      status: 'SENT',
      format: 'REELS',
      voucherName: '식사권',
      voucherValue: 40000,
      voucherPeople: 2,
      fixedCash: 50000,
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
    return { storeId: store.id, offerId: offer.id, roomId: room.id };
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp([], { fakeRealtime: true });
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
    realtime = app.get<FakeRealtimePublisher>(RealtimePublisher);
    presence = app.get<FakePresence>(PresenceService);
    push = app.get<FakePushPort>(PushPort);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(T0);
    realtime.sent.length = 0;
    realtime.fail = false;
    presence.online.clear();
    push.sent.length = 0;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token', async () => {
    await request(server).get('/conversations').expect(401);
    await request(server).get(`/conversations/${randomUUID()}`).expect(401);
  });

  it('no longer accepts or declines message requests', async () => {
    const { storeId } = await seedParties();
    // 통합 전에 남은 요청 방이라도 수락·거절 길은 없다(메시지 요청을 없앴다).
    const { roomId } = await seedRoom(storeId, { status: 'REQUESTED' });
    await prisma.conversation.update({
      where: { id: roomId },
      data: { requestedById: OTHER },
    });
    for (const action of ['accept', 'decline']) {
      await request(server)
        .post(`/conversations/${roomId}/request/${action}`)
        .set(authOwner)
        .expect(404);
    }
    expect(
      (await prisma.conversation.findUniqueOrThrow({ where: { id: roomId } }))
        .status,
    ).toBe('REQUESTED');
  });

  describe('realtime and push', () => {
    it('delivers a sent message to both members with their own mine flag, once per client id', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      const clientId = randomUUID();
      await send(authCreator, roomId, text('안녕하세요', clientId)).expect(201);
      await send(authCreator, roomId, text('안녕하세요', clientId)).expect(201);
      await flushMessages(app);
      const forOwner = realtime.receivedBy(USER_A, 'message.created');
      const forCreator = realtime.receivedBy(OTHER, 'message.created');
      expect(forOwner).toHaveLength(1);
      expect(forCreator).toHaveLength(1);
      expect(forOwner[0].payload).toMatchObject({
        conversationId: roomId,
        message: { seq: 1, mine: false, clientId: null, text: '안녕하세요' },
      });
      expect(forCreator[0].payload).toMatchObject({
        message: { seq: 1, mine: true, clientId },
      });
      // 같은 clientId로 다시 보내도 푸시는 한 번만 간다.
      expect(push.sent).toHaveLength(1);
    });

    it('tells only the reader about a read and only the one who muted about a mute', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      await send(authCreator, roomId, text()).expect(201);
      await flushMessages(app);
      realtime.sent.length = 0;
      await request(server)
        .post(`/conversations/${roomId}/read`)
        .set(authOwner)
        .send({ seq: 1 })
        .expect(204);
      await request(server)
        .put(`/conversations/${roomId}/mute`)
        .set(authCreator)
        .send({ muted: true })
        .expect(200);
      expect(realtime.sent).toEqual([
        {
          userIds: [USER_A],
          event: 'conversation.updated',
          payload: { conversationId: roomId, reason: 'READ' },
        },
        {
          userIds: [OTHER],
          event: 'conversation.updated',
          payload: { conversationId: roomId, reason: 'STATUS' },
        },
      ]);
    });

    it('sends nothing for a failed send and does not fail a send when the delivery fails', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId, { status: 'CLOSED' });
      await send(authCreator, roomId, text()).expect(409);
      expect(realtime.sent).toEqual([]);
      expect(push.sent).toEqual([]);
      await prisma.conversation.update({
        where: { id: roomId },
        data: { status: 'OPEN' },
      });
      realtime.fail = true;
      await send(authCreator, roomId, text()).expect(201);
      await flushMessages(app);
      // 실시간 전달이 실패해도 메시지는 저장되고 푸시는 간다.
      expect(await messages(authOwner, roomId)).toHaveLength(1);
      expect(push.sent).toHaveLength(1);
    });

    it('treats a connected receiver as online and does not push', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      presence.online.add(USER_A);
      await send(authCreator, roomId, text()).expect(201);
      await flushMessages(app);
      expect(push.sent).toEqual([]);
    });

    it('answers a send without waiting for the connection check or the push', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      // 연결 확인이 끝나지 않는 상황(Redis 응답 시간 제한 대기)에서도 보내기 응답은 바로 온다.
      let release: (online: boolean) => void = () => undefined;
      const original = presence.isOnline.bind(presence);
      const asked = new Promise<void>((resolve) => {
        presence.isOnline = () =>
          new Promise<boolean>((answer) => {
            release = answer;
            resolve();
          });
      });
      try {
        await send(authCreator, roomId, text()).expect(201);
        // 응답은 이미 왔는데 연결 확인은 아직 답이 없다.
        await asked;
        expect(push.sent).toEqual([]);
        release(false);
        await flushMessages(app);
        expect(push.sent).toHaveLength(1);
      } finally {
        presence.isOnline = original;
      }
    });
  });

  describe('sending', () => {
    it('numbers 20 concurrent sends without gaps or duplicates', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      const responses = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          send(
            i % 2 === 0 ? authOwner : authCreator,
            roomId,
            text(`메시지 ${i}`),
          ),
        ),
      );
      expect(responses.map((r) => r.status)).toEqual(Array(20).fill(201));
      const seqs = responses
        .map((r) => (r.body as Msg).seq)
        .sort((a, b) => a - b);
      expect(seqs).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
      const rows = await prisma.message.findMany({ orderBy: { seq: 'asc' } });
      expect(rows.map((r) => r.seq)).toEqual(seqs);
      expect(
        (await prisma.conversation.findUniqueOrThrow({ where: { id: roomId } }))
          .lastSeq,
      ).toBe(20);
    });

    it('returns the first message again for a repeated client id', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      const clientId = randomUUID();
      const first = await send(
        authOwner,
        roomId,
        text('첫 글', clientId),
      ).expect(201);
      const second = await send(
        authOwner,
        roomId,
        text('두 번째 글', clientId),
      ).expect(201);
      expect((second.body as Msg).id).toBe((first.body as Msg).id);
      expect((second.body as Msg).text).toBe('첫 글');
      expect(await prisma.message.count()).toBe(1);
    });

    it('keeps one row when the same client id arrives twice at the same time', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      const clientId = randomUUID();
      const [a, b] = await Promise.all([
        send(authOwner, roomId, text('같은 글', clientId)),
        send(authOwner, roomId, text('같은 글', clientId)),
      ]);
      expect([a.status, b.status]).toEqual([201, 201]);
      expect((a.body as Msg).id).toBe((b.body as Msg).id);
      const rows = await prisma.message.findMany();
      expect(rows).toHaveLength(1);
      // 진 쪽의 번호 증가는 문장과 함께 사라져 다음 번호가 빠지지 않는다.
      await send(authCreator, roomId, text('다음 글')).expect(201);
      expect(
        (await prisma.message.findMany({ orderBy: { seq: 'asc' } })).map(
          (r) => r.seq,
        ),
      ).toEqual([1, 2]);
    });

    it('copies the creator card title and photo path into a content card', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      const res = await send(authCreator, roomId, {
        clientId: randomUUID(),
        kind: 'CONTENT_CARD',
      }).expect(201);
      const body = res.body as Msg;
      expect(body).toMatchObject({
        kind: 'CONTENT_CARD',
        text: null,
        mine: true,
      });
      expect(body.card?.title).toBe('출근길 한 컵');
      expect(body.card?.photoUrl).toContain(`featured-posts/${OTHER}/card.jpg`);
      // 프로필의 카드를 고쳐도 보낸 카드는 그대로다.
      await setCardPost(prisma, OTHER, {
        caption: '바뀐 제목',
        mediaPath: `featured-posts/${OTHER}/changed.jpg`,
      });
      const seen = await messages(authOwner, roomId);
      expect(seen[0].card?.title).toBe('출근길 한 컵');
      expect(seen[0].mine).toBe(false);
      const row = await prisma.message.findFirstOrThrow();
      expect(row).toMatchObject({
        cardTitle: '출근길 한 컵',
        cardPhotoPath: `featured-posts/${OTHER}/card.jpg`,
      });
    });

    it('treats a null text on a content card as not sent, but still refuses a null or empty text on a text message', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      // 생성된 클라이언트는 보내지 않은 칸을 null로 보낸다.
      const res = await send(authCreator, roomId, {
        clientId: randomUUID(),
        kind: 'CONTENT_CARD',
        text: null,
      }).expect(201);
      expect(res.body).toMatchObject({ kind: 'CONTENT_CARD', text: null });
      // 카드에 글을 실제로 붙이면 여전히 거절이다.
      await send(authCreator, roomId, {
        clientId: randomUUID(),
        kind: 'CONTENT_CARD',
        text: '글',
      }).expect(400);
      for (const bad of [null, '']) {
        const refused = await send(authCreator, roomId, {
          clientId: randomUUID(),
          kind: 'TEXT',
          text: bad,
        }).expect(400);
        expect(codeOf(refused)).toBe('VALIDATION_FAILED');
      }
      expect(await prisma.message.count()).toBe(1);
    });

    it('refuses a content card from the store owner and one without a card', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      const card = { clientId: randomUUID(), kind: 'CONTENT_CARD' };
      expect(codeOf(await send(authOwner, roomId, card).expect(403))).toBe(
        'FORBIDDEN',
      );
      await setCardPost(prisma, OTHER, null);
      expect(codeOf(await send(authCreator, roomId, card).expect(409))).toBe(
        'CONFLICT',
      );
      expect(await prisma.message.count()).toBe(0);
    });

    it('validates the body', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      await send(authOwner, roomId, { kind: 'TEXT', text: '글' }).expect(400);
      await send(authOwner, roomId, {
        clientId: 'x',
        kind: 'TEXT',
        text: '글',
      }).expect(400);
      await send(authOwner, roomId, text('')).expect(400);
      await send(authOwner, roomId, text('   ')).expect(400);
      await send(authOwner, roomId, text('가'.repeat(1001))).expect(400);
      await send(authOwner, roomId, {
        clientId: randomUUID(),
        kind: 'SYSTEM',
        text: '글',
      }).expect(400);
      await send(authOwner, roomId, text('가'.repeat(1000))).expect(201);
    });

    it('refuses to send into a room that is not open', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId, { status: 'CLOSED' });
      expect(codeOf(await send(authOwner, roomId, text()).expect(409))).toBe(
        'CONFLICT',
      );
      expect(codeOf(await send(authCreator, roomId, text()).expect(409))).toBe(
        'CONFLICT',
      );
      await prisma.conversation.update({
        where: { id: roomId },
        data: { status: 'CLOSED', closedReason: 'BLOCKED' },
      });
      await send(authCreator, roomId, text()).expect(409);
      expect(await prisma.message.count()).toBe(0);
    });

    it('publishes a message created event for the subscribers', async () => {
      const { storeId } = await seedParties();
      const { roomId, collaborationId } = await seedRoom(storeId);
      const seen: MessageCreated[] = [];
      app.get(MessageEvents).subscribe((event) => {
        seen.push(event);
        return Promise.resolve();
      });
      const res = await send(authOwner, roomId, text()).expect(201);
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({
        conversationId: roomId,
        collaborationId,
        message: { id: (res.body as Msg).id, seq: 1, senderId: USER_A },
      });
      expect([...seen[0].memberIds].sort()).toEqual([USER_A, OTHER].sort());
    });
  });

  describe('reading', () => {
    it('returns 404 to a user who is not a member for every conversation route', async () => {
      await seedParties();
      const roomId = await seedStrangersRoom();
      const missing = randomUUID();
      for (const id of [roomId, missing]) {
        await request(server)
          .get(`/conversations/${id}`)
          .set(authOwner)
          .expect(404);
        await request(server)
          .get(`/conversations/${id}/messages`)
          .set(authOwner)
          .expect(404);
        await send(authOwner, id, text()).expect(404);
        await request(server)
          .post(`/conversations/${id}/read`)
          .set(authOwner)
          .send({ seq: 0 })
          .expect(404);
        await request(server)
          .put(`/conversations/${id}/mute`)
          .set(authOwner)
          .send({ muted: true })
          .expect(404);
      }
      expect(await prisma.message.count()).toBe(0);
      expect(await list(authOwner)).toEqual([]);
    });

    it('pages backwards with beforeSeq and forwards with afterSeq', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      for (let i = 1; i <= 7; i++) {
        await send(authOwner, roomId, text(`글 ${i}`)).expect(201);
      }
      const seqs = (rows: Msg[]) => rows.map((r) => r.seq);
      expect(seqs(await messages(authCreator, roomId))).toEqual([
        1, 2, 3, 4, 5, 6, 7,
      ]);
      expect(seqs(await messages(authCreator, roomId, '?limit=3'))).toEqual([
        5, 6, 7,
      ]);
      expect(
        seqs(await messages(authCreator, roomId, '?beforeSeq=5&limit=2')),
      ).toEqual([3, 4]);
      expect(seqs(await messages(authCreator, roomId, '?afterSeq=5'))).toEqual([
        6, 7,
      ]);
      expect(
        seqs(await messages(authCreator, roomId, '?afterSeq=0&limit=2')),
      ).toEqual([1, 2]);
      await request(server)
        .get(`/conversations/${roomId}/messages?limit=51`)
        .set(authCreator)
        .expect(400);
    });

    it('counts unread messages from lastReadSeq and never moves it backwards', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      for (let i = 1; i <= 3; i++) {
        await send(authOwner, roomId, text(`글 ${i}`)).expect(201);
      }
      expect((await list(authCreator))[0].unreadCount).toBe(3);
      // 내가 보낸 메시지는 내 안 읽은 수에 세지 않는다.
      expect((await list(authOwner))[0].unreadCount).toBe(0);
      const read = (seq: number) =>
        request(server)
          .post(`/conversations/${roomId}/read`)
          .set(authCreator)
          .send({ seq });
      await read(2).expect(204);
      expect((await list(authCreator))[0].unreadCount).toBe(1);
      await read(1).expect(204);
      expect((await detail(authCreator, roomId)).lastReadSeq).toBe(2);
      expect(codeOf(await read(4).expect(400))).toBe('VALIDATION_FAILED');
      await read(3).expect(204);
      expect((await list(authCreator))[0].unreadCount).toBe(0);
    });

    it('sets the mute flag per member', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      const res = await request(server)
        .put(`/conversations/${roomId}/mute`)
        .set(authCreator)
        .send({ muted: true })
        .expect(200);
      expect(res.body).toEqual({ muted: true });
      expect((await list(authCreator))[0].muted).toBe(true);
      expect((await list(authOwner))[0].muted).toBe(false);
      await request(server)
        .put(`/conversations/${roomId}/mute`)
        .set(authCreator)
        .send({ muted: false })
        .expect(200);
      expect((await list(authCreator))[0].muted).toBe(false);
    });

    it('renders an announcement line for the one who dropped and for the other side', async () => {
      const { storeId } = await seedParties();
      const { roomId } = await seedRoom(storeId);
      await prisma.$transaction(async (tx) => {
        await app
          .get(ConversationsService)
          .postSystem(roomId, 'DROPPED', { droppedById: OTHER }, tx);
      });
      const [mine] = await messages(authCreator, roomId);
      const [theirs] = await messages(authOwner, roomId);
      expect(mine).toMatchObject({
        kind: 'SYSTEM',
        mine: false,
        text: '협의를 그만뒀어요.',
      });
      expect(theirs.text).toBe('이번에는 함께하기 어렵대요.');
    });
  });

  describe('the list and the room head', () => {
    it('puts the latest message first and cuts the preview at 60 characters', async () => {
      const { storeId } = await seedParties();
      const quiet = await seedRoom(storeId);
      // 같은 쌍의 협업이 하나뿐이라 두 번째 방은 다른 크리에이터와 만든다.
      const other = randomUUID();
      await prisma.user.create({ data: { id: other, role: 'CREATOR' } });
      await prisma.creatorProfile.create({
        data: {
          userId: other,
          displayName: '먼저 쓴 사람',
          regionSido: '서울특별시',
        },
      });
      const earlierCollab = await prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage: 'FUNDED',
          commissionerId: USER_A,
          creatorId: other,
          storeId,
          terms: STORE_TERMS,
          settlementMethod: 'FIXED',
        },
      });
      const earlier = await prisma.conversation.create({
        data: {
          collaborationId: earlierCollab.id,
          status: 'OPEN',
          members: { create: [{ userId: USER_A }, { userId: other }] },
        },
      });
      await send(authOwner, earlier.id, text('먼저 보낸 글')).expect(201);
      clock.set(new Date(T0.getTime() + 60_000));
      await send(authCreator, quiet.roomId, text('가'.repeat(61))).expect(201);
      const rooms = await list(authOwner);
      expect(rooms.map((r) => r.id)).toEqual([quiet.roomId, earlier.id]);
      expect(rooms.map((r) => r.section)).toEqual(['NORMAL', 'NORMAL']);
      expect(rooms[0]).toMatchObject({ unreadCount: 1 });
      expect(rooms[0].lastMessage?.preview).toBe(`${'가'.repeat(60)}…`);
      expect(rooms[0].counterpart).toMatchObject({
        userId: OTHER,
        name: '하루 한 컵',
      });
      expect(rooms[1]).toMatchObject({
        unreadCount: 0,
        counterpart: { userId: other, name: '먼저 쓴 사람' },
        lastMessage: { preview: '먼저 보낸 글' },
      });
    });

    it('shows the accepted terms of a store offer in the room head', async () => {
      const { storeId } = await seedParties();
      const { roomId, collaborationId } = await seedRoom(storeId);
      const asCreator = await detail(authCreator, roomId);
      expect(asCreator).toMatchObject({
        kind: 'STORE_OFFER',
        contextLabel: '한그릇 라멘',
        counterpart: { userId: USER_A, name: '한그릇 라멘' },
        storeTerms: { format: 'REELS', fixedCash: 100000 },
        collaborationId,
        stage: 'FUNDED',
        myRole: 'CREATOR',
        requestedByMe: false,
        blockedByMe: false,
        lastSeq: 0,
        contractStatus: 'NONE',
        canSend: true,
        canSendContentCard: true,
        // 협업 방은 오퍼 머리 대신 수락된 조건을 보인다.
        offerId: null,
        offerHead: null,
        stageLabel: null,
      });
      const asOwner = await detail(authOwner, roomId);
      expect(asOwner).toMatchObject({
        myRole: 'COMMISSIONER',
        canSendContentCard: false,
        counterpart: { userId: OTHER, name: '하루 한 컵' },
      });
      for (const head of [asCreator, asOwner]) {
        for (const field of RETIRED_HEAD_FIELDS) {
          expect(head).not.toHaveProperty(field);
        }
      }
    });
  });

  describe('offer rooms', () => {
    type ProposalRow = { offerId: string; group: string };
    const proposalRows = async (auth: Record<string, string>) => {
      const rows: ProposalRow[] = [];
      for (const tab of ['active', 'ended']) {
        const res = await request(server)
          .get(`/offers/proposals?tab=${tab}`)
          .set(auth)
          .expect(200);
        rows.push(...(res.body as ProposalRow[]));
      }
      return rows;
    };

    it('lists an offer room with the store name and a proposing label', async () => {
      const { roomId } = await seedOfferRoom();
      const forCreator = await list(authCreator);
      expect(forCreator).toHaveLength(1);
      expect(forCreator[0]).toMatchObject({
        id: roomId,
        kind: 'STORE_OFFER',
        status: 'OPEN',
        section: 'NORMAL',
        counterpart: { userId: USER_A, name: '한그릇 라멘' },
        contextLabel: '한그릇 라멘',
        stageLabel: '제안 중',
        lastMessage: null,
        unreadCount: 0,
      });
      const forOwner = await list(authOwner);
      expect(forOwner[0]).toMatchObject({
        id: roomId,
        counterpart: { userId: OTHER, name: '하루 한 컵' },
        contextLabel: '한그릇 라멘',
        stageLabel: '제안 중',
      });
    });

    it('drops the proposing label once the proposal ended and the room closed', async () => {
      const { offerId, roomId } = await seedOfferRoom();
      // 판본 1을 쓴 사장님이 끝낸다: 방이 닫힌다.
      await request(server)
        .post(`/offers/${offerId}/end`)
        .set(authOwner)
        .send({ reason: 'SCHEDULE' })
        .expect(200);
      for (const auth of [authOwner, authCreator]) {
        const [row] = await list(auth);
        expect(row).toMatchObject({
          id: roomId,
          kind: 'STORE_OFFER',
          status: 'CLOSED',
          contextLabel: '한그릇 라멘',
          stageLabel: null,
        });
        expect((await detail(auth, roomId)).stageLabel).toBeNull();
      }
    });

    it('shows the latest version summary and whose turn it is in an offer room head', async () => {
      const { offerId, roomId } = await seedOfferRoom();
      // 크리에이터가 판본 2를 보냈다: 이제 사장님 차례다.
      await addVersion(prisma, offerId, 'CREATOR', {
        format: 'SHORTS',
        pieces: 2,
        fixedCash: 30000,
        viewRatePerThousand: 2000,
        perViewCap: 60000,
      });
      const asOwner = await detail(authOwner, roomId);
      expect(asOwner).toMatchObject({
        kind: 'STORE_OFFER',
        collaborationId: null,
        stage: null,
        offerId,
        offerHead: {
          version: 2,
          format: 'SHORTS',
          pieces: 2,
          maxCashBurden: 90000,
          myTurn: true,
        },
        myRole: 'COMMISSIONER',
        counterpart: { userId: OTHER, name: '하루 한 컵' },
        stageLabel: '제안 중',
        storeTerms: null,
        contractStatus: 'NONE',
        canSend: true,
        canSendContentCard: false,
      });
      // 대화방에서는 조건을 바꾸지 않는다(판본은 제안 화면에서 낸다): 조건 제안 칸 자체가 없다.
      for (const field of RETIRED_HEAD_FIELDS) {
        expect(asOwner).not.toHaveProperty(field);
      }
      const asCreator = await detail(authCreator, roomId);
      expect(asCreator).toMatchObject({
        myRole: 'CREATOR',
        counterpart: { userId: USER_A, name: '한그릇 라멘' },
        offerHead: { version: 2, myTurn: false },
        canSend: true,
        canSendContentCard: true,
      });
    });

    it('shows the same turn in the room head as in the proposal box', async () => {
      const { offerId, roomId } = await seedOfferRoom();
      const compare = async () => {
        for (const auth of [authOwner, authCreator]) {
          const head = (await detail(auth, roomId)).offerHead;
          const row = (await proposalRows(auth)).find(
            (r) => r.offerId === offerId,
          );
          expect(row).toBeDefined();
          expect(head?.myTurn).toBe(row?.group === 'MY_TURN');
        }
      };
      // 판본 1(사장님이 보냄): 크리에이터 차례.
      expect((await detail(authCreator, roomId)).offerHead?.myTurn).toBe(true);
      await compare();
      // 판본 2(크리에이터가 보냄): 사장님 차례.
      await addVersion(prisma, offerId, 'CREATOR', { fixedCash: 30000 });
      expect((await detail(authOwner, roomId)).offerHead?.myTurn).toBe(true);
      await compare();
      // 응답 기한이 지나면 아무의 차례도 아니다(제안함은 끝난 제안으로 옮긴다).
      clock.set(new Date(T0.getTime() + 8 * DAY));
      expect((await detail(authOwner, roomId)).offerHead?.myTurn).toBe(false);
      await compare();
    });

    it('lets both members send, read and mark read in an offer room', async () => {
      const { roomId } = await seedOfferRoom();
      await send(authOwner, roomId, text('사장님 글')).expect(201);
      await send(authCreator, roomId, text('크리에이터 글')).expect(201);
      await send(authCreator, roomId, text('하나 더')).expect(201);
      const seen = await messages(authOwner, roomId);
      expect(seen.map((m) => [m.seq, m.text, m.mine])).toEqual([
        [1, '사장님 글', true],
        [2, '크리에이터 글', false],
        [3, '하나 더', false],
      ]);
      expect((await messages(authCreator, roomId)).map((m) => m.mine)).toEqual([
        false,
        true,
        true,
      ]);
      expect((await list(authOwner))[0]).toMatchObject({
        unreadCount: 2,
        lastMessage: { kind: 'TEXT', preview: '하나 더' },
      });
      await request(server)
        .post(`/conversations/${roomId}/read`)
        .set(authOwner)
        .send({ seq: 3 })
        .expect(204);
      expect((await list(authOwner))[0].unreadCount).toBe(0);
      expect((await detail(authOwner, roomId)).lastReadSeq).toBe(3);
      await request(server)
        .put(`/conversations/${roomId}/mute`)
        .set(authCreator)
        .send({ muted: true })
        .expect(200);
      expect((await detail(authCreator, roomId)).muted).toBe(true);
      // 받는 쪽에게는 실시간과 푸시가 간다(협업 방과 같다).
      await flushMessages(app);
      expect(realtime.receivedBy(OTHER, 'message.created')).toHaveLength(3);
      expect(realtime.receivedBy(USER_A, 'message.created')).toHaveLength(3);
      expect(push.sent.length).toBeGreaterThan(0);
    });

    it('returns 404 for an offer room to anyone who is not a member', async () => {
      const { roomId } = await seedOfferRoom();
      await prisma.user.create({ data: { id: STRANGER, role: 'CREATOR' } });
      await request(server)
        .get(`/conversations/${roomId}`)
        .set(authStranger)
        .expect(404);
      await request(server)
        .get(`/conversations/${roomId}/messages`)
        .set(authStranger)
        .expect(404);
      await send(authStranger, roomId, text()).expect(404);
      await request(server)
        .post(`/conversations/${roomId}/read`)
        .set(authStranger)
        .send({ seq: 0 })
        .expect(404);
      await request(server)
        .put(`/conversations/${roomId}/mute`)
        .set(authStranger)
        .send({ muted: true })
        .expect(404);
      expect(await prisma.message.count()).toBe(0);
      expect(await list(authStranger)).toEqual([]);
    });
  });

  describe('opening a room', () => {
    it('opens a closed room when the two sides are blocked', async () => {
      const { storeId } = await seedParties();
      await prisma.block.create({
        data: { blockerId: USER_A, blockedId: OTHER },
      });
      const collaboration = await prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage: 'FUNDED',
          commissionerId: USER_A,
          creatorId: OTHER,
          storeId,
          terms: STORE_TERMS,
          settlementMethod: 'FIXED',
        },
      });
      const room = await prisma.$transaction((tx) =>
        app
          .get(ConversationsService)
          .openForCollaboration(collaboration.id, { status: 'OPEN' }, tx),
      );
      expect(room).toMatchObject({ status: 'CLOSED', closedReason: 'BLOCKED' });
      expect(await prisma.conversationMember.count()).toBe(2);
      await send(authOwner, room.id, text()).expect(409);
      expect((await detail(authOwner, room.id)).blockedByMe).toBe(true);
      expect((await detail(authCreator, room.id)).blockedByMe).toBe(false);
    });

    it('returns the existing room instead of creating a second one', async () => {
      const { storeId } = await seedParties();
      const { collaborationId, roomId } = await seedRoom(storeId);
      const room = await prisma.$transaction((tx) =>
        app
          .get(ConversationsService)
          .openForCollaboration(collaborationId, { status: 'OPEN' }, tx),
      );
      expect(room.id).toBe(roomId);
      expect(await prisma.conversation.count()).toBe(1);
    });

    it('adds the conversation id to the collaboration', async () => {
      const { storeId } = await seedParties();
      const { collaborationId, roomId } = await seedRoom(storeId);
      const res = await request(server)
        .get(`/collaborations/${collaborationId}`)
        .set(authCreator)
        .expect(200);
      expect(res.body).toMatchObject({ conversationId: roomId });
    });
  });
});
