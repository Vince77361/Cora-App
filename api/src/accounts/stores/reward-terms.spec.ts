import { REWARD_POLICY } from '../../core/common/collaboration-policy';
import { AppError } from '../../core/common/errors/app-error';
import {
  buildBidTerms,
  buildReward,
  buildTerms,
  copyOfTerms,
  defaultsOfStore,
  hasAnyRewardElement,
  fromLegacyTerms,
  hasViewPay,
  maxCashBurden,
  readDeliveryDueDate,
  readTerms,
  settlementMethodOfReward,
} from './reward-terms';

// 인스타그램도 3단계부터 게이트를 본다(설계 5.5). 릴스 조회수 수당을 보는 시험은 인스타그램이 열린 개발 기본값으로 부른다.
const OPEN_INSTAGRAM = { openPlatforms: ['INSTAGRAM'] };
const store = { format: 'REELS' as const, ...OPEN_INSTAGRAM };

describe('buildReward', () => {
  it('fills the store defaults when the view pay values are omitted', () => {
    const r = buildReward({ perView: {} }, store);
    expect(r.viewRatePerThousand).toBe(2000);
    expect(r.perViewCap).toBe(60000);
    expect(r.fixedCash).toBe(0);
  });

  it('prefers the store recruit defaults over the policy defaults', () => {
    const r = buildReward(
      { perView: {} },
      {
        ...store,
        defaults: { viewRatePerThousand: 3000, perViewCap: 100000 },
      },
    );
    expect(r.viewRatePerThousand).toBe(3000);
    expect(r.perViewCap).toBe(100000);
  });

  it('fills the voucher defaults and trims a given name', () => {
    expect(buildReward({ voucher: {} }, store)).toMatchObject({
      voucherName: '식사권',
      voucherValue: 40000,
      voucherPeople: 2,
    });
    expect(
      buildReward(
        { voucher: { name: '  커피  ', value: 9000, people: 1 } },
        store,
      ),
    ).toMatchObject({
      voucherName: '커피',
      voucherValue: 9000,
      voucherPeople: 1,
    });
  });

  it('treats a null voucher or per view as absent', () => {
    const r = buildReward(
      { voucher: null, perView: null, fixedCash: 30000 },
      store,
    );
    expect(r).toEqual({
      voucherName: null,
      voucherValue: null,
      voucherPeople: null,
      fixedCash: 30000,
      viewRatePerThousand: null,
      perViewCap: null,
    });
  });

  it('adds fixed cash and the view pay cap into the maximum cash burden', () => {
    const r = buildReward({ fixedCash: 30000, perView: {} }, store);
    expect(maxCashBurden(r)).toBe(90000);
  });

  it('reports zero burden for a voucher only reward', () => {
    const r = buildReward({ voucher: {} }, store);
    expect(maxCashBurden(r)).toBe(0);
    expect(hasViewPay(r)).toBe(false);
  });

  it('names the settlement method from the two amounts', () => {
    const none = buildReward({ voucher: {} }, store);
    const fixed = buildReward({ fixedCash: 30000 }, store);
    const perView = buildReward({ perView: {} }, store);
    const both = buildReward({ fixedCash: 30000, perView: {} }, store);
    expect(settlementMethodOfReward(none)).toBe('NONE');
    expect(settlementMethodOfReward(fixed)).toBe('FIXED');
    expect(settlementMethodOfReward(perView)).toBe('PER_VIEW');
    expect(settlementMethodOfReward(both)).toBe('FIXED_AND_PER_VIEW');
    expect(hasViewPay(both)).toBe(true);
  });

  it('accepts a per-click reward for a blog post', () => {
    const r = buildReward(
      { perView: { ratePerThousand: 200, cap: 60000 } },
      { format: 'BLOG' },
    );
    expect(r.viewRatePerThousand).toBe(200);
    expect(r.perViewCap).toBe(60000);
  });

  it('fills the click rate default for a blog post when the rate is empty', () => {
    expect(
      buildReward({ perView: {} }, { format: 'BLOG' }).viewRatePerThousand,
    ).toBe(REWARD_POLICY.blogClickRate.default);
  });

  it('rejects a click rate outside 50 to 1000 or off the 50 won step', () => {
    for (const ratePerThousand of [1500, 2000, 49, 25, 0, 1050]) {
      expect(() =>
        buildReward({ perView: { ratePerThousand } }, { format: 'BLOG' }),
      ).toThrow(AppError);
    }
    expect(() =>
      buildReward({ perView: { ratePerThousand: 1500 } }, { format: 'BLOG' }),
    ).toThrow(/^클릭 단가는 50원부터 1,000원까지 50원 단위로/);
  });

  it('still rejects a per-thousand rate that a click rate would allow for a video', () => {
    expect(() =>
      buildReward({ perView: { ratePerThousand: 200 } }, store),
    ).toThrow(AppError);
  });

  it('does not carry a video default rate into a blog offer, even when it fits the click range', () => {
    // 영상 기본 1,000원/1,000회는 클릭 범위(50~1,000) 안이지만 아무도 클릭 단가로 고르지 않았다.
    expect(
      buildReward(
        { perView: {} },
        {
          format: 'BLOG',
          defaults: { format: 'REELS', viewRatePerThousand: 1000 },
        },
      ).viewRatePerThousand,
    ).toBe(REWARD_POLICY.blogClickRate.default);
    // 형식이 없는 기본값은 조회수로 본다.
    expect(
      buildReward(
        { perView: {} },
        { format: 'BLOG', defaults: { viewRatePerThousand: 1000 } },
      ).viewRatePerThousand,
    ).toBe(200);
  });

  it('does not carry a blog click default into a video offer', () => {
    expect(
      buildReward(
        { perView: {} },
        { ...store, defaults: { format: 'BLOG', viewRatePerThousand: 200 } },
      ).viewRatePerThousand,
    ).toBe(REWARD_POLICY.viewRate.default);
  });

  it('keeps a default rate of the same count unit', () => {
    expect(
      buildReward(
        { perView: {} },
        {
          format: 'BLOG',
          defaults: { format: 'BLOG', viewRatePerThousand: 300 },
        },
      ).viewRatePerThousand,
    ).toBe(300);
    expect(
      buildReward(
        { perView: {} },
        { ...store, defaults: { format: 'SHORTS', viewRatePerThousand: 3000 } },
      ).viewRatePerThousand,
    ).toBe(3000);
  });

  it('still rejects an out-of-range default of the same count unit like before', () => {
    expect(() =>
      buildReward(
        { perView: {} },
        { ...store, defaults: { format: 'REELS', viewRatePerThousand: 10000 } },
      ),
    ).toThrow(AppError);
    expect(() =>
      buildReward(
        { perView: {} },
        { ...store, defaults: { viewRatePerThousand: 10000 } },
      ),
    ).toThrow(/^조회수 단가는 1,000원부터/);
  });

  it('keeps fixed cash and vouchers for a blog post', () => {
    // 고정 현금과 식사권은 블로그 글에도 쓸 수 있다.
    expect(() =>
      buildReward({ voucher: {}, fixedCash: 30000 }, { format: 'BLOG' }),
    ).not.toThrow();
  });

  it('rejects a rate off the 500 won step or outside 1000 to 5000', () => {
    for (const ratePerThousand of [999, 1250, 500, 5500, 0]) {
      expect(() =>
        buildReward({ perView: { ratePerThousand } }, store),
      ).toThrow(AppError);
    }
    for (const ratePerThousand of [1000, 1500, 5000]) {
      expect(() =>
        buildReward({ perView: { ratePerThousand } }, store),
      ).not.toThrow();
    }
  });

  it('rejects a cap off the 10000 won step or outside 10000 to 300000', () => {
    for (const cap of [0, 5000, 15000, 310000, 60001]) {
      expect(() => buildReward({ perView: { cap } }, store)).toThrow(AppError);
    }
    for (const cap of [10000, 60000, 300000]) {
      expect(() => buildReward({ perView: { cap } }, store)).not.toThrow();
    }
  });

  it('rejects fixed cash above one million for a store or off the 10000 won step', () => {
    expect(() => buildReward({ fixedCash: 1010000 }, store)).toThrow(AppError);
    expect(() => buildReward({ fixedCash: 35000 }, store)).toThrow(AppError);
    expect(() =>
      buildReward({ fixedCash: -10000, voucher: {} }, store),
    ).toThrow(AppError);
    expect(() => buildReward({ fixedCash: 1000000 }, store)).not.toThrow();
  });

  it('rejects a reward with no element', () => {
    expect(() => buildReward({}, store)).toThrow(
      new AppError('VALIDATION_FAILED', '보상을 하나 이상 정해 주세요.'),
    );
    expect(() =>
      buildReward({ voucher: null, fixedCash: 0, perView: null }, store),
    ).toThrow('보상을 하나 이상 정해 주세요.');
  });

  it('rejects a voucher with an unusable value or head count', () => {
    expect(() => buildReward({ voucher: { value: 500 } }, store)).toThrow(
      AppError,
    );
    expect(() => buildReward({ voucher: { people: 0 } }, store)).toThrow(
      AppError,
    );
    expect(() => buildReward({ voucher: { people: 11 } }, store)).toThrow(
      AppError,
    );
  });
});

