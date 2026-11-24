import { INestApplication } from '@nestjs/common';
import { KeepDropReason, KeepKind, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/common/clock';
import { KeepService } from '../src/keep/keep.service';
import {
  authBrand,
  authCreator,
  authStranger,
} from './helpers/contracted-collaboration';
import { createOffer } from './helpers/create-offer';
import { createTestApp, httpOf } from './helpers/create-test-app';
import {
  NOON,
  settledBrandCollaboration,
  settledStoreCollaboration,
} from './helpers/settled-collaborations';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { OTHER, STRANGER, USER_A } from './support/fake-token-verifier';

jest.setTimeout(120000);

// 보관함. 브랜드 협업은 user-a가 브랜드, user-b가 크리에이터이고, 가게 협업은 user-a가 크리에이터, user-b가 사장님이다.
const DAY = 24 * 60 * 60 * 1000;

interface EntryBody {
  id: string;
  collaborationId: string;
  kind: string;
  dropReason: string | null;
  hasRetrospective: boolean;
  wantAgain: boolean | null;
  counterpart: {
    userId: string;
    kind: string;
    name: string;
    photoUrl: string | null;
  };
  contextLabel: string;
  availableFrom: string | null;
  hopeFee: number | null;
  endedAt: string;
  hasContract: boolean;
  conversationId: string;
  canMakeGreeting: boolean;
  nextAction: { kind: string; targetId: string } | null;
}

describe('keep entries', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;

  const list = async (auth: Record<string, string>, tab?: string) =>
    (
      await request(server)
        .get(`/keep-entries${tab ? `?tab=${tab}` : ''}`)
        .set(auth)
        .expect(200)
    ).body as EntryBody[];
  const patch = (id: string, body: object, auth = authCreator) =>
    request(server).patch(`/keep-entries/${id}`).set(auth).send(body);
  const greet = (id: string, auth = authCreator) =>
    request(server).post(`/keep-entries/${id}/greeting`).set(auth);
  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const messageOf = (res: request.Response) =>
    (res.body as { error: { message: string } }).error.message;
  const entryOf = (ownerId: string, collaborationId: string) =>
    prisma.keepEntry.findUniqueOrThrow({
      where: { ownerId_collaborationId: { ownerId, collaborationId } },
    });

  // 협업·대화방·보관함 줄을 최소한으로 직접 만든다(탭과 정렬 시험용). 주인은 크리에이터 user-b, 상대는 사장님 user-a다.
  let seeded = 0;
  async function seedEntry(over: {
    kind: KeepKind;
    dropReason?: KeepDropReason | null;
    wantAgain?: boolean | null;
    endedAt: Date;
    roomStatus?: 'OPEN' | 'CLOSED';
  }): Promise<{ collaborationId: string; entryId: string }> {
    seeded += 1;
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: over.kind === 'COMPLETED' ? 'SETTLED' : 'CANCELLED',
        commissionerId: USER_A,
        creatorId: OTHER,
        terms: {},
        settlementMethod: 'NONE',
        fundedAt: NOON,
        createdAt: new Date(NOON.getTime() - seeded * DAY),
      },
    });
    await prisma.conversation.create({
      data: {
        collaborationId: collaboration.id,
        status: over.roomStatus ?? 'OPEN',
        closedReason: over.roomStatus === 'CLOSED' ? 'BLOCKED' : null,
        members: { create: [{ userId: USER_A }, { userId: OTHER }] },
      },
    });
    const entry = await prisma.keepEntry.create({
      data: {
        ownerId: OTHER,
        counterpartId: USER_A,
        collaborationId: collaboration.id,
        kind: over.kind,
        dropReason: over.dropReason ?? null,
        wantAgain: over.wantAgain ?? null,
        endedAt: over.endedAt,
      },
    });
    return { collaborationId: collaboration.id, entryId: entry.id };
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(NOON);
    seeded = 0;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('list', () => {
    it('lists completed, dropped and want-again entries on the right tabs', async () => {
      await prisma.user.createMany({
        data: [
          { id: USER_A, role: 'STORE' },
          { id: OTHER, role: 'CREATOR' },
        ],
      });
      const t = (days: number) => new Date(NOON.getTime() - days * DAY);
      const plain = await seedEntry({ kind: 'COMPLETED', endedAt: t(3) });
      const again = await seedEntry({
        kind: 'COMPLETED',
        wantAgain: true,
        endedAt: t(1),
      });
      const justOnce = await seedEntry({
        kind: 'COMPLETED',
        wantAgain: false,
        endedAt: t(2),
      });
      const dropped = await seedEntry({
        kind: 'DROPPED',
        dropReason: 'SCHEDULE',
        endedAt: t(4),
      });
      const ids = (entries: EntryBody[]) => entries.map((e) => e.id);
      // 전체: 이번만 할래요를 고른 완료 줄만 빠지고, 끝난 지 최근인 것부터.
      expect(ids(await list(authCreator))).toEqual([
        again.entryId,
        plain.entryId,
        dropped.entryId,
      ]);
      expect(ids(await list(authCreator, 'all'))).toEqual(
        ids(await list(authCreator)),
      );
      expect(ids(await list(authCreator, 'completed'))).toEqual([
        again.entryId,
        justOnce.entryId,
        plain.entryId,
      ]);
      expect(ids(await list(authCreator, 'dropped'))).toEqual([
        dropped.entryId,
      ]);
      const [first] = await list(authCreator, 'dropped');
      expect(first).toMatchObject({
        kind: 'DROPPED',
        dropReason: 'SCHEDULE',
        hasRetrospective: false,
        wantAgain: null,
        availableFrom: null,
        hopeFee: null,
        hasContract: false,
        canMakeGreeting: true,
      });
      expect(first.endedAt).toBe(t(4).toISOString());
      // 사장님(user-a)은 자기 줄이 없다: 내 줄만 읽는다.
      expect(await list(authBrand)).toEqual([]);
      await request(server)
        .get('/keep-entries?tab=bogus')
        .set(authCreator)
        .expect(400);
      await request(server).get('/keep-entries').expect(401);
    });

    it('describes the counterpart, the context and the contract of a brand collaboration', async () => {
      const settled = await settledBrandCollaboration(app, prisma);
      const room = await prisma.conversation.findFirstOrThrow({
        where: { collaborationId: settled.id },
      });
      const [forCreator] = await list(authCreator);
      expect(forCreator).toMatchObject({
        collaborationId: settled.id,
        kind: 'COMPLETED',
        dropReason: null,
        hasRetrospective: false,
        wantAgain: null,
        counterpart: { userId: USER_A, kind: 'BRAND', name: '느린결' },
        contextLabel: '나만의 아침 루틴 속 작은 포인트',
        hasContract: true,
        conversationId: room.id,
        canMakeGreeting: true,
        // 브랜드의 진행 중 캠페인이 이 줄의 캠페인과 같아 다음 걸음이 없다.
        nextAction: null,
      });
      const [forBrand] = await list(authBrand);
      expect(forBrand).toMatchObject({
        counterpart: { userId: OTHER, kind: 'CREATOR', name: '하루 한 컵' },
        hasContract: true,
        nextAction: null,
      });
    });
  });

  describe('next step', () => {
    it('offers send offer to a store owner and like campaign to a creator', async () => {
      const settled = await settledBrandCollaboration(app, prisma, {
        newCampaign: true,
      });
      // 브랜드: 이 줄의 캠페인과 다른 진행 중 캠페인이 있다. 크리에이터: 브랜드의 진행 중 캠페인이 이 줄의 것과 다르다.
      const [brand] = await list(authBrand);
      expect(brand.nextAction).toEqual({
        kind: 'LIKE_CREATOR',
        targetId: settled.creatorId,
      });
      const [creator] = await list(authCreator);
      expect(creator.nextAction).toEqual({
        kind: 'LIKE_CAMPAIGN',
        targetId: settled.newCampaignId,
      });
    });

    it('offers send offer to a store owner and apply to a creator for a store collaboration', async () => {
      const settled = await settledStoreCollaboration(app, prisma);
      const [owner] = await list(authCreator);
      expect(owner).toMatchObject({
        counterpart: {
          userId: settled.creatorId,
          kind: 'CREATOR',
          name: '모카',
        },
        contextLabel: '하루 한 컵',
        hasContract: false,
        conversationId: settled.conversationId,
        nextAction: { kind: 'SEND_OFFER', targetId: settled.creatorId },
      });
      const [creator] = await list(authBrand);
      expect(creator).toMatchObject({
        counterpart: {
          userId: settled.ownerId,
          kind: 'STORE',
          name: '하루 한 컵',
        },
        nextAction: { kind: 'APPLY_STORE', targetId: settled.storeId },
      });
    });

    it('hides the next step for a blocked counterpart, an open offer or an unpublished store', async () => {
      const settled = await settledStoreCollaboration(app, prisma);
      // 열린 오퍼: 사장님이 같은 크리에이터에게 보낸 답 없는 오퍼가 있으면 다시 오퍼를 보낼 수 없다.
      await createOffer(prisma, {
        storeId: settled.storeId,
        creatorId: settled.creatorId,
        status: 'SENT',
        expiresAt: new Date(NOON.getTime() + 7 * DAY),
      });
      expect((await list(authCreator))[0].nextAction).toBeNull();
      // 크리에이터 쪽은 열린 오퍼가 있어도 같은 쌍의 일이라 지원하기도 없다.
      expect((await list(authBrand))[0].nextAction).toBeNull();
      await prisma.offer.updateMany({ data: { status: 'CANCELLED' } });
      expect((await list(authCreator))[0].nextAction).not.toBeNull();
      // 차단: 어느 쪽이 차단했든 서로 다음 걸음이 없다.
      await prisma.block.create({
        data: { blockerId: settled.creatorId, blockedId: settled.ownerId },
      });
      expect((await list(authCreator))[0].nextAction).toBeNull();
      expect((await list(authBrand))[0].nextAction).toBeNull();
      await prisma.block.deleteMany();
      // 가게를 비공개로 돌리면 크리에이터는 지원할 곳이 없다.
      await prisma.store.update({
        where: { id: settled.storeId },
        data: { status: 'DRAFT' },
      });
      expect((await list(authBrand))[0].nextAction).toBeNull();
      expect((await list(authCreator))[0].nextAction).not.toBeNull();
    });

    it('hides the next step while an unfinished collaboration with the same person exists', async () => {
      const settled = await settledStoreCollaboration(app, prisma);
      expect((await list(authCreator))[0].nextAction).not.toBeNull();
      await prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage: 'FUNDED',
          commissionerId: settled.ownerId,
          creatorId: settled.creatorId,
          terms: {},
          settlementMethod: 'NONE',
        },
      });
      expect((await list(authCreator))[0].nextAction).toBeNull();
    });
  });

  describe('edit', () => {
    it('saves the available date and the hope fee on my entry only', async () => {
      const settled = await settledBrandCollaboration(app, prisma);
      const [mine] = await list(authCreator);
      const res = await patch(mine.id, {
        availableFrom: '2027-03-03',
        hopeFee: 7770000,
      }).expect(200);
      expect(res.body).toMatchObject({
        id: mine.id,
        availableFrom: '2027-03-03',
        hopeFee: 7770000,
      });
      expect(await entryOf(OTHER, settled.id)).toMatchObject({
        availableFrom: new Date('2027-03-03T00:00:00.000Z'),
        hopeFee: 7770000,
      });
      // 상대의 줄과 상대가 보는 목록에는 값이 없다.
      expect(await entryOf(USER_A, settled.id)).toMatchObject({
        availableFrom: null,
        hopeFee: null,
      });
      expect(JSON.stringify(await list(authBrand))).not.toMatch(
        /7770000|2027-03-03/,
      );
      // 한쪽만 보내면 다른 쪽은 그대로, null이면 비운다.
      await patch(mine.id, { hopeFee: 400000 }).expect(200);
      expect(await entryOf(OTHER, settled.id)).toMatchObject({
        availableFrom: new Date('2027-03-03T00:00:00.000Z'),
        hopeFee: 400000,
      });
      const cleared = await patch(mine.id, {
        availableFrom: null,
        hopeFee: null,
      }).expect(200);
      expect(cleared.body).toMatchObject({
        availableFrom: null,
        hopeFee: null,
      });
    });

    it('rejects a hope fee not in 10000 steps or a past available date', async () => {
      await settledBrandCollaboration(app, prisma);
      const [mine] = await list(authCreator);
      for (const hopeFee of [455000, 5000, 10_010_000, 0, 1.5]) {
        await patch(mine.id, { hopeFee }).expect(400);
      }
      for (const availableFrom of ['2026-11-10', '2027-02-30', '내일']) {
        await patch(mine.id, { availableFrom }).expect(400);
      }
      await patch(mine.id, { rating: 5 }).expect(400);
      await patch(mine.id, { availableFrom: '2026-11-11' }).expect(200);
    });

    it('lets a stored past date go back unchanged but refuses a new past date', async () => {
      const settled = await settledBrandCollaboration(app, prisma);
      const [mine] = await list(authCreator);
      await prisma.keepEntry.update({
        where: { id: mine.id },
        data: {
          availableFrom: new Date('2026-10-01T00:00:00.000Z'),
          hopeFee: 300000,
        },
      });
      // 앱이 지난 날짜를 그대로 두고 희망 제작비만 바꿔 다시 보낸다.
      const res = await patch(mine.id, {
        availableFrom: '2026-10-01',
        hopeFee: 500000,
      }).expect(200);
      expect(res.body).toMatchObject({
        availableFrom: '2026-10-01',
        hopeFee: 500000,
      });
      expect((await entryOf(OTHER, settled.id)).hopeFee).toBe(500000);
      await patch(mine.id, { availableFrom: '2026-10-02' }).expect(400);
      expect((await entryOf(OTHER, settled.id)).availableFrom).toEqual(
        new Date('2026-10-01T00:00:00.000Z'),
      );
    });

    it('returns 404 when editing another user keep entry', async () => {
      await settledBrandCollaboration(app, prisma);
      const [mine] = await list(authCreator);
      const [theirs] = await list(authBrand);
      await patch(mine.id, { hopeFee: 400000 }, authBrand).expect(404);
      await patch(mine.id, { hopeFee: 400000 }, authStranger).expect(404);
      await patch(theirs.id, { hopeFee: 400000 }).expect(404);
      await patch('not-a-uuid', { hopeFee: 400000 }).expect(404);
      await greet(mine.id, authBrand).expect(404);
      await greet(mine.id, authStranger).expect(404);
      expect((await prisma.keepEntry.findMany()).map((e) => e.hopeFee)).toEqual(
        [null, null],
      );
    });

    it('shows the saved retrospective on my entry', async () => {
      const settled = await settledBrandCollaboration(app, prisma);
      await request(server)
        .put(`/collaborations/${settled.id}/retrospective`)
        .set(authCreator)
        .send({
          goodPoints: ['FREEDOM'],
          changePoints: [],
          nextAvailableFrom: '2027-03-03',
          nextHopeFee: 400000,
          wantAgain: false,
        })
        .expect(200);
      // 이번만 할래요를 고른 줄이라 기본(전체) 탭에는 없고 완료한 협업 탭에 있다.
      const [mine] = await list(authCreator, 'completed');
      expect(mine).toMatchObject({
        hasRetrospective: true,
        wantAgain: false,
        availableFrom: '2027-03-03',
        hopeFee: 400000,
      });
      // 이번만 할래요를 고른 완료 줄은 전체에서 빠지고 완료한 협업에만 있다.
      expect(await list(authCreator, 'all')).toEqual([]);
      expect((await list(authCreator, 'completed')).map((e) => e.id)).toEqual([
        mine.id,
      ]);
      // 회고를 쓰지 않은 상대의 줄은 그대로다.
      expect((await list(authBrand))[0]).toMatchObject({
        hasRetrospective: false,
        wantAgain: null,
      });
    });
  });

  describe('reconnect greeting', () => {
    it('builds a greeting for an open conversation without sending it', async () => {
      const settled = await settledStoreCollaboration(app, prisma);
      const [mine] = await list(authBrand);
      const messagesBefore = await prisma.message.count();
      const res = await greet(mine.id, authBrand).expect(200);
      expect(res.body).toEqual({
        conversationId: settled.conversationId,
        text: '하루 한 컵님, 지난번 「하루 한 컵」 협업 즐거웠어요. 새로 준비하는 콘텐츠가 있어 다시 이야기 나누고 싶어요.',
      });
      expect((res.body as { text: string }).text.length).toBeLessThanOrEqual(
        300,
      );
      // 대화방에 메시지를 보내지 않는다: 입력란에 넣는 것은 앱이고 보내기는 본인이 누른다.
      expect(await prisma.message.count()).toBe(messagesBefore);
      const room = await prisma.conversation.findUniqueOrThrow({
        where: { id: settled.conversationId },
      });
      expect(room.lastSeq).toBe(0);
    });

    it('never puts the drop reason into a greeting for a dropped entry', async () => {
      await prisma.user.createMany({
        data: [
          { id: USER_A, role: 'STORE' },
          { id: OTHER, role: 'CREATOR' },
        ],
      });
      const dropped = await seedEntry({
        kind: 'DROPPED',
        dropReason: 'BUDGET',
        endedAt: NOON,
      });
      const res = await greet(dropped.entryId).expect(200);
      const text = (res.body as { text: string }).text;
      expect(text).toContain('다시 이야기 나눠 보고 싶어요');
      expect(text).not.toMatch(/예산|BUDGET|일정|방향/);
    });

    it('refuses a greeting for a blocked conversation', async () => {
      const settled = await settledStoreCollaboration(app, prisma);
      await prisma.conversation.update({
        where: { id: settled.conversationId },
        data: { status: 'CLOSED', closedReason: 'BLOCKED' },
      });
      const [mine] = await list(authBrand);
      expect(mine.canMakeGreeting).toBe(false);
      const res = await greet(mine.id, authBrand).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect(messageOf(res)).toBe('대화가 종료돼 메시지를 만들 수 없어요.');
      // 만들지 못한 시도는 하루 횟수를 쓰지 않는다.
      expect((await entryOf(USER_A, settled.id)).greetingsOnDay).toBe(0);
    });

    it('limits greetings to ten per Korean day', async () => {
      const settled = await settledStoreCollaboration(app, prisma);
      const [mine] = await list(authBrand);
      for (let i = 0; i < 10; i += 1) {
        await greet(mine.id, authBrand).expect(200);
      }
      const eleventh = await greet(mine.id, authBrand).expect(429);
      expect(codeOf(eleventh)).toBe('RATE_LIMITED');
      expect((await entryOf(USER_A, settled.id)).greetingsOnDay).toBe(10);
      // 한국 날짜가 바뀌면 다시 쓸 수 있다: UTC로는 같은 날이어도 한국은 다음 날이다.
      clock.set(new Date('2026-11-11T15:30:00.000Z'));
      await greet(mine.id, authBrand).expect(200);
      expect(await entryOf(USER_A, settled.id)).toMatchObject({
        greetingsOnDay: 1,
        greetingDay: new Date('2026-11-12T00:00:00.000Z'),
      });
    });

    it('counts the ten greetings per user across all of my entries', async () => {
      await prisma.user.createMany({
        data: [
          { id: USER_A, role: 'STORE' },
          { id: OTHER, role: 'CREATOR' },
        ],
      });
      const a = await seedEntry({ kind: 'COMPLETED', endedAt: NOON });
      const b = await seedEntry({
        kind: 'DROPPED',
        dropReason: 'OTHER',
        endedAt: NOON,
      });
      for (let i = 0; i < 6; i += 1) await greet(a.entryId).expect(200);
      for (let i = 0; i < 4; i += 1) await greet(b.entryId).expect(200);
      expect(codeOf(await greet(a.entryId).expect(429))).toBe('RATE_LIMITED');
      expect(codeOf(await greet(b.entryId).expect(429))).toBe('RATE_LIMITED');
    });

    it('does not let ten parallel requests pass the limit', async () => {
      await prisma.user.createMany({
        data: [
          { id: USER_A, role: 'STORE' },
          { id: OTHER, role: 'CREATOR' },
        ],
      });
      const a = await seedEntry({ kind: 'COMPLETED', endedAt: NOON });
      const b = await seedEntry({ kind: 'COMPLETED', endedAt: NOON });
      const results = await Promise.all(
        Array.from({ length: 14 }, (_, i) =>
          greet(i % 2 === 0 ? a.entryId : b.entryId),
        ),
      );
      const statuses = results.map((res) => res.status).sort();
      expect(statuses.filter((s) => s === 200)).toHaveLength(10);
      expect(statuses.filter((s) => s === 429)).toHaveLength(4);
    });

    it('answers 409 when the port fails and does not use up a try', async () => {
      // 가짜 포트는 맥락에 fail이 든 가게 협업에서 장애를 흉내 낸다.
      const settled = await settledStoreCollaboration(app, prisma, {
        storeName: 'fail 가게',
      });
      const [mine] = await list(authBrand);
      const res = await greet(mine.id, authBrand).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect(messageOf(res)).toBe(
        '메시지를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      );
      expect((await entryOf(USER_A, settled.id)).greetingsOnDay).toBe(0);
      expect(await prisma.message.count()).toBe(0);
    });
  });

  describe('count', () => {
    it('counts the entries of the all tab for the account settings', async () => {
      await prisma.user.createMany({
        data: [
          { id: USER_A, role: 'STORE' },
          { id: OTHER, role: 'CREATOR' },
        ],
      });
      await seedEntry({ kind: 'COMPLETED', endedAt: NOON });
      await seedEntry({ kind: 'COMPLETED', wantAgain: true, endedAt: NOON });
      await seedEntry({ kind: 'COMPLETED', wantAgain: false, endedAt: NOON });
      await seedEntry({ kind: 'DROPPED', dropReason: 'OTHER', endedAt: NOON });
      const keep = app.get(KeepService);
      expect(await keep.countFor(OTHER)).toBe(3);
      expect(await keep.countFor(USER_A)).toBe(0);
      expect(await keep.countFor(STRANGER)).toBe(0);
    });
  });
});
