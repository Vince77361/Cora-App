# 11/23 회의 협업 규칙 1 — 합의 납품일과 납품 확인 후 지급 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] **Step N**`) syntax for tracking. 구현 에이전트는 **Sonnet 5.5, effort high**로 띄운다. 작업마다 구현 하나 + 검토 하나.

**Goal:** 가게 오퍼의 판본에 합의 납품일을 더해 제출 기한(지금 결제 후 14일 고정)을 그 날짜로 정하고, 링크 제출 뒤 사장님의 "납품 확인"(48시간 무응답이면 자동)이 있어야 정산·종료되게 한다. 제공 혜택만 오퍼의 "제출 즉시 `SETTLED`"를 "확인 때 `SETTLED`"로 바꾼다. 납품 이의는 협업을 멈추고 운영 명령 `resolve-delivery`로 끝낸다.

**Architecture:** 단계(`stage`) 값을 더하지 않는다. 링크 제출 트랜잭션이 새 표 `delivery_confirmations`에 `PENDING` 행을 만들고(제공 혜택만도 `FUNDED → COUNTING`), 확인·자동 확인·이의는 정산 모듈(`api/src/settlements`)의 새 `DeliveriesService`가 한다. 정산 작업(`settle`)과 고정 현금 한 걸음 정산은 돈을 옮기기 전에 관문(`assertDeliveryConfirmed`)을 지난다: 행 없음 = 확인됨(옛 협업), 기한 지난 대기 = 그 자리 자동 확인. 납품일은 `offer_versions.delivery_due_date`(NULL = 결제 후 14일)이고 `submitDueAt` 계산을 순수 함수 하나(`submitDueAtFor`)로 모은다. 되돌리는 스위치 `DELIVERY_CONFIRMATION_ENABLED`.

**Tech Stack:** 앞 계획들과 같다. 새 패키지 없음.

**Spec:** `docs/superpowers/specs/2026-11-25-meeting-1123-collab-rules-design.md` 3·4장(Ruling R1~R9, 교차 검토로 더한 R18·R19·R22) · 우선 규칙: `2026-11-11-collaboration-common-model.md` 1·2·24장(2026-11-25 개정) · 상위: `2026-11-12-store-flow-revision-design.md`, `2026-11-11-payment-escrow-payout-design.md`

**선행 조건:** 공통 기반, 2~6번 계획, 가게 흐름 개정, 11/19 회의 반영, 네이버 가게 찾기, SNS 성과 1단계가 `main`에 있다.

**다음 계획:** `2026-11-25-meeting-1123-collab-rules-2.md`(제안 대화방·읽음·면책·예약). 이 계획이 끝난 뒤 실행한다(둘 다 `offers.service.ts`를 고친다).

**실행 방식(교차 검토 C-2):** 기본은 **직렬**이다. 다른 계획((나) 탐색·프로필, (다) 관리자 웹)과의 병렬은 **소유자가 승인한 worktree + 별도 테스트 스키마(`cora_test_pN`)일 때만** 한다. 같은 `main` 폴더·같은 `cora_test`·같은 개발 DB에서 두 세션이 `schema.prisma`를 고치지 않는다. **`prisma migrate dev`는 쓰지 않는다**(같은 폴더면 남의 미커밋 모델을 자기 마이그레이션에 넣고, 개발 DB에 다른 쪽 마이그레이션이 먼저 적용돼 있으면 drift로 보고 DB 리셋을 묻는다). 마이그레이션 SQL은 손으로 쓰거나 `yarn prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script`로 만든 뒤 눈으로 고친다. **적용은 조율 세션이 정한 순서로 `yarn prisma migrate deploy`로만** 한다. 폴더 이름의 시각은 커밋 순서와 같게 매긴다.

## 소유자 준비·승인

| 단계 | 필요한 것 |
|---|---|
| 시작 전 | 설계 9장 Q1(납품 확인 범위)·Q2(불인정 때 수수료)의 답. 답이 없으면 추천안(가게 오퍼 전부, 수수료 전액 환급)으로 진행한다(브리프의 사전 결정) |
| Task 1 | `cora_test`·개발 DB를 쓰는 마이그레이션은 조율 세션의 허락 뒤 |
| push | 계획이 끝나면 소유자 확인 뒤 한 번 |

## DB·마이그레이션 영향 (모두 additive)

| 변경 | 내용 |
|---|---|
| `offer_versions.delivery_due_date` | `DATE NULL`. NULL = 결제 후 14일 |
| enum `delivery_status` | `PENDING`, `CONFIRMED`, `DISPUTED` |
| enum `delivery_dispute_reason` | `LINK_BROKEN`, `NOT_AS_AGREED`, `POST_REMOVED`, `OTHER` |
| 새 표 `delivery_confirmations` | `id`, `collaboration_id`(유일, FK), `status`, `confirm_due_at`, `confirmed_at`, `confirmed_by`(`settlement_confirmer`), `dispute_reason`, `dispute_note`(CHECK ≤ 200자), `disputed_at`, `created_at`, `updated_at`, `deleted_at`. **RLS 켬, 정책 없음** |
| enum `notification_kind` | 값 추가 `DELIVERY_CONFIRM_REQUESTED`, `DELIVERY_CONFIRMED`(`ALTER TYPE "notification_kind" ADD VALUE …`, 기존 `20261122143214_draft_reminder_notifications`와 같은 방식. 같은 마이그레이션 안에서 그 값을 쓰지 않는다) |
| 백필 | 없음. 옛 협업은 행이 없고 "확인됨"으로 본다 |

- 직접 SQL에 `public.`을 쓰지 않는다.
- 되돌리기: 스키마는 그대로 두고 `DELIVERY_CONFIRMATION_ENABLED=false`(설계 R9).

## `cora_test` 독점이 필요한 단계

