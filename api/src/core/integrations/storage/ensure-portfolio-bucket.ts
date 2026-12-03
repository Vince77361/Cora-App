import {
  BucketEnsurer,
  ensureBucketWithFallback,
} from './ensure-bucket-with-fallback';
import {
  PORTFOLIO_BUCKET,
  PORTFOLIO_CONTENT_TYPES,
  PORTFOLIO_MAX_BYTES,
} from './storage.port';

// 대표 게시물 영상 버킷을 공개 + 100MB + mp4만으로 만들거나 맞춘다. 영상은 누구나 볼 수 있어야 해서 공개다.
// 전역 업로드 한도가 100MB보다 작으면 버킷 한도 없이 다시 시도한다(서버가 100MB를 검사한다).
export function ensurePortfolioBucket(
  storage: BucketEnsurer,
): Promise<{ result: 'created' | 'updated'; limitless: boolean }> {
  return ensureBucketWithFallback(storage, PORTFOLIO_BUCKET, {
    public: true,
    fileSizeLimit: PORTFOLIO_MAX_BYTES,
    allowedMimeTypes: [...PORTFOLIO_CONTENT_TYPES],
  });
}
