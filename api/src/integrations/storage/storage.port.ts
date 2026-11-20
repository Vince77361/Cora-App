// 사진이 담기는 Storage 버킷. 공개 읽기이고, 쓰기는 서버가 발급한 주소나 서비스 키로만 한다.
export const PHOTOS_BUCKET = 'photos';

// 비공개 버킷. 조회수 캡처처럼 당사자만 봐야 하는 파일을 둔다. 읽기 주소는 서버가 기한을 두고 서명해서만 준다.
export const PRIVATE_BUCKET = 'evidence';

// 비공개 버킷. 크리에이터가 올린 광고 초안(영상·사진)을 둔다. 읽는 주소는 서버가 그 협업의 당사자에게만 1시간짜리로 서명해 준다.
export const DRAFTS_BUCKET = 'drafts';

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

  // 서버가 직접 올린다(시드 이미지 등). 같은 경로가 있으면 덮어쓴다.
  abstract upload(
    path: string,
    bytes: Buffer,
    contentType: string,
  ): Promise<void>;

  // 공개 버킷의 읽기 주소. 네트워크를 쓰지 않는다.
  abstract publicUrl(path: string): string;

  // 그 버킷에 파일이 실제로 올라가 있는가. 클라이언트가 보낸 경로를 저장하기 전에 확인한다(올리지 않은 경로를 막으려고).
  abstract exists(path: string, bucket: string): Promise<boolean>;

  // 비공개 버킷(PRIVATE_BUCKET)의 읽기 주소. ttlSeconds가 지나면 쓸 수 없다. 누구에게 줄지는 부르는 쪽이 정한다.
  abstract signedReadUrl(path: string, ttlSeconds: number): Promise<string>;
}
