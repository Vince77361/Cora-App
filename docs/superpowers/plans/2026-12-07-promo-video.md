# 가게 사장님 모집 30초 홍보 영상 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 9:16 세로 30초 영상(`promo/out/promo.mp4`)을 코드로 만든다. 시연 앱 녹화 + 모션 + 자막이 뼈대이고, 실사 클립·음악은 파일을 넣으면 들어가고 없으면 대체 컷·무음으로 렌더된다.

**Architecture:** 레포 최상위 `promo/`의 독립 Remotion 프로젝트. 시간표(비트·컷·자막)는 순수 데이터 모듈 하나(`src/timeline.ts`)에 두고 단위 테스트로 고정한다. 화면 조각(휴대폰 틀, 자막, 카운트, 로고, 실사 자리)은 각자 파일 하나이고, `Promo.tsx`가 시간표를 읽어 조립한다.

**Tech Stack:** Remotion(설치 시점 최신 안정판, `package.json`에 정확한 버전 고정), React, TypeScript, Vitest, yarn 1, Xcode `simctl`(녹화).

**Spec:** `docs/superpowers/specs/2026-12-07-promo-video-design.md`

## Global Constraints

- 출력: 1080×1920, 30fps, 900프레임(30.0초). 비트 10개 × 90프레임. 컷은 약 1초(30프레임), 비트마다 2~3개.
- 자막 문구(정확히 이대로):
  - 비트 0: `광고비, 효과 있었나요?`
  - 비트 1: `가게 이름만 검색하면`
  - 비트 2: 없음
  - 비트 3: `얼마까지 쓸지 먼저 정하고`
  - 비트 4: `크리에이터가 먼저 찾아와요`
  - 비트 5: `돈은 Cora가 보관`
  - 비트 6: 없음
  - 비트 7: `광고비는 본 만큼만`
  - 비트 8: `남은 예산은 환불`, 하단 작게 `수수료 별도`
  - 비트 9: 로고 + `지금 사전 등록하세요`, 보조 `프로필 링크에서 사전 등록`(자리표시)
- 자막 하나는 그 비트 90프레임 내내 보인다. 컷이 바뀌어도 자막은 깜빡이지 않는다.
- 배경 흰색 `#FFFFFF`, 글자 `#17181C`, 보조 글자 `#5C6068`, 강조 `#C6FF3D`(`app/lib/core/theme/cora_colors.dart` 라이트). 서체는 NotoSansKR(`app/assets/fonts/`).
- 로고: viewBox 26, 원 두 개 r 6.5(cx 9.5·16.5, cy 13), 선 굵기 3, 왼쪽 `#17181C`, 오른쪽 `#C6FF3D`(나중에 그림). 글자 `cora`, 굵기 900, 자간 -0.05em(`app/lib/core/ui/cora_logo.dart`).
- 앱 화면 녹화는 iPhone 15 Pro 시뮬레이터 `A45ED678`, 라이트 모드, 시연 앱(`app/lib/main_demo.dart`)에서만 한다. 시연 앱은 `config/demo.json` 없이 돌린다(실제 네이버 검색 끔). `app/config/*.json`, `api/.env`를 읽지 않는다.
- 영상에 절대 나오면 안 되는 것: `/store-a-i`(A4), `/ai-order`(F5), `/escrow`(A7) 화면 전체. A3의 "AI로 직접 제작" 버튼, G1의 "영상 받기" 버튼, A8의 `[수수료]` 자리표시, F4의 "지급 방식(직접 지급 기록 또는 Cora 보관)은 아직 정하는 중이에요." 문장.
- 빼는 방법은 확대·구도·휴대폰이 화면 밖으로 잘리게 하는 것뿐이다. 가림판, 앱 화면 위에 다른 글자·숫자를 덧그리는 것은 하지 않는다. 예외는 비트 7의 카운트(0 → 화면 값 `12,500회`에서 정확히 멈춤)다.
- 앱 코드(`app/`)와 서버(`api/`)는 고치지 않는다.
- 커밋: 코드·설정·README만. 녹화본·실사 클립·음악·폰트 사본·렌더 결과는 `.gitignore`. 커밋 메시지는 한국어 conventional commit, `main`에 바로.
- 전화번호가 보이면 `010-0000-XXXX`만.

## Review Focus

