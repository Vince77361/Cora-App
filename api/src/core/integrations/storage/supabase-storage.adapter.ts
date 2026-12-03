import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../common/errors/app-error';
import {
  DRAFTS_BUCKET,
  DRAFTS_CONTENT_TYPES,
  PHOTOS_BUCKET,
  PORTFOLIO_BUCKET,
  PORTFOLIO_CONTENT_TYPES,
  PRIVATE_BUCKET,
  StoragePort,
  TransferBucket,
} from './storage.port';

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
// 프록시 등이 내는 다른 413까지 한도 오류로 보면 엉뚱한 실패를 한도 없이 다시 시도하게 되므로 둘 다 맞을 때만 참이다.
function isSizeLimitRejection(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { message, statusCode } = error as {
    message?: unknown;
    statusCode?: unknown;
  };
  return (
    String(statusCode) === '413' &&
    typeof message === 'string' &&
    message.includes('exceeded the maximum allowed size')
  );
}

// Storage의 "그 파일이 없음". 없는 경로를 stat하면 상태 400/404와 'not found' 메시지가 섞여 오므로 둘 다 본다.
// "Bucket not found"는 파일 없음이 아니라 설정 오류라서 제외한다(null로 삼키면 원인이 가려진다).
function isNotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { status, statusCode, message } = error as {
    status?: unknown;
    statusCode?: unknown;
    message?: unknown;
  };
  if (typeof message === 'string' && /bucket/i.test(message)) return false;
  return (
    String(status) === '404' ||
    String(statusCode) === '404' ||
    (typeof message === 'string' && /not found/i.test(message))
  );
}

// Storage의 "이미 있음"(409 Duplicate). 상태 코드가 문자열·숫자로 오고 메시지로만 오는 경우도 있어 함께 본다.
function isAlreadyExists(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const {
    status,
    statusCode,
    message,
    error: name,
  } = error as {
    status?: unknown;
    statusCode?: unknown;
    message?: unknown;
    error?: unknown;
  };
  return (
    String(status) === '409' ||
    String(statusCode) === '409' ||
    (typeof name === 'string' && /duplicate/i.test(name)) ||
    (typeof message === 'string' && /already exists/i.test(message))
  );
}

