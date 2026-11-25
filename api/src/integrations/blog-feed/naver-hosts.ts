import { decodeXmlEntities, findTagEnd } from './naver-rss-parser';

// RSS를 읽는 유일한 호스트. 주소는 서버가 아이디로만 만든다(설계 Ruling 25).
export const NAVER_RSS_HOST = 'rss.blog.naver.com';

// 사진을 받아도 되는 네이버 블로그 이미지 호스트(설계 5-2.5). 정확히 같은 이름만 통과한다 — 접미사로 비교하면
// pstatic.net.evil.example 같은 이름이 끼어든다. 실제 RSS에 나오는 호스트는 계획 2 Task 7에서 확인해 확정한다.
export const NAVER_BLOG_IMAGE_HOSTS: ReadonlySet<string> = new Set([
  'blogthumb.pstatic.net',
  'postfiles.pstatic.net',
  'blogfiles.pstatic.net',
  'mblogthumb-phinf.pstatic.net',
  'blogpfthumb-phinf.pstatic.net',
]);

// 사진 주소로 받아도 되는지. https·허용 호스트·기본 포트·사용자 정보 없음일 때만이다(safeGet의 검사와 같은 규칙).
export function parseAllowedImageUrl(value: string): URL | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    !NAVER_BLOG_IMAGE_HOSTS.has(url.hostname)
  ) {
    return null;
  }
  return url;
}

const IMAGE_ATTRS = new Set(['src', 'data-lazy-src']);
// 이름(=값)? 꼴의 속성. 따옴표 없는 값은 브라우저처럼 공백·'>' 전까지 읽는다(쿼리의 '='도 값에 든다).
const ATTR_RE =
  /([^\s"'=<>/`]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g;

// 글 본문 HTML에서 사진 주소를 뽑는다. <img>의 src와 data-lazy-src만 보고(네이버가 늦게 불러오는 사진을 이 속성에 둔다),
// 허용 호스트의 https 주소만 중복 없이 max장까지 남긴다. HTML을 해석·실행하지 않고 글자로만 훑는다.
export function extractImageUrls(html: string, max = 10): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  // 원문에서 대소문자 없이 찾는다. 소문자 사본(toLowerCase)의 위치를 원문에 쓰면 'İ'처럼 소문자가 되며 길이가 바뀌는 글자 뒤에서 어긋난다.
  const imgOpen = /<img/gi;
  let from = 0;
  while (urls.length < max) {
    imgOpen.lastIndex = from;
    const start = imgOpen.exec(html)?.index ?? -1;
    if (start < 0) break;
    const next = html.charAt(start + 4);
    const end = findTagEnd(html, start + 4);
    from = end < 0 ? html.length : end + 1;
    // <imgx 같은 다른 태그는 건너뛴다.
    if (next !== '' && !/[\s/>]/.test(next)) continue;
    const attrText = html.slice(start + 4, end < 0 ? html.length : end);
    for (const match of attrText.matchAll(ATTR_RE)) {
      const name = match[1].toLowerCase();
      const raw = match[2] ?? match[3] ?? match[4];
      if (!IMAGE_ATTRS.has(name) || raw === undefined) continue;
      const url = parseAllowedImageUrl(decodeXmlEntities(raw.trim()));
      if (url === null || seen.has(url.href)) continue;
      seen.add(url.href);
      urls.push(url.href);
      if (urls.length >= max) break;
    }
  }
  return urls;
}