`yarn test:db`, `yarn test:e2e`, `yarn prisma migrate deploy`를 돌리는 단계: Task 1, 3, 4, 5a, 5b, 6, 7, 8. 허락 전에는 SQL을 쓰고 `yarn prisma generate`, 타입 검사, DB 없는 단위 시험까지만 한다. `migrate dev`는 어느 단계에서도 쓰지 않는다(머리의 "실행 방식").

## 다른 계획과 겹치는 파일·인터페이스

| 파일·인터페이스 | 이 계획 | 겹치는 계획 | 규칙 |
|---|---|---|---|
| `api/src/offers/offers.service.ts`, `offers.repository.ts`, `dto/*version*` | 판본 날짜 칸, 수락 검사 | (가) 계획 2(방 열기·읽음) | 이 계획 먼저. 계획 2는 이 계획이 끝난 뒤 |
| `api/src/ops/commands/command-specs.ts`, `ops.service.ts`, `ops-format.ts`, `ops.runner.ts`(`dispatch` switch `:79-125`) | `resolve-delivery`(명세 + `dispatch`의 `case`), `resume`의 이의 거절·확인 대기 재개, `show` 한 줄 | (나) 탐색·프로필 T4(`clear-creator-text`, `target`에 `user`), (다) 관리자 웹 T4·T8(`post-note`, 운영자 칸, `OpsActor`·`execute` 모양) | **세 계획이 같은 `dispatch` switch와 명세 배열을 고친다.** 같은 시각에 고치지 않는다. 먼저 들어간 쪽 뒤에 이어 쓴다. (다)가 `OpsActor` 모양을 바꾸면 이 계획의 새 메서드도 그 모양을 받는다. (다)의 "납품 인정/불인정" 버튼은 이 계획의 명령을 부른다(설계 8.1) |
| `api/src/notifications/notification-catalog.ts` | 새 종류 둘 | (다) `OPERATOR_NOTE` 푸시 | 목록에 줄만 더한다 |
| `api/src/settlements/job-keys.ts`(`haltJobKeys`) | 자동 확인 키 추가 | 없음 | |
| `api/src/app-config/*`(`GET /config`) | `deliveryConfirmationEnabled` | (가) 계획 2(면책 문구) | 줄만 더한다 |
| 앱 `features/collaboration/**` | A7·S19 납품 상태 | 없음 | |
| 앱 `features/offer_terms/presentation/pages/review_send_page.dart`(F2), `features/proposals/**`(F6·제안 상세) | 납품일 줄 | (가) 계획 2(상대가 봤어요, 대화하기, 면책) | 이 계획 먼저 |
| 앱 `features/payment/presentation/pages/store_payment_page.dart`(A8) | 납품일 줄 | (가) 계획 2(면책) | 이 계획 먼저 |

## Global Constraints

앞 계획들의 Global Constraints가 모두 적용된다. 이 계획에서 더해지는 것:

- **돈 규칙이다.** 장부(`ledger_entries`)를 옮기는 코드는 바꾸지 않는다. 바뀌는 것은 "언제 옮겨도 되는가"(관문)와 "제출 기한이 언제인가"뿐이다. 관문을 지나지 않고 `ESCROW → CREATOR_PAYABLE`이 움직이는 길이 하나라도 있으면 그 작업은 실패다.
- 이 계획은 직렬로 돈다(머리의 "실행 방식"). 그래도 작업 트리에 남의 미커밋 변경이 있을 수 있으니 내가 만든 파일만 `git add <경로>`로 올린다(`git add -A`·`git commit -a` 금지). 작업 트리의 `app/test/features/production/draft_upload_view_model_test.dart` 같은 남의 변경은 건드리지 않는다.
- 비밀값 파일(`api/.env`, `app/config/dev.json`)을 읽지 않는다. 새 환경 키는 `api/.env.example`에 이름만 적는다.
- 새 화면 문구는 설계의 `[제안]` 문구를 그대로 쓴다. 기존 화면의 다른 부분은 바꾸지 않는다. 새 줄·상자·시트는 `core/theme` 토큰과 공용 위젯으로만 만든다.
- 화면 확인은 iPhone 15 Pro 시뮬레이터(A45ED678-1E3E-44DB-A804-C7D5EEE74127) 한 대로, 라이트·다크 둘 다. 화면에 넣는 전화번호는 `010-0000-XXXX`만.
- 시각은 `Clock`으로 주입받는다. 시험에는 손으로 쓴 `Fake*`를 쓴다.
- 커밋은 작업마다 한국어 conventional commit 하나, `main`에 직접. push하지 않는다.

## Review Focus

1. **확인 전 지급** — `settle`, 고정 현금 한 걸음 정산, F4 `confirm`/`autoConfirm`, 운영 `resume-settlement`·`force-payout` 가운데 납품 `PENDING`·`DISPUTED`에서 장부가 움직이는 길이 없는가. 운영 명령은 운영자의 명시적 결정이라 관문을 지나지 않아도 된다(설계 4.4) — 그 예외가 코드 주석과 시험에 있는가. (T5a, T6)
2. **돈이 영영 묶임** — 자동 확인 작업이 빠져도 `settle`이 풀어 주는가. 정산 작업이 없는 제공 혜택만 협업이 읽을 때 풀리는가. 확인 대기 중 신고로 멈춘 협업을 `resume`이 다시 올리는가(설계 4.3.1, R18). 제공 혜택만 협업이 `COUNTING`에 남지 않는가. (T5a, T5b, T7)
3. **옛 협업이 바뀜** — 배포 전에 제출한 `COUNTING` 협업(행 없음)이 옛 규칙 그대로 정산되는가. 날짜 없는 판본의 `submitDueAt`이 정확히 14일인가. (T2, T5a)
4. **기한 경계** — 납품일 그날 23:59:59.999 KST까지 제출을 받고 그 뒤로 거부, 미제출 환급이 정확히 그 시각에 도는가. 수락·결제의 여유 검사. (T2, T3)
5. **동시성** — 사장님 확인과 자동 확인, 확인과 이의, 이의와 정산 작업이 겹칠 때 한 번만 이기고 진 쪽이 409/무동작인가. 잠금 순서(협업 → 확인 행)가 기존(오퍼 → 결제 → 협업)과 어긋나지 않는가. (T5a, T5b)
6. **권한** — 남의 협업 404, 크리에이터 403, 브랜드 계약 409. (T5a, T5b)

