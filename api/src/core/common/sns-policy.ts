import { SnsPlatform } from '../integrations/platform-metrics/sns-platform';
import { REWARD_POLICY } from './collaboration-policy';

export interface ViewRateRange {
  min: number;
  max: number;
  step: number;
  default: number;
}

// 같은 "1,000회당 N원"도 플랫폼마다 값어치가 다르다(특히 스레드의 노출 단위 조회수, 설계 Ruling 4).
// 그래서 단가 범위를 플랫폼별로 갈라 서버가 앱에 내려 줄 틀만 둔다. 초기값은 모두 현행 viewRate이고,
// 실제 값은 소유자 결정(D4)이 나오면 해당 플랫폼 줄만 고친다. 현행이 바뀌면 같이 바뀌도록 값을 복사해 적지 않고 참조한다.
// 읽기 전용 타입이라 한 플랫폼 값을 고치다 현행 정책이나 다른 플랫폼까지 바뀌는 일을 컴파일에서 막는다.
export const VIEW_RATE_BY_PLATFORM: Readonly<
  Record<SnsPlatform, Readonly<ViewRateRange>>
> = {
  INSTAGRAM: REWARD_POLICY.viewRate,
  NAVER_BLOG: REWARD_POLICY.viewRate,
  TIKTOK: REWARD_POLICY.viewRate,
  THREADS: REWARD_POLICY.viewRate,
  YOUTUBE: REWARD_POLICY.viewRate,
  TISTORY: REWARD_POLICY.viewRate,
};

// 호출하는 쪽이 돌려받은 값을 고쳐도 다른 플랫폼·현행 정책으로 번지지 않도록 복사본을 준다.
export function viewRateRangeOf(platform: SnsPlatform): ViewRateRange {
  return { ...VIEW_RATE_BY_PLATFORM[platform] };
}
