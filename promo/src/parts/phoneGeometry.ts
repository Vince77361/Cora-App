// 휴대폰 화면이 1080x1920 캔버스의 어디에 놓이는지를 정하는 순수 함수들.
// 렌더(PhoneFrame)와 테스트가 같은 계산을 쓰게 하려고 따로 뺐다. 금지 요소가 한 프레임이라도 보이면 안 되므로
// "렌더한 모양"과 "테스트가 확인한 모양"이 갈라지면 안 된다.
import type { Focus } from '../recordings';
import { HEIGHT, WIDTH } from '../timeline';

// 시뮬레이터 녹화(1178x2556)의 세로/가로 비. 화면을 이 비로만 그려서 늘어나 보이지 않게 한다.
export const SCREEN_ASPECT = 2556 / 1178;
// 휴대폰 테두리(베젤) 두께. 화면 바깥으로 이만큼 더 그린다.
export const BEZEL = 24;
// 화면 모서리 둥글기. iPhone 15 Pro 화면 모서리(약 55pt / 가로 393pt)에 맞춘다.
export const SCREEN_RADIUS_RATIO = 55 / 393;

// 컷 안 움직임: "위에서 내려다본" 느낌으로 휴대폰이 책상 위에서 살짝 돌고 다가온다.
// 확대는 항상 기준 배율에서 더 키우는 방향이라(기준이 가장 넓게 보이는 모양) 금지 띠 검사가 기준에서 시작한다.
export const ROTATION_START_DEG = -1.1;
export const ROTATION_END_DEG = 1.1;
export const ZOOM_END = 1.03;
export const DRIFT_PX = 10;

// 컷 경계 움직임: 컷 끝에서 휴대폰이 옆으로 휙 빠지고, 다음 컷의 휴대폰이 반대쪽에서 휙 들어와 멈춘다.
// 들어오기는 빠르게 시작해 천천히 멈추고(ease-out, 4제곱), 빠지기는 천천히 시작해 가속한다(ease-in, 3제곱).
// 이동은 가로뿐이다. 세로 배치는 그대로라서 금지 띠·자막 겹침 검사가 그대로 성립한다.
export const WHIP_PX = 1000;
export const WHIP_IN_FRAMES = 6;
export const WHIP_OUT_FRAMES = 5;

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };

export type Placement = {
  // 회전하기 전 화면(녹화가 보이는 부분) 직사각형. 캔버스 좌표.
  screen: Rect;
  // 이 점을 중심으로 회전한다. focus가 놓인 자리다.
  pivot: Point;
  rotationDeg: number;
};

// 녹화 화면 안의 비율 좌표(0~1). u는 가로, v는 세로.
export type Region = { uFrom: number; uTo: number; vFrom: number; vTo: number };

// 컷 시작 시각(startSec)의 0.1초 자리가 짝수인지 홀수인지로 회전 방향을 정한다(컷 번호가 아니다).
// 컷마다 방향이 갈려 같은 방향만 반복되는 단조로움을 피한다.
export const phoneDirection = (startSec: number): 1 | -1 => (Math.round(startSec * 10) % 2 === 0 ? 1 : -1);

// 컷 경계의 이동 방향. 경계 하나는 앞 컷이 나가는 방향 = 뒤 컷이 들어오는 방향(둘 다 같은 쪽으로 움직인다)이고,
// 경계가 하나 지날 때마다 방향이 뒤집힌다. 그래서 컷 번호(timeline의 cutOrdinal)가 짝수인 컷은 왼쪽(-1)으로 빠지고
// 홀수인 컷은 오른쪽(+1)으로 빠진다. 컷은 바로 앞 경계의 방향(= 자기가 빠지는 방향의 반대)으로 움직여 들어오므로, 앞 컷이
// 나간 쪽의 반대편에서 들어온다. 결과적으로 한 컷은 자기가 빠지는 쪽과 같은 쪽에서 들어온다(예: 오른쪽에서 들어와 오른쪽으로 빠진다).
// 번호는 실사·끝 화면 컷도 센다. 그러면 앱 컷이 실사 컷 옆에 있어도 번호가 이어져 번갈아 가는 규칙이 깨지지 않는다.
export const whipExitTravel = (ordinal: number): 1 | -1 => (ordinal % 2 === 0 ? -1 : 1);

// 컷 안 프레임의 가로 이동량(px). exitTravel 쪽(+1이면 오른쪽)으로 빠지고, 같은 쪽에서 들어온다.
export const whipOffset = (frame: number, duration: number, exitTravel: 1 | -1): number => {
  // 들어올 때 남은 거리 비율(1에서 0으로). 4제곱이라 첫 프레임에 절반 넘게 들어온다.
  const enterLeft = Math.max(0, 1 - frame / WHIP_IN_FRAMES) ** 4;
  // 끝에서 WHIP_OUT_FRAMES 프레임 동안 빠진 비율(0에서 1로). 마지막 프레임이 정확히 1이라 휴대폰이 화면 밖에서 컷이 끊긴다.
  const exitDone = Math.min(1, Math.max(0, (frame - (duration - WHIP_OUT_FRAMES - 1)) / WHIP_OUT_FRAMES)) ** 3;
  return exitTravel * WHIP_PX * (exitDone + enterLeft);
};

