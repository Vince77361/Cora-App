import { canReadByApi, SnsPlatform } from './sns-platform';

// 아직 옛 조회수 길(ViewCountPort)로 읽는 API 플랫폼. 인스타그램이 3단계에서 새 길로 옮겨 비었다.
// 목록은 남겨 둔다: 다음에 옮기는 플랫폼이 생기면 한동안 옛 길에 두는 자리다.
export const VIA_LEGACY_VIEW_COUNT: readonly SnsPlatform[] = [];

// 새 길(PlatformMetricsPort)로 읽을 협업인가. platform이 null(옛 협업·해석 불가 주소)이면
// 옛 길이다: 그래야 platform 열이 없던 시절의 행이 지금과 같게 읽힌다.
// 반환 타입을 타입 술어로 두지 않는 이유: 술어면 거짓 가지에서 TS가 platform을 "API 플랫폼이 아닌 것"으로 좁히는데,
// VIA_LEGACY_VIEW_COUNT에 든 플랫폼은 API 플랫폼이면서 거짓이라 컴파일러가 틀린 결론을 낸다. 좁힘이 필요하면 호출부가 canReadByApi를 쓴다.
export function viaSnsMetrics(platform: SnsPlatform | null): boolean {
  return (
    platform !== null &&
    canReadByApi(platform) &&
    !VIA_LEGACY_VIEW_COUNT.includes(platform)
  );
}
