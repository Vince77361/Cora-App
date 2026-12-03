import type { PlaceCandidate } from '../../core/integrations/place-search/place-search.port';
import { filledFieldsFor, removeFilledOnEdit } from './naver-fill';

const ALL = ['name', 'category', 'industry', 'address', 'region'];

function candidate(over: Partial<PlaceCandidate> = {}): PlaceCandidate {
  return {
    placeKey: 'a'.repeat(32),
    name: '한그릇 라멘',
    category: '라멘',
    industry: 'FOOD_CAFE',
    address: '서울 성동구 성수이로 100',
    neighborhood: '성수동2가',
    regionSido: '서울특별시',
    regionSigungu: '성동구',
    branchLabel: '성수점',
    latitude: 37.5446,
    longitude: 127.0557,
    telephone: null,
    mapLink: 'https://map.naver.com/p/search/x',
    ...over,
  };
}

describe('removeFilledOnEdit', () => {
  it('removes name when the name is edited', () => {
    expect(removeFilledOnEdit(ALL, { name: '새 이름' })).toEqual([
      'category',
      'industry',
      'address',
      'region',
    ]);
  });

  it('removes category, industry and address when each is edited', () => {
    expect(removeFilledOnEdit(ALL, { category: null })).not.toContain(
      'category',
    );
    expect(removeFilledOnEdit(ALL, { industry: 'BEAUTY' })).not.toContain(
      'industry',
    );
    expect(removeFilledOnEdit(ALL, { address: '다른 주소' })).not.toContain(
      'address',
    );
  });

  it('maps neighborhood, sido and sigungu edits to region', () => {
    for (const edited of [
      { neighborhood: '합정동' },
      { regionSido: '경기도' },
      { regionSigungu: '마포구' },
    ]) {
      expect(removeFilledOnEdit(ALL, edited)).toEqual([
        'name',
        'category',
        'industry',
        'address',
      ]);
    }
  });

  it('leaves other entries untouched', () => {
    expect(removeFilledOnEdit(ALL, { hours: '11시', intro: '소개' })).toEqual(
      ALL,
    );
    expect(removeFilledOnEdit(ALL, {})).toEqual(ALL);
    expect(removeFilledOnEdit([], { name: '이름' })).toEqual([]);
  });

  it('does not treat an undefined key as an edit', () => {
    expect(removeFilledOnEdit(ALL, { name: undefined })).toEqual(ALL);
  });

  it('does not change the list it was given', () => {
    const filled = [...ALL];
    removeFilledOnEdit(filled, { name: '새 이름' });
    expect(filled).toEqual(ALL);
  });
});

describe('filledFieldsFor', () => {
  it('lists every field a full candidate fills', () => {
    expect(filledFieldsFor(candidate())).toEqual(ALL);
  });

  it('leaves out category when there is none', () => {
    expect(filledFieldsFor(candidate({ category: null }))).not.toContain(
      'category',
    );
  });

  it('leaves out industry when the guess is null', () => {
    expect(filledFieldsFor(candidate({ industry: null }))).not.toContain(
      'industry',
    );
  });

  it('leaves out region only when sido, sigungu and neighborhood are all missing', () => {
    const none = {
      regionSido: null,
      regionSigungu: null,
      neighborhood: null,
    };
    expect(filledFieldsFor(candidate(none))).not.toContain('region');
    expect(
      filledFieldsFor(candidate({ ...none, neighborhood: '성수동2가' })),
    ).toContain('region');
    expect(
      filledFieldsFor(candidate({ ...none, regionSigungu: '성동구' })),
    ).toContain('region');
    expect(
      filledFieldsFor(candidate({ ...none, regionSido: '서울특별시' })),
    ).toContain('region');
  });
});
