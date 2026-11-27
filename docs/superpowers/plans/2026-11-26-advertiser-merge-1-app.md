# 광고주 통합 1 — 앱에서 브랜드 걷어내기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] **Step N**`) syntax for tracking. 구현 에이전트는 **Sonnet 5.5, effort high**로 띄운다. 작업마다 구현 하나 + 검토 하나. 세션의 주 에이전트는 조율만 한다.

**Goal:** Flutter 앱에서 브랜드로 들어가는 길(역할 값, `/brand/*`, 브랜드·캠페인·조건 협의·계약·초안 검토 화면, 공용 화면의 브랜드 갈래, 데모의 브랜드 역할)을 모두 걷어내고, 크리에이터의 상대를 "광고주" 하나로 만든다. 가게 오퍼 흐름은 바뀌지 않는다.

**Architecture:** 안 1(설계 M1) — 역할 값 `STORE`·`/store/*`·`Store` 이름은 그대로 두고 브랜드 쪽만 지운다. 서버는 통합 2 전까지 `BRAND`·캠페인·브랜드 협업을 계속 내려 주므로, 앱은 **읽는 쪽에서 걸러** 현재 서버로도 동작한다(서버 `BRAND` → 역할 없음, 캠페인 카드·브랜드 협업 줄·메시지 요청 방은 버림). 통합 2가 생성 클라이언트를 다시 만들 때 앱이 그대로 컴파일되도록, 통합 2가 지울 생성 이름을 앱 코드가 하나도 부르지 않게 하고 마지막에 이를 지키는 시험을 둔다. production(가이드·초안 검토)은 브랜드를 모르는 올리기 기반만 휴면으로 남긴다(M9).

**Tech Stack:** Flutter·Riverpod `AsyncNotifier`·go_router·생성 클라이언트 `app/packages/cora_api`(OpenAPI Generator 7.26.0). 새 패키지 없음. freezed·build_runner 쓰지 않음.

**Spec:** `docs/superpowers/specs/2026-11-26-advertiser-merge-design.md`(2026-11-27 소유자 승인) — 5장, 6.3, 6.4, 6.7.2, 9.1, 10장 소유자 답, 11장. 우선 규칙: `docs/superpowers/specs/2026-11-11-collaboration-common-model.md`. 짝 계획: `docs/superpowers/plans/2026-11-26-advertiser-merge-2-server.md`(통합 2, 이 계획 뒤).

**작업 순서와 설계 9.1의 차이:** 설계 9.1의 11개를 12개로 나누고 순서를 바꿨다. 커밋마다 컴파일·시험이 통과하려면 `negotiation`을 지우기 **전에** 그것을 import하는 공용 기능의 브랜드 갈래를 먼저 걷어내야 해서, 9.1의 9번(공용 기능)을 둘로 나눠 앞(Task 6·7)으로, 9.1의 1번(`canvas_text` 옮기기)은 `negotiation` 삭제(Task 8)에 붙였다. 데모는 소유자 답(10장)으로 범위가 커져 Task 10으로 따로 뗐다.

## 시작 전 (작업 아님, 조율 세션이 한다)

1. 진행 기록 `.superpowers/sdd/2026-11-26-advertiser-merge-1-app/progress.md`를 만들고(있으면 먼저 읽는다) 아래 결과를 적는다.
2. 선행 조건 확인(설계 9장): 관리자 웹 계획이 끝나 커밋됨 — `git log --oneline -5`에 `072eb9c docs: 관리자 웹 사용 안내를 실제 동작에 맞춤`가 있다. 소유자 Q1·Q4 답이 있다(10장: Q1 (가), Q4 (가)).
3. `git status --short`의 미커밋 변경이 **정확히** 아래 두 파일뿐인지 확인한다. 다른 파일이 있으면 멈추고 소유자에게 묻는다.
   - ` M app/lib/features/discovery/presentation/pages/campaign_detail_page.dart`
   - ` M app/test/features/production/draft_upload_view_model_test.dart`
4. **남의 미커밋 변경 버리기 (소유자 승인 2026-11-26, 설계 10장).** 버리기 전 `git diff --stat -- <두 경로>`를 진행 기록에 남긴 뒤:
   ```bash
   git checkout -- app/lib/features/discovery/presentation/pages/campaign_detail_page.dart app/test/features/production/draft_upload_view_model_test.dart
   ```
   **되돌릴 수 없다**: 두 파일의 커밋되지 않은 수정 내용이 사라진다(커밋된 내용은 남는다). 두 파일 모두 이 계획이 지운다(Task 4, Task 9).
5. 첫 커밋 **직전** 로컬 태그: `git tag before-advertiser-merge` (HEAD = `072eb9c` 또는 그 뒤 커밋). 원격에 올리는 것은 계획 끝 push 때 소유자에게 따로 묻는다.

## 소유자 준비·승인

| 단계 | 필요한 것 |
|---|---|
| 시작 전 4번 | 이미 승인됨(설계 10장). 실행 전 한 줄로 알리고 진행 |
| Task 5 시작 | **설계 빈틈 결정**: 03 `보낸 관심`(지원한 가게)·`보낸 제안`(크리에이터가 먼저 보낸 제안)을 채울 서버 목록이 지금 없다(아래 "설계 빈틈"). 추천: 이 계획에서는 포트와 빈 상태로 짓고 서버 목록은 통합 2에 넣는다. 03 빈 상태 문구 `[제안]`도 이때 확인 |
| Task 10 시작 | 데모에서 지울 화면 목록 확인(Task 10 Step 1의 추천 목록) |
| Task 2·11 | `[제안]` 문구는 설계 승인으로 확정. 캔버스 반영은 소유자가 한다 |
| 계획 끝 | push 한 번, 태그 `before-advertiser-merge` push 여부를 따로 확인 |

## DB·마이그레이션 영향

**없다.** 이 계획은 서버 코드(`api/**`), `schema.prisma`, 마이그레이션, 시드, 생성 클라이언트(`app/packages/cora_api/**`)를 고치지 않는다. 서버는 통합 2 전까지 `BRAND`를 지원한 채 그대로이고, 앱은 지금 서버에 붙어 동작해야 한다.

- 시뮬레이터 확인은 개발 서버 + 원격 개발 DB를 **읽기만** 한다. 옛 브랜드 계정 `010-0000-0002`로 A1을 확인할 때 **광고주를 골라 저장하지 않는다**(저장하면 공유 개발 DB에서 그 계정이 `STORE`가 되어 통합 2의 사전 점검 수가 바뀐다).

## `cora_test` 독점이 필요한 단계

없다. 앱 시험(`flutter test`)만 돈다.

## 설계 빈틈 (계획에서 정한 것 / 소유자 확인)

- **03 데이터(Task 5).** 설계 M18·Q1 (가)는 "`보낸 관심` = 지원한 가게, `보낸 제안` = 크리에이터가 먼저 보낸 제안, 서버는 목록 하나"라 했지만 9.2 서버 작업표에 그 목록이 없다. 지금 서버에는 크리에이터가 자기 지원 목록을 읽는 끝점이 없고(`GET /stores/me/applications`는 사장님용), 제안함 줄(`ProposalRowModel`)에는 첫 판본을 누가 썼는지가 없다 [코드: `app/packages/cora_api/lib/model/proposal_row_model.dart`]. → 앱은 포트 `CreatorInterestsRepository` 뒤에 두고 API 구현은 빈 목록을 돌려준다. 서버 목록은 통합 2(또는 짧은 후속)가 더하고 그때 API 구현만 바꾼다. 아래 겹침 표에 통합 2 요청으로 적었다.
- **03 빈 상태 문구.** 설계는 `[제안]`이라고만 했다. 이 계획이 Task 5에 문구를 `[제안, 계획]`으로 적고 소유자 확인을 받는다.
- **옛 브랜드 계정의 두 계획 사이 상태.** 이 계획 뒤 통합 2 전까지 옛 `BRAND` 계정이 A1에서 광고주를 저장하면 서버가 `STORE`로 바꾼다(지금 서버는 `STORE`를 받는다). 그 계정은 통합 2의 `UPDATE users SET role = NULL WHERE role = 'BRAND'`에 잡히지 않는다. → 통합 2는 옛 브랜드 계정을 `users.role`이 아니라 `brand_profiles.user_id`로 찾아야 한다(겹침 표).