---

## 파일 구조

| 곳 | 새 파일 / 바뀌는 파일 | 책임 |
|---|---|---|
| `api/prisma/` | `schema.prisma`, `migrations/<ts>_delivery_confirmation/migration.sql` | 칸·표·enum |
| `api/src/offers/` | `delivery-date.ts`(+spec, 순수 규칙), `dto/{send-offer,propose-version,store-proposal,offer-version,proposal-detail}.dto/model.ts`, `offers.service.ts`, `offers.repository.ts`, `offer-versions.repository.ts` | 날짜 받기·검사·사본 |
| `api/src/stores/reward-terms.ts` | `copyOfTerms`·`readTerms`에 `deliveryDueDate` | 협업 사본 |
| `api/src/collaborations/` | `collaboration-stage.ts`(`initialStoreOfferState`), `collaboration-view.ts`, `dto/collaboration.model.ts`, `collaborations.service.ts`, `collaborations.controller.ts` 또는 새 `delivery.controller.ts` | 기한 계산, 모델, API |
| `api/src/payments/payments.service.ts` | `submitDueAt` 계산, 결제 만들 때 여유 검사 | |
| `api/src/settlements/` | 새 `deliveries.service.ts`, `deliveries.repository.ts`(또는 `settlements.repository.ts`에 함수), `jobs/delivery-auto-confirm.handler.ts`, `delivery-rules.ts`(+spec), `submissions.service.ts`, `settlements.service.ts`, `job-keys.ts`, `settlements.module.ts` | 확인 행, 관문, 작업 |
| `api/src/jobs/job-names.ts` | `delivery-auto-confirm` | |
| `api/src/notifications/notification-catalog.ts` | `DELIVERY_CONFIRM_REQUESTED`, `DELIVERY_CONFIRMED` | |
| `api/src/keep/keep-rules.ts` | 납품 불인정 `REFUNDED` → `HALTED_REFUND` | |
| `api/src/ops/` | `commands/command-specs.ts`, `ops.service.ts`, `ops-format.ts` | `resolve-delivery`, `resume` 거절, `show` |
| `api/src/config/env.ts`, `api/src/app-config/*` | `DELIVERY_CONFIRMATION_ENABLED` | 스위치 |
| 앱 `app/packages/cora_api` | 생성물 | |
| 앱 `features/offer_terms/**`, `features/proposals/**`, `features/payment/**`, `features/offers/**` | 납품일 줄·고르기 | |
| 앱 `features/collaboration/**` | `domain/collaboration.dart`, `data/api_collaboration_repository.dart`, `presentation/{collaboration_text,store_collaboration_text}.dart`, `pages/{collaboration_page,store_collaboration_page}.dart`, 새 `widgets/delivery_box.dart`, `widgets/delivery_dispute_sheet.dart`, `viewmodels/store_collaboration_view_model.dart`(있으면) | A7·S19 |

---

### Task 1: 서버 — 스키마와 마이그레이션

**Files:**
- Modify: `api/prisma/schema.prisma`(`OfferVersion.deliveryDueDate`, `DeliveryConfirmation` 모델, enum 둘, `Collaboration.deliveryConfirmation` 관계, `NotificationKind`에 `DELIVERY_CONFIRM_REQUESTED`·`DELIVERY_CONFIRMED`)
- Create: `api/prisma/migrations/<ts>_delivery_confirmation/migration.sql`
- Test: `api/test/db/delivery-confirmation.db-spec.ts`

- [ ] **Step 1** 시험 먼저: 
  - `it('stores a null delivery due date for an old offer version')`
  - `it('allows one delivery confirmation per collaboration')`
  - `it('rejects a dispute note longer than 200 characters')`
  - `it('enables row level security on delivery_confirmations without policies')`(기존 `rls.db-spec.ts` 방식)
  - `it('accepts the two delivery notification kinds')`(`notifications` 행에 두 값을 넣어 본다)
- [ ] **Step 2** 스키마·SQL 작성(설계 4.9). `public.` 금지.
- [ ] **Step 3** `yarn prisma generate`(DB 안 씀), 타입 검사. 허락 뒤 조율 세션이 `yarn prisma migrate deploy`로 적용하고 `yarn test:db -- delivery-confirmation`. `migrate dev` 금지.
- [ ] **Step 4** 커밋 `feat: 합의 납품일 칸과 납품 확인 표를 더함`

완료 기준: db 시험 통과 출력, 검토 통과.

### Task 2: 서버 — 납품일 규칙(순수 함수)

**Files:**
- Create: `api/src/offers/delivery-date.ts`, `delivery-date.spec.ts`
- Modify: `api/src/collaborations/collaboration-stage.ts`(`initialStoreOfferState`가 `submitDueAtFor` 사용), `collaboration-stage.spec.ts`

내용: `submitDueAtFor(deliveryDueDate: string | null, fundedAt: Date): Date`(날짜면 그날 KST 23:59:59.999, 아니면 +14일), `validateDeliveryDateForVersion(date, now)`(오늘+4일~60일), `deliveryLeadOk(date, now, minMs)`(수락 4일·결제 24시간). 상수 `DELIVERY_MIN_LEAD_DAYS = 4`, `DELIVERY_MAX_DAYS = 60`, `PAYMENT_MIN_LEAD_HOURS = 24`. KST 계산은 `common/kst`의 기존 함수를 쓴다.

- [ ] **Step 1** 시험:
  - `it('falls back to fourteen days after funding when no date was agreed')`
  - `it('ends the agreed date at 23:59:59.999 Korea time')`
  - `it('accepts a version date from four to sixty days ahead in Korea time')`
  - `it('rejects a version date closer than four days or beyond sixty days')`
  - `it('refuses acceptance when fewer than four days remain to the agreed date')`
  - `it('refuses payment when fewer than twenty four hours remain to the agreed date')`
  - `it('treats a missing date as always within the lead time')`
  - 기존 `collaboration-stage.spec.ts`의 식사권만 시작 상태 시험이 그대로 통과하는지
