import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { createTestApp, httpOf } from './helpers/create-test-app';
import {
  NOON,
  settledStoreCollaboration,
} from './helpers/settled-collaborations';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';

jest.setTimeout(120000);

// 내 회고와 보관함의 값(희망 제작비, 가능한 날)이 상대에게 가는 어떤 응답에도 없다.
// 응답 모델에 칸이 없다는 것과, 상대가 같은 협업을 읽는 모든 길을 실제로 불러 보아 확인한다.
// 양쪽이 서로 다른 값을 쓰므로 누출이 나면 누구의 값이 샜는지 구분된다. 가게 협업은 user-a가 크리에이터, user-b가 사장님이다.
const authCreator = { Authorization: 'Bearer user-a' };
const authOwner = { Authorization: 'Bearer user-b' };
const CREATOR_FEE = '7770000';
const CREATOR_DAY = '2027-03-03';
const OWNER_FEE = '5550000';
const OWNER_DAY = '2027-04-04';
const RETRO = {
  goodPoints: ['FREEDOM', 'FAST_FEEDBACK'],
  changePoints: ['DELIVERY'],
  nextAvailableFrom: CREATOR_DAY,
  nextHopeFee: Number(CREATOR_FEE),
  wantAgain: true,
};
const COMMISSIONER_RETRO = {
  goodPoints: ['QUALITY'],
  changePoints: ['TERMS'],
  nextAvailableFrom: OWNER_DAY,
  nextHopeFee: Number(OWNER_FEE),
  wantAgain: true,
};

describe('retrospective privacy', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;

  const read = async (path: string, auth: Record<string, string>) => {
    const res = await request(server).get(path).set(auth);
    return { path, status: res.status, text: JSON.stringify(res.body) };
  };
  // 응답이 어떤 코드든(404나 409여도) 본문에 금지한 값이 없어야 한다.
  const expectNone = (
    responses: { path: string; status: number; text: string }[],
    forbidden: string[],
  ) => {
    for (const { path, status, text } of responses) {
      const leaked = forbidden.filter((value) => text.includes(value));
      expect({ path, status, leaked }).toEqual({ path, status, leaked: [] });
    }
  };
  // 회고에서 고른 항목 이름(칩)도 상대의 응답에 없어야 한다.
  const ALL_VALUES = [
    CREATOR_FEE,
    CREATOR_DAY,
    OWNER_FEE,
    OWNER_DAY,
    ...RETRO.goodPoints,
    ...RETRO.changePoints,
    ...COMMISSIONER_RETRO.goodPoints,
    ...COMMISSIONER_RETRO.changePoints,
  ];

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(NOON);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('keeps my keep values out of the counterpart keep list', async () => {
    const { id } = await settledStoreCollaboration(app, prisma);
    await request(server)
      .put(`/collaborations/${id}/retrospective`)
      .set(authCreator)
      .send(RETRO)
      .expect(200);
    await request(server)
      .put(`/collaborations/${id}/retrospective`)
      .set(authOwner)
      .send(COMMISSIONER_RETRO)
      .expect(200);
    const mine = async (auth: Record<string, string>) =>
      (
        (await request(server).get('/keep-entries').set(auth).expect(200))
          .body as {
          id: string;
          hopeFee: number | null;
          availableFrom: string;
        }[]
      )[0];
    const creatorEntry = await mine(authCreator);
    const ownerEntry = await mine(authOwner);
    // 각자의 목록에는 자기 값만 있다(값이 서로 달라 줄이 바뀌어 읽히면 여기서 드러난다).
    expect(creatorEntry).toMatchObject({
      hopeFee: Number(CREATOR_FEE),
      availableFrom: CREATOR_DAY,
    });
    expect(ownerEntry).toMatchObject({
      hopeFee: Number(OWNER_FEE),
      availableFrom: OWNER_DAY,
    });
    await request(server)
      .patch(`/keep-entries/${creatorEntry.id}`)
      .set(authCreator)
      .send({ hopeFee: Number(CREATOR_FEE) })
      .expect(200);
    // 사장님이 읽는 보관함 목록 어디에도 크리에이터의 값은 없다.
    expectNone(
      await Promise.all([
        read('/keep-entries', authOwner),
        read('/keep-entries?tab=completed', authOwner),
        read('/keep-entries?tab=dropped', authOwner),
      ]),
      [CREATOR_FEE, CREATOR_DAY],
    );
    // 크리에이터의 목록에도 사장님의 값은 없다.
    expectNone(
      await Promise.all([
        read('/keep-entries', authCreator),
        read('/keep-entries?tab=completed', authCreator),
      ]),
      [OWNER_FEE, OWNER_DAY],
    );
    // 사장님이 크리에이터의 줄을 고치려 해도 404이고 값이 바뀌지 않는다.
    await request(server)
      .patch(`/keep-entries/${creatorEntry.id}`)
      .set(authOwner)
      .send({ hopeFee: 10000 })
      .expect(404);
    expect(
      (
        await prisma.keepEntry.findUniqueOrThrow({
          where: { id: creatorEntry.id },
        })
      ).hopeFee,
    ).toBe(Number(CREATOR_FEE));
    // 크리에이터가 사장님의 줄을 고치려 해도 마찬가지다.
    await request(server)
      .patch(`/keep-entries/${ownerEntry.id}`)
      .set(authCreator)
      .send({ hopeFee: 10000 })
      .expect(404);
    expect(
      (
        await prisma.keepEntry.findUniqueOrThrow({
          where: { id: ownerEntry.id },
        })
      ).hopeFee,
    ).toBe(Number(OWNER_FEE));
  });

  it('never returns the counterpart values on a store collaboration either', async () => {
    const settled = await settledStoreCollaboration(app, prisma);
    // 사장님(user-b)만 회고를 남긴다. 크리에이터(user-a)에게는 아무 값도 가지 않는다.
    await request(server)
      .put(`/collaborations/${settled.id}/retrospective`)
      .set(authOwner)
      .send(COMMISSIONER_RETRO)
      .expect(200);
    expectNone(
      await Promise.all([
        read('/collaborations?scope=done', authCreator),
        read(`/collaborations/${settled.id}`, authCreator),
        read('/conversations', authCreator),
        read(`/conversations/${settled.conversationId}`, authCreator),
        read(`/collaborations/${settled.id}/contract`, authCreator),
      ]),
      ALL_VALUES,
    );
    await request(server)
      .get(`/collaborations/${settled.id}/retrospective`)
      .set(authCreator)
      .expect(404);
  });
});
