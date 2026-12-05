import { ContentFormat } from '@prisma/client';
import { SnsPlatform } from './sns-platform';
import { viaSnsMetrics } from './via-sns-metrics';

// 새 연결 API와 게이트가 다루는 플랫폼. viaSnsMetrics가 새 길로 보내는 플랫폼과 같아야 한다
// (같은지는 시험이 지킨다). 인스타그램은 옛 길이라 여기 없다(2단계 설계 Ruling 1).
export const CONNECT_PLATFORMS = ['TIKTOK', 'THREADS'] as const;
export type ConnectPlatform = (typeof CONNECT_PLATFORMS)[number];

// 연결·수락·보상·제출·읽기가 모두 이 함수 하나로 "열려 있나"를 묻는다(2단계 설계 Ruling 2).
// 한 곳에서 판정해야 "연결은 되는데 수당은 막히는" 식의 어긋남이 없다.
// 새 길 플랫폼이 아니면(인스타그램, 블로그 등) 목록에 적혀 있어도 열리지 않는다:
// 인스타그램을 게이트로 막으면 지금 동작이 바뀌고, 블로그는 API가 없다.
export function isSnsPlatformOpen(
  platform: SnsPlatform,
  enabled: readonly string[],
): platform is ConnectPlatform {
  return viaSnsMetrics(platform) && enabled.includes(platform);
}

// 콘텐츠 형식이 올라가는 플랫폼. 블로그는 네이버·티스토리 둘 다일 수 있어 하나로 정할 수 없어 null이다.
export function platformOfFormat(format: ContentFormat): SnsPlatform | null {
  switch (format) {
    case 'REELS':
    case 'CARD_NEWS':
      return 'INSTAGRAM';
    case 'TIKTOK_VIDEO':
      return 'TIKTOK';
    case 'THREADS_POST':
      return 'THREADS';
    case 'SHORTS':
      return 'YOUTUBE';
    case 'BLOG':
      return null;
  }
}
