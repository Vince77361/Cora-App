import { ApiMetricPlatform } from './sns-platform';

export interface SnsTokenSet {
  accessToken: string;
  // 인스타그램·스레드의 장기 토큰은 갱신 토큰이 따로 없어 null이다.
  refreshToken: string | null;
  accessExpiresAt: Date | null;
  refreshExpiresAt: Date | null;
}

// 크리에이터의 SNS 계정 연결 포트. 구현체는 환경 값으로 고른다.
export abstract class SnsConnectPort {
  // state는 서버가 서명해 만든 값이고 인가 화면을 거쳐 그대로 돌아와야 한다(로그인 CSRF 방지).
  // codeChallenge는 PKCE(S256)를 요구하는 플랫폼에만 넘긴다.
  abstract beginConnect(
    platform: ApiMetricPlatform,
    creatorId: string,
    params: { state: string; codeChallenge?: string },
  ): Promise<{ connectUrl: string }>;

  // 인스타그램 개인 계정이면 SnsPersonalAccountError를 던진다.
  abstract completeConnect(
    platform: ApiMetricPlatform,
    creatorId: string,
    params: { code: string; codeVerifier?: string },
  ): Promise<{
    externalAccountId: string;
    handle: string;
    // 팔로워 수는 인스타그램만 값이 있고(거울 표에 쓴다), 그 밖의 플랫폼은 null이다.
    followers: number | null;
    token: SnsTokenSet;
    scopes: string[];
  }>;

  // 토큰이 만료·철회됐으면 SnsTokenExpiredError를 던진다.
  abstract refresh(
    platform: ApiMetricPlatform,
    token: SnsTokenSet,
  ): Promise<SnsTokenSet>;

  abstract revoke(
    platform: ApiMetricPlatform,
    token: SnsTokenSet,
  ): Promise<void>;
}