## 다른 계획과 겹치는 파일·인터페이스

| 파일·인터페이스 | 이 계획(통합 1) | 통합 2 | 규칙 |
|---|---|---|---|
| `app/packages/cora_api/**` (생성 클라이언트) | 고치지 않는다. 다만 Task 9가 끝나면 `app/lib/**`가 통합 2가 지울 생성 이름(아래 Task 9의 목록)을 하나도 부르지 않는다 | Task 11에서 다시 만든다 | 이 계획은 생성 클래스가 **있을 때도 없을 때도** 컴파일되게 쓴다. 지울 API 클래스·모델 칸·enum 값을 부르지 않고, 남는 `UserRole`·`CollaborationKind`·`CollaborationStage`·`ConversationStatus` enum 값은 계속 써도 된다 |
| 생성 enum의 브랜드 값(`api.UserRole.BRAND`, `api.CollaborationKind.BRAND_CONTRACT`, `api.ConversationStatus.REQUESTED/DECLINED`) | 읽기 쪽에서 걸러 낸다. 쓰지 않는다 | 남긴다(설계 M5) | — |
| 옛 `BRAND` 계정 식별 | 서버 `BRAND`를 `null`로 읽는다. 두 계획 사이에 A1에서 광고주를 저장하면 `STORE`가 된다 | 데이터 갱신 SQL·사전 점검은 `brand_profiles.user_id`로 옛 브랜드 계정을 찾는다(요청) | 통합 2 작성자에게 전달 |
| 크리에이터 03 목록(설계 M18) | 포트 `CreatorInterestsRepository.fetchAppliedStores()`·`fetchSentProposals()` + 빈 목록 API 구현 | 크리에이터의 지원한 가게 목록 끝점, 제안 줄의 "첫 판본 작성자" 칸(요청, 설계 9.2에 없음) | 서버가 생기면 `ApiCreatorInterestsRepository`만 바꾼다 |
| `GET /recommendations/campaigns`(E2) | 이름 그대로 부르고 캠페인 카드를 버린다 | 가게 카드만 낸다 | 응답 모델 이름(`CampaignRecommendationsModel`) 유지가 전제. 바뀌면 통합 2 Task 11이 앱 한 줄을 고친다 |
| `GET /config` | `feeRates.brandContract`, `maxByCommissioner.brand`를 읽지 않는다 | 뺀다 | — |
| 서버 오류·알림 문구의 "사장님/가게" | Task 11이 화면에 보이는 서버 문구 목록만 진행 기록에 남긴다 | 문구를 고친다(설계 11장) | 앱은 서버 문구를 그대로 보인다 |
| 공통 모델·설계 문서 | Task 12: 공통 모델 머리 개정 문단 + 앱 쪽 줄(8장 245-249, 14장 300-323), 6.4.2 대체됨 표시 4건, 6.4.3 중 `tech-stack-design`·`store-flow-revision-design`·`meeting-1123-discovery-profile-design` | 공통 모델 나머지 줄, 6.4.3 나머지, `CLAUDE.md` 제안 | 머리 개정 문단은 이 계획이 쓰고 통합 2는 그 문단에 줄을 더한다 |
| `api/**` 전부 | 고치지 않는다 | 고친다 | — |

## Global Constraints

- 서버 코드·DB·생성 클라이언트·`api/.env`·`app/config/dev.json`을 고치거나 읽지 않는다(시뮬레이터 실행은 `--dart-define-from-file=config/dev.json`으로 경로만 넘긴다).
- 가게 오퍼 흐름(A5·F1~F4·A6·A7·A8·제안 단계 대화방·납품 확인·"상대가 봤어요")의 동작과 **기존 시험 기대값**을 바꾸지 않는다(설계 1.5). 브랜드 갈래를 지울 때 가게 갈래의 줄은 그대로 둔다.
- 앱은 현재 서버(브랜드 지원 중)에 붙어 동작한다: 서버 `BRAND` → 역할 없음(A1), 캠페인 카드·브랜드 협업 줄·`BRAND` 상대 보관함 줄·`REQUESTED`/`DECLINED` 방은 읽을 때 버린다.
- 화면 문구는 캔버스 그대로. 바꾸는 곳은 A1 광고주 카드(M3)와 6.3.4 표(M2, Q4 (가))뿐이고 문자열은 설계 그대로 복사한다.
- 색·모양은 `core/theme` 토큰만. 새 화면 없음(03은 기존 화면의 내용만 바꿈).
- 시험 이름은 영어 문장. 주석은 한국어로 "왜".
- 커밋: 한국어 conventional commit, 한 커밋 한 목적, `git add <경로>`(작업한 경로만, `-A` 금지), `main`에 직접. 커밋마다 `flutter analyze`와 `flutter test`(전체) 통과.
- 화면 확인: iPhone 15 Pro 시뮬레이터 **한 대**(`A45ED678-1E3E-44DB-A804-C7D5EEE74127`), 모든 호출에 `device`를 이 UDID로 준다. 라이트·다크 둘 다. 스크린샷은 `.superpowers/sdd/2026-11-26-advertiser-merge-1-app/shots/task<N>/`. 전화번호는 `010-0000-XXXX`만. 서버를 못 띄우면 위젯 시험 렌더로 대신하고 진행 기록에 "시뮬레이터 못 봄"과 이유.
- 지우는 파일은 `git rm`으로. 되살리는 길은 태그 `before-advertiser-merge`.

## Review Focus

1. **옛 브랜드 계정·데이터가 현재 서버에서 오는 경우** — `me.role = 'BRAND'`는 A1로 가고(예외·빈 화면 없음), 브랜드 협업이 A6 진행 중·대화 목록·보관함·알림에 섞여 와도 누르면 지운 화면으로 가지 않는다(가지 못할 줄은 목록에서 빠지거나 눌러도 이동 없음). (Task 1, 6, 7)
2. **지운 경로로 오는 길** — 남은 알림 행(`CONTRACT`·`TERMS`·`GUIDE`·`DRAFT_REVIEW`·`MATCH`), 앱을 다시 켰을 때의 옛 `/brand/...` 위치, 다른 화면의 링크가 지운 라우트를 가리키면 `onException` → 스플래시 → 역할 홈으로 가고 멈추지 않는다. (Task 1, 3, 8, 9)
3. **생성 클라이언트 재생성 뒤 컴파일** — `app/lib/**`에 통합 2가 지울 생성 이름이 남지 않는다(Task 9의 지킴 시험). 남는 생성 enum의 브랜드 값을 `switch`에서 다룰 때 기본 갈래가 있어 값이 빠져도 컴파일된다. (Task 9)
4. **가게 오퍼 갈래가 같이 지워지지 않음** — F1·F2(`reward_budget_page`·`review_send_page`)의 가게 갈래, F3 가게 줄, A7 납품 확인, F4 가게 계산이 그대로다. 기존 가게 시험 기대값이 하나도 바뀌지 않았는지 diff로 본다. (Task 6)
5. **"광고주" 문구가 보는 사람에 맞음** — F4의 `사장님께 환불`은 크리에이터에게만 `광고주에게 환불`, 광고주 본인(F4 가게 쪽·G1)은 그대로. 제안 상세의 `acceptedBody`가 크리에이터에게만 보이는지. (Task 11)

---

## 파일 구조

