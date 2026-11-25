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

// 내 회고와 보관함의 값(희망 제작비, 가능한 날)이 상대에게 가는 어떤 응답에도 없다.
// 응답 모델에 칸이 없다는 것과, 상대가 같은 협업을 읽는 모든 길을 실제로 불러 보아 확인한다.
// 양쪽이 서로 다른 값을 쓰므로 누출이 나면 누구의 값이 샜는지 구분된다.
const CREATOR_FEE = '7770000';
const CREATOR_DAY = '2027-03-03';
const BRAND_FEE = '5550000';
const BRAND_DAY = '2027-04-04';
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
  nextAvailableFrom: BRAND_DAY,
  nextHopeFee: Number(BRAND_FEE),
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
    BRAND_FEE,
    BRAND_DAY,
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

  it('never returns my retrospective or keep values to the counterpart', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    const room = await prisma.conversation.findFirstOrThrow({
      where: { collaborationId: id },
    });
    // 판본 응답(`GET /drafts/:id`)도 상대가 읽는 길이라 판본 하나를 올려 둔다(끝난 협업에는 API로 올릴 수 없어 행으로 만든다).
    const draft = await prisma.draftVersion.create({
      data: {
        collaborationId: id,
        version: 1,
        status: 'SUBMITTED',
        submittedAt: NOON,
        pieces: {
          create: {
            collaborationId: id,
            pieceIndex: 1,
            kind: 'VIDEO',
            durationSec: 20,
            fileCode: 'L66',
            files: {
              create: {
                ordinal: 1,
                path: `${id}/privacy-v1/1.mp4`,
                contentType: 'video/mp4',
                sizeBytes: 1_000_000,
              },
            },
          },
        },
      },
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
    // 보관함 줄에는 각자의 값이 따로 들어갔다(양쪽 값이 달라야 아래 누출 확인이 누구 것인지 구분한다).
    expect(
      (await prisma.keepEntry.findMany({ where: { collaborationId: id } }))
        .map((e) => e.hopeFee)
        .sort(),
    ).toEqual([Number(BRAND_FEE), Number(CREATOR_FEE)]);

    // 브랜드가 협업에 대해 읽는 모든 응답에 크리에이터의 값은 없다(브랜드 자신의 값도 협업·대화 응답에는 없어야 한다).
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
      read(`/drafts/${draft.id}`, authBrand),
    ]);
    // 판본 응답이 실제로 열렸는지(404여서 비어 있는 게 아닌지) 확인한다.
    expect(brandReads.at(-1)).toMatchObject({
      path: `/drafts/${draft.id}`,
      status: 200,
    });
    expectNone(brandReads, ALL_VALUES);
    // 크리에이터가 같은 길로 읽는 응답에도 브랜드의 값이 없다.
    const creatorReads = await Promise.all([
      read('/collaborations?scope=done', authCreator),
      read(`/collaborations/${id}`, authCreator),
      read('/conversations', authCreator),
      read(`/conversations/${room.id}`, authCreator),
      read(`/collaborations/${id}/contract`, authCreator),
      read(`/collaborations/${id}/drafts`, authCreator),
      read(`/drafts/${draft.id}`, authCreator),
    ]);
    expect(creatorReads.at(-1)?.status).toBe(200);
    expectNone(creatorReads, ALL_VALUES);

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
    await request(server)
      .put(`/collaborations/${id}/retrospective`)
      .set(authCreator)
      .send(RETRO)
      .expect(200);
    await request(server)
      .put(`/collaborations/${id}/retrospective`)
      .set(authBrand)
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
    const brandEntry = await mine(authBrand);
    // 각자의 목록에는 자기 값만 있다(값이 서로 달라 줄이 바뀌어 읽히면 여기서 드러난다).
    expect(creatorEntry).toMatchObject({
      hopeFee: Number(CREATOR_FEE),
      availableFrom: CREATOR_DAY,
    });
    expect(brandEntry).toMatchObject({
      hopeFee: Number(BRAND_FEE),
      availableFrom: BRAND_DAY,
    });
    await request(server)
      .patch(`/keep-entries/${creatorEntry.id}`)
      .set(authCreator)
      .send({ hopeFee: Number(CREATOR_FEE) })
      .expect(200);
    // 브랜드가 읽는 보관함 목록 어디에도 크리에이터의 값은 없다.
    expectNone(
      await Promise.all([
        read('/keep-entries', authBrand),
        read('/keep-entries?tab=completed', authBrand),
        read('/keep-entries?tab=dropped', authBrand),
      ]),
      [CREATOR_FEE, CREATOR_DAY],
    );
    // 크리에이터의 목록에도 브랜드의 값은 없다.
    expectNone(
      await Promise.all([
        read('/keep-entries', authCreator),
        read('/keep-entries?tab=completed', authCreator),
      ]),
      [BRAND_FEE, BRAND_DAY],
    );
    // 브랜드가 크리에이터의 줄을 고치려 해도 404이고 값이 바뀌지 않는다.
    await request(server)
      .patch(`/keep-entries/${creatorEntry.id}`)
      .set(authBrand)
      .send({ hopeFee: 10000 })
      .expect(404);
    expect(
      (
        await prisma.keepEntry.findUniqueOrThrow({
          where: { id: creatorEntry.id },
        })
      ).hopeFee,
    ).toBe(Number(CREATOR_FEE));
    // 크리에이터가 브랜드의 줄을 고치려 해도 마찬가지다.
    await request(server)
      .patch(`/keep-entries/${brandEntry.id}`)
      .set(authCreator)
      .send({ hopeFee: 10000 })
      .expect(404);
    expect(
      (
        await prisma.keepEntry.findUniqueOrThrow({
          where: { id: brandEntry.id },
        })
      ).hopeFee,
    ).toBe(Number(BRAND_FEE));
  });

  it('never returns the counterpart values on a store collaboration either', async () => {
    const settled = await settledStoreCollaboration(app, prisma);
    // 사장님(user-b)만 회고를 남긴다. 크리에이터(user-a)에게는 아무 값도 가지 않는다.
    await request(server)
      .put(`/collaborations/${settled.id}/retrospective`)
      .set(authCreator)
      .send(COMMISSIONER_RETRO)
      .expect(200);
    expectNone(
      await Promise.all([
        read('/collaborations?scope=done', authBrand),
        read(`/collaborations/${settled.id}`, authBrand),
        read('/conversations', authBrand),
        read(`/conversations/${settled.conversationId}`, authBrand),
        read(`/collaborations/${settled.id}/contract`, authBrand),
      ]),
      ALL_VALUES,
    );
    await request(server)
      .get(`/collaborations/${settled.id}/retrospective`)
      .set(authBrand)
      .expect(404);
  });
});
