// 30초 영상의 시간표. 화면 구성은 이 파일 한 곳에서만 정하고, 컴포넌트는 읽기만 한다.
// 그래야 컷 길이나 화면을 바꿀 때 합계(900프레임)가 어긋나는 것을 테스트가 바로 잡는다.

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
// 한 비트 3초. 자막과 컷이 같은 박자로 움직이게 90프레임으로 고정한다.
export const BEAT_FRAMES = 90;
export const TOTAL_FRAMES = BEAT_FRAMES * 10;

export type RecordingId =
  | 'naverSearch'
  | 'storePage'
  | 'budget'
  | 'applicants'
  | 'pay'
  | 'storeCollab'
  | 'reels'
  | 'result'
  | 'metrics';

export type LiveSlotId = 'hook1' | 'hook2' | 'hook3' | 'shoot1';

export type CutSource =
  | { kind: 'app'; recording: RecordingId }
  | { kind: 'live'; slot: LiveSlotId }
  | { kind: 'motion'; name: string };

// from은 비트 안에서의 상대 프레임이다. 비트 시작 위치는 beatStart로 따로 구한다.
export type Cut = { from: number; duration: number; source: CutSource };

export type Beat = {
  index: number;
  subtitle: string | null;
  footnote?: string;
  cuts: Cut[];
};

const app = (recording: RecordingId): CutSource => ({ kind: 'app', recording });
const live = (slot: LiveSlotId): CutSource => ({ kind: 'live', slot });

// 컷 길이만 적으면 from을 이어 붙여 채운다. 빈틈·겹침이 생길 수 없게 하려는 것이다.
const tile = (parts: Array<[number, CutSource]>): Cut[] => {
  let from = 0;
  return parts.map(([duration, source]) => {
    const cut: Cut = { from, duration, source };
    from += duration;
    return cut;
  });
};

export const BEATS: Beat[] = [
  {
    index: 0,
    subtitle: '광고비, 효과 있었나요?',
    cuts: tile([[30, live('hook1')], [30, live('hook2')], [30, live('hook3')]]),
  },
  {
    index: 1,
    subtitle: '가게 이름만 검색하면',
    cuts: tile([[60, app('naverSearch')], [30, app('storePage')]]),
  },
  {
    index: 2,
    subtitle: null,
    cuts: tile([[60, app('storePage')], [30, app('budget')]]),
  },
  {
    index: 3,
    subtitle: '얼마까지 쓸지 먼저 정하고',
    cuts: tile([[60, app('budget')], [30, app('applicants')]]),
  },
  {
    index: 4,
    subtitle: '크리에이터가 먼저 찾아와요',
    cuts: tile([[60, app('applicants')], [30, app('applicants')]]),
  },
  {
    index: 5,
    subtitle: '돈은 Cora가 보관',
    cuts: tile([[45, app('pay')], [45, app('storeCollab')]]),
  },
  {
    index: 6,
    subtitle: null,
    cuts: tile([[45, live('shoot1')], [45, app('reels')]]),
  },
  {
    index: 7,
    subtitle: '광고비는 본 만큼만',
    cuts: tile([[60, app('result')], [30, app('metrics')]]),
  },
  {
    index: 8,
    subtitle: '남은 예산은 환불',
    footnote: '수수료 별도',
    cuts: tile([[60, app('metrics')], [30, app('budget')]]),
  },
  {
    index: 9,
    subtitle: '지금 사전 등록하세요',
    cuts: tile([[90, { kind: 'motion', name: 'end' }]]),
  },
];

export const beatStart = (index: number): number => index * BEAT_FRAMES;

// 타임라인 전체에서 이 컷이 몇 번째인지(0부터, 비트·컷 순서). 컷 경계마다 휴대폰이 빠지는 방향을 번갈아 정하는 기준이다.
// 앱 컷이 아닌 컷(실사·끝 화면)도 번호를 차지한다. 그래야 경계 번호가 비트 안의 컷 수와 상관없이 하나씩 이어진다.
export const cutOrdinal = (beatIndex: number, cutIndex: number): number =>
  BEATS.slice(0, beatIndex).reduce((n, b) => n + b.cuts.length, 0) + cutIndex;
