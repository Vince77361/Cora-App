# 11/23 회의 협업 규칙 2 — 제안 단계 대화방, "상대가 봤어요", 면책·예약 안내 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] **Step N**`) syntax for tracking. 구현 에이전트는 **Sonnet 5.5, effort high**로 띄운다. 작업마다 구현 하나 + 검토 하나.

**Goal:** 가게 오퍼의 대화방을 오퍼가 생길 때 열어 제안 단계에서도 글로 협의하게 하고(판본 주고받기는 그대로), 수락되면 같은 방에 협업을 붙인다. 보낸 제안에 "상대가 봤어요"를 보인다. 면책 문구 한 줄(서버가 내려 줌)과 가게의 "예약 필수" 표시·안내를 더한다.

**Architecture:** `conversations.collaboration_id`를 NULL 허용으로 풀고 `offer_id`(유일)를 더한다(CHECK: 둘 중 하나는 있음). 대화 모듈은 방의 주인을 "협업 또는 오퍼"로 읽는 내부 함수 하나(`roomSubjectOf`)로 제목·머리·플래그를 만들고, 권한은 지금처럼 `conversation_members` 기준이다. 오퍼 생성 2곳이 같은 트랜잭션에서 방을 열고, 수락은 방에 협업을 붙이고, 협업 없이 끝난 오퍼는 방을 `CLOSED(OFFER_ENDED)`로 닫는다. 읽음은 `offers.seen_version/seen_at`과 `POST /offers/:id/seen`. 면책 문구는 `GET /config`, 예약은 `stores.reservation_required`.

**Tech Stack:** 앞 계획들과 같다. 새 패키지 없음.

**Spec:** `docs/superpowers/specs/2026-11-25-meeting-1123-collab-rules-design.md` 5·6·7·8장(Ruling R10~R17, 교차 검토로 더한 R20·R21) · 우선 규칙: `2026-11-11-collaboration-common-model.md` 1·9·25장(2026-11-25 개정) · 상위: `2026-11-11-chat-agreement-contract-design.md`, `2026-11-12-store-flow-revision-design.md` · 계약 상대: `2026-11-25-meeting-1123-admin-web-design.md` 6.3(K1~K6)

**선행 조건:** `2026-11-25-meeting-1123-collab-rules-1.md`가 끝나 `main`에 있다.

**실행 방식(교차 검토 C-2):** 기본은 **직렬**이다. 다른 계획과의 병렬은 **소유자가 승인한 worktree + 별도 테스트 스키마(`cora_test_pN`)일 때만** 한다(이 계획은 (가)-1 뒤, (다) 관리자 웹 앞이 권장 순서라 병렬 짝으로 쓰지 않는 것을 추천한다). 같은 `main` 폴더·같은 `cora_test`·같은 개발 DB에서 두 세션이 `schema.prisma`를 고치지 않는다. **`prisma migrate dev`는 쓰지 않는다**(남의 미커밋 모델을 끌어넣고, 먼저 적용된 마이그레이션을 drift로 보고 DB 리셋을 묻는다). 마이그레이션 SQL은 손으로 쓰거나 `yarn prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script`로 만든 뒤 눈으로 고친다. **적용은 조율 세션이 정한 순서로 `yarn prisma migrate deploy`로만** 한다. 폴더 이름의 시각은 커밋 순서와 같게 매긴다.

## 소유자 준비·승인

| 단계 | 필요한 것 |
|---|---|
| 시작 전 | 설계 9장 Q3(방이 열리는 때)의 답. 없으면 추천안(오퍼를 보내는 순간 `OPEN`) |
| Task 1 | **되돌리기 어려운 스키마 변경 알림**: 오퍼 방이 생긴 뒤에는 `conversations.collaboration_id`를 다시 NOT NULL로 만들 수 없다(설계 5.6). 소유자에게 이 한 줄을 알리고 진행한다. DB 쓰기는 조율 세션 허락 뒤 |
| Task 6·9 | 면책 문구 본문은 소유자가 정한다. 그 전에는 설계 7.1의 기본 문구 [제안] |
| push | 계획이 끝나면 소유자 확인 뒤 한 번 |

