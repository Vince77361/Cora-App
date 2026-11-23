import { placeKeyOf } from './place-key';

describe('placeKeyOf', () => {
  it('gives the same key regardless of spacing and case', () => {
    expect(placeKeyOf('Han Geureut Ramen', '서울 성동구 성수이로 100')).toBe(
      placeKeyOf('hangeureutramen', '서울성동구  성수이로100'),
    );
  });

  it('gives different keys for different branches', () => {
    expect(
      placeKeyOf(
        '한그릇 라멘 성수점',
        '서울특별시 성동구 성수이로 100 (성수동2가)',
      ),
    ).not.toBe(
      placeKeyOf('한그릇 라멘 합정점', '서울특별시 마포구 양화로 45 (합정동)'),
    );
  });

  it('gives different keys for different names at the same address', () => {
    expect(
      placeKeyOf(
        '한그릇 라멘 성수점',
        '서울특별시 성동구 성수이로 100 (성수동2가)',
      ),
    ).not.toBe(
      placeKeyOf('한그릇 분식', '서울특별시 성동구 성수이로 100 (성수동2가)'),
    );
  });

  // 가짜 견본이 실제 응답 모양(이름에 지점 꼬리, 정식 시·도 이름과 괄호 동네 주소)으로 바뀌어 입력과 값을 함께 갱신했다.
  // 이 키는 DB(naver_place_key)에 저장되고 재검색 비교에 쓰인다. 접두사나 정규화를 바꾸면
  // 이미 등록된 가게와 키가 갈려 중복 방지가 조용히 깨지므로 값을 고정해 둔다.
  it('keeps a fixed key for a known name and address', () => {
    expect(
      placeKeyOf(
        '한그릇 라멘 성수점',
        '서울특별시 성동구 성수이로 100 (성수동2가)',
      ),
    ).toBe('ead4d6e70a094c7c7bb2382ea4d5e90b');
  });

  it('returns 32 lowercase hex characters', () => {
    expect(
      placeKeyOf(
        '한그릇 라멘 성수점',
        '서울특별시 성동구 성수이로 100 (성수동2가)',
      ),
    ).toMatch(/^[0-9a-f]{32}$/);
  });
});
