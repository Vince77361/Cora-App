import { Config } from '@remotion/cli/config';

// mp4는 투명도가 필요 없어서 프레임을 jpeg로 캡처하는 편이 렌더가 빠르다.
Config.setVideoImageFormat('jpeg');
// 같은 경로로 다시 렌더할 때마다 덮어쓰기 확인에서 멈추지 않게 한다.
Config.setOverwriteOutput(true);
