import { COLORS, FONT_FAMILY, LOGO } from './layout';
import { useCoraFonts } from './fonts';

type Props = {
  // 원 그림 한 변. 간격과 글자는 같은 비율로 커진다(앱 CoraLogo와 같다).
  size: number;
  color?: string;
};

export const CoraLogo = ({ size, color = COLORS.text }: Props) => {
  useCoraFonts();
  const [left, right] = LOGO.centers;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: size * LOGO.gapRatio }}>
      <svg width={size} height={size} viewBox={`0 0 ${LOGO.viewBox} ${LOGO.viewBox}`} fill="none">
        {/* 오른쪽 원을 나중에 그려 겹친 부분에서 위에 온다. */}
        <circle cx={left} cy={LOGO.cy} r={LOGO.radius} stroke={LOGO.leftColor} strokeWidth={LOGO.stroke} />
        <circle cx={right} cy={LOGO.cy} r={LOGO.radius} stroke={LOGO.rightColor} strokeWidth={LOGO.stroke} />
      </svg>
      <span
        style={{
          fontFamily: FONT_FAMILY,
          fontSize: size * LOGO.wordSizeRatio,
          fontWeight: LOGO.wordWeight,
          letterSpacing: `${LOGO.letterSpacingEm}em`,
          lineHeight: 1,
          color,
        }}
      >
        {LOGO.word}
      </span>
    </div>
  );
};
