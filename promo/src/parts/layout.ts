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

export type SubtitlePosition = 'top' | 'bottom';

// 자막 상자. 큰 글씨 한 줄과 그 밑 작은 글씨(수수료 별도)가 들어갈 만큼만 잡는다.
// 앱 화면 위에는 글자를 얹지 않으므로, 자막은 항상 휴대폰 틀 밖의 흰 자리에 놓인다.
// 위(기본): 휴대폰이 자막 밑에서 시작해 캔버스 아래로 잘려 나가는 비트.
// 아래: 휴대폰을 위로 올려 아래쪽 흰 자리가 비는 비트.
export const subtitleBox = (position: SubtitlePosition = 'top'): { x: number; y: number; width: number; height: number } => {
  const height = 140;
  return {
    x: SAFE.side,
    // 아래 자리는 안전 구역 아래끝(릴스 UI가 덮기 시작하는 곳)에서 80px 위에 둔다.
    y: position === 'top' ? SAFE.top + 40 : HEIGHT - SAFE.bottom - 80 - height,
    width: WIDTH - 2 * SAFE.side,
    height,
  };
};

// 한 비트의 자막은 90프레임 내내 같은 자리에 있어야 해서(컷이 바뀌어도 움직이지 않음) 위치는 비트 단위로 정한다.
// 비트 3(예산)과 5(보관)는 위로 올린 휴대폰이라 아래다. 비트 8은 metrics가 아래로 잘려야 해서 위다.
export const BOTTOM_SUBTITLE_BEATS: readonly number[] = [3, 5];
export const subtitlePosition = (beatIndex: number): SubtitlePosition =>
  BOTTOM_SUBTITLE_BEATS.includes(beatIndex) ? 'bottom' : 'top';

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

// 비트 7의 숫자 올라가기. result 컷(7-0) 위쪽 흰 자리(자막과 휴대폰 사이)에서 돌고, 컷의 마지막 프레임에 12,500회에서 멈춘다.
// 앱 숫자와 겹치지 않게 휴대폰을 아래로 내려 앱의 12,500회는 캔버스 밖에 둔다(recordings.ts의 result 숨김 띠).
export const COUNT_UP = {
  // 비트 안에서 숫자가 도는 컷의 번호.
  cut: 0,
  target: 12500,
  y: 690,
  height: 280,
  fontSize: 210,
} as const;
