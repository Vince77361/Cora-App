import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock';
import { AppError } from '../common/errors/app-error';
import {
  BlogFeed,
  BlogFeedError,
  BlogFeedPort,
} from '../integrations/blog-feed/blog-feed.port';
import { UsersService } from '../users/users.service';
import {
  BlogImportRepository,
  BlogVerificationState,
} from './blog-import.repository';
import { containsVerifyCode, newVerifyCode } from './blog-verify-code';
import { BlogVerificationModel } from './dto/blog-verification.model';

const NO_BLOG_ID_MESSAGE =
  '먼저 프로필에서 네이버 블로그 아이디를 적어 주세요.';
const NO_CODE_MESSAGE = '확인 코드를 먼저 받아 주세요.';
const BLOG_ID_CHANGING_MESSAGE =
  '블로그 아이디가 바뀌었어요. 다시 시도해 주세요.';
// 코드 발급 중 아이디가 바뀌었을 때 새 아이디로 다시 쓰는 횟수(처음 한 번 + 다시 한 번).
const ISSUE_ATTEMPTS = 2;

// RSS 실패를 사용자에게 보일 문구(설계 5-2.5). 목록·가져오기(Task 4)도 이 문구와 toUserError를 쓴다.
export const BLOG_NOT_FOUND_MESSAGE =
  '블로그를 찾지 못했어요. 아이디를 확인해 주세요.';
// RSS가 꺼져 있거나 비공개일 때(빈 목록 등). 확인(채널 설명)에는 해당하지 않고 목록이 쓴다.
export const BLOG_RSS_OFF_MESSAGE =
  '블로그 글을 불러오지 못했어요. 블로그의 RSS 공개 설정을 확인해 주세요.';
export const NAVER_UNAVAILABLE_MESSAGE =
  '네이버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';

// 블로그 RSS로 사진을 가져오는 기능(설계 5-2). 이 단계는 본인 확인: 크리에이터가 블로그 소개글에 코드를 붙여 넣고
// 서버가 RSS 채널 설명에서 그 코드를 찾는다. 블로그 글쓰기 권한이 있는 사람만 통과한다(Ruling 22).
@Injectable()
export class BlogImportService {
  constructor(
    private readonly repository: BlogImportRepository,
    private readonly users: UsersService,
    private readonly feed: BlogFeedPort,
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
  // 이미 확인됐으면 다시 읽지 않는다(하루 예산을 아낀다).
  async checkVerification(userId: string): Promise<BlogVerificationModel> {
    await this.assertCreator(userId);
    const state = await this.repository.findState(userId);
    const blogId = requireBlogId(state);
    const code = state?.naverBlogVerifyCode;
    if (!state || !code) throw new AppError('CONFLICT', NO_CODE_MESSAGE);
    if (state.naverBlogVerifiedAt) return toModel(blogId, state);

    const feed = await this.readFeed(blogId);
    if (!containsVerifyCode(feed.channelDescription, code)) {
      return toModel(blogId, state);
    }
    const now = this.clock.now();
    if (await this.repository.markVerified(userId, blogId, code, now)) {
      return toModel(blogId, { ...state, naverBlogVerifiedAt: now });
    }
    // RSS를 읽는 사이 아이디가 바뀌어 확인 열이 지워졌다. 새 아이디는 확인되지 않았으니
    // 그 아이디의 코드를 (없으면 새로) 주고 verified: false로 답한다. 아이디를 지웠으면 409다.
    return this.startVerification(userId);
  }

  private async readFeed(blogId: string): Promise<BlogFeed> {
    try {
      return await this.feed.readFeed(blogId);
    } catch (error) {
      throw toUserError(error);
    }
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
