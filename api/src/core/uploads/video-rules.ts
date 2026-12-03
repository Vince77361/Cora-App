import {
  PORTFOLIO_CONTENT_TYPES,
  PORTFOLIO_MAX_BYTES,
} from '../integrations/storage/storage.port';

// 대표 게시물 영상 업로드 규칙. 서버 검증·DTO·버킷 설정이 같은 값을 쓰도록 한 곳에 둔다.
export const MAX_FEATURED_VIDEO_BYTES = PORTFOLIO_MAX_BYTES;
export const FEATURED_VIDEO_CONTENT_TYPES = PORTFOLIO_CONTENT_TYPES;
export const FEATURED_VIDEO_EXTENSION = 'mp4';
// 영상 길이 한도(초). 앱이 인코딩 전에 막고, 서버는 저장할 때 다시 본다.
export const MAX_FEATURED_VIDEO_SECONDS = 60;
// 영상 파일이 놓이는 폴더. 경로는 featured-videos/<userId>/<uuid>.mp4다.
export const FEATURED_VIDEO_DIR = 'featured-videos';