## DB·마이그레이션 영향

| 변경 | 내용 | additive인가 |
|---|---|---|
| `conversations.collaboration_id` | NOT NULL → NULL 허용 | 제약 완화(기존 행 영향 없음). 되돌리기는 오퍼 방이 생기기 전까지만 |
| `conversations.offer_id` | `UUID NULL UNIQUE`, FK `offers(id)` | 예 |
| CHECK `conversations_owner` | `collaboration_id IS NOT NULL OR offer_id IS NOT NULL` | 기존 행은 모두 협업이 있어 통과 |
| CHECK `conversations_closed_reason` | `'BLOCKED'` → `IN ('BLOCKED', 'OFFER_ENDED')` | 완화 |
| enum `offer_end_reason` | `+ 'BLOCKED'` | 예 |
| `offers.seen_version`, `offers.seen_at` | `INT NULL`, `TIMESTAMPTZ(3) NULL` | 예 |
| `stores.reservation_required` | `BOOLEAN NOT NULL DEFAULT false` | 예 |
| 백필 | 없음. 옛 `SENT` 오퍼의 방은 "대화하기" 때 만든다(R13) | |

- 새 테이블 없음. 직접 SQL에 `public.`을 쓰지 않는다. `ALTER TYPE ... ADD VALUE`는 트랜잭션 밖 제약이 있으면 마이그레이션 파일을 나눈다 [확인 필요: 기존 마이그레이션의 enum 추가 방식을 따른다].

## `cora_test` 독점이 필요한 단계

Task 1, 2, 3, 4, 5, 6, 7(e2e·db 시험, 마이그레이션). 허락 전에는 SQL·`prisma generate`·타입 검사·단위 시험까지만. 적용은 `migrate deploy`만, `migrate dev`는 쓰지 않는다(머리의 "실행 방식").

## 다른 계획과 겹치는 파일·인터페이스

| 파일·인터페이스 | 이 계획 | 겹치는 계획 | 규칙 |
|---|---|---|---|
| `api/src/conversations/system-lines.ts`(`SystemCode`, `SYSTEM_CODES`) | `OFFER_SENT`, `OFFER_VERSION`, `OFFER_ENDED` | (다) `OPERATOR_NOTE` | 목록 두 곳에 줄만 더한다. 먼저 들어간 쪽 뒤에(설계 8.1 K3) |
| `api/src/ops/ops.repository.ts`(`readConversation`), `ops.service.ts`(`showConversation`) | 멤버 기준으로, `offerId` 출력 | (다) `post-note`, 감사 `operator_id` | (다) 설계 K2가 이 함수 수정을 (가) 몫으로 정했다. 같은 세션에서 동시에 고치지 않는다 |
| `api/src/conversations/message-notifier.ts` | `collaborationId` null 처리 | (다) `OPERATOR_NOTE` 푸시 | 서로 다른 줄. 순서대로 |
| `api/src/stores/stores.service.ts` | 가게 모델 변환과 `update`(`PATCH`)에 `reservationRequired`(T6) | (나) T2: 사본 `regionTier`(`:92-101`) 삭제, `listPublished`(`:499-511`) 공용 함수 사용 | 같은 파일의 다른 함수. 줄 단위 병합만, 뒤에 실행하는 계획이 앞의 변경 위에 얹는다. (나)는 `stores` 테이블·가게 DTO를 고치지 않는다(탐색·프로필 Ruling 4) |
| 앱 `store_browse/**` | D2 `presentation/pages/store_detail_page.dart`에 예약 안내 한 줄(T10) | (나) T6: `presentation/viewmodels/my_region.dart` | 같은 폴더의 다른 파일. 충돌 없음. A3(`store_onboarding/**`)와 D2 화면은 (나)가 고치지 않는다(설계 8.2) |
| `api/src/app-config/*` | `notices.collaborationDisclaimer` | 계획 1(`deliveryConfirmationEnabled`) | 줄만 더한다 |
| 앱 `features/chat/**` | 오퍼 방 | (다)는 앱을 고치지 않음 | |

## Global Constraints

계획 1의 Global Constraints가 모두 적용된다. 이 계획에서 더해지는 것:

