// 시연 앱 화면 녹화(public/recordings/<id>.mp4)의 목록과, 각 앱 컷이 녹화의 어디를 쓰는지 정한다.
// 녹화는 iPhone 15 Pro 시뮬레이터(라이트 모드)에서 시연 앱(main_demo.dart)을 `xcrun simctl io recordVideo`로 찍은
// 뒤 30fps 고정 프레임으로 옮긴 것이다(화면이 멈춰 있으면 simctl이 프레임을 거의 안 남겨서 영상 도구가 끝을 못 찾는다).
import type { RecordingId } from './timeline';

// focus의 x·y는 녹화 화면 안의 위치(0~1), scale은 확대 배율이다. 휴대폰 틀은 녹화를 원래 비율로 보여 주고
// 컷 안의 움직임은 이 배율에서 더 확대만 하므로, 가로·세로 모두 [중심 ± 0.5/scale]이 가장 넓게 보이는 창이다.
export type Focus = { x: number; y: number; scale: number };

// 세로 방향(0~1)으로 보이면 안 되는 요소가 있는 띠. 가림판은 쓰지 않고 focus의 창이 이 띠를 피하게만 한다.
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

export type Segment = { recording: RecordingId; startSec: number };

const rec = (
  id: RecordingId,
  route: string,
  durationSec: number,
  focus: Focus,
  hidden: HiddenBand[] = [],
  unusable: UnusableSpan[] = [],
): Recording => ({ id, route, file: `recordings/${id}.mp4`, durationSec, focus, hidden, unusable });

export const RECORDINGS: Record<RecordingId, Recording> = {
  // N1: 가게 이름 입력 → 네이버에서 찾기 → 후보 고르기. 가려야 할 요소는 없다.
  naverSearch: rec('naverSearch', '/naver-search', 4.4, { x: 0.5, y: 0.46, scale: 1.1 }),
  // A3: 위쪽(사진·메뉴)만 확대한다. 아래에 고정된 "AI로 직접 제작" 버튼 띠(약 0.896~0.963)는 창 밖으로 뺀다.
  storePage: rec('storePage', '/store-page', 4.63, { x: 0.5, y: 0.4425, scale: 1.13 }, [{ yFrom: 0.89, yTo: 0.975 }]),
  // F1: 고정 현금 "없음", 조회수 수당 켬(최대 현금 부담 60,000원). 3.6~4.6초는 수당을 껐다 켜느라 0원이 보이는 구간이다.
  budget: rec('budget', '/budget', 8.0, { x: 0.5, y: 0.553, scale: 1.12 }, [], [{ fromSec: 3.6, toSec: 4.6 }]),
  // G2: 추천 카드 넘기기. 가릴 것 없음.
  applicants: rec('applicants', '/applicants', 6.23, { x: 0.5, y: 0.5, scale: 1.1 }),
  // A8: "서비스 수수료 [수수료]" 줄(약 0.435~0.46)을 피해 그 아래(결제 금액·결제 수단·버튼)만 확대한다.
  pay: rec('pay', '/pay', 6.63, { x: 0.58, y: 0.735, scale: 1.9 }, [{ yFrom: 0.425, yTo: 0.468 }]),
  // S19: 보관 중인 금액(보관 상자)이 위쪽에 있다. 가릴 것 없음.
  storeCollab: rec('storeCollab', '/store-collab', 6.03, { x: 0.5, y: 0.44, scale: 1.15 }),
  // B1: 릴스 넘기기. 아래 탭 바(0.9 아래)에 "AI 글" 탭이 있어 창에서 뺀다.
  reels: rec('reels', '/reels', 5.17, { x: 0.5, y: 0.45, scale: 1.15 }, [{ yFrom: 0.895, yTo: 1 }]),
  // G1: "영상 받기"(약 0.824~0.885)를 피해 12,500회와 지급·환불 숫자가 있는 위쪽만 쓴다. 12,500회가 왼쪽 끝(0.089)에
  // 붙어 있어 x를 0.49로 살짝 왼쪽에 둔다.
  result: rec('result', '/result', 6, { x: 0.49, y: 0.41, scale: 1.22 }, [{ yFrom: 0.82, yTo: 0.89 }]),
  // F4: "지급 방식…은 아직 정하는 중이에요." 문단(약 0.75~0.79)을 피해 위쪽(조회수·환불 숫자)만 쓴다.
  metrics: rec('metrics', '/metrics', 5, { x: 0.5, y: 0.372, scale: 1.35 }, [{ yFrom: 0.745, yTo: 0.795 }]),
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
