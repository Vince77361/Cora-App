import path from 'node:path';
import { Config } from '@remotion/cli/config';

// mp4는 투명도가 필요 없어서 프레임을 jpeg로 캡처하는 편이 렌더가 빠르다.
Config.setVideoImageFormat('jpeg');
// 같은 경로로 다시 렌더할 때마다 덮어쓰기 확인에서 멈추지 않게 한다.
Config.setOverwriteOutput(true);
// 이 머신에서 Remotion이 Chrome Headless Shell을 직접 띄우면 icudtl.dat를 못 찾아 죽는다.
// 셸을 거쳐 실행하는 래퍼로 우회한다(자세한 이유는 래퍼 파일 주석).
// 설정 파일은 번들되어 eval로 실행돼 __dirname이 CLI 안쪽을 가리킨다.
// Remotion이 이 파일을 실행하는 동안 cwd를 프로젝트 루트(promo/)로 바꿔 주므로 cwd에서 절대 경로를 만든다.
Config.setBrowserExecutable(path.resolve(process.cwd(), 'scripts', 'chrome-headless-shell.sh'));