- **대화의 권한은 멤버 기준이다.** 오퍼 방에서 당사자가 아닌 사람이 읽거나 쓰는 길이 하나라도 있으면 실패다. 남의 방·오퍼는 404.
- 대화방에서 조건을 바꾸는 기능을 만들지 않는다(R12). 오퍼 방 머리에는 "제안 보기"만.
- 차단 사실은 상대에게 알리지 않는다(지금 규칙). 차단으로 끝난 제안은 상대에게 "제안이 종료됐어요"만.
- 메시지 내용·오퍼 조건을 로그에 남기지 않는다(지금 규칙).

## Review Focus

1. **권한** — 오퍼 방의 읽기·쓰기·읽음 표시·실시간 구독이 멤버 기준인가. 협업이 없는 방에서 `room.collaboration!` 같은 가정으로 500이 나는 곳이 없는가. (T2, T4)
2. **수락의 원자성** — 수락 트랜잭션이 지면 방에 협업이 붙지 않는가. 같은 오퍼에 방이 두 개 생기지 않는가(동시 "대화하기"와 수락). (T3)
3. **끝난 제안** — 거절·취소·만료(작업과 읽을 때 만료 둘 다)·차단 모두에서 방이 닫히고, 닫힌 방에 보내면 409인가. 수락된 오퍼의 방은 닫히지 않는가. (T3, T4)
4. **읽음** — 받는 쪽만, 최신 판본일 때만 기록되는가. 보낸 쪽 자신이 열어도 기록되지 않는가. 새 판본 뒤 표시가 사라지는가. (T6)
5. **(다) 계약** — `readConversation`이 멤버 기준이고 `show-conversation`이 오퍼 방을 보여 주는가. 안내 줄 코드를 목록 끝에 더했는가. (T2)

---

## 파일 구조

| 곳 | 새 파일 / 바뀌는 파일 | 책임 |
|---|---|---|
| `api/prisma/` | `schema.prisma`, `migrations/<ts>_offer_conversation/migration.sql` | 칸·제약 |
| `api/src/conversations/` | `conversations.service.ts`, `conversations.repository.ts`, `room-subject.ts`(+spec, 순수), `system-lines.ts`, `message-notifier.ts`, `message-events.ts`, `dto/conversation.model.ts`, `conversations.controller.ts` | 오퍼 방 |
| `api/src/offers/` | `offers.service.ts`, `offers.repository.ts`, `offers.controller.ts`(`POST /offers/:id/conversation`, `POST /offers/:id/seen`), `proposals.service.ts`, `dto/{proposal-row,proposal-detail,received-offer}.model.ts`, `jobs/offer-response-expiry.handler.ts` | 방 열기·닫기·읽음 |
| `api/src/safety/` | `safety.service.ts` | 오퍼 방 차단 |
| `api/src/ops/` | `ops.repository.ts`, `ops.service.ts` | `show-conversation` |
| `api/src/stores/`, `api/src/app-config/` | 예약 칸, 면책 문구 | |
| 앱 `features/chat/**`, `features/proposals/**`, `features/offers/**`, `features/collaboration/**`, `features/store_onboarding/**`, `features/store_browse/**`, `features/server_config/**`, `features/offer_terms/**`, `features/payment/**` | 화면 | |

---

### Task 1: 서버 — 스키마와 마이그레이션

**Files:**
- Modify: `api/prisma/schema.prisma`(`Conversation.collaborationId String?`, `offerId String? @unique`, `Offer.conversation`, `Offer.seenVersion/seenAt`, `OfferEndReason.BLOCKED`, `Store.reservationRequired`)
- Create: `api/prisma/migrations/<ts>_offer_conversation/migration.sql`
- Test: `api/test/db/chat-contract-schema.db-spec.ts`(고침), `api/test/db/offer-conversation.db-spec.ts`(새)

- [ ] **Step 1** 시험:
  - `it('allows a conversation that belongs only to an offer')`
  - `it('rejects a conversation with neither a collaboration nor an offer')`
  - `it('allows only one conversation per offer')`
  - `it('accepts OFFER_ENDED as a closed reason and rejects other text')`
  - 기존 `chat-contract-schema.db-spec.ts:179`(방 유일)·`:200`(백필) 통과
