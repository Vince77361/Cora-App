import { tistoryNameOfHost } from '../blog-feed/tistory-hosts';
import { parseYoutubeVideoId } from '../youtube/youtube-video-id';
import type { PostRef } from './sns-platform';

// 사용자가 붙여 넣은 게시물 주소를 플랫폼·정규화 키·정규화 주소로 해석한다.
// 순수 함수라 시각이나 DB를 모른다. 같은 게시물은 어떤 표기로 와도 같은 postKey가 된다. 중복 방지에 쓰는 값은
// (platform, postKey)뿐이다. url은 표시용이라 같은 게시물에서도 표기가 남을 수 있다
// (인스타 reel/p, 스레드 /t/ vs /@user/post/, 틱톡 @user). 그래서 url로 중복을 판단하지 않는다.
//
// 정규화 규칙(중복 방지 키의 안정성이 목적이다. 그래서 정규화한 url을 다시 넣어도 같은 결과여야 한다):
// - 대소문자를 구분하지 않는 값은 소문자로 접는다: 네이버 blogId, 틱톡·스레드의 `@user`(url에서).
// - 대소문자를 구분하는 값은 그대로 둔다: 인스타그램·스레드의 게시물 코드.
// - 숫자 id(틱톡 video id, 네이버 logNo)는 앞자리 0을 뗀다. `0123`과 `123`이 다른 게시물로 보이면
//   같은 게시물이 두 번 연결된다. 전부 0이면 게시물 id가 될 수 없어 null이다.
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
const YOUTUBE_HOSTS = [
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
];

const CODE = /^[A-Za-z0-9_-]+$/;
const HANDLE = /^[A-Za-z0-9._]+$/;
const TIKTOK_ID = /^[0-9]{1,25}$/;
const NAVER_BLOG_ID = /^[A-Za-z0-9_-]+$/;
const NAVER_LOG_NO = /^[0-9]{1,20}$/;
const TISTORY_POST_NO = /^[0-9]{1,20}$/;
// `/entry/{제목}`의 제목(디코드한 뒤)의 최대 길이. 이보다 긴 것은 글 주소로 보지 않는다.
const TISTORY_ENTRY_TITLE_MAX = 200;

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
// 조각이 정확히 `.`인 것(`/p/./abc/`)도 파서가 접어 버리므로 같은 이유로 여기서 거른다.
function hasUnsafePath(raw: string): boolean {
  if (/[\s\\]/.test(raw)) return true;
  const rawPath = raw.split(/[?#]/, 1)[0];
  return (
    rawPath.includes('..') ||
    /%2e/i.test(rawPath) ||
    /(^|\/)\.(\/|$)/.test(rawPath)
  );
}

// 앞자리 0을 뗀 숫자 id. 전부 0이면 null.
function stripLeadingZeros(digits: string): string | null {
  const stripped = digits.replace(/^0+/, '');
  return stripped === '' ? null : stripped;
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
  const videoId = stripLeadingZeros(id);
  if (videoId === null) return null;
  return {
    platform: 'TIKTOK',
    postKey: videoId,
    url: `https://www.tiktok.com/${user.toLowerCase()}/video/${videoId}`,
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
      url: `https://www.threads.com/${user.toLowerCase()}/post/${code}`,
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

// 두 주소 모양(`/{blogId}/{logNo}`, PostView 쿼리)이 같은 규칙을 거치도록 검사를 여기 모은다.
// 그래야 정규화한 url을 다시 해석해도 같은 결과가 나온다.
function naverRef(rawBlogId: string, rawLogNo: string): PostRef | null {
  if (!NAVER_BLOG_ID.test(rawBlogId) || !NAVER_LOG_NO.test(rawLogNo)) {
    return null;
  }
  const blogId = rawBlogId.toLowerCase();
  if (NAVER_RESERVED_FIRST_SEGMENTS.includes(blogId)) return null;
  const logNo = stripLeadingZeros(rawLogNo);
  if (logNo === null) return null;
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
  return naverRef(segments[0], segments[1]);
}

// 제어 문자(0x00-0x1f, 0x7f)가 있는가. 정규식 대신 코드 값으로 본다.
function hasControlChar(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

// 티스토리 글 주소: `{name}.tistory.com/{글번호}` 또는 `/entry/{제목}`(모바일은 앞에 `/m`). 블로그 이름은 호스트에서 정확히 한 단계만 읽고
// (tistory-hosts가 꼴을 검사한다), 제목은 퍼센트 인코딩을 풀고 NFC로 맞춘 값으로 비교한다 — 같은 글이 인코딩 표기만
// 달라도 같은 postKey가 되게. 주소(url)에는 다시 인코딩해 넣고, 그 주소를 다시 해석해도 같은 결과다.
function parseTistory(name: string, rawSegments: string[]): PostRef | null {
  // 모바일 주소(`/m/{번호}`, `/m/entry/{제목}`)는 PC 주소와 같은 글이다. 앞의 `m`만 떼어 같은 postKey가 되게 한다
  // (모바일 앱에서 복사한 주소로 낸 글을 PC 주소로 다시 내서 중복 검사를 피하지 못하게).
  const segments =
    rawSegments.length >= 2 && rawSegments[0] === 'm'
      ? rawSegments.slice(1)
      : rawSegments;
  if (segments.length === 1 && TISTORY_POST_NO.test(segments[0])) {
    const postNo = stripLeadingZeros(segments[0]);
    if (postNo === null) return null;
    return {
      platform: 'TISTORY',
      postKey: `${name}/${postNo}`,
      url: `https://${name}.tistory.com/${postNo}`,
    };
  }
  if (segments.length === 2 && segments[0] === 'entry') {
    let title: string;
    try {
      title = decodeURIComponent(segments[1]).normalize('NFC');
    } catch {
      return null;
    }
    if (
      title === '' ||
      title.length > TISTORY_ENTRY_TITLE_MAX ||
      title.includes('/') ||
      title.includes('\\') ||
      hasControlChar(title)
    ) {
      return null;
    }
    return {
      platform: 'TISTORY',
      postKey: `${name}/${title}`,
      url: `https://${name}.tistory.com/entry/${encodeURIComponent(title)}`,
    };
  }
  return null;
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
  // 쇼츠의 영상 id 규칙은 유튜브 폴더가 한 곳에서 정한다(호스트 정확 일치·11자 id). 위에서 https만 남겼다.
  if (YOUTUBE_HOSTS.includes(host)) {
    const videoId = parseYoutubeVideoId(url);
    return videoId === null
      ? null
      : {
          platform: 'YOUTUBE',
          postKey: videoId,
          url: `https://www.youtube.com/shorts/${videoId}`,
        };
  }
  const tistoryName = tistoryNameOfHost(host);
  if (tistoryName !== null) return parseTistory(tistoryName, segments);
  // 그 밖의 호스트는 이 해석기의 범위가 아니다.
  return null;
}
