import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import { FeaturedPostsService } from '../../accounts/creators/featured-posts.service';
import {
  InstagramMediaPart,
  InstagramPort,
  InstagramPost,
} from '../../core/integrations/instagram/instagram.port';
import {
  PORTFOLIO_BUCKET,
  StoragePort,
} from '../../core/integrations/storage/storage.port';
import { UsersService } from '../../accounts/users/users.service';
import { FeaturedPostDraftModel } from '../../accounts/creators/dto/featured-post-draft.model';
import {
  SnsPersonalAccountError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
} from '../../core/integrations/platform-metrics';
import { ExternalServiceError } from '../../core/integrations/http/external-service-error';
import { MSG_PERSONAL_ACCOUNT, SnsConnectionsService } from '../sns-metrics';
import { InstagramConnectionModel } from './dto/instagram-connection.model';
import { InstagramPostModel } from './dto/instagram-post.model';
import { InstagramRepository } from './instagram.repository';

// 팔로워 수는 이보다 오래 갱신되지 않은 연결만 새로 읽는다.
const FOLLOWERS_STALE_MS = 20 * 60 * 60 * 1000;

// 공통 모델 16장: 60초나 100MB를 넘는 영상은 가져올 수 없다.
const MAX_VIDEO_SECONDS = 60;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const VIDEO_TOO_LONG_MESSAGE = '60초가 넘는 영상은 가져올 수 없어요.';
// 목록이 알려 준 크기와 달리 받은 파일이 실제로 100MB를 넘는 경우.
const VIDEO_TOO_BIG_MESSAGE = '100MB가 넘는 영상은 가져올 수 없어요.';

// 토큰이 거절됐을 때. 제출의 소유 확인과 같은 문구다(다음 요청부터는 연결 화면이 "연동하기"를 보인다).
const RECONNECT_MESSAGE = '인스타그램 계정을 다시 연결해 주세요.';
// 한도 초과·인스타그램 장애 등 잠시 뒤 다시 하면 되는 실패. 제출의 소유 확인과 같은 문구다.
const UNAVAILABLE_MESSAGE =
  '지금은 게시물을 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요.';

// 가져온 사진 파일의 확장자. 대표 게시물 저장 규칙(업로드 사진 규칙: jpg·png·heic)과 맞아야 한다.
const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
};

// 크리에이터의 인스타그램 계정 정보(거울 표)와 포트폴리오 가져오기·팔로워 갱신.
// 연결·해제는 SNS 연결 API(/sns/connections/instagram)가 하고, 거울 표도 그쪽 저장소가 같은 트랜잭션에서 쓴다(3단계 설계 5.3).
// 토큰은 sns-metrics의 openInstagramAccessToken으로만 받는다(거울의 token_enc는 쓰지 않는다).
@Injectable()
export class InstagramService {
  private readonly logger = new Logger(InstagramService.name);

  constructor(
    private readonly connections: InstagramRepository,
    private readonly port: InstagramPort,
    private readonly users: UsersService,
    private readonly snsConnections: SnsConnectionsService,
    private readonly clock: Clock,
    private readonly storage: StoragePort,
    private readonly featuredPosts: FeaturedPostsService,
  ) {}

  // 하루 한 번 도는 작업: 마지막 갱신이 20시간보다 오래된 연결의 팔로워 수를 새로 읽는다.
  // 20시간인 이유는 매일 같은 시각에 도는 작업이 시각이 조금 어긋나도 하루를 건너뛰지 않게 하려는 것이다.
  // 한 계정이 실패해도(토큰 없음·만료·인스타그램 오류) 나머지는 계속하고, 실패한 줄은 값과 갱신 시각을 그대로 둬 다음 날 다시 읽는다.
  async refreshStaleFollowers(): Promise<void> {
    const now = this.clock.now();
    const stale = await this.connections.listStaleFollowers(
      new Date(now.getTime() - FOLLOWERS_STALE_MS),
    );
    for (const row of stale) {
      try {
        // 재연결이 필요하거나 옮겨 온 옛 연결이면 null이다. 값과 갱신 시각을 그대로 둬 다시 연결된 뒤 읽는다.
        const token = await this.snsConnections.openInstagramAccessToken(
          row.creatorId,
        );
        if (!token) throw new Error('no token');
        const followers = await this.port.fetchFollowers(token);
        await this.connections.updateFollowers(row.id, followers, now);
      } catch {
        // 오류 본문에 토큰이나 계정 정보가 섞일 수 있어 연결 id만 남긴다.
        this.logger.warn(`팔로워 수를 갱신하지 못했어요: connection=${row.id}`);
      }
    }
  }

  // 다른 모듈(설정 카드, 옛 길 조회수 등)이 거울의 아이디·팔로워를 읽을 때 쓴다.
  // 수락 조건은 이것이 아니라 ACTIVE인 SNS 연결을 본다(3단계 설계 5.2).
  async getConnection(creatorId: string): Promise<{
    handle: string;
    followers: number | null;
  } | null> {
    const row = await this.connections.findByCreatorId(creatorId);
    return row ? { handle: row.handle, followers: row.followers } : null;
  }

