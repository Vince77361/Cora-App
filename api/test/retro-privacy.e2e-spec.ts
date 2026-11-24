import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/common/clock';
import { authBrand, authCreator } from './helpers/contracted-collaboration';
import { createTestApp, httpOf } from './helpers/create-test-app';
import {
  NOON,
  settledBrandCollaboration,
  settledStoreCollaboration,
} from './helpers/settled-collaborations';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';

jest.setTimeout(120000);

// 내 회고와 보관함의 값(희망 제작비 7770000, 가능한 날 2027-03-03)이 상대에게 가는 어떤 응답에도 없다.
// 응답 모델에 칸이 없다는 것과, 상대가 같은 협업을 읽는 모든 길을 실제로 불러 보아 확인한다.
const FEE = '7770000';
const DAY = '2027-03-03';
const RETRO = {
  goodPoints: ['FREEDOM', 'FAST_FEEDBACK'],
  changePoints: ['DELIVERY'],
  nextAvailableFrom: DAY,
  nextHopeFee: Number(FEE),
  wantAgain: true,
};
const COMMISSIONER_RETRO = {
  goodPoints: ['QUALITY'],
  changePoints: ['TERMS'],
  nextAvailableFrom: DAY,
  nextHopeFee: Number(FEE),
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
  // 응답이 어떤 코드든(404나 409여도) 본문에 값이 없어야 한다.
  const expectNoValues = (
    responses: { path: string; status: number; text: string }[],
  ) => {
    for (const { path, status, text } of responses) {
      expect({ path, status, leaked: text.includes(FEE) }).toEqual({
        path,
        status,
        leaked: false,
      });
      expect({ path, status, leaked: text.includes(DAY) }).toEqual({
        path,
        status,
        leaked: false,
      });
    }
  };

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

  it('never returns my retrospective or keep values to the counterpart', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    const room = await prisma.conversation.findFirstOrThrow({
      where: { collaborationId: id },
    });
    // 크리에이터(user-b)가 회고를 남기면 보관함 줄에도 같은 값이 들어간다.
    await request(server)
      .put(`/collaborations/${id}/retrospective`)
      .set(authCreator)
      .send(RETRO)
      .expect(200);
    // 브랜드(user-a)도 자기 회고를 남긴다. 서로의 것이 서로에게 보이면 안 된다.
    await request(server)
      .put(`/collaborations/${id}/retrospective`)
      .set(authBrand)
      .send(COMMISSIONER_RETRO)
      .expect(200);
    expect(
      (await prisma.keepEntry.findMany({ where: { collaborationId: id } })).map(
        (e) => e.hopeFee,
      ),
    ).toEqual([7770000, 7770000]);

    // 브랜드가 협업에 대해 읽는 모든 응답에 크리에이터의 값은 없다(브랜드 자신의 값 7770000도 이 시험에서는 협업 응답에 없어야 한다).
    const brandReads = await Promise.all([
      read('/collaborations?scope=done', authBrand),
      read('/collaborations?scope=active', authBrand),
      read(`/collaborations/${id}`, authBrand),
      read('/conversations', authBrand),
      read(`/conversations/${room.id}`, authBrand),
      read(`/conversations/${room.id}/messages`, authBrand),
      read(`/collaborations/${id}/contract`, authBrand),
      read(`/collaborations/${id}/drafts`, authBrand),
      read(`/collaborations/${id}/guide`, authBrand),
    ]);
    expectNoValues(brandReads);
    // 크리에이터가 같은 길로 읽는 응답에도 브랜드의 값이 없다.
    const creatorReads = await Promise.all([
      read('/collaborations?scope=done', authCreator),
      read(`/collaborations/${id}`, authCreator),
      read('/conversations', authCreator),
      read(`/conversations/${room.id}`, authCreator),
      read(`/collaborations/${id}/contract`, authCreator),
      read(`/collaborations/${id}/drafts`, authCreator),
    ]);
    expectNoValues(creatorReads);

    // 회고를 읽는 길은 작성자 본인에게만 열린다: 둘 다 자기 것만 본다.
    const mine = (
      await request(server)
        .get(`/collaborations/${id}/retrospective`)
        .set(authCreator)
        .expect(200)
    ).body as { goodPoints: string[] };
    expect(mine.goodPoints).toEqual(['FREEDOM', 'FAST_FEEDBACK']);
    const theirs = (
      await request(server)
        .get(`/collaborations/${id}/retrospective`)
        .set(authBrand)
        .expect(200)
    ).body as { goodPoints: string[] };
    expect(theirs.goodPoints).toEqual(['QUALITY']);
  });

  it('keeps my keep values out of the counterpart keep list', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    // 크리에이터만 회고를 남기고 보관함 줄을 고친다. 브랜드의 보관함에는 그 값이 없다.
    await request(server)
      .put(`/collaborations/${id}/retrospective`)
      .set(authCreator)
      .send(RETRO)
      .expect(200);
    const [mine] = (
      await request(server).get('/keep-entries').set(authCreator).expect(200)
    ).body as { id: string; hopeFee: number | null; availableFrom: string }[];
    expect(mine).toMatchObject({ hopeFee: Number(FEE), availableFrom: DAY });
    await request(server)
      .patch(`/keep-entries/${mine.id}`)
      .set(authCreator)
      .send({ hopeFee: Number(FEE) })
      .expect(200);
    expectNoValues(
      await Promise.all([
        read('/keep-entries', authBrand),
        read('/keep-entries?tab=completed', authBrand),
        read('/keep-entries?tab=dropped', authBrand),
        read(`/keep-entries/${mine.id}`, authBrand),
      ]),
    );
    // 브랜드가 크리에이터의 줄을 고치려 해도 404이고 값이 바뀌지 않는다.
    await request(server)
      .patch(`/keep-entries/${mine.id}`)
      .set(authBrand)
      .send({ hopeFee: 10000 })
      .expect(404);
    expect(
      (await prisma.keepEntry.findUniqueOrThrow({ where: { id: mine.id } }))
        .hopeFee,
    ).toBe(Number(FEE));
  });

  it('never returns the counterpart values on a store collaboration either', async () => {
    const settled = await settledStoreCollaboration(app, prisma);
    // 사장님(user-b)만 회고를 남긴다. 크리에이터(user-a)에게는 아무 값도 가지 않는다.
    await request(server)
      .put(`/collaborations/${settled.id}/retrospective`)
      .set(authCreator)
      .send(COMMISSIONER_RETRO)
      .expect(200);
    expectNoValues(
      await Promise.all([
        read('/collaborations?scope=done', authBrand),
        read(`/collaborations/${settled.id}`, authBrand),
        read('/conversations', authBrand),
        read(`/conversations/${settled.conversationId}`, authBrand),
        read(`/collaborations/${settled.id}/contract`, authBrand),
      ]),
    );
    await request(server)
      .get(`/collaborations/${settled.id}/retrospective`)
      .set(authBrand)
      .expect(404);
  });
});
