// 티스토리 블로그 이름의 꼴과 RSS 호스트. 사용자가 붙여 넣은 주소로는 바깥 요청을 만들지 않고,
// 이 파일이 검증한 이름으로만 호스트를 만든다(SSRF 방지: 점·슬래시·물음표 같은 글자가 들어갈 틈이 없어야 한다).
export const TISTORY_ROOT_DOMAIN = 'tistory.com';

// 소문자·숫자·하이픈. 처음과 끝은 하이픈이 아니다(DNS 라벨 규칙). 최대 32자.
const TISTORY_NAME = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
// 블로그가 아니라 서비스가 쓰는 이름.
const RESERVED_NAMES: ReadonlySet<string> = new Set(['www']);

export function isTistoryName(name: string): boolean {
  return (
    typeof name === 'string' &&
    TISTORY_NAME.test(name) &&
    !RESERVED_NAMES.has(name)
  );
}

// 검증을 통과한 이름의 호스트(`{name}.tistory.com`). 이름이 틀리면 null이다.
export function tistoryHostOf(name: string): string | null {
  return isTistoryName(name) ? `${name}.${TISTORY_ROOT_DOMAIN}` : null;
}

// 호스트에서 이름을 읽는다. `{name}.tistory.com` 정확히 한 단계만 받는다(하위 도메인·접미사 속임수는 null).
export function tistoryNameOfHost(host: string): string | null {
  const suffix = `.${TISTORY_ROOT_DOMAIN}`;
  if (typeof host !== 'string' || !host.endsWith(suffix)) return null;
  const name = host.slice(0, -suffix.length);
  return isTistoryName(name) ? name : null;
}
