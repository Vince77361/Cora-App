import { ContentFormat } from '@prisma/client';
import {
  parseSnsPostUrl,
  platformOfFormat,
} from '../../core/integrations/platform-metrics';

// 제출할 수 있는 콘텐츠 링크의 모양. 순수 함수라 시각이나 DB를 모른다.
// 형식에 맞는 곳의 주소만 받아야 조회수 집계가 읽을 수 있는 게시물만 정산에 올라온다.
const MAX_LENGTH = 2000;

const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com'];

// 첫 경로 조각이 prefix이고 그 뒤에 비어 있지 않은 조각(게시물 ID)이 있어야 한다.
function hasIdAfter(path: string, prefixes: string[]): boolean {
  const [, first, id] = path.split('/');
  return prefixes.includes(first) && !!id;
}

export function isAcceptedLink(format: ContentFormat, url: string): boolean {
  if (typeof url !== 'string' || url.length === 0 || url.length > MAX_LENGTH) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  // 아이디·비밀번호나 포트가 붙은 주소는 받지 않는다(`instagram.com@다른곳` 같은 속임수를 함께 막는다).
  if (
    parsed.protocol !== 'https:' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.port !== ''
  ) {
    return false;
  }
  const host = parsed.hostname;
  const path = parsed.pathname;
  switch (format) {
    case 'SHORTS':
      if (YOUTUBE_HOSTS.includes(host)) return hasIdAfter(path, ['shorts']);
      return host === 'youtu.be' && path.length > 1;
    case 'REELS':
    case 'CARD_NEWS':
      // 인스타그램은 3단계부터 연결 계정으로 소유를 확인하고 같은 게시물 재사용을 막는다. 둘 다 parseSnsPostUrl이
      // 해석한 postKey로 하므로, 형식 검사도 같은 함수로 한다. 따로 두면 `/reel/코드/x`처럼 검사는 통과하고 해석은
      // 안 되는 주소가 소유 확인 없는 옛 길로 빠진다.
      return parseSnsPostUrl(url)?.platform === 'INSTAGRAM';
    case 'BLOG':
      if (host === 'blog.naver.com') return path.length > 1;
      // tistory.com 자체가 아니라 블로그 이름이 붙은 하위 도메인만이다.
      return (
        host.endsWith('.tistory.com') &&
        host.length > '.tistory.com'.length &&
        path.length > 1
      );
    case 'TIKTOK_VIDEO':
    case 'THREADS_POST':
      // 새 두 형식은 처음부터 한 규칙이다: parseSnsPostUrl이 해석하고 플랫폼이 형식과 같아야 한다
      // (같은 게시물의 다른 표기를 같은 postKey로 모으는 규칙과 어긋나지 않게 판정도 같은 함수를 쓴다).
      // 틱톡 단축 주소(vm·vt)는 파서가 받지 않아 여기서도 거절된다.
      return parseSnsPostUrl(url)?.platform === platformOfFormat(format);
    default:
      return false;
  }
}