1. 금지 요소가 컷 경계나 카메라 움직임 중간 프레임에 잠깐 보이는 것 → 모든 컷의 처음·가운데·끝 프레임 스틸을 뽑아 확인한다(Task 4 Step 5). 녹화 목록이 금지 경로를 가리키지 않는지는 테스트로 막는다(Task 2).
2. 실사 클립·음악 파일이 하나도 없을 때 렌더가 실패하는 것 → `public/`이 비어도 렌더가 끝나야 한다(Task 3 `resolveClip` 테스트, Task 4 Step 4).
3. 자막이 릴스 화면의 버튼·캡션 영역에 가리는 것 → 자막 상자가 안전 영역(위 250px, 아래 420px, 좌우 60px 제외) 안에 있는지 테스트한다(Task 3).
4. 카운트가 `12,500회`가 아닌 값(12,499, 쉼표 없음)에서 멈추는 것 → 마지막 프레임 값 테스트(Task 3).
5. 녹화 해상도·비율이 달라 화면이 늘어나는 것 → 휴대폰 틀 안 영상은 비율을 지킨다(`objectFit: 'cover'`, 녹화는 같은 시뮬레이터 한 대). Task 4 스틸 확인에 포함.

---

### Task 0: 소유자 확인 — Remotion 설치

설계 6장: Remotion은 npm 패키지를 새로 들이므로 시작 전에 확인받는다.

- [x] **Step 1:** 소유자에게 묻는다: "`promo/`에 Remotion·React·Vitest를 설치합니다(node_modules 약 300~500MB, Remotion이 렌더용 Chrome Headless Shell을 내려받습니다). 진행할까요?" 답을 받기 전에는 Task 1로 가지 않는다(1분 무응답 진행 금지 대상은 아니지만, 디스크를 쓰는 도구라 답을 기다린다).
- [x] **Step 2:** Remotion 사용 조건(개인·직원 3명 이하 무료)을 함께 알린다. 진행 기록 `.superpowers/sdd/2026-12-07-promo-video/progress.md`에 답을 적는다.

### Task 1: 프로젝트 뼈대와 시간표

**Files:**
- Create: `promo/package.json`, `promo/tsconfig.json`, `promo/remotion.config.ts`, `promo/vitest.config.ts`
- Create: `promo/src/index.ts`(registerRoot), `promo/src/Root.tsx`(Composition 등록)
- Create: `promo/src/timeline.ts`
- Create: `promo/scripts/copy-fonts.mjs`
- Test: `promo/src/timeline.test.ts`
- Modify: `.gitignore`(promo 줄 추가)

**Interfaces:**
- Produces:
  - `FPS = 30`, `WIDTH = 1080`, `HEIGHT = 1920`, `BEAT_FRAMES = 90`, `TOTAL_FRAMES = 900`
  - `type CutSource = { kind: 'app'; recording: RecordingId } | { kind: 'live'; slot: LiveSlotId } | { kind: 'motion'; name: string }`
  - `type Cut = { from: number; duration: number; source: CutSource }` (`from`은 비트 안 상대 프레임)
  - `type Beat = { index: number; subtitle: string | null; footnote?: string; cuts: Cut[] }`
  - `BEATS: Beat[]` (10개), `beatStart(index: number): number`
  - `type RecordingId = 'naverSearch' | 'storePage' | 'budget' | 'applicants' | 'pay' | 'storeCollab' | 'reels' | 'result' | 'metrics'`
  - `type LiveSlotId = 'hook1' | 'hook2' | 'hook3' | 'shoot1'`
  - `yarn studio`, `yarn render`(→ `out/promo.mp4`), `yarn test`. `prestudio`·`prerender`가 `copy-fonts.mjs`를 돌려 `app/assets/fonts/NotoSansKR-{Bold,Black}.otf`와 `OFL.txt`를 `promo/public/fonts/`로 복사한다.

- [x] **Step 1: 실패하는 테스트 작성** — `promo/src/timeline.test.ts`

