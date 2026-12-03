import {
  BucketOptions,
  BucketSizeLimitError,
} from './supabase-storage.adapter';

export interface BucketEnsurer {
  ensureBucket(
    name: string,
    options: BucketOptions & { public: boolean },
  ): Promise<'created' | 'updated'>;
}

// 버킷을 한도와 함께 만들거나 맞춘다. 프로젝트의 전역 업로드 한도가 버킷 한도보다 작으면 Storage가 버킷 한도를 거절한다.
// 그 한 가지 오류(BucketSizeLimitError)에 한해서만 버킷 한도 없이(공개 여부와 허용 형식은 그대로) 다시 시도하고 limitless로 알린다.
// 이때 크기는 서버가 검사한다. 다른 오류와, 한도 없이 다시 해도 나는 오류는 그대로 던진다.
export async function ensureBucketWithFallback(
  storage: BucketEnsurer,
  name: string,
  options: BucketOptions & { public: boolean; fileSizeLimit: number },
): Promise<{ result: 'created' | 'updated'; limitless: boolean }> {
  try {
    const result = await storage.ensureBucket(name, options);
    return { result, limitless: false };
  } catch (error) {
    if (!(error instanceof BucketSizeLimitError)) throw error;
  }
  // 이미 있는 버킷이면 fileSizeLimit 없이 updateBucket을 불러도 기존 한도를 지우지 못한다. 그래서 이 재시도는
  // 한도가 없던 버킷을 만들거나 맞추는 용도이고, 한도를 되돌리려면 대시보드에서 직접 지워야 한다.
  const result = await storage.ensureBucket(name, {
    public: options.public,
    allowedMimeTypes: options.allowedMimeTypes,
  });
  return { result, limitless: true };
}
