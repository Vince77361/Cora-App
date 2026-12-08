// 악기 하나가 한 번 울리는 소리를 만든다. 전부 합성이고 샘플·외부 음원은 쓰지 않는다(저작권 걱정이 없다).
// 소리 크기는 0~1 안쪽의 "악기 고유 크기"이고, 곡 안의 균형(mix)은 render.mjs가 정한다.
import { biquad, mulberry32, taperEnd } from './dsp.mjs';
import { SAMPLE_RATE, midiToHz } from './theory.mjs';

const TAU = 2 * Math.PI;
const sr = SAMPLE_RATE;

/** 킥: 190Hz에서 48Hz로 빠르게 떨어지는 사인 + 짧은 딱 소리(작은 스피커에서도 박이 들리게). */
export const kick = () => {
  const n = Math.round(0.45 * sr);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = 48 + 142 * Math.exp(-t / 0.035);
    phase += (TAU * f) / sr;
    const attack = Math.min(1, t / 0.0008);
    const body = Math.sin(phase) * Math.exp(-t / 0.13) * attack;
    const click = 0.35 * Math.sin(TAU * 2200 * t) * Math.exp(-t / 0.0015) * attack;
    out[i] = Math.tanh(1.6 * (body + click)) / Math.tanh(1.6);
  }
  return taperEnd(out, 30);
};

/** 스냅(박수 소리): 대역 통과한 잡음을 짧게 세 번 두드리고 꼬리를 붙인다. seed로 잡음이 정해져 늘 같다. */
export const snap = (seed) => {
  const rand = mulberry32(seed);
  const n = Math.round(0.3 * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rand() * 2 - 1;
  biquad('bp', 2400, 0.8, out);
  biquad('hp', 900, 0.7, out);
  const bursts = [0, 0.011, 0.022];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let env = 0;
    for (const b of bursts) if (t >= b) env += Math.exp(-(t - b) / 0.004) * 0.7;
    if (t >= 0.03) env += Math.exp(-(t - 0.03) / 0.06);
    out[i] *= env * Math.min(1, t / 0.0005);
  }
  return taperEnd(out, 30);
};

/** 닫힌 햇: 고음만 남긴 잡음이 20ms쯤에 사라진다. */
export const hat = (seed) => {
  const rand = mulberry32(seed);
  const n = Math.round(0.1 * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rand() * 2 - 1;
  biquad('hp', 7500, 0.7, out);
  for (let i = 0; i < n; i++) out[i] *= Math.exp(-(i / sr) / 0.016) * Math.min(1, i / (0.0005 * sr));
  return taperEnd(out, 20);
};

/**
 * 베이스: 사인 + 약한 배음을 소프트 클립해 작은 스피커에서도 음높이가 들리게 한다.
 * 긴 음(3박 이상)은 천천히 줄고, 짧은 음은 톡 끊겨 박자를 만든다.
 */
export const bass = (midi, beats) => {
  const f = midiToHz(midi);
  const sec = beats * 0.5;
  const n = Math.round((sec + 0.03) * sr);
  const out = new Float32Array(n);
  const decay = beats >= 3 ? 0.35 : 2.2;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const ph = TAU * f * t;
    const wave = Math.sin(ph) + 0.3 * Math.sin(2 * ph) + 0.1 * Math.sin(3 * ph);
    const env = Math.min(1, t / 0.008) * Math.exp(-t * decay);
    out[i] = Math.tanh(1.8 * wave * env) / Math.tanh(1.8);
  }
  return taperEnd(out, 25);
};

/**
 * 플럭: 배음마다 따로 줄어드는 가산 합성. 높은 배음일수록 빨리 사라져 "통" 하는 부드러운 소리가 난다.
 * brightness가 낮을수록 높은 배음이 약해져 어둡다(훅 구간). decayScale이 작을수록 오래 울린다(스탭·끝 화음).
 */
export const pluck = (midi, brightness, decayScale = 1, seconds = 1.1) => {
  const f = midiToHz(midi);
  const n = Math.round(seconds * sr);
  const out = new Float32Array(n);
  const slope = 1 + 2 * (1 - brightness);
  const partials = [];
  for (let k = 1; k * f < 9000; k++) {
    partials.push({ k, amp: k ** -slope, rate: (3 + 2.2 * (k - 1)) * decayScale });
  }
  for (const { k, amp, rate } of partials) {
    const w = (TAU * f * k) / sr;
    const step = Math.exp(-rate / sr);
    let env = amp;
    for (let i = 0; i < n; i++) {
      out[i] += env * Math.sin(w * i);
      env *= step;
    }
  }
  for (let i = 0; i < Math.round(0.003 * sr); i++) out[i] *= i / (0.003 * sr);
  return taperEnd(out, 40);
};

/**
 * 패드: 좌우를 살짝 다른 음정으로 쌓아 폭을 만든다(왼쪽 -0.2%, 오른쪽 +0.2%).
 * 올라오고(0.3초) 내려가는(0.6초) 시간이 길어 화음이 바뀔 때 앞뒤가 겹치며 자연스럽게 넘어간다.
 * 반환: [왼쪽, 오른쪽]. 길이는 음 길이 + 내려가는 시간.
 */
export const pad = (midi, beats, brightness) => {
  const f = midiToHz(midi);
  const attack = 0.3;
  const release = 0.6;
  const hold = beats * 0.5;
  const n = Math.round((hold + release) * sr);
  const harmonics = brightness < 0.3 ? 3 : 6;
  const slope = 1.2 + 2 * (1 - brightness);
  const mk = (detune) => {
    const out = new Float32Array(n);
    const w = (TAU * f * (1 + detune)) / sr;
    for (let k = 1; k <= harmonics; k++) {
      const a = k ** -slope;
      for (let i = 0; i < n; i++) out[i] += a * Math.sin(w * k * i);
    }
    // 올라올 때와 내려갈 때 모두 부드러운 S자 곡선이라 화음이 바뀌어도 딸깍임이 없다.
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const up = Math.min(1, t / attack);
      const down = t < hold ? 1 : Math.max(0, 1 - (t - hold) / release);
      out[i] *= up * up * (3 - 2 * up) * down * down * (3 - 2 * down);
    }
    return out;
  };
  return [mk(-0.002), mk(0.002)];
};
