# 계정·설정 화면 (E4 설정, E6 프로필 수정, E8 고객센터) Implementation Plan

> **상태: 소유자 승인 (2026-11-11), 2026-12-02 개정.** 설계 `specs/2026-11-11-account-notify-settings-design.md` 9장의 추천안이 모두 2026-11-11 소유자 결정이다. 2026-12-02에 광고주 통합(11/26), 11/19·11/23·11/30 개정, 서버 묶음 경로, 입찰(12/1), 7번(포트폴리오) 미실행에 맞게 고쳤다. 고친 곳과 근거는 아래 "개정 기록"과 설계 12장에 있다.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 크리에이터와 광고주가 설정(E4)에서 계정·알림·정산·보관함·도움으로 가고, 크리에이터가 프로필 수정(E6)에서 활동명·소개·꼬리표·희망 제작비·가능한 시작일을 고치고, 누구나 고객센터(E8)에서 자주 묻는 질문·약관·문의를 쓴다.

**Architecture:** 서버는 크리에이터 프로필의 부분 수정(`PATCH /creators/me`), 자유 꼬리표와 가능한 시작일 열, 카드·공개 프로필이 함께 쓰는 꼬리표 함수(`core/common/creator-tags.ts`), 설정 화면 값을 모은 `GET /me/settings`(새 `accounts/settings` 모듈)를 더한다. 나머지 값은 이미 있는 모듈이 export한 서비스에서 읽는다. 휴대폰 번호는 서버를 거치지 않고 앱의 로그인 정보(`AuthRepository`)에서 읽고 바꾼다. 약관 주소와 운영자 이메일은 앱 설정값(`--dart-define`)이다.

**Tech Stack:** 지금 레포 그대로(NestJS·Prisma, Flutter·Riverpod `AsyncNotifier`, `url_launcher`는 이미 있음). 새 패키지 없음.

