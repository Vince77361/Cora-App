// 곡의 박자·길이·화성 상수. 영상 시간표(src/timeline.ts)와 맞물리는 숫자는 모두 여기서 정한다.

export const SAMPLE_RATE = 44100;
export const FPS = 30;
export const DURATION_SEC = 30;
export const TOTAL_SAMPLES = SAMPLE_RATE * DURATION_SEC;

// 120BPM이면 한 박이 0.5초 = 15프레임이라 컷 경계(15프레임의 배수)가 전부 박 위에 놓인다.
export const BPM = 120;
export const BEAT_SEC = 60 / BPM;
export const TOTAL_BEATS = DURATION_SEC / BEAT_SEC;

// 구간(박 번호). 훅 3초는 성기게, 3초부터 본 박자, 27초부터 끝 화면(마지막 화음).
export const BODY_START_BEAT = 6;
export const OUTRO_START_BEAT = 54;

export const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// C 장조 I-V-vi-IV. 보이싱은 음이 최소로 움직이게(E-G-C / D-G-B / E-A-C / F-A-C) 잡아 패드가 매끄럽게 이어진다.
const CHORDS = {
  C: { name: 'C', bass: 48, pad: [52, 55, 60], arp: [60, 64, 67, 72] },
  G: { name: 'G', bass: 43, pad: [50, 55, 59], arp: [59, 62, 67, 71] },
  Am: { name: 'Am', bass: 45, pad: [52, 57, 60], arp: [57, 60, 64, 69] },
  F: { name: 'F', bass: 41, pad: [53, 57, 60], arp: [57, 60, 65, 69] },
};

// 화음 진행(박 단위). 앞 12마디(24초)는 C-G-Am-F를 세 번 돌리고, 끝에서 Am-G-C로 으뜸화음에 내려앉는다.
// 마지막 C는 27초(끝 화면 시작, 컷 경계)에 들어와 곡 끝까지 울린다.
const cycle = ['C', 'G', 'Am', 'F'];
export const CHORD_SEGMENTS = (() => {
  const segs = [];
  for (let bar = 0; bar < 12; bar++) segs.push({ start: bar * 4, length: 4, chord: CHORDS[cycle[bar % 4]] });
  segs.push({ start: 48, length: 4, chord: CHORDS.Am });
  segs.push({ start: 52, length: 2, chord: CHORDS.G });
  segs.push({ start: OUTRO_START_BEAT, length: TOTAL_BEATS - OUTRO_START_BEAT, chord: CHORDS.C });
  return segs;
})();

export const chordAtBeat = (beat) => {
  const seg = CHORD_SEGMENTS.find((s) => beat >= s.start && beat < s.start + s.length);
  if (!seg) throw new Error(`화음 구간 밖의 박: ${beat}`);
  return seg.chord;
};
