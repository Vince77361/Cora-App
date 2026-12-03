import { Clock, SystemClock } from '../../src/core/common/clock';
import { AppError } from '../../src/core/common/errors/app-error';
import {
  DRAFTS_BUCKET,
  DRAFTS_CONTENT_TYPES,
  PHOTOS_BUCKET,
  PORTFOLIO_BUCKET,
  PORTFOLIO_CONTENT_TYPES,
  StoragePort,
  TransferBucket,
} from '../../src/core/integrations/storage/storage.port';

// 실제 서명 업로드 토큰과 같은 2시간.
const RESUMABLE_TTL_MS = 2 * 60 * 60 * 1000;

// 네트워크 없이 Storage를 흉내 낸다. 주소를 발급한 경로와 올린 파일을 기록해 테스트가 확인한다.
export class FakeStoragePort extends StoragePort {
  readonly uploadUrlPaths: string[] = [];
  // 업로드 주소를 발급한 버킷(경로와 같은 순서).
  readonly uploadUrlBuckets: string[] = [];
  // 올라가 있지 않다고 흉내 낼 경로(주소는 발급됐지만 PUT이 실패한 경우). 기본은 주소를 발급한 경로가 올라간 것으로 본다.
  readonly missing = new Set<string>();
  // 서명이 실패하는 것으로 흉내 낼지.
  failSigning = false;
  // 읽기 주소를 서명해 준 경로와 기한(초).
  readonly signedReads: { path: string; ttlSeconds: number }[] = [];
  readonly uploaded: {
    path: string;
    bytes: Buffer;
    contentType: string;
    bucket: string;
  }[] = [];
  // 비공개 초안 버킷의 읽기 주소 발급 기록(만료 포함). 주소는 `fake://drafts/<path>?exp=<epoch초>` 꼴이다.
  readonly issuedReadUrls: {
    bucket: string;
    path: string;
    ttlSec: number;
    url: string;
    expiresAt: Date;
  }[] = [];
  // 이어 올리기 토큰 발급 기록.
  readonly resumableUploads: {
    bucket: string;
    path: string;
    contentType: string;
  }[] = [];
  // 지우라고 부른 기록(없는 경로 포함).
  readonly removed: { bucket: string; paths: string[] }[] = [];
  // markUploaded가 심은, 저장소가 가진 실제 파일 정보.
  private readonly stats = new Map<
    string,
    { sizeBytes: number; contentType: string }
  >();

  // 시각은 Clock으로 받는다. 시험이 FakeClock을 주면 만료 시각을 정확히 비교할 수 있다.
  constructor(private readonly clock: Clock = new SystemClock()) {
    super();
  }

  // 클라이언트가 이어 올리기를 마친 것처럼 stat 결과를 심는다. 선언된 크기와 실제 크기가 다른 경우도 흉내 낼 수 있다.
  markUploaded(path: string, sizeBytes: number, contentType: string): void {
    this.stats.set(path, { sizeBytes, contentType });
  }

  private fakeUrl(
    path: string,
    ttlMs: number,
    bucket: string = DRAFTS_BUCKET,
  ): { url: string; at: Date } {
    const at = new Date(this.clock.now().getTime() + ttlMs);
    return {
      url: `fake://${bucket}/${path}?exp=${Math.floor(at.getTime() / 1000)}`,
      at,
    };
  }

