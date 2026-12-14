import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { StoragePort } from '../src/core/integrations/storage/storage.port';
import { createOffer } from './helpers/create-offer';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeStoragePort } from './support/fake-storage.port';
import { OTHER, USER_A } from './support/fake-token-verifier';

const auth = { Authorization: 'Bearer user-a' };
const COVER = `stores/${USER_A}/33333333-3333-4333-8333-333333333333.jpg`;
const LINKS = [
  { kind: 'NAVER_MAP', url: 'https://map.naver.com/p/entry/place/1' },
  { kind: 'INSTAGRAM', url: 'https://www.instagram.com/hangeureut' },
];

interface StoreBody {
  id: string;
  status: string;
  onboardingStep: string;
  name: string | null;
  category: string | null;
  industry: string;
  neighborhood: string | null;
  regionSido: string | null;
  regionSigungu: string | null;
  coverPhotoUrl: string | null;
  signatureMenu: string | null;
  hours: string | null;
  seats: string | null;
  bestShootingTime: string | null;
  intro: string | null;
  slug: string | null;
  publicUrl: string | null;
  tags: string[];
  customerPhrases: string[];
  recruitLine: string | null;
  trialInfo: { monthlyFee: number; endsOn: string; postCount: number } | null;
  trialBanner: 'COMPARE' | 'HINT' | null;
  defaultTerms: Record<string, unknown> | null;
  sourceLinks: { kind: string; url: string; summary: string | null }[];
  reservationRequired: boolean;
}

