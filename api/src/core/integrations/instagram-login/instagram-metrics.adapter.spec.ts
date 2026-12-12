import { FakeClock } from '../../../../test/support/fake-clock';
import { FakeHttpFetch } from '../../../../test/support/fake-http-fetch';
import {
  SnsPostNotOwnedError,
  type PostRef,
  type SnsConnection,
} from '../platform-metrics';
import { InstagramLoginClient } from './instagram-login.client';
import { InstagramMetricsAdapter } from './instagram-metrics.adapter';

const NOW = new Date('2026-12-12T00:00:00.000Z');
const GRAPH = 'https://graph.instagram.com/v27.0';
const USER = '17841400000000000';

const connection: SnsConnection = {
  platform: 'INSTAGRAM',
  externalAccountId: USER,
  handle: 'cora_creator',
  accessToken: 'TOKEN',
};
const ref: PostRef = {
  platform: 'INSTAGRAM',
  postKey: 'DAbCdEfGhIj',
  url: 'https://www.instagram.com/reel/DAbCdEfGhIj/',
};

function setup() {
  const http = new FakeHttpFetch();
  const client = new InstagramLoginClient({
    http: http.fetch,
    clock: new FakeClock(NOW),
    config: { appId: 'app', appSecret: 'secret', redirectUri: 'https://x/cb' },
  });
  const adapter = new InstagramMetricsAdapter({
    client,
    clock: new FakeClock(NOW),
  });
  return { http, adapter };
}

const mediaFound = () =>
  Response.json({ data: [{ id: 'm1', shortcode: 'DAbCdEfGhIj' }] });
const mediaMissing = () => Response.json({ data: [] });

describe('InstagramMetricsAdapter', () => {
  describe('verifyOwnership', () => {
    it('is false for a non-instagram ref or connection, true when the shortcode is found', async () => {
      const { http, adapter } = setup();
      http.on('GET', `${GRAPH}/${USER}/media`, mediaFound);

      await expect(
        adapter.verifyOwnership(connection, { ...ref, platform: 'THREADS' }),
      ).resolves.toBe(false);
      await expect(
        adapter.verifyOwnership({ ...connection, platform: 'THREADS' }, ref),
      ).resolves.toBe(false);
      // 플랫폼이 달라서 끝난 경우는 네트워크로 나가지 않는다.
      expect(http.requests).toHaveLength(0);

      await expect(adapter.verifyOwnership(connection, ref)).resolves.toBe(
        true,
      );
    });

    it('is false when the shortcode is not in the account media', async () => {
      const { http, adapter } = setup();
      http.on('GET', `${GRAPH}/${USER}/media`, mediaMissing);
      await expect(adapter.verifyOwnership(connection, ref)).resolves.toBe(
        false,
      );
    });
  });

  describe('readMetrics', () => {
    it("returns views and secondary metrics with viewsMetricName 'views'", async () => {
      const { http, adapter } = setup();
      http
        .on('GET', `${GRAPH}/${USER}/media`, mediaFound)
        .on('GET', `${GRAPH}/m1/insights`, () =>
          Response.json({
            data: [
              { name: 'views', values: [{ value: 15320 }] },
              { name: 'reach', values: [{ value: 11040 }] },
              { name: 'likes', values: [{ value: 120 }] },
              { name: 'comments', values: [{ value: 8 }] },
              { name: 'saved', values: [{ value: 31 }] },
              { name: 'shares', values: [{ value: 12 }] },
            ],
          }),
        );
      await expect(adapter.readMetrics(connection, ref)).resolves.toEqual({
        views: 15320,
        viewsMetricName: 'views',
        reach: 11040,
        likes: 120,
        comments: 8,
        saves: 31,
        shares: 12,
        observedAt: NOW,
      });
    });

    it('returns null views when the insights are empty', async () => {
      const { http, adapter } = setup();
      http
        .on('GET', `${GRAPH}/${USER}/media`, mediaFound)
        .on('GET', `${GRAPH}/m1/insights`, () => Response.json({ data: [] }));
      await expect(adapter.readMetrics(connection, ref)).resolves.toEqual({
        views: null,
        viewsMetricName: 'views',
        observedAt: NOW,
      });
    });

    it('throws SnsPostNotOwnedError when the media is not found', async () => {
      const { http, adapter } = setup();
      http.on('GET', `${GRAPH}/${USER}/media`, mediaMissing);
      await expect(adapter.readMetrics(connection, ref)).rejects.toBeInstanceOf(
        SnsPostNotOwnedError,
      );
    });

    it('throws SnsPostNotOwnedError for another platform without calling the network', async () => {
      const { http, adapter } = setup();
      await expect(
        adapter.readMetrics(connection, { ...ref, platform: 'THREADS' }),
      ).rejects.toBeInstanceOf(SnsPostNotOwnedError);
      expect(http.requests).toHaveLength(0);
    });
  });
});
