import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { BEATS, FPS, beatStart } from '../../src/timeline';
import { CUT_FRAMES } from './cuts.mjs';
import { integratedLufs } from './loudness.mjs';
import { renderTrack } from './render.mjs';
import { buildScore } from './score.mjs';
import { BEAT_SEC, DURATION_SEC, SAMPLE_RATE, TOTAL_SAMPLES } from './theory.mjs';
import { encodeWav } from './wav.mjs';

// 렌더는 몇 초 걸리므로 한 번만 하고 테스트들이 같이 쓴다.
let track: { left: Float32Array; right: Float32Array };
let score: ReturnType<typeof buildScore>;

beforeAll(() => {
  score = buildScore();
  track = renderTrack(score);
}, 120_000);

const boundaryFrames = (): number[] => {
  const frames = new Set<number>();
  for (const b of BEATS) for (const c of b.cuts) frames.add(beatStart(b.index) + c.from);
  return [...frames].sort((a, b) => a - b);
};

const rms = (x: Float32Array, fromSec: number, toSec: number): number => {
  const a = Math.round(fromSec * SAMPLE_RATE);
  const b = Math.round(toSec * SAMPLE_RATE);
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / (b - a));
};

describe('music timing', () => {
  it('runs at 120 BPM so one beat is exactly fifteen frames', () => {
    expect(BEAT_SEC).toBe(0.5);
    expect(BEAT_SEC * FPS).toBe(15);
  });

  it('lists exactly the cut boundaries of the timeline', () => {
    expect([...CUT_FRAMES]).toEqual(boundaryFrames());
  });

  it('puts a kick and a snap on every cut boundary, exactly on the frame', () => {
    for (const frame of boundaryFrames()) {
      const t = frame / FPS;
      for (const kind of ['kick', 'snap']) {
        const hit = score.find((e) => e.kind === kind && e.accent && Math.abs(e.time - t) < 1e-9);
        expect(hit, `${kind} at frame ${frame}`).toBeDefined();
        expect(hit!.velocity).toBeGreaterThanOrEqual(0.6);
      }
    }
  });

  it('keeps every kick and snap on the beat grid and everything else on the eighth grid', () => {
    for (const e of score) {
      const beats = e.time / BEAT_SEC;
      const grid = e.kind === 'kick' || e.kind === 'snap' ? 1 : 0.5;
      expect(Math.abs(beats / grid - Math.round(beats / grid)), `${e.kind} at ${e.time}`).toBeLessThan(1e-9);
    }
  });

  it('keeps every event inside the thirty seconds', () => {
    for (const e of score) {
      expect(e.time).toBeGreaterThanOrEqual(0);
      expect(e.time).toBeLessThan(DURATION_SEC);
    }
  });

  it('is sparser in the hook than in the body: no hats and far fewer events', () => {
    const intro = score.filter((e) => e.time < 3);
    const body = score.filter((e) => e.time >= 3 && e.time < 6);
    expect(intro.some((e) => e.kind === 'hat')).toBe(false);
    expect(intro.length).toBeLessThan(body.length / 2);
  });

  it('stops all drums at the end card so only the final chord rings out', () => {
    const drumsAfterEnd = score.filter((e) => e.time > 27 && ['kick', 'snap', 'hat'].includes(e.kind));
    expect(drumsAfterEnd).toEqual([]);
  });
});