| 곳 | 처리 | 책임 |
|---|---|---|
| `app/lib/features/onboarding/**` | 고침 | 역할 enum `{ store, creator }`, 서버 `BRAND` → null, A1 |
| `app/lib/core/navigation/{role_entry,app_router,app_routes}.dart` | 고침 | 브랜드 입구·라우트·리다이렉트 삭제 |
| `app/lib/core/ui/canvas_text.dart` | 새로(옮김) | `negotiation`에서 옮긴 `canvasText` |
| `app/lib/features/{brand_onboarding,negotiation,received_proposals}/` | 삭제 | 브랜드 전용 |
| `app/lib/features/production/` | 일부 삭제, 나머지 휴면 | 설계 6.2.4 앱 표 |
| `app/lib/features/{discovery,interests}/` | 브랜드 페이지 삭제, 크리에이터 08·03 고침 | — |
| `app/lib/features/{offer_terms,proposals,offers,collaboration,view_report,notifications,server_config,chat,keep,retrospective}/` | 브랜드 갈래 삭제 | — |
| `app/lib/features/demo/` | `DemoRole.brand`와 브랜드 전용 화면 삭제 | — |
| `app/lib/main.dart` | 브랜드·협의·제작 provider 연결 삭제 | — |
| `app/test/architecture/retired_brand_api_test.dart` | 새로 | 통합 2가 지울 생성 이름을 앱이 부르지 않음 |
| 문서 | 고침 | Task 12 |

---

### Task 1: 역할 enum에서 브랜드 빼기, 서버 `BRAND`는 역할 없음

**Files:**
- Modify: `app/lib/features/onboarding/domain/user_role.dart` — `enum UserRole { store, creator }`, 주석 "store는 화면에서 '광고주'다(광고주 통합 M1)".
- Modify: `app/lib/features/onboarding/data/api_me_repository.dart:66-83` — `_toWire`의 brand 줄 삭제, `_fromWire`의 `'BRAND' => null`(주석: 통합 2 마이그레이션 전에는 서버가 `BRAND`를 주고, 역할 없음으로 읽어야 A1로 간다. 모르는 값은 지금처럼 `MeFailure`).
- Modify: `app/lib/core/navigation/role_entry.dart:3,16-17,29,39` — `brand_entry` import·문서 줄·두 갈래 삭제.
- Modify: `app/lib/core/navigation/app_router.dart:960-966` — `brandCollaborations → brandCampaignNew` 리다이렉트 삭제.
- Modify: `app/lib/features/onboarding/presentation/viewmodels/role_select_view_model.dart:30-34,74-82,98-105` — `_card`와 "기존 브랜드면 저장하지 않음" 갈래 삭제(설계 6.3.3). `_initial`은 `me.role ?? UserRole.store`.
- Modify (`UserRole.brand` 갈래만 삭제): `app/lib/features/keep/presentation/keep_text.dart:12`, `app/lib/features/chat/presentation/pages/conversation_list_page.dart:11,177-`, `app/lib/features/production/presentation/viewmodels/draft_review_view_model.dart:23`, `app/lib/features/notifications/presentation/notification_routes.dart:47,76,83,89`.
- Test: `app/test/features/onboarding/api_me_repository_test.dart`, `app/test/features/onboarding/role_select_view_model_test.dart`, `app/test/core/navigation/app_router_test.dart`, 알림 경로 시험(`app/test/features/notifications/notifications_page_test.dart` 안), 그 밖에 `UserRole.brand`를 쓰는 시험은 그 갈래 시험만 삭제.

**Interfaces:**
- Produces: `enum UserRole { store, creator }`. 이후 모든 작업은 `UserRole.brand`가 없다고 본다. `/brand/*` 라우트는 Task 3까지 남지만 어느 역할의 홈도 아니다.

- [ ] **Step 1** 시험:
  - `test('reads a BRAND role from the server as no role')` — 원본 JSON `{"role":"BRAND", …}` → `me.role == null`.
  - `test('still throws MeFailure for an unknown role value')` — `'ADMIN'` → `MeFailure`.
  - `test('preselects the advertiser card for a user with no role')` — `selected == UserRole.store`.
  - `test('saves STORE when a user with no role confirms the advertiser card')` — 가짜 저장소가 `updateRole(UserRole.store)`를 한 번 받는다.
  - `testWidgets('sends a signed-in user whose server role is BRAND to role select')` — 라우터 시험, 위치 `AppRoutes.role`.
  - `testWidgets('sends a user who opens a removed brand path to their own entry')` — `/brand` 열기 → 가게 사용자는 가게 입구.
  - 옛 시험 `keeps an existing brand account's role when it saves the advertiser card`류는 삭제.
- [ ] **Step 2** 실패 확인: `cd app && flutter test test/features/onboarding test/core/navigation` → FAIL.
- [ ] **Step 3** 구현(위 Files). 컴파일러가 가리키는 `UserRole.brand` 갈래는 **그 갈래만** 지운다(가게·크리에이터 줄 그대로).
- [ ] **Step 4** `cd app && flutter analyze && flutter test` → 통과 출력.
- [ ] **Step 5** 커밋
  ```bash
  git add app/lib/features/onboarding app/lib/core/navigation app/lib/features/keep/presentation/keep_text.dart app/lib/features/chat/presentation/pages/conversation_list_page.dart app/lib/features/production/presentation/viewmodels/draft_review_view_model.dart app/lib/features/notifications/presentation/notification_routes.dart app/test/features/onboarding app/test/core/navigation app/test/features/notifications
  git commit -m "feat: 앱 역할에서 브랜드를 빼고 서버의 BRAND를 역할 없음으로 읽음"
  ```
  (그 밖에 고친 시험 파일이 있으면 경로를 더한다.)

완료 기준: 시험 통과 출력, 검토 통과.

### Task 2: A1 광고주 카드 문구 (M3)

**Files:**
- Modify: `app/lib/features/onboarding/presentation/pages/role_select_page.dart:99-100`
- Test: `app/test/features/onboarding/role_select_page_test.dart`

- [ ] **Step 1** 시험:
  - `testWidgets('shows the advertiser card copy for physical places')` — `find.text('일을 맡기는 쪽')`, `find.text('내 가게를 알리고 싶어요')`, `find.text('식당, 카페, 미용실, 공방부터 팝업 스토어까지')`, `find.text('가게 링크로 시작하기')` 각 1개; `find.textContaining('브랜드')`·`find.textContaining('쇼핑몰')` 0개.
  - 라이트·다크 두 테마로 같은 시험을 돈다(기존 하니스의 테마 인자).
- [ ] **Step 2** FAIL 확인. **Step 3** 상수 두 줄 교체: `_advertiserTitle = '내 가게를 알리고 싶어요'`, `_advertiserSubtitle = '식당, 카페, 미용실, 공방부터 팝업 스토어까지'`(설계 6.3.3 **[제안]**). 레이아웃·토큰 그대로.
- [ ] **Step 4** `flutter analyze && flutter test`.
- [ ] **Step 5** 시뮬레이터(`A45ED678-1E3E-44DB-A804-C7D5EEE74127`, 라이트·다크): (가) 새 계정 `010-0000-0XXX` 로그인 → A1, 광고주 카드 선택된 채 문구 확인. (나) 옛 브랜드 계정 `010-0000-0002` 로그인 → A1이 열리고 광고주 카드가 골라져 있다. **저장 버튼을 누르지 않는다.** `shots/task2/`.
- [ ] **Step 6** 커밋 `git add app/lib/features/onboarding/presentation/pages/role_select_page.dart app/test/features/onboarding/role_select_page_test.dart` → `feat: A1 광고주 카드 문구를 장소가 있는 광고주에 맞춤`

완료 기준: 시험 통과, 스크린샷 4장(새 계정·옛 브랜드 × 라이트·다크), 검토 통과.

