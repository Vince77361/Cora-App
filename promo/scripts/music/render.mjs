// 악보(score.mjs)를 소리로 바꿔 30초 스테레오 버퍼 하나로 합친다. 같은 악보면 늘 같은 샘플이 나온다(시드 잡음).
import { biquad, panGains, pingPong, reverb } from './dsp.mjs';
import * as inst from './instruments.mjs';
import { integratedLufs } from './loudness.mjs';
import { buildScore } from './score.mjs';
import { DURATION_SEC, SAMPLE_RATE, TOTAL_SAMPLES } from './theory.mjs';

// 악기별 기본 음량. 킥·스냅이 중심이고 화음 악기는 그 밑에서 받쳐 준다.
const LEVEL = { kick: 0.75, snap: 0.75, hat: 1.0, bass: 0.4, pad: 0.15, pluck: 0.34, stab: 0.16 };
// 울림(리버브) 보내는 양. 킥·베이스·햇은 탁해지므로 보내지 않는다.
const REVERB_SEND = { snap: 0.4, pad: 0.3, pluck: 0.25, stab: 0.3 };
const ECHO_SEND = { pluck: 0.5 };

const FADE_OUT_START_SEC = 28;
// 페이드 구간과 AAC 인코딩이 mp4의 통합 라우드니스를 0.4 LU쯤 낮춘다. 그만큼 높게 잡아 mp4에서 -14 LUFS 안팎이 되게 한다.
const TARGET_LUFS = -13.6;
const CEILING = 0.92; // 소프트 클립 천장. DC 제거 필터의 약간의 넘침까지 합쳐도 0.95 안쪽이다

const mix = (dst, src, offset, gain) => {
  const end = Math.min(src.length, dst.length - offset);
  for (let i = 0; i < end; i++) dst[offset + i] += src[i] * gain;
};

// 같은 음을 여러 번 칠 때 다시 합성하지 않도록 기억해 둔다(화음 진행이 반복되므로 효과가 크다).
const cached = () => {
  const memo = new Map();
  return (key, make) => {
    let v = memo.get(key);
    if (!v) memo.set(key, (v = make()));
    return v;
  };
};

// 킥이 칠 때마다 화음 악기 소리를 잠깐 눌렀다 놓는다(사이드체인 느낌). 킥이 또렷하게 들리고 곡이 숨 쉬듯 움직인다.
const duckCurve = (score) => {
  const gain = new Float32Array(TOTAL_SAMPLES).fill(1);
  const length = Math.round(0.35 * SAMPLE_RATE);
  for (const e of score) {
    if (e.kind !== 'kick') continue;
    const start = Math.round(e.time * SAMPLE_RATE);
    const depth = 0.4 * e.velocity;
    // 컷 경계의 킥 바로 앞 60ms는 화음 악기를 살짝 빼 숨을 들이쉬게 한다. 그래야 경계의 한 방이 도드라진다.
    if (e.accent) {
      const before = Math.round(0.06 * SAMPLE_RATE);
      for (let i = 1; i <= before && start - i >= 0; i++) {
        gain[start - i] *= 1 - 0.35 * Math.sin((Math.PI / 2) * (1 - i / before));
      }
    }
    for (let i = 0; i < length && start + i < TOTAL_SAMPLES; i++) {
      const open = 1 - Math.exp(-i / (0.003 * SAMPLE_RATE));
      gain[start + i] *= 1 - depth * open * Math.exp(-i / (0.09 * SAMPLE_RATE));
    }
  }
  return gain;
};

/** 마스터: 소프트 클립 → 직류 제거 → 끝 페이드. 페이드는 맨 마지막이라 마지막 샘플이 정확히 0이다. */
const master = (inL, inR, gain) => {
  const out = [new Float32Array(TOTAL_SAMPLES), new Float32Array(TOTAL_SAMPLES)];
  [inL, inR].forEach((src, c) => {
    const y = out[c];
    for (let i = 0; i < TOTAL_SAMPLES; i++) y[i] = CEILING * Math.tanh((src[i] * gain) / CEILING);
    // 20Hz 이하(직류 포함)를 걷어 낸다. 소프트 클립이 비대칭 신호에 만드는 치우침을 없애려는 것이다.
    biquad('hp', 20, 0.7071, y);
    for (let i = 0; i < TOTAL_SAMPLES; i++) {
      const t = i / SAMPLE_RATE;
      let f = 1;
      if (t < 0.002) f = t / 0.002; // 첫 샘플을 0으로 시작해 딸깍임을 막는다
      if (t > FADE_OUT_START_SEC) f *= 0.5 * (1 + Math.cos((Math.PI * (t - FADE_OUT_START_SEC)) / (DURATION_SEC - FADE_OUT_START_SEC)));
      y[i] *= f;
    }
  });
  return out;
};

