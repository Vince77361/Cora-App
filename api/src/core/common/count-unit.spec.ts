import { countUnitOf, rateDivisorOf } from './count-unit';

describe('countUnitOf', () => {
  it('counts a blog post by clicks', () => {
    expect(countUnitOf('BLOG')).toBe('CLICK');
  });

  it('counts video formats by views', () => {
    expect(countUnitOf('SHORTS')).toBe('VIEW');
    expect(countUnitOf('REELS')).toBe('VIEW');
  });

  it('counts the other formats by views as before', () => {
    expect(countUnitOf('CARD_NEWS')).toBe('VIEW');
    expect(countUnitOf('TIKTOK_VIDEO')).toBe('VIEW');
    expect(countUnitOf('THREADS_POST')).toBe('VIEW');
  });
});

describe('rateDivisorOf', () => {
  it('divides a per-thousand rate for views and leaves a per-click rate whole', () => {
    expect(rateDivisorOf('VIEW')).toBe(1000);
    expect(rateDivisorOf('CLICK')).toBe(1);
  });
});
