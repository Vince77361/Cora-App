// 시연 앱 화면 녹화(public/recordings/<id>.mp4)의 목록과, 각 앱 컷이 녹화의 어디를 쓰는지 정한다.
// 녹화는 iPhone 15 Pro 시뮬레이터(라이트 모드)에서 시연 앱(main_demo.dart)을 `xcrun simctl io recordVideo`로 찍은
// 뒤 30fps 고정 프레임으로 옮긴 것이다(화면이 멈춰 있으면 simctl이 프레임을 거의 안 남겨서 영상 도구가 끝을 못 찾는다).
import type { RecordingId } from './timeline';

// 휴대폰 화면이 캔버스(1080x1920)의 어디에 놓이는지 정한다. 녹화는 늘어나지 않게 원래 비율로만 그린다.
// - scale: 화면 가로 / 캔버스 가로. 1이면 화면이 캔버스 폭을 꽉 채운다.
// - x, y: 녹화 화면 안의 점(0~1). 이 점이 캔버스 가로 가운데, 세로 anchorY에 놓인다.
// 컷 안의 움직임(회전·확대)은 이 점을 중심으로 하고 확대만 하므로, 기준 모양이 금지 띠에 가장 가까운 모양이다.
// 금지 띠는 휴대폰이 캔버스 위·아래 가장자리에 잘려 나가게 해서 피한다(앱 화면 위에 가림판을 덮지 않는다).
export type Focus = { x: number; y: number; scale: number; anchorY: number };

// 세로 방향(0~1)으로 보이면 안 되는 요소가 있는 띠. 가림판은 쓰지 않고 구도(휴대폰이 캔버스 가장자리에 잘림)가 피한다.
export type HiddenBand = { yFrom: number; yTo: number };

// 녹화 시간(초) 중 컷에 쓰면 안 되는 구간. 시연 조건(고정 현금 없이 조회수 수당만)에서 벗어난 화면이 잠깐 지나가는 곳이다.
export type UnusableSpan = { fromSec: number; toSec: number };

export type Recording = {
  id: RecordingId;
  route: string;
  file: string;
  durationSec: number;
  focus: Focus;
  hidden: HiddenBand[];
  unusable: UnusableSpan[];
};

// focus는 이 컷만 녹화 기본 배치와 다르게 놓을 때 쓴다. 자막이 아래에 오는 비트(layout.ts)에서는 휴대폰이 자막 자리에
// 닿지 않게 위로 올려 끝나도록 컷마다 따로 정해야 하기 때문이다. 쓰는 쪽은 cutFocus(key)로 읽는다.
export type Segment = { recording: RecordingId; startSec: number; focus?: Focus };

const rec = (
  id: RecordingId,
  route: string,
  durationSec: number,
  focus: Focus,
  hidden: HiddenBand[] = [],
  unusable: UnusableSpan[] = [],
): Recording => ({ id, route, file: `recordings/${id}.mp4`, durationSec, focus, hidden, unusable });

// 대부분의 화면: 휴대폰 위쪽(상태 표시줄)부터 보이게 틀을 자막 밑에서 시작해 캔버스 아래로 잘려 나가게 한다.
// 그러면 아래쪽에 있는 금지 요소가 자연히 캔버스 밖으로 나간다.
const top = (): Focus => ({ x: 0.5, y: 0, scale: 0.88, anchorY: 500 });

// 위로 올린 배치: 휴대폰 위쪽을 캔버스 밖으로 보내고 y부터 아래를 보여 준다. 휴대폰 아래끝이 캔버스 1300px 위에서 끝나
// 그 밑 흰 자리에 자막(아래 위치)이 앉는다. 위쪽에 있는 금지 요소(pay의 [수수료])도 이렇게 잘려 나간다.
const raised = (y: number, scale = 0.88): Focus => ({ x: 0.5, y, scale, anchorY: 0 });

