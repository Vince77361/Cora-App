// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.
import { randomUUID } from 'crypto';
import { AppError } from '../../../core/common/errors/app-error';

// 허용 형식마다 파일 확장자. 형식 목록은 production-rules의 검사와 저장소 쪽 허용 목록이 같다.
const EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
};

export function extensionFor(contentType: string): string {
  const ext = EXTENSIONS[contentType];
  if (!ext) {
    throw new AppError('VALIDATION_FAILED', '올릴 수 없는 파일 형식이에요.');
  }
  return ext;
}

// 비공개 버킷 drafts 안의 경로는 서버가 만든다. 클라이언트가 보낸 경로는 믿지 않는다.
// 마지막의 uuid 때문에 경로를 짐작해 남의 파일을 열 수 없고, 같은 판본 번호를 다시 써도(버려진 업로드 뒤) 겹치지 않는다.
export function draftPath(
  collaborationId: string,
  version: number,
  pieceIndex: number,
  ordinal: number,
  ext: string,
  unique: string = randomUUID(),
): string {
  return `${collaborationId}/v${version}/p${pieceIndex}/${ordinal}-${unique}.${ext}`;
}
