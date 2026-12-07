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
```

실사 클립과 음악이 없어도 렌더된다(실사 자리는 모션 대체 컷, 음악은 무음).

## 소유자가 할 일

1. **실사 클립 4개 촬영** — 아래 이름으로 `promo/public/live/`에 넣으면 해당 자리의 모션 컷 대신 들어간다.
   - `hook1.mp4`: 영수증 넘기는 손
   - `hook2.mp4`: 한숨
   - `hook3.mp4`: 빈 전단지
   - `shoot1.mp4`: 음식 찍는 손
   - 촬영 안내: 흰 종이·책상 위, 위에서 수직으로, 세로, 1초 남짓. 얼굴은 나오지 않게 한다.
2. **음악** — 저작권 걱정 없는 곡을 `promo/public/music.mp3`로 넣는다. 컷 전환은 120BPM(0.5초 단위)에 맞춰져 있다. 곡이 다르면 BPM을 알려 준다.
3. **시연 앱 사진 출처 확인** — `/applicants`, `/reels`, `/result`에 나오는 `app/assets/images/demo_*.jpg`는 출처 기록이 없다.
   **시연 앱 사진 출처 확인 전에는 렌더본을 공개하지 않는다.** 확인이 안 되면 그 컷의 사진이 작게 보이게 구도를 바꾸거나, 촬영 때 찍은 음식 사진으로 바꾼다.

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
