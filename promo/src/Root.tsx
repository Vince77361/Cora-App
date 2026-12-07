import { AbsoluteFill, Composition } from 'remotion';
import { FPS, HEIGHT, TOTAL_FRAMES, WIDTH } from './timeline';

// 조립 전 단계라 흰 화면만 그린다. Task 4에서 비트를 이어 붙인다.
const Promo = () => <AbsoluteFill style={{ backgroundColor: '#FFFFFF' }} />;

export const RemotionRoot = () => (
  <Composition
    id="Promo"
    component={Promo}
    durationInFrames={TOTAL_FRAMES}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
  />
);
