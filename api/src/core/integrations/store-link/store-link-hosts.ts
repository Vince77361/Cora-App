import { isIP } from 'node:net';

// 가게 링크 분석이 직접 내려받아도 되는 호스트(정확히 같은 이름만). 접미사로 비교하면 map.naver.com.evil.example 같은 이름이 끼어든다.
// 사장님이 넣는 주소(source-link-rules.ts)와 그 주소가 넘겨 주는 리다이렉트 목적지를 함께 덮는다.
// 목적지 호스트(m.map·place·m.place)는 실제 링크로 확인하기 전의 추정이라 스테이징에서 고친다 — docs/integrations/store-link.md.
export const DEFAULT_STORE_LINK_ALLOWED_HOSTS: readonly string[] = [
  'map.naver.com',
  'm.map.naver.com',
  'place.naver.com',
  'm.place.naver.com',
  'naver.me',
  'catchtable.co.kr',
  'app.catchtable.co.kr',
  'instagram.com',
  'www.instagram.com',
];

const HOST_NAME =
  /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

// STORE_LINK_ALLOWED_HOSTS(쉼표 구분)를 읽는다. 비면 기본 목록이다.
// 와일드카드·IP·포트·경로가 든 항목은 시작할 때 거부한다 — 운영자가 오타로 허용 범위를 넓히지 못하게.
export function parseAllowedHosts(
  raw: string | undefined,
): ReadonlySet<string> {
  const entries = (raw ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== '');
  if (entries.length === 0) return new Set(DEFAULT_STORE_LINK_ALLOWED_HOSTS);
  for (const entry of entries) {
    if (isIP(entry) !== 0 || !HOST_NAME.test(entry)) {
      throw new Error(
        'STORE_LINK_ALLOWED_HOSTS에는 정확한 호스트 이름만 쉼표로 적을 수 있어요(와일드카드·IP·포트·경로 불가).',
      );
    }
  }
  return new Set(entries);
}
