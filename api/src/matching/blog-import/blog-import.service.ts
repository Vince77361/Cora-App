import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { FeaturedPostDraftModel } from '../../accounts/creators/dto/featured-post-draft.model';
import { FeaturedPostsService } from '../../accounts/creators/featured-posts.service';
import {
  BlogFeed,
  BlogFeedError,
  BlogFeedPort,
  BlogFeedPost,
} from '../../core/integrations/blog-feed/blog-feed.port';
import { sniffImage } from '../../core/integrations/blog-feed/image-sniff';
import { StoragePort } from '../../core/integrations/storage/storage.port';
import { UsersService } from '../../accounts/users/users.service';
import { BlogImportLimits } from './blog-import-limits';
import {
  BlogImportRepository,
  BlogVerificationState,
} from './blog-import.repository';
import { containsVerifyCode, newVerifyCode } from './blog-verify-code';
import {
  BlogPhotoImportModel,
  BlogPostCandidateModel,
} from './dto/blog-post-candidate.model';
import { BlogVerificationModel } from './dto/blog-verification.model';
import type { ImportBlogPhotosDto } from './dto/import-blog-photos.dto';

const NO_BLOG_ID_MESSAGE =
  '먼저 프로필에서 네이버 블로그 아이디를 적어 주세요.';
const NO_CODE_MESSAGE = '확인 코드를 먼저 받아 주세요.';
const BLOG_ID_CHANGING_MESSAGE =
  '블로그 아이디가 바뀌었어요. 다시 시도해 주세요.';
// 코드 발급 중 아이디가 바뀌었을 때 새 아이디로 다시 쓰는 횟수(처음 한 번 + 다시 한 번).
const ISSUE_ATTEMPTS = 2;

// 목록·가져오기 문구(설계 5-2.7·5-2.5). 확인 안 됨은 대표 게시물 저장 규칙과 같은 말이다.
export const NOT_VERIFIED_MESSAGE = '블로그 본인 확인을 먼저 해 주세요.';
export const RATE_LIMITED_MESSAGE = '잠시 뒤에 다시 불러와 주세요.';
// 설계에 없는 문구(체크를 끈 채 보낸 요청, 목록에 없는 사진). 앱의 정상 흐름에서는 나오지 않는다.
const RIGHTS_MESSAGE = '내가 찍었거나 써도 되는 사진인지 확인해 주세요.';
const NOT_IN_FEED_MESSAGE =
  '블로그에서 찾을 수 없는 사진이에요. 목록을 다시 불러와 주세요.';
// 대표 게시물 저장 규칙의 문구와 같은 말(featured-post-rules의 한도·중복 문구).
const DUPLICATE_MESSAGE = '같은 게시물을 두 번 넣을 수 없어요.';

// 목록 한도(설계 5-2.2). 어댑터가 이미 자르지만 응답 모양은 서비스가 책임진다.
const MAX_POSTS = 20;
const MAX_IMAGES_PER_POST = 10;
// 사진 장당 한도. 사진 업로드 규칙(MAX_PHOTO_BYTES)과 같은 값이고, 다른 모듈의 내부 파일을 부르지 않으려고 여기 적는다.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png' } as const;

// RSS 실패를 사용자에게 보일 문구(설계 5-2.5). 목록·가져오기(Task 4)도 이 문구와 toUserError를 쓴다.
export const BLOG_NOT_FOUND_MESSAGE =
  '블로그를 찾지 못했어요. 아이디를 확인해 주세요.';
// RSS가 꺼져 있거나 비공개일 때의 설계 문구(5-2.5). 지금은 쓰는 곳이 없다: 어댑터가 RSS 꺼짐을 따로 가르지 않고
// 빈 목록은 앱이 빈 상태 문구로 보인다(5-2.8 Ruling P12). 실제 네이버 응답을 확인해 가를 수 있게 되면 목록이 쓴다.
export const BLOG_RSS_OFF_MESSAGE =
  '블로그 글을 불러오지 못했어요. 블로그의 RSS 공개 설정을 확인해 주세요.';
export const NAVER_UNAVAILABLE_MESSAGE =
  '네이버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';

