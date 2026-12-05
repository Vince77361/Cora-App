import {
  ActiveSnsConnection,
  SnsConnectionsReader,
} from '../../src/matching/sns-metrics/sns-connections.reader';
import {
  ApiMetricPlatform,
  ConnectPlatform,
} from '../../src/core/integrations/platform-metrics';
import { LiveSnsConnection } from '../../src/matching/sns-metrics/sns-connections.repository';

// 손으로 쓴 연결 저장소. 활성 연결만 넣어 두고 (크리에이터, 플랫폼)으로 찾는다.
export class FakeSnsConnectionsReader extends SnsConnectionsReader {
  private readonly rows: ActiveSnsConnection[] = [];
  readonly lookups: Array<{ creatorId: string; platform: ApiMetricPlatform }> =
    [];
  readonly liveLookups: Array<{
    creatorId: string;
    platform: ConnectPlatform;
  }> = [];
  // 이 id의 연결은 재연결이 필요한 상태로 돌려준다(findActive에서는 빠진다).
  readonly needsReconnect = new Set<string>();

  add(row: ActiveSnsConnection): void {
    this.rows.push(row);
  }

  findActive(
    creatorId: string,
    platform: ApiMetricPlatform,
  ): Promise<ActiveSnsConnection | null> {
    this.lookups.push({ creatorId, platform });
    const row = this.rows.find(
      (r) =>
        r.creatorId === creatorId &&
        r.platform === platform &&
        !this.needsReconnect.has(r.id),
    );
    return Promise.resolve(row ?? null);
  }

  findLive(
    creatorId: string,
    platform: ConnectPlatform,
  ): Promise<LiveSnsConnection | null> {
    this.liveLookups.push({ creatorId, platform });
    const row = this.rows.find(
      (r) => r.creatorId === creatorId && r.platform === platform,
    );
    if (row === undefined) return Promise.resolve(null);
    return Promise.resolve({
      id: row.id,
      creatorId: row.creatorId,
      platform,
      externalAccountId: row.externalAccountId,
      handle: row.handle,
      status: this.needsReconnect.has(row.id) ? 'NEEDS_RECONNECT' : 'ACTIVE',
      accessTokenEnc: row.accessTokenEnc,
      refreshTokenEnc: null,
      accessExpiresAt: row.accessExpiresAt,
      refreshExpiresAt: null,
      consentedAt: new Date('2026-12-01T00:00:00.000Z'),
    });
  }
}
