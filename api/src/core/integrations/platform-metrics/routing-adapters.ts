import {
  PlatformMetricsPort,
  type PostMetrics,
  type SnsConnection,
} from './platform-metrics.port';
import type { SnsCallbackKind, SnsCallbackRequest } from './sns-callback.port';
import { SnsCallbackPort } from './sns-callback.port';
import { SnsConnectPort, type SnsTokenSet } from './sns-connect.port';
import type { ConnectPlatform } from './sns-platform-gate';
import type { ApiMetricPlatform, PostRef } from './sns-platform';

// 실제 구현이 없는 플랫폼(틱톡·스레드)이 real 어댑터에 닿았다. 게이트가 닫혀 있고 시작 검사가 막아 닿지 않는 것이
// 정상이다. 닿았다면 조용히 다른 플랫폼 구현으로 가지 않게 이름이 분명한 오류로 멈춘다.
export class SnsPlatformNotSupportedError extends Error {
  constructor(platform: string) {
    super(`sns platform not supported: ${platform}`);
    this.name = 'SnsPlatformNotSupportedError';
  }
}

// 포트의 ConnectPlatform에는 아직 INSTAGRAM이 없다(연결 API로 옮기는 4번 작업이 더한다). 그때까지 라우터가 먼저 받는다.
export type CallbackPlatform = ConnectPlatform | 'INSTAGRAM';

// 라우터가 인스타그램 몫에게 기대는 모양. 구현체(InstagramCallbackAdapter)가 이 모양을 채운다.
export interface InstagramCallbackVerifier {
  verify(
    platform: CallbackPlatform,
    kind: SnsCallbackKind,
    req: SnsCallbackRequest,
  ): Promise<{ externalAccountId: string } | null>;
}

// 어느 플랫폼이든 인스타그램 몫이 아니면 막는다. 새 플랫폼이 생기면 여기 분기를 더한다.
function assertInstagram(platform: string): void {
  if (platform !== 'INSTAGRAM')
    throw new SnsPlatformNotSupportedError(platform);
}

// SNS_CONNECT_ADAPTER=real: 플랫폼별 연결 구현으로 보내는 라우터.
export class RoutingSnsConnectAdapter extends SnsConnectPort {
  private readonly instagram: SnsConnectPort;

  constructor(deps: { instagram: SnsConnectPort }) {
    super();
    this.instagram = deps.instagram;
  }

  async beginConnect(
    platform: ApiMetricPlatform,
    creatorId: string,
    params: { state: string; codeChallenge?: string },
  ): Promise<{ connectUrl: string }> {
    assertInstagram(platform);
    return this.instagram.beginConnect(platform, creatorId, params);
  }

  async completeConnect(
    platform: ApiMetricPlatform,
    creatorId: string,
    params: { code: string; codeVerifier?: string },
  ): ReturnType<SnsConnectPort['completeConnect']> {
    assertInstagram(platform);
    return this.instagram.completeConnect(platform, creatorId, params);
  }

  async refresh(
    platform: ApiMetricPlatform,
    token: SnsTokenSet,
  ): Promise<SnsTokenSet> {
    assertInstagram(platform);
    return this.instagram.refresh(platform, token);
  }

  async revoke(platform: ApiMetricPlatform, token: SnsTokenSet): Promise<void> {
    assertInstagram(platform);
    return this.instagram.revoke(platform, token);
  }
}

// PLATFORM_METRICS_ADAPTER=real: 연결 계정의 플랫폼으로 지표 구현을 고른다.
export class RoutingPlatformMetricsAdapter extends PlatformMetricsPort {
  private readonly instagram: PlatformMetricsPort;

  constructor(deps: { instagram: PlatformMetricsPort }) {
    super();
    this.instagram = deps.instagram;
  }

  async verifyOwnership(
    connection: SnsConnection,
    ref: PostRef,
  ): Promise<boolean> {
    assertInstagram(connection.platform);
    return this.instagram.verifyOwnership(connection, ref);
  }

  async readMetrics(
    connection: SnsConnection,
    ref: PostRef,
    options?: { submittedAt: Date },
  ): Promise<PostMetrics> {
    assertInstagram(connection.platform);
    return this.instagram.readMetrics(connection, ref, options);
  }
}

// SNS_CONNECT_ADAPTER=real: 해제·삭제 콜백 검증을 플랫폼별 구현으로 보낸다.
// 포트(SnsCallbackPort)의 플랫폼 타입을 넓혀 INSTAGRAM도 받는다(좁은 타입을 받는 호출부와도 맞는다).
export class RoutingSnsCallbackAdapter extends SnsCallbackPort {
  private readonly instagram: InstagramCallbackVerifier;

  constructor(deps: { instagram: InstagramCallbackVerifier }) {
    super();
    this.instagram = deps.instagram;
  }

  async verify(
    platform: CallbackPlatform,
    kind: SnsCallbackKind,
    req: SnsCallbackRequest,
  ): Promise<{ externalAccountId: string } | null> {
    assertInstagram(platform);
    return this.instagram.verify(platform, kind, req);
  }
}