// 블로그 RSS로 사진을 가져오는 기능(설계 5-2). 먼저 본인 확인: 크리에이터가 블로그 소개글에 코드를 붙여 넣고
// 서버가 RSS 채널 설명에서 그 코드를 찾는다. 블로그 글쓰기 권한이 있는 사람만 통과한다(Ruling 22).
// 확인된 뒤에만 최근 글의 사진 후보를 보여 주고, 고른 사진만 우리 저장소로 복사한다(Ruling 23).
@Injectable()
export class BlogImportService {
  constructor(
    private readonly repository: BlogImportRepository,
    private readonly users: UsersService,
    private readonly feed: BlogFeedPort,
    private readonly featuredPosts: FeaturedPostsService,
    private readonly storage: StoragePort,
    private readonly limits: BlogImportLimits,
    private readonly clock: Clock,
  ) {}

  // 코드 발급. 이미 있으면 같은 코드다(블로그에 붙여 넣은 뒤 화면을 다시 열어도 바뀌지 않게). RSS는 읽지 않는다.
  async startVerification(userId: string): Promise<BlogVerificationModel> {
    await this.assertCreator(userId);
    let state = await this.repository.findState(userId);
    // 코드는 읽은 아이디일 때만 써진다. 읽고 쓰는 사이 아이디가 바뀌면(그 저장이 확인 열을 지움) 아무것도 써지지 않으므로
    // 다시 읽은 새 아이디로 한 번 더 쓴다. 동시에 발급했으면 먼저 쓴 코드가 남고 다시 읽어 그것을 돌려준다.
    for (let attempt = 0; attempt < ISSUE_ATTEMPTS; attempt += 1) {
      const blogId = requireBlogId(state);
      if (state?.naverBlogVerifyCode) return toModel(blogId, state);
      await this.repository.saveCodeIfMissing(userId, blogId, newVerifyCode());
      state = await this.repository.findState(userId);
    }
    const blogId = requireBlogId(state);
    if (state?.naverBlogVerifyCode) return toModel(blogId, state);
    // 두 번 모두 그 사이 아이디가 바뀐 경우뿐이다(사실상 일어나지 않음).
    throw new AppError('CONFLICT', BLOG_ID_CHANGING_MESSAGE);
  }

  // 확인하기. 캐시 없이 RSS를 한 번 읽는다(소개글을 막 고쳤을 수 있다). 못 찾으면 실패가 아니라 verified: false다.
  // 이미 확인됐으면 다시 읽지 않는다(하루 예산을 아낀다). 읽을 때는 목록과 같은 사용자별 예산(10분 5번)을 쓴다.
  async checkVerification(userId: string): Promise<BlogVerificationModel> {
    await this.assertCreator(userId);
    const state = await this.repository.findState(userId);
    const blogId = requireBlogId(state);
    const code = state?.naverBlogVerifyCode;
    if (!state || !code) throw new AppError('CONFLICT', NO_CODE_MESSAGE);
    if (state.naverBlogVerifiedAt) return toModel(blogId, state);

    const feed = await this.readFeed(userId, blogId);
    if (!containsVerifyCode(feed.channelDescription, code)) {
      return toModel(blogId, state);
    }
    const now = this.clock.now();
    if (await this.repository.markVerified(userId, blogId, code, now)) {
      // 확인되면 앱이 곧바로 가져오기 화면을 연다. 방금 읽은 같은 RSS를 목록 캐시에 넣어 그 화면이 예산을 또 쓰지 않게 한다
      // (여러 번 누른 끝에 통과했으면 남은 예산이 없어 목록이 429로 시작한다). 확인은 이 캐시를 읽지 않는다.
      this.limits.cacheFeed(blogId, feed);
      return toModel(blogId, { ...state, naverBlogVerifiedAt: now });
    }
    // RSS를 읽는 사이 아이디가 바뀌어 확인 열이 지워졌다. 새 아이디는 확인되지 않았으니
    // 그 아이디의 코드를 (없으면 새로) 주고 verified: false로 답한다. 아이디를 지웠으면 409다.
    return this.startVerification(userId);
  }

  // 본인 확인된 블로그의 최근 글(최대 20)과 사진 후보. 아무것도 저장하지 않는다(DB·저장소 모두, 설계 5-2.2).
  async listPosts(userId: string): Promise<BlogPostCandidateModel[]> {
    await this.assertCreator(userId);
    const blogId = await this.requireVerifiedBlogId(userId);
    const feed = await this.feedFor(userId, blogId);
    return postsOf(feed, blogId).map(({ post, link }) => ({
      title: post.title,
      link,
      publishedAt: post.publishedAt?.toISOString() ?? null,
      imageUrls: post.imageUrls.slice(0, MAX_IMAGES_PER_POST),
    }));
  }

