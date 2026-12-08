// ITU-R BS.1770-4 통합 라우드니스(LUFS). 곡 크기를 영상 권장치(-14 LUFS 안팎)에 맞추려고 직접 잰다.
// K 가중 필터 계수는 샘플레이트에 따라 다시 계산한다(규격 표는 48kHz용).

const kWeightingCoefficients = (sr) => {
  // 1단: 고음을 약 4dB 올리는 하이 셸프
  const G = 3.999843853973347;
  const Q1 = 0.7071752369554196;
  const fc1 = 1681.9744509555319;
  const K1 = Math.tan((Math.PI * fc1) / sr);
  const Vh = 10 ** (G / 20);
  const Vb = Vh ** 0.4996667741545416;
  const a01 = 1 + K1 / Q1 + K1 * K1;
  const shelf = {
    b: [(Vh + (Vb * K1) / Q1 + K1 * K1) / a01, (2 * (K1 * K1 - Vh)) / a01, (Vh - (Vb * K1) / Q1 + K1 * K1) / a01],
    a: [1, (2 * (K1 * K1 - 1)) / a01, (1 - K1 / Q1 + K1 * K1) / a01],
  };
  // 2단: 저음을 깎는 하이패스(RLB)
  const Q2 = 0.5003270373253953;
  const fc2 = 38.13547087613982;
  const K2 = Math.tan((Math.PI * fc2) / sr);
  const a02 = 1 + K2 / Q2 + K2 * K2;
  const highpass = { b: [1, -2, 1], a: [1, (2 * (K2 * K2 - 1)) / a02, (1 - K2 / Q2 + K2 * K2) / a02] };
  return [shelf, highpass];
};

const filterChannel = (x, stages) => {
  let y = Float64Array.from(x);
  for (const { b, a } of stages) {
    const out = new Float64Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const x0 = y[i];
      const y0 = b[0] * x0 + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
      out[i] = y0;
    }
    y = out;
  }
  return y;
};

/** 채널별 배열(같은 길이)을 받아 통합 라우드니스(LUFS)를 돌려준다. 소리가 없으면 -Infinity. */
export const integratedLufs = (left, right, sr) => {
  const stages = kWeightingCoefficients(sr);
  const channels = [filterChannel(left, stages), filterChannel(right, stages)];
  const block = Math.round(0.4 * sr);
  const hop = Math.round(0.1 * sr);
  // 제곱의 누적합으로 블록 평균제곱을 빠르게 구한다.
  const cum = channels.map((y) => {
    const c = new Float64Array(y.length + 1);
    for (let i = 0; i < y.length; i++) c[i + 1] = c[i] + y[i] * y[i];
    return c;
  });
  const z = [];
  for (let start = 0; start + block <= left.length; start += hop) {
    let sum = 0;
    for (const c of cum) sum += (c[start + block] - c[start]) / block;
    z.push(sum);
  }
  const lufs = (ms) => -0.691 + 10 * Math.log10(ms);
  const gated = z.filter((v) => lufs(v) > -70);
  if (gated.length === 0) return -Infinity;
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const relative = lufs(mean(gated)) - 10;
  const final = gated.filter((v) => lufs(v) > relative);
  return lufs(mean(final));
};
