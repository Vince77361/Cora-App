// 렌더 뒤 후처리: 오디오 길이를 영상 길이(30.000초)에 맞춘다.
// AAC는 1024샘플 단위 프레임이라 Remotion이 만든 mp4의 오디오가 30.016초가 되고, 컨테이너 길이가 30.02초로 읽힌다.
// 영상은 그대로 복사하고 오디오만 30초로 잘라 다시 인코딩하면 정확히 30.000초가 된다(320kbps라 음질 손실은 들리지 않는다).
import { spawnSync } from 'node:child_process';
import { existsSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'out', 'promo.mp4');
const SECONDS = 30;

if (!existsSync(file)) process.exit(0);

const run = (args) => spawnSync('npx', ['--no-install', 'remotion', ...args], { cwd: root, encoding: 'utf8' });

const probe = run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', file]);
const streams = JSON.parse(probe.stdout).streams;
const audio = streams.find((s) => s.codec_type === 'audio');
if (!audio) {
  console.log('오디오 트랙 없음, 길이 맞추기 건너뜀');
  process.exit(0);
}
if (Math.abs(Number(audio.duration) - SECONDS) < 0.001) {
  console.log(`오디오 길이 ${audio.duration}초, 이미 맞음`);
  process.exit(0);
}

const fixed = join(root, 'out', 'promo.fixed.mp4');
const result = run(['ffmpeg', '-y', '-loglevel', 'error', '-i', file, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-t', String(SECONDS), '-movflags', '+faststart', fixed]);
if (result.status !== 0) {
  rmSync(fixed, { force: true });
  console.error(result.stderr);
  process.exit(1);
}
renameSync(fixed, file);
console.log(`오디오 길이를 ${audio.duration}초에서 ${SECONDS}초로 맞춤`);
