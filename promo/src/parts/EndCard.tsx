import { AbsoluteFill } from 'remotion';
import { CoraLogo } from './CoraLogo';
import { COLORS, END_CARD, FONT_FAMILY, SAFE } from './layout';
import { useCoraFonts } from './fonts';

// 마지막 비트: 흰 화면에 로고와 사전 등록 안내. 움직임 없이 정적으로 끝난다.
// 안내 문구 "프로필 링크에서 사전 등록"은 자리표시다(링크는 기획자가 정한 뒤 바꾼다, 설계 6장).
export const EndCard = () => {
  useCoraFonts();
  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.background,
        // 릴스 UI가 덮는 위아래를 빼고 남은 구역의 한가운데에 둔다.
        paddingTop: END_CARD.top,
        paddingBottom: SAFE.bottom,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        fontFamily: FONT_FAMILY,
        textAlign: 'center',
      }}
    >
      <CoraLogo size={END_CARD.logoSize} />
      <div
        style={{
          marginTop: 96,
          color: COLORS.text,
          fontSize: END_CARD.titleSize,
          fontWeight: 900,
          lineHeight: 1.2,
          letterSpacing: '-0.02em',
        }}
      >
        지금 사전 등록하세요
      </div>
      <div style={{ marginTop: 28, color: COLORS.subtle, fontSize: END_CARD.noteSize, fontWeight: 700, lineHeight: 1.3 }}>
        프로필 링크에서 사전 등록
      </div>
    </AbsoluteFill>
  );
};
