import * as barrel from './index';

describe('platform-metrics barrel', () => {
  it('exports the public pieces', () => {
    expect(barrel.SNS_PLATFORMS).toBeDefined();
    expect(barrel.API_METRIC_PLATFORMS).toBeDefined();
    expect(typeof barrel.canReadByApi).toBe('function');
    expect(typeof barrel.parseSnsPostUrl).toBe('function');
    expect(barrel.PlatformMetricsPort).toBeDefined();
    expect(barrel.SnsConnectPort).toBeDefined();
    expect(barrel.SnsCallbackPort).toBeDefined();
    expect(barrel.SnsPersonalAccountError).toBeDefined();
    expect(barrel.SnsTokenExpiredError).toBeDefined();
    expect(barrel.SnsRateLimitedError).toBeDefined();
    expect(barrel.SnsMetricUnavailableError).toBeDefined();
    expect(barrel.SnsPostNotOwnedError).toBeDefined();
    expect(barrel.VIEW_DEFINITIONS).toBeDefined();
    expect(typeof barrel.primaryViewsOf).toBe('function');
    expect(typeof barrel.detectViewAnomalies).toBe('function');
    expect(barrel.ANOMALY_POLICY).toBeDefined();
  });

  it('does not expose the fake adapters', () => {
    const names = Object.keys(barrel);
    expect(names.filter((n) => n.startsWith('Fake'))).toEqual([]);
  });
});