- [ ] **Step 2** 구현. **Step 3** `yarn test -- delivery-date collaboration-stage`. **Step 4** 커밋 `feat: 합의 납품일로 제출 기한을 정하는 규칙을 더함`

완료 기준: 단위 시험 통과 출력, 검토 통과.

### Task 3: 서버 — 판본에 납품일 받기, 수락 검사, 협업 사본

**Files:**
- Modify: `api/src/offers/dto/send-offer.dto.ts`, `propose-version.dto.ts`, `store-proposal.dto.ts`(선택 `deliveryDueDate: 'YYYY-MM-DD' | null`), `dto/offer-version.model.ts`, `dto/proposal-detail.model.ts`, `dto/received-offer.model.ts`, `offers.service.ts`(`send`, `proposeVersion`, `proposeToStore`, `accept`), `offers.repository.ts`, `offer-versions.repository.ts`, `api/src/stores/reward-terms.ts`(`copyOfTerms`/`readTerms`)
- Test: `api/test/offers.e2e-spec.ts`, `api/test/proposals.e2e-spec.ts`, `api/src/stores/reward-terms.spec.ts`

- [ ] **Step 1** 시험:
  - `it('saves the agreed delivery date on each new version')`
  - `it('leaves the delivery date empty when the sender does not choose one')`
  - `it('rejects a version whose delivery date is too close or too far with 400')`
  - `it('refuses to accept a version whose delivery date is now fewer than four days away')`
  - `it('copies the accepted delivery date into the collaboration terms')`
  - `it('reads an old terms copy without a delivery date as null')`
  - `it('gives a voucher only collaboration the agreed date as its submit deadline')`
  - 기존 `offers.e2e-spec.ts:2098` "creates a FUNDED collaboration with a 14 day due date when a voucher-only offer is accepted"가 그대로 통과
- [ ] **Step 2** 구현. 응답 모델에 `deliveryDueDate`. 판본 상세의 "이전 판본과 달라진 항목"에 납품일을 더한다.
- [ ] **Step 3** `yarn test -- reward-terms`, 허락 뒤 `yarn test:e2e -- offers proposals`. `./scripts/gen-api.sh`로 앱 클라이언트 생성.
- [ ] **Step 4** 커밋 `feat: 판본에 합의 납품일을 받고 수락 때 남은 날을 확인함`

완료 기준: 시험 통과 출력, 검토 통과.

### Task 4: 서버 — 결제 승인의 제출 기한과 결제 전 여유 검사

**Files:**
- Modify: `api/src/payments/payments.service.ts`(결제 만들기 검사, 승인 때 `submitDueAt = submitDueAtFor(terms.deliveryDueDate, now)`), `api/src/payments/payments.service.spec.ts`
- Test: `api/test/payments.e2e-spec.ts`

- [ ] **Step 1** 시험:
  - `it('sets the submit deadline to the end of the agreed delivery date when the payment is approved')`
  - `it('schedules the unsubmitted refund at the end of the agreed delivery date')`
  - `it('refuses to create a payment when the agreed delivery date is less than a day away')`
  - 기존 `payments.e2e-spec.ts:755` "schedules the unsubmitted refund 14 days after funding" 통과
- [ ] **Step 2** 구현. 미제출 환급·기한 알림은 `scheduleSubmissionDeadlineJobs`를 그대로 쓴다(값만 바뀜).
- [ ] **Step 3** 허락 뒤 `yarn test:e2e -- payments`. **Step 4** 커밋 `feat: 결제 승인 때 합의 납품일로 제출 기한을 정함`

완료 기준: 시험 통과 출력, 검토 통과.

### Task 5a: 서버 — 링크 제출이 납품 확인을 요청하고, 사장님 확인·48시간 자동 확인

교차 검토 M-11로 옛 Task 5를 둘로 나눴다. 나누는 선은 "커밋마다 시험이 통과한다"(CLAUDE.md)에 맞췄다: 제공 혜택만 협업이 제출 때 `COUNTING`으로 바뀌는 순간 기존 시험 4곳이 깨지므로, 그 시험을 다시 초록으로 만드는 "확인" 길(API + 자동 확인)까지 이 작업에 둔다. 이의와 읽을 때 자가 복구(설계 4.3.1 ②)는 Task 5b, 운영 재개의 자가 복구(4.3.1 ③)는 Task 7.

**Files:**
- Create: `api/src/settlements/deliveries.service.ts`(`requestOnSubmit`, `confirm`, `autoConfirm`), `delivery-rules.ts`(+spec: 상태 전이·권한 순수 함수), `jobs/delivery-auto-confirm.handler.ts`, `api/src/collaborations/delivery.controller.ts`(`POST /collaborations/:id/delivery/confirm`. 또는 `submissions.controller.ts`에 경로 하나)
- Modify: `api/src/settlements/submissions.service.ts`(제공 혜택만 `FUNDED → COUNTING`, 같은 트랜잭션에서 확인 행, 커밋 뒤 자동 확인 작업, 가게 오퍼는 `DELIVERY_CONFIRM_REQUESTED`), `undoSubmission`(행 정리), `job-keys.ts`(`deliveryAutoConfirmJobKey`, `haltJobKeys`에 추가), `api/src/jobs/job-names.ts`, `settlements.module.ts`(`DeliveriesService`를 export — Task 5b의 읽기 복구와 Task 7의 운영 명령이 쓴다), `api/src/notifications/notification-catalog.ts`, `api/src/config/env.ts`(`DELIVERY_CONFIRMATION_ENABLED`, 기본 true), `api/.env.example`, `api/src/main.ts`(시작 검사 옆 `:15-19`에 꺼져 있으면 경고 한 줄. 설계 R9), 새 `api/src/settlements/delivery-startup.ts`(+spec, `deliveryStartupWarnings(env): string[]` 순수 함수)
- Test: `api/src/settlements/delivery-rules.spec.ts`, `api/src/settlements/delivery-startup.spec.ts`, `api/test/deliveries.e2e-spec.ts`(새), `api/test/settlements.e2e-spec.ts`, `api/test/keep-endings.e2e-spec.ts`, `api/test/collaborations.e2e-spec.ts`

