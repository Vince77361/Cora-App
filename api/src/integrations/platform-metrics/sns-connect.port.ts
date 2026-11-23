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
  abstract beginConnect(
    platform: ApiMetricPlatform,
    creatorId: string,
  ): Promise<{ connectUrl: string }>;

  // 인스타그램 개인 계정이면 SnsPersonalAccountError를 던진다.
  abstract completeConnect(
    platform: ApiMetricPlatform,
    creatorId: string,
    code: string,
  ): Promise<{
    externalAccountId: string;
    handle: string;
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
