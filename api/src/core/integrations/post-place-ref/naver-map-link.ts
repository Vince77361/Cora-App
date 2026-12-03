// 네이버 지도 링크가 가리키는 플레이스 ID를 뽑는 순수 함수. 실제 어댑터도 리다이렉트 끝 주소에 이것을 쓴다.
// 허용 호스트 밖이거나 https가 아니면 ID가 있어 보여도 null이다(다른 사이트 주소에서 ID를 믿지 않는다).
const MAP_HOST = 'map.naver.com';
const PLACE_HOSTS: ReadonlySet<string> = new Set([
  'm.place.naver.com',
  'pcmap.place.naver.com',
]);

// map.naver.com: /p/entry/place/{id} 꼴만. 검색 주소 끝의 숫자를 ID로 오인하지 않게 `place` 마디를 요구한다.
const MAP_PLACE_PATH = /(?:^|\/)place\/(\d{1,20})(?:\/|$)/;
// m.place·pcmap.place: /{업종}/{id}(/home 등)
const PLACE_PATH = /^\/[A-Za-z]+\/(\d{1,20})(?:\/|$)/;

export function naverPlaceIdFromUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username !== '' || parsed.password !== '') return null;
  const host = parsed.hostname.toLowerCase();
  if (host === MAP_HOST) {
    return MAP_PLACE_PATH.exec(parsed.pathname)?.[1] ?? null;
  }
  if (PLACE_HOSTS.has(host)) {
    return PLACE_PATH.exec(parsed.pathname)?.[1] ?? null;
  }
  return null;
}