describe('buildReward with the SNS platform gate', () => {
  const tiktok = { format: 'TIKTOK_VIDEO' as const };

  it('rejects per-view pay on a TikTok video while TikTok is closed', () => {
    const attempt = () => buildReward({ perView: {} }, tiktok);
    expect(attempt).toThrow(AppError);
    expect(attempt).toThrow('아직 조회수 수당을 쓸 수 없는 형식이에요.');
    try {
      attempt();
    } catch (e) {
      expect((e as AppError).code).toBe('VALIDATION_FAILED');
    }
    // 목록에 다른 플랫폼만 있어도 틱톡은 닫힌 채다.
    expect(() =>
      buildReward({ perView: {} }, { ...tiktok, openPlatforms: ['THREADS'] }),
    ).toThrow('아직 조회수 수당을 쓸 수 없는 형식이에요.');
  });

  it('allows per-view pay on a TikTok video when TikTok is open', () => {
    const r = buildReward(
      { perView: {} },
      { ...tiktok, openPlatforms: ['TIKTOK'] },
    );
    expect(r.perViewCap).toBe(60000);
  });

  it('allows fixed cash on a TikTok video while TikTok is closed', () => {
    expect(buildReward({ fixedCash: 50000 }, tiktok).fixedCash).toBe(50000);
  });

  it('rejects per-view pay on a Threads post while Threads is closed', () => {
    expect(() =>
      buildReward(
        { perView: {} },
        { format: 'THREADS_POST', openPlatforms: ['TIKTOK'] },
      ),
    ).toThrow('아직 조회수 수당을 쓸 수 없는 형식이에요.');
  });

  it('rejects Instagram per-view pay while Instagram is closed and allows it when open', () => {
    // 3단계: 인스타그램이 새 길로 옮겨 틱톡·스레드와 같은 게이트를 본다(빼면 조회수 수당 오퍼를 만들 수 없다).
    for (const format of ['REELS', 'CARD_NEWS'] as const) {
      expect(() => buildReward({ perView: {} }, { format })).toThrow(
        '아직 조회수 수당을 쓸 수 없는 형식이에요.',
      );
      expect(() =>
        buildReward({ perView: {} }, { format, openPlatforms: ['TIKTOK'] }),
      ).toThrow('아직 조회수 수당을 쓸 수 없는 형식이에요.');
      expect(
        buildReward({ perView: {} }, { format, ...OPEN_INSTAGRAM }).perViewCap,
      ).toBe(60000);
    }
    // 고정 현금만 있는 릴스는 게이트와 상관없다.
    expect(
      buildReward({ fixedCash: 50000 }, { format: 'REELS' }).fixedCash,
    ).toBe(50000);
  });

  it('passes the gate through buildTerms and buildBidTerms', () => {
    const input = {
      format: 'TIKTOK_VIDEO' as const,
      reward: { perView: {} },
    };
    expect(() => buildTerms(input)).toThrow(
      '아직 조회수 수당을 쓸 수 없는 형식이에요.',
    );
    expect(
      buildTerms(input, {}, { openPlatforms: ['TIKTOK'] }).perViewCap,
    ).toBe(60000);
    expect(
      buildBidTerms({ format: 'TIKTOK_VIDEO' }, 50000, {
        openPlatforms: ['TIKTOK'],
      }).perViewCap,
    ).toBe(50000);
    expect(() => buildBidTerms({ format: 'TIKTOK_VIDEO' }, 50000)).toThrow(
      '아직 조회수 수당을 쓸 수 없는 형식이에요.',
    );
  });
});

