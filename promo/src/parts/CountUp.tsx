import type { CSSProperties } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { countUpValue, formatViews } from './countUpValue';
import { COLORS, FONT_FAMILY } from './layout';
import { useCoraFonts } from './fonts';

type Props = {
  // 화면에 실제로 찍혀 있는 값(G1은 12500). 마지막 프레임에서 정확히 이 값이 된다.
  target: number;
  // 위치·크기·색은 쓰는 쪽이 정한다. 카운트는 휴대폰 밖 흰 자리에서 돈다(layout.ts의 COUNT_UP, Promo.tsx 참고). 앱 화면 위에 덧그리지 않는다.
  x: number;
  y: number;
  fontSize: number;
  color?: string;
  fontWeight?: number;
  align?: 'left' | 'center' | 'right';
  // 글자 상자 너비. align이 center/right일 때 정렬 기준이 된다.
  width?: number;
  lineHeight?: number;
  // 카운트가 끝나는 프레임 수. 정하지 않으면 컷(Sequence) 길이 전체를 쓴다.
  durationInFrames?: number;
  style?: CSSProperties;
};

// 0에서 target까지 올라가는 숫자. 이 컴포넌트는 숫자만 그리고, 어디에 얹을지는 쓰는 쪽이 정한다.
export const CountUp = ({
  target,
  x,
  y,
  fontSize,
  color = COLORS.text,
  fontWeight = 900,
  align = 'left',
  width,
  lineHeight = 1.2,
  durationInFrames,
  style,
}: Props) => {
  useCoraFonts();
  const frame = useCurrentFrame();
  const video = useVideoConfig();
  const value = countUpValue(frame, durationInFrames ?? video.durationInFrames, target);
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        fontFamily: FONT_FAMILY,
        fontSize,
        fontWeight,
        lineHeight,
        color,
        textAlign: align,
        whiteSpace: 'nowrap',
        // 자릿수가 바뀌어도 글자 폭이 흔들리지 않게 한다.
        fontVariantNumeric: 'tabular-nums',
        ...style,
      }}
    >
      {formatViews(value)}
    </div>
  );
};
