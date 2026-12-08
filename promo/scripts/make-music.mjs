// 배경음 생성기: 코드로 합성한 120BPM 30초 곡을 public/music.mp3로 만든다(원곡이라 저작권 문제가 없다).
//   yarn music            없거나 이 스크립트가 만든 곡이면 새로 만든다. 소유자가 넣은 곡이면 거부한다.
//   yarn music --force    소유자가 넣은 곡도 덮어쓴다.
//   --if-missing          파일이 있으면 아무것도 하지 않는다(prerender·prestudio가 쓴다).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { integratedLufs } from './music/loudness.mjs';
import { renderTrack } from './music/render.mjs';
import { SAMPLE_RATE } from './music/theory.mjs';
import { encodeWav } from './music/wav.mjs';

// mp3 안에 남겨 두는 표식. 소유자가 같은 이름으로 넣은 곡을 우리가 만든 곡으로 착각해 덮어쓰지 않으려는 것이다.
const MARKER = 'cora-generated-music-v1';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'public', 'music.mp3');
const args = new Set(process.argv.slice(2));

const isGenerated = (file) => readFileSync(file).subarray(0, 4096).includes(MARKER);

if (existsSync(target)) {
  if (args.has('--if-missing')) {
    console.log(`음악 있음, 건너뜀: ${target}`);
    process.exit(0);
  }
  if (!args.has('--force') && !isGenerated(target)) {
    console.error(`${target}은(는) 이 생성기가 만든 곡이 아니라서 덮어쓰지 않는다. 덮어쓰려면 yarn music --force`);
    process.exit(1);
  }
}

const { left, right } = renderTrack();
console.log(`합성 완료: 통합 라우드니스 ${integratedLufs(left, right, SAMPLE_RATE).toFixed(1)} LUFS`);

const work = mkdtempSync(join(tmpdir(), 'cora-music-'));
try {
  const wav = join(work, 'music.wav');
  writeFileSync(wav, encodeWav(left, right, SAMPLE_RATE));
  mkdirSync(dirname(target), { recursive: true });
  // 리모션이 들고 있는 ffmpeg를 쓴다(libmp3lame 포함). 따로 설치할 것이 없다.
  const result = spawnSync(
    'npx',
    [
      '--no-install', 'remotion', 'ffmpeg', '-y', '-loglevel', 'error', '-i', wav,
      '-c:a', 'libmp3lame', '-b:a', '192k', '-ar', String(SAMPLE_RATE),
      '-id3v2_version', '3', '-metadata', `comment=${MARKER}`, target,
    ],
    { cwd: root, stdio: 'inherit' },
  );
  if (result.status !== 0) throw new Error('ffmpeg 변환 실패');
  console.log(`음악 생성 완료: ${target}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