  // 고른 사진만 우리 저장소로 복사하고 대표 게시물 초안을 돌려준다(저장은 앱이 PUT으로 한다 — 인스타 가져오기와 같다).
  // 앱이 보낸 주소는 믿지 않는다: 서버가 읽은 목록(캐시 또는 새로 읽기)의 그 글에 그 사진 주소가 그대로 있을 때만 받는다.
  // 그래서 받는 사진은 요청 항목 수(최대 3)를 넘지 않고, 어댑터가 허용 호스트만 남긴 주소뿐이다.
  // 모든 검사를 마친 뒤에 받기 시작해 거절될 요청이 파일을 남기지 않게 한다. 사진 하나가 실패하면 그것만 failed다.
  // 저장된 개수로 남은 칸을 세지 않는다(Ruling P13): 교체(3/3에서 하나를 바꿈)와 화면에서 뺀 뒤 저장 전 추가가 되어야 하고,
  // 대표 게시물 한도는 저장(PUT)이 지킨다 — 인스타 가져오기와 같다. 한 요청은 DTO가 1~3장으로, 횟수는 10분 3번으로 막는다.
  async importPhotos(
    userId: string,
    dto: ImportBlogPhotosDto,
  ): Promise<BlogPhotoImportModel> {
    await this.assertCreator(userId);
    if (dto.rightsConfirmed !== true) {
      throw new AppError('VALIDATION_FAILED', RIGHTS_MESSAGE);
    }
    const blogId = await this.requireVerifiedBlogId(userId);
    if (new Set(dto.items.map((i) => i.imageUrl)).size !== dto.items.length) {
      throw new AppError('VALIDATION_FAILED', DUPLICATE_MESSAGE);
    }

    const feed = await this.feedFor(userId, blogId);
    const byLink = new Map(postsOf(feed, blogId).map((p) => [p.link, p]));
    const picked = dto.items.map((item) => {
      const link = canonicalPostLink(item.postLink, blogId);
      const found = link === null ? undefined : byLink.get(link);
      if (!found?.post.imageUrls.includes(item.imageUrl)) {
        throw new AppError('NOT_FOUND', NOT_IN_FEED_MESSAGE);
      }
      return { ...found, imageUrl: item.imageUrl };
    });

    if (!this.limits.tryImport(userId)) throw rateLimited();
    const drafts: FeaturedPostDraftModel[] = [];
    const failed: { imageUrl: string }[] = [];
    for (const { post, link, imageUrl } of picked) {
      const image = await this.fetchImage(imageUrl);
      if (!image) {
        failed.push({ imageUrl });
        continue;
      }
      const path = `featured-posts/${userId}/${randomUUID()}.${IMAGE_EXTENSIONS[image.contentType]}`;
      await this.storage.upload(path, image.bytes, image.contentType);
      drafts.push({
        source: 'NAVER_BLOG',
        kind: 'PHOTO',
        mediaPath: path,
        thumbnailPath: null,
        videoPath: null,
        durationSec: null,
        caption: this.featuredPosts.captionFromBlogTitle(post.title),
        instagramMediaId: null,
        sourceUrl: link,
        photoUrl: this.storage.publicUrl(path),
      });
    }
    return { drafts, failed };
  }

  // 사진 한 장을 받아 우리 쪽에서 다시 검사한다(어댑터가 검사했더라도 형식은 앞 바이트로, 크기는 실제 길이로).
  // 받기 실패·형식·크기 문제는 그 사진만 실패로 돌린다. 원인은 어댑터가 분류만 로그에 남겼다(주소를 남기지 않는다).
  private async fetchImage(url: string): Promise<{
    bytes: Buffer;
    contentType: 'image/jpeg' | 'image/png';
  } | null> {
    let bytes: Buffer;
    try {
      ({ bytes } = await this.feed.fetchImage(url));
    } catch {
      return null;
    }
    const contentType = sniffImage(bytes);
    if (contentType === null || bytes.length > MAX_IMAGE_BYTES) return null;
    return { bytes, contentType };
  }

  // 목록은 블로그별 10분 캐시에서 먼저 찾는다. 없을 때만 사용자 예산을 쓰고 RSS를 읽는다.
  private async feedFor(userId: string, blogId: string): Promise<BlogFeed> {
    const cached = this.limits.cachedFeed(blogId);
    if (cached) return cached;
    const feed = await this.readFeed(userId, blogId);
    this.limits.cacheFeed(blogId, feed);
    return feed;
  }

