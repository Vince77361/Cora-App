import type { CSSProperties } from 'react';
import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Focus, Recording } from '../recordings';
import { FPS } from '../timeline';
import { COLORS } from './layout';
import { BEZEL, SCREEN_RADIUS_RATIO, phoneDirection, placementAt } from './phoneGeometry';

type Props = {
  recording: Recording;
  // 녹화에서 이 컷이 시작하는 시각(초).
  startSec: number;
  // 컷 안 회전 방향. 정하지 않으면 시작 시각으로 번갈아 정한다.
  direction?: 1 | -1;
  // 이 컷이 빠져나가는 쪽(+1 오른쪽, -1 왼쪽). 들어오는 쪽도 같은 쪽이다(앞 컷은 반대쪽으로 빠졌고 이 컷은 그 방향으로 움직여 들어온다).
  // 정하지 않으면 옆으로 움직이지 않는다.
  whip?: 1 | -1;
  // 이 컷만 다른 배치를 쓰고 싶을 때. 기본은 recording.focus.
  focus?: Focus;
};

// 흰 배경 위에 놓인 휴대폰. 배치 계산은 phoneGeometry 하나만 쓴다(테스트가 같은 계산으로 금지 요소를 검사한다).
// 휴대폰이 캔버스 밖으로 잘려 나가는 것은 의도다. 금지 요소는 가림판이 아니라 구도로 뺀다.
export const PhoneFrame = ({ recording, startSec, direction, whip, focus }: Props) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const p = placementAt(focus ?? recording.focus, frame, durationInFrames, direction ?? phoneDirection(startSec), whip);

  const outerW = p.screen.width + 2 * BEZEL;
  const outerH = p.screen.height + 2 * BEZEL;
  const screenRadius = p.screen.width * SCREEN_RADIUS_RATIO;
  const outer: CSSProperties = {
    position: 'absolute',
    left: p.screen.x - BEZEL,
    top: p.screen.y - BEZEL,
    width: outerW,
    height: outerH,
    borderRadius: screenRadius + BEZEL,
    backgroundColor: COLORS.text,
    // 회전 중심은 focus가 놓인 점이다. 그래야 화면 안의 보여 주려는 곳이 회전해도 제자리에 있다.
    transformOrigin: `${p.pivot.x - (p.screen.x - BEZEL)}px ${p.pivot.y - (p.screen.y - BEZEL)}px`,
    transform: `rotate(${p.rotationDeg}deg)`,
    // 책상 위에 놓인 느낌의 부드러운 그림자. 색은 글자색에 투명도만 준 것이다.
    boxShadow: '0 40px 90px rgba(23, 24, 28, 0.16)',
  };
  const screen: CSSProperties = {
    position: 'absolute',
    left: BEZEL,
    top: BEZEL,
    width: p.screen.width,
    height: p.screen.height,
    borderRadius: screenRadius,
    overflow: 'hidden',
    backgroundColor: COLORS.background,
  };

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background, overflow: 'hidden' }}>
      <div style={outer}>
        <div style={screen}>
          {/* 화면 상자가 녹화와 같은 비율이라 cover여도 잘리거나 늘어나지 않는다. */}
          <OffthreadVideo
            src={staticFile(recording.file)}
            trimBefore={Math.round(startSec * FPS)}
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};
