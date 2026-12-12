// sns-metrics 모듈이 다른 모듈에 내놓는 것만 모았다. settlements·offers 같은 바깥 모듈은 내부 파일이 아니라 이 파일로만 가져온다.
export { SnsMetricsModule } from './sns-metrics.module';
export {
  MSG_PERSONAL_ACCOUNT,
  SnsConnectionsService,
} from './sns-connections.service';
export type {
  EnsureFreshResult,
  SnsCallbackResult,
  SnsConnectionSummary,
} from './sns-connections.service';
export { SnsMetricsService } from './sns-metrics.service';
export type { OwnershipResult } from './sns-metrics.service';
export { postRefOf } from './post-ref-of';
export { buildSnapshotMetrics, parseSnapshotMetrics } from './snapshot-metrics';
export type { SnapshotMetrics } from './snapshot-metrics';
export { SnsReadFailedError } from './view-read-errors';
export type { ViewReadOutcome } from './view-read-errors';