- [ ] **Step 2** SQL(설계 5.6 + 6장 + 7.2). **Step 3** `yarn prisma generate`, 타입 검사로 `room.collaboration`이 nullable이 되어 깨지는 곳 목록을 뽑아 Task 2의 범위로 적는다. 허락 뒤 조율 세션이 `yarn prisma migrate deploy`로 적용하고 `yarn test:db -- chat-contract-schema offer-conversation`. `migrate dev` 금지.
- [ ] **Step 4** 커밋 `feat: 대화방을 오퍼에 붙일 수 있게 하고 제안 읽음·예약 필수 칸을 더함`

완료 기준: db 시험 통과 출력, 검토 통과.

### Task 2: 서버 — 대화 모듈이 협업 없는 방을 다룸

**Files:**
- Create: `api/src/conversations/room-subject.ts`(+spec): 방 → `{ kind: 'COLLABORATION', collaboration } | { kind: 'OFFER', offer, store }`. `api/src/common/offer-turn.ts`(+spec): `OfferTimes`, `storedStatusAt`, `canUndoDecline`(`offer-rules.ts`에서), `ProposalOfferState`, `proposalGroup`(`proposal-rules.ts`에서)를 **옮긴다**(설계 R21). `offer-rules.ts`·`proposal-rules.ts`는 같은 이름으로 다시 내보내 기존 import를 고치지 않는다
- Modify: `conversations.service.ts`(`list`, `get`, `send`, `markRead`, `publishCreated`, `deliveriesOf`, `preload`, `participantView`), `conversations.repository.ts`(오퍼·가게 함께 읽기), `message-events.ts`·`message-notifier.ts`(`collaborationId: string | null`), `dto/conversation.model.ts`(`offerId`, `offerHead: { version, format, pieces, maxCashBurden, myTurn } | null`, 목록의 `stageLabel`에 "제안 중". `myTurn`은 `room-subject.ts`가 `common/offer-turn`의 `proposalGroup(offer, me, now) === 'MY_TURN'`으로 계산한다. `me`는 방을 읽는 사람이 가게 `ownerId`면 `STORE`, 아니면 `CREATOR`. 대화 모듈은 `offers/`의 어떤 파일도 import하지 않는다 — `OffersModule`이 `ConversationsModule`을 import하므로 순환), `api/src/ops/ops.repository.ts`(`readConversation` 멤버 기준), `ops.service.ts`(`showConversation` 출력에 오퍼)
- Test: `api/src/conversations/room-subject.spec.ts`, `api/src/common/offer-turn.spec.ts`(옮긴 함수의 기존 시험을 함께 옮김. `offer-rules.spec.ts`·`proposal-rules.spec.ts`는 다시 내보내기를 거쳐 그대로 통과), `api/test/conversations.e2e-spec.ts`, `api/test/realtime.e2e-spec.ts`, `api/test/ops.e2e-spec.ts`

- [ ] **Step 1** 시험:
  - `it('lists an offer room with the store name and a proposing label')`
  - `it('shows the latest version summary and whose turn it is in an offer room head')`
  - `it('shows the same turn in the room head as in the proposal box')`(같은 오퍼를 제안함과 방 머리에서 읽어 비교)
  - `room-subject.spec.ts`: `it('gives no turn to an offer past its answer deadline')`
  - `it('lets both members send, read and mark read in an offer room')`
  - `it('returns 404 for an offer room to anyone who is not a member')`
  - `it('pushes a new offer room message to both members over the socket')`
  - `it('prints an offer room without a collaboration in show-conversation')`
  - 기존 `conversations.e2e-spec.ts:605`(안 읽은 수)·`:784`(가게 오퍼 머리) 통과(머리 기대 칸은 더한다)
- [ ] **Step 2** 구현. 협업 방의 응답은 바뀌지 않아야 한다(브랜드·수락된 가게 방).
- [ ] **Step 3** `yarn test -- room-subject conversations`, 허락 뒤 `yarn test:e2e -- conversations realtime ops`. **Step 4** 커밋 `feat: 대화방이 협업 없이 오퍼만 가진 방을 다루게 함`

