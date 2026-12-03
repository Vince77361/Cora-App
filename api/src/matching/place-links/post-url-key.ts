// 후기 글 주소를 한 꼴로 맞춘 키로 바꾼다(설계 4.3, 8.2). 같은 글이 `m.blog`, 추적용 질의, PostView 꼴로 와도
// 같은 키가 되어야 "아니에요"라고 한 글을 다시 묻지 않고, 한 글이 두 가게에 따로 붙지 않는다.
// 순수 함수라 DB나 시각을 모른다. 맞출 수 없는 주소는 null이고, 부르는 쪽은 판정을 건너뛴다.
// 네이버 블로그 꼴은 core의 SNS 글 주소 해석기(`parseSnsPostUrl`)와 같다. 다만 이 키는 개발용 가짜 글 주소
// (글 번호 자리에 숫자 아닌 이름이 오는 것)도 같은 꼴로 받아야 해서 글 번호 규칙만 느슨하다.
const MAX_LENGTH = 2000;
// DB의 external_id CHECK(500자)와 같다. 정규화한 키가 이보다 길면 저장할 수 없다.
const KEY_MAX_LENGTH = 500;

const NAVER_BLOG_HOSTS = ['blog.naver.com', 'm.blog.naver.com'];
const TISTORY_HOST = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+tistory\.com$/;
const NAVER_BLOG_ID = /^[A-Za-z0-9_-]+$/;
const NAVER_LOG_NO = /^[A-Za-z0-9_-]{1,64}$/;
const NUMERIC = /^[0-9]+$/;
const NAVER_POST_VIEW_PATHS = ['/PostView.naver', '/PostView.nhn'];
// `/{첫 조각}`이 블로그 ID가 아니라 기능 경로인 것들(소문자 비교).
const NAVER_RESERVED_FIRST_SEGMENTS = [
  'postview',
  'postlist',
  'bloghome',
  'prologue',
  'my',
];

// `new URL`은 `..`를 미리 접어 버리므로 파싱 전에 원문 경로를 본다.
function hasUnsafePath(raw: string): boolean {
  if (/[\s\\]/.test(raw)) return true;
  const rawPath = raw.split(/[?#]/, 1)[0];
  return (
    rawPath.includes('..') ||
    /%2e/i.test(rawPath) ||
    /(^|\/)\.(\/|$)/.test(rawPath)
  );
}

// 끝 슬래시 하나만 허용하고 경로 조각을 돌려준다. 빈 조각이 남으면 모양이 틀린 주소라 null이다.
function pathSegments(path: string): string[] | null {
  const trimmed =
    path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  const segments = trimmed.split('/').slice(1);
  return segments.some((s) => s === '') ? null : segments;
}

// 숫자 글 번호는 앞자리 0을 뗀다(`0123`과 `123`은 같은 글). 전부 0이면 글 번호가 될 수 없다.
function logNoOf(raw: string): string | null {
  if (!NAVER_LOG_NO.test(raw)) return null;
  if (!NUMERIC.test(raw)) return raw;
  const stripped = raw.replace(/^0+/, '');
  return stripped === '' ? null : stripped;
}

function naverKey(rawBlogId: string, rawLogNo: string): string | null {
  if (!NAVER_BLOG_ID.test(rawBlogId)) return null;
  const blogId = rawBlogId.toLowerCase();
  if (NAVER_RESERVED_FIRST_SEGMENTS.includes(blogId)) return null;
  const logNo = logNoOf(rawLogNo);
  return logNo === null ? null : `https://blog.naver.com/${blogId}/${logNo}`;
}

function naverBlogKey(parsed: URL, segments: string[]): string | null {
  if (NAVER_POST_VIEW_PATHS.includes(parsed.pathname)) {
    // 같은 키가 두 번 오면 어느 쪽이 맞는지 알 수 없어 받지 않는다.
    const blogIds = parsed.searchParams.getAll('blogId');
    const logNos = parsed.searchParams.getAll('logNo');
    if (blogIds.length !== 1 || logNos.length !== 1) return null;
    return naverKey(blogIds[0], logNos[0]);
  }
  if (segments.length !== 2) return null;
  return naverKey(segments[0], segments[1]);
}

export function canonicalReviewPostUrl(url: string): string | null {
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
  // 아이디·비밀번호나 포트가 붙은 주소는 받지 않는다(`blog.naver.com@다른곳` 같은 속임수를 함께 막는다).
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
  // new URL이 호스트를 소문자로 바꿔 준다.
  const host = parsed.hostname;
  let key: string | null = null;
  if (NAVER_BLOG_HOSTS.includes(host)) {
    key = naverBlogKey(parsed, segments);
  } else if (TISTORY_HOST.test(host)) {
    // 티스토리는 `/{글 번호}`나 `/entry/{제목}` 꼴이다. 질의와 `#`은 버리고 경로는 그대로 둔다(제목은 대소문자를 구분한다).
    key = parsed.pathname === '/' ? null : `https://${host}${parsed.pathname}`;
    if (key !== null && key.endsWith('/')) key = key.slice(0, -1);
  }
  return key !== null && key.length <= KEY_MAX_LENGTH ? key : null;
}
