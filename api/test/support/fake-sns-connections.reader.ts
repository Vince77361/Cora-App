import {
  ActiveSnsConnection,
  SnsConnectionsReader,
} from '../../src/matching/sns-metrics/sns-connections.reader';
import { ApiMetricPlatform } from '../../src/core/integrations/platform-metrics';

// 손으로 쓴 연결 저장소. 활성 연결만 넣어 두고 (크리에이터, 플랫폼)으로 찾는다.
export class FakeSnsConnectionsReader extends SnsConnectionsReader {
  private readonly rows: ActiveSnsConnection[] = [];
  readonly lookups: Array<{ creatorId: string; platform: ApiMetricPlatform }> =
    [];

  add(row: ActiveSnsConnection): void {
    this.rows.push(row);
  }

  findActive(
    creatorId: string,
    platform: ApiMetricPlatform,
  ): Promise<ActiveSnsConnection | null> {
    this.lookups.push({ creatorId, platform });
    const row = this.rows.find(
      (r) => r.creatorId === creatorId && r.platform === platform,
    );
    return Promise.resolve(row ?? null);
  }
}
