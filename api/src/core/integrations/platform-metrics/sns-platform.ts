// 성과 트래킹이 다루는 SNS 플랫폼. Prisma enum은 1단계에서 이 값들과 같은 이름으로 만든다.
export const SNS_PLATFORMS = [
  'INSTAGRAM',
  'NAVER_BLOG',
  'TIKTOK',
  'THREADS',
  'YOUTUBE',
  'TISTORY',
] as const;
export type SnsPlatform = (typeof SNS_PLATFORMS)[number];

// 공식 API로 연결 계정의 지표를 읽을 수 있는 플랫폼(설계 0장).
// 네이버 블로그는 공식 API가 없어 캡처 증빙으로 받는다.
export const API_METRIC_PLATFORMS = ['INSTAGRAM', 'THREADS', 'TIKTOK'] as const;
export type ApiMetricPlatform = (typeof API_METRIC_PLATFORMS)[number];

export function canReadByApi(
  platform: SnsPlatform,
): platform is ApiMetricPlatform {
  return (API_METRIC_PLATFORMS as readonly string[]).includes(platform);
}

// 게시물 하나를 가리키는 값. postKey는 플랫폼 안에서 게시물을 가리키는 정규화된 키,
// url은 정규화한 주소다. 원래 입력 주소는 보관하지 않는다.
export interface PostRef {
  platform: SnsPlatform;
  postKey: string;
  url: string;
}
