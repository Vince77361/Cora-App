// 사진이 담기는 Storage 버킷. 공개 읽기이고, 쓰기는 서버가 발급한 주소나 서비스 키로만 한다.
export const PHOTOS_BUCKET = 'photos';

// 비공개 버킷. 조회수 캡처처럼 당사자만 봐야 하는 파일을 둔다. 읽기 주소는 서버가 기한을 두고 서명해서만 준다.
export const PRIVATE_BUCKET = 'evidence';

// 비공개 버킷. 크리에이터가 올린 광고 초안(영상·사진)을 둔다. 읽는 주소는 서버가 그 협업의 당사자에게만 1시간짜리로 서명해 준다.
export const DRAFTS_BUCKET = 'drafts';

// 공개 버킷. 대표 게시물의 영상 파일(featured-videos/<userId>/<uuid>.mp4)을 둔다. 첫 화면 그림은 photos에 있다.
export const PORTFOLIO_BUCKET = 'portfolio';

// portfolio 버킷의 파일 하나 한도(100MB)와 허용 형식. 앱이 줄여 올리지만 서버가 stat으로 실제 값을 다시 검사한다.
export const PORTFOLIO_MAX_BYTES = 104857600;
export const PORTFOLIO_CONTENT_TYPES = ['video/mp4'] as const;

// 이어 올리기·stat·remove를 쓰는 버킷: 비공개 초안 버킷과 공개 portfolio 버킷.
export type TransferBucket = typeof DRAFTS_BUCKET | typeof PORTFOLIO_BUCKET;

// 초안 파일 하나의 저장소 쪽 한도(300MB)와 허용 형식. 영상은 mp4·mov, 사진은 jpeg·png·heic다.
// 서명된 업로드 주소는 크기를 강제하지 않으므로 저장소 쪽에서도 막는다.
export const DRAFTS_MAX_BYTES = 314572800;
export const DRAFTS_CONTENT_TYPES = [
  'video/mp4',
  'video/quicktime',
  'image/jpeg',
  'image/png',
  'image/heic',
] as const;

// 파일 저장소 포트. 가짜/실제 전환 대상이 아니라서 _ADAPTER 환경변수가 없고,
// 개발에서도 원격 Supabase의 실제 Storage를 쓴다. 테스트는 FakeStoragePort로 바꿔 끼운다.
export abstract class StoragePort {
  // 클라이언트가 PUT으로 파일을 직접 올릴 수 있는, 기한이 있는 한 번용 주소. 버킷을 주지 않으면 공개 버킷(photos)이다.
  abstract createUploadUrl(path: string, bucket?: string): Promise<string>;

  // 서버가 직접 올린다(시드 이미지, 인스타에서 복사한 영상 등). 같은 경로가 있으면 덮어쓴다. 버킷을 주지 않으면 photos다.
  abstract upload(
    path: string,
    bytes: Buffer,
    contentType: string,
    bucket?: typeof PHOTOS_BUCKET | typeof PORTFOLIO_BUCKET,
  ): Promise<void>;

  // 공개 버킷의 읽기 주소. 네트워크를 쓰지 않는다. 버킷을 주지 않으면 photos다.
  abstract publicUrl(
    path: string,
    bucket?: typeof PHOTOS_BUCKET | typeof PORTFOLIO_BUCKET,
  ): string;

  // 그 버킷에 파일이 실제로 올라가 있는가. 클라이언트가 보낸 경로를 저장하기 전에 확인한다(올리지 않은 경로를 막으려고).
  abstract exists(path: string, bucket: string): Promise<boolean>;

  // 비공개 버킷의 읽기 주소. ttlSeconds가 지나면 쓸 수 없다. 누구에게 줄지는 부르는 쪽이 정한다.
  // 버킷을 주지 않으면 PRIVATE_BUCKET(evidence)이고, 'drafts'를 주면 초안 버킷이다.
  // 같은 이름의 두 꼴이라 둘째 인자가 숫자인지로 가른다(기존 호출을 바꾸지 않으려고 한 이름에 겹쳐 둔다).
  abstract signedReadUrl(path: string, ttlSeconds: number): Promise<string>;
  abstract signedReadUrl(
    bucket: typeof DRAFTS_BUCKET,
    path: string,
    ttlSeconds: number,
  ): Promise<string>;

  // 크리에이터 앱이 TUS(이어 올리기)로 초안·대표 게시물 영상 파일을 직접 올리는 데 쓰는 서명 업로드 토큰과 주소. 토큰은 2시간 유효하다.
  // endpoint는 그 파일의 완성된 TUS 생성 주소다(`…/upload/resumable/sign/{버킷}/{경로}`): 앱은 여기에 POST하고 토큰을 x-signature로 보낸다.
  // 토큰은 로그에 남기지 않는다. 선언된 크기는 믿지 않는다: 올린 뒤 stat으로 실제 크기를 검사한다.
  abstract createResumableUpload(
    bucket: TransferBucket,
    path: string,
    contentType: string,
  ): Promise<{ endpoint: string; token: string; expiresAt: Date }>;

  // 파일의 실제 크기와 형식. 올라가 있지 않으면 null. 클라이언트가 말한 크기가 아니라 저장소의 값이다.
  abstract stat(
    bucket: TransferBucket,
    path: string,
  ): Promise<{ sizeBytes: number; contentType: string } | null>;

  // 파일을 지운다. 없는 경로는 무시한다(정리 작업을 다시 돌려도 안전하게). 운영자가 지운 대표 게시물의 사진도 지우려고 photos도 받는다.
  abstract remove(
    bucket: TransferBucket | typeof PHOTOS_BUCKET,
    paths: string[],
  ): Promise<void>;
}