  // 연결 화면이 읽는다. 쓸 수 있는(ACTIVE) 인스타그램 연결이 없으면 거울 행이 남아 있어도 404다:
  // 옮겨 온 옛 연결이나 토큰이 거절된 연결(NEEDS_RECONNECT)도 화면이 "연동하기"를 보여야 다시 연결할 수 있고,
  // 다시 연결하면 complete가 같은 행을 덮어쓴다. 거울 값을 보는 다른 쪽(설정 카드 등)은 getConnection을 쓴다.
  async getMine(userId: string): Promise<InstagramConnectionModel> {
    await this.assertCreator(userId);
    const active = await this.snsConnections.activePlatforms(userId);
    const row = active.has('INSTAGRAM')
      ? await this.getConnection(userId)
      : null;
    if (!row) {
      throw new AppError('NOT_FOUND', '연결된 인스타그램 계정이 없어요.');
    }
    return row;
  }

  // 연동한 계정의 게시물. 고르기 격자가 쓴다.
  async listPosts(userId: string): Promise<InstagramPostModel[]> {
    await this.assertCreator(userId);
    const token = await this.requireToken(userId);
    return (await this.readPosts(userId, token)).map((post) => ({ ...post }));
  }

  // 고른 게시물의 파일을 서버 저장소로 복사하고, 대표 게시물로 저장할 수 있는 초안을 돌려준다(저장은 앱이 PUT으로 한다).
  // 목록·중복·길이 검사를 모두 마친 뒤에 복사를 시작해 거절될 요청이 파일을 남기지 않게 한다.
  // 복사 중간에 실패하면 이미 올린 파일은 두고 전체를 실패로 돌려준다(고아 파일은 허용).
  async importPosts(
    userId: string,
    postIds: string[],
  ): Promise<FeaturedPostDraftModel[]> {
    await this.assertCreator(userId);
    const token = await this.requireToken(userId);
    const byId = new Map(
      (await this.readPosts(userId, token)).map((post) => [post.id, post]),
    );
    const already = await this.featuredPosts.listInstagramMediaIds(userId);
    // 신고로 숨겨진 게시물은 목록에서 뺐어도 다시 올릴 수 없다. 파일(영상 최대 100MB)을 복사한 뒤에야 PUT이 거절하지 않도록 여기서 먼저 막는다.
    const held = await this.featuredPosts.listHeldInstagramMediaIds(userId);
    const picked = postIds.map((id) => {
      const post = byId.get(id);
      if (!post) {
        throw new AppError('NOT_FOUND', '인스타그램 게시물을 찾을 수 없어요.');
      }
      if (already.has(id)) {
        throw new AppError(
          'CONFLICT',
          '이미 대표 게시물로 가져온 게시물이에요.',
        );
      }
      // 내 목록에 아직 있는 숨김 게시물은 위에서 "가져옴"으로 걸리고, 목록에서 뺀 숨김(지운 행)만 여기서 걸린다.
      if (held.has(id)) {
        throw new AppError(
          'CONFLICT',
          '확인 중인 콘텐츠는 다시 올릴 수 없어요.',
        );
      }
      assertImportable(post);
      return post;
    });
    const drafts: FeaturedPostDraftModel[] = [];
    for (const post of picked) {
      drafts.push(await this.copyPost(userId, token, post));
    }
    return drafts;
  }

  // 실제 어댑터의 오류(포트 오류·ExternalServiceError)는 그대로 두면 전역 필터에서 500이 된다. 응답할 수 있는 AppError로 바꾼다.
  private async readPosts(
    userId: string,
    token: string,
  ): Promise<InstagramPost[]> {
    try {
      return await this.port.listPosts(token);
    } catch (error) {
      throw (
        (await this.knownFailure(userId, token, error)) ??
        this.unavailable(error)
      );
    }
  }

  // 토큰 거절·개인 계정은 사용자가 할 일이 정해진 실패라 그 문구로 답한다. 그 밖은 null(부르는 쪽이 정한다).
  // 토큰 거절이면 연결을 NEEDS_RECONNECT로 둬 다음 요청부터 연결 화면이 "연동하기"를 보이게 한다.
  private async knownFailure(
    userId: string,
    token: string,
    error: unknown,
  ): Promise<AppError | null> {
    if (error instanceof AppError) return error;
    if (isNamed(error, SnsTokenExpiredError)) {
      await this.snsConnections.markInstagramTokenRejected(userId, token);
      return new AppError('CONFLICT', RECONNECT_MESSAGE);
    }
    if (isNamed(error, SnsPersonalAccountError)) {
      return new AppError('CONFLICT', MSG_PERSONAL_ACCOUNT);
    }
    return null;
  }

  // 한도 초과·인스타그램 장애·네트워크 실패. 오류 메시지에는 토큰·주소가 섞일 수 있어 종류만 남긴다.
  private unavailable(error: unknown): AppError {
    const kind = isNamed(error, SnsRateLimitedError)
      ? 'RATE_LIMITED'
      : error instanceof ExternalServiceError
        ? error.kind
        : 'UNKNOWN';
    this.logger.warn(`인스타그램 게시물을 읽지 못했어요. kind=${kind}`);
    return new AppError('UNAVAILABLE', UNAVAILABLE_MESSAGE);
  }