// 서명 업로드 토큰은 JWT이고 exp(초)가 만료다. 서버 시계를 쓰지 않고 Storage가 정한 만료를 그대로 믿는다.
function expiryOfToken(token: string): Date | null {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as { exp?: unknown };
    return typeof payload.exp === 'number'
      ? new Date(payload.exp * 1000)
      : null;
  } catch {
    return null;
  }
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
    bucket: typeof PHOTOS_BUCKET | typeof PORTFOLIO_BUCKET = PHOTOS_BUCKET,
  ): Promise<void> {
    const { error } = await this.storage()
      .from(bucket)
      .upload(path, bytes, { contentType, upsert: true });
    if (error) {
      throw new AppError('INTERNAL', '사진을 올리지 못했어요.');
    }
  }

  publicUrl(
    path: string,
    bucket: typeof PHOTOS_BUCKET | typeof PORTFOLIO_BUCKET = PHOTOS_BUCKET,
  ): string {
    return this.storage().from(bucket).getPublicUrl(path).data.publicUrl;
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

  async signedReadUrl(path: string, ttlSeconds: number): Promise<string>;
  async signedReadUrl(
    bucket: typeof DRAFTS_BUCKET,
    path: string,
    ttlSeconds: number,
  ): Promise<string>;
  async signedReadUrl(
    first: string,
    second: string | number,
    third?: number,
  ): Promise<string> {
    const [bucket, path, ttlSeconds] =
      typeof second === 'number'
        ? [PRIVATE_BUCKET, first, second]
        : [first, second, third as number];
    const { data, error } = await this.storage()
      .from(bucket)
      .createSignedUrl(path, ttlSeconds);
    if (error || !data) {
      throw new AppError('INTERNAL', '파일을 읽을 주소를 만들지 못했어요.');
    }
    return data.signedUrl;
  }

  async createResumableUpload(
    bucket: TransferBucket,
    path: string,
    contentType: string,
  ): Promise<{ endpoint: string; token: string; expiresAt: Date }> {
    // 버킷의 허용 형식도 막지만, 토큰을 내주기 전에 서버가 먼저 거른다. 버킷마다 허용 형식이 다르다.
    const allowed: readonly string[] =
      bucket === PORTFOLIO_BUCKET
        ? PORTFOLIO_CONTENT_TYPES
        : DRAFTS_CONTENT_TYPES;
    if (!allowed.includes(contentType)) {
      throw new AppError('VALIDATION_FAILED', '올릴 수 없는 파일 형식이에요.');
    }
    const { data, error } = await this.storage()
      .from(bucket)
      .createSignedUploadUrl(path);
    // 같은 경로에 객체가 이미 있으면 Storage가 중복 오류로 거절한다(서버 오류가 아니라 올리기 상태가 맞지 않는 것).
    if (isAlreadyExists(error)) {
      throw new AppError(
        'CONFLICT',
        '이미 올라온 파일이 있어요. 이 판본을 그만두고 다시 올려 주세요.',
      );
    }
    if (error || !data) {
      throw new AppError('INTERNAL', '파일 올릴 주소를 만들지 못했어요.');
    }
    const expiresAt = expiryOfToken(data.token);
    if (!expiresAt) {
      throw new AppError('INTERNAL', '파일 올릴 주소를 만들지 못했어요.');
    }
    return {
      // 서명 업로드 토큰은 `/upload/resumable`(Authorization 용)이 아니라 `/upload/resumable/sign/{버킷}/{경로}`에 `x-signature`로
      // 보내야 TUS 올리기가 만들어진다(실제 개발 Supabase 확인: 앞 주소는 400/403). 앱이 Supabase 경로 규칙을 모르게
      // 완성된 생성 주소를 준다. 설정 값 끝의 `/`가 `//storage`가 되지 않게 지우고, 경로는 조각마다 인코딩한다.
      endpoint: `${(this.supabaseUrl ?? '').replace(/\/+$/, '')}/storage/v1/upload/resumable/sign/${encodeURIComponent(bucket)}/${path.split('/').map(encodeURIComponent).join('/')}`,
      token: data.token,
      expiresAt,
    };
  }

  // 클라이언트가 말한 크기가 아니라 저장소가 가진 실제 값이다. 파일이 없으면 null, 그 밖의 오류는 INTERNAL.
  async stat(
    bucket: TransferBucket,
    path: string,
  ): Promise<{ sizeBytes: number; contentType: string } | null> {
    let result: Awaited<
      ReturnType<ReturnType<SupabaseStorageAdapter['bucketApi']>['info']>
    >;
    try {
      result = await this.bucketApi(bucket).info(path);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError('INTERNAL', '파일 정보를 읽지 못했어요.');
    }
    if (result.error) {
      if (isNotFound(result.error)) return null;
      throw new AppError('INTERNAL', '파일 정보를 읽지 못했어요.');
    }
    const { size, contentType } = result.data;
    if (typeof size !== 'number') {
      throw new AppError('INTERNAL', '파일 정보를 읽지 못했어요.');
    }
    return { sizeBytes: size, contentType: contentType ?? '' };
  }

  async remove(
    bucket: TransferBucket | typeof PHOTOS_BUCKET,
    paths: string[],
  ): Promise<void> {
    if (paths.length === 0) return;
    // Storage는 없는 경로를 오류로 치지 않고 지운 것만 돌려준다.
    const { error } = await this.bucketApi(bucket).remove(paths);
    if (error) {
      throw new AppError('INTERNAL', '파일을 지우지 못했어요.');
    }
  }

  private bucketApi(bucket: string) {
    return this.storage().from(bucket);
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
