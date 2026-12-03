import { AppError } from '../../core/common/errors/app-error';
import {
  decodeCursor,
  encodeCursor,
  FeedCandidate,
  orderReels,
} from './reels-order';

const NOW = new Date('2026-12-04T01:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

function post(
  id: string,
  daysOld: number,
  fields: FeedCandidate['fields'] = [],
): FeedCandidate {
  return { id, fields, createdAt: new Date(NOW.getTime() - daysOld * DAY) };
}

describe('orderReels', () => {
  it('puts posts in my industry first, each group newest first', () => {
    const items = [
      post('other-new', 10, ['BEAUTY']),
      post('mine-old', 40, ['FOOD_CAFE']),
      post('mine-new', 20, ['FOOD_CAFE', 'BEAUTY']),
      post('other-old', 30, []),
    ];

    expect(orderReels(items, 'FOOD_CAFE', NOW)).toEqual([
      'mine-new',
      'mine-old',
      'other-new',
      'other-old',
    ]);
  });

  it('breaks ties by id so the order never wobbles', () => {
    const items = [post('b', 20), post('a', 20)];

    expect(orderReels(items, 'FOOD_CAFE', NOW)).toEqual(['a', 'b']);
  });

  it('inserts one post newer than 7 days after every five', () => {
    const old = Array.from({ length: 12 }, (_, i) => post(`old-${i}`, 10 + i));
    const fresh = [post('fresh-0', 1), post('fresh-1', 2), post('fresh-2', 3)];

    const ids = orderReels([...old, ...fresh], 'FOOD_CAFE', NOW);

    // 위치 5, 11(0부터)에 새 콘텐츠가 최근 순으로 들어가고, 일반 콘텐츠가 바닥나면 남은 새 콘텐츠가 끝에 붙는다.
    expect(ids[5]).toBe('fresh-0');
    expect(ids[11]).toBe('fresh-1');
    expect(ids[14]).toBe('fresh-2');
    expect(ids.filter((id) => id.startsWith('old')).slice(0, 5)).toEqual([
      'old-0',
      'old-1',
      'old-2',
      'old-3',
      'old-4',
    ]);
    expect(ids).toHaveLength(15);
  });

  it('appends what is left when one side runs out', () => {
    const onlyFresh = orderReels(
      [post('f1', 2), post('f0', 1)],
      'FOOD_CAFE',
      NOW,
    );
    const fewOld = orderReels(
      [post('o0', 10), post('f0', 1), post('f1', 2)],
      'FOOD_CAFE',
      NOW,
    );

    expect(onlyFresh).toEqual(['f0', 'f1']);
    expect(fewOld).toEqual(['o0', 'f0', 'f1']);
  });

  it('treats a post exactly 7 days old as not fresh', () => {
    const items = [post('exact', 7), post('older', 8), post('fresh', 6.9)];

    // fresh는 새 콘텐츠라 따로 떼이고, 5장이 안 차서 끝에 붙는다. exact는 새 콘텐츠가 아니다.
    expect(orderReels(items, 'FOOD_CAFE', NOW)).toEqual([
      'exact',
      'older',
      'fresh',
    ]);
  });
});

describe('reels cursor', () => {
  it('round-trips a cursor and rejects a garbled one', () => {
    const anchor = new Date('2026-12-04T00:59:59.123Z');
    const cursor = encodeCursor({ cycle: 3, anchor, offset: 20 });

    expect(decodeCursor(cursor)).toEqual({ cycle: 3, anchor, offset: 20 });
    for (const bad of [
      'not-a-cursor',
      '',
      Buffer.from(
        '{"cycle":-1,"anchor":"2026-12-04T00:00:00Z","offset":0}',
      ).toString('base64url'),
      Buffer.from('{"cycle":1,"anchor":"nope","offset":0}').toString(
        'base64url',
      ),
      Buffer.from(
        '{"cycle":1,"anchor":"2026-12-04T00:00:00Z","offset":1.5}',
      ).toString('base64url'),
    ]) {
      expect(() => decodeCursor(bad)).toThrow(AppError);
    }
  });

  it('rejects cycle and offset outside the int32 range', () => {
    const make = (cycle: unknown, offset: unknown, anchor: unknown) =>
      Buffer.from(JSON.stringify({ cycle, offset, anchor })).toString(
        'base64url',
      );
    const ok = '2026-12-04T00:00:00Z';

    expect(decodeCursor(make(2147483647, 2147483647, ok)).cycle).toBe(
      2147483647,
    );
    for (const bad of [
      make(2147483648, 0, ok),
      make(10000000000, 0, ok),
      make(0, 2147483648, ok),
      make(0, 1e21, ok),
      make(0, 0, null),
      make(0, 0, 5),
    ]) {
      expect(() => decodeCursor(bad)).toThrow(AppError);
    }
  });

  it('rejects an anchor outside the years 2000 to 2100', () => {
    const make = (anchor: string) =>
      Buffer.from(JSON.stringify({ cycle: 0, offset: 0, anchor })).toString(
        'base64url',
      );

    expect(decodeCursor(make('2000-01-01T00:00:00Z')).offset).toBe(0);
    for (const bad of [
      '1999-12-31T23:59:59Z',
      '2100-01-01T00:00:00Z',
      '+275760-09-13T00:00:00Z',
      'nope',
    ]) {
      expect(() => decodeCursor(make(bad))).toThrow(AppError);
    }
  });
});