동작(설계 4.2): 제출 = 확인 행 `PENDING`(`confirm_due_at = 제출 + 48h`). 확인 = `PENDING → CONFIRMED`(조건부) + 제공 혜택만이면 같은 트랜잭션에서 `COUNTING → SETTLED` + `endings.onEnded`; 커밋 뒤 크리에이터 알림, 자동 확인 작업 취소. 자동 확인 작업도 같은 서비스 메서드(`confirmed_by = AUTO`)를 부른다. 스위치가 꺼져 있으면 행을 만들지 않고 제공 혜택만은 옛 길(`FUNDED → SETTLED`).

- [ ] **Step 1** 시험(새로):
  - `it('asks the owner to confirm the delivery when a link is submitted')`
  - `it('settles a voucher only collaboration when the owner confirms the delivery')`
  - `it('confirms the delivery automatically 48 hours after submission')`
  - `it('lets only one of the owner and the auto confirm win')`
  - `it('returns 404 to a stranger, 403 to the creator and 409 for a brand contract when confirming')`
  - `it('removes the confirmation row when the submission is undone because jobs failed')`
  - `it('keeps the old voucher only path when delivery confirmation is switched off')`
  - `delivery-startup.spec.ts`: `it('warns at startup when delivery confirmation is switched off')`, `it('says nothing at startup when delivery confirmation is on')`
- [ ] **Step 2** 깨지는 기존 시험 고치기(설계 4.8):
  - `settlements.e2e-spec.ts:463` → `it('waits for the owner delivery confirmation before settling a voucher only collaboration')`
  - `keep-endings.e2e-spec.ts:424` → `it('creates completed entries when the delivery of a voucher only offer is confirmed')`
  - `collaborations.e2e-spec.ts:1542` → 확인 단계를 더한다
  - `keep-endings.e2e-spec.ts:980` 근처 기대 단계
- [ ] **Step 3** 구현. 잠금 순서: 협업 → 확인 행. **돈 있는 제출 경로를 트랜잭션으로 바꾼다**(교차 검토 M-17): 지금 `FUNDED → COUNTING`은 트랜잭션 없이 `advance` 한 번이다(`submissions.service.ts:112-118`, 트랜잭션은 제공 혜택만 길 `:119-127`뿐) [코드]. 확인 행을 단계 이동과 같은 트랜잭션에서 만들려면 두 길 모두 `collaborations.transaction(tx => advance(…, tx) + 확인 행 insert)`로 묶는다. 작업 큐 등록(`startCounting`, 자동 확인 작업)은 지금처럼 커밋 뒤에 한다(Redis가 느리면 트랜잭션 제한을 넘긴다). 시험 `it('creates no confirmation row when the submit transition loses a race')`를 Step 1에 더한다.
- [ ] **Step 4** `yarn test -- delivery-rules`, 허락 뒤 `yarn test:e2e -- deliveries settlements keep-endings collaborations`.
- [ ] **Step 5** 커밋 `feat: 링크 제출 뒤 사장님 납품 확인과 48시간 자동 확인을 더함`

완료 기준: 시험 통과 출력(새 시험 + 고친 기존 시험), 검토 통과(Review Focus 1·2·5·6).

### Task 5b: 서버 — 납품 이의와 읽을 때 자가 복구

**Files:**
- Create: `api/src/collaborations/dto/dispute-delivery.dto.ts`
- Modify: `api/src/settlements/deliveries.service.ts`(`dispute`, `settleOverdueOnRead(collaborationIds)`), `delivery-rules.ts`(+spec: `isOverduePending(row, stage, now)`), `api/src/collaborations/delivery.controller.ts`(`POST /collaborations/:id/delivery/dispute`), `api/src/collaborations/collaborations.service.ts`(상세·목록을 읽기 전에 `settleOverdueOnRead`를 부름 — `CollaborationsApiModule`이 이미 `SettlementsModule`을 import하므로 순환 없음 [코드] `collaborations-api.module.ts`)
- Test: `api/src/settlements/delivery-rules.spec.ts`, `api/test/deliveries.e2e-spec.ts`

동작(설계 4.2, 4.3.1 ②): 읽을 때 확인 = `stage = COUNTING`이고 확인 행이 `PENDING`이며 `confirm_due_at ≤ 지금`이면 읽기 전에 `autoConfirm`(Task 5a와 같은 메서드, 조건부 갱신). `HALTED`에서는 하지 않는다. 목록은 페이지의 협업 id를 한 번에 넘긴다(N+1 없음). 이의 = `PENDING → DISPUTED` + `COUNTING → HALTED`(사유 `DELIVERY_DISPUTED`, `stageBeforeHalt = COUNTING`) 한 트랜잭션, 커밋 뒤 `haltJobKeys` 취소(자동 확인 키 포함), 운영자 메일, 양쪽 `COLLABORATION_HALTED`(기존 `haltedNoticeKey`).

- [ ] **Step 1** 시험(새로):
  - `it('halts the collaboration and alerts the operator when the owner disputes the delivery')`
  - `it('refuses a dispute after the confirmation deadline with 409')`
  - `it('refuses a second dispute or a confirm after a dispute with 409')`
  - `it('returns 404 to a stranger, 403 to the creator and 409 for a brand contract when disputing')`
  - `it('cancels the auto confirm job when the delivery is disputed')`
  - `it('confirms an overdue pending voucher only delivery when the collaboration is read')`(자동 확인 작업이 없는 상태로 시계를 48시간 넘긴 뒤 `GET /collaborations/:id` → `SETTLED`, 보관함 줄, 크리에이터 알림 한 번)
  - `it('confirms overdue pending deliveries for a whole page of the collaboration list')`
  - `it('does not confirm on read while the collaboration is halted')`
