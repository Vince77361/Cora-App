import { placeKeyOf } from './place-key';

describe('placeKeyOf', () => {
  it('gives the same key regardless of spacing and case', () => {
    expect(placeKeyOf('Han Geureut Ramen', '서울 성동구 성수이로 100')).toBe(
      placeKeyOf('hangeureutramen', '서울성동구  성수이로100'),
    );
  });

  it('gives different keys for different branches', () => {
    expect(placeKeyOf('한그릇 라멘', '서울 성동구 성수이로 100')).not.toBe(
      placeKeyOf('한그릇 라멘', '서울 마포구 양화로 45'),
    );
  });

  it('gives different keys for different names at the same address', () => {
    expect(placeKeyOf('한그릇 라멘', '서울 성동구 성수이로 100')).not.toBe(
      placeKeyOf('한그릇 분식', '서울 성동구 성수이로 100'),
    );
  });

  // 이 키는 DB(naver_place_key)에 저장되고 재검색 비교에 쓰인다. 접두사나 정규화를 바꾸면
  // 이미 등록된 가게와 키가 갈려 중복 방지가 조용히 깨지므로 값을 고정해 둔다.
  it('keeps a fixed key for a known name and address', () => {
    expect(placeKeyOf('한그릇 라멘', '서울 성동구 성수이로 100')).toBe(
      '583b265d590a074b5d3b224c9dd3799b',
    );
  });

  it('returns 32 lowercase hex characters', () => {
    expect(placeKeyOf('한그릇 라멘', '서울 성동구 성수이로 100')).toMatch(
      /^[0-9a-f]{32}$/,
    );
  });
});