### Task 3: 브랜드 쪽 화면 삭제 (`/brand/*`, 브랜드 등록·발견·비교·B5 임시 상세)

**Files:**
- Delete: `app/lib/features/brand_onboarding/**`; `app/lib/features/discovery/presentation/pages/{brand_discovery_page,creator_card_detail_page}.dart`, `.../viewmodels/brand_discovery_view_model.dart`, `.../widgets/brand_bottom_nav.dart`; `app/lib/features/interests/presentation/pages/compare_page.dart`, `app/lib/features/interests/domain/{compare_result,proposal_base}.dart`, `app/lib/features/interests/presentation/{reward_proposal_entry.dart,pages/reward_proposal_flow_page.dart,viewmodels/reward_proposal_setup.dart}`, `app/lib/features/discovery/domain/reward_proposal.dart`(다른 사용처가 없을 때. `flutter analyze`로 정한다).
- Modify: `app/lib/core/navigation/app_router.dart:11-12,24,27,44,165-250,321-350`(브랜드 라우트 12개와 `/brand/coming-soon/:title`), `app/lib/core/navigation/app_routes.dart:25,119-157,277-293,388-391`(브랜드 상수 — `fromTab`은 다른 사용처가 없으면 함께), `app/lib/main.dart:38-41,181-186`(브랜드·캠페인 저장소), `app/lib/features/interests/domain/interests_repository.dart`·`data/api_interests_repository.dart`(`compare`, `fetchProposalBase`, `proposeReward`, `BrandsApi`·`TermsApi` 삭제. `fetchMatch`는 Task 5까지 남김), `app/lib/features/interests/presentation/{pages/interests_page.dart,viewmodels/interests_view_model.dart}`(`InterestsScope.isBrand`·비교 선택 삭제, 크리에이터 갈래만), `app/lib/features/keep/presentation/proposal_launcher.dart`(`openBrandProposal` 삭제), `app/lib/features/proposals/presentation/pages/proposals_page.dart:88`·`proposals_view_model.dart:58`(`ProposalParty.brand` 갈래; enum 값 삭제).
- Test: 삭제 — `app/test/features/brand_onboarding/**`(7), `app/test/features/discovery/{brand_discovery_page_test,creator_card_detail_page_test}.dart`, `app/test/features/interests/compare_page_test.dart`, `app/test/features/discovery/reward_proposal_test.dart`, `app/test/features/offer_terms/brand_proposal_test.dart`가 브랜드 제안 흐름만 보면 삭제. 고침 — `app/test/features/interests/{interests_page_test,interests_routing_test,fake_interests_repository}.dart`, `app/test/features/keep/proposal_launcher_test.dart`, `app/test/core/navigation/app_router_test.dart`.

**Interfaces:**
- Produces: `InterestsScope` → `({InterestTab tab})`(브랜드 없음). `ProposalParty { store, creator }`. `AppRoutes`에 `brand`로 시작하는 이름이 없다.

- [ ] **Step 1** 시험:
  - `testWidgets('has no route under /brand')` — `GoRouter.configuration.routes`를 펼친 모든 경로에 `'/brand'` 접두가 없다.
  - `testWidgets('opening /brand/interests lands on the role entry instead of a dead screen')`.
  - `test('proposal parties are only store and creator')` — `ProposalParty.values` 길이 2.
- [ ] **Step 2** FAIL. **Step 3** 삭제·고침. 크리에이터 03(`/creator/interests`)과 `match_sheet`는 Task 5가 다루므로 크리에이터 갈래는 그대로 둔다.
- [ ] **Step 4** `flutter analyze && flutter test`.
- [ ] **Step 5** 커밋: 삭제는 `git rm -r`, 고친 파일은 경로별 `git add` → `feat: 앱에서 브랜드 등록·발견·비교 화면과 /brand 라우트를 지움`

완료 기준: 시험 통과, 검토 통과.

### Task 4: 크리에이터의 캠페인 화면 삭제, 08은 가게 카드(둘씩)만

**Files:**
- Delete: `app/lib/features/discovery/presentation/pages/campaign_detail_page.dart`(시작 전 4번에서 남의 변경을 버린 뒤), `.../viewmodels/campaign_detail_view_model.dart`, `app/lib/features/discovery/domain/campaign_detail.dart`.
- Modify: `app/lib/features/discovery/domain/discovery_card.dart:77-117`(`CampaignCard` 삭제, `MatchReason`은 다른 사용처가 없으면 삭제), `domain/discovery_target.dart:2`(`campaign` 값 삭제), `domain/discovery_repository.dart:25-28`(`fetchCampaignDetail` 삭제, `fetchCampaignCards`는 이름 그대로 `Future<({int total, List<StoreCard> cards})>`), `data/api_discovery_repository.dart`(`listCampaignRecommendations` 응답에서 캠페인 카드를 버리고 `total`은 남긴 가게 카드 수, `getCampaignDetail`·`getCreatorCard` 호출 삭제), `presentation/viewmodels/creator_discovery_view_model.dart:32-43,138,159-167,214-220,399`(캠페인 갈래·`brandName` 삭제), `presentation/pages/creator_discovery_page.dart:110-112,175-179`(캠페인 열기·서로 관심 토스트 삭제), `presentation/creator_discovery_text.dart`(`matchToast` 삭제), `app/lib/core/navigation/app_router.dart:25,639-650`, `app_routes.dart:208-212`(`creatorCampaign`).
- Test: 삭제 `app/test/features/discovery/campaign_detail_page_test.dart`. 고침 `creator_discovery_page_test.dart`, `creator_discovery_view_model_test.dart`, `creator_deck_item_test.dart`, `api_discovery_repository_test.dart`, `fake_discovery_repository.dart`.

**Interfaces:**
- Produces: `DiscoveryTargetKind { creator, store }`. `DiscoveryRepository.fetchCampaignCards()` → 가게 카드만.

- [ ] **Step 1** 시험:
  - `test('drops campaign cards from the server deck and counts only store cards')` — 생성 모델로 캠페인 2 + 가게 3을 주면 `cards.length == 3`, `total == 3`.
  - `testWidgets('creator deck shows only store pairs')` — `StorePair` 위젯만, 캠페인 카드 0.
  - `testWidgets('a deck with only campaign cards shows the empty state')`.
- [ ] **Step 2** FAIL. **Step 3** 구현. **Step 4** `flutter analyze && flutter test`.
- [ ] **Step 5** 시뮬레이터(크리에이터 `010-0000-0003`, 라이트·다크): 08이 가게 둘씩만. `shots/task4/`.
- [ ] **Step 6** 커밋 `feat: 크리에이터 발견에서 캠페인 카드와 캠페인 상세를 지움`

완료 기준: 시험 통과, 스크린샷, 검토 통과.

### Task 5: 크리에이터 03 "관심"을 가게 흐름으로 (M18, Q1 (가))

**시작 전 소유자 확인**(머리 "설계 빈틈"): 추천안 = 아래대로 짓고 두 목록의 API 구현은 빈 목록. 다른 답이면 이 작업을 멈추고 조율 세션이 계획을 고친다.

**Files:**
- Create: `app/lib/features/interests/domain/creator_interests_repository.dart` — 
  ```dart
  abstract class CreatorInterestsRepository {
    Future<List<AppliedStore>> fetchAppliedStores();   // 보낸 관심
    Future<List<ProposalRow>> fetchSentProposals();    // 보낸 제안(F6로 먼저 보낸 것)
  }
  class AppliedStore { final String storeId; final String name; final String? photoUrl; final DateTime appliedAt; }
  final creatorInterestsRepositoryProvider = Provider<CreatorInterestsRepository>(/* 기본은 던짐 */);
  ```
  실패는 기존 `InterestsFailure`.