export const placementAt = (
  focus: Focus,
  frame: number,
  duration: number,
  direction: 1 | -1 = 1,
  // 이 컷이 빠져나가는 쪽(+1 오른쪽, -1 왼쪽). 정하지 않으면 옆으로 움직이지 않는다.
  whip?: 1 | -1,
): Placement => {
  const t = duration <= 1 ? 1 : Math.min(1, Math.max(0, frame / (duration - 1)));
  // 처음과 끝이 부드럽게 멈추는 곡선(smoothstep). 컷 경계에서 움직임이 튀지 않는다.
  const e = t * t * (3 - 2 * t);
  const zoom = 1 + (ZOOM_END - 1) * e;
  const width = WIDTH * focus.scale * zoom;
  const height = width * SCREEN_ASPECT;
  // 휙 이동은 틀 전체를 pivot과 함께 가로로 옮기기만 한다. 회전·확대·흔들림과 세로 위치는 그대로다.
  const pivot = { x: WIDTH / 2 + (whip === undefined ? 0 : whipOffset(frame, duration, whip)), y: focus.anchorY };
  const drift = direction * (-DRIFT_PX + 2 * DRIFT_PX * e);
  return {
    screen: { x: pivot.x + drift - focus.x * width, y: focus.anchorY - focus.y * height, width, height },
    pivot,
    rotationDeg: direction * (ROTATION_START_DEG + (ROTATION_END_DEG - ROTATION_START_DEG) * e),
  };
};

const rotate = (p: Point, around: Point, deg: number): Point => {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const dx = p.x - around.x;
  const dy = p.y - around.y;
  return { x: around.x + dx * c - dy * s, y: around.y + dx * s + dy * c };
};

type Poly = Point[];

// 볼록 다각형을 반평면 하나로 자른다(Sutherland-Hodgman). inside가 true인 쪽을 남긴다.
const clip = (poly: Poly, inside: (p: Point) => number): Poly => {
  const out: Poly = [];
  poly.forEach((cur, i) => {
    const prev = poly[(i + poly.length - 1) % poly.length];
    const dc = inside(cur);
    const dp = inside(prev);
    if ((dc >= 0) !== (dp >= 0)) {
      const k = dp / (dp - dc);
      out.push({ x: prev.x + (cur.x - prev.x) * k, y: prev.y + (cur.y - prev.y) * k });
    }
    if (dc >= 0) out.push(cur);
  });
  return out;
};

const CANVAS: Rect = { x: 0, y: 0, width: WIDTH, height: HEIGHT };

// 캔버스(또는 그 안의 한 영역)에 보이는 녹화 화면의 비율 범위. 회전을 되돌려 영역의 네 모서리를 녹화 좌표로 옮긴 뒤
// 화면(0~1)으로 잘라 낸다. 보이는 부분이 없으면 null.
export const visibleRegion = (placement: Placement, area: Rect = CANVAS): Region | null => {
  const { screen, pivot, rotationDeg } = placement;
  const corners: Poly = [
    { x: area.x, y: area.y },
    { x: area.x + area.width, y: area.y },
    { x: area.x + area.width, y: area.y + area.height },
    { x: area.x, y: area.y + area.height },
  ].map((p) => {
    const back = rotate(p, pivot, -rotationDeg);
    return { x: (back.x - screen.x) / screen.width, y: (back.y - screen.y) / screen.height };
  });
  let poly = corners;
  poly = clip(poly, (p) => p.x);
  poly = clip(poly, (p) => 1 - p.x);
  poly = clip(poly, (p) => p.y);
  poly = clip(poly, (p) => 1 - p.y);
  if (poly.length === 0) return null;
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  return { uFrom: Math.min(...xs), uTo: Math.max(...xs), vFrom: Math.min(...ys), vTo: Math.max(...ys) };
};

// 베젤까지 포함한 휴대폰 바깥 테두리의 네 모서리(회전 반영). 자막과 틀이 겹치는지 보는 데 쓴다.
export const phoneOutline = (placement: Placement): Point[] => {
  const { screen, pivot, rotationDeg } = placement;
  return [
    { x: screen.x - BEZEL, y: screen.y - BEZEL },
    { x: screen.x + screen.width + BEZEL, y: screen.y - BEZEL },
    { x: screen.x + screen.width + BEZEL, y: screen.y + screen.height + BEZEL },
    { x: screen.x - BEZEL, y: screen.y + screen.height + BEZEL },
  ].map((p) => rotate(p, pivot, rotationDeg));
};

// 베젤을 포함한 휴대폰 테두리(회전한 직사각형)가 캔버스의 한 영역과 겹치는지. 영역을 테두리의 네 변으로 잘라
// 남는 면적이 있으면 겹친 것이다(margin만큼 영역을 키워서 본다). 모서리 둥글기는 무시하므로 보수적이다.
export const outlineOverlaps = (placement: Placement, area: Rect, margin = 0): boolean => {
  const outline = phoneOutline(placement);
  let poly: Poly = [
    { x: area.x - margin, y: area.y - margin },
    { x: area.x + area.width + margin, y: area.y - margin },
    { x: area.x + area.width + margin, y: area.y + area.height + margin },
    { x: area.x - margin, y: area.y + area.height + margin },
  ];
  // 테두리는 시계 방향 볼록 다각형이라 각 변의 안쪽(오른쪽)만 남긴다.
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    poly = clip(poly, (p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
  });
  if (poly.length < 3) return false;
  let twiceArea = 0;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    twiceArea += p.x * q.y - q.x * p.y;
  });
  return Math.abs(twiceArea) > 1e-6;
};