- [ ] **Step 2** 구현. 잠금 순서: 협업 → 확인 행(Task 5a와 같다).
- [ ] **Step 3** `yarn test -- delivery-rules`, 허락 뒤 `yarn test:e2e -- deliveries`.
- [ ] **Step 4** 커밋 `feat: 납품 이의와 기한 지난 확인 대기의 읽을 때 자동 확인을 더함`

완료 기준: 시험 통과 출력, 검토 통과(Review Focus 2·5·6).

### Task 6: 서버 — 정산 관문

**Files:**
- Modify: `api/src/settlements/settlements.service.ts`(`settle` 안, `settleCounting`의 고정 현금 한 걸음 정산과 계산 만들기 앞), `deliveries.service.ts`(`assertDeliveryConfirmed(collaborationId, context)`), `view-report.service.ts`(F4 `confirm`·`autoConfirm`은 계산이 관문 뒤에서만 생기므로 바꾸지 않는다 — 시험으로 확인)
- Test: `api/test/settlements.e2e-spec.ts`, `api/test/view-report.e2e-spec.ts`, `api/test/db/delivery-gate.db-spec.ts`(**필수** — 설계 4.11 "관문 시험을 db 시험으로". 교차 검토 M-12)

관문 표는 설계 4.3. 운영 명령(`resume-settlement`, `force-payout`, `force-refund`)은 관문을 지나지 않는다(운영자의 결정) — 주석으로 적는다.

- [ ] **Step 1** 시험:
  - `it('does not settle fixed cash before the delivery is confirmed')`
  - `it('auto confirms an overdue pending delivery inside the settle job and then settles')`
  - `it('retries the settle job when the delivery is pending and not yet due')`
  - `it('settles a collaboration submitted before this change without a confirmation row as before')`
  - `it('creates no view report calculation while the delivery is pending')`
  - `it('does nothing for a collaboration halted by a delivery dispute')`
  - 기존 `settlements.e2e-spec.ts:795`·`:821`·`:832`, `view-report.e2e-spec.ts` 전체 통과(설계 4.8: 시계가 7일 넘게 가면 관문이 자동 확인)
  - `delivery-gate.db-spec.ts`(실제 `cora_test` DB, 가짜 저장소 없이):
    - `it('writes no ledger entry while the delivery is pending or disputed')`(`ledger_entries`에 `ESCROW → CREATOR_PAYABLE` 줄이 0개)
    - `it('confirms an overdue pending row exactly once when the settle job and the owner confirm race')`(두 트랜잭션을 동시에 돌려 확인 행 `CONFIRMED` 한 번, 장부 한 벌)
    - `it('treats a collaboration without a confirmation row as confirmed')`
- [ ] **Step 2** 구현. **Step 3** 허락 뒤 `yarn test:e2e -- settlements view-report`, `yarn test:db -- delivery-gate`. **Step 4** 커밋 `feat: 납품이 확인된 협업만 정산하게 함`

완료 기준: e2e와 **db 시험(`delivery-gate`) 둘 다** 통과 출력, 검토 통과(Review Focus 1·2·3).

### Task 7: 서버 — 운영 명령 `resolve-delivery`와 보관함 사유

**Files:**
- Modify: `api/src/ops/commands/command-specs.ts`(`resolve-delivery`: `--collaboration`, `--decision confirm|reject`, `--reason`), `api/src/ops/ops.runner.ts`(`dispatch` switch `:79-125`에 `case 'resolve-delivery'` — 명세만 더하면 "모르는 명령이에요"로 거절된다. 보안 로그 `target`(`:35-42`)은 이미 `collaboration`을 읽으므로 고치지 않는다 [코드]), `ops.service.ts`(confirm: 확인 행 `CONFIRMED(OPERATOR)` + `HALTED → COUNTING` + `rescheduleCounting`, 제공 혜택만은 `HALTED → SETTLED` + `onEnded`; reject: 기존 `forceRefund` 길, 제공 혜택만은 돈 없이 `REFUNDED` + `onEnded`; `resume`은 사유가 `DELIVERY_DISPUTED`면 거절; `resume`이 `COUNTING`으로 돌아갈 때 확인 행이 `PENDING`이면 설계 4.3.1 ③: 제공 혜택만은 `countingEndsAt` 검사(`ops.service.ts:168-175`)를 요구하지 않고, 같은 트랜잭션에서 `confirm_due_at = max(원래, 지금 + 24h)`, 커밋 뒤 자동 확인 작업 재등록, 돈 있는 오퍼는 `rescheduleCounting`이 정산 작업을 `max(지금, countingEndsAt, 새 confirm_due_at)`에), `ops-format.ts`(`show`에 납품 줄), `api/src/keep/keep-rules.ts`(+spec: `EndedCollaboration`에 `deliveryStatus: DeliveryStatus | null`, 가게 `REFUNDED`이고 `deliveryStatus = DISPUTED`면 `HALTED_REFUND`. 설계 R19 — 협업의 `haltedReason`은 `forceRefund`가 종료 갱신에서 지우므로(`ops.service.ts:395-400`) 쓰지 않는다), `keep/keep.repository.ts`(`findCollaboration` `:87-102`의 select에 확인 행 상태), `keep/collaboration-endings.service.ts`(`deliveryStatus`를 넘김). reject는 확인 행을 `DISPUTED`로 둔다
- Test: `api/src/ops/ops.service.spec.ts`, `api/test/ops.e2e-spec.ts`, `api/src/keep/keep-rules.spec.ts`, `api/test/keep-endings.e2e-spec.ts`