- Create: `app/lib/features/interests/data/api_creator_interests_repository.dart` — 두 메서드 모두 `const []`. 주석: "서버 목록이 아직 없다(광고주 통합 1 설계 빈틈). 통합 2가 끝점을 더하면 이 파일만 바꾼다."
- Modify: `app/lib/features/interests/presentation/viewmodels/interests_view_model.dart`(상태를 `saved`(항상 빈 목록)·`applied`·`proposals`로, `InterestsRepository.fetchSaved` 대신 새 포트), `presentation/pages/interests_page.dart`(받은 제안 묶음·캠페인 카드·`match` 시트 열기 삭제, 세 칸은 이름 그대로 `저장`·`보낸 관심`·`보낸 제안`; 보낸 관심 줄 → `/creator/stores/:id`, 보낸 제안 줄 → `AppRoutes.creatorProposal(offerId)`), `presentation/interests_text.dart`(브랜드·비교·서로 관심 문구 삭제, 빈 상태 문구 교체), `app/lib/main.dart`(새 provider 연결, `interestsRepositoryProvider` 연결은 남는 사용처가 없으면 삭제).
- Delete: `app/lib/features/received_proposals/**`, `app/lib/features/interests/presentation/pages/match_sheet.dart`, `app/lib/features/interests/domain/match_info.dart`, `app/lib/features/interests/domain/interests_repository.dart`·`data/api_interests_repository.dart`(남는 사용처가 없으면), `app_router.dart:64,697,703-708`·`app_routes.dart:150,169-170,326-332`(`creatorReceivedProposal`, `creatorMatch`, `matchParam`), `notification_routes.dart`의 `MATCH` 갈래(→ `null`).
- Test: 삭제 `app/test/features/received_proposals/**`(3), `app/test/features/interests/match_sheet_test.dart`, `api_interests_repository_test.dart`. 새로/고침 `app/test/features/interests/interests_page_test.dart`, `fake_creator_interests_repository.dart`, `interests_routing_test.dart`.

**빈 상태 문구 `[제안, 계획]`** (탭 이름은 캔버스 그대로):
- 저장: `아직 저장한 가게가 없어요.` / `가게 카드는 지원하거나 넘길 수 있어요.`
- 보낸 관심: `아직 지원한 가게가 없어요.` / `마음에 드는 가게에 지원해 보세요.`
- 보낸 제안: 기존 `아직 보낸 제안이 없어요.` / `내 방식으로 가게에 제안해 보세요.`

- [ ] **Step 1** 시험:
  - `testWidgets('creator interests keeps the three canvas tabs')` — `저장 0`, `보낸 관심 N`, `보낸 제안 M`.
  - `testWidgets('the saved tab is always empty for a creator')`.
  - `testWidgets('an applied store row opens the store detail')` — 가짜 포트에 1줄 → 눌러 `/creator/stores/<id>`.
  - `testWidgets('a sent proposal row opens the creator proposal detail')`.
  - `testWidgets('shows a retry state when the interests port fails')`.
  - `test('a MATCH notification no longer has a destination')`.
- [ ] **Step 2** FAIL. **Step 3** 구현. **Step 4** `flutter analyze && flutter test`.
- [ ] **Step 5** 시뮬레이터(크리에이터, 라이트·다크): 03 세 칸과 빈 상태. `shots/task5/`.
- [ ] **Step 6** 커밋 `feat: 크리에이터 관심 탭을 가게 흐름의 저장·보낸 관심·보낸 제안으로 바꿈`

완료 기준: 시험 통과, 스크린샷, 검토 통과, 진행 기록에 "통합 2 요청: 크리에이터 지원 목록·첫 판본 작성자" 한 줄.

### Task 6: 공용 기능의 브랜드 갈래 1 — F1·F2, F3, A6, A7, F4, 알림, 서버 설정

**Files:**
- Modify `offer_terms`: `domain/proposal_draft.dart:1,146-230`(`BrandProposalTarget` 삭제), `presentation/brand_proposal_copy.dart`(삭제), `presentation/offer_terms_text.dart:78`(`brandViewPayLine` 삭제), `presentation/pages/reward_budget_page.dart:19,74,104-105,174-175,264-267,313-351,457-487`(브랜드 갈래 삭제, 가게 갈래 그대로), `presentation/pages/review_send_page.dart:23-25,160,178,187,233-237,285-321,376-377`, `presentation/viewmodels/proposal_draft_view_model.dart:60,137`.
- Modify `proposals`: `domain/proposal.dart:1`(`BrandContractRow`·`InboxRow`의 브랜드 갈래 삭제; 제안함은 `ProposalRow`만), `presentation/viewmodels/proposals_view_model.dart:4`(`fetchProposalInbox` 호출 삭제), `presentation/pages/proposals_page.dart:98-112`, `presentation/proposal_text.dart:2`.
- Modify `offers`: `presentation/pages/received_offers_page.dart:20-21,620-635` — 진행 중 탭은 `collaboration.isStoreOffer`인 줄만 보이고, 브랜드 줄 갈래(`brandRowSubtitle`, `collaborationProgress`) 삭제.
- Modify `collaboration`: `domain/collaboration.dart:23-55,148-215`(`BrandProgress`, `campaign`, `brandProgress`, `campaignBudgetLeft` 삭제; `kind`는 읽기만 남김), `data/api_collaboration_repository.dart:120-176`(`m.campaign`·`m.brandProgress`·`m.campaignBudgetLeft` 읽기 삭제), `presentation/pages/collaboration_page.dart:114-126`(브랜드 협업이면 07로 넘기던 것 → 기존 오류 상태 `CoraStateView`로), `presentation/pages/voucher_page.dart:76-90`(`_RedirectToProgress` 삭제, 같은 처리).
- Modify `view_report`: `domain/view_report.dart:71-77`(`brandContract` 삭제), `data/api_view_report_repository.dart:108`, `presentation/pages/view_report_page.dart:92-100,410-420`(`ViewReportViewer.brand`·브랜드 문구 삭제).
- Modify `notifications/presentation/notification_routes.dart` — `CONTRACT`·`GUIDE`·`DRAFT_REVIEW`·`TERMS` → `null`(옛 행은 눌러도 이동 없음, 설계 6.3.1).
- Modify `server_config`: `domain/server_config.dart:28-34,90-95`, `data/api_server_config_repository.dart:45,62`(`brandMax`·`brandContract` 삭제).
- Modify `keep/presentation/pages/keep_list_page.dart:172`(`collaborationContract` 링크 삭제).
- Test: 고침 `app/test/features/{offer_terms,proposals,offers,collaboration,view_report,notifications,server_config,keep}/**`의 브랜드 시험만 삭제, `fake_server_config_repository.dart`. 가게 시험의 **기대값은 바꾸지 않는다.**

**Interfaces:**
- Consumes: Task 3의 `ProposalParty { store, creator }`.
- Produces: `Collaboration`에 브랜드 칸 없음. `ServerConfig`에 `brandMax`·`brandContract` 없음. `notificationRoute`는 위 네 종류에 `null`.

- [ ] **Step 1** 시험:
  - `testWidgets('in-progress tab hides brand contract collaborations from the server')` — 가짜에 가게 1 + `CollaborationKind.brandContract` 1 → 줄 1개.
  - `testWidgets('a brand collaboration id opened on A7 shows the error state, not a redirect')`.
  - `test('CONTRACT, GUIDE, DRAFT_REVIEW and TERMS notifications have no destination for any role')`.
  - `test('reads server config without brand values')` — 생성 `AppConfigModel`에 브랜드 값이 있어도 무시.
  - `testWidgets('F2 review shows the store fee rate and store rows only')` — 기존 가게 기대값 그대로.
  - 기존 가게 시험 전부(`reward_budget_page_test`, `review_send_page_test`, `received_offers_*`, `store_collaboration_page_test`, `view_report_page_test`) 무변경 통과.
