import { AppError } from '../../core/common/errors/app-error';
import { MAX_FEATURED_VIDEO_SECONDS } from '../../core/uploads/video-rules';

// 한도는 4에서 3으로 줄었다. 이미 네 개를 저장한 사람의 행은 지우지 않고, 남에게 보이는 읽기에서만 position <= 이 값으로 자른다.
export const MAX_FEATURED_POSTS = 3;
export const MAX_CAPTION = 40;

export type FeaturedPostSourceValue = 'INSTAGRAM' | 'GALLERY' | 'NAVER_BLOG';
export type FeaturedPostKindValue = 'PHOTO' | 'VIDEO';

// 저장하려는 게시물 한 개(서버 행이 되기 전의 모양).
export interface FeaturedPostDraft {
  source: FeaturedPostSourceValue;
  kind: FeaturedPostKindValue;
  mediaPath: string;
  thumbnailPath: string | null;
  caption: string | null;
  instagramMediaId: string | null;
  // 블로그에서 가져온 게시물의 글 주소. 다른 출처는 null.
  sourceUrl: string | null;
  // 영상 파일(portfolio 버킷)과 길이(초). 영상 게시물만 갖는다. 영상 게시물의 mediaPath·thumbnailPath는 첫 화면 그림이다.
  videoPath: string | null;
  durationSec: number | null;
}

// 블로그 글 주소의 꼴(설계 Ruling 24). 아이디 부분은 블로그 아이디 규칙과 같고, 글 번호는 숫자뿐이다.
// 질의·조각·다른 호스트가 붙은 주소는 받지 않는다(운영자가 신고를 볼 때 이 주소를 그대로 연다).
const BLOG_POST_URL =
  /^https:\/\/(?:m\.)?blog\.naver\.com\/([a-z0-9_-]{4,20})\/(\d{1,20})$/;

// 인스타 글의 첫 줄을 40자까지로. 앞쪽 빈 줄은 건너뛰고, 이모지처럼 두 칸을 차지하는 글자를 반으로 자르지 않는다.
export function firstLine(text: string | null): string | null {
  const line = text?.trim().split(/\r?\n/, 1)[0]?.trim();
  if (!line) return null;
  if (line.length <= MAX_CAPTION) return line;
  let cut = line.slice(0, MAX_CAPTION);
  const last = cut.charCodeAt(cut.length - 1);
  // 잘린 끝이 짝을 잃은 앞 서로게이트면 떼어 낸다.
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return cut.trimEnd() || null;
}

function invalid(message: string): never {
  throw new AppError('VALIDATION_FAILED', message);
}

// 전체 목록을 저장하기 전에 한 번에 본다. 순서는 목록의 차례이고 서비스가 1..n으로 매긴다.
// verifiedBlogId: 지금 본인 확인된 블로그 아이디(없으면 null). 새 블로그 게시물은 이 블로그의 글이어야 한다.
// savedBlogPosts: 이미 저장된 블로그 게시물의 파일 경로 → 글 주소. 확인이 풀리거나 아이디가 바뀐 뒤에도
// 저장해 둔 것을 순서만 바꿔 다시 보낼 수 있게 한다(같은 파일·같은 글 주소일 때만, 글 주소를 바꿔 끼울 수 없게).
export function validateReplacement(
  items: FeaturedPostDraft[],
  verifiedBlogId: string | null = null,
  savedBlogPosts: ReadonlyMap<string, string | null> = new Map(),
): void {
  if (items.length > MAX_FEATURED_POSTS) {
    invalid(`대표 게시물은 ${MAX_FEATURED_POSTS}개까지예요.`);
  }
  const instagramIds = new Set<string>();
  const videoPaths = new Set<string>();
  for (const item of items) {
    const caption = item.caption?.trim() ?? '';
    if (caption.length > MAX_CAPTION) {
      invalid(`한 줄은 ${MAX_CAPTION}자까지 쓸 수 있어요.`);
    }
    if (item.source !== 'NAVER_BLOG' && item.sourceUrl) {
      invalid('블로그 게시물에만 글 주소가 있어요.');
    }
    validateVideoFields(item, videoPaths);
    if (item.source === 'GALLERY') {
      if (!caption) invalid('한 줄 설명을 적어 주세요.');
      if (item.instagramMediaId) {
        invalid('사진첩 게시물에는 인스타그램 게시물 ID가 없어요.');
      }
      continue;
    }
    if (item.source === 'NAVER_BLOG') {
      validateBlogPost(item, caption, verifiedBlogId, savedBlogPosts);
      continue;
    }
    if (!item.instagramMediaId) {
      invalid('인스타그램 게시물에는 게시물 ID가 필요해요.');
    }
    // 영상 파일은 있으면 보관하고(없는 옛 게시물은 그대로 둔다), 카드와 목록은 첫 화면 그림으로 보여 준다.
    if (item.kind === 'VIDEO' && !item.thumbnailPath) {
      invalid('영상 게시물에는 첫 화면 그림이 필요해요.');
    }
    if (instagramIds.has(item.instagramMediaId)) {
      invalid('같은 인스타그램 게시물을 두 번 넣을 수 없어요.');
    }
    instagramIds.add(item.instagramMediaId);
  }
}

