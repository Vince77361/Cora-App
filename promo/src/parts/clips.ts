// 실사 클립(public/live/<자리>.mp4) 찾기. 파일이 없으면 null을 돌려줘서 모션 대체 컷이 나오게 한다.
import type { LiveSlotId } from '../timeline';

// available은 Remotion getStaticFiles()가 돌려주는 이름 목록(public 기준 경로)이다.
export const resolveClip = (slot: LiveSlotId, available: readonly string[]): string | null => {
  const path = `live/${slot}.mp4`;
  return available.includes(path) ? path : null;
};
