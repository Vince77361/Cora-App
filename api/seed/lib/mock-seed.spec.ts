import {
  balances,
  assertBalanced,
} from '../../src/money/ledger/ledger-postings';
import { SIDO_LIST } from '../../src/core/common/regions';
import { endKind, proposalGroup } from '../../src/collab/offers/proposal-rules';
import { readTerms } from '../../src/accounts/stores/reward-terms';
import { FakeClock } from '../../test/support/fake-clock';
import { FakeStoragePort } from '../../test/support/fake-storage.port';
import { DEV_ACCOUNTS } from './dev-accounts';
import { runMockSeed } from './mock-seed';
import {
  MockApplicationData,
  MockCreatorProfileData,
  MockFeaturedPostData,
  MockOfferData,
  MockSeedDb,
  MockSeriesData,
  MockSourceLinkData,
  MockStoreData,
  MockStoreFlowInput,
  MockCollaborationData,
  MockPendingDeliveryData,
  PrismaMockSeedDb,
} from './mock-seed-db';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-11-12T05:00:00.000Z');
const STORE_ID = 'store-1';

// 손으로 쓴 가짜. 목업이 아닌 계정의 행(other*)을 미리 넣어 두고 시드가 건드리는지 본다.
class FakeMockSeedDb implements MockSeedDb {
  readonly profiles = new Map<string, MockCreatorProfileData>();
  stores = new Map<string, MockStoreData>();
  links: MockSourceLinkData[] = [];
  applications: (MockApplicationData & { storeId: string })[] = [];
  offers: (MockOfferData & { storeId: string })[] = [];
  collaborations: (MockCollaborationData & { storeId: string })[] = [];
  pendingDeliveries: (MockPendingDeliveryData & { storeId: string })[] = [];
  series: MockSeriesData[] = [];
  readonly featuredPosts = new Map<string, MockFeaturedPostData[]>();
  // 실제 Prisma 구현의 지우는 순서를 따로 시험하려고 시드가 넘긴 입력을 기억해 둔다.
  lastFlowInput: MockStoreFlowInput | null = null;

  replaceFeaturedPosts(
    userId: string,
    posts: MockFeaturedPostData[],
  ): Promise<void> {
    this.featuredPosts.set(userId, posts);
    return Promise.resolve();
  }

  upsertCreatorProfile(
    userId: string,
    data: MockCreatorProfileData,
  ): Promise<void> {
    this.profiles.set(userId, data);
    return Promise.resolve();
  }

  upsertStore(
    ownerId: string,
    data: MockStoreData,
    links: MockSourceLinkData[],
  ): Promise<{ storeId: string }> {
    this.stores.set(ownerId, data);
    this.links = links;
    return Promise.resolve({ storeId: STORE_ID });
  }

  resetStoreFlow(input: MockStoreFlowInput): Promise<void> {
    this.lastFlowInput = input;
    const inScope = (r: { storeId: string; creatorId: string }) =>
      r.storeId === input.storeId || input.mockCreatorIds.includes(r.creatorId);
    this.applications = this.applications.filter((r) => !inScope(r));
    const goneOfferKeys = new Set(
      this.offers.filter(inScope).map((o) => o.key),
    );
    this.offers = this.offers.filter((r) => !inScope(r));
    // 지우는 오퍼에 붙은 협업만 함께 지운다.
    this.collaborations = this.collaborations.filter(
      (c) => !goneOfferKeys.has(c.offerKey),
    );
    this.pendingDeliveries = this.pendingDeliveries.filter(
      (c) => !goneOfferKeys.has(c.offerKey),
    );
    this.series = this.series.filter(
      (r) => !input.mockCreatorIds.includes(r.creatorId),
    );
    for (const a of input.applications) {
      this.applications.push({ ...a, storeId: input.storeId });
    }
    for (const o of input.offers) {
      this.offers.push({ ...o, storeId: input.storeId });
    }
    this.collaborations.push({
      ...input.collaboration,
      storeId: input.storeId,
    });
    for (const p of input.pendingDeliveries) {
      this.pendingDeliveries.push({ ...p, storeId: input.storeId });
    }
    this.series.push(...input.series);
    return Promise.resolve();
  }
}