완료 기준: 시험 통과 출력, 검토 통과(Review Focus 1·5).

### Task 3: 서버 — 오퍼가 생길 때 방을 열고, 수락 때 협업을 붙이고, 끝나면 닫음

**Files:**
- Modify: `api/src/conversations/conversations.service.ts`(`openForOffer(offerId, tx)`, `attachCollaboration(offerId, collaborationId, tx)`, `closeForOffer(offerId, tx)`; 기존 `openForCollaboration`은 브랜드용으로 남김), `system-lines.ts`(`OFFER_SENT`, `OFFER_VERSION`, `OFFER_ENDED` 목록 끝에), `api/src/offers/offers.service.ts`(`send`, `proposeToStore`, `proposeVersion`, `accept`, `end`, `decline`, `cancel`, 그리고 만료를 저장하는 `settle` `:872-897` — `SENT → EXPIRED`일 때 `offers.expire`의 `alongWith`로 방 닫기 + `OFFER_ENDED` 줄. 응답 기한 작업 `offer-response-expiry.handler.ts`는 `expireUnanswered` → `settle`을 거치므로 이것으로 함께 덮인다. 설계 R20), `offers.repository.ts`(`expire` `:429-441`, 바꾸지 않고 `alongWith`만 씀), `offers/jobs/payment-due-expiry.handler.ts`(결제 기한 만료로 협업이 `CANCELLED`된 오퍼의 방은 협업이 있으므로 닫지 않는다 — 공통 9장), `offers.controller.ts`(`POST /offers/:id/conversation`, 당사자만, 멱등)
- Test: `api/src/conversations/system-lines.spec.ts`, `api/test/offers.e2e-spec.ts`, `api/test/proposals.e2e-spec.ts`

- [ ] **Step 1** 시험:
  - `it('opens a room with a sent line when the owner sends an offer')`
  - `it('opens a room when a creator proposes from the store page')`
  - `it('adds a version line when either side sends a new version')`
  - `it('attaches the collaboration to the same room when the latest version is accepted')`
  - `offers.e2e-spec.ts:1979` → `it('attaches no collaboration to the offer room when the accept loses')`
  - `offers.e2e-spec.ts:1920`·`:1356` → 같은 방에 협업과 수락 줄이 붙는 기대로
  - `it('closes the room as read only when the offer is declined, cancelled or expires')`
  - `it('closes the offer room when the expiry is discovered on read')`(응답 기한 작업 없이 시계만 7일 넘긴 뒤 제안함·받은 오퍼를 읽음 → 방 `CLOSED(OFFER_ENDED)`, 안내 줄 한 번)
  - `it('keeps the room open when an accepted offer expires for missing payment')`
  - `it('refuses a message to a closed offer room with 409')`
  - `it('creates the room on demand for an offer sent before this change and returns the same room twice')`
  - `it('opens a closed room from the start when the two users have blocked each other')`
  - `system-lines.spec.ts`: `it('words a sent offer, a new version and an ended offer for each side')`
- [ ] **Step 2** 구현. 잠금 순서: 오퍼 → 협업 → 방(지금 수락과 같은 순서).
- [ ] **Step 3** `yarn test -- system-lines`, 허락 뒤 `yarn test:e2e -- offers proposals conversations`. **Step 4** 커밋 `feat: 가게 제안 단계에서 대화방을 열고 수락하면 같은 방에 협업을 붙임`

완료 기준: 시험 통과 출력, 검토 통과(Review Focus 2·3).

### Task 4: 서버 — 오퍼 방의 차단·신고

**Files:**
- Modify: `api/src/safety/safety.service.ts`(오퍼 방 차단: 방 닫기 + 열린 오퍼 `SENT`를 종료 사유 `BLOCKED`로 끝냄, 상대 알림은 "제안이 종료됐어요"), `api/src/offers/offers.service.ts`(차단 종료용 내부 메서드), `api/src/offers/proposal-rules.ts`(`BLOCKED` 종료 줄: 차단한 쪽 "차단해서 종료", 상대 "협의 종료" [제안])
- Test: `api/test/safety.e2e-spec.ts`, `api/src/offers/proposal-rules.spec.ts`