- [ ] **Step 2** FAIL. **Step 3** 구현. **Step 4** `flutter analyze && flutter test`. 가게 시험 파일 diff가 "브랜드 시험 삭제"뿐인지 `git diff --stat app/test`로 확인해 진행 기록에 남김.
- [ ] **Step 5** 시뮬레이터(라이트·다크): 크리에이터 A6 진행 중 탭, F3 제안함; 광고주(`010-0000-0001`) F1·F2. `shots/task6/`.
- [ ] **Step 6** 커밋 `feat: 오퍼 조건·제안함·협업·조회 자료·알림 경로에서 브랜드 갈래를 지움`

완료 기준: 시험 통과, 가게 시험 기대값 무변경 확인, 스크린샷, 검토 통과.

### Task 7: 공용 기능의 브랜드 갈래 2 — 대화, 보관함, 회고

**Files:**
- Delete: `app/lib/features/chat/presentation/pages/message_request_page.dart`, `app/lib/features/chat/presentation/widgets/drop_sheet.dart`.
- Modify `chat`: `domain/conversation.dart:2,8-14,85-100,134-151,170-243`(`CampaignTerms`, `terms`(`TermsVersion`), `campaignTerms`, `requestedByMe`, `canProposeTerms`, `canDrop`, `ContractProgress`, `ConversationSection.request` 삭제; `ConversationStatus`는 값 그대로 두되 화면은 `open`·`closed`만 다룸), `data/chat_wire.dart:4,54-55,61-70`(브랜드 칸 읽기 삭제; `REQUESTED`·`DECLINED` 방은 목록 변환에서 버림), `presentation/chat_text.dart:2-3`, `presentation/viewmodels/chat_thread_view_model.dart:12`(`drop` 삭제), `presentation/pages/chat_thread_page.dart:24,124,139-140,180-185,204-205,237-239,303-304,315-361,431-432,443-`(그만두기·조건 수정 제안·조건 바·메시지 요청 넘기기 삭제. 가게 오퍼 방의 머리·면책·"제안 보기"는 그대로), `presentation/pages/conversation_list_page.dart:121-140`(요청 묶음 삭제), `app_router.dart:15,380-385`·`app_routes.dart:409-415`(`chatRequest`).
- Modify `keep`: `domain/keep_entry.dart:2,23`(`CounterpartKind.brand`, `NextActionKind.likeCampaign` 삭제), `data/api_keep_repository.dart:101,127-128`(상대가 `BRAND`인 줄은 버림, `LIKE_CAMPAIGN`은 다음 걸음 없음 — 생성 enum은 `switch`의 `_` 갈래로 받아 값 이름을 쓰지 않는다), `presentation/keep_text.dart:56,63`.
- Modify `retrospective`: `data/api_retrospective_repository.dart:96`(`NewProposalRecipientKind.BRAND` → 받는 사람 없음), `domain/retrospective.dart:22,30`(`campaignId` 삭제), `presentation/**`의 브랜드 갈래.
- Test: 삭제 `app/test/features/chat/message_request_page_test.dart`. 고침 `app/test/features/chat/{conversation_list_page_test,chat_thread_page_test,chat_thread_menu_test,chat_thread_view_model_test,api_chat_repository_test,chat_text_test,chat_fixtures}.dart`, `app/test/features/keep/**`, `app/test/features/retrospective/**`.

- [ ] **Step 1** 시험:
  - `test('drops requested and declined rooms when reading the conversation list')`.
  - `testWidgets('the thread menu has no drop action')`.
  - `testWidgets('an offer room still shows the proposal head and disclaimer')` — 기존 오퍼 방 시험 무변경 통과.
  - `test('skips keep entries whose counterpart is a brand')` — 생성 모델 `KeepCounterpartKind`의 브랜드 값을 원본 JSON `"BRAND"`로 넣어 확인(생성 enum 이름을 시험에서도 쓰지 않음).
  - `test('a retrospective whose recipient is a brand has no next proposal')`.
- [ ] **Step 2** FAIL. **Step 3** 구현. **Step 4** `flutter analyze && flutter test`.
- [ ] **Step 5** 시뮬레이터(라이트·다크): 크리에이터·광고주 대화 목록, 오퍼 방 하나, 보관함. `shots/task7/`.
- [ ] **Step 6** 커밋 `feat: 대화·보관함·회고에서 메시지 요청과 브랜드 갈래를 지움`

완료 기준: 시험 통과, 스크린샷, 검토 통과.

### Task 8: `negotiation` 삭제, `canvas_text`를 `core/ui`로

**Files:**
- Create: `app/lib/core/ui/canvas_text.dart` — `negotiation/presentation/widgets/canvas_text.dart`의 `TextStyle canvasText(...)`를 서명 그대로 옮김.
- Modify (import만): `keep/presentation/pages/{keep_entry_edit_sheet,keep_list_page}.dart:13`, `retrospective/presentation/pages/retrospective_page.dart:21`, `production/presentation/pages/{draft_review_page,draft_upload_page,production_guide_page}.dart`, `production/presentation/widgets/{blog_body_view,comment_composer,comment_list,comment_scrubber,draft_pill_button,draft_video_player,guide_columns,image_pager,scene_editor,version_switcher}.dart`.
- Delete: `app/lib/features/negotiation/**`, `app_router.dart:31-36,254-272,321-326,400-425`(`/collaborations/:id/{terms,progress,agreement,terms/propose,contract}`, `/brand/collaborations`가 남았으면), `app_routes.dart:172-205,214-219`(`collaborationTerms*`, `collaborationAgreement*`, `collaborationContract*`, `collaborationProgress*`, `fromAgreement`, `fromProgress`), `main.dart:50-51,229-231`.
- Test: 삭제 `app/test/features/negotiation/**`(17). 새로 `app/test/core/ui/canvas_text_test.dart`.

- [ ] **Step 1** 시험:
  - `test('canvasText keeps the given size and weight on the canvas font')` — 옮기기 전 값과 같은 `fontSize`·`fontWeight`·`fontFamily`.
  - `test('no file outside lib/features/negotiation imports it')`는 두지 않는다(폴더가 없어짐). 대신 `flutter analyze` 무오류가 기준.
  - `testWidgets('has no collaboration terms, agreement, contract or progress route')` — 경로 목록에 네 패턴 없음.
- [ ] **Step 2** FAIL. **Step 3** 옮기고 지움(Task 6·7 뒤라 남은 import는 라우터·main·`canvas_text` 사용처뿐이어야 한다. 다른 import가 나오면 그 갈래를 이 작업에서 지우고 진행 기록에 적는다).
- [ ] **Step 4** `flutter analyze && flutter test`.
- [ ] **Step 5** 커밋 `feat: 조건 협의·계약·브랜드 진행 화면을 지우고 캔버스 글꼴을 core/ui로 옮김`

완료 기준: 시험 통과, 검토 통과.

### Task 9: production 휴면(앱 쪽) + 지운 생성 이름을 부르지 않음 지키기

