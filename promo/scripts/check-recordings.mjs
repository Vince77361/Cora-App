// 녹화 목록(src/recordings.ts의 RECORDINGS)에 있는 파일이 public/recordings/에 다 있는지 확인한다.
// .mjs는 .ts를 바로 import할 수 없어서 파일 이름 9개를 여기 한 곳에 적어 둔다.
// 이 목록과 recordings.ts가 어긋나면 recordings.test.ts가 잡는다.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILES = [
  'naverSearch',
  'storePage',
  'budget',
  'applicants',
  'pay',
  'storeCollab',
  'reels',
  'result',
  'metrics',
].map((id) => `recordings/${id}.mp4`);

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const missing = FILES.filter((f) => !existsSync(join(publicDir, f)));

console.log(`${FILES.length - missing.length}/${FILES.length} recordings present`);
if (missing.length > 0) {
  for (const f of missing) console.error(`missing: ${f}`);
  process.exit(1);
}
