import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import {
  FeeBand,
  IndustryCategory,
  PrismaClient,
  ProductTrialDays,
} from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { RecommendationsRepository } from '../src/matching/recommendations/recommendations.repository';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { setCardPost } from './helpers/featured-posts';
import { createOffer } from './helpers/create-offer';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { OTHER, USER_A } from './support/fake-token-verifier';

// user-a는 역할이 없는(또는 크리에이터가 아닌) 사용자, user-b는 크리에이터로 로그인한다. 나머지 사람은 DB에 바로 만든다.
const authA = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
const PRINCIPLES = {
  fields: ['ACCESSORY'],
  blockedIndustries: [] as string[],
  faceOk: true,
  scriptOk: true,
  honestReview: true,
  feeBand: 'W300K',
  trialDays: 'ANY',
};

interface MixedCard {
  kind: 'CAMPAIGN' | 'STORE';
  headline: string;
  tags: string[];
  store?: { id: string; name: string; regionSido: string | null };
  otherSido?: string | null;
  rewardLine?: string;
}
interface MixedList {
  day: string;
  total: number;
  cards: MixedCard[];
}

describe('recommendations', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  // 만든 순서대로 가입 시각이 늦어지게 해서 "최근 가입 순"이 만든 순서의 거꾸로가 되게 한다.
  let joined = 0;

  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const setRole = (auth: Record<string, string>, role: string) =>
    request(server).patch('/me/role').set(auth).send({ role }).expect(200);
  const campaignList = async (auth = authB) =>
    (
      await request(server)
        .get('/recommendations/campaigns')
        .set(auth)
        .expect(200)
    ).body as MixedList;
  // user-b를 크리에이터로 만든다.
  async function makeCreatorB(
    principles: Record<string, unknown> | null = {},
  ): Promise<void> {
    await setRole(authB, 'CREATOR');
    await request(server)
      .put('/creators/me')
      .set(authB)
      .send({ displayName: '하루 한 컵', ...REGION })
      .expect(200);
    if (principles) {
      await request(server)
        .put('/creators/me/principles')
        .set(authB)
        .send({ ...PRINCIPLES, ...principles })
        .expect(200);
    }
  }

  async function seedCreator(
    name: string,
    o: {
      principles?: Partial<typeof PRINCIPLES> | null;
      deleted?: boolean;
      handle?: string;
      customTags?: string[];
    } = {},
  ): Promise<string> {
    const userId = randomUUID();
    joined += 1;
    await prisma.user.create({
      data: {
        id: userId,
        role: 'CREATOR',
        createdAt: new Date(Date.UTC(2026, 9, 1, 0, joined)),
        deletedAt: o.deleted ? new Date('2026-11-01T00:00:00Z') : null,
      },
    });
    await prisma.creatorProfile.create({
      data: {
        userId,
        displayName: name,
        instagramHandle: o.handle ?? `${name}_ig`,
        customTags: o.customTags ?? [],
        ...REGION,
      },
    });
    await setCardPost(prisma, userId, {
      caption: `${name}의 한 줄`,
      mediaPath: `featured-posts/${userId}/a.jpg`,
    });
    if (o.principles !== null) {
      const p = { ...PRINCIPLES, ...o.principles };
      await prisma.creatorPrinciples.create({
        data: {
          creatorId: userId,
          fields: p.fields as IndustryCategory[],
          blockedIndustries: p.blockedIndustries as IndustryCategory[],
          faceOk: p.faceOk,
          scriptOk: p.scriptOk,
          honestReview: p.honestReview,
          feeBand: p.feeBand as FeeBand,
          trialDays: p.trialDays as ProductTrialDays,
        },
      });
    }
    return userId;
  }

  async function seedStore(
    name: string,
    o: {
      industry?: IndustryCategory;
      sido?: string;
      sigungu?: string;
      intro?: string | null;
      voucher?: boolean;
      perView?: boolean;
      fixedCash?: number;
      publishedAt?: Date;
    } = {},
  ): Promise<{ id: string; ownerId: string }> {
    const ownerId = randomUUID();
    await prisma.user.create({ data: { id: ownerId, role: 'STORE' } });
    const store = await prisma.store.create({
      data: {
        ownerId,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name,
        industry: o.industry ?? 'FOOD_CAFE',
        regionSido: o.sido ?? REGION.regionSido,
        regionSigungu: o.sigungu ?? REGION.regionSigungu,
        intro:
          o.intro === undefined
            ? `${name}은 작은 가게예요. 두 번째 문장.`
            : o.intro,
        defaultFormat: 'REELS',
        defaultVoucherName: o.voucher === false ? null : '식사권',
        defaultVoucherValue: o.voucher === false ? null : 40000,
        defaultVoucherPeople: o.voucher === false ? null : 2,
        defaultFixedCash: o.fixedCash ?? 0,
        defaultViewRatePerThousand: o.perView === false ? null : 2000,
        defaultPerViewCap: o.perView === false ? null : 100000,
        publishedAt: o.publishedAt ?? new Date('2026-11-01T00:00:00Z'),
      },
    });
    return { id: store.id, ownerId };
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    // 한국 시간 2026-11-11 12:00. 그날의 시작은 2026-11-10T15:00Z다.
    clock.set(new Date('2026-11-11T03:00:00.000Z'));
    joined = 0;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token', async () => {
    await request(server).get('/recommendations/campaigns').expect(401);
    await request(server).get('/recommendations/preview').expect(401);
  });

  it('no longer serves the brand daily creator list', async () => {
    await makeCreatorB();
    await request(server)
      .get('/recommendations/creators')
      .set(authB)
      .expect(404);
  });

  describe('saving the list of the day', () => {
    it('keeps the list that was saved first and hands it to the late writer', async () => {
      const repository = app.get(RecommendationsRepository);
      const first = [{ kind: 'CREATOR' as const, id: randomUUID() }];
      const second = [{ kind: 'CREATOR' as const, id: randomUUID() }];
      await prisma.user.create({ data: { id: USER_A, role: 'STORE' } });
      const [a, b] = await Promise.all([
        repository.saveList(USER_A, 'STORE', '2026-11-11', first),
        repository.saveList(USER_A, 'STORE', '2026-11-11', second),
      ]);
      expect(a).toEqual(b);
      expect(await prisma.dailyRecommendation.count()).toBe(1);
      expect(await repository.findList(USER_A, 'STORE', '2026-11-11')).toEqual(
        a,
      );
    });
  });

  describe('campaigns and stores for a creator', () => {
    beforeEach(async () => {
      await makeCreatorB({ fields: ['ACCESSORY', 'FOOD_CAFE'] });
    });

    it('refuses campaign recommendations to a store and to a user without a role', async () => {
      await request(server)
        .get('/recommendations/campaigns')
        .set(authA)
        .expect(403);
      await setRole(authA, 'STORE');
      expect(
        codeOf(
          await request(server)
            .get('/recommendations/campaigns')
            .set(authA)
            .expect(403),
        ),
      ).toBe('FORBIDDEN');
    });

    it("returns only store cards for a creator even when today's stored list has campaign items", async () => {
      const store = await seedStore('남는 가게');
      // 광고주 통합 전에 저장된 오늘 목록에는 캠페인 항목이 섞여 있다: 아직 지워지지 않은 캠페인 행 하나와 없는 id 하나.
      const ownerId = randomUUID();
      await prisma.user.create({ data: { id: ownerId } });
      await prisma.brandProfile.create({
        data: { userId: ownerId, name: '옛 광고주', industry: 'ACCESSORY' },
      });
      const leftover = await prisma.campaign.create({
        data: {
          brandId: ownerId,
          status: 'ACTIVE',
          headline: '남은 캠페인',
          fee: 300000,
          budget: 5000000,
          productProvided: true,
          format: 'REELS',
          startFrom: new Date('2026-11-20T00:00:00Z'),
          trialDays: 'D7',
          mustInclude: [],
          notRequired: [],
        },
      });
      await prisma.dailyRecommendation.create({
        data: {
          userId: OTHER,
          scope: 'CREATOR',
          campaignId: null,
          day: new Date('2026-11-11T00:00:00.000Z'),
          items: [
            { kind: 'CAMPAIGN', id: leftover.id },
            { kind: 'CAMPAIGN', id: randomUUID() },
            { kind: 'STORE', id: store.id },
          ],
        },
      });
      const list = await campaignList();
      expect(list.cards.every((c) => c.kind === 'STORE')).toBe(true);
      expect(list.cards.map((c) => c.store?.id)).toEqual([store.id]);
      expect(list.total).toBe(1);
    });

    it('returns an empty list with total 0 when nothing qualifies', async () => {
      expect(await campaignList()).toEqual({
        day: '2026-11-11',
        total: 0,
        cards: [],
      });
    });

    it('lists stores for a creator and marks another province', async () => {
      await seedStore('성수 라멘', {
        intro: '성수동 골목의 작은 라멘집이에요. 점심엔 줄이 길어요.',
      });
      await seedStore('부산 카페', {
        sido: '부산광역시',
        sigungu: '해운대구',
        voucher: true,
        perView: false,
        fixedCash: 30000,
      });
      const res = await request(server)
        .get('/recommendations/campaigns')
        .set(authB)
        .expect(200);
      const list = res.body as MixedList;
      expect(list.total).toBe(2);
      const local = list.cards.find((c) => c.store?.name === '성수 라멘');
      const far = list.cards.find((c) => c.store?.name === '부산 카페');

      expect(local).toMatchObject({
        headline: '성수동 골목의 작은 라멘집이에요.',
        tags: ['소상공인', '팔로워무관'],
        otherSido: null,
        rewardLine: '식사권 + 조회수 수당',
      });
      expect(far).toMatchObject({
        otherSido: '부산광역시',
        rewardLine: '식사권 + 현금 30,000원',
      });
      expect(res.text).not.toMatch(/budget|instagram/i);
    });

    it('builds at most 10 cards', async () => {
      for (let i = 1; i <= 12; i += 1) await seedStore(`가게${i}`);
      const list = await campaignList();
      expect(list.total).toBe(10);
      expect(list.cards).toHaveLength(10);
    });

    it('omits cards I already decided on and counterparts I already work with', async () => {
      const workingStore = await seedStore('협업 중 가게');
      const passedStore = await seedStore('넘긴 가게');
      const offerStore = await seedStore('오퍼 온 가게');
      const appliedStore = await seedStore('지원한 가게');
      const keptStore = await seedStore('남는 가게');
      await prisma.swipeDecision.create({
        data: {
          actorId: OTHER,
          targetKind: 'STORE',
          targetId: passedStore.id,
          decision: 'PASS',
        },
      });
      await prisma.collaboration.create({
        data: {
          kind: 'STORE_OFFER',
          stage: 'FUNDED',
          commissionerId: workingStore.ownerId,
          creatorId: OTHER,
          storeId: workingStore.id,
          terms: {},
          settlementMethod: 'FIXED',
        },
      });
      await createOffer(prisma, {
        storeId: offerStore.id,
        creatorId: OTHER,
        status: 'SENT',
        expiresAt: new Date('2026-11-20T00:00:00Z'),
        voucherName: '식사권',
      });
      await prisma.application.create({
        data: { storeId: appliedStore.id, creatorId: OTHER, status: 'APPLIED' },
      });

      const res = await request(server)
        .get('/recommendations/campaigns')
        .set(authB)
        .expect(200);
      const list = res.body as MixedList;
      expect(list.cards.map((c) => c.store?.id)).toEqual([keptStore.id]);
      expect(res.text).not.toMatch(/passReason|PASS/);
    });

    it('drops a store from the saved list once I apply to it, but not once the application is closed', async () => {
      const applied = await seedStore('지원할 가게');
      const closed = await seedStore('닫힌 지원의 가게');
      const kept = await seedStore('남는 가게');
      const before = await campaignList();
      expect(before.cards.map((c) => c.store?.id).sort()).toEqual(
        [applied.id, closed.id, kept.id].sort(),
      );

      await request(server)
        .post(`/stores/${applied.id}/applications`)
        .set(authB)
        .send()
        .expect(201);
      await prisma.application.create({
        data: { storeId: closed.id, creatorId: OTHER, status: 'CLOSED' },
      });

      const after = await campaignList();
      expect(after.cards.map((c) => c.store?.id).sort()).toEqual(
        [closed.id, kept.id].sort(),
      );

      // 지원을 거두면(CANCELLED) 다시 나온다.
      await request(server)
        .delete(`/stores/${applied.id}/applications/mine`)
        .set(authB)
        .expect(204);
      expect(
        (await campaignList()).cards.map((c) => c.store?.id).sort(),
      ).toEqual([applied.id, closed.id, kept.id].sort());
    });

    it('does not build a new list with a store I applied to', async () => {
      const applied = await seedStore('지원한 가게');
      const kept = await seedStore('남는 가게');
      await prisma.application.create({
        data: { storeId: applied.id, creatorId: OTHER, status: 'OFFERED' },
      });
      const list = await campaignList();
      expect(list.cards.map((c) => c.store?.id)).toEqual([kept.id]);
    });

    it('treats a SENT offer past its deadline as lapsed: it is not open and comes back first', async () => {
      const lapsed = await seedStore('저장은 SENT인 가게', {
        sigungu: '마포구',
      });
      await seedStore('가까운 가게');
      await createOffer(prisma, {
        storeId: lapsed.id,
        creatorId: OTHER,
        status: 'SENT',
        initiatedBy: 'STORE',
        expiresAt: new Date('2026-11-10T00:00:00Z'),
        voucherName: '식사권',
      });
      const list = await campaignList();
      expect(list.cards[0].store?.id).toBe(lapsed.id);
    });

    it('drops a store from the saved list when a live offer arrives, but keeps one whose offer already lapsed', async () => {
      const live = await seedStore('오퍼가 올 가게');
      const stale = await seedStore('기한이 지난 가게');
      await campaignList();
      await createOffer(prisma, {
        storeId: live.id,
        creatorId: OTHER,
        status: 'SENT',
        expiresAt: new Date('2026-11-20T00:00:00Z'),
        voucherName: '식사권',
      });
      await createOffer(prisma, {
        storeId: stale.id,
        creatorId: OTHER,
        status: 'SENT',
        expiresAt: new Date('2026-11-10T00:00:00Z'),
        voucherName: '식사권',
      });
      expect((await campaignList()).cards.map((c) => c.store?.id)).toEqual([
        stale.id,
      ]);
    });

    it('lets a store whose offer lapsed come back first', async () => {
      const lapsed = await seedStore('기한 지난 가게', { sigungu: '마포구' });
      await seedStore('가까운 가게');
      await createOffer(prisma, {
        storeId: lapsed.id,
        creatorId: OTHER,
        status: 'EXPIRED',
        expiresAt: new Date('2026-11-01T00:00:00Z'),
        voucherName: '식사권',
      });
      const list = await campaignList();
      expect(list.cards[0].store?.id).toBe(lapsed.id);
    });

    // 사장님이 크리에이터에게 보낸 결정(캠페인 없음). 크리에이터에게는 미리 알리지 않고 08 카드 순서만 바꾼다(설계 5.4).
    const ownerDecision = (
      ownerId: string,
      creatorId: string,
      decision: 'LIKE' | 'PASS' | 'HOLD',
    ) =>
      prisma.swipeDecision.create({
        data: {
          actorId: ownerId,
          targetKind: 'CREATOR',
          targetId: creatorId,
          campaignId: null,
          decision,
          ...(decision === 'PASS' ? { passReason: 'MOOD' as const } : {}),
        },
      });

    it('lifts a store card when its owner sent the creator a heart', async () => {
      // 크리에이터는 성동구라 기본 가게가 더 가깝다. 하트를 보낸 가게는 멀어도 앞에 온다.
      const hearted = await seedStore('하트를 보낸 가게', {
        sigungu: '마포구',
      });
      await seedStore('가까운 가게');
      await ownerDecision(hearted.ownerId, OTHER, 'LIKE');
      const res = await request(server)
        .get('/recommendations/campaigns')
        .set(authB)
        .expect(200);
      const list = res.body as MixedList;
      expect(list.cards[0].store?.id).toBe(hearted.id);
      // 미리 알리지 않는다: 응답에 하트 표시가 없다.
      expect(res.text).not.toMatch(/heart|liked|boost/i);
    });

    it('does not lift a store card when its owner only passed or saved the creator, or hearted someone else', async () => {
      const passed = await seedStore('넘긴 가게', { sigungu: '마포구' });
      const saved = await seedStore('저장한 가게', { sigungu: '마포구' });
      const other = await seedStore('다른 사람에게 하트', {
        sigungu: '마포구',
      });
      const near = await seedStore('가까운 가게');
      const someoneElse = await seedCreator('다른 크리에이터');
      await ownerDecision(passed.ownerId, OTHER, 'PASS');
      await ownerDecision(saved.ownerId, OTHER, 'HOLD');
      await ownerDecision(other.ownerId, someoneElse, 'LIKE');
      const list = await campaignList();
      expect(list.cards[0].store?.id).toBe(near.id);
    });

    it('does not show a hearted store whose owner is suspended or whose store is not public', async () => {
      const suspended = await seedStore('정지된 사장님의 가게');
      const hidden = await seedStore('비공개로 돌린 가게');
      const kept = await seedStore('남는 가게');
      await ownerDecision(suspended.ownerId, OTHER, 'LIKE');
      await ownerDecision(hidden.ownerId, OTHER, 'LIKE');
      await prisma.user.update({
        where: { id: suspended.ownerId },
        data: { suspendedAt: new Date('2026-11-10T00:00:00Z') },
      });
      await prisma.store.update({
        where: { id: hidden.id },
        data: { status: 'DRAFT' },
      });
      expect((await campaignList()).cards.map((c) => c.store?.id)).toEqual([
        kept.id,
      ]);
    });

    it('applies a heart sent after today list was saved from the next day', async () => {
      const late = await seedStore('늦게 하트를 보낸 가게', {
        sigungu: '마포구',
      });
      const near = await seedStore('가까운 가게');
      expect((await campaignList()).cards[0].store?.id).toBe(near.id);
      await ownerDecision(late.ownerId, OTHER, 'LIKE');
      // 같은 날: 저장된 목록 그대로.
      expect((await campaignList()).cards[0].store?.id).toBe(near.id);
      // 다음 날(한국 시간 자정 뒤): 새 목록에서 앞.
      clock.set(new Date('2026-11-12T03:00:00.000Z'));
      expect((await campaignList()).cards[0].store?.id).toBe(late.id);
    });

    it('drops a store from the list once I block its industry', async () => {
      const alcoholStore = await seedStore('술집', { industry: 'ALCOHOL' });
      const plainStore = await seedStore('일반 가게');
      expect((await campaignList()).total).toBe(2);

      await request(server)
        .put('/creators/me/principles')
        .set(authB)
        .send({ ...PRINCIPLES, blockedIndustries: ['ALCOHOL'] })
        .expect(200);
      const list = await campaignList();
      expect(list.total).toBe(1);
      expect(list.cards.map((c) => c.store?.id)).toEqual([plainStore.id]);
      expect(list.cards.some((c) => c.store?.id === alcoholStore.id)).toBe(
        false,
      );
    });

    it('hides blocked stores from the creator list in both directions', async () => {
      const blockedStore = await seedStore('내가 차단한 가게');
      const blockingStore = await seedStore('나를 차단한 가게');
      const visibleStore = await seedStore('보이는 가게');
      expect((await campaignList()).total).toBe(3);

      await prisma.block.createMany({
        data: [
          { blockerId: OTHER, blockedId: blockedStore.ownerId },
          { blockerId: blockingStore.ownerId, blockedId: OTHER },
        ],
      });
      const list = await campaignList();
      expect(list.total).toBe(1);
      expect(list.cards.map((c) => c.store?.id)).toEqual([visibleStore.id]);
    });

    it('makes one list when two requests arrive together', async () => {
      await seedStore('가게1');
      await seedStore('가게2');
      const [a, b] = await Promise.all([
        request(server).get('/recommendations/campaigns').set(authB),
        request(server).get('/recommendations/campaigns').set(authB),
      ]);
      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      expect(a.body).toEqual(b.body);
      expect(await prisma.dailyRecommendation.count()).toBe(1);
    });

    it('builds a new list after Korean midnight', async () => {
      await seedStore('아침 가게');
      clock.set(new Date('2026-11-11T14:59:59.000Z'));
      expect((await campaignList()).total).toBe(1);
      await seedStore('밤 가게');
      expect((await campaignList()).total).toBe(1);
      clock.set(new Date('2026-11-11T15:00:00.000Z'));
      const next = await campaignList();
      expect(next.day).toBe('2026-11-12');
      expect(next.total).toBe(2);
    });
  });

  describe('preview for a user without a role', () => {
    const preview = async () =>
      (
        await request(server)
          .get('/recommendations/preview')
          .set(authA)
          .expect(200)
      ).body as {
        total: number;
        cards: {
          creatorId: string;
          displayName: string;
          headline: string | null;
          photoUrl: string | null;
          feeBand: string;
          tags: string[];
        }[];
      };

    it('gives preview cards to a signed-in user without a role', async () => {
      const older = await seedCreator('older');
      const newer = await seedCreator('newer');
      const body = await preview();
      expect(body.total).toBe(2);
      // 최근 가입 순.
      expect(body.cards.map((c) => c.creatorId)).toEqual([newer, older]);
    });

    it('shows custom tags before principle tags on preview cards', async () => {
      await seedCreator('tagged', {
        customTags: ['데일리룩'],
        principles: { faceOk: false },
      });
      expect((await preview()).cards[0].tags).toEqual([
        '데일리룩',
        '액세서리',
        '얼굴출연없음',
        '솔직후기',
      ]);
    });

    it('leaves creators with any blocked industry out of the preview', async () => {
      const open = await seedCreator('open');
      await seedCreator('avoids-alcohol', {
        principles: { blockedIndustries: ['ALCOHOL'] },
      });
      await seedCreator('no-principles', { principles: null });
      await seedCreator('withdrawn', { deleted: true });
      expect((await preview()).cards.map((c) => c.creatorId)).toEqual([open]);
    });

    it('never puts the instagram handle or match reasons on a preview card', async () => {
      await seedCreator('someone', { handle: 'secret_handle' });
      const res = await request(server)
        .get('/recommendations/preview')
        .set(authA)
        .expect(200);
      expect(res.text).not.toMatch(
        /instagram|secret_handle|reasons|theyLikedMe/,
      );
      const [card] = (res.body as { cards: Record<string, unknown>[] }).cards;
      expect(Object.keys(card).sort()).toEqual(
        [
          'creatorId',
          'displayName',
          'feeBand',
          'headline',
          'photoUrl',
          'tags',
        ].sort(),
      );
    });

    it('shows at most 10 cards and stores nothing', async () => {
      for (let i = 1; i <= 12; i += 1) await seedCreator(`c${i}`);
      expect((await preview()).cards).toHaveLength(10);
      expect(await prisma.dailyRecommendation.count()).toBe(0);
    });

    it('refuses the preview for a user who already has a role', async () => {
      await setRole(authA, 'CREATOR');
      expect(
        codeOf(
          await request(server)
            .get('/recommendations/preview')
            .set(authA)
            .expect(403),
        ),
      ).toBe('FORBIDDEN');
    });
  });
});