describe('fromLegacyTerms', () => {
  it('converts a legacy copy to 10000 won per thousand without range checks', () => {
    const r = fromLegacyTerms({
      rewardType: 'PER_VIEW',
      voucherName: null,
      voucherValue: null,
      perViewAmount: 10,
      perViewCap: 100000,
    });
    expect(r).toEqual({
      voucherName: null,
      voucherValue: null,
      voucherPeople: null,
      fixedCash: 0,
      viewRatePerThousand: 10000,
      perViewCap: 100000,
    });
    // 단가 10000은 새 범위(1000~5000)를 벗어나지만 옛 협업은 그대로 읽는다.
    expect(maxCashBurden(r)).toBe(100000);
  });

  it('turns the legacy default voucher name into name plus two people', () => {
    const r = fromLegacyTerms({
      rewardType: 'VOUCHER',
      voucherName: '2인 식사권',
      voucherValue: 40000,
      perViewAmount: null,
      perViewCap: null,
    });
    expect(r).toMatchObject({
      voucherName: '식사권',
      voucherPeople: 2,
      voucherValue: 40000,
      viewRatePerThousand: null,
      perViewCap: null,
    });
  });

  it('keeps a custom legacy voucher name and leaves people empty', () => {
    const r = fromLegacyTerms({
      rewardType: 'BOTH',
      voucherName: '커피 2잔',
      voucherValue: 9000,
      perViewAmount: 10,
      perViewCap: 100000,
    });
    expect(r).toMatchObject({
      voucherName: '커피 2잔',
      voucherPeople: null,
      voucherValue: 9000,
      viewRatePerThousand: 10000,
    });
  });
});

