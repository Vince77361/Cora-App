import { countUnitOf, countUnitOfTerms, rateDivisorOf } from './count-unit';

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

describe('countUnitOfTerms', () => {
  it('reads the unit from the format of a terms copy', () => {
    expect(countUnitOfTerms({ format: 'BLOG' })).toBe('CLICK');
    expect(countUnitOfTerms({ format: 'SHORTS' })).toBe('VIEW');
  });

  it('falls back to views without throwing for a broken or empty copy', () => {
    expect(countUnitOfTerms(null)).toBe('VIEW');
    expect(countUnitOfTerms(undefined)).toBe('VIEW');
    expect(countUnitOfTerms('BLOG')).toBe('VIEW');
    expect(countUnitOfTerms({})).toBe('VIEW');
    expect(countUnitOfTerms({ format: 42 })).toBe('VIEW');
  });
});
