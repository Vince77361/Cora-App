# Cora 홍보 영상 (promo)

가게 사장님 모집용 30초 세로 영상(1080x1920, 30fps)을 Remotion으로 만든다. 설계는 `docs/superpowers/specs/2026-12-07-promo-video-design.md`.
이 문서는 소유자가 할 일만 적는다.

## 렌더

```
cd promo
yarn render        # 결과: promo/out/promo.mp4
yarn studio        # 미리보기
yarn test
yarn typecheck     # 타입 검사
yarn music         # 배경음 다시 만들기(아래 '음악')
```

실사 클립이 없어도 렌더된다(실사 자리는 모션 대체 컷). 음악 파일이 없으면 렌더 직전에 기본 곡을 만들어 넣는다.

## 소유자가 할 일

1. **실사 클립 4개 촬영** — 아래 이름으로 `promo/public/live/`에 넣으면 해당 자리의 모션 컷 대신 들어간다.
   - `hook1.mp4`: 영수증 넘기는 손
   - `hook2.mp4`: 한숨
   - `hook3.mp4`: 빈 전단지
   - `shoot1.mp4`: 음식 찍는 손
   - 촬영 안내: 흰 종이·책상 위, 위에서 수직으로, 세로, 1초 남짓. 얼굴은 나오지 않게 한다.
2. **음악(선택)** — 렌더하면 기본 곡이 자동으로 만들어지므로 안 해도 된다. 다른 곡을 쓰려면 `promo/public/music.mp3`로 넣는다. 컷 전환은 120BPM(0.5초 단위)에 맞춰져 있으니 120BPM 곡을 권장한다. 곡이 다르면 BPM을 알려 준다.
3. **시연 앱 사진 출처 확인** — `/applicants`, `/reels`, `/result`에 나오는 `app/assets/images/demo_*.jpg`는 출처 기록이 없다.
   **시연 앱 사진 출처 확인 전에는 렌더본을 공개하지 않는다.** 확인이 안 되면 그 컷의 사진이 작게 보이게 구도를 바꾸거나, 촬영 때 찍은 음식 사진으로 바꾼다.

## 음악

- 기본 곡은 `yarn music`이 코드(`scripts/music/`)로 합성한 원곡이라 저작권 문제가 없다. 120BPM, C 장조(C-G-Am-F), 30초이고, 컷이 바뀌는 박마다 킥·스냅·화음이 세게 친다. 훅(0~3초)은 성기게 시작해 3초부터 열리고, 끝 화면(27초~)은 마지막 화음이 울리다 사라진다. 같은 코드면 늘 같은 소리가 나온다.
- `yarn render`·`yarn studio` 직전에 `public/music.mp3`가 없으면 자동으로 만든다. 이미 있으면 건드리지 않는다.
- 다른 곡을 쓰려면 `public/music.mp3`로 넣는다. 인식하는 파일은 `public/music.mp3` 하나뿐이다. `.wav`·`.m4a` 등을 넣으면 무시되고 기본 곡이 쓰이므로 mp3로 먼저 바꾼다. 소유자가 넣은 곡은 생성기가 덮어쓰지 않는다(`yarn music`도 거부하고, 덮어쓰려면 `yarn music --force`).
- 곡의 크기는 렌더 결과가 -14 LUFS 안팎이 되게 맞춰 있다. 다른 곡은 크기를 직접 맞춘다. 음악은 첫 프레임만 반 크기로, 끝 화면 마지막 1.5초는 0까지 줄어든다(`src/Promo.tsx`의 `musicVolume`).
- 렌더 뒤(`postrender`) 오디오 길이를 영상과 같은 30.000초로 맞춘다. AAC 프레임 때문에 30.016초가 되는 것을 오디오만 다시 인코딩해 고친다.

## 처음 준비와 녹화 다시 만들기

처음 한 번(새로 설치한 머신): `cd promo && yarn install && yarn ensure-browser` (렌더용 브라우저를 받는다).

녹화본(`public/recordings/*.mp4`, 9개)은 git에 없다. 있는지는 `node scripts/check-recordings.mjs`로 확인한다.
없거나 시연 앱 화면이 바뀌어 다시 찍어야 하면 이렇게 한다(구체 목록은 `src/recordings.ts`).

- 시뮬레이터는 iPhone 15 Pro(`A45ED678`) 한 대만, 라이트 모드로 쓴다.
- 시계가 컷마다 달라 보이지 않게 먼저 고정한다: `xcrun simctl status_bar A45ED678 override --time 9:41`
- 시연 앱은 설정 파일 없이 띄운다: `cd app && flutter run -t lib/main_demo.dart -d A45ED678`
- 화면으로 가는 딥링크: `xcrun simctl openurl A45ED678 cora:///<경로>` (예: `cora:///budget`). 같은 경로를 다시 열면 상태가 안 바뀌므로 `cora:///login`을 한 번 거친다.
- 금지 화면(`/store-a-i`, `/ai-order`, `/escrow`)과 허브·메뉴 화면은 열지도 찍지도 않는다.
- 녹화: `xcrun simctl io A45ED678 recordVideo --codec=h264 --force /tmp/<id>.mp4` (끝낼 때 Ctrl+C)
- 30fps 고정 프레임으로 변환해 `public/recordings/<id>.mp4`로 둔다. simctl은 화면이 멈추면 프레임을 거의 안 남겨 영상 도구가 끝을 못 찾기 때문이다.
  `cd promo && npx remotion ffmpeg -i /tmp/<id>.mp4 -r 30 -fps_mode cfr -c:v libx264 -crf 16 public/recordings/<id>.mp4`
- 길이가 바뀌면 `src/recordings.ts`의 `durationSec`·컷 구간(`CUT_SEGMENTS`)을 고치고 `yarn test`로 숨김 띠·구간 검사를 다시 돌린다.

## 알아 둘 것

- 영상에 `instagram.com/p/[게시 링크]`, `[주소]` 자리표시가 보인다(시연 앱 문구). 끝 화면의 "프로필 링크에서 사전 등록"도 링크가 정해지면 바꾼다.
- `public/recordings/`(시연 앱 녹화), `public/live/`, `public/music.*`, `out/`은 커밋하지 않는다.