**Files:**
- Delete(설계 6.2.4 앱 표 "지움"): `app/lib/features/production/data/api_production_repository.dart`, `domain/production_repository.dart`, `presentation/pages/{draft_review_page,draft_upload_page,production_guide_page}.dart`, `presentation/viewmodels/{draft_review_view_model,draft_upload_view_model,production_guide_view_model}.dart`, `presentation/draft_arrival.dart`, `presentation/production_text.dart`(남는 위젯이 쓰지 않으면), `app_router.dart:37-40,273-320`(가이드·초안 라우트 6개), `app_routes.dart:221-259`, `main.dart:52-59,232-260`(`productionRepositoryProvider`, `draftMediaPicker`·`draftUploadSessionStore`·`draftUploader` 연결 — 휴면이라 연결하지 않는다).
- Keep(휴면): `data/{image_picker_draft_media_picker,supabase_resumable_draft_uploader,upload_support}.dart`, `domain/{draft_media_picker,draft_upload_session,draft_uploader,draft_version,draft_overview}.dart`, 위젯 `draft_confirm_sheet`(대화방이 씀), `draft_playback`, `revision_confirm_sheet`, `canvas_text`만 쓰던 위젯들. `draft_comment.dart`·`production_guide.dart`·`progress_action.dart`는 `flutter analyze`로 남는 위젯이 필요로 하면 남기고 아니면 지운다(설계 6.2.4 [추정]의 결정). 남는 파일 머리에 한 줄: `// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.`
- Create: `app/test/architecture/retired_brand_api_test.dart`.
- Test: 삭제 `app/test/features/production/{api_production_repository_test,draft_approval_page_test,draft_notification_entry_test,draft_review_page_test,draft_review_view_model_test,draft_upload_page_test,draft_upload_view_model_test,guide_page_test,guide_view_model_test,review_harness,fake_production_repository}.dart` 와 남는 파일이 쓰지 않는 픽스처. 남김 `tus_uploader_test.dart`, `draft_upload_already_uploaded_test.dart`·`draft_text_test.dart`·`guide_rules_test.dart`(대상이 남을 때만).

**Interfaces:**
- Produces: `retired_brand_api_test.dart`가 `app/lib/**/*.dart`를 읽어 아래 이름이 **단어 경계로** 하나도 없음을 확인한다(통합 2 Task 11 재생성 뒤에도 앱이 컴파일되는 근거). 목록은 설계 6.2.3·5.3에서 왔고, 통합 2가 더 지우면 그 계획이 목록에 더한다:
  `BrandsApi`, `CampaignsApi`, `TermsApi`, `ContractsApi`, `DraftsApi`, `GuidesApi`, `CollaborationDraftsApi`, `ProposalInboxApi`, `getCampaignDetail`, `getCreatorCard`, `listCreatorRecommendations`, `listReceivedProposals`, `createInquiry`, `compareCandidates`, `dropCollaboration`, `acceptMessageRequest`, `declineMessageRequest`, `listTermsProposalInbox`, `brandContract`, `maxByCommissioner.brand`, `brandProgress`, `campaignBudgetLeft`, `BrandUsageRights`, `TermsVersionModel`, `KeepCounterpartKind.BRAND`, `KeepNextActionKind.LIKE_CAMPAIGN`, `NewProposalRecipientKind.BRAND`, `ConversationSection.REQUEST`(메시지 요청 묶음 — Task 7은 방을 `status`로만 거른다).
  (`ContentDraftsApi`는 가게 등록의 것이라 `\bDraftsApi\b`에 걸리지 않는다.)

- [ ] **Step 1** 시험:
  - `test('app code calls none of the generated names the server merge removes')` — 위 목록, 걸린 파일과 줄을 실패 메시지에 보인다.
  - `testWidgets('has no guide or draft route')` — `/collaborations/:id/guide`, `/collaborations/:id/drafts…`, `/drafts/:draftId` 없음.
  - `tus_uploader_test.dart` 무변경 통과.
- [ ] **Step 2** FAIL(지킴 시험은 Task 9 전 코드에서 실패해야 한다 — 먼저 시험만 넣고 실패를 본다). **Step 3** 지우고 휴면 주석. **Step 4** `flutter analyze && flutter test`.
- [ ] **Step 5** 커밋 `feat: 앱의 가이드·초안 검토 화면을 지우고 올리기 기반만 휴면으로 남김`

완료 기준: 지킴 시험 포함 전체 통과, 검토 통과.

### Task 10: 데모의 브랜드 역할과 브랜드 화면 삭제 (소유자 답, 10장)

**시작 전 소유자 확인** — Step 1의 목록.

**Files:**
- Modify: `app/lib/features/demo/demo_role.dart:8-17,70-90,117-130,146,182-197`(`DemoRole.brand`, `_storeAndBrand` → 가게 묶음으로 합침, `_brandOnly`, `_brandAndCreator` → 크리에이터 묶음으로, 브랜드 되돌림 표 삭제), `demo_paths.dart:13-29,88-89,203-228,265-290`(지운 화면의 상수·`all`·캔버스 이름), `g1/g1_routes.dart:15-22`, `g4/g4_routes.dart:28-29`, `g6/role_page.dart:37-43`(A1 카드 셋 → 둘: 광고주·크리에이터. 광고주 카드 문구는 Task 2와 같은 `[제안]` 문자열), `shared/demo_role_nav.dart:38-`, 브랜드 갈래가 있는 화면 `g1/g1_ui.dart:132,137`, `g2/{agreement_page,chat_thread_page,contract_page}.dart`, `g3/review_page.dart:40,73`, `g4/reels_page.dart:311`, `g7/{notify_page,notify_settings_page,settings_page}.dart`, `g8/{budget_page,metrics_page,proposals_page,review_send_page}.dart`.
- Delete(추천 목록): `g1/{brand_discover_page,pass_page,likes_page,compare_page,match_page,terms_page}.dart`, `g4/creator_view_page.dart`.
- 지운 화면을 가리키던 남은 링크(`Main.dc.html`, `Pass.dc.html`, `Likes.dc.html`, `Match.dc.html`, `Terms.dc.html`, `NCreatorView.dc.html` — `g6/role_page.dart:148`, `g6/bidding_page.dart:109`, `g7/notify_page.dart:43,144`, `g8/states_page.dart:31,38`, `g2/agreement_page.dart:460`, `g5/store_home_page.dart:59,69,459`, `g4/reels_page.dart:234`, `g3/creator_discover_page.dart:1007-1019`, `g3/campaign_page.dart:63`)는 `demo_role.dart`에 표 하나(`_retired`: 캔버스 이름 → 역할별 대체 화면)를 두어 보낸다. 대체: 가게 → `storeHome`(B5는 기존처럼 `creatorProfile`), 크리에이터 → `creatorDiscover`(관심은 `keepList`, 서로 관심은 `chat`, 조건 협의는 `proposal`), 역할 없음 → `role`.
- 남기는 것(지우지 않음, 소유자 확인 뒤 별도): 크리에이터가 보는 캔버스의 브랜드 계약 화면 `campaign`, `progress`, `review`, `guide`, `agreement`, `contract`. 이유: 캔버스가 아직 이 화면들을 가지고 있고(캔버스 반영은 소유자), 데모 크리에이터 흐름이 이어져 있다.
- Test: `app/test/demo/*.dart`의 `DemoRole.brand` 시험 삭제(`demo_delivery_test.dart:160,183`, `demo_discovery_profile_test.dart:569-590`, `demo_naver_search_test.dart:365`, `demo_navigation_test.dart:91-214`, `demo_offer_room_test.dart:188-294`, `demo_role_content_test.dart:115-133`), 가게·크리에이터 시험 무변경.

- [ ] **Step 1** 지울 화면 목록(위 Delete)과 남길 목록을 소유자에게 보이고 확인받는다.
- [ ] **Step 2** 시험:
  - `test('demo roles are store and creator only')`.
  - `test('every canvas link resolves to an existing demo route for every role and no role')` — 모든 화면의 캔버스 링크를 모아 `demoResolvePath`의 결과가 라우터에 있는 경로, `demoRedirectFallbacks`는 비어 있음.
  - `testWidgets('demo A1 shows two cards with the advertiser copy')`.
  - `demo_screens_render_test.dart`가 남은 모든 경로를 라이트·다크로 그린다(지운 경로는 `DemoPaths.all`에서 빠짐).
- [ ] **Step 3** FAIL. **Step 4** 구현. **Step 5** `flutter analyze && flutter test`.
- [ ] **Step 6** 시뮬레이터: `flutter run -t lib/main_demo.dart -d A45ED678-1E3E-44DB-A804-C7D5EEE74127`, A1·가게 홈·크리에이터 발견 라이트·다크. `shots/task10/`.
- [ ] **Step 7** 커밋 `feat: 시연 앱에서 브랜드 역할과 브랜드 전용 화면을 지움`

