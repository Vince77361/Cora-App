// 실사 자리 4개(hook1~3, shoot1)의 모션 대체 컷. 실사 클립이 없을 때 LiveSlot이 이것을 그린다.
// 사진은 쓰지 않는다(앱의 demo_*.jpg는 출처가 확인되지 않았다). 도형과 글자만으로, 흰 종이를 위에서 내려다본 느낌을 낸다.
// 색은 앱 라이트 테마 네 가지(COLORS)뿐이다.
import type { ReactElement, ReactNode } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import type { LiveSlotId } from './timeline';
import { COLORS, SAFE } from './parts/layout';
import { HEIGHT, WIDTH } from './timeline';

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const easeOut = (t: number): number => 1 - (1 - clamp01(t)) ** 3;

// 자막(위 y 290~430)과 릴스 UI(아래 420px)를 피한 가운데 구역의 중심.
const CENTER = { x: WIDTH / 2, y: (SAFE.top + 180 + (HEIGHT - SAFE.bottom)) / 2 + 60 };

const Paper = ({ children }: { children: ReactNode }) => (
  <AbsoluteFill style={{ backgroundColor: COLORS.background, overflow: 'hidden' }}>{children}</AbsoluteFill>
);

const line = (w: number, color: string = COLORS.subtle, h = 14) => (
  <div style={{ width: w, height: h, borderRadius: h / 2, backgroundColor: color, opacity: color === COLORS.subtle ? 0.35 : 1 }} />
);

// 영수증 한 장: 제목 줄, 품목 줄들, 합계 줄. 글자 대신 줄로 그려 숫자를 지어내지 않는다.
const Receipt = ({ x, y, rotation, shade }: { x: number; y: number; rotation: number; shade: number }) => (
  <div
    style={{
      position: 'absolute',
      left: x - 200,
      top: y - 380,
      width: 400,
      height: 760,
      boxSizing: 'border-box',
      border: `4px solid ${COLORS.text}`,
      borderRadius: 10,
      backgroundColor: COLORS.background,
      transform: `rotate(${rotation}deg)`,
      boxShadow: `0 ${20 + shade * 10}px 50px rgba(23, 24, 28, 0.12)`,
      padding: '56px 40px',
      display: 'flex',
      flexDirection: 'column',
      gap: 28,
    }}
  >
    {line(180, COLORS.text, 18)}
    <div style={{ height: 16 }} />
    {[300, 240, 280, 200, 260, 220].map((w, i) => (
      <div key={i} style={{ display: 'flex', justifyContent: 'space-between' }}>
        {line(w * 0.55)}
        {line(60)}
      </div>
    ))}
    <div style={{ flex: 1 }} />
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      {line(90, COLORS.text, 18)}
      {line(130, COLORS.accent, 26)}
    </div>
  </div>
);

// hook1: 영수증이 오른쪽에서 차례로 넘어 들어와 부채꼴로 겹친다.
const Hook1 = () => {
  const f = useCurrentFrame();
  return (
    <Paper>
      {[0, 1, 2, 3].map((i) => {
        const p = easeOut((f - i * 4) / 12);
        return (
          <Receipt
            key={i}
            x={CENTER.x + (1 - p) * 760 + (i - 1.5) * 46}
            y={CENTER.y + (i - 1.5) * 10 - p * 6}
            rotation={(1 - p) * 26 + (i - 1.5) * 5}
            shade={i}
          />
        );
      })}
    </Paper>
  );
};

// hook2: 한숨. 곧게 놓인 선이 양 끝부터 축 처지고, 말줄임표 점이 하나씩 떠오르며 한숨 방울이 번졌다 사라진다.
const Hook2 = () => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const droop = easeOut(f / (durationInFrames * 0.7)) * 150;
  const cx = CENTER.x;
  const cy = CENTER.y;
  const puff = clamp01((f - 6) / 22);
  return (
    <Paper>
      <svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        {/* 양 끝이 아래로 내려가며 ∩ 모양(축 처진 입)이 된다. */}
        <path
          d={`M ${cx - 260} ${cy - 40 + droop} Q ${cx} ${cy - 40 - droop * 0.35} ${cx + 260} ${cy - 40 + droop}`}
          stroke={COLORS.text}
          strokeWidth={22}
          strokeLinecap="round"
          fill="none"
        />
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            cx={cx - 120 + i * 120}
            cy={cy + 230 - easeOut((f - 8 - i * 5) / 10) * 30}
            r={26}
            fill={COLORS.subtle}
            opacity={easeOut((f - 8 - i * 5) / 10)}
          />
        ))}
        <circle cx={cx + 330} cy={cy - 140 - puff * 70} r={30 + puff * 70} fill={COLORS.accent} opacity={1 - puff} />
      </svg>
    </Paper>
  );
};

