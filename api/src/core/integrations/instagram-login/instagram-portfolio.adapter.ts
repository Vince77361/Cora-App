import { AppError } from '../../common/errors/app-error';
import { ExternalServiceError } from '../http/external-service-error';
import {
  InstagramMediaPart,
  InstagramPort,
  InstagramPost,
} from '../instagram/instagram.port';
import { InstagramLoginClient } from './instagram-login.client';

// 격자에 한 번에 보일 최근 게시물 수(설계 5.7).
const POST_LIMIT = 30;

// InstagramPort의 실제 구현: 포트폴리오 가져오기용 게시물·파일 읽기와 팔로워 수.
// 연결은 SnsConnectPort가 맡으므로 토큰은 서비스가 열어 넘겨 주는 값이다.
export class InstagramPortfolioAdapter extends InstagramPort {
  private readonly client: InstagramLoginClient;

  constructor(deps: { client: InstagramLoginClient }) {
    super();
    this.client = deps.client;
  }

  async fetchFollowers(token: string): Promise<number> {
    const { followers } = await this.client.me(token);
    // 값이 없는 것을 0명으로 적으면 거짓 팔로워 수가 저장되므로 실패로 둔다.
    if (followers === null) {
      throw new ExternalServiceError('instagram', 'INVALID_RESPONSE');
    }
    return followers;
  }

  async listPosts(token: string | null): Promise<InstagramPost[]> {
    const accessToken = requireToken(token);
    // 미디어 조회에는 /me의 user_id가 필요하다. 개인 계정이면 /me가 거절한다.
    const { userId } = await this.client.me(accessToken);
    const items = await this.client.listMedia(accessToken, userId, POST_LIMIT);
    // 영상 길이는 Instagram Login 필드에 없어 null이다(서비스는 모르는 값을 막지 않고 100MB 검사만 한다).
    return items.map((item) => ({
      id: item.id,
      kind: item.kind,
      caption: item.caption,
      thumbnailUrl: item.thumbnailUrl,
      durationSec: null,
      sizeBytes: null,
    }));
  }

  async fetchMedia(
    token: string | null,
    postId: string,
    part: InstagramMediaPart = 'MEDIA',
  ): Promise<{ bytes: Buffer; contentType: string }> {
    const accessToken = requireToken(token);
    // 목록의 CDN 주소는 서명이 있어 시간이 지나면 못 쓴다. 받기 직전에 게시물을 다시 읽는다.
    const item = await this.client.getMedia(accessToken, postId);
    if (item === null) {
      throw new ExternalServiceError('instagram', 'INVALID_RESPONSE');
    }
    return this.client.download(
      part === 'THUMBNAIL' ? item.thumbnailUrl : item.mediaUrl,
    );
  }
}

function requireToken(token: string | null): string {
  if (token === null) {
    throw new AppError('NOT_FOUND', '연결된 인스타그램 계정이 없어요.');
  }
  return token;
}