describe('rendered audio', () => {
  it('is exactly thirty seconds of 44.1 kHz stereo', () => {
    expect(SAMPLE_RATE).toBe(44100);
    expect(TOTAL_SAMPLES).toBe(30 * 44100);
    expect(track.left).toHaveLength(TOTAL_SAMPLES);
    expect(track.right).toHaveLength(TOTAL_SAMPLES);
  });

  it('never clips: peak stays at or below 0.95 of full scale', () => {
    let peak = 0;
    for (const ch of [track.left, track.right]) for (const v of ch) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeLessThanOrEqual(0.95);
    expect(peak).toBeGreaterThan(0.5); // 너무 작게 만들어 놓고 통과하는 것을 막는다
  });

  it('has no DC offset and no NaN', () => {
    for (const ch of [track.left, track.right]) {
      let sum = 0;
      let bad = 0;
      for (const v of ch) {
        if (!Number.isFinite(v)) bad++;
        sum += v;
      }
      expect(bad).toBe(0);
      expect(Math.abs(sum / ch.length)).toBeLessThan(0.002);
    }
  });

  it('starts and ends at digital silence so the loop edge cannot click', () => {
    for (const ch of [track.left, track.right]) {
      expect(ch[0]).toBe(0);
      expect(Math.abs(ch[ch.length - 1])).toBeLessThan(1e-6);
      expect(rms(ch, 29.95, 30)).toBeLessThan(0.002);
    }
  });

  it('fades out over the end card: each quarter second is quieter than the one before', () => {
    let prev = Infinity;
    for (let t = 28; t < 30; t += 0.25) {
      const level = rms(track.left, t, t + 0.25);
      expect(level, `window at ${t}s`).toBeLessThan(prev);
      prev = level;
    }
  });

  it('opens up after the hook: the body is clearly louder than the first three seconds', () => {
    expect(rms(track.left, 3, 6)).toBeGreaterThan(rms(track.left, 0.2, 2.9) * 1.4);
  });

  it('hits harder at cut boundaries than at ordinary beats of the body', () => {
    const boundaries = new Set(boundaryFrames().map((f) => f / FPS));
    const onset = (t: number) => rms(track.left, t, t + 0.04);
    const on: number[] = [];
    const off: number[] = [];
    for (let beat = 6; beat < 54; beat++) {
      const t = beat * BEAT_SEC;
      (boundaries.has(t) ? on : off).push(onset(t));
    }
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(on.length).toBeGreaterThan(8);
    expect(mean(on)).toBeGreaterThan(mean(off) * 1.25);
  });

  it('is about minus fourteen LUFS integrated once the fades in the video are counted', () => {
    const lufs = integratedLufs(track.left, track.right, SAMPLE_RATE);
    expect(lufs).toBeGreaterThan(-15);
    expect(lufs).toBeLessThan(-13);
  });

  it('renders the same samples every time', () => {
    const hash = (t: { left: Float32Array; right: Float32Array }) =>
      createHash('sha256').update(Buffer.from(t.left.buffer)).update(Buffer.from(t.right.buffer)).digest('hex');
    const again = renderTrack(buildScore());
    expect(hash(again)).toBe(hash(track));
  }, 120_000);
});

describe('loudness meter', () => {
  it('reads a full-scale 1 kHz sine at about minus three LUFS per channel and ignores digital silence', () => {
    const n = SAMPLE_RATE * 5;
    const sine = new Float32Array(n);
    for (let i = 0; i < n; i++) sine[i] = Math.sin((2 * Math.PI * 1000 * i) / SAMPLE_RATE);
    const silence = new Float32Array(n);
    // BS.1770: 0 dBFS 1 kHz 사인파 한 채널은 -3.0 LUFS, 두 채널 같은 소리는 3dB 더해져 0.0 LUFS
    expect(integratedLufs(sine, silence, SAMPLE_RATE)).toBeCloseTo(-3.0, 0);
    expect(integratedLufs(sine, sine, SAMPLE_RATE)).toBeCloseTo(0.0, 0);
    // 뒤에 무음이 길게 붙어도 절대 게이트(-70 LUFS)가 빼 주므로 값이 같다.
    const padded = new Float32Array(n * 2);
    padded.set(sine, 0);
    expect(integratedLufs(padded, padded, SAMPLE_RATE)).toBeCloseTo(0.0, 0);
  });
});

describe('wav writer', () => {
  it('writes a 16-bit stereo 44.1 kHz file whose length matches the samples', () => {
    const left = new Float32Array([0, 0.5, -0.5, 1]);
    const right = new Float32Array([0, -0.5, 0.5, -1]);
    const wav = encodeWav(left, right, SAMPLE_RATE);
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt16LE(20)).toBe(1); // PCM
    expect(wav.readUInt16LE(22)).toBe(2); // 채널
    expect(wav.readUInt32LE(24)).toBe(44100);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(4 * 2 * 2);
    expect(wav.length).toBe(44 + 4 * 2 * 2);
    expect(wav.readInt16LE(44 + 4)).toBe(16384); // 0.5 -> 0x4000
    expect(wav.readInt16LE(44 + 6)).toBe(-16384);
    expect(wav.readInt16LE(44 + 12)).toBe(32767); // 1.0은 넘치지 않게 잘린다
  });
});