  createResumableUpload(
    bucket: TransferBucket,
    path: string,
    contentType: string,
  ): Promise<{ endpoint: string; token: string; expiresAt: Date }> {
    const allowed: readonly string[] =
      bucket === PORTFOLIO_BUCKET
        ? PORTFOLIO_CONTENT_TYPES
        : DRAFTS_CONTENT_TYPES;
    if (!allowed.includes(contentType)) {
      return Promise.reject(
        new AppError('VALIDATION_FAILED', '올릴 수 없는 파일 형식이에요.'),
      );
    }
    // 실제 Storage는 이미 있는 객체에 서명 업로드 토큰을 주지 않는다(중복 오류). 다 올라간 파일을 다시 서명하는 경로를 시험하려고 흉내 낸다.
    if (this.stats.has(path)) {
      return Promise.reject(
        new AppError(
          'CONFLICT',
          '이미 올라온 파일이 있어요. 이 판본을 그만두고 다시 올려 주세요.',
        ),
      );
    }
    this.resumableUploads.push({ bucket, path, contentType });
    const { url, at } = this.fakeUrl(path, RESUMABLE_TTL_MS, bucket);
    return Promise.resolve({
      endpoint: `https://fake-storage.test/storage/v1/upload/resumable/sign/${bucket}/${path}`,
      token: url,
      expiresAt: at,
    });
  }

  stat(
    _bucket: TransferBucket,
    path: string,
  ): Promise<{ sizeBytes: number; contentType: string } | null> {
    const found = this.stats.get(path);
    return Promise.resolve(found ? { ...found } : null);
  }

  remove(
    bucket: TransferBucket | typeof PHOTOS_BUCKET,
    paths: string[],
  ): Promise<void> {
    this.removed.push({ bucket, paths: [...paths] });
    for (const path of paths) this.stats.delete(path);
    return Promise.resolve();
  }

  createUploadUrl(
    path: string,
    bucket: string = PHOTOS_BUCKET,
  ): Promise<string> {
    this.uploadUrlPaths.push(path);
    this.uploadUrlBuckets.push(bucket);
    return Promise.resolve(
      `https://fake-storage.test/upload/${bucket}/${path}?token=t`,
    );
  }

  // 서버가 올린 파일은 stat에도 잡힌다(인스타에서 복사한 영상을 저장할 때 서비스가 stat으로 확인한다).
  upload(
    path: string,
    bytes: Buffer,
    contentType: string,
    bucket: typeof PHOTOS_BUCKET | typeof PORTFOLIO_BUCKET = PHOTOS_BUCKET,
  ): Promise<void> {
    this.uploaded.push({ path, bytes, contentType, bucket });
    this.stats.set(path, { sizeBytes: bytes.length, contentType });
    return Promise.resolve();
  }

  // photos는 기존 모양(public/<경로>)을 그대로 두고, portfolio만 버킷 이름을 붙여 구분한다.
  publicUrl(
    path: string,
    bucket: typeof PHOTOS_BUCKET | typeof PORTFOLIO_BUCKET = PHOTOS_BUCKET,
  ): string {
    return bucket === PORTFOLIO_BUCKET
      ? `https://fake-storage.test/public/${PORTFOLIO_BUCKET}/${path}`
      : `https://fake-storage.test/public/${path}`;
  }

  exists(path: string): Promise<boolean> {
    return Promise.resolve(
      !this.missing.has(path) &&
        (this.uploadUrlPaths.includes(path) ||
          this.uploaded.some((u) => u.path === path)),
    );
  }

  signedReadUrl(path: string, ttlSeconds: number): Promise<string>;
  signedReadUrl(
    bucket: typeof DRAFTS_BUCKET,
    path: string,
    ttlSeconds: number,
  ): Promise<string>;
  signedReadUrl(
    first: string,
    second: string | number,
    third?: number,
  ): Promise<string> {
    if (this.failSigning) {
      return Promise.reject(new Error('signing failed'));
    }
    if (typeof second === 'number') {
      this.signedReads.push({ path: first, ttlSeconds: second });
      return Promise.resolve(
        `https://fake-storage.test/signed/${first}?ttl=${second}&token=t`,
      );
    }
    const ttlSec = third as number;
    const { url, at } = this.fakeUrl(second, ttlSec * 1000);
    this.issuedReadUrls.push({
      bucket: first,
      path: second,
      ttlSec,
      url,
      expiresAt: at,
    });
    return Promise.resolve(url);
  }
}