- [ ] **Step 1** 시험:
  - `it('ends the open offer and closes the room when a member blocks in an offer room')`
  - `it('does not tell the other side that they were blocked')`
  - `it('stores a report on an offer room and alerts the operator without halting anything')`
  - `it('keeps the existing block rule for a room whose collaboration holds money')`
- [ ] **Step 2** 구현. **Step 3** 허락 뒤 `yarn test:e2e -- safety offers`. **Step 4** 커밋 `feat: 제안 단계 대화방의 차단이 열린 제안도 끝내게 함`

완료 기준: 시험 통과 출력, 검토 통과.

### Task 5: 서버 — "상대가 봤어요"

**Files:**
- Modify: `api/src/offers/offers.controller.ts`(`POST /offers/:id/seen` `{ version }`), `offers.service.ts`(조건부 갱신: 당사자 + 차례인 쪽 + `version = latest_version`), `offers.repository.ts`, `proposals.service.ts`, `dto/proposal-row.model.ts`·`dto/proposal-detail.model.ts`(`seenByCounterpart`, `seenAt`), `dto/sent-offer.model.ts`(사장님 홈 보낸 오퍼 줄에도 같은 칸 — 화면은 F3만 바꾼다)
- Test: `api/test/proposals.e2e-spec.ts`, `api/test/offers.e2e-spec.ts`

- [ ] **Step 1** 시험:
  - `it('marks the latest version as seen when the recipient opens it')`
  - `it('ignores a seen call from the author of the latest version')`
  - `it('ignores a seen call for an older version')`
  - `it('shows the sender that the other side saw the latest version')`
  - `it('clears the seen mark when a new version is sent')`
  - `it('returns 404 for a stranger')`
- [ ] **Step 2** 구현(204, 몸 없음). **Step 3** 허락 뒤 `yarn test:e2e -- proposals offers`. **Step 4** 커밋 `feat: 보낸 제안에 상대가 봤는지 보이게 함`

완료 기준: 시험 통과 출력, 검토 통과(Review Focus 4).

### Task 6: 서버 — 면책 문구 설정과 가게 예약 필수

**Files:**
- Modify: `api/src/config/env.ts`(`COLLAB_DISCLAIMER_TEXT`, 비면 기본 문구), `api/.env.example`, `api/src/app-config/*`(`notices.collaborationDisclaimer`), `api/src/stores/dto/*`(내 가게·공개 가게 모델과 `PATCH`에 `reservationRequired`), `stores.service.ts`, `stores.repository.ts`, `api/src/collaborations/dto/collaboration.model.ts`(가게 오퍼 협업에 `store.reservationRequired`), `collaborations.service.ts`
- Test: `api/test/app-config.e2e-spec.ts`, `api/test/stores*.e2e-spec.ts`(기존 가게 시험 파일), `api/test/collaborations.e2e-spec.ts`

- [ ] **Step 1** 시험:
  - `it('serves the default collaboration disclaimer when none is configured')`
  - `it('serves the configured collaboration disclaimer')`
  - `it('lets the owner mark the store as reservation required')`
  - `it('shows reservation required to creators on the store and the collaboration')`
- [ ] **Step 2** 구현. **Step 3** 허락 뒤 `yarn test:e2e -- app-config stores collaborations`. `./scripts/gen-api.sh`.
- [ ] **Step 4** 커밋 `feat: 협업 면책 문구 설정과 가게 예약 필수 표시를 더함`

완료 기준: 시험 통과 출력, 검토 통과.

### Task 7: 앱 — 오퍼 방(대화 목록·방 머리·"대화하기")

