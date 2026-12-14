// 0단계 폴더에서 다른 모듈이 써도 되는 것만 내보낸다. 다른 모듈은 내부 파일이 아니라 이 파일로만 가져온다.
// 가짜 어댑터(Fake*)는 일부러 뺐다: 어떤 구현을 쓸지는 DI 모듈만 정하고, 서비스가 가짜를 직접 알면 안 된다.
export {
  API_METRIC_PLATFORMS,
  canReadByApi,
  SNS_PLATFORMS,
} from './sns-platform';
export type { ApiMetricPlatform, PostRef, SnsPlatform } from './sns-platform';
export { parseSnsPostUrl } from './sns-post-url';
export {
  PlatformMetricsPort,
  SnsMetricUnavailableError,
  SnsPersonalAccountError,
  SnsPostNotOwnedError,
  SnsRateLimitedError,
  SnsTokenExpiredError,
} from './platform-metrics.port';
export type { PostMetrics, SnsConnection } from './platform-metrics.port';
export { SnsCallbackPort } from './sns-callback.port';
export type { SnsCallbackKind, SnsCallbackRequest } from './sns-callback.port';
export { SnsConnectPort } from './sns-connect.port';
export type { SnsTokenSet } from './sns-connect.port';
export {
  primaryClicksOf,
  primaryViewsOf,
  VIEW_DEFINITIONS,
} from './view-definitions';
export type { ViewDefinition } from './view-definitions';
export {
  ANOMALY_POLICY,
  CLICK_ANOMALY_POLICY,
  detectViewAnomalies,
} from './anomaly';
export type { AnomalyFlag } from './anomaly';
export { VIA_LEGACY_VIEW_COUNT, viaSnsMetrics } from './via-sns-metrics';
export {
  CONNECT_PLATFORMS,
  isSnsPlatformOpen,
  platformOfFormat,
} from './sns-platform-gate';
export type { ConnectPlatform } from './sns-platform-gate';
export { parseMetaSignedRequest } from './meta-signed-request';
export type { MetaSignedRequest } from './meta-signed-request';
