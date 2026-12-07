import type { ReactNode } from 'react';
import { AbsoluteFill, OffthreadVideo, getStaticFiles, staticFile } from 'remotion';
import type { LiveSlotId } from '../timeline';
import { resolveClip } from './clips';

type Props = { slot: LiveSlotId; fallback: ReactNode };

// 실사 클립이 public/live/<자리>.mp4에 있으면 그것을, 없으면 모션 대체 컷을 보여 준다.
// 촬영 전에도 완성본을 볼 수 있게 하려는 것이다.
export const LiveSlot = ({ slot, fallback }: Props) => {
  const clip = resolveClip(
    slot,
    getStaticFiles().map((f) => f.name),
  );
  if (clip === null) return <>{fallback}</>;
  return (
    <AbsoluteFill>
      <OffthreadVideo src={staticFile(clip)} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    </AbsoluteFill>
  );
};
