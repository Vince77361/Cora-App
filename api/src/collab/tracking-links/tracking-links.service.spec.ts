import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Collaboration, TrackingLink } from '@prisma/client';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeWindowCounterStore } from '../../../test/support/fake-window-counter-store';
import type { PlaceLinksService } from '../../matching/place-links/place-links.service';
import type { OperatorAlertPort } from '../../core/integrations/operator-alert/operator-alert.port';
import type { StoresService } from '../../accounts/stores/stores.service';
import type { CollaborationsRepository } from '../collaborations/collaborations.repository';
import { TrackingLinksRepository } from './tracking-links.repository';
import type { TrackingLinkLookup } from './tracking-links.repository';
import { TrackingLinksService } from './tracking-links.service';

const COLLABORATION = '11111111-1111-4111-8111-111111111111';
const STORE = '22222222-2222-4222-8222-222222222222';
const SUBMITTED = new Date('2026-12-15T03:00:00.000Z');
const ENDS = new Date('2026-12-22T03:00:00.000Z');
const BROWSER =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const VIEW = { method: 'GET', ip: '203.0.113.7', userAgent: BROWSER };

class FakeRepo extends TrackingLinksRepository {
  readonly links: TrackingLink[] = [];
  readonly clicks: {
    trackingLinkId: string;
    day: Date;
    fingerprint: string;
    createdAt: Date;
  }[] = [];
  stage: Collaboration['stage'] = 'COUNTING';
  submittedAt: Date | null = SUBMITTED;
  countingEndsAt: Date | null = ENDS;
  failClickInsert = false;
  // 첫 create를 "code가 겹쳤다"로 만든다.
  collideCodesOnce = 0;

  constructor() {
    super(null as never);
  }

  findByCode(code: string): Promise<TrackingLinkLookup | null> {
    const link = this.links.find((l) => l.code === code);
    if (!link) return Promise.resolve(null);
    return Promise.resolve({
      id: link.id,
      collaborationId: link.collaborationId,
      destinationUrl: link.destinationUrl,
      collaboration: {
        stage: this.stage,
        submittedAt: this.submittedAt,
        countingEndsAt: this.countingEndsAt,
      },
    });
  }

  findByCollaboration(collaborationId: string) {
    return Promise.resolve(
      this.links.find((l) => l.collaborationId === collaborationId) ?? null,
    );
  }

  create(input: {
    collaborationId: string;
    code: string;
    destinationUrl: string;
    createdAt: Date;
  }): Promise<boolean> {
    if (this.collideCodesOnce > 0) {
      this.collideCodesOnce -= 1;
      return Promise.resolve(false);
    }
    if (
      this.links.some(
        (l) =>
          l.collaborationId === input.collaborationId || l.code === input.code,
      )
    ) {
      return Promise.resolve(false);
    }
    this.links.push({ id: `link-${this.links.length + 1}`, ...input });
    return Promise.resolve(true);
  }

  insertClick(input: {
    trackingLinkId: string;
    day: Date;
    fingerprint: string;
    createdAt: Date;
  }): Promise<boolean> {
    if (this.failClickInsert) return Promise.reject(new Error('db down'));
    const dup = this.clicks.some(
      (c) =>
        c.trackingLinkId === input.trackingLinkId &&
        c.day.getTime() === input.day.getTime() &&
        c.fingerprint === input.fingerprint,
    );
    if (dup) return Promise.resolve(false);
    this.clicks.push(input);
    return Promise.resolve(true);
  }

  countClicks(collaborationId: string, until: Date): Promise<number> {
    const ids = this.links
      .filter((l) => l.collaborationId === collaborationId)
      .map((l) => l.id);
    return Promise.resolve(
      this.clicks.filter(
        (c) =>
          ids.includes(c.trackingLinkId) &&
          c.createdAt.getTime() <= until.getTime(),
      ).length,
    );
  }

  deleteClicks(collaborationIds: string[]): Promise<number> {
    const ids = this.links
      .filter((l) => collaborationIds.includes(l.collaborationId))
      .map((l) => l.id);
    const before = this.clicks.length;
    const kept = this.clicks.filter((c) => !ids.includes(c.trackingLinkId));
    this.clicks.length = 0;
    this.clicks.push(...kept);
    return Promise.resolve(before - kept.length);
  }
}

