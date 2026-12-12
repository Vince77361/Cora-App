import { Clock } from '../../common/clock';
import {
  PlatformMetricsPort,
  SnsPostNotOwnedError,
  type PostMetrics,
  type PostRef,
  type SnsConnection,
} from '../platform-metrics';
import { InstagramLoginClient } from './instagram-login.client';

// PlatformMetricsPort의 인스타그램 구현. media id를 저장하는 캐시는 두지 않는다(하루 1회 읽어 한도에 여유가 있다).
export class InstagramMetricsAdapter extends PlatformMetricsPort {
  private readonly client: InstagramLoginClient;
  private readonly clock: Clock;

  constructor(deps: { client: InstagramLoginClient; clock: Clock }) {
    super();
    this.client = deps.client;
    this.clock = deps.clock;
  }

  async verifyOwnership(
    connection: SnsConnection,
    ref: PostRef,
  ): Promise<boolean> {
    if (!isInstagram(connection, ref)) return false;
    const media = await this.client.findMediaByShortcode(
      connection.accessToken,
      connection.externalAccountId,
      ref.postKey,
    );
    return media !== null;
  }

  async readMetrics(
    connection: SnsConnection,
    ref: PostRef,
  ): Promise<PostMetrics> {
    // 플랫폼이 다르거나 목록에서 못 찾은 것은 모두 "연결 계정의 게시물이 아님"이다.
    if (!isInstagram(connection, ref)) throw new SnsPostNotOwnedError();
    const media = await this.client.findMediaByShortcode(
      connection.accessToken,
      connection.externalAccountId,
      ref.postKey,
    );
    if (media === null) throw new SnsPostNotOwnedError();
    const insights = await this.client.insights(
      connection.accessToken,
      media.id,
    );
    const metrics: PostMetrics = {
      // 인사이트에 views가 없으면 0이 아니라 null이다(아직 값이 없다는 뜻).
      views: insights.views ?? null,
      viewsMetricName: 'views',
      observedAt: this.clock.now(),
    };
    if (insights.likes !== undefined) metrics.likes = insights.likes;
    if (insights.comments !== undefined) metrics.comments = insights.comments;
    if (insights.shares !== undefined) metrics.shares = insights.shares;
    if (insights.reach !== undefined) metrics.reach = insights.reach;
    // 인스타그램 이름은 saved, Cora의 이름은 saves다.
    if (insights.saved !== undefined) metrics.saves = insights.saved;
    return metrics;
  }
}

function isInstagram(connection: SnsConnection, ref: PostRef): boolean {
  return connection.platform === 'INSTAGRAM' && ref.platform === 'INSTAGRAM';
}