describe('range error wording', () => {
  it('uses the particle that matches the final sound of the label', () => {
    // 고정 현금(받침 있음), 조회수 단가(받침 없음), 조회수 수당 상한(받침 있음).
    expect(() => buildReward({ fixedCash: 35000 }, store)).toThrow(
      /^고정 현금은 0원부터/,
    );
    expect(() =>
      buildReward({ perView: { ratePerThousand: 999 } }, store),
    ).toThrow(/^조회수 단가는 1,000원부터/);
    expect(() => buildReward({ perView: { cap: 5000 } }, store)).toThrow(
      /^조회수 수당 상한은 10,000원부터/,
    );
    try {
      buildReward({ fixedCash: 35000 }, store);
    } catch (e) {
      expect((e as AppError).message).not.toContain('은(는)');
    }
  });
});

describe('buildTerms', () => {
  it('adds pieces, usage rights and the two calculated values to the reward', () => {
    expect(
      buildTerms(
        { format: 'REELS', reward: { voucher: {}, perView: {} } },
        {},
        OPEN_INSTAGRAM,
      ),
    ).toEqual({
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
  });

  it('keeps a voucher only reward at zero burden', () => {
    expect(
      buildTerms({ format: 'SHORTS', reward: { voucher: {} } }),
    ).toMatchObject({
      viewRatePerThousand: null,
      perViewCap: null,
      countUnit: 'VIEW',
      maxCashBurden: 0,
      settlementMethod: 'NONE',
    });
  });

  it('fills blanks from the store defaults before the policy defaults', () => {
    const defaults = defaultsOfStore({
      defaultVoucherName: '커피',
      defaultVoucherValue: 9000,
      defaultVoucherPeople: 1,
      defaultViewRatePerThousand: 3000,
      defaultPerViewCap: 100000,
      defaultUsageRights: 'STORE_REPOST_6M',
    });
    expect(
      buildTerms(
        { format: 'REELS', reward: { voucher: {}, perView: {} } },
        defaults,
        OPEN_INSTAGRAM,
      ),
    ).toMatchObject({
      voucherName: '커피',
      voucherValue: 9000,
      voucherPeople: 1,
      viewRatePerThousand: 3000,
      perViewCap: 100000,
      usageRights: 'STORE_REPOST_6M',
    });
    // 입력이 가게의 기본값보다 먼저다.
    expect(
      buildTerms(
        {
          format: 'REELS',
          reward: { perView: { ratePerThousand: 1500 } },
          usageRights: 'NONE',
        },
        defaults,
        OPEN_INSTAGRAM,
      ),
    ).toMatchObject({
      viewRatePerThousand: 1500,
      perViewCap: 100000,
      usageRights: 'NONE',
    });
  });

  it('accepts fixed cash with the other rewards and derives the burden and method', () => {
    expect(
      buildTerms({
        format: 'REELS',
        reward: { voucher: {}, fixedCash: 30000 },
      }),
    ).toMatchObject({
      fixedCash: 30000,
      countUnit: 'VIEW',
      maxCashBurden: 30000,
      settlementMethod: 'FIXED',
    });
    expect(
      buildTerms(
        { format: 'REELS', reward: { fixedCash: 30000, perView: {} } },
        {},
        OPEN_INSTAGRAM,
      ),
    ).toMatchObject({
      fixedCash: 30000,
      countUnit: 'VIEW',
      maxCashBurden: 90000,
      settlementMethod: 'FIXED_AND_PER_VIEW',
    });
  });

  it('keeps the existing range and blog rules', () => {
    expect(() =>
      buildTerms({
        format: 'REELS',
        reward: { perView: { ratePerThousand: 10000 } },
      }),
    ).toThrow(AppError);
    expect(
      buildTerms({ format: 'BLOG', reward: { perView: {} } }),
    ).toMatchObject({ viewRatePerThousand: 200, perViewCap: 60000 });
  });
});

describe('readTerms', () => {
  const newCopy = {
    format: 'REELS',
    pieces: 1,
    voucherName: '식사권',
    voucherValue: 40000,
    voucherPeople: 2,
    fixedCash: 30000,
    viewRatePerThousand: 2000,
    perViewCap: 60000,
    usageRights: 'STORE_REPOST_3M',
  };

  it('names the counting unit from the format: CLICK for a blog, VIEW otherwise', () => {
    expect(readTerms({ ...newCopy, format: 'BLOG' }).countUnit).toBe('CLICK');
    expect(readTerms(newCopy).countUnit).toBe('VIEW');
  });

  it('reads a new copy and calculates the burden and method without storing them', () => {
    expect(readTerms(newCopy)).toEqual({
      ...newCopy,
      countUnit: 'VIEW',
      maxCashBurden: 90000,
      settlementMethod: 'FIXED_AND_PER_VIEW',
    });
  });

  it('round trips what copyOfTerms stores', () => {
    const terms = buildTerms(
      {
        format: 'CARD_NEWS',
        reward: { voucher: { people: 4 }, perView: { cap: 80000 } },
      },
      {},
      OPEN_INSTAGRAM,
    );
    const copy = copyOfTerms(terms);
    expect(Object.keys(copy)).not.toContain('maxCashBurden');
    expect(Object.keys(copy)).not.toContain('settlementMethod');
    expect(readTerms(JSON.parse(JSON.stringify(copy)))).toEqual(terms);
  });

  it('does not check ranges when reading', () => {
    expect(
      readTerms({ ...newCopy, viewRatePerThousand: 10000, fixedCash: 35000 }),
    ).toMatchObject({ viewRatePerThousand: 10000, fixedCash: 35000 });
  });

  it('reads a legacy copy as 10000 won per thousand with the same burden', () => {
    expect(
      readTerms({
        format: 'REELS',
        rewardType: 'BOTH',
        voucherName: '2인 식사권',
        voucherValue: 40000,
        perViewAmount: 10,
        perViewCap: 100000,
      }),
    ).toEqual({
      format: 'REELS',
      pieces: 1,
      voucherName: '식사권',
      voucherValue: 40000,
      voucherPeople: 2,
      fixedCash: 0,
      viewRatePerThousand: 10000,
      perViewCap: 100000,
      usageRights: 'NONE',
      countUnit: 'VIEW',
      maxCashBurden: 100000,
      settlementMethod: 'PER_VIEW',
    });
  });

  it('reads a legacy voucher only copy without a rate or cap', () => {
    expect(
      readTerms({
        format: 'SHORTS',
        rewardType: 'VOUCHER',
        voucherName: '커피 2잔',
        voucherValue: 9000,
        perViewAmount: null,
        perViewCap: null,
      }),
    ).toMatchObject({
      voucherName: '커피 2잔',
      viewRatePerThousand: null,
      perViewCap: null,
      countUnit: 'VIEW',
      maxCashBurden: 0,
      settlementMethod: 'NONE',
    });
  });

  it('throws when the format is missing so a broken copy never moves money', () => {
    expect(() => readTerms({ ...newCopy, format: undefined })).toThrow();
    expect(() => readTerms(null)).toThrow();
  });
});

describe('hasAnyRewardElement', () => {
  const none = { voucherName: null, fixedCash: 0, perViewCap: null };
  it('is false with no reward element and true with any one of the three', () => {
    expect(hasAnyRewardElement(none)).toBe(false);
    expect(hasAnyRewardElement({ ...none, voucherName: '식사권' })).toBe(true);
    expect(hasAnyRewardElement({ ...none, fixedCash: 30000 })).toBe(true);
    expect(hasAnyRewardElement({ ...none, perViewCap: 60000 })).toBe(true);
  });
});

describe('the agreed delivery date in the terms copy', () => {
  const terms = buildTerms({ format: 'REELS', reward: { voucher: {} } });

  it('copies the accepted delivery date into the collaboration terms', () => {
    const copy = copyOfTerms(terms, 2, '2026-12-20');
    expect(copy).toMatchObject({ version: 2, deliveryDueDate: '2026-12-20' });
    expect(readDeliveryDueDate(JSON.parse(JSON.stringify(copy)))).toBe(
      '2026-12-20',
    );
    // 날짜는 조건 읽기(readTerms)의 결과를 바꾸지 않는다.
    expect(readTerms(JSON.parse(JSON.stringify(copy)))).toEqual(terms);
  });

  it('leaves the key out of the copy when no date was agreed', () => {
    expect(copyOfTerms(terms, 1, null)).not.toHaveProperty('deliveryDueDate');
    expect(copyOfTerms(terms, 1)).not.toHaveProperty('deliveryDueDate');
  });

  it('reads an old terms copy without a delivery date as null', () => {
    expect(readDeliveryDueDate(copyOfTerms(terms, 1))).toBeNull();
    expect(readDeliveryDueDate({ format: 'REELS' })).toBeNull();
    expect(readDeliveryDueDate(null)).toBeNull();
    // 꼴이 틀린 값도 날짜로 읽지 않는다.
    expect(readDeliveryDueDate({ deliveryDueDate: 'soon' })).toBeNull();
    expect(readDeliveryDueDate({ deliveryDueDate: 20261220 })).toBeNull();
  });
});

describe('buildBidTerms', () => {
  it('builds bid terms capped at the amount with the default rate and turns blog into reels', () => {
    const terms = buildBidTerms(
      {
        format: 'BLOG',
        voucherName: '식사권',
        voucherValue: 40000,
        voucherPeople: 2,
        viewRatePerThousand: 2500,
        perViewCap: 60000,
        usageRights: 'STORE_REPOST_6M',
      },
      50000,
      OPEN_INSTAGRAM,
    );
    expect(terms).toEqual({
      format: 'REELS',
      pieces: 1,
      voucherName: '식사권',
      voucherValue: 40000,
      voucherPeople: 2,
      fixedCash: 0,
      viewRatePerThousand: 2500,
      perViewCap: 50000,
      usageRights: 'STORE_REPOST_6M',
      countUnit: 'VIEW',
      maxCashBurden: 50000,
      settlementMethod: 'PER_VIEW',
    });
  });

  it('keeps a non-blog default format and leaves the voucher out when the store has none', () => {
    const terms = buildBidTerms(
      {
        format: 'SHORTS',
        voucherName: null,
        voucherValue: null,
        voucherPeople: null,
        viewRatePerThousand: 3000,
        perViewCap: null,
        usageRights: 'NONE',
      },
      30000,
    );
    expect(terms).toMatchObject({
      format: 'SHORTS',
      voucherName: null,
      voucherValue: null,
      voucherPeople: null,
      fixedCash: 0,
      viewRatePerThousand: 3000,
      perViewCap: 30000,
      usageRights: 'NONE',
      countUnit: 'VIEW',
      maxCashBurden: 30000,
    });
  });

  it('reads the default format from the store', () => {
    const defaults = defaultsOfStore({
      defaultFormat: 'CARD_NEWS',
      defaultVoucherName: null,
      defaultVoucherValue: null,
      defaultVoucherPeople: null,
      defaultViewRatePerThousand: 2000,
      defaultPerViewCap: null,
      defaultUsageRights: 'STORE_REPOST_3M',
    });
    expect(buildBidTerms(defaults, 100000, OPEN_INSTAGRAM)).toMatchObject({
      format: 'CARD_NEWS',
      viewRatePerThousand: 2000,
      perViewCap: 100000,
      usageRights: 'STORE_REPOST_3M',
    });
  });
});