```ts
it('has ten beats of ninety frames that fill thirty seconds', () => {
  expect(BEATS).toHaveLength(10);
  expect(BEATS.map((b) => b.index)).toEqual([0,1,2,3,4,5,6,7,8,9]);
  expect(beatStart(9) + BEAT_FRAMES).toBe(TOTAL_FRAMES);
});
it('fills every beat with two or three cuts that tile it without gaps', () => {
  for (const b of BEATS) {
    expect(b.cuts.length).toBeGreaterThanOrEqual(b.index === 9 ? 1 : 2);
    expect(b.cuts.length).toBeLessThanOrEqual(3);
    let at = 0;
    for (const c of b.cuts) { expect(c.from).toBe(at); at += c.duration; }
    expect(at).toBe(BEAT_FRAMES);
  }
});
it('uses the exact subtitle copy from the spec', () => {
  expect(BEATS.map((b) => b.subtitle)).toEqual([
    '광고비, 효과 있었나요?', '가게 이름만 검색하면', null, '얼마까지 쓸지 먼저 정하고',
    '크리에이터가 먼저 찾아와요', '돈은 Cora가 보관', null, '광고비는 본 만큼만',
    '남은 예산은 환불', '지금 사전 등록하세요',
  ]);
  expect(BEATS[8].footnote).toBe('수수료 별도');
});
it('maps beats to the screens in the spec', () => {
  const apps = (i: number) => BEATS[i].cuts.flatMap((c) => c.source.kind === 'app' ? [c.source.recording] : []);
  expect(apps(1)).toContain('naverSearch');
  expect(apps(2)).toContain('storePage');
  expect(apps(3)).toContain('budget');
  expect(apps(4)).toContain('applicants');
  expect(apps(5)).toEqual(expect.arrayContaining(['pay', 'storeCollab']));
  expect(apps(6)).toContain('reels');
  expect(apps(7)).toContain('result');
  expect(apps(8)).toContain('metrics');
  expect(BEATS[0].cuts.every((c) => c.source.kind === 'live')).toBe(true);
  expect(BEATS[6].cuts[0].source).toEqual({ kind: 'live', slot: 'shoot1' });
});
```

- [x] **Step 2: 테스트가 실패하는지 확인** — `cd promo && yarn test` → FAIL(`timeline` 모듈 없음).
- [x] **Step 3: 뼈대 설치와 `timeline.ts` 구현.** `yarn add remotion @remotion/cli react react-dom` + `yarn add -D typescript @types/react vitest`, 설치된 버전을 `^` 없이 고정. `Root.tsx`는 `id="Promo"`, 위 상수로 Composition 하나를 등록하고 지금은 흰 화면만 그린다. 비트 9는 `{ kind: 'motion', name: 'end' }` 컷 하나(90프레임). `.gitignore`에 `promo/out/`, `promo/public/recordings/`, `promo/public/live/`, `promo/public/music.*`, `promo/public/fonts/` 추가.
- [x] **Step 4: 테스트 통과 확인** — `cd promo && yarn test` → 4 passed. `npx remotion still Promo out/check.png --frame=0` → 1080×1920 흰 PNG가 생긴다.
- [x] **Step 5: 커밋** — `chore: 홍보 영상 Remotion 프로젝트와 시간표 추가`

### Task 2: 시연 앱 화면 녹화와 녹화 목록

**Files:**
- Create: `promo/src/recordings.ts`
- Create: `promo/scripts/check-recordings.mjs`(목록의 파일이 `public/recordings/`에 다 있는지)
- Test: `promo/src/recordings.test.ts`

**Interfaces:**
- Consumes: `RecordingId`(Task 1)
- Produces:
  - `type Recording = { id: RecordingId; route: string; file: string; focus: { x: number; y: number; scale: number } }` — `focus`는 녹화 화면에서 확대해 보여 줄 중심(0~1 비율)과 배율. 금지 요소가 틀 밖으로 나가게 정한다.
  - `RECORDINGS: Record<RecordingId, Recording>`
  - `type Segment = { recording: RecordingId; startSec: number }` — 각 앱 컷이 녹화본의 어디서 시작하는지. `Cut.source`의 `app` 갈래에 `startSec`를 더하지 말고 `CUT_SEGMENTS: Record<string, Segment>`(키 `"<비트>-<컷>"`)로 둔다.

- [x] **Step 1: 실패하는 테스트 작성** — `promo/src/recordings.test.ts`

```ts
const BANNED_ROUTES = ['/store-a-i', '/ai-order', '/escrow'];
it('never records a banned screen', () => {
  for (const r of Object.values(RECORDINGS)) expect(BANNED_ROUTES).not.toContain(r.route);
});
it('records each screen from the demo routes in the spec', () => {
  expect(RECORDINGS.naverSearch.route).toBe('/naver-search');
  expect(RECORDINGS.storePage.route).toBe('/store-page');
  expect(RECORDINGS.budget.route).toBe('/budget');
  expect(RECORDINGS.applicants.route).toBe('/applicants');
  expect(RECORDINGS.pay.route).toBe('/pay');
  expect(RECORDINGS.storeCollab.route).toBe('/store-collab');
  expect(RECORDINGS.reels.route).toBe('/reels');
  expect(RECORDINGS.result.route).toBe('/result');
  expect(RECORDINGS.metrics.route).toBe('/metrics');
});
it('gives every app cut in the timeline a segment', () => {
  BEATS.forEach((b) => b.cuts.forEach((c, i) => {
    if (c.source.kind === 'app') expect(CUT_SEGMENTS[`${b.index}-${i}`]?.recording).toBe(c.source.recording);
  }));
});
```