// 영상 칸의 모양 검사. 사진 게시물에는 영상 파일과 길이가 없고, 사진첩 영상은 영상 파일·첫 화면 그림·길이가 모두 있어야 한다.
// 인스타그램 영상은 파일을 보관하기 전에 저장한 옛 게시물이 있어 영상 파일이 없어도 되지만, 있으면 길이를 같은 기준으로 본다.
// 서버가 stat으로 보는 실제 크기·형식은 저장소가 필요해서 서비스가 따로 본다.
function validateVideoFields(
  item: FeaturedPostDraft,
  videoPaths: Set<string>,
): void {
  if (item.kind !== 'VIDEO') {
    if (item.videoPath || item.durationSec !== null) {
      invalid('사진 게시물에는 영상 파일을 담을 수 없어요.');
    }
    return;
  }
  if (item.source === 'NAVER_BLOG') {
    invalid('블로그에서는 사진만 가져올 수 있어요.');
  }
  if (item.source === 'GALLERY') {
    if (!item.videoPath || !item.thumbnailPath || item.durationSec === null) {
      invalid('영상 게시물에는 영상 파일, 첫 화면 그림, 영상 길이가 필요해요.');
    }
  }
  if (item.videoPath) {
    // 같은 파일을 두 게시물이 나눠 가지면 하나를 지울 때 다른 하나의 영상이 사라진다.
    if (videoPaths.has(item.videoPath)) {
      invalid('같은 영상을 두 번 넣을 수 없어요.');
    }
    videoPaths.add(item.videoPath);
  }
  if (item.durationSec !== null) {
    if (!Number.isInteger(item.durationSec) || item.durationSec < 1) {
      invalid('영상 길이가 올바르지 않아요.');
    }
    if (item.durationSec > MAX_FEATURED_VIDEO_SECONDS) {
      invalid('60초가 넘는 영상은 올릴 수 없어요.');
    }
  }
}

// 블로그 게시물은 사진만, 한 줄 필수(글 제목에서), 인스타 ID 없음, 글 주소는 본인 확인된 블로그의 글.
// 남의 블로그 사진을 대표 게시물로 다시 게시하지 않게 하는 마지막 검사다(설계 Ruling 22·24).
function validateBlogPost(
  item: FeaturedPostDraft,
  caption: string,
  verifiedBlogId: string | null,
  savedBlogPosts: ReadonlyMap<string, string | null>,
): void {
  if (item.kind === 'VIDEO') invalid('블로그에서는 사진만 가져올 수 있어요.');
  if (!caption) invalid('한 줄 설명을 적어 주세요.');
  if (item.instagramMediaId) {
    invalid('블로그 게시물에는 인스타그램 게시물 ID가 없어요.');
  }
  if (!item.sourceUrl) invalid('블로그 게시물에는 글 주소가 필요해요.');
  // 이미 저장된 행을 그대로 다시 보내는 것(순서 바꾸기)은 저장할 때 검사를 마쳤다.
  if (savedBlogPosts.get(item.mediaPath) === item.sourceUrl) return;
  if (!verifiedBlogId) invalid('블로그 본인 확인을 먼저 해 주세요.');
  const match = BLOG_POST_URL.exec(item.sourceUrl);
  if (!match || match[1] !== verifiedBlogId) {
    invalid('본인 확인한 블로그의 글만 가져올 수 있어요.');
  }
}
