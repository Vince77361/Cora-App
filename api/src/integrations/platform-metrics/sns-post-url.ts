import type { PostRef } from './sns-platform';

// 사용자가 붙여 넣은 게시물 주소를 플랫폼·정규화 키·정규화 주소로 해석한다.
// 순수 함수라 시각이나 DB를 모른다. 같은 게시물이 어떤 표기로 와도 같은 postKey와 url이 되어야
// 같은 게시물을 두 번 연결하거나 다른 사람의 게시물로 바꿔치는 일을 막을 수 있다.
const MAX_LENGTH = 2000;

const INSTAGRAM_HOSTS = ['instagram.com', 'www.instagram.com'];
// 틱톡은 단축 주소(vm·vt)와 m. 호스트를 받지 않는다. 처리 방법이 설계에 없어 가장 엄격하게 null이다.
const TIKTOK_HOSTS = ['tiktok.com', 'www.tiktok.com'];
const THREADS_HOSTS = [
  'threads.com',
  'www.threads.com',
  'threads.net',
  'www.threads.net',
];
const NAVER_BLOG_HOSTS = ['blog.naver.com', 'm.blog.naver.com'];

const CODE = /^[A-Za-z0-9_-]+$/;
const HANDLE = /^[A-Za-z0-9._]+$/;
const TIKTOK_ID = /^[0-9]{1,25}$/;
const NAVER_BLOG_ID = /^[A-Za-z0-9_-]+$/;
const NAVER_LOG_NO = /^[0-9]{1,20}$/;

// 네이버 블로그의 `/{첫 조각}`이 블로그 ID가 아니라 기능 경로인 것들(소문자 비교).
// 점이 든 이름(PostView.naver 등)은 ID 정규식이 이미 막는다. 점 없는 기능 경로만 여기서 막는다.
const NAVER_RESERVED_FIRST_SEGMENTS = [
  'postview',
  'postlist',
  'bloghome',
  'prologue',
  'my',
];
const NAVER_POST_VIEW_PATHS = ['/PostView.naver', '/PostView.nhn'];

// `new URL`은 `..`를 미리 접어 버려 `/p/x/../abc/`가 `/p/abc/`로 바뀐다.
// 파싱 전에 원문 경로 부분을 봐야 경로 속임수를 걸러낼 수 있다.
function hasUnsafePath(raw: string): boolean {
  if (/[\s\\]/.test(raw)) return true;
  const rawPath = raw.split(/[?#]/, 1)[0];
  return rawPath.includes('..') || /%2e/i.test(rawPath);
}

// 끝 슬래시 하나만 허용하고, 앞쪽 빈 조각을 뺀 경로 조각을 돌려준다.
// `//`처럼 빈 조각이 남으면 모양이 틀린 주소라 null이다.
function pathSegments(path: string): string[] | null {
  const trimmed =
    path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  const segments = trimmed.split('/').slice(1);
  return segments.some((s) => s === '') ? null : segments;
}

function parseInstagram(segments: string[]): PostRef | null {
  const [kind, code] = segments;
  if (segments.length !== 2 || (kind !== 'reel' && kind !== 'p')) return null;
  if (!CODE.test(code)) return null;
  return {
    platform: 'INSTAGRAM',
    postKey: code,
    url: `https://www.instagram.com/${kind}/${code}/`,
  };
}

function parseTikTok(segments: string[]): PostRef | null {
  const [user, video, id] = segments;
  if (segments.length !== 3 || video !== 'video') return null;
  if (!user.startsWith('@') || !HANDLE.test(user.slice(1))) return null;
  if (!TIKTOK_ID.test(id)) return null;
  return {
    platform: 'TIKTOK',
    postKey: id,
    url: `https://www.tiktok.com/${user}/video/${id}`,
  };
}

function parseThreads(segments: string[]): PostRef | null {
  if (segments.length === 3) {
    const [user, post, code] = segments;
    if (
      post !== 'post' ||
      !user.startsWith('@') ||
      !HANDLE.test(user.slice(1))
    ) {
      return null;
    }
    if (!CODE.test(code)) return null;
    return {
      platform: 'THREADS',
      postKey: code,
      url: `https://www.threads.com/${user}/post/${code}`,
    };
  }
  if (segments.length === 2 && segments[0] === 't' && CODE.test(segments[1])) {
    return {
      platform: 'THREADS',
      postKey: segments[1],
      url: `https://www.threads.com/t/${segments[1]}`,
    };
  }
  return null;
}

function naverRef(blogId: string, logNo: string): PostRef | null {
  if (!NAVER_BLOG_ID.test(blogId) || !NAVER_LOG_NO.test(logNo)) return null;
  return {
    platform: 'NAVER_BLOG',
    postKey: `${blogId}/${logNo}`,
    url: `https://blog.naver.com/${blogId}/${logNo}`,
  };
}

function parseNaverBlog(parsed: URL, segments: string[]): PostRef | null {
  if (NAVER_POST_VIEW_PATHS.includes(parsed.pathname)) {
    // 같은 키가 두 번 오면 어느 쪽이 맞는지 알 수 없어 받지 않는다.
    const blogIds = parsed.searchParams.getAll('blogId');
    const logNos = parsed.searchParams.getAll('logNo');
    if (blogIds.length !== 1 || logNos.length !== 1) return null;
    return naverRef(blogIds[0], logNos[0]);
  }
  if (segments.length !== 2) return null;
  const [blogId, logNo] = segments;
  if (NAVER_RESERVED_FIRST_SEGMENTS.includes(blogId.toLowerCase())) return null;
  return naverRef(blogId, logNo);
}

export function parseSnsPostUrl(url: string): PostRef | null {
  if (typeof url !== 'string' || url.length === 0 || url.length > MAX_LENGTH) {
    return null;
  }
  if (hasUnsafePath(url)) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  // 아이디·비밀번호나 포트가 붙은 주소는 받지 않는다(`instagram.com@다른곳` 같은 속임수를 함께 막는다).
  if (
    parsed.protocol !== 'https:' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.port !== ''
  ) {
    return null;
  }
  const segments = pathSegments(parsed.pathname);
  if (segments === null) return null;
  const host = parsed.hostname;
  if (INSTAGRAM_HOSTS.includes(host)) return parseInstagram(segments);
  if (TIKTOK_HOSTS.includes(host)) return parseTikTok(segments);
  if (THREADS_HOSTS.includes(host)) return parseThreads(segments);
  if (NAVER_BLOG_HOSTS.includes(host)) return parseNaverBlog(parsed, segments);
  // 유튜브·티스토리 등 그 밖의 호스트는 이 해석기의 범위가 아니다.
  return null;
}
