import type { Env } from '../../core/config/env';

// 서버(main.ts)가 시작할 때 부른다. 납품 확인 스위치가 꺼져 있으면 경고 문장을 돌려준다(설계 R9):
// 꺼진 채 잊히면 링크 제출이 확인 없이 지급되는 옛 동작으로 돌아가므로, 켜 두는 것이 정상이라는 것을 시작 때 남긴다.
// 막지는 않는다: 문제가 생겼을 때 이 스위치가 되돌리는 길이다.
export function deliveryStartupWarnings(
  env: Pick<Env, 'DELIVERY_CONFIRMATION_ENABLED'>,
): string[] {
  if (env.DELIVERY_CONFIRMATION_ENABLED) return [];
  return [
    'DELIVERY_CONFIRMATION_ENABLED=false: 납품 확인이 꺼져 있어요. 링크를 제출해도 사장님 확인 없이 진행돼요(제공 혜택만 오퍼는 제출 즉시 종료). 의도한 것이 아니라면 켜 주세요.',
  ];
}
