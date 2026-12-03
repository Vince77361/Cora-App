import { FakePostPlaceRefAdapter } from './fake-post-place-ref.adapter';
import { PostPlaceRefError } from './post-place-ref.port';

const blog = (path: string) => ({
  platform: 'NAVER_BLOG' as const,
  url: `https://blog.naver.com/cora_sample/${path}`,
});

// 코어가 matching 모듈을 import하지 않도록 시험에서도 거리를 따로 구한다.
function meters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

describe('FakePostPlaceRefAdapter', () => {
  const adapter = new FakePostPlaceRefAdapter();

  it('returns the sample place with its naver id for a place-auto link', async () => {
    const refs = await adapter.extract(blog('place-auto'));
    expect(refs).toEqual([
      {
        source: 'NAVER_PLACE',
        externalId: '1000000001',
        name: '한그릇 라멘 성수점',
        roadAddress: '서울특별시 성동구 성수이로 100 (성수동2가)',
        latitude: 37.5446,
        longitude: 127.0557,
        phone: '0212345678',
        mentionedHandles: [],
      },
    ]);
  });

  it('returns a similar name 40m away without an id for a place-confirm link', async () => {
    const [ref, ...rest] = await adapter.extract(blog('place-confirm'));
    expect(rest).toHaveLength(0);
    expect(ref.source).toBeNull();
    expect(ref.externalId).toBeNull();
    expect(ref.name).toBe('한그릇라멘 성수');
    const distance = meters(
      { latitude: 37.5446, longitude: 127.0557 },
      { latitude: ref.latitude!, longitude: ref.longitude! },
    );
    expect(distance).toBeGreaterThan(30);
    expect(distance).toBeLessThan(50);
  });

  it('returns the 합정 branch for a place-other link', async () => {
    const refs = await adapter.extract(blog('place-other'));
    expect(refs).toHaveLength(1);
    expect(refs[0].name).toBe('한그릇 라멘 합정점');
    expect(refs[0].roadAddress).toBe('서울특별시 마포구 양화로 45 (합정동)');
    expect(refs[0].latitude).toBe(37.5496);
    expect(refs[0].longitude).toBe(127.0495);
  });

  it('returns an empty list for place-none and throws unavailable for place-fail', async () => {
    expect(await adapter.extract(blog('place-none'))).toEqual([]);
    // 견본 단어가 없는 글도 빈 목록이다(오류 아님).
    expect(await adapter.extract(blog('plain'))).toEqual([]);
    await expect(adapter.extract(blog('place-fail'))).rejects.toMatchObject({
      name: 'PostPlaceRefError',
      kind: 'unavailable',
    });
    await expect(adapter.extract(blog('place-fail'))).rejects.toBeInstanceOf(
      PostPlaceRefError,
    );
  });

  it('reads an instagram caption the same way', async () => {
    const refs = await adapter.extract({
      platform: 'INSTAGRAM',
      post: {
        id: 'ig-1',
        kind: 'PHOTO',
        caption: '오늘의 라멘 place-auto',
        thumbnailUrl: 'https://example.com/a.jpg',
        durationSec: null,
        sizeBytes: null,
      },
    });
    expect(refs).toHaveLength(1);
    expect(refs[0].externalId).toBe('1000000001');
  });

  it('gives different place ids for different naver.me links', async () => {
    const a = await adapter.naverPlaceIdOf('https://naver.me/AbCd1234');
    const b = await adapter.naverPlaceIdOf('https://naver.me/WxYz5678');
    expect(a).toMatch(/^1\d{1,10}$/);
    expect(b).toMatch(/^1\d{1,10}$/);
    expect(a).not.toBe(b);
    // 같은 링크는 늘 같은 ID다.
    expect(await adapter.naverPlaceIdOf('https://naver.me/AbCd1234')).toBe(a);
  });

  it('gives the sample id for naver.me/place-auto and reads real place addresses', async () => {
    expect(await adapter.naverPlaceIdOf('https://naver.me/place-auto')).toBe(
      '1000000001',
    );
    expect(
      await adapter.naverPlaceIdOf('https://map.naver.com/p/entry/place/777'),
    ).toBe('777');
    expect(
      await adapter.naverPlaceIdOf('https://map.naver.com/p/search/라멘'),
    ).toBeNull();
    expect(await adapter.naverPlaceIdOf('https://evil.com/place/1')).toBeNull();
  });

  it('returns the sample place for a map link that carries the sample id', async () => {
    const expected = {
      source: 'NAVER_PLACE',
      externalId: '1000000001',
      name: '한그릇 라멘 성수점',
      roadAddress: '서울특별시 성동구 성수이로 100 (성수동2가)',
      latitude: 37.5446,
      longitude: 127.0557,
      phone: '0212345678',
      mentionedHandles: [],
    };
    expect(await adapter.placeOf('https://naver.me/place-auto')).toEqual(
      expected,
    );
    expect(
      await adapter.placeOf('https://map.naver.com/p/entry/place/1000000001'),
    ).toEqual(expected);
  });

  it('reads no place from any other map link', async () => {
    expect(await adapter.placeOf('https://naver.me/AbCd1234')).toBeNull();
    expect(
      await adapter.placeOf('https://map.naver.com/p/entry/place/777'),
    ).toBeNull();
    expect(
      await adapter.placeOf('https://map.naver.com/p/search/라멘'),
    ).toBeNull();
  });
});
