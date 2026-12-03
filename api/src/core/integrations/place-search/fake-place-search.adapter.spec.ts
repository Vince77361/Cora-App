import { FakePlaceSearchAdapter } from './fake-place-search.adapter';
import { PlaceSearchError, PlaceSearchPort } from './place-search.port';

describe('FakePlaceSearchAdapter', () => {
  const adapter = new FakePlaceSearchAdapter();

  it('is a PlaceSearchPort', () => {
    expect(adapter).toBeInstanceOf(PlaceSearchPort);
  });

  it('returns the Seongsu and Hapjeong branches for 한그릇 라멘', async () => {
    const result = await adapter.search('한그릇 라멘');
    expect(result.map((c) => [c.name, c.branchLabel])).toEqual([
      ['한그릇 라멘 성수점', '성수점'],
      ['한그릇 라멘 합정점', '합정점'],
    ]);
    expect(result[0]).toMatchObject({
      category: '라멘',
      industry: 'FOOD_CAFE',
      address: '서울특별시 성동구 성수이로 100 (성수동2가)',
      neighborhood: '성수동2가',
      regionSido: '서울특별시',
      regionSigungu: '성동구',
    });
    expect(result[1]).toMatchObject({
      address: '서울특별시 마포구 양화로 45 (합정동)',
      neighborhood: '합정동',
      regionSigungu: '마포구',
    });
    expect(new Set(result.map((c) => c.placeKey)).size).toBe(2);
  });

  it('gives only the Seongsu branch a telephone sample', async () => {
    const result = await adapter.search('한그릇');
    expect(result.map((c) => c.telephone)).toEqual(['0212345678', null, null]);
  });

  it('matches by part of the sample name', async () => {
    const result = await adapter.search('한그릇');
    expect(result.map((c) => c.name)).toEqual([
      '한그릇 라멘 성수점',
      '한그릇 라멘 합정점',
      '한그릇 분식',
    ]);
  });

  it('keeps the tail in the name and the label equal to its last word', async () => {
    for (const c of await adapter.search('')) {
      if (c.branchLabel === null) continue;
      expect(c.name.endsWith(` ${c.branchLabel}`)).toBe(true);
    }
    const [bunsik] = await adapter.search('한그릇 분식');
    expect(bunsik.branchLabel).toBeNull();
  });

  it('filters by area', async () => {
    const result = await adapter.search('한그릇 라멘', '합정');
    expect(result.map((c) => c.branchLabel)).toEqual(['합정점']);
    expect(await adapter.search('한그릇 라멘', '해운대')).toEqual([]);
  });

  it('returns candidates in a valid shape with Korean coordinates', async () => {
    const result = await adapter.search('달빛');
    expect(result).toHaveLength(1);
    expect(result[0].industry).toBe('ALCOHOL');
    for (const c of await adapter.search('')) {
      expect(c.latitude).toBeGreaterThanOrEqual(33);
      expect(c.latitude).toBeLessThanOrEqual(39);
      expect(c.longitude).toBeGreaterThanOrEqual(124);
      expect(c.longitude).toBeLessThanOrEqual(132);
      expect(c.mapLink.startsWith('https://map.naver.com/p/search/')).toBe(
        true,
      );
    }
  });

  it('throws PlaceSearchError when the query contains fail', async () => {
    await expect(adapter.search('fail 라멘')).rejects.toBeInstanceOf(
      PlaceSearchError,
    );
    await expect(adapter.search('fail')).rejects.toThrow(
      '네이버에 연결하지 못했어요.',
    );
  });

  it('returns nothing when the query contains none', async () => {
    await expect(adapter.search('none')).resolves.toEqual([]);
    await expect(adapter.search('한그릇 none')).resolves.toEqual([]);
  });

  it('returns nothing for a name that matches no sample', async () => {
    await expect(adapter.search('없는 가게')).resolves.toEqual([]);
  });

  it('gives each branch its own map link even without an area', async () => {
    const [seongsu, hapjeong] = await adapter.search('한그릇 라멘');
    expect(seongsu.mapLink).toBe(
      'https://map.naver.com/p/search/' +
        encodeURIComponent('성수동2가 한그릇 라멘 성수점'),
    );
    expect(hapjeong.mapLink).toBe(
      'https://map.naver.com/p/search/' +
        encodeURIComponent('합정동 한그릇 라멘 합정점'),
    );
    expect(seongsu.mapLink).not.toBe(hapjeong.mapLink);
  });
});
