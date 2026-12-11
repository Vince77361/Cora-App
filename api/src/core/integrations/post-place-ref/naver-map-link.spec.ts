import { naverPlaceIdFromUrl } from './naver-map-link';

describe('naverPlaceIdFromUrl', () => {
  it('reads the place id from an entry, mobile and pc place address', () => {
    expect(
      naverPlaceIdFromUrl('https://map.naver.com/p/entry/place/1234567890'),
    ).toBe('1234567890');
    expect(
      naverPlaceIdFromUrl(
        'https://map.naver.com/p/entry/place/1234567890?c=15.00,0,0,0,dh',
      ),
    ).toBe('1234567890');
    // 검색 결과에서 장소를 연 채로 복사한 주소
    expect(
      naverPlaceIdFromUrl(
        'https://map.naver.com/p/search/%ED%95%9C%EA%B7%B8%EB%A6%87/place/1234567890?c=15.00,0,0,0,dh',
      ),
    ).toBe('1234567890');
    expect(
      naverPlaceIdFromUrl(
        'https://map.naver.com/p/search/한그릇 라멘/place/1234567890',
      ),
    ).toBe('1234567890');
    // 예전 v5 꼴
    expect(
      naverPlaceIdFromUrl('https://map.naver.com/v5/entry/place/1234567890'),
    ).toBe('1234567890');
    expect(
      naverPlaceIdFromUrl(
        'https://m.place.naver.com/restaurant/1234567890/home',
      ),
    ).toBe('1234567890');
    expect(
      naverPlaceIdFromUrl('https://m.place.naver.com/place/1234567890'),
    ).toBe('1234567890');
    expect(
      naverPlaceIdFromUrl('https://pcmap.place.naver.com/cafe/1234567890'),
    ).toBe('1234567890');
  });

  it('returns null for a search address or a host outside the list', () => {
    expect(
      naverPlaceIdFromUrl('https://map.naver.com/p/search/한그릇 라멘'),
    ).toBeNull();
    // 검색 주소 끝의 숫자는 플레이스 ID가 아니다.
    expect(
      naverPlaceIdFromUrl('https://map.naver.com/p/search/12345'),
    ).toBeNull();
    // `place` 마디가 있어도 /p/entry 나 /p/search/{검색어} 밑이 아니면 ID로 믿지 않는다.
    expect(
      naverPlaceIdFromUrl('https://map.naver.com/p/search/place/1234567890'),
    ).toBeNull();
    expect(
      naverPlaceIdFromUrl('https://map.naver.com/place/1234567890'),
    ).toBeNull();
    expect(
      naverPlaceIdFromUrl('https://map.naver.com/p/other/place/1234567890'),
    ).toBeNull();
    expect(
      naverPlaceIdFromUrl('https://map.naver.com/p/entry/xplace/1234567890'),
    ).toBeNull();
    expect(naverPlaceIdFromUrl('https://evil.com/place/1234567890')).toBeNull();
    expect(
      naverPlaceIdFromUrl('https://map.naver.com.evil.com/p/entry/place/1'),
    ).toBeNull();
    expect(
      naverPlaceIdFromUrl('http://map.naver.com/p/entry/place/1234567890'),
    ).toBeNull();
    expect(naverPlaceIdFromUrl('not a url')).toBeNull();
    expect(
      naverPlaceIdFromUrl(
        'https://map.naver.com/p/entry/place/' + '1'.repeat(21),
      ),
    ).toBeNull();
  });
});
