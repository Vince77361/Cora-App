import {
  BucketEnsurer,
  ensureBucketWithFallback,
} from './ensure-bucket-with-fallback';
import {
  DRAFTS_BUCKET,
  DRAFTS_CONTENT_TYPES,
  DRAFTS_MAX_BYTES,
} from './storage.port';

// 초안 버킷을 비공개 + 300MB + 허용 형식 5개로 만들거나 맞춘다.
// 전역 업로드 한도가 300MB보다 작으면 버킷 한도 없이 다시 시도한다(서버가 300MB를 검사한다).
export function ensureDraftsBucket(
  storage: BucketEnsurer,
): Promise<{ result: 'created' | 'updated'; limitless: boolean }> {
  return ensureBucketWithFallback(storage, DRAFTS_BUCKET, {
    public: false,
    fileSizeLimit: DRAFTS_MAX_BYTES,
    allowedMimeTypes: [...DRAFTS_CONTENT_TYPES],
  });
}
