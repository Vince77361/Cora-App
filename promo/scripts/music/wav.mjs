// 16비트 스테레오 PCM WAV 바이트를 만든다. mp3로 바꾸기 전에 ffmpeg에 넘기는 중간 파일이다.
export const encodeWav = (left, right, sampleRate) => {
  const frames = left.length;
  const dataBytes = frames * 2 * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  const to16 = (x) => Math.max(-32768, Math.min(32767, Math.round(x * 32768)));
  for (let i = 0; i < frames; i++) {
    buf.writeInt16LE(to16(left[i]), 44 + i * 4);
    buf.writeInt16LE(to16(right[i]), 44 + i * 4 + 2);
  }
  return buf;
};
