// 앱이 쓰는 Noto Sans KR을 영상 프로젝트로 복사한다.
// 폰트 원본을 두 벌 커밋하지 않으려고, 실행 직전에 앱 에셋에서 가져온다(public/fonts는 git 무시).
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, '..', '..', 'app', 'assets', 'fonts');
const target = join(here, '..', 'public', 'fonts');

mkdirSync(target, { recursive: true });
for (const name of ['NotoSansKR-Bold.otf', 'NotoSansKR-Black.otf', 'OFL.txt']) {
  copyFileSync(join(source, name), join(target, name));
}
console.log(`폰트 복사 완료: ${target}`);
