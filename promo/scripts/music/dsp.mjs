// 소리 만들기에 쓰는 작은 도구들. 외부 패키지 없이 순수 JS로만 쓴다.
import { SAMPLE_RATE } from './theory.mjs';

// 난수는 시드를 주는 mulberry32. Math.random을 쓰면 다시 만들 때마다 다른 소리가 나 같은 곡이 재현되지 않는다.
export const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** RBJ 쿡북 2차 필터. type: 'lp' | 'hp' | 'bp'. 배열을 제자리에서 걸러 돌려준다. */
export const biquad = (type, fc, q, x, sr = SAMPLE_RATE) => {
  const w = (2 * Math.PI * fc) / sr;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === 'lp') {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
  } else if (type === 'hp') {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  const a0 = 1 + alpha;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  b0 /= a0;
  b1 /= a0;
  b2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    x[i] = y0;
  }
  return x;
};

/** 끝 `ms`밀리초를 0으로 눕힌다. 악기 소리가 중간에 잘려 딸깍거리지 않게 하려는 것이다. */
export const taperEnd = (x, ms = 15, sr = SAMPLE_RATE) => {
  const n = Math.min(x.length, Math.round((ms / 1000) * sr));
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
  return x;
};

/** 등전력 패닝. pan -1(왼쪽) ~ 1(오른쪽). */
export const panGains = (pan) => {
  const a = ((pan + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
};

// Freeverb 구조(콤 8 + 올패스 4). 검증된 설계라 금속성 울림이 적다. 짧은 방 느낌으로 감쇠를 크게 둔다.
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASS = [556, 441, 341, 225];
const SPREAD = 23;

const reverbChannel = (input, spread) => {
  const out = new Float32Array(input.length);
  const feedback = 0.82;
  const damp = 0.35;
  for (const base of COMBS) {
    const size = base + spread;
    const buf = new Float32Array(size);
    let idx = 0;
    let store = 0;
    for (let i = 0; i < input.length; i++) {
      const y = buf[idx];
      store = y * (1 - damp) + store * damp;
      buf[idx] = input[i] * 0.015 + store * feedback;
      if (++idx === size) idx = 0;
      out[i] += y;
    }
  }
  for (const base of ALLPASS) {
    const size = base + spread;
    const buf = new Float32Array(size);
    let idx = 0;
    for (let i = 0; i < out.length; i++) {
      const bufOut = buf[idx];
      const y = -out[i] + bufOut;
      buf[idx] = out[i] + bufOut * 0.5;
      out[i] = y;
      if (++idx === size) idx = 0;
    }
  }
  return out;
};

/** 모노 입력 → 스테레오 울림. 왼쪽·오른쪽 지연 길이를 조금 다르게 해 폭을 만든다. */
export const reverb = (input) => [reverbChannel(input, 0), reverbChannel(input, SPREAD)];

/**
 * 핑퐁 딜레이(모노 입력 → 스테레오 반복). 첫 반복은 왼쪽, 다음은 오른쪽으로 번갈아 가며 줄어든다.
 * 플럭이 반짝이며 좌우로 흩어지는 느낌을 내려는 것이다.
 */
export const pingPong = (input, delaySamples, feedback) => {
  const n = input.length;
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  for (let i = delaySamples; i < n; i++) {
    left[i] = input[i - delaySamples] + feedback * right[i - delaySamples];
    right[i] = feedback * left[i - delaySamples];
  }
  return [left, right];
};
