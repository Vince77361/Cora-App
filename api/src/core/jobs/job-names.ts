// 작업 큐에 올릴 수 있는 작업 이름. 처리기는 각 기능 모듈이 JobHandlerRegistry에 등록한다.
export const JOB_NAMES = [
  'view-snapshot',
  'settle',
  'refund-unsubmitted',
  'submit-reminder',
  'decline-notice',
  'payment-due-expiry',
  'offer-response-expiry',
  'payment-recheck',
  'cancel-request-expiry',
  'cancel-refund',
  'brand-halt-check',
  'payout-send',
  'settlement-auto-confirm',
  'delivery-auto-confirm',
  'evidence-missing-halt',
  'settle-fixed',
  'draft-due-reminder',
  'draft-brand-reminder',
  'draft-file-cleanup',
  'instagram-followers-refresh',
  'sns-token-refresh',
  'account-deletion',
  'retention-purge',
  'operator-alert',
] as const;

export type JobName = (typeof JOB_NAMES)[number];

// 처리기 없이 이름만 남긴다(광고주 통합): 배포 전 큐에 남은 작업이 '처리기 없음'으로 재시도 없이 끝나게. 정리 판에서 지운다.
export const RETIRED_JOB_NAMES = [
  'brand-halt-check',
  'settle-fixed',
  'draft-due-reminder',
  'draft-brand-reminder',
  'draft-file-cleanup',
] as const satisfies readonly JobName[];
