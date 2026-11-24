import { checkChips, chipsFor } from './retro-chips';

describe('retro chips', () => {
  it('lists the four good and four change chips for each role', () => {
    expect(chipsFor('CREATOR')).toEqual({
      good: ['FREEDOM', 'FAST_FEEDBACK', 'ACCURATE_INFO', 'PAYMENT_PROMISE'],
      change: [
        'DELIVERY',
        'TRIAL_PERIOD',
        'REVISION_COUNT',
        'CREATOR_RESPONSE_SPEED',
      ],
    });
    expect(chipsFor('COMMISSIONER')).toEqual({
      good: ['QUALITY', 'ON_SCHEDULE', 'COMMUNICATION', 'UNDERSTANDING'],
      change: [
        'SCHEDULE',
        'REVISION_PROCESS',
        'COMMISSIONER_RESPONSE_SPEED',
        'TERMS',
      ],
    });
  });

  it('never shares a chip between the two roles', () => {
    const creator = chipsFor('CREATOR');
    const commissioner = chipsFor('COMMISSIONER');
    const mine = [...creator.good, ...creator.change];
    const theirs = [...commissioner.good, ...commissioner.change];
    expect(mine.some((chip) => theirs.includes(chip))).toBe(false);
    expect(new Set([...mine, ...theirs]).size).toBe(16);
  });

  it('does not let a caller change the list for the next caller', () => {
    chipsFor('CREATOR').good.push('QUALITY');
    expect(chipsFor('CREATOR').good).toHaveLength(4);
  });

  it('accepts chips of the own role in their own column, once each', () => {
    expect(
      checkChips(
        'CREATOR',
        ['FAST_FEEDBACK', 'FREEDOM', 'FAST_FEEDBACK'],
        ['DELIVERY'],
      ),
    ).toEqual({
      ok: true,
      good: ['FAST_FEEDBACK', 'FREEDOM'],
      change: ['DELIVERY'],
    });
    expect(checkChips('COMMISSIONER', [], [])).toEqual({
      ok: true,
      good: [],
      change: [],
    });
  });

  it('rejects a chip of the other role or in the other column', () => {
    expect(checkChips('CREATOR', ['QUALITY'], []).ok).toBe(false);
    expect(checkChips('COMMISSIONER', [], ['DELIVERY']).ok).toBe(false);
    // 바꾸고 싶은 점의 항목을 잘 맞았던 점에 넣는 것도 거절한다.
    expect(checkChips('CREATOR', ['DELIVERY'], []).ok).toBe(false);
    expect(checkChips('CREATOR', [], ['FREEDOM']).ok).toBe(false);
  });
});