// hook3: 빈 전단지. 흰 종이 더미에서 한 장씩 날아가고, 남은 자리에는 점선 테두리만 남는다.
const Sheet = ({ x, y, rotation }: { x: number; y: number; rotation: number }) => (
  <div
    style={{
      position: 'absolute',
      left: x - 260,
      top: y - 360,
      width: 520,
      height: 720,
      boxSizing: 'border-box',
      border: `4px solid ${COLORS.text}`,
      borderRadius: 10,
      backgroundColor: COLORS.background,
      transform: `rotate(${rotation}deg)`,
      boxShadow: '0 24px 60px rgba(23, 24, 28, 0.12)',
    }}
  />
);

const Hook3 = () => {
  const f = useCurrentFrame();
  return (
    <Paper>
      <div
        style={{
          position: 'absolute',
          left: CENTER.x - 260,
          top: CENTER.y - 360,
          width: 520,
          height: 720,
          boxSizing: 'border-box',
          border: `4px dashed ${COLORS.subtle}`,
          borderRadius: 10,
        }}
      />
      {[0, 1, 2, 3].map((i) => {
        // 위에 있는 장부터 날아간다(i가 클수록 위).
        const leave = easeOut((f - (3 - i) * 5 - 4) / 14);
        return (
          <Sheet
            key={i}
            x={CENTER.x + leave * 900 + (i - 1.5) * 8}
            y={CENTER.y - i * 6 - leave * 120}
            rotation={(i - 1.5) * 2 + leave * 24}
          />
        );
      })}
    </Paper>
  );
};

// shoot1: 휴대폰 카메라 뷰파인더가 접시를 잡는다. 틀이 좁혀지고 초점 네모가 연두로 켜지며 셔터가 한 번 번쩍한다.
const Shoot1 = () => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const zoom = easeOut(f / (durationInFrames * 0.6));
  const half = 470 - zoom * 120;
  const cx = CENTER.x;
  const cy = CENTER.y;
  const bracket = 90;
  const corners: Array<[number, number, number, number]> = [
    [-1, -1, 1, 1],
    [1, -1, -1, 1],
    [-1, 1, 1, -1],
    [1, 1, -1, -1],
  ];
  const focus = clamp01((f - durationInFrames * 0.55) / 8);
  const flash = clamp01(1 - Math.abs(f - (durationInFrames - 8)) / 4);
  return (
    <Paper>
      <svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        {/* 위에서 본 접시: 바깥 테두리, 안쪽 고리, 가운데 장식(연두). */}
        <circle cx={cx} cy={cy} r={300} fill={COLORS.background} stroke={COLORS.text} strokeWidth={8} />
        <circle cx={cx} cy={cy} r={220} fill="none" stroke={COLORS.subtle} strokeWidth={5} opacity={0.5} />
        <circle cx={cx - 40} cy={cy + 10} r={90} fill={COLORS.text} />
        <circle cx={cx + 70} cy={cy - 50} r={46} fill={COLORS.accent} />
        {corners.map(([sx, sy, dx, dy], i) => {
          const x = cx + sx * half;
          const y = cy + sy * half;
          return (
            <path
              key={i}
              d={`M ${x + dx * bracket} ${y} L ${x} ${y} L ${x} ${y + dy * bracket}`}
              stroke={COLORS.text}
              strokeWidth={10}
              strokeLinecap="round"
              fill="none"
            />
          );
        })}
        <rect
          x={cx - 70}
          y={cy - 70}
          width={140}
          height={140}
          rx={14}
          fill="none"
          stroke={COLORS.accent}
          strokeWidth={10}
          opacity={focus}
        />
      </svg>
      <AbsoluteFill style={{ backgroundColor: COLORS.background, opacity: flash }} />
    </Paper>
  );
};

export const FALLBACKS: Record<LiveSlotId, () => ReactElement> = {
  hook1: Hook1,
  hook2: Hook2,
  hook3: Hook3,
  shoot1: Shoot1,
};
