import {
  canReadByApi,
  SnsPlatform,
} from '../../core/integrations/platform-metrics';

// 아직 옛 조회수 길(ViewCountPort)로 읽는 플랫폼. 인스타그램은 새 길(공식 API) 전환을 3단계에서 하므로
// 1단계에서는 옛 동작과 e2e를 그대로 지키려고 여기 둔다. 3단계에서 이 목록을 비운다.
export const VIA_LEGACY_VIEW_COUNT: readonly SnsPlatform[] = ['INSTAGRAM'];

// 새 길(PlatformMetricsPort)로 읽을 협업인가. platform이 null(옛 협업·해석 불가 주소)이면
// 옛 길이다: 그래야 platform 열이 없던 시절의 행이 지금과 같게 읽힌다.
// 반환 타입을 타입 술어로 두지 않는 이유: 술어면 거짓 가지에서 TS가 platform을 "API 플랫폼이 아닌 것"으로 좁히는데,
// 인스타그램은 API 플랫폼이면서 거짓이라 컴파일러가 틀린 결론을 낸다. 좁힘이 필요하면 호출부가 canReadByApi를 쓴다.
export function viaSnsMetrics(platform: SnsPlatform | null): boolean {
  return (
    platform !== null &&
    canReadByApi(platform) &&
    !VIA_LEGACY_VIEW_COUNT.includes(platform)
  );
}