**Files:**
- Modify: `app/lib/features/chat/domain/conversation.dart`(`collaborationId` nullable, `offerHead`), `chat/data/{api_chat_repository,chat_wire}.dart`, `chat/presentation/widgets/{conversation_row,chat_header,thread_menu_sheet}.dart`, `chat/presentation/pages/chat_thread_page.dart`(닫힌 오퍼 방은 입력란 대신 "제안이 종료돼 대화를 보낼 수 없어요." [제안]), `chat/presentation/chat_text.dart`, `app/lib/features/proposals/presentation/pages/proposal_detail_page.dart`("대화하기" 버튼 → `POST /offers/:id/conversation` → 방), `proposals/data/api_proposal_repository.dart`
- Test: `app/test/features/chat/{conversation_list_page_test,chat_thread_page_test,chat_text_test,api_chat_repository_test}.dart`, `app/test/features/proposals/proposal_detail_page_test.dart`

문구 [제안]: 목록 꼬리 "제안 중", 머리 "판본 {n} · {형식} {편 수}편 · 최대 {금액}원", 상태 "내가 응답할 차례" / "상대 대기", 버튼 "제안 보기", 상세 버튼 "대화하기", 안내 줄은 서버 글 그대로.

- [ ] **Step 1** 시험:
  - `testWidgets('lists an offer room with the proposing tail')`
  - `testWidgets('shows the version summary and a link to the proposal in an offer room head')`
  - `testWidgets('offers no terms change in an offer room')`
  - `testWidgets('replaces the composer with an ended notice in a closed offer room')`
  - `testWidgets('opens the offer room from the proposal detail')`
- [ ] **Step 2** 구현. **Step 3** `flutter test test/features/chat test/features/proposals`, `flutter analyze`.
- [ ] **Step 4** 시뮬레이터(A45ED678)에서 사장님·크리에이터 두 계정으로 오퍼 → 방에서 글 주고받기 → 역제안(F6) → 안내 줄 → 수락 → 같은 방 유지, 라이트·다크.
- [ ] **Step 5** 커밋 `feat: 제안 단계 대화방을 대화 목록과 제안 상세에서 열게 함`

완료 기준: 테스트 통과 출력, 시뮬레이터 라이트·다크 확인, 검토 통과.

### Task 8: 앱 — "상대가 봤어요"

**Files:**
- Modify: `app/lib/features/proposals/domain/proposal.dart`, `proposals/data/api_proposal_repository.dart`(`markSeen`), `proposals/presentation/proposal_text.dart`(상대 대기 줄 끝 " · 상대가 봤어요", 상세 "상대가 봤어요 · {M월 D일 HH:mm}"), `proposals/presentation/viewmodels/proposal_detail_view_model.dart`(받는 쪽이 최신 판본을 보면 한 번 부름, 실패는 조용히), `app/lib/features/offers/presentation/pages/received_offers_page.dart` 또는 D2로 여는 길(받은 오퍼 상세에서도 부름)
- Test: `app/test/features/proposals/{proposal_text_test,proposals_page_test,proposal_detail_page_test}.dart`, `fake_proposal_repository.dart`

- [ ] **Step 1** 시험:
  - `test('adds the seen mark to a waiting row only when the other side saw the latest version')`
  - `testWidgets('tells the server once when the recipient opens the latest version')`
  - `testWidgets('does not tell the server when the author opens the proposal')`
  - `testWidgets('keeps the screen working when the seen call fails')`
- [ ] **Step 2** 구현. **Step 3** `flutter test test/features/proposals test/features/offers`. **Step 4** 시뮬레이터 두 계정으로 확인(라이트·다크). **Step 5** 커밋 `feat: 제안함에 상대가 봤어요를 보임`

완료 기준: 테스트 통과 출력, 시뮬레이터 확인, 검토 통과.

### Task 9: 앱 — 면책 한 줄(F2·제안 상세·A8)

**Files:**
- Modify: `app/lib/features/server_config/domain/server_config.dart`, `server_config/data/api_server_config_repository.dart`, `app/lib/features/offer_terms/presentation/pages/review_send_page.dart`(F2 안내 아래), `app/lib/features/proposals/presentation/pages/proposal_detail_page.dart`(수락 버튼 위), `app/lib/features/payment/presentation/pages/store_payment_page.dart`(결제 버튼 위)
- Create(필요하면): `app/lib/core/ui/fine_print_notice.dart`(작은 안내 한 줄 공용 위젯. 공용 위젯 폴더는 `core/ui/`다 — `core/widgets/`는 없다. 이미 같은 일을 하는 위젯(예: `core/ui/cora_info_tile.dart`)이 있으면 그것을 쓴다)
- Test: 각 화면 테스트 + `app/test/features/server_config/*`

