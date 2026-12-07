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

// 세로 방향(0~1)의 띠. hidden은 보이면 안 되는 요소가 있는 띠(가림판은 쓰지 않고 구도가 피한다),
// quiet는 앱 화면이 비어 있는 띠(자막 글자가 앱 내용을 가리지 않고 그 안에 앉을 수 있는 자리)다.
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
  quiet: HiddenBand[];
  unusable: UnusableSpan[];
};

export type Segment = { recording: RecordingId; startSec: number };

const rec = (
  id: RecordingId,
  route: string,
  durationSec: number,
  focus: Focus,
  hidden: HiddenBand[] = [],
  unusable: UnusableSpan[] = [],
  quiet: HiddenBand[] = [],
): Recording => ({ id, route, file: `recordings/${id}.mp4`, durationSec, focus, hidden, quiet, unusable });

// 대부분의 화면: 휴대폰 위쪽(상태 표시줄)부터 보이게 틀을 자막 밑에서 시작해 캔버스 아래로 잘려 나가게 한다.
// 그러면 아래쪽에 있는 금지 요소가 자연히 캔버스 밖으로 나간다.
const top = (): Focus => ({ x: 0.5, y: 0, scale: 0.88, anchorY: 500 });

export const RECORDINGS: Record<RecordingId, Recording> = {
  // N1: 가게 이름 입력 → 네이버에서 찾기 → 후보 고르기. 가려야 할 요소는 없다.
  naverSearch: rec('naverSearch', '/naver-search', 4.4, top()),
  // A3: "AI로 직접 제작" 버튼 띠(약 0.896~0.963)는 휴대폰이 캔버스 아래로 잘려 나가며 빠진다(보이는 범위는 위 약 0.7까지).
  storePage: rec('storePage', '/store-page', 4.63, top(), [{ yFrom: 0.89, yTo: 0.975 }]),
  // F1: 고정 현금 "없음", 조회수 수당 켬(최대 현금 부담 60,000원). 3.6~4.6초는 수당을 껐다 켜느라 0원이 보이는 구간이다.
  // 아래쪽 "최대 현금 부담 · 남으면 환불 60,000원"을 보여 주려고 휴대폰을 위로 올려 위쪽을 캔버스 밖으로 보낸다.
  // 그러면 자막이 카드와 아래 바 사이 빈 띠(0.699~0.81) 안에 앉는다.
  budget: rec(
    'budget',
    '/budget',
    8.0,
    { x: 0.5, y: 0.576, scale: 0.85, anchorY: 0 },
    [],
    [{ fromSec: 3.6, toSec: 4.6 }],
    [{ yFrom: 0.699, yTo: 0.81 }],
  ),
  // G2: 추천 카드 넘기기. 가릴 것 없음.
  applicants: rec('applicants', '/applicants', 6.23, top()),
  // A8: "서비스 수수료 [수수료]" 줄(약 0.425~0.468)이 캔버스 위로 잘려 나가게 휴대폰을 위로 올린다. 보이는 범위는 약 0.62부터.
  // 자막은 안내 문구와 아래 작은 글씨 사이 빈 띠(0.738~0.819) 안에 앉는다.
  pay: rec(
    'pay',
    '/pay',
    6.63,
    { x: 0.5, y: 0.625, scale: 1, anchorY: 0 },
    [{ yFrom: 0.425, yTo: 0.468 }],
    [],
    [{ yFrom: 0.738, yTo: 0.819 }],
  ),
  // S19: 보관 중인 금액(보관 상자)이 위쪽에 있다. 가릴 것 없음.
  storeCollab: rec('storeCollab', '/store-collab', 6.03, top()),
  // B1: 릴스 넘기기. 아래 탭 바(0.9 아래)에 "AI 글" 탭이 있어 캔버스 아래로 잘려 나간다.
  reels: rec('reels', '/reels', 5.17, top(), [{ yFrom: 0.895, yTo: 1 }]),
  // G1: "영상 받기"(약 0.824~0.885)는 캔버스 아래로 잘려 나간다. 12,500회(약 0.37)와 지급·환불 숫자는 보인다.
  result: rec('result', '/result', 6, top(), [{ yFrom: 0.82, yTo: 0.89 }]),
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
  '3-1': { recording: 'applicants', startSec: 1.3 },
  '4-0': { recording: 'applicants', startSec: 0.95 },
  '4-1': { recording: 'storeCollab', startSec: 1.8 },
  '5-0': { recording: 'pay', startSec: 1.7 },
  '5-1': { recording: 'storeCollab', startSec: 3.6 },
  '6-1': { recording: 'reels', startSec: 1.75 },
  '7-0': { recording: 'result', startSec: 1.0 },
  '7-1': { recording: 'metrics', startSec: 2.3 },
  '8-0': { recording: 'metrics', startSec: 2.4 },
  '8-1': { recording: 'budget', startSec: 6.0 },
};
