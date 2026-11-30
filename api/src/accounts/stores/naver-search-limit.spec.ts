import { FakeClock } from '../../../test/support/fake-clock';
import { SlidingWindowLimit } from './naver-search-limit';

describe('SlidingWindowLimit', () => {
  it('allows the limit within a minute and blocks the next call', () => {
    const clock = new FakeClock();
    const limit = new SlidingWindowLimit(10, 60_000, clock);
    for (let i = 0; i < 10; i++) expect(limit.tryTake('u1')).toBe(true);
    expect(limit.tryTake('u1')).toBe(false);
  });

  it('counts each key separately', () => {
    const limit = new SlidingWindowLimit(1, 60_000, new FakeClock());
    expect(limit.tryTake('u1')).toBe(true);
    expect(limit.tryTake('u2')).toBe(true);
    expect(limit.tryTake('u1')).toBe(false);
  });

  it('frees a slot when the oldest call leaves the window', () => {
    const clock = new FakeClock();
    const limit = new SlidingWindowLimit(2, 60_000, clock);
    expect(limit.tryTake('u')).toBe(true);
    clock.advance(30_000);
    expect(limit.tryTake('u')).toBe(true);
    expect(limit.tryTake('u')).toBe(false);
    // 첫 호출은 60초가 지나면 창을 벗어나고, 둘째 호출은 아직 안에 있다.
    clock.advance(30_000);
    expect(limit.tryTake('u')).toBe(true);
    expect(limit.tryTake('u')).toBe(false);
  });

  it('does not count blocked calls against the window', () => {
    const clock = new FakeClock();
    const limit = new SlidingWindowLimit(1, 60_000, clock);
    expect(limit.tryTake('u')).toBe(true);
    for (let i = 0; i < 5; i++) expect(limit.tryTake('u')).toBe(false);
    clock.advance(60_000);
    expect(limit.tryTake('u')).toBe(true);
  });

  it('forgets keys whose calls have all left the window', () => {
    const clock = new FakeClock();
    const limit = new SlidingWindowLimit(1, 60_000, clock);
    for (let i = 0; i < 50; i++) limit.tryTake(`user-${i}`);
    expect(limit.size()).toBe(50);
    clock.advance(61_000);
    limit.tryTake('someone-new');
    expect(limit.size()).toBe(1);
  });
});