export const renderTrack = (score = buildScore(), { targetLufs = TARGET_LUFS } = {}) => {
  const N = TOTAL_SAMPLES;
  const zero = () => new Float32Array(N);
  const drums = [zero(), zero()]; // 킥·스냅·햇·스탭: 눌리지 않는 쪽
  const music = [zero(), zero()]; // 패드·베이스·플럭: 킥에 눌리는 쪽
  const revSend = zero();
  const echoSend = zero();
  const note = cached();

  score.forEach((e, index) => {
    const offset = Math.round(e.time * SAMPLE_RATE);
    if (offset >= N) return;
    const level = LEVEL[e.kind] * e.velocity;
    let stereo; // [왼쪽, 오른쪽] 소리와 넣을 버스
    let bus = drums;
    let mono = null;
    switch (e.kind) {
      case 'kick':
        mono = note('kick', () => inst.kick());
        break;
      case 'snap':
        // 잡음 시드는 박 번호로 정해 악보가 같으면 소리도 같다.
        mono = note(`snap${index % 4}`, () => inst.snap(1000 + (index % 4)));
        break;
      case 'hat':
        mono = note(`hat${index % 3}`, () => inst.hat(2000 + (index % 3)));
        e = { ...e, pan: 0.3 };
        break;
      case 'bass':
        mono = note(`bass${e.midi}-${e.beats}`, () => inst.bass(e.midi, e.beats));
        bus = music;
        break;
      case 'pluck':
        mono = note(`pluck${e.midi}-${e.brightness}`, () => inst.pluck(e.midi, e.brightness));
        bus = music;
        break;
      case 'stab':
        mono = note(`stab${e.midi}-${e.brightness}-${e.beats}`, () => inst.pluck(e.midi, e.brightness, e.beats > 1 ? 0.35 : 0.8, e.beats > 1 ? 3.5 : 1.1));
        break;
      case 'pad':
        stereo = note(`pad${e.midi}-${e.beats}-${e.brightness}`, () => inst.pad(e.midi, e.beats, e.brightness));
        bus = music;
        break;
      default:
        throw new Error(`알 수 없는 악기: ${e.kind}`);
    }
    if (stereo) {
      mix(bus[0], stereo[0], offset, level);
      mix(bus[1], stereo[1], offset, level);
      mix(revSend, stereo[0], offset, level * (REVERB_SEND.pad ?? 0) * 0.5);
      mix(revSend, stereo[1], offset, level * (REVERB_SEND.pad ?? 0) * 0.5);
      return;
    }
    const [gl, gr] = panGains(e.pan ?? 0);
    mix(bus[0], mono, offset, level * gl);
    mix(bus[1], mono, offset, level * gr);
    if (REVERB_SEND[e.kind]) mix(revSend, mono, offset, level * REVERB_SEND[e.kind]);
    if (ECHO_SEND[e.kind]) mix(echoSend, mono, offset, level * ECHO_SEND[e.kind]);
  });

  const duck = duckCurve(score);
  const [wetL, wetR] = reverb(revSend);
  const [echoL, echoR] = pingPong(echoSend, Math.round(0.375 * SAMPLE_RATE), 0.4);
  const dryL = new Float32Array(N);
  const dryR = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    dryL[i] = drums[0][i] + music[0][i] * duck[i] + wetL[i] * 0.8 + echoL[i];
    dryR[i] = drums[1][i] + music[1][i] * duck[i] + wetR[i] * 0.8 + echoR[i];
  }

  // 목표 라우드니스를 맞추는 마스터 이득을 이분법으로 찾는다. 소프트 클립이 걸린 뒤의 소리를 재야 하므로 매번 마스터를 통과시킨다.
  let lo = 0.05;
  let hi = 20;
  let best = master(dryL, dryR, Math.sqrt(lo * hi));
  for (let iter = 0; iter < 14; iter++) {
    const mid = Math.sqrt(lo * hi);
    best = master(dryL, dryR, mid);
    if (integratedLufs(best[0], best[1], SAMPLE_RATE) < targetLufs) lo = mid;
    else hi = mid;
  }
  return { left: best[0], right: best[1] };
};