  // 사용자별 RSS 읽기 예산(목록·확인 합쳐 10분 5번)을 쓰고 읽는다. 본인 확인은 캐시 없이 이것을 바로 부른다.
  private async readFeed(userId: string, blogId: string): Promise<BlogFeed> {
    if (!this.limits.tryRssRead(userId)) throw rateLimited();
    try {
      return await this.feed.readFeed(blogId);
    } catch (error) {
      throw toUserError(error);
    }
  }

  // 목록과 가져오기는 본인 확인된 아이디에만(설계 Ruling 22). 아이디를 바꾸면 그 저장이 확인을 지운다.
  private async requireVerifiedBlogId(userId: string): Promise<string> {
    const state = await this.repository.findState(userId);
    if (!state?.naverBlogId || !state.naverBlogVerifiedAt) {
      throw new AppError('FORBIDDEN', NOT_VERIFIED_MESSAGE);
    }
    return state.naverBlogId;
  }

  private async assertCreator(userId: string): Promise<void> {
    if ((await this.users.getRole(userId)) !== 'CREATOR') {
      throw new AppError('FORBIDDEN', '크리에이터 계정만 쓸 수 있어요.');
    }
  }
}

// 블로그 RSS 실패 → 사용자 오류. 이 기능의 변환은 모두 여기 한 곳에서 한다(목록·가져오기도 이것을 쓴다).
// 장소 검색의 관례를 따른다: 네이버 쪽 실패(연결·시간·크기·형식)는 INTERNAL(500)에 고정 문구 — 장애로 보이도록
// 오류 필터가 기록하고, 원인(아이디·주소·본문)은 어댑터가 분류만 남겼다. 하루 예산(RATE_LIMITED)은 어댑터 문구 그대로 올린다.
// 블로그가 없음(RSS 404)은 404로 보내지 않는다: 앱이 "경로 없음"과 헷갈리고, 고칠 것은 프로필의 아이디라서
// "블로그 아이디가 없음"(409)과 같은 CONFLICT로 보낸다.
export function toUserError(error: unknown): unknown {
  if (error instanceof AppError) return error;
  if (!(error instanceof BlogFeedError)) return error;
  if (error.kind === 'not_found') {
    return new AppError('CONFLICT', BLOG_NOT_FOUND_MESSAGE);
  }
  return new AppError('INTERNAL', NAVER_UNAVAILABLE_MESSAGE);
}

function rateLimited(): AppError {
  return new AppError('RATE_LIMITED', RATE_LIMITED_MESSAGE);
}

// 이 블로그의 글만, 글 주소를 맞춘 꼴로 최대 20개. 맞출 수 없는 주소(다른 블로그 등)의 글은 뺀다.
function postsOf(
  feed: BlogFeed,
  blogId: string,
): { post: BlogFeedPost; link: string }[] {
  return feed.posts
    .flatMap((post) => {
      const link = canonicalPostLink(post.link, blogId);
      return link === null ? [] : [{ post, link }];
    })
    .slice(0, MAX_POSTS);
}

// 글 주소를 저장 규칙이 받는 꼴(`https://blog.naver.com/{아이디}/{글 번호}`)로 다시 만든다. RSS 주소에 붙는
// 추적용 질의(`?fromRss=true&trackingCode=rss`)는 버린다. 이 블로그의 글이 아니거나 꼴이 다르면 null.
export function canonicalPostLink(link: string, blogId: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    (url.hostname !== 'blog.naver.com' && url.hostname !== 'm.blog.naver.com')
  ) {
    return null;
  }
  const match = /^\/([^/]+)\/(\d{1,20})$/.exec(url.pathname);
  if (match === null || match[1] !== blogId) return null;
  return `https://blog.naver.com/${blogId}/${match[2]}`;
}

function requireBlogId(state: BlogVerificationState | null): string {
  if (!state?.naverBlogId) {
    throw new AppError('CONFLICT', NO_BLOG_ID_MESSAGE);
  }
  return state.naverBlogId;
}

function toModel(
  blogId: string,
  state: BlogVerificationState,
): BlogVerificationModel {
  return {
    blogId,
    code: state.naverBlogVerifyCode ?? '',
    verified: state.naverBlogVerifiedAt !== null,
    verifiedAt: state.naverBlogVerifiedAt?.toISOString() ?? null,
  };
}