- [ ] **Step 1** 시험:
  - `testWidgets('shows the server disclaimer under the review notice')`
  - `testWidgets('shows the server disclaimer above the accept button and the pay button')`
  - `testWidgets('hides the line when the config has no disclaimer')`
  - `testWidgets('shows the terms word as plain text without a link')`(앱에 약관 화면이 없다 — 설계 7.1)
- [ ] **Step 2** 구현(토큰만). **Step 3** `flutter test` 해당 폴더, `flutter analyze`. **Step 4** 시뮬레이터 라이트·다크(글자 1.3배). **Step 5** 커밋 `feat: 제안·수락·결제 화면에 협업 면책 문구를 보임`

완료 기준: 테스트 통과 출력, 시뮬레이터 확인, 검토 통과.

### Task 10: 앱 — 예약 필수 스위치(A3)와 안내(D2·A7)

**Files:**
- Modify: `app/lib/features/store_onboarding/domain/my_store.dart`, `store_onboarding/data/api_store_repository.dart`, `store_onboarding/presentation/pages/store_page_preview_page.dart`(또는 고치기 화면 `store_edit_page.dart` — A3의 다른 칸을 고치는 곳과 같은 곳)에 스위치 줄 "예약이 필요한 가게예요", `app/lib/features/store_browse/presentation/pages/store_detail_page.dart`(D2 안내 한 줄), `app/lib/features/collaboration/presentation/collaboration_text.dart`(A7 "방문하고 촬영하기" 아래: 예약 안내가 있으면 그것, 식사권 안내와 함께면 두 줄)
- Test: `app/test/features/store_onboarding/*`, `app/test/features/store_browse/*`, `app/test/features/collaboration/collaboration_text_test.dart`

**(나) 묶음과 겹침:** 없다. (나)는 A3·D2 화면을 고치지 않고 같은 `store_browse` 폴더의 `viewmodels/my_region.dart`만 고친다(설계 8.2, 교차 검토 M-16). 멈추고 물을 필요가 없다.

- [ ] **Step 1** 시험:
  - `testWidgets('lets the owner switch reservation required on and off')`
  - `testWidgets('tells the creator to book before visiting on the store detail')`
  - `test('adds the booking note under the visit step for a reservation store')`
- [ ] **Step 2** 구현. **Step 3** `flutter test` 해당 폴더. **Step 4** 시뮬레이터 라이트·다크. **Step 5** 커밋 `feat: 가게 예약 필수 표시와 방문 전 예약 안내를 더함`

완료 기준: 테스트 통과 출력, 시뮬레이터 확인, 검토 통과.

### Task 11: 문서 — 영향받는 설계 줄 고치기

**Files:**
- Modify: `docs/superpowers/specs/2026-11-11-chat-agreement-contract-design.md`(설계 11장 표의 24·55-61·75·213·246행), `docs/superpowers/specs/2026-11-12-store-flow-revision-design.md`(②⑤·R26·R28에 해당하는 159-177·194-198·200-205·284-297·337-338행), `docs/superpowers/specs/2026-11-11-payment-escrow-payout-design.md`(166-174행 법적 확인에 "면책 고지의 효력")

- [ ] **Step 1** 설계 11장 표의 "바꿀 내용"을 `(2026-11-25 개정, 협업 규칙 설계 R…)` 표시와 함께 반영. 지운 문장은 취소선으로 남긴다.
- [ ] **Step 2** `.superpowers/sdd/2026-11-25-meeting-1123-collab-rules-2/progress.md` 마무리 기록.
- [ ] **Step 3** 커밋 `docs: 대화·계약과 가게 흐름 설계에 제안 단계 대화방과 제안 읽음을 반영함`
- [ ] **Step 4** 소유자에게 push 확인.

완료 기준: 검토 통과(설계 11장 표의 ②⑤·R26·R28 줄이 모두 반영됐는가).
