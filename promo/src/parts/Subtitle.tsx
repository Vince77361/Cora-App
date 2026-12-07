import { COLORS, FONT_FAMILY, SUBTITLE, subtitleBox } from './layout';
import { useCoraFonts } from './fonts';

type Props = { text: string; footnote?: string };

// 자막은 비트 하나 동안 같은 자리에 머문다. 흰 배경(또는 앱 화면의 빈 띠) 위에 글자만 얹고, 앱 화면을 덮는 판은 두지 않는다.
export const Subtitle = ({ text, footnote }: Props) => {
  useCoraFonts();
  const box = subtitleBox();
  return (
    <div
      style={{
        position: 'absolute',
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        fontFamily: FONT_FAMILY,
        textAlign: 'center',
      }}
    >
      <div
        style={{
          color: COLORS.text,
          fontSize: SUBTITLE.fontSize,
          fontWeight: 900,
          lineHeight: 1.2,
          letterSpacing: `${SUBTITLE.letterSpacingEm}em`,
          whiteSpace: 'nowrap',
        }}
      >
        {text}
      </div>
      {footnote ? (
        <div
          style={{
            color: COLORS.subtle,
            fontSize: SUBTITLE.footnoteSize,
            fontWeight: 700,
            lineHeight: 1.3,
            marginTop: 6,
            whiteSpace: 'nowrap',
          }}
        >
          {footnote}
        </div>
      ) : null}
    </div>
  );
};