describe('stores', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let storage: FakeStoragePort;
  let clock: FakeClock;

  const setRole = (role: 'STORE' | 'CREATOR') =>
    request(server).patch('/me/role').set(auth).send({ role }).expect(200);
  const analyze = (links: unknown = LINKS) =>
    request(server).post('/stores/me/analyze').set(auth).send({ links });
  const putTerms = (over: Record<string, unknown> = {}) =>
    request(server)
      .put('/stores/me/default-terms')
      .set(auth)
      .send({ format: 'REELS', reward: { voucher: {} }, ...over });
  const mine = async (): Promise<StoreBody> =>
    (await request(server).get('/stores/me').set(auth).expect(200))
      .body as StoreBody;
  const publish = () =>
    request(server).post('/stores/me/publish').set(auth).send();
  const codeOf = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;
  const storeOf = (res: request.Response) =>
    (res.body as { store: StoreBody }).store;

  // 내 가게를 분석부터 공개까지 만든다.
  async function publishMine(): Promise<StoreBody> {
    await analyze().expect(200);
    await putTerms().expect(200);
    return (await publish().expect(200)).body as StoreBody;
  }

  // 다른 사람의 가게를 DB에 바로 만든다(테스트용 로그인 사용자는 한 명뿐이다).
  async function seedStore(
    over: Partial<{
      status: 'DRAFT' | 'PUBLISHED';
      name: string;
      regionSido: string | null;
      regionSigungu: string | null;
      publishedAt: Date | null;
    }> = {},
  ): Promise<string> {
    const ownerId = randomUUID();
    await prisma.user.create({ data: { id: ownerId, role: 'STORE' } });
    const published = (over.status ?? 'PUBLISHED') === 'PUBLISHED';
    const store = await prisma.store.create({
      data: {
        ownerId,
        status: over.status ?? 'PUBLISHED',
        onboardingStep: published ? 'DONE' : 'PAGE',
        name: over.name ?? '남의 가게',
        regionSido:
          over.regionSido === undefined ? '서울특별시' : over.regionSido,
        regionSigungu: over.regionSigungu ?? null,
        defaultFormat: 'REELS',
        defaultVoucherName: '식사권',
        defaultVoucherValue: 40000,
        defaultVoucherPeople: 2,
        publishedAt: published ? (over.publishedAt ?? new Date()) : null,
      },
    });
    return store.id;
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    storage = app.get<FakeStoragePort>(StoragePort);
    clock = app.get<FakeClock>(Clock);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    storage.uploaded.length = 0;
    clock.set(new Date('2026-11-11T03:00:00.000Z'));
    await setRole('STORE');
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token', async () => {
    await request(server).get('/stores/me').expect(401);
    await request(server).post('/stores/me/analyze').send({}).expect(401);
    await request(server).get('/stores').expect(401);
    await request(server).get(`/stores/${randomUUID()}`).expect(401);
  });

  it('creates a draft store from links', async () => {
    const res = await analyze().expect(200);
    const body = res.body as { store: StoreBody; analysisFailed: boolean };
    expect(body.analysisFailed).toBe(false);
    expect(body.store).toMatchObject({
      status: 'DRAFT',
      onboardingStep: 'PAGE',
      name: '한그릇 라멘',
      category: '라멘집',
      industry: 'FOOD_CAFE',
      neighborhood: '성수동',
      regionSido: '서울특별시',
      regionSigungu: '성동구',
      signatureMenu: '돈코츠 라멘 11,000원',
      hours: '11:30 – 21:00',
      seats: '18석, 바 좌석',
      bestShootingTime: '오후 3시 – 5시',
      defaultTerms: null,
      sourceLinks: [
        {
          kind: 'NAVER_MAP',
          url: LINKS[0].url,
          summary: '메뉴 12개, 사진 34장, 후기 58개 찾음',
        },
        {
          kind: 'INSTAGRAM',
          url: LINKS[1].url,
          summary: '게시물 9개 찾음',
        },
      ],
    });
    expect(body.store.coverPhotoUrl).toMatch(
      new RegExp(`^https://fake-storage.test/public/stores/${USER_A}/`),
    );
    const mine = await request(server).get('/stores/me').set(auth).expect(200);
    expect(mine.body).toEqual(body.store);
  });

  it('copies the cover photo into storage', async () => {
    await analyze().expect(200);
    expect(storage.uploaded).toHaveLength(1);
    const [file] = storage.uploaded;
    expect(file.path).toMatch(
      new RegExp(`^stores/${USER_A}/[0-9a-f-]{36}\\.jpg$`),
    );
    expect(file.contentType).toBe('image/jpeg');
    expect(file.bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  });

  it('overwrites the draft when analyzed again and keeps one store', async () => {
    await analyze().expect(200);
    await putTerms().expect(200);
    await request(server)
      .patch('/stores/me')
      .set(auth)
      .send({ name: '고친 이름' })
      .expect(200);
    const again = storeOf(await analyze([LINKS[1]]).expect(200));
    expect(again.name).toBe('한그릇 라멘');
    expect(again.sourceLinks).toHaveLength(1);
    // 기본 조건은 그대로다.
    expect(again.defaultTerms).not.toBeNull();
    expect(await prisma.store.count()).toBe(1);
  });

  it('keeps one store when two analyses run at once', async () => {
    const results = await Promise.all([analyze(), analyze()]);
    for (const res of results) expect(res.status).toBe(200);
    expect(await prisma.store.count()).toBe(1);
  });

  it('falls back to an empty store when analysis fails', async () => {
    const res = await analyze([
      { kind: 'INSTAGRAM', url: 'https://www.instagram.com/fail-case' },
    ]).expect(200);
    const body = res.body as { store: StoreBody; analysisFailed: boolean };
    expect(body.analysisFailed).toBe(true);
    expect(body.store).toMatchObject({
      status: 'DRAFT',
      onboardingStep: 'PAGE',
      name: null,
      industry: 'FOOD_CAFE',
      coverPhotoUrl: null,
      sourceLinks: [
        {
          kind: 'INSTAGRAM',
          url: 'https://www.instagram.com/fail-case',
          summary: null,
        },
      ],
    });
    expect(storage.uploaded).toHaveLength(0);
  });

  it('rejects a naver link on the wrong host', async () => {
    const res = await analyze([
      { kind: 'NAVER_MAP', url: 'https://www.naver.com/' },
    ]).expect(400);
    expect(codeOf(res)).toBe('VALIDATION_FAILED');
    await analyze([
      { kind: 'NAVER_MAP', url: 'http://map.naver.com/p/1' },
    ]).expect(400);
    await analyze([
      { kind: 'NAVER_MAP', url: 'https://map.naver.com.evil.com/p/1' },
    ]).expect(400);
    await analyze([
      { kind: 'CATCHTABLE', url: 'https://map.naver.com/p/1' },
    ]).expect(400);
    expect(await prisma.store.count()).toBe(0);
  });

  it('rejects duplicate link kinds', async () => {
    await analyze([
      { kind: 'INSTAGRAM', url: 'https://instagram.com/a' },
      { kind: 'INSTAGRAM', url: 'https://instagram.com/b' },
    ]).expect(400);
  });

  it('rejects an empty list, more than four links and unknown fields', async () => {
    await analyze([]).expect(400);
    await analyze([
      ...LINKS,
      { kind: 'CATCHTABLE', url: 'https://app.catchtable.co.kr/1' },
      { kind: 'REVIEW_POST', url: 'https://blog.naver.com/a/1' },
      { kind: 'NAVER_MAP', url: 'https://naver.me/1' },
    ]).expect(400);
    await analyze([{ ...LINKS[0], extra: 1 }]).expect(400);
    await analyze('nope').expect(400);
    await analyze([{ kind: 'FACEBOOK', url: 'https://facebook.com/a' }]).expect(
      400,
    );
  });

  it('saves a review post link and a summary for it', async () => {
    const res = await analyze([
      ...LINKS,
      { kind: 'REVIEW_POST', url: 'https://hangeureut.tistory.com/12' },
    ]).expect(200);
    expect(storeOf(res).sourceLinks).toContainEqual({
      kind: 'REVIEW_POST',
      url: 'https://hangeureut.tistory.com/12',
      summary: '후기 글 찾음',
    });
    const wrong = await analyze([
      { kind: 'REVIEW_POST', url: 'https://www.instagram.com/p/1' },
    ]).expect(400);
    expect(JSON.stringify(wrong.body)).toContain(
      '체험단 후기 글 링크가 맞는지 확인해 주세요.',
    );
  });

  describe('place links on analyze', () => {
    const REVIEW = (name: string) => ({
      kind: 'REVIEW_POST',
      url: `https://blog.naver.com/someone/${name}`,
    });
    const linksOf = (storeId: string) =>
      prisma.storePlaceLink.findMany({ where: { storeId } });

    it('links the naver place id from the A2 map link as an owner link', async () => {
      const store = storeOf(await analyze().expect(200));
      expect(await linksOf(store.id)).toEqual([
        expect.objectContaining({
          source: 'NAVER_PLACE',
          externalId: '1',
          method: 'OWNER_LINK',
          status: 'LINKED',
          confirmedBy: USER_A,
        }),
      ]);
    });

    it('revokes the owner link when the A2 map link is removed', async () => {
      const store = storeOf(await analyze().expect(200));
      await analyze([LINKS[1]]).expect(200);
      expect(await linksOf(store.id)).toEqual([
        expect.objectContaining({ externalId: '1', status: 'REVOKED' }),
      ]);
    });

    it('keeps the saved links and the map connection when the review post cannot be read', async () => {
      // 가짜 링크 분석은 주소에 fail이 있으면 분석 실패로 보므로 가게 이름이 비어, 글 읽기는 건너뛴다.
      // 글 읽기 오류(PostPlaceRefError) 자체는 서비스 시험이 본다.
      const res = await analyze([...LINKS, REVIEW('place-fail-1')]).expect(200);
      const body = res.body as {
        store: StoreBody;
        analysisFailed: boolean;
        placeLinkCard: unknown;
      };
      expect(body.analysisFailed).toBe(true);
      expect(body.placeLinkCard).toBeNull();
      expect(body.store.sourceLinks.map((l) => l.kind)).toContain(
        'REVIEW_POST',
      );
      expect(await linksOf(body.store.id)).toEqual([
        expect.objectContaining({ externalId: '1', status: 'LINKED' }),
      ]);
    });

    it('creates no card for a review post when the map link gives no place information', async () => {
      // 지도 링크가 장소 정보를 주지 않으면 A2 저장이 비운 주소·좌표 그대로라 이름만으로는 카드까지 가지 않는다(설계 6.3).
      const res = await analyze([...LINKS, REVIEW('place-confirm-1')]).expect(
        200,
      );
      const body = res.body as { store: StoreBody; placeLinkCard: unknown };
      expect(body.placeLinkCard).toBeNull();
      expect(
        (await linksOf(body.store.id)).filter((l) => l.status === 'PENDING'),
      ).toEqual([]);
    });

    const MAP_PLACE = 'https://naver.me/place-auto';
    const CONFIRM_POST = 'https://blog.naver.com/coratest/place-confirm1';
    const withMapPlace = () =>
      analyze([
        { kind: 'NAVER_MAP', url: MAP_PLACE },
        { kind: 'REVIEW_POST', url: CONFIRM_POST },
      ]).expect(200);

    it('fills the empty location from the map link place and returns a confirm card for the review post', async () => {
      const res = await withMapPlace();
      const body = res.body as {
        store: StoreBody & { address: string | null };
        placeLinkCard: Record<string, unknown> | null;
      };
      expect(body.store.address).toBe(
        '서울특별시 성동구 성수이로 100 (성수동2가)',
      );
      expect(body.placeLinkCard).toEqual({
        id: expect.any(String) as string,
        status: 'PENDING',
        refName: '한그릇라멘 성수',
        refAddress: null,
        postUrl: CONFIRM_POST,
        storeName: '한그릇 라멘',
      });
      const row = await prisma.store.findFirstOrThrow({
        where: { ownerId: USER_A },
      });
      expect(row.latitude).toBeCloseTo(37.5446, 4);
      expect(row.placePhone).toBe('0212345678');
      // 네이버 검색으로 채운 값이 아니다.
      expect(row.naverPlaceKey).toBeNull();
      expect(row.naverFilledFields).toEqual([]);
      expect(JSON.stringify(res.body)).not.toContain('0212345678');
      expect(await linksOf(body.store.id)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ method: 'OWNER_LINK', status: 'LINKED' }),
          expect.objectContaining({
            method: 'CONFIRM_CARD',
            status: 'PENDING',
            evidenceUrl: CONFIRM_POST,
          }),
        ]),
      );
    });

    it('still asks for a confirmation in a franchise situation because 40m counts as location evidence', async () => {
      // 이름 핵심이 같은 다른 공개 가게가 있어도 좌표 100m 이하면 카드까지 간다(설계 6.3).
      await seedStore({ name: '한그릇 라멘' });
      const body = (await withMapPlace()).body as {
        placeLinkCard: { status: string } | null;
      };
      expect(body.placeLinkCard).toMatchObject({ status: 'PENDING' });
    });
  });

  it('saves tags and customer phrases from the analysis', async () => {
    const store = storeOf(await analyze().expect(200));
    expect(store.tags).toEqual(['진한국물', '바좌석', '조용한오후']);
    expect(store.customerPhrases).toEqual(['국물이 진해요', '혼밥하기 좋아요']);
  });

  describe('slug', () => {
    const authB = { Authorization: 'Bearer user-b' };

    it('gives a new store a slug and adds a number when it is taken', async () => {
      const first = storeOf(await analyze().expect(200));
      expect(first.slug).toBe('hangeureut-ramen');
      expect(first.publicUrl).toBe('cora.page/l/hangeureut-ramen');

      await request(server)
        .patch('/me/role')
        .set(authB)
        .send({ role: 'STORE' })
        .expect(200);
      const second = await request(server)
        .post('/stores/me/analyze')
        .set(authB)
        .send({ links: LINKS })
        .expect(200);
      expect(storeOf(second).slug).toBe('hangeureut-ramen-2');
    });

    it('keeps the slug when the name changes', async () => {
      await analyze().expect(200);
      const res = await request(server)
        .patch('/stores/me')
        .set(auth)
        .send({ name: '완전히 다른 이름' })
        .expect(200);
      expect((res.body as StoreBody).slug).toBe('hangeureut-ramen');
    });

    it('creates the slug when the name first appears', async () => {
      await analyze([
        { kind: 'INSTAGRAM', url: 'https://instagram.com/fail' },
      ]).expect(200);
      expect((await mine()).slug).toBeNull();
      const res = await request(server)
        .patch('/stores/me')
        .set(auth)
        .send({ name: '새 가게' })
        .expect(200);
      expect((res.body as StoreBody).slug).toBe('sae-gage');
    });

    it('fills the slug of an older store on read', async () => {
      await prisma.store.create({
        data: { ownerId: USER_A, name: 'Old Cafe 1' },
      });
      const store = await mine();
      expect(store.slug).toBe('old-cafe-1');
      expect(
        (await prisma.store.findFirstOrThrow({ where: { ownerId: USER_A } }))
          .slug,
      ).toBe('old-cafe-1');
    });

    it('leaves a store with no name without a slug', async () => {
      await prisma.store.create({ data: { ownerId: USER_A } });
      expect((await mine()).slug).toBeNull();
    });
  });

  describe('manual input', () => {
    const manual = (body: Record<string, unknown>) =>
      request(server).post('/stores/me/manual').set(auth).send(body);
    const SEONGSU = {
      label: '성수점',
      neighborhood: '성수동2가',
      regionSido: '서울특별시',
      regionSigungu: '성동구',
    };

    it('lists two branches for the sample store and none for another name', async () => {
      const res = await request(server)
        .get('/stores/me/branches')
        .query({ name: '한그릇 라멘' })
        .set(auth)
        .expect(200);
      expect(res.body).toEqual([
        {
          label: '성수점',
          address: expect.any(String) as string,
          neighborhood: '성수동2가',
          regionSido: '서울특별시',
          regionSigungu: '성동구',
        },
        {
          label: '합정점',
          address: expect.any(String) as string,
          neighborhood: '합정동',
          regionSido: '서울특별시',
          regionSigungu: '마포구',
        },
      ]);
      const none = await request(server)
        .get('/stores/me/branches')
        .query({ name: '없는 가게' })
        .set(auth)
        .expect(200);
      expect(none.body).toEqual([]);
    });

    it('requires a name and the STORE role to look for branches', async () => {
      await request(server).get('/stores/me/branches').expect(401);
      await request(server).get('/stores/me/branches').set(auth).expect(400);
      await setRole('CREATOR');
      await request(server)
        .get('/stores/me/branches')
        .query({ name: '한그릇 라멘' })
        .set(auth)
        .expect(403);
    });

    it('creates a draft store from manual input and fills the region of the chosen branch', async () => {
      const res = await manual({
        name: ' 한그릇 라멘 ',
        branch: SEONGSU,
        signatureMenu: '돈코츠 라멘 11,000원',
        coverPhotoPath: COVER,
      }).expect(200);
      expect(res.body).toMatchObject({
        status: 'DRAFT',
        onboardingStep: 'PAGE',
        name: '한그릇 라멘',
        neighborhood: '성수동2가',
        regionSido: '서울특별시',
        regionSigungu: '성동구',
        signatureMenu: '돈코츠 라멘 11,000원',
        coverPhotoUrl: `https://fake-storage.test/public/${COVER}`,
        slug: 'hangeureut-ramen',
        tags: [],
        customerPhrases: [],
        sourceLinks: [],
      });
      expect(await mine()).toEqual(res.body);
    });

    it('accepts explicit nulls for empty items like the generated client sends', async () => {
      const res = await manual({
        name: '널 가게',
        branch: null,
        signatureMenu: null,
        coverPhotoPath: null,
      }).expect(200);
      expect(res.body).toMatchObject({
        name: '널 가게',
        regionSido: null,
        signatureMenu: null,
        coverPhotoUrl: null,
      });
      const withBranch = await manual({
        name: '널 지점 가게',
        branch: {
          label: '성수점',
          neighborhood: null,
          regionSido: null,
          regionSigungu: null,
        },
      }).expect(200);
      expect(withBranch.body).toMatchObject({
        name: '널 지점 가게',
        neighborhood: null,
        regionSido: null,
      });
    });

    it('creates a store with only a name', async () => {
      const res = await manual({ name: '이름만' }).expect(200);
      expect(res.body).toMatchObject({
        name: '이름만',
        regionSido: null,
        neighborhood: null,
        coverPhotoUrl: null,
      });
    });

    it('keeps the saved links when manual input follows a failed analysis', async () => {
      const failed = [
        { kind: 'INSTAGRAM', url: 'https://instagram.com/fail-case' },
      ];
      const first = storeOf(await analyze(failed).expect(200));
      expect(first.name).toBeNull();
      const res = await manual({ name: '직접 넣은 가게', branch: SEONGSU });
      expect(res.status).toBe(200);
      const body = res.body as StoreBody;
      expect(body.name).toBe('직접 넣은 가게');
      expect(body.sourceLinks).toEqual(first.sourceLinks);
      expect(body.sourceLinks).toHaveLength(1);
      expect(await prisma.store.count()).toBe(1);
    });

    it('overwrites the draft when sent again', async () => {
      await analyze().expect(200);
      const res = await manual({ name: '새 가게' }).expect(200);
      expect(res.body).toMatchObject({
        name: '새 가게',
        regionSido: null,
        tags: [],
      });
      // 이름이 처음 생긴 뒤의 주소 이름은 바뀌지 않는다.
      expect((res.body as StoreBody).slug).toBe('hangeureut-ramen');
    });

    it('refuses manual input for a published store', async () => {
      await publishMine();
      const res = await manual({ name: '덮어쓰기' }).expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect((res.body as { error: { message: string } }).error.message).toBe(
        '이미 공개한 가게는 다시 만들 수 없어요.',
      );
      expect((await mine()).name).toBe('한그릇 라멘');
    });

    it('rejects invalid input and a cover photo under another user', async () => {
      await manual({}).expect(400);
      await manual({ name: '   ' }).expect(400);
      await manual({ name: 'a'.repeat(31) }).expect(400);
      await manual({ name: '가게', branch: { neighborhood: '성수동' } }).expect(
        400,
      );
      await manual({
        name: '가게',
        branch: { label: '성수점', regionSido: '서울' },
      }).expect(400);
      await manual({ name: '가게', ownerId: OTHER }).expect(400);
      const res = await manual({
        name: '가게',
        coverPhotoPath: COVER.replace(USER_A, OTHER),
      }).expect(403);
      expect(codeOf(res)).toBe('FORBIDDEN');
    });

    it('requires the STORE role', async () => {
      await setRole('CREATOR');
      await manual({ name: '가게' }).expect(403);
    });
  });

  describe('trial info', () => {
    const put = (body: Record<string, unknown>) =>
      request(server).put('/stores/me/trial-info').set(auth).send(body);
    const post = (path: string) =>
      request(server).post(`/stores/me/trial-info/${path}`).set(auth).send();
    const INFO = { monthlyFee: 300000, endsOn: '2026-12-10', postCount: 12 };

    beforeEach(async () => {
      // 한국 시간 2026-11-11 12:00
      await analyze().expect(200);
    });

    it('saves, reads and deletes the contract info', async () => {
      const res = await put(INFO).expect(200);
      expect(res.body).toMatchObject({ trialInfo: INFO });
      expect((await mine()).trialInfo).toEqual(INFO);
      await request(server)
        .delete('/stores/me/trial-info')
        .set(auth)
        .expect(204);
      expect((await mine()).trialInfo).toBeNull();
    });

    it('shows the compare banner within 30 days of the trial end and hides it while snoozed', async () => {
      await put({ ...INFO, endsOn: '2026-12-11' }).expect(200); // 30일 뒤
      expect((await mine()).trialBanner).toBe('COMPARE');
      await post('snooze').expect(204);
      expect((await mine()).trialBanner).toBeNull();
      const row = await prisma.store.findFirstOrThrow({
        where: { ownerId: USER_A },
      });
      expect(row.trialSnoozedUntil).toEqual(
        new Date('2026-11-18T03:00:00.000Z'),
      );
      clock.advance(7 * 24 * 3_600_000);
      // 종료일(12-11)까지 아직 30일 안이라 숨김이 풀리면 다시 보인다.
      expect((await mine()).trialBanner).toBe('COMPARE');
    });

    it('shows no compare banner before 30 days out or after the end', async () => {
      await put({ ...INFO, endsOn: '2026-12-12' }).expect(200); // 31일 뒤
      expect((await mine()).trialBanner).toBeNull();
      await put({ ...INFO, endsOn: '2026-11-10' }).expect(200); // 어제 끝남
      expect((await mine()).trialBanner).toBeNull();
      await put({ ...INFO, endsOn: '2026-11-11' }).expect(200); // 오늘 끝남
      expect((await mine()).trialBanner).toBe('COMPARE');
    });

    it('clears the snooze when the info is saved again', async () => {
      await put(INFO).expect(200);
      await post('snooze').expect(204);
      await put({ ...INFO, postCount: 13 }).expect(200);
      expect((await mine()).trialBanner).toBe('COMPARE');
    });

    it('shows the hint once for a store with a review post link and no trial info', async () => {
      expect((await mine()).trialBanner).toBeNull();
      await analyze([
        ...LINKS,
        { kind: 'REVIEW_POST', url: 'https://blog.naver.com/a/1' },
      ]).expect(200);
      expect((await mine()).trialBanner).toBe('HINT');
      await post('hint-seen').expect(204);
      expect((await mine()).trialBanner).toBeNull();
      // 두 번째로 눌러도 처음 본 시각이 그대로다.
      const first = await prisma.store.findFirstOrThrow({
        where: { ownerId: USER_A },
      });
      clock.advance(3_600_000);
      await post('hint-seen').expect(204);
      const second = await prisma.store.findFirstOrThrow({
        where: { ownerId: USER_A },
      });
      expect(second.trialHintSeenAt).toEqual(first.trialHintSeenAt);
    });

    it('does not show the hint for a store that already has trial info', async () => {
      await analyze([
        ...LINKS,
        { kind: 'REVIEW_POST', url: 'https://blog.naver.com/a/1' },
      ]).expect(200);
      await put({ ...INFO, endsOn: '2027-06-01' }).expect(200);
      expect((await mine()).trialBanner).toBeNull();
    });

    it('rejects invalid values', async () => {
      await put({ ...INFO, monthlyFee: 0 }).expect(400);
      await put({ ...INFO, monthlyFee: 1.5 }).expect(400);
      await put({ ...INFO, monthlyFee: 100000001 }).expect(400);
      await put({ ...INFO, postCount: 0 }).expect(400);
      await put({ ...INFO, endsOn: '2026-02-30' }).expect(400);
      await put({ ...INFO, endsOn: '2026/12/10' }).expect(400);
      await put({ ...INFO, endsOn: '12월 10일' }).expect(400);
      await put({ monthlyFee: 300000 }).expect(400);
      await put({ ...INFO, extra: 1 }).expect(400);
      expect((await mine()).trialInfo).toBeNull();
    });

    it('requires a token, a store and the STORE role', async () => {
      await request(server).put('/stores/me/trial-info').send(INFO).expect(401);
      await request(server).post('/stores/me/trial-info/snooze').expect(401);
      await setRole('CREATOR');
      await put(INFO).expect(403);
      await post('snooze').expect(403);
      await request(server)
        .delete('/stores/me/trial-info')
        .set(auth)
        .expect(403);
    });

    it('returns 404 before the store exists', async () => {
      await truncateTestDb(prisma);
      await setRole('STORE');
      await put(INFO).expect(404);
      await post('snooze').expect(404);
      await post('hint-seen').expect(404);
    });
  });

  it('rejects analyze after publishing', async () => {
    await publishMine();
    const res = await analyze().expect(409);
    expect(codeOf(res)).toBe('CONFLICT');
  });

  it('requires the STORE role', async () => {
    await setRole('CREATOR');
    const res = await analyze().expect(403);
    expect(codeOf(res)).toBe('FORBIDDEN');
    await request(server).patch('/stores/me').set(auth).send({}).expect(403);
    await putTerms().expect(403);
    await publish().expect(403);
    await request(server)
      .post('/stores/me/onboarding-step')
      .set(auth)
      .send({ step: 'DRAFTS' })
      .expect(403);
  });

  it('returns 404 for my store before it exists', async () => {
    const res = await request(server).get('/stores/me').set(auth).expect(404);
    expect(codeOf(res)).toBe('NOT_FOUND');
    await request(server)
      .patch('/stores/me')
      .set(auth)
      .send({ name: 'x' })
      .expect(404);
    await publish().expect(404);
  });

  describe('update', () => {
    beforeEach(async () => {
      await analyze().expect(200);
    });
    const patch = (body: Record<string, unknown>) =>
      request(server).patch('/stores/me').set(auth).send(body);

    it('edits fields, trims text and turns blank text into null', async () => {
      const res = await patch({
        name: '  새 이름 ',
        hours: '   ',
        industry: 'BEAUTY',
        regionSido: '부산광역시',
        regionSigungu: '해운대구',
        coverPhotoPath: COVER,
      }).expect(200);
      expect(res.body).toMatchObject({
        name: '새 이름',
        hours: null,
        industry: 'BEAUTY',
        regionSido: '부산광역시',
        regionSigungu: '해운대구',
        coverPhotoUrl: `https://fake-storage.test/public/${COVER}`,
        seats: '18석, 바 좌석',
      });
    });

    it('rejects invalid values', async () => {
      await patch({ name: '' }).expect(400);
      await patch({ name: '   ' }).expect(400);
      await patch({ name: 'a'.repeat(31) }).expect(400);
      await patch({ name: 'a'.repeat(30) }).expect(200);
      await patch({ intro: 'a'.repeat(301) }).expect(400);
      await patch({ intro: 'a'.repeat(300) }).expect(200);
      await patch({ signatureMenu: 'a'.repeat(51) }).expect(400);
      await patch({ seats: 'a'.repeat(51) }).expect(400);
      await patch({ regionSido: '서울' }).expect(400);
      await patch({ industry: 'CASINO' }).expect(400);
      await patch({ status: 'PUBLISHED' }).expect(400);
      await patch({ ownerId: OTHER }).expect(400);
    });

    it('saves tags without # and rejects a sixth tag or one over 10 characters', async () => {
      const ok = await patch({
        tags: ['#진한국물', ' 바좌석 ', '진한국물'],
        customerPhrases: ['국물이 진해요'],
        recruitLine: '사진 잘 찍어 주세요',
      }).expect(200);
      expect(ok.body).toMatchObject({
        tags: ['진한국물', '바좌석'],
        customerPhrases: ['국물이 진해요'],
        recruitLine: '사진 잘 찍어 주세요',
      });
      await patch({ tags: ['a', 'b', 'c', 'd', 'e', 'f'] }).expect(400);
      await patch({ tags: ['a', 'b', 'c', 'd', 'e'] }).expect(200);
      await patch({ tags: ['가'.repeat(11)] }).expect(400);
      await patch({ tags: ['가'.repeat(10)] }).expect(200);
      await patch({ tags: ['#'] }).expect(400);
      await patch({ tags: 'a' }).expect(400);
      await patch({ customerPhrases: ['a', 'b', 'c', 'd'] }).expect(400);
      await patch({ customerPhrases: ['가'.repeat(21)] }).expect(400);
      await patch({ recruitLine: 'a'.repeat(41) }).expect(400);
      await patch({ recruitLine: 'a'.repeat(40) }).expect(200);
      // 빈 문자열은 모집 한 줄을 지운다.
      const cleared = await patch({ recruitLine: '', tags: [] }).expect(200);
      expect(cleared.body).toMatchObject({ recruitLine: null, tags: [] });
    });

    it('lets the owner mark the store as reservation required', async () => {
      expect((await mine()).reservationRequired).toBe(false);
      const on = await patch({ reservationRequired: true }).expect(200);
      expect((on.body as StoreBody).reservationRequired).toBe(true);
      expect((await mine()).reservationRequired).toBe(true);
      // 다른 항목만 고치면 예약 필수는 그대로다.
      await patch({ intro: '예약은 전화로 받아요' }).expect(200);
      expect((await mine()).reservationRequired).toBe(true);
      // 켜고 끄는 값이라 참·거짓만 받는다(글자나 null로 바뀌지 않게).
      await patch({ reservationRequired: 'true' }).expect(400);
      await patch({ reservationRequired: null }).expect(400);
      await patch({ reservationRequired: 1 }).expect(400);
      const off = await patch({ reservationRequired: false }).expect(200);
      expect((off.body as StoreBody).reservationRequired).toBe(false);
    });

    it('rejects a cover photo path under another user', async () => {
      const res = await patch({
        coverPhotoPath: COVER.replace(USER_A, OTHER),
      }).expect(403);
      expect(codeOf(res)).toBe('FORBIDDEN');
    });
  });

  describe('onboarding step', () => {
    const advance = (step: string) =>
      request(server)
        .post('/stores/me/onboarding-step')
        .set(auth)
        .send({ step });

    it('only moves forward', async () => {
      await analyze().expect(200);
      expect((await advance('DRAFTS').expect(200)).body).toMatchObject({
        onboardingStep: 'DRAFTS',
      });
      expect((await advance('TERMS').expect(200)).body).toMatchObject({
        onboardingStep: 'TERMS',
      });
      expect((await advance('DRAFTS').expect(200)).body).toMatchObject({
        onboardingStep: 'TERMS',
      });
    });

    it('rejects other steps', async () => {
      await analyze().expect(200);
      await advance('PAGE').expect(400);
      await advance('DONE').expect(400);
    });
  });

  describe('default terms', () => {
    beforeEach(async () => {
      await analyze().expect(200);
    });

    it('saves the default terms as three reward elements', async () => {
      const res = await putTerms({
        reward: { voucher: {}, perView: {} },
      }).expect(200);
      expect((res.body as StoreBody).defaultTerms).toEqual({
        format: 'REELS',
        pieces: 1,
        voucherName: '식사권',
        voucherValue: 40000,
        voucherPeople: 2,
        fixedCash: 0,
        viewRatePerThousand: 2000,
        perViewCap: 60000,
        usageRights: 'STORE_REPOST_3M',
        countUnit: 'VIEW',
        maxCashBurden: 60000,
        settlementMethod: 'PER_VIEW',
      });
      const perView = await putTerms({
        reward: { perView: { ratePerThousand: 3000, cap: 100000 } },
        usageRights: 'STORE_REPOST_6M',
      }).expect(200);
      expect((perView.body as StoreBody).defaultTerms).toMatchObject({
        voucherName: null,
        voucherValue: null,
        voucherPeople: null,
        viewRatePerThousand: 3000,
        perViewCap: 100000,
        usageRights: 'STORE_REPOST_6M',
      });
    });

    it('fills 2000 won per thousand and a 60000 cap when view pay is on without values', async () => {
      const res = await putTerms({ reward: { perView: {} } }).expect(200);
      expect((res.body as StoreBody).defaultTerms).toMatchObject({
        viewRatePerThousand: 2000,
        perViewCap: 60000,
      });
    });

    it('returns the maximum cash burden with the default terms', async () => {
      const both = await putTerms({
        reward: { voucher: {}, perView: { cap: 80000 } },
      }).expect(200);
      expect((both.body as StoreBody).defaultTerms).toMatchObject({
        maxCashBurden: 80000,
        settlementMethod: 'PER_VIEW',
      });
      const voucherOnly = await putTerms().expect(200);
      expect((voucherOnly.body as StoreBody).defaultTerms).toMatchObject({
        maxCashBurden: 0,
        settlementMethod: 'NONE',
      });
      // 저장한 값이 다시 읽혀도 같다.
      const mine = await request(server)
        .get('/stores/me')
        .set(auth)
        .expect(200);
      expect((mine.body as StoreBody).defaultTerms).toMatchObject({
        maxCashBurden: 0,
      });
    });

    it('keeps a blog default with a click reward as CLICK', async () => {
      const blog = await putTerms({
        format: 'BLOG',
        reward: { perView: {} },
      }).expect(200);
      expect((blog.body as StoreBody).defaultTerms).toMatchObject({
        format: 'BLOG',
        countUnit: 'CLICK',
      });
    });

    it('rejects invalid terms', async () => {
      await putTerms({ reward: { voucher: { name: '' } } }).expect(400);
      await putTerms({ reward: { voucher: { name: 'a'.repeat(21) } } }).expect(
        400,
      );
      await putTerms({ reward: { voucher: { value: 999 } } }).expect(400);
      await putTerms({ reward: { voucher: { value: 1000001 } } }).expect(400);
      await putTerms({ reward: { voucher: { value: 1000 } } }).expect(200);
      await putTerms({ reward: { voucher: { people: 0 } } }).expect(400);
      await putTerms({ format: 'PODCAST' }).expect(400);
      // 범위와 단위: 단가 1,000~5,000원(500원 단위), 상한 10,000~300,000원(10,000원 단위).
      await putTerms({ reward: { perView: { ratePerThousand: 50 } } }).expect(
        400,
      );
      await putTerms({
        reward: { perView: { ratePerThousand: 5500 } },
      }).expect(400);
      await putTerms({
        reward: { perView: { ratePerThousand: 1250 } },
      }).expect(400);
      await putTerms({ reward: { perView: { cap: 5000 } } }).expect(400);
      await putTerms({ reward: { perView: { cap: 15000 } } }).expect(400);
      await putTerms({ reward: { perView: { cap: 310000 } } }).expect(400);
      await putTerms({
        reward: { perView: { ratePerThousand: 1500, cap: 300000 } },
      }).expect(200);
      // 보상이 하나도 없거나 옛 모양으로 보내면 받지 않는다.
      await putTerms({ reward: {} }).expect(400);
      await putTerms({ rewardType: 'BOTH', reward: undefined }).expect(400);
    });

    it('saves fixed cash as part of the default terms and rejects it outside the range', async () => {
      const ok = await putTerms({
        reward: { voucher: {}, fixedCash: 30000 },
      }).expect(200);
      expect((ok.body as StoreBody).defaultTerms).toMatchObject({
        fixedCash: 30000,
        maxCashBurden: 30000,
        settlementMethod: 'FIXED',
      });
      for (const fixedCash of [5000, 35000, 1010000]) {
        const res = await putTerms({
          reward: { voucher: {}, fixedCash },
        }).expect(400);
        expect(codeOf(res)).toBe('VALIDATION_FAILED');
      }
    });
  });

  describe('publish', () => {
    it('rejects publishing without default terms', async () => {
      await analyze().expect(200);
      const res = await publish().expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
    });

    it('refuses to publish without any reward element', async () => {
      // 기본 조건 API는 보상 없는 조건을 받지 않으므로, 옛 데이터처럼 DB에 직접 만든다.
      await prisma.store.create({
        data: {
          ownerId: USER_A,
          name: '보상 없는 가게',
          regionSido: '서울특별시',
          defaultFormat: 'REELS',
        },
      });
      const res = await publish().expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      expect((res.body as { error: { message: string } }).error.message).toBe(
        '보상을 하나 이상 정해 주세요.',
      );
      await putTerms().expect(200);
      await publish().expect(200);
    });

    it('rejects publishing without a name', async () => {
      await analyze([
        { kind: 'INSTAGRAM', url: 'https://instagram.com/fail' },
      ]).expect(200);
      await putTerms().expect(200);
      await request(server)
        .patch('/stores/me')
        .set(auth)
        .send({ regionSido: '서울특별시' })
        .expect(200);
      await publish().expect(409);
    });

    it('rejects publishing without a region', async () => {
      await analyze([
        { kind: 'INSTAGRAM', url: 'https://instagram.com/fail' },
      ]).expect(200);
      await putTerms().expect(200);
      await request(server)
        .patch('/stores/me')
        .set(auth)
        .send({ name: '이름만 있는 가게' })
        .expect(200);
      const res = await publish().expect(409);
      expect(codeOf(res)).toBe('CONFLICT');
      await request(server)
        .patch('/stores/me')
        .set(auth)
        .send({ regionSido: '경기도' })
        .expect(200);
      await publish().expect(200);
    });

    it('publishes once name and terms exist', async () => {
      const store = await publishMine();
      expect(store).toMatchObject({
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
      });
      const row = await prisma.store.findUniqueOrThrow({
        where: { id: store.id },
      });
      expect(row.publishedAt).toEqual(new Date('2026-11-11T03:00:00.000Z'));
      // 두 번째는 아무것도 바꾸지 않는다.
      clock.advance(3_600_000);
      await publish().expect(200);
      const again = await prisma.store.findUniqueOrThrow({
        where: { id: store.id },
      });
      expect(again.publishedAt).toEqual(row.publishedAt);
    });

    it('still lets the owner edit after publishing', async () => {
      await publishMine();
      const res = await request(server)
        .patch('/stores/me')
        .set(auth)
        .send({ intro: '공개 뒤에 고친 소개' })
        .expect(200);
      expect((res.body as StoreBody).intro).toBe('공개 뒤에 고친 소개');
      await putTerms({ reward: { perView: {} } }).expect(200);
    });
  });

  describe('public list and detail', () => {
    it('lists only published stores and excludes my own', async () => {
      const older = await seedStore({
        name: '오래된 가게',
        publishedAt: new Date('2026-11-01T00:00:00.000Z'),
      });
      const newer = await seedStore({
        name: '새 가게',
        publishedAt: new Date('2026-11-05T00:00:00.000Z'),
      });
      await seedStore({ status: 'DRAFT', name: '등록 중' });
      await publishMine();

      const res = await request(server).get('/stores').set(auth).expect(200);
      const list = res.body as {
        id: string;
        name: string;
        defaultTerms: Record<string, unknown>;
      }[];
      expect(list.map((s) => s.id)).toEqual([newer, older]);
      expect(list[0]).toEqual({
        id: newer,
        name: '새 가게',
        category: null,
        industry: 'FOOD_CAFE',
        neighborhood: null,
        regionSido: '서울특별시',
        regionSigungu: null,
        coverPhotoUrl: null,
        defaultTerms: {
          format: 'REELS',
          pieces: 1,
          voucherName: '식사권',
          voucherValue: 40000,
          voucherPeople: 2,
          fixedCash: 0,
          viewRatePerThousand: null,
          perViewCap: null,
          usageRights: 'STORE_REPOST_3M',
          countUnit: 'VIEW',
          maxCashBurden: 0,
          settlementMethod: 'NONE',
        },
      });
    });

    it('lists stores in my district first, then my province', async () => {
      const otherProvince = await seedStore({
        regionSido: '부산광역시',
        regionSigungu: '마포구',
        publishedAt: new Date('2026-11-09T00:00:00.000Z'),
      });
      const sameProvince = await seedStore({
        regionSido: '서울특별시',
        regionSigungu: '강남구',
        publishedAt: new Date('2026-11-08T00:00:00.000Z'),
      });
      const sameDistrictOld = await seedStore({
        regionSido: '서울특별시',
        regionSigungu: '마포구',
        publishedAt: new Date('2026-11-01T00:00:00.000Z'),
      });
      const sameDistrictNew = await seedStore({
        regionSido: '서울특별시',
        regionSigungu: '마포구',
        publishedAt: new Date('2026-11-02T00:00:00.000Z'),
      });
      const sameProvinceNoDistrict = await seedStore({
        regionSido: '서울특별시',
        regionSigungu: null,
        publishedAt: new Date('2026-11-07T00:00:00.000Z'),
      });
      await setRole('CREATOR');
      await request(server)
        .put('/creators/me')
        .set(auth)
        .send({
          displayName: '민지',
          regionSido: '서울특별시',
          regionSigungu: '마포구',
        })
        .expect(200);

      const res = await request(server).get('/stores').set(auth).expect(200);
      expect((res.body as { id: string }[]).map((s) => s.id)).toEqual([
        sameDistrictNew,
        sameDistrictOld,
        sameProvince,
        sameProvinceNoDistrict,
        otherProvince,
      ]);
    });

    it('lists by recency only when I have no creator profile', async () => {
      const a = await seedStore({
        publishedAt: new Date('2026-11-01T00:00:00Z'),
      });
      const b = await seedStore({
        regionSido: '부산광역시',
        publishedAt: new Date('2026-11-02T00:00:00Z'),
      });
      const res = await request(server).get('/stores').set(auth).expect(200);
      expect((res.body as { id: string }[]).map((s) => s.id)).toEqual([b, a]);
    });

    it('hides a draft store from other users', async () => {
      const draft = await seedStore({ status: 'DRAFT' });
      const res = await request(server)
        .get(`/stores/${draft}`)
        .set(auth)
        .expect(404);
      expect(codeOf(res)).toBe('NOT_FOUND');
    });

    it('hides my own draft from the public detail', async () => {
      const mine = storeOf(await analyze().expect(200));
      await request(server).get(`/stores/${mine.id}`).set(auth).expect(404);
    });

    it('returns 404 for an unknown or malformed id and a deleted store', async () => {
      await request(server)
        .get(`/stores/${randomUUID()}`)
        .set(auth)
        .expect(404);
      await request(server).get('/stores/not-a-uuid').set(auth).expect(404);
      const gone = await seedStore();
      await prisma.store.update({
        where: { id: gone },
        data: { deletedAt: new Date() },
      });
      await request(server).get(`/stores/${gone}`).set(auth).expect(404);
      const list = await request(server).get('/stores').set(auth).expect(200);
      expect(list.body).toEqual([]);
    });

    it('shows the published detail, including mine', async () => {
      const other = await seedStore({ name: '남의 가게' });
      const res = await request(server)
        .get(`/stores/${other}`)
        .set(auth)
        .expect(200);
      expect(res.body).toMatchObject({
        id: other,
        name: '남의 가게',
        defaultTerms: { format: 'REELS' },
        signatureMenu: null,
        hours: null,
        seats: null,
        bestShootingTime: null,
        intro: null,
        myApplicationStatus: 'NONE',
      });
      const mine = await publishMine();
      const preview = await request(server)
        .get(`/stores/${mine.id}`)
        .set(auth)
        .expect(200);
      expect(preview.body).toMatchObject({
        id: mine.id,
        name: '한그릇 라멘',
        signatureMenu: '돈코츠 라멘 11,000원',
        myApplicationStatus: 'NONE',
      });
    });

    it('does not leak source links or the owner id', async () => {
      const mine = await publishMine();
      const res = await request(server)
        .get(`/stores/${mine.id}`)
        .set(auth)
        .expect(200);
      expect(res.body).not.toHaveProperty('sourceLinks');
      expect(res.body).not.toHaveProperty('ownerId');
      expect(res.body).not.toHaveProperty('status');
    });

    it('shows my application status on the detail', async () => {
      // 지원 기능(6번 작업)이 생기기 전까지는 항상 NONE이다.
      const other = await seedStore();
      const res = await request(server).get(`/stores/${other}`).set(auth);
      expect(
        (res.body as { myApplicationStatus: string }).myApplicationStatus,
      ).toBe('NONE');
    });

    describe('my open offer', () => {
      interface OpenOfferBody {
        myOpenOffer: {
          id: string;
          latestVersion: number;
          myTurn: boolean;
        } | null;
      }
      const openOffer = async (storeId: string) =>
        (
          (
            await request(server)
              .get(`/stores/${storeId}`)
              .set(auth)
              .expect(200)
          ).body as OpenOfferBody
        ).myOpenOffer;
      const seedOffer = async (
        storeId: string,
        over: Partial<{
          status: 'SENT' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';
          turn: 'STORE' | 'CREATOR';
          expiresAt: Date;
          closedAt: Date;
          creatorId: string;
        }> = {},
      ) => {
        await prisma.creatorProfile.upsert({
          where: { userId: USER_A },
          create: {
            userId: USER_A,
            displayName: '하루 한 컵',
            regionSido: '서울특별시',
          },
          update: {},
        });
        return createOffer(prisma, {
          storeId,
          creatorId: over.creatorId ?? USER_A,
          status: over.status ?? 'SENT',
          turn: over.turn ?? 'CREATOR',
          expiresAt:
            over.expiresAt ?? new Date(clock.now().getTime() + 86400000),
          closedAt: over.closedAt,
          voucherName: '식사권',
          voucherValue: 40000,
          voucherPeople: 2,
        });
      };

      it('is null when there is no open offer and tells whose turn it is otherwise', async () => {
        const store = await seedStore();
        expect(await openOffer(store)).toBeNull();
        const offer = await seedOffer(store, { turn: 'CREATOR' });
        expect(await openOffer(store)).toEqual({
          id: offer.id,
          latestVersion: 1,
          myTurn: true,
        });
        await prisma.offer.update({
          where: { id: offer.id },
          data: { turn: 'STORE', latestVersion: 2 },
        });
        expect(await openOffer(store)).toEqual({
          id: offer.id,
          latestVersion: 2,
          myTurn: false,
        });
      });

      it('shows an accepted offer as not my turn and hides ended ones', async () => {
        const store = await seedStore();
        const accepted = await seedOffer(store, { status: 'ACCEPTED' });
        expect(await openOffer(store)).toEqual({
          id: accepted.id,
          latestVersion: 1,
          myTurn: false,
        });
        // 협업이 끝나 닫힌 오퍼는 열린 것이 아니다.
        await prisma.offer.update({
          where: { id: accepted.id },
          data: { closedAt: clock.now() },
        });
        expect(await openOffer(store)).toBeNull();
      });

      it('keeps an offer I just declined as open until the undo time passes, as a proposal would', async () => {
        const store = await seedStore();
        const offer = await seedOffer(store, { status: 'DECLINED' });
        await prisma.offer.update({
          where: { id: offer.id },
          data: { declinedAt: new Date(clock.now().getTime() - 10 * 1000) },
        });
        // 이때 제안하면 409이므로 상세도 열린 오퍼로 보여 준다(내 차례는 아니다).
        expect(await openOffer(store)).toEqual({
          id: offer.id,
          latestVersion: 1,
          myTurn: false,
        });
        clock.set(new Date(clock.now().getTime() + 25 * 1000));
        expect(await openOffer(store)).toBeNull();
      });

      it('hides an offer past its deadline and offers of other stores or people', async () => {
        const store = await seedStore();
        const elsewhere = await seedStore({ name: '다른 가게' });
        await seedOffer(store, {
          expiresAt: new Date(clock.now().getTime() - 1000),
        });
        await seedOffer(elsewhere);
        const stranger = randomUUID();
        await prisma.user.create({ data: { id: stranger, role: 'CREATOR' } });
        await seedOffer(store, { creatorId: stranger });
        expect(await openOffer(store)).toBeNull();
        expect(await openOffer(elsewhere)).not.toBeNull();
      });
    });
  });
});