완료 기준: 시험 통과, 스크린샷, 검토 통과.

### Task 11: "사장님" → "광고주" (M2, Q4 (가))

**Files (설계 6.3.4 표, 줄 다시 확인함):**
- `app/lib/features/collaboration/presentation/collaboration_text.dart:46` `광고주 확인을 기다려요`, `:62` `광고주가 확인했어요`(`:56` 주석의 문구도 맞춤)
- `keep/presentation/keep_text.dart:95`, `discovery/presentation/creator_discovery_text.dart:50`, `store_browse/presentation/pages/store_detail_page.dart:45` → `지원했어요. 광고주가 고르면 오퍼가 도착해요.`
- `store_browse/presentation/pages/store_detail_page.dart:51`, `proposals/presentation/pages/counter_proposal_page.dart:190` → `광고주의 답을 기다리고 있어요.`
- `offers/presentation/pages/received_offers_page.dart:49`, `proposals/presentation/pages/proposal_detail_page.dart:65` → `광고주가 결제하면 알려드릴게요.` (제안 상세는 크리에이터가 수락한 뒤에만 보이는지 Step 1 시험으로 확인; 광고주 쪽에 보이면 그 갈래는 그대로)
- `creator_profile/presentation/pages/creator_profile_setup_page.dart:265` → `광고주에게 이 이름으로 보여요.`
- `featured_posts/presentation/featured_posts_text.dart:8` → `광고주에게 가장 먼저 보여요. 최대 ${FeaturedPostLimits.maxPosts}개, 언제든 바꿀 수 있어요.`
- `view_report/presentation/pages/view_report_page.dart:50` — 보는 사람이 크리에이터일 때만 `광고주에게 환불`(새 상수), 광고주 본인은 `사장님께 환불` 그대로. `store_result/presentation/pages/store_result_page.dart:43`(G1, 광고주 본인 화면)은 그대로. (설계 [확인 필요] 두 개를 이렇게 정함)
- 그대로: `store_home_page.dart:36,48`, `trial_compare_page.dart:35`, `trial_info_page.dart:25`, `demo/**`.
- Test: 각 기능의 `*_text_test.dart`·페이지 시험에서 바뀐 문자열 기대값만 고침.

- [ ] **Step 1** 시험:
  - `testWidgets('creator F4 says the refund goes to the advertiser')` / `testWidgets('store F4 keeps the canvas refund label')`.
  - `testWidgets('the accepted note shows only to the creator')`.
  - 각 문자열 기대값 교체(`collaboration_text_test`, `keep_text_test`, `received_offers_text_test`, `counter_proposal_text_test`, `store_detail`·`creator_profile_setup`·`featured_posts` 시험).
  - `test('no creator-facing copy calls the counterpart 사장님')` — 위 파일 목록의 한 줄 따옴표 문자열에 `사장님`이 없음(그대로 두는 파일 제외).
- [ ] **Step 2** FAIL. **Step 3** 교체. **Step 4** `flutter analyze && flutter test`.
- [ ] **Step 5** 서버가 내려 주는 문구 목록: 시뮬레이터·코드에서 크리에이터 화면에 그대로 보이는 서버 문구 중 "사장님/가게 계정"이 든 것(예: `가게 계정만 쓸 수 있어요.`)을 진행 기록에 표로 남긴다(통합 2 몫, 설계 11장). 앱은 고치지 않는다.
- [ ] **Step 6** 시뮬레이터(크리에이터, 라이트·다크): D2 가게 상세(지원 뒤), A6 수락 뒤, A7 납품 확인 대기, F4 크리에이터. `shots/task11/`.
- [ ] **Step 7** 커밋 `feat: 크리에이터가 보는 상대 호칭을 광고주로 바꿈`

완료 기준: 시험 통과, 스크린샷, 서버 문구 목록, 검토 통과.

### Task 12: 문서

**Files:**
- `docs/superpowers/specs/2026-11-11-collaboration-common-model.md` — 머리(`:11-17` 다음)에 "**2026-11-26 개정 (광고주 통합).**" 문단(설계 6.4.1 원칙: 지우지 않고 취소선 + "(2026-11-26, 광고주 통합 M<번호>)"). 이 계획이 고치는 줄: 245-249(8장, 광고주 하트 규칙만), 300-308(14장 하단 메뉴 브랜드 줄 취소선, 사장님 줄 이름 "광고주(역할 값 `STORE`)", 크리에이터 협업 탭의 "진행 단계(브랜드)" 취소선), 312-321(찾는 화면 전환 브랜드 줄·B5 브랜드용 취소선), 323(A1 문장 아래 대체 한 줄). 나머지 줄은 통합 2 Task 12.
- 6.4.2 대체됨 표시 4건: `specs/2026-11-11-brand-discovery-matching-design.md`·`plans/2026-11-11-brand-discovery-matching.md`, `specs/2026-11-11-chat-agreement-contract-design.md`·그 계획, `specs/2026-11-11-production-review-retro-design.md`·그 계획, `specs/2026-11-23-meeting-1119-followup-design.md` 3.9 — 문구는 설계 6.4.2 표 그대로.
- 6.4.3 중 이 계획 몫: `specs/2026-11-11-tech-stack-design.md:11,22,118,191`, `specs/2026-11-12-store-flow-revision-design.md`(6곳), `specs/2026-11-25-meeting-1123-discovery-profile-design.md`(11곳). 줄은 `grep -n "브랜드"`로 다시 잡는다.
- 진행 기록에 통합 2 전달 사항 세 줄(옛 브랜드 계정 식별, 03 서버 목록, 서버 문구 목록).

- [ ] **Step 1** 고친다. **Step 2** 검토자가 설계 6.4.1·6.4.2 표와 대조(빠진 줄, 이 계획 몫 밖의 줄을 고쳤는지).
- [ ] **Step 3** 커밋(문서 파일 경로만 `git add`) `docs: 광고주 통합 1에 맞춰 공통 모델의 앱 쪽 줄과 대체된 설계를 표시함`

완료 기준: 검토 통과.

### 계획 끝

- [ ] 전체 `cd app && flutter analyze && flutter test` 통과 출력을 진행 기록에.
- [ ] 소유자에게 push 확인(태그 `before-advertiser-merge` push는 따로 묻는다).

---

## 자기 검토 (작성자)

- **설계 대조:** 6.3.1(Task 1·3·4·5·6·7·10), 6.3.2(Task 3~9), 6.3.3(Task 1·2), 6.3.4(Task 11), 6.2.4 앱 표(Task 9), 6.4 앱 몫(Task 12), 6.7.2(각 작업 시험), 9장 선행 조건(시작 전), 10장 답(Q1 → Task 5, Q4 → Task 11, 데모 → Task 10, 두 파일 → 시작 전 4번), 11장 서버 문구(Task 11 Step 5). 6.3.2의 `negotiation` 공용 조각 넷 중 실제로 공용인 것은 `canvas_text` 하나였다 — `terms_text`·`brand_usage_rights`·`negotiation_repository`(`DropReason`)를 쓰는 곳은 모두 브랜드 갈래라 갈래와 함께 지운다(Task 3·6·7) [코드: import grep].
- **이름 일관성:** `CreatorInterestsRepository.fetchAppliedStores/fetchSentProposals`(Task 5만), `ProposalParty { store, creator }`(Task 3 → 6), `DiscoveryTargetKind { creator, store }`(Task 4), `canvasText`(Task 8 → 9의 휴면 위젯).
- **열린 것:** 03 서버 목록(소유자·통합 2), 데모의 크리에이터 쪽 브랜드 계약 화면(Task 10에서 남김, 소유자 확인).
