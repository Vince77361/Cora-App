// 곡의 악보: 어느 시각에 어떤 악기를 얼마나 세게 칠지만 정한다. 소리 합성은 render.mjs가 맡는다.
// 박자 위에서만 움직이게 해서(킥·스냅은 박, 나머지는 8분음표) 컷 경계가 늘 박과 겹친다.
import { CUT_FRAMES } from './cuts.mjs';
import {
  BEAT_SEC,
  BODY_START_BEAT,
  CHORD_SEGMENTS,
  FPS,
  OUTRO_START_BEAT,
  TOTAL_BEATS,
  chordAtBeat,
} from './theory.mjs';

/**
 * @typedef {'kick'|'snap'|'hat'|'pad'|'bass'|'pluck'|'stab'} Kind
 * @typedef {{ time: number, kind: Kind, velocity: number, accent: boolean, midi?: number, beats?: number, brightness?: number, pan?: number }} ScoreEvent
 */

const SECTION_EDGES = [0, BODY_START_BEAT, OUTRO_START_BEAT, TOTAL_BEATS];
const sectionOf = (beat) => (beat < BODY_START_BEAT ? 'intro' : beat < OUTRO_START_BEAT ? 'body' : 'outro');

// 아르페지오 순서(화음 음 번호). 올라갔다 내려와서 8분음표가 단조롭지 않게 한다.
const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 1];

/** @param {readonly number[]} cutFrames @returns {ScoreEvent[]} */
export const buildScore = (cutFrames = CUT_FRAMES) => {
  const beatFrames = FPS * BEAT_SEC;
  const cutBeats = new Set(
    cutFrames.map((f) => {
      const beat = f / beatFrames;
      if (!Number.isInteger(beat)) throw new Error(`컷 경계 프레임 ${f}이 박 위에 있지 않다`);
      return beat;
    }),
  );
  /** @type {ScoreEvent[]} */
  const events = [];
  const add = (beat, kind, velocity, extra = {}) =>
    events.push({ time: beat * BEAT_SEC, kind, velocity, accent: false, ...extra });

  for (let b = 0; b < TOTAL_BEATS; b++) {
    const section = sectionOf(b);
    const isCut = cutBeats.has(b);
    const chord = chordAtBeat(b);

    // 킥: 본 박자에서는 매 박. 훅·끝 화면에서는 컷 경계에서만 쳐서 컷이 곧 박이 되게 한다.
    if (isCut) add(b, 'kick', section === 'intro' ? 0.7 : 1.0, { accent: true });
    else if (section === 'body') add(b, 'kick', 0.62);

    // 스냅: 컷 경계는 세게(어느 박이든), 본 박자의 뒷박(2·4박)은 약하게.
    if (isCut) add(b, 'snap', section === 'intro' ? 0.65 : 1.0, { accent: true });
    else if (section === 'body' && b % 2 === 1) add(b, 'snap', 0.4);

    // 컷 경계의 화음 스탭: 그 박의 화음을 짧게 한 번 쳐서 전환이 귀에 걸리게 한다.
    // 훅에서는 한 음, 끝 화면에서는 마지막 화음이라 길게 울린다.
    if (isCut) {
      const notes = section === 'intro' ? [chord.arp[0]] : chord.arp;
      for (const midi of notes) {
        add(b, 'stab', section === 'intro' ? 0.5 : section === 'body' ? 0.85 : 1.0, {
          midi,
          accent: true,
          beats: section === 'outro' ? 4 : 1,
          brightness: section === 'intro' ? 0.3 : 0.8,
        });
      }
    }

    // 베이스: 훅은 화음마다 긴 한 음(아래 구간 루프), 본 박자는 매 박 근음 + 뒷박에 옥타브 위 8분음표.
    if (section === 'body') {
      add(b, 'bass', b % 4 === 0 ? 0.95 : 0.8, { midi: chord.bass, beats: b % 4 === 0 ? 1 : 0.75 });
      if (b % 2 === 1 && b + 0.5 < OUTRO_START_BEAT) add(b + 0.5, 'bass', 0.55, { midi: chord.bass + 12, beats: 0.5 });
      // 햇: 8분음표 뒷박. 킥 사이를 채워 가볍게 달리는 느낌을 만든다.
      add(b + 0.5, 'hat', 0.35);
    }

    // 플럭: 훅은 1·3·5박에 한 음씩 성기게(어둡게), 본 박자는 8분음표 아르페지오, 끝 화면은 세 음 치고 울려 보낸다.
    if (section === 'intro' && b % 2 === 1) {
      add(b, 'pluck', 0.5, { midi: chord.arp[[0, 2, 1][(b - 1) / 2]], brightness: 0.2, pan: b % 4 === 1 ? -0.3 : 0.3 });
    } else if (section === 'body') {
      for (const half of [0, 0.5]) {
        const e = b * 2 + half * 2;
        const at = b + half;
        const midi = chordAtBeat(at).arp[ARP_PATTERN[e % 8]];
        add(at, 'pluck', half === 0 ? 0.7 : 0.5, { midi, brightness: 0.95, pan: e % 2 === 0 ? -0.3 : 0.3 });
      }
    } else if (section === 'outro' && b <= OUTRO_START_BEAT + 2) {
      const i = b - OUTRO_START_BEAT;
      add(b, 'pluck', [0.7, 0.55, 0.45][i], { midi: chord.arp[[0, 2, 3][i]], brightness: 0.6, pan: i % 2 === 0 ? -0.2 : 0.2 });
    }
  }

  // 패드·훅 베이스: 화음 구간을 구간(훅/본/끝) 경계에서도 잘라, 3초에 밝은 음색으로 갈아타며 "열리게" 한다.
  for (const seg of CHORD_SEGMENTS) {
    for (let s = 0; s < SECTION_EDGES.length - 1; s++) {
      const start = Math.max(seg.start, SECTION_EDGES[s]);
      const end = Math.min(seg.start + seg.length, SECTION_EDGES[s + 1]);
      if (end <= start) continue;
      const section = sectionOf(start);
      for (const midi of seg.chord.pad) {
        add(start, 'pad', section === 'intro' ? 0.7 : 0.85, {
          midi,
          beats: end - start,
          brightness: section === 'intro' ? 0.15 : 0.6,
          pan: 0,
        });
      }
      if (section === 'intro') add(start, 'bass', 0.6, { midi: seg.chord.bass, beats: end - start });
      if (section === 'outro') add(start, 'bass', 0.9, { midi: seg.chord.bass, beats: end - start });
    }
  }

  return events.sort((a, b) => a.time - b.time);
};
