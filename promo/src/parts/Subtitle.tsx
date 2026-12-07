import { COLORS, FONT_FAMILY, SUBTITLE, subtitleBox, type SubtitlePosition } from './layout';
import { useCoraFonts } from './fonts';

// position은 비트마다 정해진다(layout.ts의 subtitlePosition(beatIndex)). 정하지 않으면 위.
type Props = { text: string; footnote?: string; position?: SubtitlePosition };

// 자막은 비트 하나 동안 같은 자리에 머문다. 흰 배경 위에만 놓고 앱 화면에는 글자를 얹지 않는다.
export const Subtitle = ({ text, footnote, position = 'top' }: Props) => {
  useCoraFonts();
  const box = subtitleBox(position);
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
