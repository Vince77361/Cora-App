import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { USER_A } from './support/fake-token-verifier';

const auth = { Authorization: 'Bearer user-a' };
const authB = { Authorization: 'Bearer user-b' };

interface Candidate {
  placeKey: string;
  name: string;
  category: string | null;
  address: string;
  neighborhood: string | null;
  regionSido: string | null;
  regionSigungu: string | null;
  branchLabel: string | null;
}

interface StoreBody {
  id: string;
  status: string;
  name: string | null;
  industry: string;
  address: string | null;
  naverFilledFields: string[];
  coverPhotoUrl: string | null;
  intro: string | null;
  sourceLinks: { kind: string; url: string; summary: string | null }[];
}

// 가짜 장소 검색(PLACE_SEARCH_ADAPTER=fake, setup-env.ts가 고정)을 쓴다. 실제 네이버는 부르지 않는다.
describe('stores naver', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  // 사용자별 분당 한도는 서비스 메모리에 남아 시험끼리 이어지므로, 시험마다 시계를 2분씩 앞으로 보낸다.
  let tick = 0;

  const search = (q: Record<string, string>, headers = auth) =>
    request(server).get('/stores/me/naver-search').set(headers).query(q);
  const fromNaver = (body: Record<string, unknown>, headers = auth) =>
    request(server).post('/stores/me/from-naver').set(headers).send(body);
  const setRole = (role: 'STORE' | 'CREATOR', headers = auth) =>
    request(server).patch('/me/role').set(headers).send({ role }).expect(200);
  const errorOf = (res: request.Response) =>
    (
      res.body as {
        error: { code: string; message: string; details: unknown };
      }
    ).error;
  const candidates = async (
    q: Record<string, string> = { name: '한그릇 라멘' },
  ): Promise<Candidate[]> => (await search(q).expect(200)).body as Candidate[];
  const putTerms = (headers = auth) =>
    request(server)
      .put('/stores/me/default-terms')
      .set(headers)
      .send({ format: 'REELS', reward: { voucher: {} } });

  beforeAll(async () => {
    prisma = new PrismaClient();
    app = await createTestApp();
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    tick += 1;
    clock.set(new Date(Date.UTC(2026, 10, 11, 3, 0, 0) + tick * 120_000));
    await setRole('STORE');
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('rejects requests with no token', async () => {
    await request(server)
      .get('/stores/me/naver-search')
      .query({ name: '한그릇' })
      .expect(401);
    await request(server).post('/stores/me/from-naver').send({}).expect(401);
  });

  describe('GET /stores/me/naver-search', () => {
    it('returns at most five candidates without coordinates, industry or map links', async () => {
      const found = await candidates();
      expect(found.length).toBeGreaterThan(0);
      expect(found.length).toBeLessThanOrEqual(5);
      expect(found[0]).toEqual({
        placeKey: expect.stringMatching(/^[0-9a-f]{32}$/) as string,
        name: '한그릇 라멘 성수점',
        category: '라멘',
        address: '서울특별시 성동구 성수이로 100 (성수동2가)',
        neighborhood: '성수동2가',
        regionSido: '서울특별시',
        regionSigungu: '성동구',
        branchLabel: '성수점',
      });
    });

    it('narrows by area and returns an empty list when nothing matches', async () => {
      const narrowed = await candidates({ name: '한그릇 라멘', area: '합정' });
      expect(narrowed.map((c) => c.branchLabel)).toEqual(['합정점']);
      expect(await candidates({ name: 'none' })).toEqual([]);
    });

    it('rejects an empty or too long name and bad control characters with 400', async () => {
      await search({ name: '' }).expect(400);
      await search({ name: '   ' }).expect(400);
      await search({}).expect(400);
      await search({ name: '가'.repeat(31) }).expect(400);
      await search({ name: '한그릇', area: '가'.repeat(21) }).expect(400);
      await search({ name: '한그릇\n라멘' }).expect(400);
      await search({ name: '한그릇', area: '성수\u0000동' }).expect(400);
    });

    it('rejects non-store roles with 403', async () => {
      await setRole('CREATOR');
      await search({ name: '한그릇' }).expect(403);
    });

    it('turns a naver failure into a generic 500 without leaking the query', async () => {
      const res = await search({ name: 'fail 비밀가게' }).expect(500);
      expect(errorOf(res)).toMatchObject({
        code: 'INTERNAL',
        message: '네이버에 연결하지 못했어요.',
      });
      expect(JSON.stringify(res.body)).not.toContain('비밀가게');
    });

    it('allows ten searches a minute per user and answers the eleventh with 429', async () => {
      for (let i = 0; i < 10; i++) {
        await search({ name: '한그릇' }).expect(200);
      }
      const limited = await search({ name: '한그릇' }).expect(429);
      expect(errorOf(limited).code).toBe('RATE_LIMITED');
      // 다른 사용자는 영향이 없고, 시간이 지나면 다시 된다.
      await setRole('STORE', authB);
      await search({ name: '한그릇' }, authB).expect(200);
      clock.advance(60_000);
      await search({ name: '한그릇' }).expect(200);
    });
  });

  describe('POST /stores/me/from-naver', () => {
    it('creates a draft store with filled fields marked and one NAVER_MAP link', async () => {
      const [first] = await candidates();
      const res = await fromNaver({
        name: '한그릇 라멘',
        placeKey: first.placeKey,
      }).expect(200);
      const store = res.body as StoreBody;
      expect(store).toMatchObject({
        status: 'DRAFT',
        name: '한그릇 라멘 성수점',
        industry: 'FOOD_CAFE',
        address: '서울특별시 성동구 성수이로 100 (성수동2가)',
        naverFilledFields: [
          'name',
          'category',
          'industry',
          'address',
          'region',
        ],
        coverPhotoUrl: null,
        intro: null,
      });
      expect(store.sourceLinks).toEqual([
        expect.objectContaining({
          kind: 'NAVER_MAP',
          summary: '네이버 지도에서 찾음',
        }),
      ]);
      // 좌표와 장소 키는 응답에 없고 DB에만 있다.
      for (const key of ['latitude', 'longitude', 'naverPlaceKey']) {
        expect(store).not.toHaveProperty(key);
      }
      const row = await prisma.store.findFirstOrThrow({
        where: { ownerId: USER_A },
      });
      expect(row.naverPlaceKey).toBe(first.placeKey);
      expect(row.latitude).toBeCloseTo(37.5446, 4);
      // 전화(숫자만)는 DB에만 있고 응답 어디에도 없다.
      expect(row.placePhone).toBe('0212345678');
      expect(store).not.toHaveProperty('placePhone');
      expect(JSON.stringify(res.body)).not.toContain('0212345678');
      const mine = await request(server).get('/stores/me').set(auth);
      expect(JSON.stringify(mine.body)).not.toContain('0212345678');
    });

    it('answers 404 for a placeKey that is not in the search results', async () => {
      const res = await fromNaver({
        name: '한그릇 라멘',
        placeKey: 'f'.repeat(32),
      }).expect(404);
      expect(errorOf(res).message).toBe('가게를 다시 찾아 주세요.');
      expect(await prisma.store.count()).toBe(0);
    });

    it('rejects a malformed placeKey or name with 400', async () => {
      await fromNaver({ name: '한그릇', placeKey: 'abc' }).expect(400);
      await fromNaver({ name: '한그릇', placeKey: 'F'.repeat(32) }).expect(400);
      await fromNaver({ name: '', placeKey: 'a'.repeat(32) }).expect(400);
      await fromNaver({ placeKey: 'a'.repeat(32) }).expect(400);
    });

    it('rejects non-store roles with 403', async () => {
      await setRole('CREATOR');
      await fromNaver({ name: '한그릇', placeKey: 'a'.repeat(32) }).expect(403);
    });

    it('refuses to overwrite an already published store', async () => {
      const [first] = await candidates();
      await fromNaver({ name: '한그릇 라멘', placeKey: first.placeKey }).expect(
        200,
      );
      await putTerms().expect(200);
      await request(server)
        .post('/stores/me/publish')
        .set(auth)
        .send()
        .expect(200);
      const res = await fromNaver({
        name: '한그릇 라멘',
        placeKey: first.placeKey,
      }).expect(409);
      expect(errorOf(res).message).toBe(
        '이미 공개한 가게는 다시 만들 수 없어요.',
      );
    });

    it('answers 409 PLACE_TAKEN when another account already published the same place', async () => {
      const [first] = await candidates();
      // 두 번째 계정이 먼저 같은 가게를 만들어 공개한다.
      await setRole('STORE', authB);
      await fromNaver(
        { name: '한그릇 라멘', placeKey: first.placeKey },
        authB,
      ).expect(200);
      await putTerms(authB).expect(200);
      await request(server)
        .post('/stores/me/publish')
        .set(authB)
        .send()
        .expect(200);

      const res = await fromNaver({
        name: '한그릇 라멘',
        placeKey: first.placeKey,
      }).expect(409);
      expect(errorOf(res)).toMatchObject({
        code: 'CONFLICT',
        message: '이미 Cora에 등록된 가게예요.',
        details: { reason: 'PLACE_TAKEN' },
      });
    });

    it('lets two accounts hold the same place as drafts and blocks the later publish', async () => {
      const [first] = await candidates();
      await fromNaver({ name: '한그릇 라멘', placeKey: first.placeKey }).expect(
        200,
      );
      await setRole('STORE', authB);
      await fromNaver(
        { name: '한그릇 라멘', placeKey: first.placeKey },
        authB,
      ).expect(200);
      await putTerms().expect(200);
      await putTerms(authB).expect(200);

      await request(server)
        .post('/stores/me/publish')
        .set(authB)
        .send()
        .expect(200);
      const res = await request(server)
        .post('/stores/me/publish')
        .set(auth)
        .send()
        .expect(409);
      expect(errorOf(res).details).toEqual({ reason: 'PLACE_TAKEN' });
      const mine = (
        await request(server).get('/stores/me').set(auth).expect(200)
      ).body as StoreBody;
      expect(mine.status).toBe('DRAFT');
    });
  });

  describe('editing a store made from naver', () => {
    it('drops the markers of edited fields and the coordinates when the address changes', async () => {
      const [first] = await candidates();
      await fromNaver({ name: '한그릇 라멘', placeKey: first.placeKey }).expect(
        200,
      );
      const res = await request(server)
        .patch('/stores/me')
        .set(auth)
        .send({ name: '새 이름', address: '서울 마포구 양화로 1' })
        .expect(200);
      const store = res.body as StoreBody;
      expect(store.address).toBe('서울 마포구 양화로 1');
      expect(store.naverFilledFields).toEqual([
        'category',
        'industry',
        'region',
      ]);
      const row = await prisma.store.findFirstOrThrow({
        where: { ownerId: USER_A },
      });
      expect(row.latitude).toBeNull();
      expect(row.longitude).toBeNull();
      expect(row.placePhone).toBeNull();
      await request(server)
        .patch('/stores/me')
        .set(auth)
        .send({ address: '가'.repeat(101) })
        .expect(400);
    });

    it('clears the address, coordinates and its marker when the address is sent blank', async () => {
      const [first] = await candidates();
      await fromNaver({ name: '한그릇 라멘', placeKey: first.placeKey }).expect(
        200,
      );
      const res = await request(server)
        .patch('/stores/me')
        .set(auth)
        .send({ address: '' })
        .expect(200);
      const store = res.body as StoreBody;
      expect(store.address).toBeNull();
      expect(store.naverFilledFields).not.toContain('address');
      const row = await prisma.store.findFirstOrThrow({
        where: { ownerId: USER_A },
      });
      expect(row.address).toBeNull();
      expect(row.latitude).toBeNull();
      expect(row.longitude).toBeNull();
      expect(row.placePhone).toBeNull();
    });

    it('clears naver data when the store is re-created from links', async () => {
      const [first] = await candidates();
      await fromNaver({ name: '한그릇 라멘', placeKey: first.placeKey }).expect(
        200,
      );
      const res = await request(server)
        .post('/stores/me/analyze')
        .set(auth)
        .send({
          links: [
            { kind: 'INSTAGRAM', url: 'https://www.instagram.com/hangeureut' },
          ],
        })
        .expect(200);
      const store = (res.body as { store: StoreBody }).store;
      expect(store.address).toBeNull();
      expect(store.naverFilledFields).toEqual([]);
      const row = await prisma.store.findFirstOrThrow({
        where: { ownerId: USER_A },
      });
      expect(row.naverPlaceKey).toBeNull();
      expect(row.latitude).toBeNull();
      expect(row.placePhone).toBeNull();
    });
  });

  describe('GET /stores/me/branches', () => {
    it('finds branches through the place search', async () => {
      const res = await request(server)
        .get('/stores/me/branches')
        .set(auth)
        .query({ name: '한그릇 라멘' })
        .expect(200);
      expect((res.body as { label: string }[]).map((b) => b.label)).toEqual([
        '성수점',
        '합정점',
      ]);
    });

    it('returns an empty list when the search fails', async () => {
      const res = await request(server)
        .get('/stores/me/branches')
        .set(auth)
        .query({ name: 'fail' })
        .expect(200);
      expect(res.body).toEqual([]);
    });
  });
});