export const RECORDINGS: Record<RecordingId, Recording> = {
  // N1: 가게 이름 입력 → 네이버에서 찾기 → 후보 고르기. 가려야 할 요소는 없다.
  naverSearch: rec('naverSearch', '/naver-search', 4.4, top()),
  // A3: "AI로 직접 제작" 버튼 띠(약 0.896~0.963)는 휴대폰이 캔버스 아래로 잘려 나가며 빠진다(보이는 범위는 위 약 0.7까지).
  storePage: rec('storePage', '/store-page', 4.63, top(), [{ yFrom: 0.89, yTo: 0.975 }]),
  // F1: 고정 현금 "없음", 조회수 수당 켬(최대 현금 부담 60,000원). 3.6~4.6초는 수당을 껐다 켜느라 0원이 보이는 구간이다.
  // 아래쪽 "최대 현금 부담 · 남으면 환불 60,000원"을 보여 주려고 위로 올린다.
  budget: rec('budget', '/budget', 8.0, raised(0.43), [], [{ fromSec: 3.6, toSec: 4.6 }]),
  // G2: 추천 카드 넘기기. 가릴 것 없음.
  applicants: rec('applicants', '/applicants', 6.23, top()),
  // A8: "서비스 수수료 [수수료]" 줄(약 0.425~0.468)이 캔버스 위로 잘려 나가게 위로 올린다. 보이는 범위는 약 0.49부터(결제 금액부터).
  pay: rec('pay', '/pay', 6.63, raised(0.495, 0.95), [{ yFrom: 0.425, yTo: 0.468 }]),
  // S19: 보관 중인 금액(보관 상자)이 위쪽에 있다. 가릴 것 없음.
  storeCollab: rec('storeCollab', '/store-collab', 6.03, top()),
  // B1: 릴스 넘기기. 아래 탭 바(0.9 아래)에 "AI 글" 탭이 있어 캔버스 아래로 잘려 나간다.
  reels: rec('reels', '/reels', 5.17, top(), [{ yFrom: 0.895, yTo: 1 }]),
  // G1: "영상 받기"(약 0.824~0.885)는 캔버스 아래로 잘려 나간다.
  // 12,500회(약 0.35~0.41)도 7-0 컷에서는 가린다: 그 컷에서는 숫자 올라가기(CountUp)가 흰 자리에서 돌고,
  // 앱의 정지된 12,500회가 같이 보이면 숫자가 두 개로 보이기 때문이다. 멈춘 값은 바로 다음 컷(metrics)이 앱 화면 그대로 보여 준다.
  result: rec('result', '/result', 6, top(), [{ yFrom: 0.82, yTo: 0.89 }, { yFrom: 0.345, yTo: 0.42 }]),
  // F4: "지급 방식… 정하는 중이에요." 문단(약 0.749~0.79)은 캔버스 아래로 잘려 나간다. 조회수·환불 숫자는 보인다.
  metrics: rec('metrics', '/metrics', 5, top(), [{ yFrom: 0.745, yTo: 0.795 }]),
};

// 키는 "<비트>-<컷>"(타임라인의 BEATS 순서). startSec는 컷이 시작한 뒤 1초 안에 화면이 움직이는 시점으로 잡았다
// (입력·스크롤·넘기기·토글). 예산은 시연 조건 때문에 움직임 없이 멈춘 구간을 쓴다.
export const CUT_SEGMENTS: Record<string, Segment> = {
  '1-0': { recording: 'naverSearch', startSec: 2.1 },
  '1-1': { recording: 'storePage', startSec: 3.2 },
  '2-0': { recording: 'storePage', startSec: 0.7 },
  '2-1': { recording: 'budget', startSec: 5.0 },
  '3-0': { recording: 'budget', startSec: 0.5 },
  // 비트 3은 자막이 아래라 applicants도 위로 올린다(기본 배치는 캔버스 아래까지 이어져 자막 자리를 덮는다).
  '3-1': { recording: 'applicants', startSec: 1.3, focus: raised(0.43) },
  '4-0': { recording: 'applicants', startSec: 0.95 },
  // 4-0은 카드 1→2, 4-1은 사진이 막 뜬 카드 3→1이라 카드가 바뀐 것이 보인다. 4.1초 전에는 3번째 카드가 사진 없는 그라데이션이라 그 뒤부터 쓴다.
  // (storeCollab을 쓰면 비트 5의 보관 화면을 미리 보여 주게 된다.)
  '4-1': { recording: 'applicants', startSec: 4.15 },
  '5-0': { recording: 'pay', startSec: 1.7 },
  // 비트 5도 자막이 아래다. 보관 중인 금액 상자까지 보이게 작게 줄여 위로 올린다(전체의 58% 너비).
  '5-1': { recording: 'storeCollab', startSec: 3.6, focus: raised(0.12, 0.58) },
  '6-1': { recording: 'reels', startSec: 1.75 },
  // 휴대폰을 캔버스 아래쪽으로 내려 위쪽(상태 표시줄·제목·사진 윗부분)만 보이게 한다. 비는 위쪽 흰 자리에 숫자가 큼직하게 올라간다.
  '7-0': { recording: 'result', startSec: 1.0, focus: { x: 0.5, y: 0, scale: 0.88, anchorY: 1260 } },
  '7-1': { recording: 'metrics', startSec: 2.3 },
  '8-0': { recording: 'metrics', startSec: 2.4 },
  // 비트 8은 자막이 위다(metrics는 캔버스 아래로 잘려 나가야 금지 문단이 빠지므로 아래 자막이 불가능하다).
  // 예산은 자막 밑에서 시작하는 작은 전체 화면으로 "최대 현금 부담 · 남으면 환불" 바까지 보여 준다.
  '8-1': { recording: 'budget', startSec: 6.0, focus: { x: 0.5, y: 0, scale: 0.58, anchorY: 500 } },
};

// 컷이 쓰는 배치: 컷 자체 focus가 있으면 그것, 없으면 녹화 기본 focus.
export const cutFocus = (key: string): Focus => {
  const segment = CUT_SEGMENTS[key];
  return segment.focus ?? RECORDINGS[segment.recording].focus;
};