  // 사진은 photos 버킷에, 영상은 첫 화면 그림(photos)과 영상 파일(portfolio)을 함께 복사한다.
  // 영상 게시물의 mediaPath와 thumbnailPath는 첫 화면 그림 하나를 가리키고 영상 파일은 videoPath가 가리킨다.
  // 두 파일을 모두 받은 뒤에 올린다: 받다가 실패하면 이 게시물의 파일은 하나도 남기지 않는다.
  private async copyPost(
    userId: string,
    token: string,
    post: InstagramPost,
  ): Promise<FeaturedPostDraftModel> {
    const isVideo = post.kind === 'VIDEO';
    const file = await this.fetchPart(
      userId,
      token,
      post,
      isVideo ? 'THUMBNAIL' : 'MEDIA',
    );
    const extension = IMAGE_EXTENSIONS[file.contentType];
    if (!extension) throw unsupportedFile();
    const video = isVideo
      ? await this.fetchPart(userId, token, post, 'MEDIA')
      : null;
    if (video) {
      if (video.contentType !== 'video/mp4') throw unsupportedFile();
      if (video.bytes.length > MAX_VIDEO_BYTES) {
        throw new AppError('CONFLICT', VIDEO_TOO_BIG_MESSAGE);
      }
    }
    const path = `featured-posts/${userId}/${randomUUID()}.${extension}`;
    await this.storage.upload(path, file.bytes, file.contentType);
    let videoPath: string | null = null;
    if (video) {
      videoPath = `featured-videos/${userId}/${randomUUID()}.mp4`;
      await this.storage.upload(
        videoPath,
        video.bytes,
        video.contentType,
        PORTFOLIO_BUCKET,
      );
    }
    return {
      source: 'INSTAGRAM',
      kind: post.kind,
      mediaPath: path,
      thumbnailPath: isVideo ? path : null,
      videoPath,
      durationSec: videoPath ? post.durationSec : null,
      caption: this.featuredPosts.captionFromInstagram(post.caption),
      instagramMediaId: post.id,
      sourceUrl: null,
      photoUrl: this.storage.publicUrl(path),
    };
  }

  // 인스타그램에서 파일을 받다 실패한 원인(네트워크 등)은 사용자에게 내부 사정을 보이지 않고 한 문장으로 돌려준다.
  // 토큰 거절·개인 계정은 목록과 같게 답한다.
  private async fetchPart(
    userId: string,
    token: string,
    post: InstagramPost,
    part: InstagramMediaPart,
  ): Promise<{ bytes: Buffer; contentType: string }> {
    try {
      return await this.port.fetchMedia(token, post.id, part);
    } catch (error) {
      const known = await this.knownFailure(userId, token, error);
      if (known) throw known;
      this.logger.warn(
        `인스타그램 파일을 받지 못했어요. (${post.id}, ${part})`,
      );
      throw new AppError(
        'INTERNAL',
        '인스타그램에서 파일을 가져오지 못했어요. 잠시 후 다시 시도해 주세요.',
      );
    }
  }

  // 지금 쓸 수 있는(ACTIVE) 인스타그램 연결의 토큰. 없거나 재연결이 필요하면 404다(거울 행만 남은 옛 연결 포함).
  private async requireToken(userId: string): Promise<string> {
    const token = await this.snsConnections.openInstagramAccessToken(userId);
    if (!token) {
      throw new AppError('NOT_FOUND', '연결된 인스타그램 계정이 없어요.');
    }
    return token;
  }

  private async assertCreator(userId: string): Promise<void> {
    if ((await this.users.getRole(userId)) !== 'CREATOR') {
      throw new AppError('FORBIDDEN', '크리에이터 계정만 쓸 수 있어요.');
    }
  }
}

// 번들·직렬화를 거쳐 instanceof가 깨져도 포트 오류를 알아보도록 이름도 본다(sns-metrics와 같은 방식).
function isNamed(
  error: unknown,
  type: new (...args: never[]) => Error,
): boolean {
  if (error instanceof type) return true;
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === type.name
  );
}

function unsupportedFile(): AppError {
  return new AppError(
    'CONFLICT',
    '지원하지 않는 파일 형식이라 가져올 수 없어요.',
  );
}

// 파일을 받기 전에 목록이 알려 준 길이·크기로 먼저 막는다(거절될 요청이 파일을 받지도 남기지도 않게). 모르는 값(null)은 막지 않는다.
function assertImportable(post: InstagramPost): void {
  if (post.kind !== 'VIDEO') return;
  if (
    (post.durationSec ?? 0) > MAX_VIDEO_SECONDS ||
    (post.sizeBytes ?? 0) > MAX_VIDEO_BYTES
  ) {
    throw new AppError('CONFLICT', VIDEO_TOO_LONG_MESSAGE);
  }
}