- [ ] **Step 1** 시험:
  - `it('confirms a disputed delivery and resumes counting with the remaining jobs')`
  - `it('settles a disputed voucher only collaboration when the operator confirms')`
  - `it('refunds escrow and fee when the operator rejects a disputed delivery')`
  - `it('ends a disputed voucher only collaboration without money when rejected')`
  - `it('refuses resume for a collaboration halted by a delivery dispute')`
  - `it('resumes a voucher only collaboration halted by a report while the delivery is pending')`(신고로 멈춤 → `resume` 성공 → 자동 확인 작업이 다시 올라가고, 작업이 돌면 `SETTLED`)
  - `it('gives the owner at least 24 hours to confirm after a halted collaboration resumes')`
  - `it('schedules the settle job no earlier than the extended confirmation deadline when fixed cash resumes')`
  - `it('records the decision in the audit log and the ledger only once when run twice')`
  - `it('shows the delivery confirmation line in show')`
  - `it('notifies the creator once when the operator confirms a disputed delivery')`(`DELIVERY_CONFIRMED`, 설계 4.5)
  - `it('sends no notification when the operator rejects a disputed delivery')`(`force-refund`와 같다, 설계 4.5)
  - `it('runs resolve-delivery through OpsRunner.execute and logs the collaboration as the target')`(`ops.e2e-spec.ts`의 새 시험은 모두 `OpsRunner.execute`를 거쳐 부른다. 서비스 메서드를 바로 부르지 않는다)
  - `it('maps a store refund after a delivery dispute to HALTED_REFUND')` — **e2e로** 쓴다(`keep-endings.e2e-spec.ts`, 고정 현금 협업): 링크 제출 → 사장님 이의 → `yarn ops resolve-delivery --decision reject`(안에서 `forceRefund` 길을 실제로 지남) → 양쪽 보관함 줄의 사유가 `HALTED_REFUND`. 같은 이름의 `keep-rules.spec.ts` 단위 시험은 규칙 표만 본다. 제공 혜택만 협업의 reject도 같은 사유인지 한 줄 더 본다
  - `it('maps a force refund of a disputed delivery to HALTED_REFUND')`(운영자가 `force-refund`를 바로 쓴 경우, e2e)
  - `it('keeps MISSED_DEADLINE for an unsubmitted refund')`(기존 동작 회귀, `keep-rules.spec.ts`)
- [ ] **Step 2** 구현. **Step 3** `yarn test -- ops keep-rules`, 허락 뒤 `yarn test:e2e -- ops`. **Step 4** 커밋 `feat: 납품 이의를 끝내는 운영 명령 resolve-delivery를 더함`

완료 기준: 시험 통과 출력, 검토 통과.

### Task 8: 서버 — 협업 모델의 납품 칸, 단계 막대, 설정

**Files:**
- Modify: `api/src/collaborations/dto/collaboration.model.ts`(`delivery: { status, confirmDueAt, confirmedAt, confirmedBy } | null`, `terms.deliveryDueDate`), `collaborations.service.ts`(읽기), `collaborations.repository.ts`(확인 행 함께 읽기, N+1 없이), `collaboration-view.ts`(제공 혜택만의 정산 시각 = 확인 시각), `collaboration-view.spec.ts`, `api/src/app-config/*`(`deliveryConfirmationEnabled`)
- Test: `api/src/collaborations/collaboration-view.spec.ts`, `api/test/collaborations.e2e-spec.ts`, `api/test/app-config.e2e-spec.ts`

- [ ] **Step 1** 시험:
  - `collaboration-view.spec.ts:120` → `it('settles a voucher-only offer at the delivery confirmation time')`
  - `it('shows the pending delivery with its auto confirm time to both parties')`
  - `it('returns a null delivery for a brand contract and for a collaboration submitted before this change')`
  - `it('lists active collaborations with their delivery state in one query per page')`
  - `it('tells the app whether delivery confirmation is enabled')`
- [ ] **Step 2** 구현. **Step 3** `yarn test -- collaboration-view`, 허락 뒤 `yarn test:e2e -- collaborations app-config`. `./scripts/gen-api.sh`.
- [ ] **Step 4** 커밋 `feat: 협업 응답에 납품 확인 상태를 더함`

완료 기준: 시험 통과 출력, 검토 통과.

### Task 9: 앱 — 판본의 납품일 줄과 고르기(F2·F6·제안 상세·A6·A8)

**Files:**
- Modify: `app/lib/features/offer_terms/domain/proposal_draft.dart`, `offer_terms/presentation/pages/review_send_page.dart`(F2 "납품일" 줄, 누르면 날짜 고르기), `offer_terms/presentation/viewmodels/proposal_draft_view_model.dart`, `app/lib/features/proposals/domain/offer_version.dart`, `proposals/presentation/pages/{counter_proposal_page,proposal_detail_page}.dart`, `proposals/presentation/proposal_text.dart`, `app/lib/features/offers/presentation/pages/received_offers_page.dart`(A6 한 줄), `app/lib/features/payment/presentation/pages/store_payment_page.dart`(A8 줄)
- Create: `app/lib/features/offer_terms/presentation/widgets/delivery_date_sheet.dart`(날짜 고르기 시트: "결제 후 14일 안" + 달력, 범위는 서버 규칙과 같게)
- Test: `app/test/features/offer_terms/*`, `app/test/features/proposals/{proposal_detail_page_test,counter_proposal_page_test,proposal_text_test}.dart`, `app/test/features/payment/*`

문구는 설계 3.3의 [제안] 그대로: "납품일", "결제 후 14일 안", "{M월 D일}까지", A8 "납품일 {M월 D일}까지 · 지나도 콘텐츠가 없으면 전액 돌려드려요".

- [ ] **Step 1** 시험:
  - `testWidgets('shows fourteen days after payment when no delivery date is chosen')`
  - `testWidgets('lets the sender pick a delivery date only inside the allowed range')`
  - `testWidgets('marks the delivery date as changed when the new version moved it')`
  - `testWidgets('shows the agreed delivery date above the payment amount')`
  - `testWidgets('shows the server message when acceptance fails because the delivery date is too close')`
