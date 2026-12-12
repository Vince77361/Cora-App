import {
  PlatformMetricsPort,
  SnsConnectPort,
  type PostMetrics,
  type SnsTokenSet,
} from './index';
import {
  RoutingPlatformMetricsAdapter,
  RoutingSnsCallbackAdapter,
  RoutingSnsConnectAdapter,
  SnsPlatformNotSupportedError,
} from './routing-adapters';

const TOKEN: SnsTokenSet = {
  accessToken: 'a',
  refreshToken: null,
  accessExpiresAt: null,
  refreshExpiresAt: null,
};
const CONNECTION = {
  platform: 'INSTAGRAM' as const,
  externalAccountId: '1',
  handle: 'h',
  accessToken: 't',
};
const REF = {
  platform: 'INSTAGRAM' as const,
  postKey: 'abc',
  url: 'https://www.instagram.com/reel/abc/',
};
const METRICS: PostMetrics = {
  views: 1,
  viewsMetricName: 'views',
  observedAt: new Date('2026-12-12T00:00:00.000Z'),
};

// 인스타그램 구현 자리에 넣는 손으로 쓴 가짜: 어느 인자로 불렸는지 남긴다.
class StubConnect extends SnsConnectPort {
  calls: string[] = [];
  beginConnect(platform: string) {
    this.calls.push(`begin:${platform}`);
    return Promise.resolve({ connectUrl: 'https://ig/auth' });
  }
  completeConnect(platform: string) {
    this.calls.push(`complete:${platform}`);
    return Promise.resolve({
      externalAccountId: '1',
      handle: 'h',
      followers: 3,
      token: TOKEN,
      scopes: [],
    });
  }
  refresh(platform: string) {
    this.calls.push(`refresh:${platform}`);
    return Promise.resolve(TOKEN);
  }
  revoke(platform: string) {
    this.calls.push(`revoke:${platform}`);
    return Promise.resolve();
  }
}

class StubMetrics extends PlatformMetricsPort {
  calls: string[] = [];
  verifyOwnership() {
    this.calls.push('verify');
    return Promise.resolve(true);
  }
  readMetrics() {
    this.calls.push('read');
    return Promise.resolve(METRICS);
  }
}

class StubCallback {
  calls: string[] = [];
  verify(platform: string, kind: string) {
    this.calls.push(`${platform}:${kind}`);
    return Promise.resolve({ externalAccountId: '1' });
  }
}

describe('RoutingSnsConnectAdapter', () => {
  it('routes INSTAGRAM to the instagram adapter', async () => {
    const instagram = new StubConnect();
    const router: SnsConnectPort = new RoutingSnsConnectAdapter({ instagram });
    await router.beginConnect('INSTAGRAM', 'c', { state: 's' });
    await router.completeConnect('INSTAGRAM', 'c', { code: 'x' });
    await router.refresh('INSTAGRAM', TOKEN);
    await router.revoke('INSTAGRAM', TOKEN);
    expect(instagram.calls).toEqual([
      'begin:INSTAGRAM',
      'complete:INSTAGRAM',
      'refresh:INSTAGRAM',
      'revoke:INSTAGRAM',
    ]);
  });

  it('throws SnsPlatformNotSupportedError for TIKTOK and THREADS', async () => {
    const instagram = new StubConnect();
    const router: SnsConnectPort = new RoutingSnsConnectAdapter({ instagram });
    for (const platform of ['TIKTOK', 'THREADS'] as const) {
      await expect(
        router.beginConnect(platform, 'c', { state: 's' }),
      ).rejects.toBeInstanceOf(SnsPlatformNotSupportedError);
      await expect(
        router.completeConnect(platform, 'c', { code: 'x' }),
      ).rejects.toBeInstanceOf(SnsPlatformNotSupportedError);
      await expect(router.refresh(platform, TOKEN)).rejects.toBeInstanceOf(
        SnsPlatformNotSupportedError,
      );
      await expect(router.revoke(platform, TOKEN)).rejects.toBeInstanceOf(
        SnsPlatformNotSupportedError,
      );
    }
    expect(instagram.calls).toEqual([]);
  });
});

describe('RoutingPlatformMetricsAdapter', () => {
  it('routes INSTAGRAM to the instagram adapter', async () => {
    const instagram = new StubMetrics();
    const router: PlatformMetricsPort = new RoutingPlatformMetricsAdapter({
      instagram,
    });
    await expect(router.verifyOwnership(CONNECTION, REF)).resolves.toBe(true);
    await expect(router.readMetrics(CONNECTION, REF)).resolves.toBe(METRICS);
    expect(instagram.calls).toEqual(['verify', 'read']);
  });

  it('throws SnsPlatformNotSupportedError for TIKTOK and THREADS', async () => {
    const instagram = new StubMetrics();
    const router: PlatformMetricsPort = new RoutingPlatformMetricsAdapter({
      instagram,
    });
    for (const platform of ['TIKTOK', 'THREADS'] as const) {
      const connection = { ...CONNECTION, platform };
      const ref = { ...REF, platform };
      await expect(
        router.verifyOwnership(connection, ref),
      ).rejects.toBeInstanceOf(SnsPlatformNotSupportedError);
      await expect(router.readMetrics(connection, ref)).rejects.toBeInstanceOf(
        SnsPlatformNotSupportedError,
      );
    }
    expect(instagram.calls).toEqual([]);
  });
});

describe('RoutingSnsCallbackAdapter', () => {
  const request = { rawBody: '', headers: {} };

  it('routes INSTAGRAM to the instagram adapter', async () => {
    const instagram = new StubCallback();
    const router = new RoutingSnsCallbackAdapter({
      instagram,
    });
    await expect(
      router.verify('INSTAGRAM', 'DEAUTHORIZE', request),
    ).resolves.toEqual({ externalAccountId: '1' });
    expect(instagram.calls).toEqual(['INSTAGRAM:DEAUTHORIZE']);
  });

  it('throws SnsPlatformNotSupportedError for TIKTOK and THREADS', async () => {
    const instagram = new StubCallback();
    const router = new RoutingSnsCallbackAdapter({
      instagram,
    });
    for (const platform of ['TIKTOK', 'THREADS'] as const) {
      await expect(
        router.verify(platform, 'DATA_DELETION', request),
      ).rejects.toBeInstanceOf(SnsPlatformNotSupportedError);
    }
    expect(instagram.calls).toEqual([]);
  });

  it('names the error after its class', () => {
    expect(new SnsPlatformNotSupportedError('TIKTOK').name).toBe(
      'SnsPlatformNotSupportedError',
    );
  });
});
