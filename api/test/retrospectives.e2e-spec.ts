import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/common/clock';
import {
  authBrand,
  authCreator,
  authStranger,
} from './helpers/contracted-collaboration';
import { createTestApp, httpOf } from './helpers/create-test-app';
import {
  NOON,
  settledBrandCollaboration,
  settledStoreCollaboration,
} from './helpers/settled-collaborations';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { OTHER, USER_A } from './support/fake-token-verifier';

jest.setTimeout(120000);

// 나만 보는 회고. 브랜드 협업은 user-a가 브랜드, user-b가 크리에이터이고, 가게 협업은 user-a가 크리에이터, user-b가 사장님이다.
const HOUR = 60 * 60 * 1000;

interface RetroBody {
  collaborationId: string;
  counterpartName: string;
  goodPoints: string[];
  changePoints: string[];
  nextAvailableFrom: string | null;
  nextHopeFee: number | null;
  wantAgain: boolean;
  updatedAt: string;
  newProposal: {
    screen: string;
    recipientKind: string;
    recipientId: string;
    campaignId: string | null;
  } | null;
}

describe('retrospectives', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;

  const put = (id: string, body: object, auth = authCreator) =>
    request(server)
      .put(`/collaborations/${id}/retrospective`)
      .set(auth)
      .send(body);
  const get = (id: string, auth = authCreator) =>
    request(server).get(`/collaborations/${id}/retrospective`).set(auth);
  const detail = async (id: string, auth: Record<string, string>) =>
    (await request(server).get(`/collaborations/${id}`).set(auth).expect(200))
      .body as { canWriteRetrospective: boolean; hasMyRetrospective: boolean };
  const creatorRetro = (over: object = {}) => ({
    goodPoints: ['FREEDOM', 'FAST_FEEDBACK'],
    changePoints: ['DELIVERY'],
    nextAvailableFrom: '2027-03-03',
    nextHopeFee: 7770000,
    wantAgain: false,
    ...over,
  });
  const keepOf = (ownerId: string, collaborationId: string) =>
    prisma.keepEntry.findUniqueOrThrow({
      where: { ownerId_collaborationId: { ownerId, collaborationId } },
    });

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

  it('refuses a retrospective before settlement', async () => {
    const { id } = await settledBrandCollaboration(app, prisma, {
      stage: 'PUBLISHED',
    });
    const res = await put(id, creatorRetro()).expect(409);
    expect(res.body).toMatchObject({
      error: {
        code: 'CONFLICT',
        message: '정산이 끝난 뒤에 회고를 남길 수 있어요.',
      },
    });
    expect(await prisma.retrospective.count()).toBe(0);
    await get(id).expect(404);
    expect((await detail(id, authCreator)).canWriteRetrospective).toBe(false);
  });

  it('rejects a commissioner chip in a creator retrospective', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    // 맡기는 쪽의 항목, 바꾸고 싶은 점의 항목을 잘 맞았던 점에 넣은 것, 모르는 항목 모두 400이다.
    await put(id, creatorRetro({ goodPoints: ['QUALITY'] })).expect(400);
    await put(id, creatorRetro({ changePoints: ['SCHEDULE'] })).expect(400);
    await put(id, creatorRetro({ goodPoints: ['DELIVERY'] })).expect(400);
    await put(id, creatorRetro({ goodPoints: ['SMILE'] })).expect(400);
    // 반대로 크리에이터의 항목은 맡기는 쪽의 회고에 쓸 수 없다.
    await put(id, creatorRetro({ goodPoints: ['FREEDOM'] }), authBrand).expect(
      400,
    );
    await put(
      id,
      creatorRetro({
        goodPoints: ['QUALITY', 'ON_SCHEDULE'],
        changePoints: ['TERMS'],
      }),
      authBrand,
    ).expect(200);
    expect(await prisma.retrospective.count()).toBe(1);
  });

  it('rejects unknown fields and a missing want-again answer', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    await put(id, { ...creatorRetro(), rating: 5 }).expect(400);
    const { wantAgain, ...withoutWantAgain } = creatorRetro();
    expect(wantAgain).toBe(false);
    await put(id, withoutWantAgain).expect(400);
  });

  it('saves, edits and copies date and fee into my keep entry', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    const first = (await put(id, creatorRetro()).expect(200)).body as RetroBody;
    expect(first).toMatchObject({
      collaborationId: id,
      counterpartName: '느린결',
      goodPoints: ['FREEDOM', 'FAST_FEEDBACK'],
      changePoints: ['DELIVERY'],
      nextAvailableFrom: '2027-03-03',
      nextHopeFee: 7770000,
      wantAgain: false,
    });
    expect(first.updatedAt).toBe(NOON.toISOString());
    expect(await keepOf(OTHER, id)).toMatchObject({
      availableFrom: new Date('2027-03-03T00:00:00.000Z'),
      hopeFee: 7770000,
      wantAgain: false,
    });
    expect((await get(id).expect(200)).body).toEqual(first);
    expect(await detail(id, authCreator)).toMatchObject({
      canWriteRetrospective: true,
      hasMyRetrospective: true,
    });

    // 고치면 같은 회고가 바뀌고(한 줄), 보관함의 값도 새 값으로 덮어쓴다.
    clock.set(new Date(NOON.getTime() + HOUR));
    const edited = (
      await put(
        id,
        creatorRetro({
          goodPoints: ['ACCURATE_INFO'],
          changePoints: [],
          nextAvailableFrom: null,
          nextHopeFee: 400000,
          wantAgain: true,
        }),
      ).expect(200)
    ).body as RetroBody;
    expect(edited).toMatchObject({
      goodPoints: ['ACCURATE_INFO'],
      changePoints: [],
      nextAvailableFrom: null,
      nextHopeFee: 400000,
      wantAgain: true,
      updatedAt: new Date(NOON.getTime() + HOUR).toISOString(),
    });
    expect(await prisma.retrospective.count()).toBe(1);
    expect(await keepOf(OTHER, id)).toMatchObject({
      availableFrom: null,
      hopeFee: 400000,
      wantAgain: true,
    });
    // 상대(브랜드)의 보관함 줄은 건드리지 않는다.
    expect(await keepOf(USER_A, id)).toMatchObject({
      availableFrom: null,
      hopeFee: null,
      wantAgain: null,
    });
  });

  it('shows my retrospective state on the collaboration only to me', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    await put(id, creatorRetro()).expect(200);
    expect(await detail(id, authCreator)).toMatchObject({
      canWriteRetrospective: true,
      hasMyRetrospective: true,
    });
    // 같은 협업을 보는 브랜드는 자기 회고가 없으니 false다. 크리에이터의 회고는 반영되지 않는다.
    expect(await detail(id, authBrand)).toMatchObject({
      canWriteRetrospective: true,
      hasMyRetrospective: false,
    });
    const list = (
      await request(server)
        .get('/collaborations?scope=done')
        .set(authBrand)
        .expect(200)
    ).body as { id: string; hasMyRetrospective: boolean }[];
    expect(list.map((c) => [c.id, c.hasMyRetrospective])).toEqual([
      [id, false],
    ]);
  });

  it('returns a new proposal target with the saved retrospective when one can be sent', async () => {
    const { id, newCampaignId } = await settledBrandCollaboration(app, prisma, {
      newCampaign: true,
    });
    // 브랜드: 이 줄의 캠페인과 다른 진행 중 캠페인이 있으니 그 크리에이터가 받는 사람인 F1.
    const brand = (
      await put(
        id,
        { goodPoints: ['QUALITY'], changePoints: [], wantAgain: true },
        authBrand,
      ).expect(200)
    ).body as RetroBody;
    expect(brand.counterpartName).toBe('하루 한 컵');
    expect(brand.newProposal).toEqual({
      screen: 'F1',
      recipientKind: 'CREATOR',
      recipientId: OTHER,
      campaignId: newCampaignId,
    });
    // 크리에이터 → 브랜드: F1을 열지 않고 보관함의 "관심 보내기"로 잇는다.
    const creator = (
      await put(id, creatorRetro({ wantAgain: true })).expect(200)
    ).body as RetroBody;
    expect(creator.newProposal).toEqual({
      screen: 'KEEP',
      recipientKind: 'BRAND',
      recipientId: USER_A,
      campaignId: newCampaignId,
    });
    // 회고에서 고른 값은 새 제안 대상에 들어가지 않는다. GET도 같은 대상을 돌려준다.
    expect(JSON.stringify(creator.newProposal)).not.toMatch(
      /7770000|2027-03-03/,
    );
    expect(((await get(id).expect(200)).body as RetroBody).newProposal).toEqual(
      creator.newProposal,
    );
  });

  it('returns a new proposal target for a store collaboration on both sides', async () => {
    const settled = await settledStoreCollaboration(app, prisma);
    // 가게 협업은 사장님이 user-b, 크리에이터가 user-a다.
    const authOwner = authCreator;
    const authStoreCreator = authBrand;
    // 사장님 → 크리에이터: F1.
    const owner = (
      await put(
        settled.id,
        {
          goodPoints: ['QUALITY', 'COMMUNICATION'],
          changePoints: [],
          wantAgain: true,
        },
        authOwner,
      ).expect(200)
    ).body as RetroBody;
    expect(owner.counterpartName).toBe('모카');
    expect(owner.newProposal).toEqual({
      screen: 'F1',
      recipientKind: 'CREATOR',
      recipientId: USER_A,
      campaignId: null,
    });
    // 크리에이터 → 가게: F6(내 방식으로 제안).
    const creator = (
      await put(
        settled.id,
        creatorRetro({ wantAgain: true }),
        authStoreCreator,
      ).expect(200)
    ).body as RetroBody;
    expect(creator.counterpartName).toBe('하루 한 컵');
    expect(creator.newProposal).toEqual({
      screen: 'F6',
      recipientKind: 'STORE',
      recipientId: settled.storeId,
      campaignId: null,
    });
  });

  it('returns no new proposal target for a blocked counterpart but still saves', async () => {
    const { id } = await settledBrandCollaboration(app, prisma, {
      newCampaign: true,
    });
    await prisma.block.create({
      data: { blockerId: USER_A, blockedId: OTHER },
    });
    const res = (await put(id, creatorRetro({ wantAgain: true })).expect(200))
      .body as RetroBody;
    expect(res.newProposal).toBeNull();
    expect(res.wantAgain).toBe(true);
    expect(await prisma.retrospective.count()).toBe(1);
    const brand = (
      await put(
        id,
        { goodPoints: [], changePoints: [], wantAgain: true },
        authBrand,
      ).expect(200)
    ).body as RetroBody;
    expect(brand.newProposal).toBeNull();
  });

  it('returns no new proposal target without another active campaign', async () => {
    // 새 캠페인이 없으면 브랜드의 진행 중 캠페인이 이 줄의 캠페인과 같아 크리에이터가 보낼 것이 없다.
    const { id } = await settledBrandCollaboration(app, prisma);
    const res = (await put(id, creatorRetro({ wantAgain: true })).expect(200))
      .body as RetroBody;
    expect(res.newProposal).toBeNull();
    const brand = (
      await put(
        id,
        { goodPoints: [], changePoints: [], wantAgain: true },
        authBrand,
      ).expect(200)
    ).body as RetroBody;
    expect(brand.newProposal).toBeNull();
  });

  it('leaves the ended collaboration terms, contract and settlement untouched after want-again', async () => {
    const { id } = await settledBrandCollaboration(app, prisma, {
      newCampaign: true,
    });
    const snapshot = async () =>
      JSON.stringify({
        collaboration: await prisma.collaboration.findUniqueOrThrow({
          where: { id },
        }),
        contracts: await prisma.contract.findMany({
          where: { collaborationId: id },
          orderBy: { id: 'asc' },
        }),
        terms: await prisma.termsVersion.findMany({
          where: { collaborationId: id },
          orderBy: { version: 'asc' },
        }),
        settlements: await prisma.settlement.findMany({
          where: { collaborationId: id },
        }),
        payments: await prisma.payment.findMany({
          where: { collaborationId: id },
        }),
        ledger: await prisma.ledgerEntry.count({
          where: { collaborationId: id },
        }),
        offers: await prisma.offer.count(),
        collaborations: await prisma.collaboration.count(),
      });
    const before = await snapshot();
    await put(id, creatorRetro({ wantAgain: true })).expect(200);
    await put(
      id,
      { goodPoints: ['QUALITY'], changePoints: [], wantAgain: true },
      authBrand,
    ).expect(200);
    expect(await snapshot()).toBe(before);
  });

  it('returns 404 for the counterpart retrospective and for a non-party', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    await put(id, creatorRetro()).expect(200);
    // 상대의 것만 있으면 내 쪽은 404이고, 존재를 드러내지 않는다.
    expect((await get(id, authBrand).expect(404)).body).toMatchObject({
      error: { code: 'NOT_FOUND' },
    });
    await get(id, authStranger).expect(404);
    await put(id, creatorRetro(), authStranger).expect(404);
    await get('not-a-uuid').expect(404);
    await put('00000000-0000-4000-8000-000000000000', creatorRetro()).expect(
      404,
    );
    // 아직 쓰지 않은 사람도 404다.
    await get(id, authBrand).expect(404);
    expect(await prisma.retrospective.count()).toBe(1);
  });

  it('rejects a hope fee not in 10000 steps or a past available date', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    for (const nextHopeFee of [455000, 5000, 0, 10_010_000, -10000, 1.5]) {
      await put(id, creatorRetro({ nextHopeFee })).expect(400);
    }
    for (const nextAvailableFrom of [
      '2026-11-10',
      '2027-02-30',
      '내일',
      '2027-3-3',
    ]) {
      await put(id, creatorRetro({ nextAvailableFrom })).expect(400);
    }
    expect(await prisma.retrospective.count()).toBe(0);
    // 오늘(한국 날짜)과 1만 원, 1,000만 원은 된다.
    await put(
      id,
      creatorRetro({ nextAvailableFrom: '2026-11-11', nextHopeFee: 10000 }),
    ).expect(200);
    await put(id, creatorRetro({ nextHopeFee: 10_000_000 })).expect(200);
  });

  it('counts "today" as the Korean date when checking the available day', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    // UTC로는 11월 11일 16:00이지만 한국은 11월 12일 01:00이다: 11월 11일은 이미 지난 날이다.
    clock.set(new Date('2026-11-11T16:00:00.000Z'));
    await put(id, creatorRetro({ nextAvailableFrom: '2026-11-11' })).expect(
      400,
    );
    await put(id, creatorRetro({ nextAvailableFrom: '2026-11-12' })).expect(
      200,
    );
  });

  it('lets me send the same past available date again but not a new past date', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    // 지난 날짜가 이미 저장된 회고와 보관함 줄(앱이 그 값을 그대로 다시 보낸다).
    await put(id, creatorRetro({ nextAvailableFrom: '2027-03-03' })).expect(
      200,
    );
    clock.set(new Date('2027-06-01T03:00:00.000Z'));
    const again = await put(
      id,
      creatorRetro({ nextAvailableFrom: '2027-03-03', nextHopeFee: 500000 }),
    ).expect(200);
    expect(again.body).toMatchObject({
      nextAvailableFrom: '2027-03-03',
      nextHopeFee: 500000,
    });
    await put(id, creatorRetro({ nextAvailableFrom: '2027-03-04' })).expect(
      400,
    );
    // 값을 바꾸면 다시 오늘 이후여야 한다.
    await put(id, creatorRetro({ nextAvailableFrom: '2027-06-02' })).expect(
      200,
    );
  });

  it('keeps working when the ended collaboration has no keep entry yet', async () => {
    const { id } = await settledBrandCollaboration(app, prisma);
    await prisma.keepEntry.deleteMany({ where: { collaborationId: id } });
    await put(id, creatorRetro()).expect(200);
    expect(await prisma.keepEntry.count()).toBe(0);
    expect(await prisma.retrospective.count()).toBe(1);
  });
});