- [x] **Step 2: 테스트가 실패하는지 확인** — `yarn test` → FAIL.
- [x] **Step 3: 녹화.** `xcrun simctl ui A45ED678 appearance light` → `cd app && flutter run -t lib/main_demo.dart -d A45ED678` → 화면마다 `xcrun simctl io A45ED678 recordVideo --codec=h264 --force ../promo/public/recordings/<id>.mp4`로 녹화한다. 화면별로 컷 설명(설계 4장)의 동작을 한다: 검색창 타이핑과 결과 고르기, 가게 페이지 위쪽 스크롤, 예산 조절, 추천 카드 넘기기, 결제 버튼, 보관 상자, 릴스 넘기기, 결과 화면, 조회 자료 화면.
- [x] **Step 4: `recordings.ts` 채우기.** 녹화를 보고 `focus`와 `CUT_SEGMENTS`를 정한다. A3는 "AI로 직접 제작" 버튼이 틀 밖으로, G1은 "영상 받기"가 틀 밖으로, A8은 `[수수료]` 줄이 틀 밖으로, F4는 "지급 방식…" 문장이 틀 밖으로 나가게 한다.
- [x] **Step 5: 확인** — `yarn test` → passed. `node scripts/check-recordings.mjs` → `9/9 recordings present`.
- [x] **Step 6: 커밋** — `feat: 홍보 영상 시연 앱 녹화 목록 추가` (녹화 파일은 커밋되지 않는다)

### Task 3: 화면 조각

**Files:**
- Create: `promo/src/parts/PhoneFrame.tsx`, `Subtitle.tsx`, `CountUp.tsx`, `CoraLogo.tsx`, `LiveSlot.tsx`, `EndCard.tsx`
- Create: `promo/src/parts/layout.ts`, `promo/src/parts/countUp.ts`, `promo/src/parts/clips.ts`
- Test: `promo/src/parts/parts.test.ts`

**Interfaces:**
- Consumes: 상수·타입(Task 1), `Recording`(Task 2)
- Produces:
  - `SAFE = { top: 250, bottom: 420, side: 60 }`, `subtitleBox(): { x: number; y: number; width: number; height: number }`
  - `countUpValue(frame: number, duration: number, target: number): number` — 0에서 시작, 단조 증가, 정수, `frame >= duration - 1`이면 정확히 `target`
  - `formatViews(n: number): string` → `'12,500회'`
  - `resolveClip(slot: LiveSlotId, available: readonly string[]): string | null` — `live/<slot>.mp4`가 `available`(Remotion `getStaticFiles()`의 이름 목록)에 있으면 그 경로, 없으면 `null`
  - `<PhoneFrame recording={Recording} startSec={number} />` — 흰 배경 위 휴대폰 틀, 안의 녹화는 `focus` 기준 확대, 비율 유지
  - `<Subtitle text footnote? />`, `<LiveSlot slot fallback={ReactNode} />`, `<CountUp target={12500} />`, `<EndCard />`(로고 + `지금 사전 등록하세요` + `프로필 링크에서 사전 등록`, 움직임 없음)

- [x] **Step 1: 실패하는 테스트 작성** — `promo/src/parts/parts.test.ts`

```ts
it('keeps the subtitle inside the reels safe area', () => {
  const b = subtitleBox();
  expect(b.x).toBeGreaterThanOrEqual(SAFE.side);
  expect(b.x + b.width).toBeLessThanOrEqual(WIDTH - SAFE.side);
  expect(b.y).toBeGreaterThanOrEqual(SAFE.top);
  expect(b.y + b.height).toBeLessThanOrEqual(HEIGHT - SAFE.bottom);
});
it('counts up from zero and stops exactly on the on-screen value', () => {
  const vals = Array.from({ length: 60 }, (_, f) => countUpValue(f, 60, 12500));
  expect(vals[0]).toBe(0);
  expect(vals.at(-1)).toBe(12500);
  vals.forEach((v, i) => { expect(Number.isInteger(v)).toBe(true); if (i) expect(v).toBeGreaterThanOrEqual(vals[i - 1]); });
  expect(countUpValue(200, 60, 12500)).toBe(12500);
  expect(formatViews(12500)).toBe('12,500회');
});
it('falls back when a live clip file is missing', () => {
  expect(resolveClip('hook1', [])).toBeNull();
  expect(resolveClip('hook1', ['live/hook1.mp4'])).toBe('live/hook1.mp4');
  expect(resolveClip('shoot1', ['live/hook1.mp4'])).toBeNull();
});
```

