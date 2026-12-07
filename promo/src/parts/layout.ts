// 화면 조각이 함께 쓰는 자리·색·로고 값. 컴포넌트와 테스트가 같은 값을 읽게 한 곳에 둔다.
import { HEIGHT, WIDTH } from '../timeline';

// 릴스·숏츠는 위아래를 앱 UI(계정 이름, 설명, 버튼)가 덮는다. 자막은 이 안전 구역 안에 둔다.
export const SAFE = { top: 250, bottom: 420, side: 60 } as const;

// 색은 앱 라이트 테마(app/lib/core/theme/cora_colors.dart) 값만 쓴다.
export const COLORS = {
  background: '#FFFFFF',
  text: '#17181C',
  subtle: '#5C6068',
  accent: '#C6FF3D',
} as const;

// 앱이 쓰는 서체(app/assets/fonts). 파일은 public/fonts에 복사된다(scripts/copy-fonts.mjs).
export const FONT_FAMILY = "'Noto Sans KR', sans-serif";

export const SUBTITLE = {
  fontSize: 68,
  footnoteSize: 34,
  // 한글은 가로로 꽉 찬 글자라 자간을 살짝 좁혀야 한 줄에 들어간다.
  letterSpacingEm: -0.02,
} as const;

// 자막 상자. 큰 글씨 한 줄과 그 밑 작은 글씨(수수료 별도)가 들어갈 만큼만 잡는다.
// 위치는 비트마다 같아서 컷이 바뀌어도 자막이 움직이지 않는다.
export const subtitleBox = (): { x: number; y: number; width: number; height: number } => ({
  x: SAFE.side,
  y: SAFE.top + 40,
  width: WIDTH - 2 * SAFE.side,
  height: 140,
});

// 로고: app/lib/core/ui/cora_logo.dart. 28짜리 캔버스 기준 그림 크기에 간격 6, 글자 26이 비례해서 커진다.
export const LOGO = {
  viewBox: 26,
  radius: 6.5,
  centers: [9.5, 16.5],
  cy: 13,
  stroke: 3,
  leftColor: COLORS.text,
  rightColor: COLORS.accent,
  word: 'cora',
  wordWeight: 900,
  letterSpacingEm: -0.05,
  // size 28일 때 간격 6, 글자 26. 그림 크기 size에 대한 비율로 쓴다.
  gapRatio: 6 / 28,
  wordSizeRatio: 26 / 28,
} as const;

// 끝 화면(EndCard)의 세로 자리: 안전 구역 한가운데에 둔다.
export const END_CARD = {
  top: SAFE.top,
  bottom: HEIGHT - SAFE.bottom,
  logoSize: 150,
  titleSize: 92,
  noteSize: 44,
} as const;
