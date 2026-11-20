import {
  BucketOptions,
  BucketSizeLimitError,
} from './supabase-storage.adapter';
import {
  DRAFTS_BUCKET,
  DRAFTS_CONTENT_TYPES,
  DRAFTS_MAX_BYTES,
} from './storage.port';

interface BucketEnsurer {
  ensureBucket(
    name: string,
    options: BucketOptions & { public: boolean },
  ): Promise<'created' | 'updated'>;
}

// 초안 버킷을 비공개 + 300MB + 허용 형식 5개로 만들거나 맞춘다.
// 개발 프로젝트의 전역 업로드 한도가 300MB보다 작으면 Storage가 버킷 한도를 거절한다. 그 한 가지 오류에 한해서만
// 버킷 한도 없이(비공개와 허용 형식은 그대로) 다시 시도하고 limitless로 알린다. 이때 300MB는 서버가 검사한다.
// 다른 오류와, 한도 없이 다시 해도 나는 오류는 그대로 던진다.
export async function ensureDraftsBucket(
  storage: BucketEnsurer,
): Promise<{ result: 'created' | 'updated'; limitless: boolean }> {
  const base = { public: false, allowedMimeTypes: [...DRAFTS_CONTENT_TYPES] };
  try {
    const result = await storage.ensureBucket(DRAFTS_BUCKET, {
      ...base,
      fileSizeLimit: DRAFTS_MAX_BYTES,
    });
    return { result, limitless: false };
  } catch (error) {
    if (!(error instanceof BucketSizeLimitError)) throw error;
  }
  const result = await storage.ensureBucket(DRAFTS_BUCKET, base);
  return { result, limitless: true };
}
