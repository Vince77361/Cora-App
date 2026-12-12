import { Clock } from '../../common/clock';
import {
  SnsPersonalAccountError,
  SnsTokenExpiredError,
} from './platform-metrics.port';
import { SnsConnectPort, SnsTokenSet } from './sns-connect.port';
import { ApiMetricPlatform } from './sns-platform';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const ACCESS_PREFIX = 'fake:';
const REFRESH_PREFIX = 'fakerefresh:';

// 설계 5.4의 최소 권한 목록. 지표 읽기에 필요한 것만 요청한다.
const SCOPES: Record<ApiMetricPlatform, string[]> = {
  INSTAGRAM: ['instagram_business_basic', 'instagram_business_manage_insights'],
  THREADS: ['threads_basic', 'threads_manage_insights'],
  TIKTOK: ['user.info.basic', 'video.list'],
};

// 가짜 SNS 계정 연결: 사용자가 입력한 코드가 그대로 계정 아이디가 된다(기존 가짜 인스타그램과 같다).
// 인스타그램 코드에 personal이 들어 있으면 개인 계정을, 토큰에 expired가 들어 있으면 만료를 흉내 낸다.
export class FakeSnsConnectAdapter extends SnsConnectPort {
  constructor(private readonly clock: Clock) {
    super();
  }

  beginConnect(
    platform: ApiMetricPlatform,
    creatorId: string,
    params: { state: string; codeChallenge?: string },
  ): Promise<{ connectUrl: string }> {
    // 값이 URL 예약 문자를 품어도 깨지지 않도록 쿼리는 URLSearchParams로 만든다(실제 어댑터도 같게).
    const query = new URLSearchParams({
      creator: creatorId,
      state: params.state,
    });
    if (params.codeChallenge !== undefined) {
      query.set('code_challenge', params.codeChallenge);
      query.set('code_challenge_method', 'S256');
    }
    return Promise.resolve({
      connectUrl: `https://fake.cora.invalid/connect/${platform.toLowerCase()}?${query.toString()}`,
    });
  }

  completeConnect(
    platform: ApiMetricPlatform,
    // 가짜는 크리에이터를 구분하지 않아 값을 쓰지 않는다.
    _creatorId: string,
    // 가짜는 codeVerifier를 검증하지 않는다(서비스가 state로 다시 만들어 넘기는지는 서비스 시험이 본다).
    params: { code: string; codeVerifier?: string },
  ): Promise<{
    externalAccountId: string;
    handle: string;
    followers: number | null;
    token: SnsTokenSet;
    scopes: string[];
  }> {
    const { code } = params;
    if (platform === 'INSTAGRAM' && code.toLowerCase().includes('personal')) {
      return Promise.reject(new SnsPersonalAccountError());
    }
    return Promise.resolve({
      externalAccountId: `fake-${platform.toLowerCase()}-${code}`,
      handle: code,
      // 가짜 인스타그램의 팔로워 수는 0이다(실제는 /me의 followers_count).
      followers: platform === 'INSTAGRAM' ? 0 : null,
      token: this.issue(
        platform,
        `${ACCESS_PREFIX}${code}`,
        platform === 'TIKTOK' ? `${REFRESH_PREFIX}${code}` : null,
      ),
      scopes: [...SCOPES[platform]],
    });
  }

  refresh(
    platform: ApiMetricPlatform,
    token: SnsTokenSet,
  ): Promise<SnsTokenSet> {
    if (token.accessToken.toLowerCase().includes('expired')) {
      return Promise.reject(new SnsTokenExpiredError());
    }
    if (platform !== 'TIKTOK') {
      // 인스타그램·스레드 장기 토큰은 같은 토큰의 만료만 60일 뒤로 늘어난다.
      return Promise.resolve(this.issue(platform, token.accessToken, null));
    }
    // 틱톡은 갱신 토큰 없이는 갱신할 수 없다(이미 만료된 연결과 같다).
    if (token.refreshToken === null) {
      return Promise.reject(new SnsTokenExpiredError());
    }
    // 틱톡은 갱신할 때마다 새 access token과 refresh token이 오고 옛 refresh token은 즉시 무효다(설계 2.3).
    // 시각이 같아도 직전 값과 달라지도록 갱신 횟수를 값 끝에 센다. access도 바꾸는 까닭은
    // 서비스가 새 토큰을 저장하지 않으면 시험이 실패해야 해서다.
    return Promise.resolve(
      this.issue(
        platform,
        nextCounted(token.accessToken),
        nextCounted(token.refreshToken),
      ),
    );
  }

  // 가짜는 아무것도 지울 게 없어 항상 성공한다.
  revoke(): Promise<void> {
    return Promise.resolve();
  }

  private issue(
    platform: ApiMetricPlatform,
    accessToken: string,
    refreshToken: string | null,
  ): SnsTokenSet {
    const now = this.clock.now().getTime();
    const tiktok = platform === 'TIKTOK';
    return {
      accessToken,
      refreshToken,
      accessExpiresAt: new Date(now + (tiktok ? DAY_MS : 60 * DAY_MS)),
      refreshExpiresAt: tiktok ? new Date(now + 365 * DAY_MS) : null,
    };
  }
}

// `fakerefresh:{code}` → `fakerefresh:{code}#1` → `#2` …(access token도 같은 방식)
function nextCounted(current: string): string {
  const match = /^(.*)#(\d+)$/.exec(current);
  return match ? `${match[1]}#${Number(match[2]) + 1}` : `${current}#1`;
}
