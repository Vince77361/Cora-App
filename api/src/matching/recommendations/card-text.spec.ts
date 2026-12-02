import { storeHeadline, storeRewardLine } from './card-text';

describe('storeHeadline', () => {
  const store = {
    intro: null as string | null,
    recruitLine: null as string | null,
    industry: 'FOOD_CAFE' as const,
  };

  it('takes the first sentence of the intro', () => {
    expect(
      storeHeadline({
        ...store,
        intro: '성수동 골목의 작은 라멘집이에요. 점심에는 줄이 길어요.',
      }),
    ).toBe('성수동 골목의 작은 라멘집이에요.');
  });

  it('cuts a long first sentence at 40 characters', () => {
    const long = '가'.repeat(60);
    expect(storeHeadline({ ...store, intro: long })).toBe('가'.repeat(40));
  });

  it('falls back to the recruit line and then the industry name', () => {
    expect(storeHeadline({ ...store, recruitLine: '릴스 찍어 주실 분' })).toBe(
      '릴스 찍어 주실 분',
    );
    expect(storeHeadline({ ...store, intro: '  ' })).toBe('맛집·카페');
  });
});

describe('storeRewardLine', () => {
  const none = { voucherName: null, fixedCash: 0, perViewCap: null };

  it('joins the store reward parts into one short line', () => {
    expect(
      storeRewardLine({ ...none, voucherName: '식사권', perViewCap: 100000 }),
    ).toBe('식사권 + 조회수 수당');
    expect(
      storeRewardLine({ ...none, voucherName: '식사권', fixedCash: 30000 }),
    ).toBe('식사권 + 현금 30,000원');
    expect(storeRewardLine({ ...none, perViewCap: 50000 })).toBe('조회수 수당');
  });

  it('lists all three parts in order', () => {
    expect(
      storeRewardLine({
        voucherName: '식사권',
        fixedCash: 30000,
        perViewCap: 50000,
      }),
    ).toBe('식사권 + 현금 30,000원 + 조회수 수당');
  });

  it('gives an empty line when there is no reward', () => {
    expect(storeRewardLine(none)).toBe('');
  });
});
