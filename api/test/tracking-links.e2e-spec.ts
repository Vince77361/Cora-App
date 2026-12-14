import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import {
  CollaborationStage,
  ContentFormat,
  PrismaClient,
} from '@prisma/client';
import request from 'supertest';
import { Clock } from '../src/core/common/clock';
import { TrackingLinksService } from '../src/collab/tracking-links';
import { WindowCounterStore } from '../src/core/redis/window-counter-store';
import { createTestApp, httpOf } from './helpers/create-test-app';
import { truncateTestDb } from './helpers/truncate-test-db';
import { FakeClock } from './support/fake-clock';
import { FakeWindowCounterStore } from './support/fake-window-counter-store';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
// 한국 시간 낮 12시.
const T0 = new Date('2026-12-15T03:00:00.000Z');
const REGION = { regionSido: '서울특별시', regionSigungu: '성동구' };
const BROWSER =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const IP = '203.0.113.7';

jest.setTimeout(30000);

describe('tracking links', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let server: ReturnType<typeof httpOf>;
  let clock: FakeClock;
  let service: TrackingLinksService;
  let counter: FakeWindowCounterStore;

  // 블로그 협업을 DB에 바로 만든다. 기본은 제출해서 측정 기간(7일)을 세는 COUNTING 상태다.
  async function seed(
    over: {
      format?: ContentFormat;
      perViewCap?: number | null;
      stage?: CollaborationStage;
      submitted?: boolean;
      placeId?: string;
    } = {},
  ) {
    const ownerId = randomUUID();
    const creatorId = randomUUID();
    await prisma.user.create({ data: { id: ownerId, role: 'STORE' } });
    await prisma.user.create({ data: { id: creatorId, role: 'CREATOR' } });
    const store = await prisma.store.create({
      data: {
        ownerId,
        status: 'PUBLISHED',
        onboardingStep: 'DONE',
        name: '하루 한 컵',
        neighborhood: '성수동',
        ...REGION,
        defaultFormat: 'REELS',
        publishedAt: T0,
      },
    });
    if (over.placeId) {
      await prisma.storePlaceLink.create({
        data: {
          storeId: store.id,
          source: 'NAVER_PLACE',
          externalId: over.placeId,
          method: 'OWNER_LINK',
          status: 'LINKED',
        },
      });
    }
    const perViewCap = over.perViewCap === undefined ? 60000 : over.perViewCap;
    const submitted = over.submitted ?? true;
    const collaboration = await prisma.collaboration.create({
      data: {
        kind: 'STORE_OFFER',
        stage: over.stage ?? (submitted ? 'COUNTING' : 'FUNDED'),
        commissionerId: ownerId,
        creatorId,
        storeId: store.id,
        terms: {
          format: over.format ?? 'BLOG',
          pieces: 1,
          voucherName: null,
          voucherValue: null,
          voucherPeople: null,
          fixedCash: perViewCap === null ? 10000 : 0,
          viewRatePerThousand: perViewCap === null ? null : 200,
          perViewCap,
          usageRights: 'NONE',
        },
        settlementMethod: perViewCap === null ? 'FIXED' : 'PER_VIEW',
        fundedAt: T0,
        ...(submitted
          ? {
              submittedAt: T0,
              submittedUrl: 'https://blog.naver.com/haru_blog/223000000001',
              countingEndsAt: new Date(T0.getTime() + 7 * DAY),
            }
          : {}),
      },
    });
    return { collaborationId: collaboration.id, storeId: store.id };
  }

  async function seedWithLink(over: Parameters<typeof seed>[0] = {}) {
    const s = await seed(over);
    await service.issueFor(s.collaborationId);
    const link = await prisma.trackingLink.findUniqueOrThrow({
      where: { collaborationId: s.collaborationId },
    });
    return { ...s, code: link.code, destination: link.destinationUrl };
  }

  const open = (
    code: string,
    over: { ip?: string; ua?: string | null; method?: 'get' | 'head' } = {},
  ) => {
    const req = request(server)[over.method ?? 'get'](`/t/${code}`);
    req.set('X-Forwarded-For', over.ip ?? IP);
    if (over.ua !== null) req.set('User-Agent', over.ua ?? BROWSER);
    return req;
  };
  const clickCount = () => prisma.trackingClick.count();

  beforeAll(async () => {
    prisma = new PrismaClient();
    // 프록시 한 겹을 믿어 X-Forwarded-For로 IP를 바꿔 가며 시험한다.
    app = await createTestApp([], { env: { TRUST_PROXY_HOPS: 1 } });
    server = httpOf(app);
    clock = app.get<FakeClock>(Clock);
    service = app.get(TrackingLinksService);
    counter = app.get<FakeWindowCounterStore>(WindowCounterStore);
  });
  beforeEach(async () => {
    await truncateTestDb(prisma);
    clock.set(T0);
    counter.fail = false;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('issuing', () => {
    it('makes one link for a funded blog collaboration with click pay, and keeps it when asked again', async () => {
      const s = await seed({ submitted: false });
      await service.issueFor(s.collaborationId);
      await service.issueFor(s.collaborationId);

      const links = await prisma.trackingLink.findMany();
      expect(links).toHaveLength(1);
      expect(links[0].code).toMatch(/^[0-9A-Za-z]{10}$/);
      expect(links[0].collaborationId).toBe(s.collaborationId);
      expect(links[0].createdAt).toEqual(T0);
    });

    it('makes no link for a blog with fixed cash only or for a shorts collaboration', async () => {
      const fixed = await seed({ perViewCap: null, submitted: false });
      const shorts = await seed({ format: 'SHORTS', submitted: false });
      await service.issueFor(fixed.collaborationId);
      await service.issueFor(shorts.collaborationId);
      expect(await prisma.trackingLink.count()).toBe(0);
    });

    it('sends to the naver place page when the store has a linked place', async () => {
      const s = await seedWithLink({ placeId: '1234567890' });
      expect(s.destination).toBe('https://m.place.naver.com/place/1234567890');
    });

    it('sends to the naver map search with the store name and area when it has none', async () => {
      const s = await seedWithLink();
      expect(s.destination).toBe(
        `https://map.naver.com/p/search/${encodeURIComponent('성수동 하루 한 컵')}`,
      );
    });

    it('keeps the destination fixed when the store changes later', async () => {
      const s = await seedWithLink();
      await prisma.store.update({
        where: { id: s.storeId },
        data: { name: '이름이 바뀐 가게' },
      });
      await service.issueFor(s.collaborationId);
      const link = await prisma.trackingLink.findUniqueOrThrow({
        where: { collaborationId: s.collaborationId },
      });
      expect(link.destinationUrl).toBe(s.destination);
    });

    it('gives the creator an address under the public base url, and none without one', async () => {
      const s = await seedWithLink();
      // 시험 환경에는 공개 주소 키가 없다.
      expect(await service.urlFor(s.collaborationId)).toBeNull();
      expect(await service.trackingCodeFor(s.collaborationId)).toBe(s.code);
    });
  });

  describe('GET /t/:code', () => {
    it('redirects with 302 to the fixed destination and counts one click', async () => {
      const s = await seedWithLink({ placeId: '1234567890' });
      const res = await open(s.code).expect(302);
      expect(res.headers.location).toBe(
        'https://m.place.naver.com/place/1234567890',
      );
      expect(res.headers['cache-control']).toBe('no-store');
      expect(await clickCount()).toBe(1);
    });

    it('does not take the destination from the request', async () => {
      const s = await seedWithLink();
      const res = await request(server)
        .get(
          `/t/${s.code}?url=https://evil.example&redirect=https://evil.example`,
        )
        .set('X-Forwarded-For', IP)
        .set('User-Agent', BROWSER)
        .expect(302);
      expect(res.headers.location).toBe(s.destination);
    });

    it('counts the same device once a day, and once more the next day', async () => {
      const s = await seedWithLink();
      await open(s.code).expect(302);
      await open(s.code).expect(302);
      await open(s.code).expect(302);
      expect(await clickCount()).toBe(1);

      clock.set(new Date(T0.getTime() + DAY));
      await open(s.code).expect(302);
      expect(await clickCount()).toBe(2);
      expect(
        await service.cumulativeClicks(s.collaborationId, clock.now()),
      ).toBe(2);
      // 첫날 끝까지 센 값은 하루치다.
      expect(
        await service.cumulativeClicks(
          s.collaborationId,
          new Date(T0.getTime() + HOUR),
        ),
      ).toBe(1);
    });

    it('counts another device on the same day', async () => {
      const s = await seedWithLink();
      await open(s.code).expect(302);
      await open(s.code, { ip: '203.0.113.8' }).expect(302);
      await open(s.code, { ua: `${BROWSER} Other` }).expect(302);
      expect(await clickCount()).toBe(3);
    });

    it('stores a fingerprint only: no ip or user agent anywhere in the click rows', async () => {
      const s = await seedWithLink();
      await open(s.code).expect(302);
      const rows = await prisma.trackingClick.findMany();
      expect(rows[0].fingerprint).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(rows)).not.toContain(IP);
      expect(JSON.stringify(rows)).not.toContain('iPhone');
      expect(rows[0].day).toEqual(new Date('2026-12-15T00:00:00.000Z'));
    });

    it('sends robots, previews and requests without a user agent to the store without counting', async () => {
      const s = await seedWithLink();
      for (const ua of [
        'Googlebot/2.1 (+http://www.google.com/bot.html)',
        'Mozilla/5.0 (compatible; Yeti/1.1; +http://naver.me/spd)',
        'kakaotalk-scrap/1.0 (+https://devtalk.kakao.com/)',
        'facebookexternalhit/1.1',
        null,
      ]) {
        const res = await open(s.code, { ua }).expect(302);
        expect(res.headers.location).toBe(s.destination);
      }
      expect(await clickCount()).toBe(0);
    });

    it('sends HEAD to the store without counting', async () => {
      const s = await seedWithLink();
      const res = await open(s.code, { method: 'head' }).expect(302);
      expect(res.headers.location).toBe(s.destination);
      expect(await clickCount()).toBe(0);
    });

    it('answers 200 with a short notice for an unknown or malformed code and leaves the clicks as they are', async () => {
      const s = await seedWithLink();
      await open(s.code).expect(302);
      for (const code of ['Zz9Zz9Zz9Z', 'short', 'a'.repeat(50)]) {
        const res = await open(code).expect(200);
        expect(res.headers['content-type']).toMatch(/text\/html/);
        expect(res.text).toContain('링크를 찾지 못했어요.');
      }
      expect(await clickCount()).toBe(1);
    });

    it('answers the same notice for a deleted collaboration', async () => {
      const s = await seedWithLink();
      await prisma.collaboration.update({
        where: { id: s.collaborationId },
        data: { deletedAt: T0 },
      });
      const res = await open(s.code).expect(200);
      expect(res.text).toContain('링크를 찾지 못했어요.');
      expect(await clickCount()).toBe(0);
    });

    it('sends to the store without counting before the post is submitted', async () => {
      const s = await seedWithLink({ submitted: false });
      const res = await open(s.code).expect(302);
      expect(res.headers.location).toBe(s.destination);
      expect(await clickCount()).toBe(0);
    });

    it('counts up to the end of the counting window and not after it', async () => {
      const s = await seedWithLink();
      clock.set(new Date(T0.getTime() + 7 * DAY - 1));
      await open(s.code).expect(302);
      expect(await clickCount()).toBe(1);
      clock.set(new Date(T0.getTime() + 7 * DAY));
      await open(s.code, { ip: '203.0.113.9' }).expect(302);
      expect(await clickCount()).toBe(1);
    });

    it.each(['HALTED', 'REFUNDED', 'SETTLED'] as const)(
      'sends to the store without counting when the collaboration is %s',
      async (stage) => {
        const s = await seedWithLink();
        await prisma.collaboration.update({
          where: { id: s.collaborationId },
          data: { stage },
        });
        await open(s.code).expect(302);
        expect(await clickCount()).toBe(0);
      },
    );

    it('stops counting for an ip past 60 requests a minute but keeps sending readers to the store', async () => {
      const s = await seedWithLink();
      // 요청 수 제한 저장소는 시험끼리 이어지므로 이 시험만 쓰는 IP를 쓴다.
      const busy = '198.51.100.60';
      for (let i = 0; i < 60; i += 1) {
        await open(s.code, { ip: busy, ua: `${BROWSER} ${i}` }).expect(302);
      }
      expect(await clickCount()).toBe(60);
      const over = await open(s.code, {
        ip: busy,
        ua: `${BROWSER} over`,
      }).expect(302);
      expect(over.headers.location).toBe(s.destination);
      expect(await clickCount()).toBe(60);
      // 다른 IP는 그대로 센다.
      await open(s.code, { ip: '198.51.100.61' }).expect(302);
      expect(await clickCount()).toBe(61);
    });

    it('answers 429 past 600 requests a minute from one ip without reading the database', async () => {
      const s = await seedWithLink();
      // 모양이 틀린 code는 DB를 읽지 않아 빠르다. 요청 수 제한은 그 앞에서 센다.
      const flood = '198.51.100.99';
      for (let i = 0; i < 600; i += 1) {
        await open('short', { ip: flood }).expect(200);
      }
      const limited = await open(s.code, { ip: flood }).expect(429);
      expect(limited.headers['retry-after']).toBe('60');
      expect(limited.headers.location).toBeUndefined();
      expect(await clickCount()).toBe(0);
      // 다른 IP의 독자는 늘 가게로 간다.
      await open(s.code, { ip: '198.51.100.98' }).expect(302);
    });

    it('does not need a login', async () => {
      const s = await seedWithLink();
      await request(server)
        .get(`/t/${s.code}`)
        .set('User-Agent', BROWSER)
        .expect(302);
    });
  });

  describe('purging', () => {
    it('removes the click rows of the given collaborations only', async () => {
      const a = await seedWithLink();
      const b = await seedWithLink();
      await open(a.code).expect(302);
      await open(b.code).expect(302);

      expect(await service.purgeClicksBefore([a.collaborationId])).toBe(1);
      expect(await clickCount()).toBe(1);
      expect(
        await service.cumulativeClicks(a.collaborationId, clock.now()),
      ).toBe(0);
      expect(
        await service.cumulativeClicks(b.collaborationId, clock.now()),
      ).toBe(1);
      expect(await service.purgeClicksBefore([])).toBe(0);
    });
  });
});