**Spec:** `docs/superpowers/specs/2026-11-11-account-notify-settings-design.md` (2장 E4·E6·E8, 6장, 9장 6·8번, 12장 2026-12-02 개정) · 우선 규칙: `docs/superpowers/specs/2026-11-11-collaboration-common-model.md` (4, 14, 20장) · 광고주 통합: `docs/superpowers/specs/2026-11-26-advertiser-merge-design.md` · 캔버스 사본: `.superpowers/sdd/2026-11-11-account-settings/canvas/project/{NSettings,DarkNSettings,NEditProfile,DarkNEditProfile,NHelp,DarkNHelp}.dc.html` (원본 https://claude.ai/artifact/VLvHYafMkwqziRViALPicw 버전 1796188263-a9b8)

## 개정 기록 (2026-12-02)

| # | 바꾼 곳 | 전 | 후 | 근거 |
|---|---|---|---|---|
| R1 | 선행 조건 | 공통 기반, 2~7번 계획이 끝나 있어야 함 | 7번은 하지 않았다. 7번에 기대던 것을 지금 있는 것으로 바꿈(R2~R5) | 조율 세션 지시(12/2), CLAUDE.md 계획 순서 |
| R2 | 크리에이터의 E4 입구 | 7번 B2 프로필 화면의 톱니 | 프로필 탭의 `ProfileMenuPage`(`app/lib/features/keep/presentation/pages/profile_menu_page.dart`)에 `설정` 줄. E4의 뒤로는 이 화면 | B2·톱니가 없다(앱 조사: 톱니 아이콘 없음). `creator_bottom_nav.dart` 주석 "내 프로필 화면은 계정·설정 계획이 만든다"는 이번에도 하지 않는다(11/23 후속 6.3 B안을 고르지 않았다) |
| R3 | 소개 글 | 7번의 `bio`와 `PUT /creators/me/bio` | 이미 있는 `creator_profiles.bio`와 `normalizeBio`(`api/src/accounts/creators/creator-text-rules.ts`) | 11/25 탐색·프로필 Ruling 9가 먼저 만들었다. `PUT /creators/me/bio`는 없다 |
| R4 | 꼬리표를 함께 쓰는 곳 | 4번 발견 카드 `CreatorCardModel.tags`, 7번 B5 `portfolio-rules.ts`의 `profileTags` | 광고주 카드 `toStoreCreatorCard`(`api/src/matching/recommendations/card-models.ts`), 미리 보기 카드 `toPreviewCard`(`recommendations.service.ts`), 공개 프로필 `CardDetailsService.getCreatorProfile`(`card-details.service.ts`). 함수는 `matching/recommendations/card-text.ts`의 `principleTags`에서 `core/common/creator-tags.ts`로 옮긴다 | 브랜드 발견 카드는 광고주 통합 M12로 없어졌고 7번 B5 대신 11/25 공개 프로필(`GET /creators/:id/profile`)이 있다. `accounts/creators`가 `matching`의 내부 파일을 import하지 않게 core로 옮긴다(CLAUDE.md) |
| R5 | 희망 제작비 저장 | 4번 `PrinciplesService.updateFeeBand` | 같은 함수가 이미 있다(`api/src/accounts/principles/principles.service.ts:45`, 주석 "E6"). 원칙이 없으면 404를 내므로 `PATCH`가 먼저 원칙을 찾고 409로 바꾼다 | API 조사 |
| R6 | 역할 | 사장님·브랜드·크리에이터 | 광고주(`STORE`)·크리에이터. 화면 이름 `광고주`, 카드 부제 `광고주` | 광고주 통합 M1, CLAUDE.md |
| R7 | 광고주 E4 | 카드 부제 `가게 사장님`, 역할 이름 `가게 사장님` | `광고주`. 카드 = 가게 이름·가게 대표 사진(`coverPhotoPath`), 누르면 A3 `/store/page`. 입구는 `StoreMePage`의 `설정`(지금 `/store/coming-soon/설정`) | 광고주 통합 M1, 공통 모델 14장 "내 가게 → 설정" |
| R8 | 크리에이터 보관함 줄 | `다시 만나고 싶은 브랜드`(캔버스) | `다시 만나고 싶은 광고주` | 11/30 후속 개정 6장(이미 문서에 반영됨) |
| R9 | 서버 경로 | `api/src/creators/`, `api/src/settings/` | `api/src/accounts/creators/`, 새 `api/src/accounts/settings/` | 11/30 묶음 정리, CLAUDE.md |
| R10 | 알림 켜진 수 | `NotificationsService`의 설정 조회 | `NotificationsService.enabledSwitchCount(userId)`를 더한다. `NotificationSettingsService`는 일부러 export하지 않는다(`notifications.module.ts` 주석) | API 조사 |
| R11 | 휴대폰 번호 | `AuthRepository`의 Supabase 번호 변경 | 실제 로그인 어댑터가 아직 없다(`main.dart` 9번 몫). `SignInAdapter`에 번호 읽기·바꾸기 메서드를 더하고 가짜만 만든다. 가짜는 바꾼 번호를 앱이 켜져 있는 동안만 기억하고 개발 계정 이메일은 바꾸지 않는다. 실제 구현은 9번의 실제 어댑터 | 앱 조사, 조율 세션 질문 2(추천 A) |
| R12 | E2 바꾸기 모드의 길 | E2 화면 재사용 | 로그인 상태에서는 `/login/verify`에 갈 수 없다(라우터 redirect). 새 길 `/settings/phone`이 같은 `PhoneVerifyPage`를 `mode: changePhone`으로 연다 | 앱 조사 |
| R13 | `/help` 로그인 전 열기 | 로그인 전에도 열 수 있게 | 로그인한 뒤에만. E1의 약관 두 링크는 E8이 아니라 약관 문서를 바로 연다(설계 2장 E8) | 로그인 전에 `/help`로 가는 길이 없다 |
| R14 | 약관 열기 | 앱 안 브라우저 | `InAppBrowser`는 블로그 주소만 연다(`allowedBlogUrl`). `LEGAL_URL`과 origin이 같은 주소도 열게 넓힌다 | 앱 조사 |
| R15 | 메일 열기 | 3번 Task 12의 `mailto` | `collaboration/presentation/mail_launcher.dart`를 `core/browser/mail_launcher.dart`로 옮겨 A7과 E8이 함께 쓴다 | 다른 기능의 내부 파일을 import하지 않는다 |
| R16 | 토큰 | `iconMuted`, 사진 자리 `#D9DCE6`, 사진 바꾸기 버튼 색·그림자를 새로 더함 | 이미 있다: `iconMuted`, `avatarPlaceholder`, `avatarEditButton`, `avatarEditShadow`, `CoraShadows.avatarEdit`, `subtleAction`, `accent`/`onAccent`. E4 다크 줄 높이 같은 모양 값만 새로 둔다 | 앱 조사(`cora_colors.dart:258-262`) |
| R17 | 입찰(12/1) | — | 바꿀 것 없음. 입찰 카드는 꼬리표 대신 `field`를 쓰고(`bid-rules`), E4·E6·E8에 입찰 줄은 없다 | 입찰 설계 B8, API 조사 |
| R18 | SNS 조회수·대표 게시물 | — | E4·E6·E8에 쓰지 않는다. E6에 대표 게시물 칸이 없다(캔버스). 활동 지역·주로 만드는 콘텐츠·블로그·대표 게시물은 기존 프로필 고치기(`/creator/profile/setup?edit=1`)에서 고친다 | 설계 10장 "활동 지역을 고칠 곳"이 11/25에 생김 |
| R19 | 명령 | `yarn prisma migrate dev`, `cd api && yarn test …` | 마이그레이션 적용은 조율 세션(`npx prisma migrate deploy`). `test:e2e`·`test:db`는 조율 세션 허락을 받고 돌린다. 모든 명령 앞에 Node 26 경로 | 조율 세션 지시 |
| R20 | 화면 문구 표시 | 캔버스 밖은 "확인 목록" | 캔버스 밖 새 문구는 끝에 `[제안]`을 달아 진행 기록에 모은다. 시안 초안·승인 없이 기존 모양과 토큰으로 만든다 | 소유자 지시(11/30), 메모리 "Function over design for new screens" |

## Global Constraints

- 모든 명령 앞에 `export PATH=$HOME/.nvm/versions/node/v26.13.1/bin:$PATH`.
- `api/.env`, `app/config/dev.json`을 읽지 않는다. 키 이름은 `*.example`에서 본다.
- 화면은 캔버스 사본(위 Spec 줄)과 라이트·다크 각각 100% 같게 만든다. 설계 6장의 다크 차이(E4 줄 최소 높이 라이트 48·안쪽 4/16, 다크 52·안쪽 6/16)를 그대로 따른다. 캔버스에 없는 상태는 기존 모양과 `core/theme` 토큰으로 만들고 새 문구 끝에 `[제안]`.
- 캔버스 견본 값(민의 옷장 기록, @min.closet, 010-****-2841 등)은 화면 문구가 아니다. 실제 값으로 채운다.
- 휴대폰 번호의 예는 `010-0000-XXXX`만 쓴다(테스트, 수동 확인, 스크린샷). 화면에는 `010-****-{뒤 4자리}`만 보인다.
- 계좌는 `{은행 짧은 이름} ****{뒤 2자리}`만 보인다(서버는 뒤 4자리를 준다, E7의 `wallet_text.dart`와 같은 방식).
- 크리에이터 프로필 고치기는 바뀐 칸만 보낸다(`PATCH`). `PUT /creators/me`(가입·기존 고치기 화면)는 그대로 두고, 새 열(`customTags`, `availableFrom`)을 덮어쓰지 않는다.
- 고정 값: 자유 꼬리표 최대 `3`개, 하나에 `12`자(한글·영문·숫자·`_`), 소개 `100`자(기존 `MAX_BIO_CHARS`), 활동명 `1~20`자.
- 마이그레이션은 더하기만 한다. 직접 SQL에 `public.`을 쓰지 않는다. `prisma migrate dev`는 쓰지 않는다.
- 서버 모듈은 다른 모듈의 내부 파일을 import하지 않는다. Prisma는 repository에서만.
- 원격 DB가 느리다. `$transaction`에는 `{ maxWait: 10_000, timeout: 30_000 }`.
- `main`에 바로 커밋, 한국어 conventional commit, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. 커밋마다 시험이 통과한 상태. push하지 않는다.

## Review Focus

1. **`PUT /creators/me`가 새 열을 지움** → 기존 프로필 고치기 화면에서 저장해도 자유 꼬리표와 가능한 시작일이 그대로다. (Task 2 시험 `keeps custom tags and the available-from date when the full profile is saved again`)
2. **꼬리표 순서가 세 곳에서 다름** → 광고주 카드, 미리 보기 카드, 공개 프로필, E6이 모두 자유 → 분야(“·” 앞) → 얼굴 → 대본 → 솔직후기의 같은 목록이다. (Task 1)
3. **원칙이 없는 크리에이터의 희망 제작비** → 409이고 다른 칸도 저장되지 않는다(원칙을 먼저 확인한 뒤 쓴다). (Task 2 `refuses the fee band before principles exist and saves nothing`)
4. **가짜 번호 바꾸기** → 지금 번호와 같은 번호, 010-0000-XXXX 밖의 번호, 틀린 인증번호에서는 번호가 바뀌지 않는다. (Task 4)
5. **운영 빌드의 빈 값** → `LEGAL_URL`이 비었거나 https가 아니거나 `OPERATOR_EMAIL`이 비면 앱이 시작을 거부한다. 개발 빌드에서 비어 있으면 누를 때 안내만 보인다. (Task 5)

---

## 파일 구조

```text
api/src/core/common/creator-tags.ts            # normalizeTags, principleTags, creatorTags (순수)
api/src/accounts/creators/                     # PATCH /creators/me, 새 열 읽기·쓰기
api/src/accounts/settings/                     # 새 모듈: GET /me/settings
api/src/core/notifications/notifications.service.ts  # enabledSwitchCount 더함

app/lib/core/browser/mail_launcher.dart        # collaboration에서 옮김
app/lib/core/phone/phone_format.dart           # maskPhone
app/lib/features/auth/                         # 번호 읽기·바꾸기, E2 바꾸기 모드
app/lib/features/help/                         # E8, 자주 묻는 질문, 약관 열기
app/lib/features/creator_profile/              # E6 화면을 더함
app/lib/features/settings/                     # E4
```

---

### Task 1: 꼬리표 함수와 새 열 (서버)

**Files:**
- Create: `api/src/core/common/creator-tags.ts`, `api/src/core/common/creator-tags.spec.ts`, `api/prisma/migrations/<YYYYMMDDHHMMSS>_creator_profile_tags_available_from/migration.sql`
- Modify: `api/prisma/schema.prisma`(`CreatorProfile`), `api/src/matching/recommendations/card-text.ts`(`principleTags` 지움), `card-models.ts`, `recommendations.service.ts`(`toPreviewCard`), `card-details.service.ts`, 이 셋이 크리에이터 행을 읽는 repository(`customTags`를 함께 읽음), 기존 꼬리표 기대값이 있는 시험
- Test: `creator-tags.spec.ts`, `api/test/recommendations.e2e-spec.ts`·`api/test/creator-profile.e2e-spec.ts`(공개 프로필) 추가

**Interfaces:**
- Produces:
  - `CreatorProfile`에 `customTags String[] @default([]) @map("custom_tags")`, `availableFrom DateTime? @db.Date @map("available_from")`. 마이그레이션: `ALTER TABLE "creator_profiles" ADD COLUMN "custom_tags" TEXT[] NOT NULL DEFAULT '{}', ADD COLUMN "available_from" DATE;` (새 테이블 없음 → RLS 변경 없음)
  - `normalizeTags(input: string[]): string[]` — 앞의 `#`들과 앞뒤 공백을 떼고, 빈 것과 중복을 빼고(앞의 것을 남김), `^[가-힣A-Za-z0-9_]{1,12}$`가 아니면 `AppError` 400 `꼬리표는 한글, 영문, 숫자, _만 12자까지 쓸 수 있어요.` [제안], 3개를 넘으면 400 `꼬리표는 3개까지 달 수 있어요.` [제안]. 오류 모양은 기존 `AppError` 관례를 따른다.
  - `principleTags(p: { faceOk; scriptOk; honestReview; fields: IndustryCategory[] }): string[]` — 분야 첫째의 `INDUSTRY_LABELS`에서 `·` 앞(없으면 전체) → `!faceOk`면 `얼굴출연없음` → `!scriptOk`면 `대본낭독없음` → `honestReview`면 `솔직후기`.
  - `creatorTags(custom: string[], p: Parameters<typeof principleTags>[0] | null): string[]` = 자유 꼬리표 + 원칙 꼬리표(원칙이 null이면 자유만). 둘이 같은 말이면 한 번만(자유 쪽 자리).
  - 광고주 카드·미리 보기 카드·공개 프로필의 `tags`가 `creatorTags`를 쓴다. 모델 이름과 모양은 그대로.

- [ ] **Step 1: 실패하는 시험 작성**

```ts
// creator-tags.spec.ts
it('strips hashes and spaces and drops duplicates', () => {
  expect(normalizeTags(['#데일리룩', ' 브이로그 ', '데일리룩'])).toEqual(['데일리룩', '브이로그']);
});
it('rejects a fourth tag', () => { expect(() => normalizeTags(['a', 'b', 'c', 'd'])).toThrow(); });
it('rejects a tag longer than 12 characters', () => { expect(() => normalizeTags(['가나다라마바사아자차카타파'])).toThrow(); });
it('rejects symbols other than underscore', () => { expect(() => normalizeTags(['데일리-룩'])).toThrow(); });
it('builds principle tags with the short field name first', () => {
  expect(principleTags({ fields: ['ACCESSORY'], faceOk: false, scriptOk: true, honestReview: true }))
    .toEqual(['액세서리', '얼굴출연없음', '솔직후기']);
});
it('puts custom tags before principle tags', () => {
  expect(creatorTags(['데일리룩'], { fields: ['ACCESSORY'], faceOk: false, scriptOk: true, honestReview: false }))
    .toEqual(['데일리룩', '액세서리', '얼굴출연없음']);
});
it('keeps only custom tags when principles are missing', () => { expect(creatorTags(['데일리룩'], null)).toEqual(['데일리룩']); });
it('does not repeat a custom tag that a principle also makes', () => {
  expect(creatorTags(['솔직후기'], { fields: [], faceOk: true, scriptOk: true, honestReview: true })).toEqual(['솔직후기']);
});
// e2e (추가)
it('shows custom tags before principle tags on store cards', ...);       // recommendations.e2e-spec.ts
it('shows the same tags on the public creator profile', ...);            // creator-profile.e2e-spec.ts
```

- [ ] **Step 2: 실패 확인** — Run: `cd api && yarn test creator-tags` · Expected: FAIL (모듈 없음)
- [ ] **Step 3: 스키마·마이그레이션 파일·순수 함수·세 호출부 구현.** 기존 시험의 꼬리표 기대값(`맛집·카페` 전체 이름, 얼굴 먼저)을 새 순서로 고친다. `npx prisma generate`만 돌린다(적용은 Step 4).
- [ ] **Step 4: 조율 세션에 마이그레이션 적용과 `cora_test` 사용 허락을 받는다.** 받은 뒤: `cd api && yarn lint && npx tsc --noEmit -p tsconfig.json && yarn test && yarn test:e2e && yarn test:db` · Expected: 모두 PASS. 끝나면 `cora_test`를 반납한다.
- [ ] **Step 5: Commit** — `feat: 자유 꼬리표 열과 카드·공개 프로필이 함께 쓰는 꼬리표 함수 추가`

---

### Task 2: 크리에이터 프로필 고치기 `PATCH /creators/me` (서버)

**Files:**
- Modify: `api/src/accounts/creators/{creators.controller.ts,creators.service.ts,creators.repository.ts,creators.module.ts,dto/creator-profile.model.ts}`
- Create: `api/src/accounts/creators/dto/patch-creator-profile.dto.ts`
- Test: `api/test/creator-profile.e2e-spec.ts`(추가), `creators.service.spec.ts`가 있으면 추가

**Interfaces:**
- Consumes: Task 1 `normalizeTags`·`principleTags`, `normalizeBio`, `UploadsService.assertOwnedPath(userId, path, 'CREATOR_PHOTO')`, `PrinciplesService.find(creatorId)`·`updateFeeBand(creatorId, band)`(`CreatorsModule`이 `PrinciplesModule`을 import — `PrinciplesModule`은 `UsersModule`만 import하므로 순환 없음), `Clock`
- Produces:
  - `PATCH /creators/me` 본문(모두 선택): `{ displayName?: string(앞뒤 공백 제거, 1~20); bio?: string | null(normalizeBio, 빈 값은 null); customTags?: string[](normalizeTags); availableFrom?: 'YYYY-MM-DD' | null(오늘(한국 시간) 이후, 오늘 포함; 지난 날은 400 `오늘 이후 날짜를 골라 주세요.` [제안]); photoPath?: string; feeBand?: FeeBand }` → 200 `CreatorProfileModel`. `operationId: patchMyCreatorProfile`. `CREATOR` 역할만(기존 `assertCreator`). 프로필이 없으면 기존 `requireProfile`의 오류.
  - 순서: 검사 → `feeBand`가 있으면 `PrinciplesService.find`, 없으면 409 `협업 원칙을 먼저 정해 주세요.`(아무것도 쓰지 않음) → 프로필 열 갱신(보낸 칸만) → `updateFeeBand`.
  - `CreatorProfileModel`(그리고 `GET /creators/me`)에 `customTags: string[]`, `principleTags: string[]`(원칙이 없으면 빈 목록), `availableFrom: string | null`('YYYY-MM-DD'), `feeBand: FeeBand | null` 추가.
  - `PUT /creators/me`의 저장은 `custom_tags`·`available_from`을 쓰지 않는다.

- [ ] **Step 1: 실패하는 시험 작성** (`creator-profile.e2e-spec.ts`, `FakeClock` 기본 2026-11-11T03:00Z)

```ts
it('patches only the fields that were sent', ...);               // bio만 보냄 → displayName·photo·region 그대로
it('saves custom tags, bio and an available-from date', ...);   // ['#데일리룩'] → customTags ['데일리룩'], availableFrom '2026-11-16'
it('clears the bio and the available-from date with null', ...);
it('rejects an available-from date in the past', ...);          // '2026-11-10' → 400
it('accepts today as the available-from date', ...);            // '2026-11-11' → 200
it('saves the fee band through the principles', ...);           // feeBand 'W300K' → GET /creators/me/principles의 feeBand W300K
it('refuses the fee band before principles exist and saves nothing', ...); // 409, bio도 그대로
it('keeps contentFocus unchanged', ...);
it('keeps custom tags and the available-from date when the full profile is saved again', ...); // PUT 뒤에도 남음
it('rejects a photo path that belongs to someone else', ...);   // 403
it('requires the CREATOR role', ...);                           // STORE → 기존 역할 오류
```

- [ ] **Step 2: 실패 확인** — 조율 세션 허락 뒤 `cd api && yarn test:e2e creator-profile` · Expected: FAIL (404 route)
- [ ] **Step 3: DTO·서비스·repository·모델 구현.** 날짜 비교는 `Clock`의 지금을 한국 시간 날짜로 바꿔 비교한다.
- [ ] **Step 4: 통과 확인** — `cd api && yarn lint && npx tsc --noEmit -p tsconfig.json && yarn test && yarn test:e2e && yarn test:db` · Expected: PASS. `cora_test` 반납.
- [ ] **Step 5: `./scripts/gen-api.sh`, `cd app && flutter analyze`** · Expected: 앱 분석 통과(새 필드만 생김)
- [ ] **Step 6: Commit** — `feat: 크리에이터 프로필 부분 수정 API 추가`

---

### Task 3: 설정 요약 `GET /me/settings` (서버)

**Files:**
- Create: `api/src/accounts/settings/{settings.module.ts,settings.controller.ts,settings.service.ts,dto/settings-summary.model.ts,settings.service.spec.ts}`, `api/test/settings.e2e-spec.ts`
- Modify: `api/src/app.module.ts`(모듈 등록), `api/src/core/notifications/notifications.service.ts`(+ spec)

**Interfaces:**
- Consumes (모두 export된 서비스): `UsersService.getRole`, `CreatorsService.getMine`, `StoresService.getMine`(`MyStoreModel.name`, `coverPhotoUrl`), `InstagramService.getConnection`, `PayoutAccountsService.findMine` + `findBank(code)`(`banks.ts`), `KeepService.countFor(userId)`, 새 `NotificationsService.enabledSwitchCount(userId): Promise<number>`(안에서 `NotificationSettingsService.get` + `enabledCount`)
- Produces:
  - `GET /me/settings` → 200 `SettingsSummaryModel { role: 'STORE' | 'CREATOR'; roleLabel: string; card: { name: string; subtitle: string; photoUrl: string | null }; instagramHandle: string | null; notificationsOn: number; payoutAccount: { bankName: string; accountLast4: string } | null; keepCount: number; keepLabel: string }`. `operationId: getSettingsSummary`. 역할이 없으면 409 `역할을 먼저 골라 주세요.` [제안].
  - 크리에이터: `roleLabel` `크리에이터`, 카드 = 활동명·프로필 사진, 부제 `크리에이터 · @{아이디}`(연결 없으면 `크리에이터`), `bankName`은 `BANKS`의 짧은 이름(`국민`), `keepLabel` `다시 만나고 싶은 광고주`.
  - 광고주: `roleLabel` `광고주`, 카드 = 가게 이름·가게 대표 사진, 부제 `광고주`, `instagramHandle`·`payoutAccount`는 null, `keepLabel` `다시 만나고 싶은 크리에이터`.
  - 휴대폰 번호는 넣지 않는다(앱이 로그인 정보에서 읽는다).

- [ ] **Step 1: 실패하는 시험 작성**

```ts
// settings.e2e-spec.ts
it('summarizes a creator with instagram, account, four switches on and three kept advertisers', ...); // notificationsOn 4, payoutAccount { bankName '국민', accountLast4 '5612' }, keepCount 3
it('summarizes an advertiser without instagram and account rows', ...);   // roleLabel '광고주', subtitle '광고주', keepLabel '다시 만나고 싶은 크리에이터'
it('falls back to the role name when instagram is not connected', ...);  // subtitle '크리에이터'
it('returns null payout account when none is registered', ...);
it('refuses a user without a role', ...);                                 // 409
it('requires a signed-in user', ...);                                     // 401
// notifications.service.spec.ts (추가)
it('counts enabled switches with defaults when no settings row exists', ...); // 4
```

- [ ] **Step 2: 실패 확인** — `cd api && yarn test notifications.service` (FAIL), 허락 뒤 `yarn test:e2e settings` (FAIL)
- [ ] **Step 3: 구현** — `SettingsModule`은 `UsersModule`, `CreatorsModule`, `StoresModule`, `InstagramModule`, `PayoutAccountsModule`, `KeepModule`, `NotificationsModule`을 import한다(순환이 생기면 멈추고 보고).
- [ ] **Step 4: 통과 확인** — `yarn lint && npx tsc --noEmit -p tsconfig.json && yarn test && yarn test:e2e && yarn test:db` · Expected: PASS. `cora_test` 반납.
- [ ] **Step 5: `./scripts/gen-api.sh`, Commit** — `feat: 설정 화면 요약 API 추가`

---

### Task 4: 앱 — 휴대폰 번호 읽기·바꾸기

**Files:**
- Create: `app/lib/core/phone/phone_format.dart`
- Modify: `app/lib/features/auth/domain/auth_repository.dart`, `app/lib/features/auth/data/{sign_in_adapter.dart,fake_sign_in_adapter.dart,supabase_auth_repository.dart}`, `presentation/pages/phone_verify_page.dart`(private `_masked`·`_format`을 새 함수로), `presentation/viewmodels/phone_verify_view_model.dart`, `app/lib/core/navigation/{app_routes.dart,app_router.dart}`(`/settings/phone`), `app/test/features/auth/fake_auth_repository.dart`
- Test: `app/test/core/phone/phone_format_test.dart`, `app/test/features/auth/`(추가)

**Interfaces:**
- Produces:
  - `String maskPhone(String digits)` — `01000000003` → `010-****-0003`. `String formatPhone(String digits)` — `010-0000-0003`. 11자리가 아니면 받은 그대로.
  - `AuthRepository`: `String? get currentPhone`(11자리 숫자, 없으면 null), `Future<void> requestPhoneChange(String phoneDigits)`, `Future<void> confirmPhoneChange({required String phoneDigits, required String code})`. 실패는 기존 `AuthFailure`.
  - `SignInAdapter`: `String? phoneOf(User user)`, `requestPhoneChange`, `confirmPhoneChange`(같은 모양). `SupabaseAuthRepository`가 지금 사용자로 위임한다.
  - `FakeSignInAdapter`: `phoneOf` = 바꾼 번호가 있으면 그것, 아니면 이메일 `phone-<digits>@example.com`의 번호(카카오·네이버 개발 계정은 null). 바꾸기: 지금 번호와 같으면 `AuthFailure.unknown('same_phone')`, `010-0000-XXXX` 밖이면 `invalid_phone`, `000000`이 아니면 `invalidCode`. 통과하면 메모리에만 기억한다(앱을 다시 켜면 원래 번호. 개발 계정 이메일은 바꾸지 않는다 — 시드 계정과 섞이지 않게). 주석에 "실제 어댑터(9번): `auth.updateUser(UserAttributes(phone: '+82…'))` → `auth.verifyOTP(type: OtpType.phoneChange, phone:, token:)`"을 적는다.
  - `PhoneVerifyMode { signIn, changePhone }`. `PhoneVerifyPage({mode = PhoneVerifyMode.signIn})`, ViewModel은 모드를 받아 `changePhone`이면 `requestPhoneChange`·`confirmPhoneChange`를 부르고 성공하면 `context.pop(true)`. 화면 문구는 E2 그대로. 같은 번호 실패 문구 `지금 쓰는 번호예요.` [제안], 그 밖의 실패는 기존 `AuthMessages`.
  - 새 길 `AppRoutes.settingsPhone = '/settings/phone'`(역할 중립, 로그인 필요).

- [ ] **Step 1: 실패하는 시험 작성**

```dart
test('masks the middle four digits', () { expect(maskPhone('01000000003'), '010-****-0003'); });
test('formats eleven digits with dashes', () { expect(formatPhone('01000000013'), '010-0000-0013'); });
test('fake adapter reads the phone from the dev account email', ...);         // phone-01000000003@example.com → '01000000003'
test('fake adapter changes the phone only after 000000', ...);
test('fake adapter rejects numbers outside 010-0000-XXXX', ...);
test('fake adapter rejects the current number', ...);
testWidgets('E2 in change mode pops back with true after the code', ...);
testWidgets('E2 in change mode shows the same-number notice', ...);
testWidgets('E2 in sign-in mode still signs in', ...);                        // 기존 시험이 그대로 통과
```

- [ ] **Step 2: 실패 확인** — `cd app && flutter test test/core/phone test/features/auth` · Expected: FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `cd app && flutter analyze && flutter test` · Expected: `No issues found!`, `All tests passed!`
- [ ] **Step 5: Commit** — `feat: 휴대폰 번호 읽기와 바꾸기 추가`

---

### Task 5: 앱 — 고객센터(E8), 약관, 문의

**Files:**
- Create: `app/lib/features/help/{domain/faq.dart,presentation/{help_text.dart,legal_links.dart,viewmodels/help_view_model.dart,pages/help_page.dart}}`, `app/lib/core/browser/mail_launcher.dart`(옮김)
- Modify: `app/lib/features/collaboration/presentation/mail_launcher.dart`(지움, import 고침 — `collaboration_page.dart`, `store_collaboration_page.dart`, 시험), `app/lib/core/browser/{in_app_browser.dart,openable_link.dart}`(약관 origin 허용), `app/lib/core/config/app_config.dart`(`legalUrl`), `app/config/dev.example.json`(`OPERATOR_EMAIL`, `LEGAL_URL` 빈 값 키), `app/lib/features/auth/presentation/pages/login_page.dart`(`_Terms` 두 링크, "E8이 생기면" 주석 지움), `app/lib/core/ui/fine_print_notice.dart`(주석이 맞지 않으면 고침), `app/lib/core/navigation/{app_routes.dart,app_router.dart}`(`/help`), `app/test/support/pump_cora_app.dart`(`testConfig`에 값)
- Test: `app/test/features/help/`, `app/test/core/config/app_config_test.dart`(추가), `app/test/features/auth/login_page_test.dart`(추가)

**Interfaces:**
- Consumes: `AppConfig.operatorEmail`, `MailLauncher.compose({to, subject})`, `InAppBrowser.open(Uri)`
- Produces:
  - `AppConfig.legalUrl`(`--dart-define=LEGAL_URL`, 기본 `''`). `assertProductionConfig`가 운영에서 `legalUrl`이 비었거나 https가 아니면, `operatorEmail`이 비면 거부한다(값은 메시지에 넣지 않는다 — 기존 시험 방식).
  - `const faqs: List<Faq>` — 설계 2장 E8의 다섯 개, 글자 그대로(`Faq { question, answer }`).
  - `List<Faq> searchFaqs(String query)` (순수) — 질문과 답에서 띄어쓰기를 뺀 글자로 찾는다. 빈 검색어는 전체.
  - `Uri? legalUri(String legalUrl, {String? section})` (순수) — 비었으면 null, `section`이 있으면 `#terms`·`#privacy`.
  - `Future<void> openLegal(WidgetRef ref, BuildContext context, {String? section})` — 열 주소가 없거나 열지 못하면 3초 안내 `약관 문서를 열지 못했어요.` [제안]. `InAppBrowser`는 `allowedBlogUrl` 또는 `AppConfig.legalUrl`과 scheme·host가 같은 주소를 연다.
  - `Future<void> openInquiry(WidgetRef ref, BuildContext context)` — `mailto:{OPERATOR_EMAIL}?subject=[Cora] 문의`(설계 9장 6번). 비었거나 실패하면 기존 `메일 앱을 열지 못했어요.`
  - `AppRoutes.help = '/help'`(역할 중립, 로그인 필요). E1의 `이용약관` → `openLegal(section: 'terms')`, `개인정보 처리방침` → `openLegal(section: 'privacy')`. E8 `약관 보기`와 E4 `약관과 개인정보`는 섹션 없이.

화면(E8): 캔버스 사본 `NHelp`·`DarkNHelp` 그대로. 머리 `고객센터`(`CoraPageHeader(extent: 64)`), 제목 `무엇을 도와드릴까요?`(26/900, 자간 -0.045em), 검색 칸(높이 52, 알약, `surface`, 돋보기 18 `textSecondary`, 예시 `정산, 계약, 신고…`, 숨은 이름표 `질문 검색`), 질문 목록(둥근 22 `CoraRadius.panel`, `surface`, 줄 최소 52, 질문 15, 표시 18 `iconMuted` `+`/`−`, 답 14·줄 높이 1.6·`textSecondary`). 처음엔 첫 질문만 열림, 한 번에 하나. 검색 중에는 맞는 질문을 모두 닫힌 채로. 결과 없음 `찾는 질문이 없어요.` [제안]. 아래 고정 버튼 `약관 보기`(폭 1, 58, 15/500, `subtleAction`/`onSubtleAction`)와 `1:1 문의하기`(폭 1.6, 58, 16/700, `accent`/`onAccent` — 다크에서도), 간격 8, 아래 32.

- [ ] **Step 1: 실패하는 시험 작성**

```dart
test('finds a question ignoring spaces', () { expect(searchFaqs('회원탈퇴').single, faqs[4]); });
test('returns every question for an empty query', ...);
test('builds legal links with sections', () { expect(legalUri('https://cora.example/legal', section: 'terms').toString(), 'https://cora.example/legal#terms'); });
testWidgets('opens the first question by default and only one at a time', ...);
testWidgets('shows the empty search message', ...);
testWidgets('opens the legal page and the inquiry mail', ...);           // 가짜 브라우저·가짜 메일에 넘어간 주소
testWidgets('shows a notice when the legal url is empty', ...);
testWidgets('opens the terms and privacy sections from E1', ...);
testWidgets('keeps the inquiry button lime in dark', ...);
testWidgets('does not overflow at 1.3x text scale', ...);
test('refuses to start a production build without LEGAL_URL', ...);
test('refuses to start a production build with an http LEGAL_URL', ...);
test('refuses to start a production build without OPERATOR_EMAIL', ...);
```

- [ ] **Step 2: 실패 확인** — `cd app && flutter test test/features/help test/core/config` · Expected: FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `cd app && flutter analyze && flutter test` · Expected: PASS
- [ ] **Step 5: Commit 두 개** — `feat: 고객센터와 자주 묻는 질문 추가`, `feat: 약관 문서 링크와 1:1 문의 연결`

---

### Task 6: 앱 — 프로필 수정(E6)

**Files:**
- Create: `app/lib/features/creator_profile/presentation/{pages/edit_profile_page.dart,viewmodels/edit_profile_view_model.dart,widgets/tag_sheets.dart,widgets/available_from_sheet.dart,edit_profile_text.dart}`
- Modify: `app/lib/features/creator_profile/domain/{creator_profile.dart,creator_profile_repository.dart}`, `data/api_creator_profile_repository.dart`, 기존 가짜 저장소(`app/test/...fake_creator_profile_repository.dart`), `app/lib/core/navigation/{app_routes.dart,app_router.dart}`(`/creator/profile/edit`)
- Test: `app/test/features/creator_profile/`(추가)

**Interfaces:**
- Consumes: Task 2 `patchMyCreatorProfile`, `getMyCreatorProfile`, `PhotoPicker`·`PhotoUploader(PhotoPurpose.creatorPhoto)`, 09 협업 원칙 `AppRoutes.principles`(`extra: AppRoutes.stacked`로 열어 뒤로가 E6으로 오게)
- Produces:
  - `CreatorProfile`에 `customTags`, `principleTags`, `availableFrom`(`DateTime?`), `feeBand`(`FeeBand?`, principles 기능의 enum) 추가. `CreatorProfileRepository.patch(CreatorProfilePatch)` — `CreatorProfilePatch`는 보낼 칸만 가진다(`bio`·`availableFrom`은 "null로 지움"과 "보내지 않음"을 구별).
  - `edit_profile_text.dart`(순수): `feeBandFromLabel(FeeBand)` — `W200K` `20만 원부터`, `W300K` `30만 원부터`, `W400K` `40만 원부터`, `W500K_PLUS` `50만 원부터`. 원칙이 없으면 `정하기` [제안]. `availableFromLabel(DateTime? date, DateTime today)` — `11월 16일 이후`, 비었거나 지났으면 `언제든`. `tagLabel(String)` → `#데일리룩`.
  - 동작(모두 캔버스 밖, 문구 [제안]): 희망 제작비를 누르면 네 가지 고르기 시트(제목 `희망 제작비`, 항목은 위 라벨), 원칙이 없으면 09로. 가능한 시작일을 누르면 날짜 시트(`CalendarDatePicker`, 오늘부터, 버튼 `정하기`·`지우기` [제안], keep `value_sheets.dart` 모양). 자유 꼬리표를 누르면 시트 `꼬리표를 지울까요?` [제안] + `지우기`·`취소`. 원칙 꼬리표를 누르면 09. `+ 추가`를 누르면 입력 시트(제목 `꼬리표 추가` [제안], 예시 `데일리룩` [제안], 버튼 `추가`); 자유 꼬리표가 3개면 `+ 추가`를 숨긴다. 앱도 `#`·공백을 떼고 12자를 넘으면 입력을 막는다.
  - `저장하기` — 바뀐 칸만 보낸다. 바뀐 것이 없으면 보내지 않고 바로 돌아간다. 성공하면 `context.pop(true)`. 실패하면 남고 3초 안내(서버 400 문구, 없으면 `저장하지 못했어요. 다시 시도해 주세요.` [제안]). 저장 중에는 버튼을 막는다.
  - `AppRoutes.creatorProfileEditor = '/creator/profile/edit'`(크리에이터 길). 기존 `creatorProfileEdit`(`/creator/profile/setup?edit=1`)은 그대로.

화면(E6): 캔버스 사본 `NEditProfile`·`DarkNEditProfile` 그대로. 머리 `프로필 수정`, 사진 104 원형(`avatarPlaceholder`, 읽을 이름 `현재 프로필 사진`), `사진 바꾸기` 36 원형(`avatarEditButton`·`CoraShadows.avatarEdit`, 아이콘 라이트 `text`/다크 `text`), 칸(위 20, 좌우 16, 간격 10; `CoraFieldBox` 모양 안쪽 14·18, 둥근 20, `surface`, 이름표 12 `textSecondary`, 값 16) `활동명`, `소개`(3줄, 15, 줄 높이 1.55), `잘 만드는 콘텐츠`(꼬리표 15/500, 가로 12·세로 4, 끝 `+ 추가` `textSecondary`), 두 칸 나란히 `희망 제작비`·`가능한 시작일`. 아래 고정 `저장하기`(58, 알약, 16/700, `accent`/`onAccent` — 다크에서도, 좌우 16·아래 32). 내용이 길면 칸 영역만 스크롤.

- [ ] **Step 1: 실패하는 시험 작성**

```dart
test('labels fee bands as from-amounts', () { expect(feeBandFromLabel(FeeBand.w300k), '30만 원부터'); });
test('labels the available date and falls back to anytime', ...);       // 11월 16일 이후, 언제든
testWidgets('fills the values from a fake repository', ...);
testWidgets('sends only the changed fields on save', ...);              // bio만 바꿈 → patch에 bio만
testWidgets('does not call the server when nothing changed', ...);
testWidgets('adds a tag and hides add at three tags', ...);
testWidgets('removes a custom tag after confirming', ...);
testWidgets('opens principles when the fee is tapped without principles', ...);
testWidgets('stays on the page with a notice when saving fails', ...);
testWidgets('keeps the save button lime in dark', ...);
testWidgets('draws the camera button with the avatar edit tokens in light and dark', ...);
testWidgets('does not overflow at 1.3x text scale', ...);
```

- [ ] **Step 2: 실패 확인** — `cd app && flutter test test/features/creator_profile` · Expected: FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `cd app && flutter analyze && flutter test` · Expected: PASS
- [ ] **Step 5: Commit** — `feat: 크리에이터 프로필 수정 화면 추가`

---

### Task 7: 앱 — 설정(E4)과 입구

**Files:**
- Create: `app/lib/features/settings/{domain/{settings_summary.dart,settings_repository.dart},data/api_settings_repository.dart,presentation/{settings_text.dart,viewmodels/settings_view_model.dart,pages/settings_page.dart}}`
- Modify: `app/lib/main.dart`(저장소 연결), `app/test/support/pump_cora_app.dart`(가짜 기본값), `app/lib/core/navigation/{app_routes.dart,app_router.dart}`(`/settings`, 주석 "E4 설정은 새 계획이 만든다" 지움), `app/lib/features/store_home/presentation/pages/store_me_page.dart`(`설정` → `/settings`), `app/lib/features/keep/presentation/{pages/profile_menu_page.dart,keep_text.dart}`(`설정` 줄)
- Test: `app/test/features/settings/`, `store_home`·`keep/profile_menu_page_test.dart`(추가)

**Interfaces:**
- Consumes: Task 3 `getSettingsSummary`, Task 4 `AuthRepository.currentPhone`·`maskPhone`·`AppRoutes.settingsPhone`, `authViewModelProvider.notifier.signOut()`, Task 5 `AppRoutes.help`·`openLegal`, Task 6 `AppRoutes.creatorProfileEditor`, 기존 `AppRoutes.role`, `AppRoutes.creatorInstagram`, `NotificationRoutes.settings`, `NotificationRoutes.wallet`, `AppRoutes.keep`, `AppRoutes.storePage`
- Produces:
  - `SettingsSummary`(서버 모델과 같은 칸). `SettingsRepository.fetch()`.
  - `List<SettingsSection> rowsFor(SettingsSummary s, {required String? phoneDigits})` (순수) — 묶음 `계정`: `역할 전환`/`{roleLabel}`, (크리에이터만) `연결된 계정`/`인스타그램`(연결 없으면 `연결하기` [제안]), `휴대폰 번호`/`maskPhone`(없으면 `등록하기` [제안]); 묶음 `협업`: `알림`/`{n}개 켜짐`, (크리에이터만) `정산 계좌와 내역`/`{bankName} ****{뒤 2자리}`(없으면 `등록하기` [제안]), `{keepLabel}`/`{keepCount}`; 묶음 `도움`: `고객센터`, `약관과 개인정보`(값 없음).
  - 가는 곳: `역할 전환` → `AppRoutes.role`, `연결된 계정` → `creatorInstagram`, `휴대폰 번호` → `settingsPhone`(돌아와 `true`면 3초 안내 `휴대폰 번호를 바꿨어요.` [제안]과 다시 읽기), `알림` → E5, `정산 계좌와 내역` → E7, 보관함 줄 → `/keep`, `고객센터` → `/help`, `약관과 개인정보` → `openLegal()`, `로그아웃` → 확인 없이 로그아웃(라우터가 E1로), `회원 탈퇴` → `/help`(9번이 탈퇴 흐름으로 바꾼다). E5·E6·인스타그램에서 돌아오면 요약을 다시 읽는다.
  - 프로필 카드: 크리에이터 → `creatorProfileEditor`, 광고주 → `storePage`.
  - 입구: `StoreMePage`의 `설정` → `/settings`. `ProfileMenuPage`에 `설정` 줄(조율 세션 질문 1의 답대로. 답이 없으면 추천 A: 줄을 더하고 다른 줄은 그대로).

화면(E4): 캔버스 사본 `NSettings`·`DarkNSettings` 그대로. 머리 `설정`(`CoraPageHeader(extent: 64)`). 카드(위 4, 좌우 16, 안쪽 14, 둥근 24 `CoraRadius.xl`, `surface`, 사진 56 원형 `avatarPlaceholder`, 이름 17/700, 부제 13 `textSecondary`, 오른쪽 알약 `프로필 수정` 안쪽 8·12, 12/500, 바탕 `background`). 묶음(위 12, 좌우 16, 머리글 12/500 `textSecondary` 좌우 4·아래 6, 목록 둥근 22, `surface`, 위아래 안쪽 4). 줄: 제목 15, 값 13 `textSecondary`, 화살표 16 `iconMuted` 선 2.4, 간격 10, **최소 높이 라이트 48·안쪽 4/16, 다크 52·안쪽 6/16**. 아래 가운데 `로그아웃` | `회원 탈퇴`(13 `textSecondary`, 안쪽 10·14, 구분선 `|` `line`, 위 14). 화면이 길면 스크롤.

- [ ] **Step 1: 실패하는 시험 작성**

```dart
test('builds the creator rows in canvas order', ...);
test('drops instagram and payout rows for advertisers', ...);
test('shows register when phone or account is missing', ...);
testWidgets('shows the creator card and values from a fake repository', ...);  // '4개 켜짐', '국민 ****12', '3', '010-****-0003'
testWidgets('uses 48 high rows in light and 52 in dark', ...);
testWidgets('opens each row destination', ...);
testWidgets('shows a notice after the phone was changed', ...);
testWidgets('signs out from the bottom link without a confirmation', ...);
testWidgets('opens settings from the store me page and the creator profile menu', ...);
testWidgets('does not overflow at 1.3x text scale', ...);
```

- [ ] **Step 2: 실패 확인** — `cd app && flutter test test/features/settings` · Expected: FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `cd app && flutter analyze && flutter test` · Expected: PASS
- [ ] **Step 5: Commit** — `feat: 설정 화면과 역할별 입구 추가`

---

### Task 8: 전체 확인

**Files:** 진행 기록, 스크린샷(`.superpowers/sdd/2026-11-11-account-settings/shots/`)

- [ ] **Step 1: 자동 확인** (조율 세션 허락 뒤)

Run: `cd api && yarn lint && npx tsc --noEmit -p tsconfig.json && yarn test && yarn test:e2e && yarn test:db`
Run: `cd app && flutter analyze && flutter test`
Run: `./scripts/gen-api.sh && git status --short` — Expected: 변경 없음

- [ ] **Step 2: 시뮬레이터 A45ED678(조율 세션에 요청), 3100번 서버, `seed:dev` 계정으로 수동 확인.** 전화번호는 화면 기록에서 `010-****-XXXX`로 가린다.

1. 크리에이터 `010-0000-0003`: 프로필 탭 → `설정` → E4. 카드, 줄 값이 맞다.
2. `프로필 수정` → 소개·자유 꼬리표 추가와 지우기·희망 제작비·가능한 시작일을 바꾸고 저장 → E4로 돌아온다. 광고주 `010-0000-0001`로 그 크리에이터의 공개 프로필과 카드에 같은 꼬리표(자유 → 분야 → 원칙)와 소개가 보인다.
3. `휴대폰 번호` → `010-0000-0013` → `000000` → E4에 `010-****-0013`과 안내. 다시 `010-0000-0003`으로 되돌린다.
4. `알림` → E5, `정산 계좌와 내역` → E7, `연결된 계정` → 인스타그램 연결, `다시 만나고 싶은 광고주` → D5, `역할 전환` → A1(고르지 않고 돌아온다).
5. 광고주: 내 가게 → `설정` → E4에 연결된 계정·정산 줄이 없고 보관함 줄이 `다시 만나고 싶은 크리에이터`. 카드 → A3.
6. `고객센터`: 검색 `탈퇴` → 다섯째 질문만. `약관 보기`·`1:1 문의하기`(개발 빌드에서 값이 비면 안내).
7. 로그아웃 → E1. E1의 `이용약관`·`개인정보 처리방침`.
8. E4(크리에이터·광고주)·E6·E8을 라이트·다크로 캔버스와 나란히 보고 스크린샷을 남긴다(E4 다크 줄 높이 52 포함).

- [ ] **Step 3: `[제안]` 문구와 캔버스 밖 상태 목록을 진행 기록에 모아 최종 보고에 싣는다.**

---

## 완료 기준

- Task 8의 자동 확인과 수동 확인 8개 통과, 스크린샷
- 운영 빌드에서 `LEGAL_URL`이나 `OPERATOR_EMAIL`이 비어 있거나 약관 주소가 https가 아니면 앱이 시작을 거부함

## 이 계획이 하지 않는 것

- 알림함·알림 설정·정산 화면(이미 3번 계획이 만듦)
- 회원 탈퇴 흐름, 약관 동의 화면, 약관 문서의 내용, 실제 휴대폰 번호 변경(9번 계획). `회원 탈퇴` 줄은 그때까지 E8을 연다
- B2 내 프로필 화면과 톱니(7번)
- 활동 지역·주로 만드는 콘텐츠·블로그를 E6에 더하기(캔버스에 칸이 없다. 기존 프로필 고치기 화면에 있다)
- 가능한 시작일을 D5 "가능한 날"에 잇기(설계 10장)
- 광고주의 결제·환급 내역 화면(캔버스에 없다)