const accountIds = new Map(
  DEV_ACCOUNTS.map((a, i) => [
    a.phone,
    `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  ]),
);
const idOf = (phone: string) => accountIds.get(phone) as string;

function setup() {
  const db = new FakeMockSeedDb();
  const storage = new FakeStoragePort();
  const lines: string[] = [];
  const run = () =>
    runMockSeed(
      { db, storage, clock: new FakeClock(NOW), log: (l) => lines.push(l) },
      accountIds,
    );
  return { db, storage, lines, run };
}

describe('runMockSeed', () => {
  it('gives the three creators with photos 2, 3 and 4 featured posts in the creator folder', async () => {
    const { db, storage, run } = setup();

    await run();

    const lengths = [...db.featuredPosts.entries()].map(([id, posts]) => [
      id,
      posts.length,
    ]);
    expect(lengths).toEqual([
      [idOf('010-0000-0003'), 2],
      [idOf('010-0000-0004'), 3],
      [idOf('010-0000-0007'), 4],
    ]);
    const seoyun = db.featuredPosts.get(idOf('010-0000-0003')) ?? [];
    expect(seoyun[0].caption).toBe('출근 전 30초, 오늘의 손목 루틴');
    for (const posts of db.featuredPosts.values()) {
      for (const post of posts) {
        expect(post.caption.length).toBeLessThanOrEqual(40);
        expect(storage.uploaded.map((u) => u.path)).toContain(post.mediaPath);
      }
    }
    expect(seoyun[0].mediaPath).toBe(
      `featured-posts/${idOf('010-0000-0003')}/seed-1.jpg`,
    );
  });

  it('writes the five creator profiles from the canvas values', async () => {
    const { db, run } = setup();

    await run();

    expect(db.profiles.size).toBe(5);
    expect(db.profiles.get(idOf('010-0000-0003'))).toMatchObject({
      displayName: '서윤의 작은 취향',
      contentFocus: null,
      instagramHandle: 'seoyun.objects',
    });
    expect(db.profiles.get(idOf('010-0000-0004'))).toMatchObject({
      displayName: '하루 한 컵',
      contentFocus: '리빙 릴스',
      instagramHandle: 'onecup.day',
    });
    expect(db.profiles.get(idOf('010-0000-0005'))).toMatchObject({
      displayName: '성수 한 끼',
      contentFocus: '맛집 릴스',
      photoPath: null,
    });
    expect(db.profiles.get(idOf('010-0000-0006'))).toMatchObject({
      displayName: '면치기 일기',
      contentFocus: '라멘 리뷰',
      photoPath: null,
    });
    expect(db.profiles.get(idOf('010-0000-0007'))).toMatchObject({
      displayName: '민의 옷장 기록',
      contentFocus: null,
    });
    for (const p of db.profiles.values()) {
      expect(p.regionSido).toBe(SIDO_LIST[0]);
      expect(p.regionSigungu).toBeNull();
    }
  });

  it('uploads photos under creators/<id> and stores/<id> and stores those paths', async () => {
    const { db, storage, run } = setup();

    await run();

    const seoyun = idOf('010-0000-0003');
    const owner = idOf('010-0000-0001');
    expect(db.profiles.get(seoyun)?.photoPath).toBe(
      `creators/${seoyun}/seed-profile.jpg`,
    );
    expect(db.stores.get(owner)?.coverPhotoPath).toBe(
      `stores/${owner}/seed-cover.png`,
    );
    // 사진이 있는 크리에이터 3명 + 가게 사진 1장(대표 게시물 사진은 따로 본다).
    expect(
      storage.uploaded
        .map((u) => u.path)
        .filter((path) => !path.startsWith('featured-posts/'))
        .sort(),
    ).toEqual(
      [
        `creators/${idOf('010-0000-0003')}/seed-profile.jpg`,
        `creators/${idOf('010-0000-0004')}/seed-profile.png`,
        `creators/${idOf('010-0000-0007')}/seed-profile.jpg`,
        `stores/${owner}/seed-cover.png`,
      ].sort(),
    );
    expect(storage.uploaded.every((u) => u.bytes.length > 0)).toBe(true);
  });

  it('seeds the sample store with the new recruit terms and a slug', async () => {
    const { db, run } = setup();

    await run();

    expect(db.stores.get(idOf('010-0000-0001'))).toMatchObject({
      name: '한그릇 라멘',
      category: '라멘집',
      neighborhood: '성수동',
      regionSido: '서울특별시',
      regionSigungu: '성동구',
      signatureMenu: '돈코츠 라멘 11,000원',
      slug: 'hangeureut-ramen',
      tags: ['진한국물', '바좌석', '조용한오후'],
      customerPhrases: ['국물이 진해요', '혼밥하기 좋아요'],
      recruitLine: '첫 숟가락 릴스',
      defaultFormat: 'REELS',
      defaultVoucherName: '식사권',
      defaultVoucherValue: 40000,
      defaultVoucherPeople: 2,
      defaultFixedCash: 0,
      defaultViewRatePerThousand: 2000,
      defaultPerViewCap: 60000,
      defaultUsageRights: 'STORE_REPOST_3M',
      trialPostCount: 9,
      trialSnoozedUntil: null,
      trialHintSeenAt: null,
      publishedAt: NOW,
    });
    expect(db.links.map((l) => [l.kind, l.summary])).toEqual([
      ['NAVER_MAP', '사진 12장, 메뉴 8개 찾음'],
      ['CATCHTABLE', '영업시간 찾음'],
      ['INSTAGRAM', null],
    ]);
    expect(db.links[0].url.startsWith('https://naver.me/')).toBe(true);
    expect(db.links[2].url.startsWith('https://www.instagram.com/')).toBe(true);
  });

  it('ends the trial contract 28 days after the seed day in Korean time', async () => {
    const { db, run } = setup();

    await run();

    // 2026-11-12 14:00 KST + 28일 = 12월 10일.
    expect(db.stores.get(idOf('010-0000-0001'))?.trialEndsOn).toEqual(
      new Date('2026-12-10T00:00:00.000Z'),
    );
  });

  it('seeds five applicants of whom three have a pitch', async () => {
    const { db, run } = setup();

    await run();

    expect(db.applications).toHaveLength(5);
    expect(
      db.applications.map((a) => [a.creatorId, a.createdAt.getTime()]),
    ).toEqual([
      [idOf('010-0000-0004'), NOW.getTime()],
      [idOf('010-0000-0005'), NOW.getTime() - DAY_MS],
      [idOf('010-0000-0006'), NOW.getTime() - 2 * DAY_MS],
      [idOf('010-0000-0007'), NOW.getTime() - 3 * DAY_MS],
      [idOf('010-0000-0003'), NOW.getTime() - 4 * DAY_MS],
    ]);
    // 캔버스 G2의 세 문장.
    expect(
      db.applications
        .filter((a) => a.pitch !== null)
        .map((a) => [a.creatorId, a.pitch]),
    ).toEqual([
      [idOf('010-0000-0004'), '김 오르는 첫 숟가락을 슬로모션으로 찍을게요'],
      [idOf('010-0000-0007'), '출근 전 라멘 한 그릇, 손만 나오게 찍을게요'],
      [idOf('010-0000-0003'), '바 좌석 18석의 조용한 오후를 담을게요'],
    ]);
  });

  it('seeds one proposal waiting for the owner and two waiting for creators', async () => {
    const { db, run } = setup();

    await run();

    // 제안함의 묶음은 서버가 쓰는 규칙 그대로 본다(사장님 쪽).
    const group = (o: MockOfferData) =>
      proposalGroup({ ...o, paymentDueAt: null }, 'STORE', NOW);
    const waitingForOwner = db.offers.filter((o) => group(o) === 'MY_TURN');
    expect(waitingForOwner).toHaveLength(1);
    expect(waitingForOwner[0]).toMatchObject({
      creatorId: idOf('010-0000-0004'),
      turn: 'STORE',
      status: 'SENT',
    });
    // 역제안: 판본 2는 크리에이터가 쓴 카드뉴스 1편이다.
    expect(waitingForOwner[0].versions.map((v) => v.number)).toEqual([1, 2]);
    expect(waitingForOwner[0].versions[1]).toMatchObject({
      authorParty: 'CREATOR',
      format: 'CARD_NEWS',
      pieces: 1,
      fixedCash: 30000,
      principles: ['#얼굴출연없음'],
      series: { name: '동네 점심 지도', format: 'CARD_NEWS' },
    });
    const waitingForCreators = db.offers.filter((o) => group(o) === 'WAITING');
    expect(waitingForCreators.map((o) => o.creatorId).sort()).toEqual(
      [idOf('010-0000-0003'), idOf('010-0000-0007')].sort(),
    );
    expect(waitingForCreators.every((o) => o.turn === 'CREATOR')).toBe(true);
  });

  it('seeds four ended proposals, three agreed and one ended for schedule', async () => {
    const { db, run } = setup();

    await run();

    const ended = db.offers.filter(
      (o) =>
        proposalGroup({ ...o, paymentDueAt: null }, 'STORE', NOW) === 'ENDED',
    );
    // 합의 완료 셋: 정산이 끝난 협업의 오퍼, 납품 확인을 기다리는 협업 둘의 오퍼.
    expect(ended).toHaveLength(4);
    expect(
      ended
        .map((o) => [endKind({ ...o, paymentDueAt: null }, NOW), o.endReason])
        .sort(),
    ).toEqual([
      ['AGREED', null],
      ['AGREED', null],
      ['AGREED', null],
      ['ENDED', 'SCHEDULE'],
    ]);
    // 거절한 제안은 30초 되돌리기 시간이 지나 사장님에게 이미 거절로 보인다.
    const declined = ended.find((o) => o.status === 'DECLINED');
    expect(
      NOW.getTime() - (declined?.declinedAt as Date).getTime(),
    ).toBeGreaterThan(30_000);
  });

  it('keeps at most one open proposal per creator so the unique index holds', async () => {
    const { db, run } = setup();

    await run();

    const open = db.offers.filter(
      (o) => o.status === 'SENT' || (o.status === 'ACCEPTED' && !o.closedAt),
    );
    const creators = open.map((o) => o.creatorId);
    expect(new Set(creators).size).toBe(creators.length);
    // 지원이 하나뿐이어야 하는 것도 같다.
    const applicants = db.applications.map((a) => a.creatorId);
    expect(new Set(applicants).size).toBe(applicants.length);
  });

  it('seeds a confirmed settlement of 12500 views with a balanced ledger', async () => {
    const { db, run } = setup();

    await run();

    expect(db.collaborations).toHaveLength(1);
    const [c] = db.collaborations;
    expect(c.creatorId).toBe(idOf('010-0000-0004'));
    expect(c.settlement).toMatchObject({
      finalViews: 12500,
      payoutAmount: 25000,
      refundAmount: 35000,
      status: 'CONFIRMED',
      fixedCashAmount: 0,
      viewPayAmount: 25000,
      confirmedBy: 'AUTO',
      usualViews: 4000,
      multiplierTenths: 31,
    });
    expect(c.payout.amount).toBe(25000);
    expect(c.refund.amount).toBe(35000);
    // 조건 사본은 서버가 읽는 모양이고, 협업은 가장 새 판본이 아니라 수락된 판본 1의 조건이다.
    expect(readTerms(c.terms)).toMatchObject({
      voucherName: '식사권',
      voucherValue: 40000,
      voucherPeople: 2,
      viewRatePerThousand: 2000,
      perViewCap: 60000,
      settlementMethod: 'PER_VIEW',
    });
    // 7일째 조회수가 최종 조회수이고 0~7일째 줄이 모두 있다.
    expect(c.snapshots.map((s) => s.dayIndex)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(c.snapshots[7].views).toBe(12500);
    expect(c.snapshots[7].takenAt).toEqual(c.countingEndsAt);
    // 장부: 결제 승인 + 정산이 불변식을 지키고 에스크로가 0원이 된다.
    const entries = [...c.fundingPostings, ...c.settlementPostings].map(
      (p) => ({
        debitAccount: p.debit,
        creditAccount: p.credit,
        amount: p.amount,
      }),
    );
    expect(() => assertBalanced(entries)).not.toThrow();
    expect(balances(entries)).toEqual({
      PG_IN: -66000,
      ESCROW: 0,
      CREATOR_PAYABLE: 25000,
      STORE_REFUND: 35000,
      FEE_REVENUE: 6000,
    });
    expect(c.payment).toMatchObject({
      amountEscrow: 60000,
      amountFee: 6000,
      feeRate: 10,
    });
    // 협업의 오퍼는 협업이 끝나 닫힌 수락 오퍼 하나다.
    const offer = db.offers.find((o) => o.key === c.offerKey);
    expect(offer).toMatchObject({ status: 'ACCEPTED', creatorId: c.creatorId });
    expect(offer?.closedAt).toEqual(c.settlement.settledAt);
    expect(offer?.versions).toHaveLength(1);
    // 지급일이 지나 송금 행은 끝난 상태로 만들 수 있다.
    expect(c.payout.scheduledFor.getTime()).toBeLessThanOrEqual(NOW.getTime());
  });

  it('seeds one pending delivery for a voucher only offer and one for fixed cash', async () => {
    const { db, run } = setup();

    await run();

    // G1 협업(정산이 끝난 하나)은 그대로 하나이고, 납품 확인 대기 협업 둘은 따로 담긴다.
    expect(db.collaborations).toHaveLength(1);
    expect(db.pendingDeliveries).toHaveLength(2);
    const hours = (from: Date, to: Date) =>
      (to.getTime() - from.getTime()) / (60 * 60 * 1000);
    const [voucher, cash] = db.pendingDeliveries;

    // 제공 혜택만: 돈이 없어 결제도 장부도 측정 기간도 없고, 제출 48시간 뒤가 확인 기한이다.
    expect(voucher.settlementMethod).toBe('NONE');
    expect(voucher.creatorId).toBe(idOf('010-0000-0005'));
    expect(readTerms(voucher.terms)).toMatchObject({
      voucherName: '식사권',
      fixedCash: 0,
      viewRatePerThousand: null,
      perViewCap: null,
    });
    expect(voucher.payment).toBeNull();
    expect(voucher.fundingPostings).toEqual([]);
    expect(voucher.countingEndsAt).toBeNull();
    expect(hours(voucher.submittedAt, voucher.confirmDueAt)).toBe(48);
    // 제출은 몇 시간 전이라 확인 기한은 아직 앞이다("자동 확인"이 곧 보인다).
    expect(voucher.submittedAt.getTime()).toBeLessThan(NOW.getTime());
    expect(NOW.getTime() - voucher.submittedAt.getTime()).toBeLessThan(
      24 * 60 * 60 * 1000,
    );
    expect(voucher.confirmDueAt.getTime()).toBeGreaterThan(NOW.getTime());

    // 고정 현금: 서버와 같은 결제 승인 묶음으로 에스크로에 보관 중이고, 측정은 제출 + 7일이다.
    expect(cash.settlementMethod).toBe('FIXED');
    expect(cash.creatorId).toBe(idOf('010-0000-0006'));
    expect(readTerms(cash.terms)).toMatchObject({
      fixedCash: 50000,
      viewRatePerThousand: null,
      perViewCap: null,
    });
    expect(cash.payment).toMatchObject({
      amountEscrow: 50000,
      amountFee: 5000,
      feeRate: 10,
    });
    const entries = cash.fundingPostings.map((p) => ({
      debitAccount: p.debit,
      creditAccount: p.credit,
      amount: p.amount,
    }));
    expect(() => assertBalanced(entries)).not.toThrow();
    expect(balances(entries).ESCROW).toBe(50000);
    expect(cash.countingEndsAt).toEqual(
      new Date(cash.submittedAt.getTime() + 7 * 24 * 60 * 60 * 1000),
    );
    expect(hours(cash.submittedAt, cash.confirmDueAt)).toBe(48);
    expect(cash.confirmDueAt.getTime()).toBeGreaterThan(NOW.getTime());

    // 둘 다 수락된 열린 오퍼에 붙고, 결제 표지와 제출 링크가 서로 다르다(다시 돌릴 때 이 협업만 찾아 지운다).
    for (const p of db.pendingDeliveries) {
      const offer = db.offers.find((o) => o.key === p.offerKey);
      expect(offer).toMatchObject({
        status: 'ACCEPTED',
        creatorId: p.creatorId,
        closedAt: null,
      });
      expect(offer?.versions).toHaveLength(1);
      expect(p.submittedUrl.startsWith('https://www.instagram.com/reel/')).toBe(
        true,
      );
    }
    expect(voucher.submittedUrl).not.toBe(cash.submittedUrl);
  });

  it('gives creator 0003 three series from the canvas', async () => {
    const { db, run } = setup();

    await run();

    expect(db.series).toEqual([
      {
        creatorId: idOf('010-0000-0003'),
        name: '한 그릇 일기',
        format: 'REELS',
        note: '30초 릴스 · 손 중심',
      },
      {
        creatorId: idOf('010-0000-0003'),
        name: '동네 점심 지도',
        format: 'CARD_NEWS',
        note: '카드뉴스 5장',
      },
      {
        creatorId: idOf('010-0000-0003'),
        name: '소리로 먹는 집',
        format: 'REELS',
        note: 'ASMR 릴스',
      },
    ]);
  });

  it('is safe to run twice and drops rows made during a demo', async () => {
    const { db, run } = setup();
    await run();
    const first = JSON.stringify([
      db.applications,
      db.offers,
      db.collaborations,
      db.pendingDeliveries,
      db.series,
    ]);
    // 시연 중 0001이 서윤에게 낸 지원과 서윤이 만든 시리즈.
    db.applications.push({
      storeId: STORE_ID,
      creatorId: idOf('010-0000-0003'),
      pitch: null,
      createdAt: NOW,
    });
    db.series.push({
      creatorId: idOf('010-0000-0003'),
      name: '시연 시리즈',
      format: 'BLOG',
      note: null,
    });

    await run();

    expect(
      JSON.stringify([
        db.applications,
        db.offers,
        db.collaborations,
        db.pendingDeliveries,
        db.series,
      ]),
    ).toBe(first);
  });

  it('leaves rows of other accounts untouched', async () => {
    const { db, run } = setup();
    db.applications.push({
      storeId: 'other-store',
      creatorId: 'other-creator',
      pitch: null,
      createdAt: NOW,
    });
    db.series.push({
      creatorId: 'other-creator',
      name: '남의 시리즈',
      format: 'REELS',
      note: null,
    });

    await run();

    expect(
      db.applications.filter((a) => a.storeId === 'other-store'),
    ).toHaveLength(1);
    expect(
      db.series.filter((x) => x.creatorId === 'other-creator'),
    ).toHaveLength(1);
  });

  it('logs only last four digits and counts', async () => {
    const { lines, run } = setup();

    await run();

    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line).not.toMatch(/010|@|cora-dev-only|[0-9a-f]{8}-|supabase/);
    }
  });
});

type RecordedOp = { model: string; method: string; args: unknown };

// 호출을 기록만 하는 가짜 Prisma. 조회(findMany)는 시드가 전에 만든 협업 하나가 있다고 답한다.
function recordingPrisma(seedCollaborationId: string) {
  const ops: RecordedOp[] = [];
  const prisma = new Proxy(
    {},
    {
      get: (_t, model: string) => {
        if (model === '$transaction') {
          return (batch: RecordedOp[]) => {
            ops.push(...batch);
            return Promise.resolve([]);
          };
        }
        return new Proxy(
          {},
          {
            get: (_m, method: string) => (args: unknown) => {
              if (method === 'findMany') {
                return Promise.resolve(
                  model === 'payment'
                    ? [{ collaborationId: seedCollaborationId }]
                    : [],
                );
              }
              return { model, method, args };
            },
          },
        );
      },
    },
  );
  return { prisma, ops };
}

describe('PrismaMockSeedDb.resetStoreFlow', () => {
  const SEED_COLLAB = 'seed-collaboration-1';

  async function recordedDeletes() {
    const { db, run } = setup();
    await run();
    const { prisma, ops } = recordingPrisma(SEED_COLLAB);
    await new PrismaMockSeedDb(prisma as never).resetStoreFlow(
      db.lastFlowInput as MockStoreFlowInput,
    );
    const deletes = ops.filter((o) => o.method === 'deleteMany');
    const at = (model: string) => deletes.findIndex((o) => o.model === model);
    return { deletes, at };
  }

  it('deletes chat, contract, terms and match rows before the collaboration they point at', async () => {
    const { at } = await recordedDeletes();

    const collaboration = at('collaboration');
    expect(collaboration).toBeGreaterThan(-1);
    // 협업을 가리키는 표(대화방, 계약, 조건 판본, 매칭)와 대화방을 가리키는 표(멤버, 메시지)는 모두 먼저 지워야 한다.
    for (const child of [
      'conversationMember',
      'message',
      'conversation',
      'contract',
      'termsVersion',
      'match',
    ]) {
      expect(at(child)).toBeGreaterThan(-1);
      expect(at(child)).toBeLessThan(collaboration);
    }
  });

  it('deletes members and messages before their conversation and contracts before payments', async () => {
    const { at } = await recordedDeletes();

    expect(at('conversationMember')).toBeLessThan(at('conversation'));
    expect(at('message')).toBeLessThan(at('conversation'));
    // 계약이 결제를 가리키므로 결제보다 먼저 지운다.
    expect(at('contract')).toBeLessThan(at('payment'));
  });

  it('deletes delivery confirmations and keep entries before the collaboration they point at', async () => {
    const { at } = await recordedDeletes();

    const collaboration = at('collaboration');
    expect(at('deliveryConfirmation')).toBeGreaterThan(-1);
    expect(at('deliveryConfirmation')).toBeLessThan(collaboration);
    expect(at('keepEntry')).toBeGreaterThan(-1);
    expect(at('keepEntry')).toBeLessThan(collaboration);
    // 회고도 협업을 가리킨다(FK RESTRICT). 제공 혜택만 협업이 끝나면 양쪽이 쓸 수 있어 먼저 지워야 한다.
    expect(at('retrospective')).toBeGreaterThan(-1);
    expect(at('retrospective')).toBeLessThan(collaboration);
  });

  it('finds the seed collaborations by the payment markers and by the pending delivery links', async () => {
    const { db, run } = setup();
    await run();
    const input = db.lastFlowInput as MockStoreFlowInput;
    const queries: { model: string; args: unknown }[] = [];
    const prisma = new Proxy(
      {},
      {
        get: (_t, model: string) =>
          model === '$transaction'
            ? () => Promise.resolve([])
            : new Proxy(
                {},
                {
                  get: (_m, method: string) => (args: unknown) => {
                    if (method === 'findMany') {
                      queries.push({ model, args });
                      return Promise.resolve([]);
                    }
                    return { model, method, args };
                  },
                },
              ),
      },
    );

    await new PrismaMockSeedDb(prisma as never).resetStoreFlow(input);

    const payment = queries.find((q) => q.model === 'payment');
    expect(payment?.args).toMatchObject({
      where: {
        pgTransactionId: {
          in: [
            input.collaboration.payment.pgTransactionId,
            ...input.pendingDeliveries.flatMap((p) =>
              p.payment ? [p.payment.pgTransactionId] : [],
            ),
          ],
        },
      },
    });
    // 돈이 없는 제공 혜택만 협업은 결제 행이 없어 제출 링크로 찾는다(가게 안에서만).
    const collaboration = queries.find((q) => q.model === 'collaboration');
    expect(collaboration?.args).toMatchObject({
      where: {
        storeId: input.storeId,
        creatorId: { in: input.mockCreatorIds },
        submittedUrl: {
          in: input.pendingDeliveries.map((p) => p.submittedUrl),
        },
      },
    });
  });

  it('limits the new deletes to the seed collaborations', async () => {
    const { deletes } = await recordedDeletes();
    const ofSeed = { collaborationId: { in: [SEED_COLLAB] } };
    const byModel = (model: string) =>
      deletes.find((o) => o.model === model)?.args;

    expect(byModel('deliveryConfirmation')).toEqual({ where: ofSeed });
    expect(byModel('keepEntry')).toEqual({ where: ofSeed });
    expect(byModel('retrospective')).toEqual({ where: ofSeed });

    expect(byModel('conversation')).toEqual({ where: ofSeed });
    expect(byModel('contract')).toEqual({ where: ofSeed });
    expect(byModel('termsVersion')).toEqual({ where: ofSeed });
    expect(byModel('match')).toEqual({ where: ofSeed });
    expect(byModel('conversationMember')).toEqual({
      where: { conversation: ofSeed },
    });
    expect(byModel('message')).toEqual({ where: { conversation: ofSeed } });
  });
});

describe('PrismaMockSeedDb.replaceFeaturedPosts', () => {
  async function recorded() {
    const { prisma, ops } = recordingPrisma('unused');
    await new PrismaMockSeedDb(prisma as never).replaceFeaturedPosts(
      'mock-creator-1',
      [{ mediaPath: 'mock/a.jpg', caption: 'a' }],
    );
    return ops;
  }

  it('deletes the creator reels views before the featured posts they point at', async () => {
    const ops = await recorded();

    const views = ops.findIndex(
      (o) => o.model === 'feedView' && o.method === 'deleteMany',
    );
    const posts = ops.findIndex(
      (o) => o.model === 'featuredPost' && o.method === 'deleteMany',
    );
    expect(views).toBeGreaterThan(-1);
    expect(views).toBeLessThan(posts);
  });

  it('limits the views delete to the mock creator posts', async () => {
    const ops = await recorded();

    expect(ops.find((o) => o.model === 'feedView')?.args).toEqual({
      where: { post: { creatorId: 'mock-creator-1' } },
    });
  });
});
