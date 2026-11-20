import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../common/errors/app-error';
import { PHOTOS_BUCKET, PRIVATE_BUCKET, StoragePort } from './storage.port';

export interface BucketOptions {
  // 없으면 버킷 쪽 한도를 두지 않는다(프로젝트의 전역 업로드 한도만 적용된다).
  fileSizeLimit?: number;
  allowedMimeTypes: string[];
}

// 버킷의 파일 한도가 프로젝트의 전역 업로드 한도보다 커서 Storage가 거절한 경우. 다른 실패와 구분해서
// 부르는 쪽이 이 한 가지만 한도 없이 다시 시도할 수 있게 한다.
export class BucketSizeLimitError extends AppError {
  constructor() {
    super('INTERNAL', '버킷 파일 한도가 프로젝트의 전역 업로드 한도보다 커요.');
    this.name = 'BucketSizeLimitError';
  }
}

// storage-js의 StorageApiError는 status(400)와 statusCode('413')를 함께 담고 메시지는 아래 문장이다.
function isSizeLimitRejection(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { message, statusCode } = error as {
    message?: unknown;
    statusCode?: unknown;
  };
  return (
    String(statusCode) === '413' ||
    (typeof message === 'string' &&
      message.includes('exceeded the maximum allowed size'))
  );
}

// @supabase/supabase-js를 import하는 곳은 이 파일뿐이다.
export class SupabaseStorageAdapter extends StoragePort {
  private client?: SupabaseClient;

  constructor(
    private readonly supabaseUrl: string | undefined,
    private readonly serviceRoleKey: string | undefined,
  ) {
    super();
  }

  // 앱이 뜰 때가 아니라 처음 쓸 때 만든다. 개발에서 키가 비어도 Storage와 무관한 API는 돌아야 하고,
  // 운영에서 비면 Env 검증이 시작을 거부한다.
  private storage() {
    if (!this.client) {
      if (!this.supabaseUrl || !this.serviceRoleKey) {
        throw new AppError(
          'INTERNAL',
          'Storage 설정(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)이 비어 있어요.',
        );
      }
      // 서버가 서비스 키로 쓰는 클라이언트라 세션을 저장하거나 갱신하지 않는다.
      this.client = createClient(this.supabaseUrl, this.serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    return this.client.storage;
  }

  async createUploadUrl(
    path: string,
    bucket: string = PHOTOS_BUCKET,
  ): Promise<string> {
    const { data, error } = await this.storage()
      .from(bucket)
      .createSignedUploadUrl(path);
    // 원본 오류에는 내부 정보가 있을 수 있어 메시지를 사용자에게 그대로 넘기지 않는다.
    if (error || !data) {
      throw new AppError('INTERNAL', '사진 올릴 주소를 만들지 못했어요.');
    }
    return data.signedUrl;
  }

  async upload(
    path: string,
    bytes: Buffer,
    contentType: string,
  ): Promise<void> {
    const { error } = await this.storage()
      .from(PHOTOS_BUCKET)
      .upload(path, bytes, { contentType, upsert: true });
    if (error) {
      throw new AppError('INTERNAL', '사진을 올리지 못했어요.');
    }
  }

  publicUrl(path: string): string {
    return this.storage().from(PHOTOS_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  // 파일이 없으면 storage-js는 { data: false, error(404) }를 돌려준다. 그것은 오류가 아니라 "없음"이다.
  // 그 밖의 오류(네트워크, 권한, 던져진 예외)만 INTERNAL이다.
  async exists(path: string, bucket: string): Promise<boolean> {
    let result: { data: boolean | null; error: unknown };
    try {
      result = await this.storage().from(bucket).exists(path);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError('INTERNAL', '파일이 있는지 확인하지 못했어요.');
    }
    if (result.data === false) return false;
    if (result.error || result.data !== true) {
      throw new AppError('INTERNAL', '파일이 있는지 확인하지 못했어요.');
    }
    return true;
  }

  async signedReadUrl(path: string, ttlSeconds: number): Promise<string> {
    const { data, error } = await this.storage()
      .from(PRIVATE_BUCKET)
      .createSignedUrl(path, ttlSeconds);
    if (error || !data) {
      throw new AppError('INTERNAL', '파일을 읽을 주소를 만들지 못했어요.');
    }
    return data.signedUrl;
  }

  // yarn setup:supabase가 쓴다(포트에는 없다). 버킷이 없으면 만들고, 있으면 설정만 맞춘다.
  // 사진 버킷은 공개, 캡처 버킷은 비공개다. 서명된 업로드 주소는 크기를 강제하지 않아서, 크기·형식 제한을 저장소 쪽에도 둔다.
  async ensureBucket(
    name: string,
    options: BucketOptions & { public: boolean },
  ): Promise<'created' | 'updated'> {
    const storage = this.storage();
    const listed = await storage.listBuckets();
    if (listed.error) {
      throw new AppError('INTERNAL', 'Storage 버킷 목록을 읽지 못했어요.');
    }
    const exists = listed.data.some((b) => b.name === name);
    const { error } = exists
      ? await storage.updateBucket(name, options)
      : await storage.createBucket(name, options);
    if (error) {
      if (isSizeLimitRejection(error)) throw new BucketSizeLimitError();
      throw new AppError('INTERNAL', 'Storage 버킷을 설정하지 못했어요.');
    }
    return exists ? 'updated' : 'created';
  }
}