function termsOf(format: string, perViewCap: number | null) {
  return {
    format,
    pieces: 1,
    voucherName: null,
    voucherValue: null,
    voucherPeople: null,
    fixedCash: perViewCap === null ? 10000 : 0,
    viewRatePerThousand: perViewCap === null ? null : 200,
    perViewCap,
    usageRights: 'NONE',
  };
}

describe('TrackingLinksService', () => {
  let repo: FakeRepo;
  let clock: FakeClock;
  let counter: FakeWindowCounterStore;
  let collaboration: Pick<Collaboration, 'id' | 'storeId' | 'terms'> | null;
  let mapContext: { name: string | null; neighborhood: string | null } | null;
  let placeId: string | null;
  let baseUrl: string | undefined;
  let fingerprintKey: string | undefined;
  let alerts: { subject: string; body: string }[];
  let alertFails: boolean;
  let service: TrackingLinksService;

  beforeEach(() => {
    alerts = [];
    alertFails = false;
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    repo = new FakeRepo();
    clock = new FakeClock(new Date('2026-12-16T03:00:00.000Z'));
    counter = new FakeWindowCounterStore();
    collaboration = {
      id: COLLABORATION,
      storeId: STORE,
      terms: termsOf('BLOG', 60000),
    };
    mapContext = { name: '하루 한 컵', neighborhood: '성수동' };
    placeId = null;
    baseUrl = 'https://api.cora.example/';
    fingerprintKey = 'f'.repeat(32);
    const collaborations = {
      findById: () => Promise.resolve(collaboration),
    } as unknown as CollaborationsRepository;
    const stores = {
      getMapSearchContext: () => Promise.resolve(mapContext),
    } as unknown as StoresService;
    const placeLinks = {
      linkedNaverPlaceId: () => Promise.resolve(placeId),
    } as unknown as PlaceLinksService;
    const config = {
      get: (key: string) =>
        key === 'API_PUBLIC_BASE_URL'
          ? baseUrl
          : key === 'TRACKING_FINGERPRINT_KEY'
            ? fingerprintKey
            : undefined,
    } as unknown as ConfigService;
    service = new TrackingLinksService(
      repo,
      collaborations,
      stores,
      placeLinks,
      counter,
      clock,
      config,
      {
        alert: (input: { subject: string; body: string }) => {
          if (alertFails) return Promise.reject(new Error('mail down'));
          alerts.push(input);
          return Promise.resolve();
        },
      } as unknown as OperatorAlertPort,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  describe('issueFor', () => {
    it('makes one link for a blog collaboration with click pay', async () => {
      await service.issueFor(COLLABORATION);
      expect(repo.links).toHaveLength(1);
      expect(repo.links[0].code).toMatch(/^[0-9A-Za-z]{10}$/);
      expect(repo.links[0].createdAt).toEqual(clock.now());
    });

    it('leaves the existing link alone when issued again', async () => {
      await service.issueFor(COLLABORATION);
      const first = { ...repo.links[0] };
      placeId = '1234567';
      await service.issueFor(COLLABORATION);
      expect(repo.links).toHaveLength(1);
      expect(repo.links[0]).toEqual(first);
    });

    it('makes no link for a blog with fixed cash only', async () => {
      collaboration = {
        id: COLLABORATION,
        storeId: STORE,
        terms: termsOf('BLOG', null),
      };
      await service.issueFor(COLLABORATION);
      expect(repo.links).toHaveLength(0);
    });

    it.each(['SHORTS', 'REELS', 'CARD_NEWS', 'TIKTOK_VIDEO'])(
      'makes no link for a %s collaboration',
      async (format) => {
        collaboration = {
          id: COLLABORATION,
          storeId: STORE,
          terms: termsOf(format, 60000),
        };
        await service.issueFor(COLLABORATION);
        expect(repo.links).toHaveLength(0);
      },
    );

    it('makes nothing for a missing collaboration or one without a store', async () => {
      collaboration = null;
      await service.issueFor(COLLABORATION);
      collaboration = {
        id: COLLABORATION,
        storeId: null,
        terms: termsOf('BLOG', 60000),
      };
      await service.issueFor(COLLABORATION);
      mapContext = null;
      collaboration = {
        id: COLLABORATION,
        storeId: STORE,
        terms: termsOf('BLOG', 60000),
      };
      await service.issueFor(COLLABORATION);
      expect(repo.links).toHaveLength(0);
    });

    it('alerts the operator when the collaboration has no store, naming only the collaboration id', async () => {
      collaboration = {
        id: COLLABORATION,
        storeId: null,
        terms: termsOf('BLOG', 60000),
      };
      await service.issueFor(COLLABORATION);
      expect(repo.links).toHaveLength(0);
      expect(alerts).toHaveLength(1);
      expect(alerts[0].body).toContain(COLLABORATION);
    });

    it('alerts the operator when the store cannot be read', async () => {
      mapContext = null;
      await service.issueFor(COLLABORATION);
      expect(repo.links).toHaveLength(0);
      expect(alerts).toHaveLength(1);
    });

    it('does not alert when a link is made or when the collaboration needs none', async () => {
      await service.issueFor(COLLABORATION);
      collaboration = {
        id: COLLABORATION,
        storeId: STORE,
        terms: termsOf('SHORTS', 60000),
      };
      await service.issueFor('33333333-3333-4333-8333-333333333333');
      expect(alerts).toHaveLength(0);
    });

    it('does not fail the caller when the alert itself cannot be sent', async () => {
      mapContext = null;
      alertFails = true;
      await expect(service.issueFor(COLLABORATION)).resolves.toBeUndefined();
    });

    it('sends to the naver place page when the store has a linked place id', async () => {
      placeId = '1234567';
      await service.issueFor(COLLABORATION);
      expect(repo.links[0].destinationUrl).toBe(
        'https://m.place.naver.com/place/1234567',
      );
    });

    it('sends to the naver map search with the store name and area otherwise', async () => {
      await service.issueFor(COLLABORATION);
      expect(repo.links[0].destinationUrl).toBe(
        `https://map.naver.com/p/search/${encodeURIComponent('성수동 하루 한 컵')}`,
      );
    });

    it('does not put a place id that is not plain digits into the address', async () => {
      placeId = '1234/../../evil';
      await service.issueFor(COLLABORATION);
      expect(
        repo.links[0].destinationUrl.startsWith(
          'https://map.naver.com/p/search/',
        ),
      ).toBe(true);
    });

    it('tries another code when the first one collides', async () => {
      repo.collideCodesOnce = 2;
      await service.issueFor(COLLABORATION);
      expect(repo.links).toHaveLength(1);
    });
  });

  describe('urlFor', () => {
    it('is the public base url, /t/ and the code', async () => {
      await service.issueFor(COLLABORATION);
      expect(await service.urlFor(COLLABORATION)).toBe(
        `https://api.cora.example/t/${repo.links[0].code}`,
      );
    });

    it('is null without a link or without a configured public base url', async () => {
      expect(await service.urlFor(COLLABORATION)).toBeNull();
      await service.issueFor(COLLABORATION);
      baseUrl = undefined;
      expect(await service.urlFor(COLLABORATION)).toBeNull();
    });
  });

  describe('trackingCodeFor', () => {
    it('returns the code of the collaboration link, or null without one', async () => {
      expect(await service.trackingCodeFor(COLLABORATION)).toBeNull();
      await service.issueFor(COLLABORATION);
      expect(await service.trackingCodeFor(COLLABORATION)).toBe(
        repo.links[0].code,
      );
    });
  });

  describe('visit', () => {
    let code: string;
    beforeEach(async () => {
      placeId = '1234567';
      await service.issueFor(COLLABORATION);
      code = repo.links[0].code;
    });

    it('answers with the unknown-link result instead of failing when the link lookup breaks, logging only the first 4 characters of the code', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn');
      jest
        .spyOn(repo, 'findByCode')
        .mockRejectedValue(new Error('connection to db-host:5432 refused'));
      await expect(service.visit(code, VIEW)).resolves.toEqual({
        kind: 'UNKNOWN',
      });
      expect(repo.clicks).toHaveLength(0);
      const logged = warn.mock.calls.map((call) => String(call[0])).join('\n');
      expect(logged).toContain(`${code.slice(0, 4)}…`);
      expect(logged).not.toContain(code);
      expect(logged).not.toContain(BROWSER);
      expect(logged).not.toContain(VIEW.ip);
      expect(logged).not.toContain('db-host');
    });

    it('redirects to the destination and counts one click', async () => {
      const result = await service.visit(code, VIEW);
      expect(result).toEqual({
        kind: 'REDIRECT',
        url: 'https://m.place.naver.com/place/1234567',
      });
      expect(repo.clicks).toHaveLength(1);
      expect(repo.clicks[0].day).toEqual(new Date('2026-12-16T00:00:00.000Z'));
    });

    it('counts a device once a day and again the next day', async () => {
      await service.visit(code, VIEW);
      await service.visit(code, VIEW);
      await service.visit(code, VIEW);
      expect(repo.clicks).toHaveLength(1);
      clock.advance(24 * 60 * 60 * 1000);
      await service.visit(code, VIEW);
      expect(repo.clicks).toHaveLength(2);
    });

    it('counts another device the same day', async () => {
      await service.visit(code, VIEW);
      await service.visit(code, { ...VIEW, ip: '203.0.113.8' });
      expect(repo.clicks).toHaveLength(2);
    });

    it('takes the day from the korean calendar', async () => {
      // UTC 15:30은 한국 시간으로 다음 날 00:30이다.
      clock.set(new Date('2026-12-16T15:30:00.000Z'));
      await service.visit(code, VIEW);
      expect(repo.clicks[0].day).toEqual(new Date('2026-12-17T00:00:00.000Z'));
    });

    it('stores a fingerprint that carries neither the ip nor the user agent', async () => {
      await service.visit(code, VIEW);
      const stored = JSON.stringify(repo.clicks);
      expect(stored).not.toContain('203.0.113.7');
      expect(stored).not.toContain('iPhone');
    });

    it('redirects without counting for HEAD, robots and empty user agents', async () => {
      for (const view of [
        { ...VIEW, method: 'HEAD' },
        { ...VIEW, userAgent: 'Googlebot/2.1' },
        { ...VIEW, userAgent: null },
      ]) {
        expect((await service.visit(code, view)).kind).toBe('REDIRECT');
      }
      expect(repo.clicks).toHaveLength(0);
    });

    it('redirects without counting before submission, after the window and in other stages', async () => {
      repo.submittedAt = null;
      repo.countingEndsAt = null;
      expect((await service.visit(code, VIEW)).kind).toBe('REDIRECT');
      repo.submittedAt = SUBMITTED;
      repo.countingEndsAt = ENDS;
      clock.set(ENDS);
      expect((await service.visit(code, VIEW)).kind).toBe('REDIRECT');
      clock.set(new Date('2026-12-16T03:00:00.000Z'));
      for (const stage of ['HALTED', 'REFUNDED', 'SETTLED'] as const) {
        repo.stage = stage;
        expect((await service.visit(code, VIEW)).kind).toBe('REDIRECT');
      }
      expect(repo.clicks).toHaveLength(0);
    });

    it('redirects without counting once an ip passes 60 requests a minute', async () => {
      for (let i = 0; i < 60; i += 1) {
        await service.visit(code, { ...VIEW, userAgent: `${BROWSER} ${i}` });
      }
      expect(repo.clicks).toHaveLength(60);
      const over = await service.visit(code, {
        ...VIEW,
        userAgent: `${BROWSER} over`,
      });
      expect(over.kind).toBe('REDIRECT');
      expect(repo.clicks).toHaveLength(60);
      clock.advance(60_001);
      await service.visit(code, { ...VIEW, userAgent: `${BROWSER} later` });
      expect(repo.clicks).toHaveLength(61);
    });

    it('answers LIMITED without reading the repository past 600 requests a minute from one ip', async () => {
      const find = jest.spyOn(repo, 'findByCode');
      for (let i = 0; i < 600; i += 1) {
        // 로봇·HEAD·모르는 code도 모두 센다.
        await service.visit('Zz9Zz9Zz9Z', VIEW);
      }
      expect(find).toHaveBeenCalledTimes(600);
      find.mockClear();
      expect(await service.visit(code, VIEW)).toEqual({ kind: 'LIMITED' });
      expect(await service.visit('short', VIEW)).toEqual({ kind: 'LIMITED' });
      expect(find).not.toHaveBeenCalled();
      // 다른 IP는 영향이 없고, 1분이 지나면 풀린다.
      expect(
        (await service.visit(code, { ...VIEW, ip: '203.0.113.9' })).kind,
      ).toBe('REDIRECT');
      clock.advance(60_001);
      expect((await service.visit(code, VIEW)).kind).toBe('REDIRECT');
    });

    it('lets requests through when the rate limit store is down for the coarse limit too', async () => {
      counter.fail = true;
      expect((await service.visit(code, VIEW)).kind).toBe('REDIRECT');
      expect(await service.visit('Zz9Zz9Zz9Z', VIEW)).toEqual({
        kind: 'UNKNOWN',
      });
    });

    it('throttles the two kinds of warnings separately', async () => {
      counter.fail = true;
      repo.failClickInsert = true;
      await service.visit(code, VIEW);
      const warns = (Logger.prototype.warn as jest.Mock).mock.calls.flat();
      // 한도 확인 실패(2번 호출: 전체·세기 → 1줄)와 클릭 저장 실패가 서로를 가리지 않는다.
      expect(warns.some((m) => String(m).includes('요청 한도'))).toBe(true);
      expect(
        warns.some((m) => String(m).includes('클릭을 저장하지 못했어요')),
      ).toBe(true);
    });

    it('keeps the rate limit key free of the raw ip', async () => {
      const spy = jest.spyOn(counter, 'tryAcquire');
      await service.visit(code, VIEW);
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
      for (const call of spy.mock.calls) {
        expect(String(call[0])).not.toContain('203.0.113.7');
      }
      // 세는 한도와 전체 한도는 서로 다른 상자다.
      expect(new Set(spy.mock.calls.map((c) => c[0])).size).toBe(2);
    });

    it('still counts when the rate limit store is down, and warns without the ip', async () => {
      counter.fail = true;
      await service.visit(code, VIEW);
      expect(repo.clicks).toHaveLength(1);
      const warned = (Logger.prototype.warn as jest.Mock).mock.calls
        .flat()
        .join(' ');
      expect(warned).not.toContain('203.0.113.7');
    });

    it('still redirects when the click cannot be saved', async () => {
      repo.failClickInsert = true;
      const result = await service.visit(code, VIEW);
      expect(result.kind).toBe('REDIRECT');
      const logged = (Logger.prototype.warn as jest.Mock).mock.calls
        .flat()
        .join(' ');
      expect(logged).toContain(code.slice(0, 4));
      expect(logged).not.toContain(code);
      expect(logged).not.toContain('203.0.113.7');
    });

    it('says unknown for malformed and unknown codes without touching clicks', async () => {
      expect(await service.visit('nope', VIEW)).toEqual({ kind: 'UNKNOWN' });
      expect(await service.visit('Zz9Zz9Zz9Z', VIEW)).toEqual({
        kind: 'UNKNOWN',
      });
      expect(repo.clicks).toHaveLength(0);
    });

    it('refuses to redirect to an address that is not a naver map or place page', async () => {
      repo.links[0].destinationUrl = 'https://evil.example/phish';
      expect(await service.visit(code, VIEW)).toEqual({ kind: 'UNKNOWN' });
    });
  });

  describe('cumulativeClicks and purgeClicksBefore', () => {
    beforeEach(async () => {
      await service.issueFor(COLLABORATION);
    });

    it('counts clicks up to the given time', async () => {
      const code = repo.links[0].code;
      await service.visit(code, VIEW);
      clock.advance(24 * 60 * 60 * 1000);
      await service.visit(code, VIEW);
      expect(
        await service.cumulativeClicks(
          COLLABORATION,
          new Date('2026-12-16T12:00:00.000Z'),
        ),
      ).toBe(1);
      expect(await service.cumulativeClicks(COLLABORATION, clock.now())).toBe(
        2,
      );
    });

    it('is 0 for a collaboration without a link', async () => {
      expect(await service.cumulativeClicks('other', clock.now())).toBe(0);
    });

    it('deletes the clicks of the given collaborations and reports how many', async () => {
      await service.visit(repo.links[0].code, VIEW);
      expect(await service.purgeClicksBefore([COLLABORATION])).toBe(1);
      expect(await service.cumulativeClicks(COLLABORATION, clock.now())).toBe(
        0,
      );
      expect(await service.purgeClicksBefore([])).toBe(0);
    });
  });

  describe('fingerprint key', () => {
    it('falls back to a fixed development key only outside production', async () => {
      fingerprintKey = undefined;
      await service.issueFor(COLLABORATION);
      await service.visit(repo.links[0].code, VIEW);
      expect(repo.clicks).toHaveLength(1);
    });
  });
});