- [x] **Step 2: 실패 확인** — `yarn test` → FAIL.
- [x] **Step 3: 구현.** 순수 함수 셋은 `layout.ts`·`countUp.ts`·`clips.ts`에. `countUpValue`는 ease-out 곡선을 `Math.floor`하고 마지막 프레임에서 `target`으로 고정. 컴포넌트의 서체는 `public/fonts/`의 NotoSansKR(`@font-face`, `staticFile`), 색은 Global Constraints 값만. 컷 안 움직임(살짝 회전·확대·이동으로 "위에서 내려다본" 느낌)은 구현자가 정한다.
- [x] **Step 4: 통과 확인** — `yarn test` → 전부 passed.
- [x] **Step 5: 커밋** — `feat: 홍보 영상 화면 조각(휴대폰 틀·자막·카운트·로고) 추가`

### Task 4: 조립·음악·렌더·확인

**Files:**
- Create: `promo/src/Promo.tsx`, `promo/src/fallbacks.tsx`(실사 자리 4개의 모션 대체 컷)
- Create: `promo/README.md`
- Modify: `promo/src/Root.tsx`(흰 화면 → `Promo`)
- Test: `promo/src/Promo.test.ts`

**Interfaces:**
- Consumes: `BEATS`, `beatStart`(Task 1), `RECORDINGS`, `CUT_SEGMENTS`(Task 2), 모든 조각(Task 3)
- Produces: `yarn render` → `promo/out/promo.mp4`

- [x] **Step 1: 실패하는 테스트 작성** — `promo/src/Promo.test.ts`

```ts
it('has a fallback for every live slot used in the timeline', () => {
  const slots = BEATS.flatMap((b) => b.cuts.flatMap((c) => c.source.kind === 'live' ? [c.source.slot] : []));
  for (const s of new Set(slots)) expect(FALLBACKS[s]).toBeDefined();
});
it('plays music only when a music file is present', () => {
  expect(musicFile([])).toBeNull();
  expect(musicFile(['music.mp3'])).toBe('music.mp3');
});
```

(`FALLBACKS: Record<LiveSlotId, () => JSX.Element>`는 `fallbacks.tsx`, `musicFile(available: readonly string[]): string | null`은 `Promo.tsx`에서 export)

- [x] **Step 2: 실패 확인** — `yarn test` → FAIL.
- [x] **Step 3: 구현.** `Promo`는 비트마다 `<Sequence from={beatStart(i)} durationInFrames={90}>`, 그 안에서 컷마다 `<Sequence>`로 `PhoneFrame`/`LiveSlot`/모션을 그리고, 자막은 컷 바깥(비트 단위)에 한 번만 그린다. 비트 7은 `CountUp`이 `result` 녹화 위에서 돈다. 음악은 `public/music.mp3`가 있으면 `<Audio>`, 없으면 무음. 컷 경계는 120BPM 기준 15프레임 배수에 맞춘다(Task 1 시간표가 이미 30프레임 단위면 그대로).
- [x] **Step 4: 렌더 확인** — 먼저 `public/live/`와 `public/music.*`가 없는 상태에서 `yarn render` → 성공. `npx remotion ffprobe out/promo.mp4` → `1080x1920`, `30 fps`, duration `00:00:30.00`.
- [x] **Step 5: 프레임 확인 (Review Focus 1·5).** 모든 컷의 처음·가운데·끝 프레임을 `npx remotion still`로 `out/stills/`에 뽑아 직접 본다. 금지 요소(Global Constraints 목록)가 한 장에도 없고, 휴대폰 화면이 늘어나 보이지 않고, 자막이 잘리지 않아야 한다. 한 장이라도 걸리면 Task 2의 `focus`를 고친다. 확인 결과를 진행 기록에 적는다.
- [x] **Step 6: README 작성.** 소유자가 할 일만: 실사 클립 파일 이름(`public/live/hook1.mp4` 영수증 넘기는 손, `hook2.mp4` 한숨, `hook3.mp4` 빈 전단지, `shoot1.mp4` 음식 찍는 손), 촬영 안내(흰 종이·책상, 위에서 수직, 세로, 1초 남짓, 얼굴 안 나오게), 음악(`public/music.mp3`, 저작권 걱정 없는 곡), 렌더 명령, "시연 앱 사진 출처 확인 전에는 렌더본을 공개하지 않는다"(설계 6장).
- [x] **Step 7: 커밋** — `feat: 홍보 영상 30초 조립과 렌더`
- [ ] **Step 8: 소유자에게 보여 주기.** `out/promo.mp4`를 보내고(실사·음악 없는 판), 남은 일 셋(실사 촬영, 음악, 사진 출처 확인)을 알린다.
