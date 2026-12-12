import {
  SnsConnectPort,
  type ApiMetricPlatform,
  type SnsTokenSet,
} from '../platform-metrics';
import {
  INSTAGRAM_SCOPES,
  InstagramLoginClient,
} from './instagram-login.client';

// 인스타그램 하나만 맡는다. 다른 플랫폼이 오면 라우터가 잘못 보낸 것이라 바로 거절한다.
function onlyInstagram(platform: ApiMetricPlatform): Error | null {
  return platform === 'INSTAGRAM'
    ? null
    : new Error(`instagram adapter got ${platform}`);
}

// SnsConnectPort의 인스타그램(Instagram Login) 구현.
export class InstagramConnectAdapter extends SnsConnectPort {
  private readonly client: InstagramLoginClient;

  constructor(deps: { client: InstagramLoginClient }) {
    super();
    this.client = deps.client;
  }

  beginConnect(
    platform: ApiMetricPlatform,
    _creatorId: string,
    params: { state: string; codeChallenge?: string },
  ): Promise<{ connectUrl: string }> {
    const wrong = onlyInstagram(platform);
    if (wrong) return Promise.reject(wrong);
    // 인스타그램은 PKCE를 쓰지 않아 codeChallenge를 무시한다.
    return Promise.resolve({
      connectUrl: this.client.authorizeUrl(params.state),
    });
  }

  async completeConnect(
    platform: ApiMetricPlatform,
    _creatorId: string,
    params: { code: string; codeVerifier?: string },
  ): Promise<{
    externalAccountId: string;
    handle: string;
    followers: number | null;
    token: SnsTokenSet;
    scopes: string[];
  }> {
    const wrong = onlyInstagram(platform);
    if (wrong) throw wrong;
    const { shortToken } = await this.client.exchangeCode(params.code);
    const long = await this.client.exchangeLongLived(shortToken);
    // 개인 계정이면 여기서 SnsPersonalAccountError가 나온다.
    const me = await this.client.me(long.accessToken);
    return {
      externalAccountId: me.userId,
      handle: me.username,
      followers: me.followers,
      // 인스타그램 장기 토큰은 갱신 토큰이 따로 없다. 같은 토큰을 만료 전에 갱신한다.
      token: {
        accessToken: long.accessToken,
        refreshToken: null,
        accessExpiresAt: long.expiresAt,
        refreshExpiresAt: null,
      },
      scopes: [...INSTAGRAM_SCOPES],
    };
  }

  async refresh(
    platform: ApiMetricPlatform,
    token: SnsTokenSet,
  ): Promise<SnsTokenSet> {
    const wrong = onlyInstagram(platform);
    if (wrong) throw wrong;
    const renewed = await this.client.refresh(token.accessToken);
    return {
      accessToken: renewed.accessToken,
      refreshToken: null,
      accessExpiresAt: renewed.expiresAt,
      refreshExpiresAt: null,
    };
  }

  // Instagram Login에는 토큰 폐기 엔드포인트가 없다. 우리 쪽 토큰 삭제는 호출한 서비스가 한다.
  revoke(platform: ApiMetricPlatform): Promise<void> {
    const wrong = onlyInstagram(platform);
    return wrong ? Promise.reject(wrong) : Promise.resolve();
  }
}