- [ ] **Step 2** 구현. **Step 3** `flutter test test/features/offer_terms test/features/proposals test/features/payment test/features/offers`, `flutter analyze`.
- [ ] **Step 4** 시뮬레이터(A45ED678)에서 F2·F6·제안 상세·A8을 라이트·다크로 띄워 확인(글자 1.3배 넘침 없음).
- [ ] **Step 5** 커밋 `feat: 제안과 결제 화면에 합의 납품일을 보이고 고르게 함`

완료 기준: 테스트 통과 출력, 시뮬레이터 라이트·다크 확인, 검토 통과.

### Task 10: 앱 — A7·S19 납품 확인 상태, 확인 버튼, 이의 시트

**Files:**
- Modify: `app/lib/features/collaboration/domain/collaboration.dart`(`Delivery` 값, `deliveryConfirmationEnabled`), `data/api_collaboration_repository.dart`(`confirmDelivery`, `disputeDelivery`), `domain/collaboration_repository.dart`, `presentation/collaboration_text.dart`(제출 단계 아래 글, `activeRowSubtitle`의 제공 혜택만 확인 대기와 납품 이의 멈춤 — 설계 4.6, R22), `presentation/store_collaboration_text.dart`, `pages/collaboration_page.dart`, `pages/store_collaboration_page.dart`, 관련 뷰모델
- Create: `presentation/widgets/delivery_box.dart`(S19 상자), `presentation/widgets/delivery_dispute_sheet.dart`
- Test: `app/test/features/collaboration/{collaboration_text_test,collaboration_page_test,store_collaboration_page_test,api_collaboration_repository_test}.dart`, `fake_collaboration_repository.dart`

문구는 설계 4.6의 [제안] 그대로. 단계 막대는 다섯 칸 그대로(R7).

- [ ] **Step 1** 시험:
  - `test('says the creator is waiting for the owner with the auto confirm time')`
  - `test('says the owner confirmed or it was confirmed automatically')`
  - `test('says the team is checking when the delivery is disputed')`
  - `test('says the team is checking in the tab row for a collaboration halted by a delivery dispute')`
  - `test('keeps checking the count in the tab row for a collaboration halted for another reason')`
  - `test('shows waiting for the owner instead of counting for a voucher only collaboration')`
  - `testWidgets('shows the owner the delivery box with the link and two buttons while pending')`
  - `testWidgets('confirms the delivery and hides the box')`
  - `testWidgets('sends a dispute with a reason and an optional note of at most 200 characters')`
  - `testWidgets('hides the delivery box when the server turned confirmation off')`
  - `testWidgets('keeps five steps in the progress bar')`
- [ ] **Step 2** 구현(토큰·공용 위젯만). **Step 3** `flutter test test/features/collaboration`, `flutter analyze`.
- [ ] **Step 4** 시뮬레이터에서 A7(크리에이터)·S19(사장님)의 대기·확인·이의 상태를 라이트·다크로 확인. 개발 서버의 가짜 시계 없이 보려면 시드 협업을 쓴다(시드에 확인 대기 협업 하나를 더하는 것은 Task 11).
- [ ] **Step 5** 커밋 `feat: 협업 화면에 납품 확인과 이의를 더함`

완료 기준: 테스트 통과 출력, 시뮬레이터 라이트·다크 확인, 검토 통과.

### Task 11: 개발 시드와 끝에서 끝까지 확인

**Files:**
- Modify: 개발 시드(`api/prisma/seed*` 또는 `api/src/dev/*` — 기존 시드 경로를 따른다)에 "납품 확인 대기" 가게 협업 하나(제공 혜택만), "확인 대기" 고정 현금 협업 하나
- Test: `api/test/db/seed-dev.db-spec.ts`

- [ ] **Step 1** 시험 `it('seeds one pending delivery for a voucher only offer and one for fixed cash')`.
- [ ] **Step 2** 구현. 허락 뒤 `yarn seed:dev`(조율 세션 허락).
- [ ] **Step 3** 시뮬레이터에서 처음부터 끝까지: 사장님 오퍼(날짜 고름) → 크리에이터 수락 → 결제 → 링크 제출 → 사장님 "납품 확인" → (제공 혜택만) 완료 / (고정 현금) 7일 뒤 정산은 시험으로 갈음. 이의 → `yarn ops resolve-delivery`로 confirm·reject 각각 한 번.
- [ ] **Step 4** 커밋 `chore: 납품 확인 대기 협업을 개발 시드에 더함`

완료 기준: db 시험 통과 출력, 시뮬레이터 흐름 확인 기록(진행 기록에 스크린샷 경로), 검토 통과.

### Task 12: 문서 — 영향받는 설계 줄 고치기

**Files:**
- Modify: `docs/superpowers/specs/2026-11-11-payment-escrow-payout-design.md`(설계 11장 표의 40-43·50·85·117-124·149-156·166-174·181·183행), `docs/superpowers/specs/2026-11-12-store-flow-revision-design.md`(53·124-133·147-157·194-198·200-205·232·315-327·337-338·367-372행 가운데 ③에 해당하는 줄), `docs/superpowers/specs/2026-11-11-account-notify-settings-design.md`(3.2 알림 표에 두 줄)

- [ ] **Step 1** 설계 11장 표의 "바꿀 내용"을 각 줄에 `(2026-11-25 개정, 협업 규칙 설계 R…)` 표시와 함께 반영한다. 지운 문장은 `~~취소선~~`으로 남긴다. ②⑤·R26·R28 줄은 계획 2가 고친다.
- [ ] **Step 2** `.superpowers/sdd/2026-11-25-meeting-1123-collab-rules-1/progress.md`에 마무리 기록(작업별 커밋 해시, 시험 출력 요약, 시뮬레이터 확인).
- [ ] **Step 3** 커밋 `docs: 결제·가게 흐름·알림 설계에 합의 납품일과 납품 확인을 반영함`
- [ ] **Step 4** 소유자에게 push 확인을 받는다.

완료 기준: 검토 통과(설계 11장 표의 ③ 줄이 모두 반영됐는가).
