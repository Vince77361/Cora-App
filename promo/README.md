# Cora 홍보 영상 (promo)

가게 사장님 모집용 30초 세로 영상(1080x1920, 30fps)을 Remotion으로 만든다. 설계는 `docs/superpowers/specs/2026-12-07-promo-video-design.md`.
이 문서는 소유자가 할 일만 적는다.

## 렌더

```
cd promo
yarn render        # 결과: promo/out/promo.mp4
yarn studio        # 미리보기
yarn test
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

## 알아 둘 것

- 영상에 `instagram.com/p/[게시 링크]`, `[주소]` 자리표시가 보인다(시연 앱 문구). 끝 화면의 "프로필 링크에서 사전 등록"도 링크가 정해지면 바꾼다.
- `public/recordings/`(시연 앱 녹화), `public/live/`, `public/music.*`, `out/`은 커밋하지 않는다.
