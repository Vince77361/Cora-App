# 11/23 회의 반영 (가) 협업 규칙 — 납품일·납품 확인, 제안 단계 대화방, 제안 읽음, 면책·예약 안내

- 작성일: 2026-11-25
- 상태: 소유자 지시(2026-11-25 "충돌하면 회의록 우선")에 따른 **[Ruling]** 설계. 소유자 확인 전이다. 갈리는 곳은 9장 "소유자 질문"에 모았다.
- 근거: `.superpowers/meeting-unknown-date-requirements.md`(R18·R21·R24·R26·R28), `.superpowers/meeting-unknown-date-comparison.md`(4장 ②③⑤), `.superpowers/meeting-1123-brief.md`
- 우선 규칙: `2026-11-11-collaboration-common-model.md`. 이 설계로 공통 모델 1장·2장·9장을 고쳤고 24장·25장을 더했다(같은 날짜).
- 실행 계획: `docs/superpowers/plans/2026-11-25-meeting-1123-collab-rules-1.md`(납품일·납품 확인, 돈 규칙) → `...-collab-rules-2.md`(제안 대화방·읽음·면책·예약 안내)
- 다른 묶음: (나) 탐색·프로필 화면, (다) 관리자 웹과 방 합류 도구. 경계는 8장.

표기: **[코드]** 코드를 직접 읽음(경로:줄) · **[읽음]** 문서에서 읽음 · **[추정]** 읽은 것에서 이끌어냄 · **[확인 필요]** 읽어서 정하지 못함 · **[제안]** 새 화면 문구(캔버스에 없음, 나중에 캔버스에 반영)

Ruling 형식: `Ruling Rn: <무엇을> — <왜> — <틀리면 비용 / 되돌리는 법>`

---

## 1. 무엇을, 왜

회의(R24): "최종 납품 날짜만 입력. 날짜가 다가오면 알림, 날짜를 넘겨도 포스팅이 없으면 돈을 주지 않음. 납품을 받은 쪽이 확인해야 돈이 나감." (R18): "역제안은 대화방에서 글로." (R21): "제안을 읽었는지 표시." (R26) 면책 문구, (R28) 예약 필수 안내.

| 묶음 | 지금 | 바꾸는 것 |
|---|---|---|
| ③ 납품일 | 결제 후 **14일 고정** | 판본에 **합의 납품일** 칸. 비우면 지금처럼 결제 후 14일 |
| ③ 납품 확인 | 링크 제출 → 조회수 수당이면 7일 뒤 F4 자료 확인, 고정 현금만이면 7일 뒤 바로 지급, **제공 혜택만이면 제출 즉시 `SETTLED`** | 링크 제출 뒤 **사장님 "납품 확인"(48시간 무응답이면 자동 확인)** 이 있어야 지급·종료 |
| ② 대화방 | 최신 판본이 **수락된 뒤** 협업과 함께 열림 | **오퍼(제안)가 생길 때** 열림. 판본 주고받기(F3·F6)는 그대로 |
| ⑤ 읽음 | 없음(설계가 "하지 않는 것") | 보낸 제안에 **"상대가 봤어요"** 만 |
| R26·R28 | 없음 | 면책 문구 한 줄의 자리, 가게 "예약 필수" 표시와 안내 한 줄 |

### 하지 않는 것

- 대화 말풍선 읽음 표시, 입력 중 표시(⑤ 추천 (다)).
- ~~브랜드 계약의 납품일·납품 확인. 브랜드 계약은 이미 초안 검토(07 5단계 `APPROVED`)를 거친 뒤에 링크를 내고, 자동 환급 대신 60일 멈춤이다(공통 2장). Ruling R3.~~ (2026-11-26, 광고주 통합 M5)
- ~~브랜드 계약 조건 버전(12번 화면)의 "상대가 봤어요". 보류(10장).~~ (2026-11-26, 광고주 통합 M5)
- 면책 약관 본문. 소유자가 쓴다(계정·설정 설계 24·333행). 이 설계는 자리와 기본 문구만 둔다.
- 관리자 웹 화면, 운영자의 방 합류((다) 묶음). 이 설계는 그쪽이 부를 운영 명령과 데이터 모양만 정한다(8장).
- 가게 탐색 카드·크리에이터 프로필((나) 묶음).

### 실패로 보는 것

- 사장님이 확인하지 않았는데(자동 확인 전) 크리에이터 지급 장부(`ESCROW → CREATOR_PAYABLE`)가 옮겨지는 것.
- 확인 대기가 영영 끝나지 않아 돈이 보관에 묶이거나 협업이 `COUNTING`에 남는 것(자동 확인 작업이 빠지거나 실패해도, 신고로 멈췄다가 재개돼도 풀려야 한다. 정산 작업이 없는 제공 혜택만 오퍼도 같다 — 4.3.1, Ruling R18).
- 합의 납품일이 결제 전에 이미 지나 결제하자마자 환급되는 것.
- 배포 전에 시작한 협업의 돈 계산·기한이 배포로 바뀌는 것.
- 제안 단계 방에서 당사자가 아닌 사람이 읽거나 쓰는 것, 끝난 제안의 방으로 계속 메시지를 보내는 것.

---

## 2. 현행 — 코드로 확인한 것

| 항목 | 현행 | 근거 |
|---|---|---|
| 제출 기한 14일 | `SUBMIT_DUE_DAYS = 14`. 결제 승인 때 `submitDueAt = now + 14일`, 식사권만이면 수락 때 같은 값 | [코드] `api/src/collaborations/collaboration-stage.ts:18-19`, `:196-216`; `api/src/payments/payments.service.ts:538-548`; `api/src/offers/offers.service.ts:326-354` |
| 기한 작업 | `refund-unsubmitted`(기한 시각), `submit-reminder`(기한 3·1일 전 KST 10:00) | [코드] `api/src/collaborations/collaboration-jobs.ts:6-90` |
| 미제출 환급 | `FUNDED → REFUNDED`, 장부 `postingsForFullRefund`(보관 + 수수료), 환급 행. 식사권만은 돈 없이 `REFUNDED` | [코드] `api/src/settlements/deadlines.service.ts:30-140` |
| 기한 뒤 제출 거부 | `now ≥ submitDueAt`이면 409 | [코드] `api/src/settlements/submissions.service.ts:80-84` |
| 제공 혜택만 즉시 정산 | `settlementMethod === 'NONE'`이면 제출 트랜잭션에서 `FUNDED → SETTLED` + `endings.onEnded` | [코드] `api/src/settlements/submissions.service.ts:95-130` |
| 고정 현금만 | `FUNDED → COUNTING`, 조회수 작업 없이 7일 뒤 `settle` 작업이 한 걸음에 `SETTLED`(`confirmedBy: NOT_NEEDED`) | [코드] `submissions.service.ts:98-111`, `api/src/settlements/settlements.service.ts:285-301` |
| F4 자동 확인 48시간 | 7일 뒤 계산(`UNCONFIRMED`, `confirmDueAt = +48h`) → `settlement-auto-confirm` 작업 또는 사장님 "자료 확인했어요" → 장부·`SETTLED` | [코드] `api/src/settlements/view-report.service.ts:158-197`, `:203-248`, `:273-351` |
| 단계 전이 | `FUNDED → COUNTING/SETTLED/REFUNDED/CANCELLED`, `COUNTING → SETTLED`, `FUNDED·COUNTING ↔ HALTED` | [코드] `collaboration-stage.ts:38-44`, `:145-176` |
| 운영 재개 | `resume`은 `HALTED → stageBeforeHalt`. `COUNTING`으로 돌아가면 `submittedAt`·`countingEndsAt`이 있어야 하고 남은 조회수·정산 작업을 다시 올림 | [코드] `api/src/ops/ops.service.ts:150-218`, `:299-331` |
| 대화방 생성 시점 | 오퍼 수락 트랜잭션 안에서 `openForCollaboration(created.id, OPEN)` + 안내 줄 `OFFER_ACCEPTED` | [코드] `offers.service.ts:360-378` |
| 대화방 모델 | `conversations.collaboration_id` **NOT NULL UNIQUE**, 참가자는 `conversation_members`(둘), `closed_reason`은 DB CHECK로 `'BLOCKED'`만 | [코드] `api/prisma/schema.prisma:1406-1442`; `api/prisma/migrations/20261116132605_chat_contract_schema/migration.sql:224-225` |
| 방이 협업에 기대는 곳 | 목록·상세 제목(가게/캠페인), 단계 플래그, 요청 수락·거절, 차단 가능 여부 | [코드] `api/src/conversations/conversations.service.ts:130-176`, `:505-652`, `:874-982` |
| 신고 → 멈춤 | 신고 대상 방의 `collaborationId`가 null이면 멈추지 않는 길이 이미 있음 | [코드] `api/src/safety/safety.service.ts:316-333` |
| `unreadCount` | 방별 `lastSeq > member.lastReadSeq`인 메시지 수(내가 보낸 것 제외 여부는 저장소 쿼리) | [코드] `api/src/conversations/conversations.repository.ts:286-305`, `conversations.service.ts:505-543` |
| 판본 | `offer_versions`는 "만들기만 하고 고치지 않는다". 날짜 칸 없음 | [코드] `schema.prisma:421-451` |
| 오퍼 종료 사유 | `SCHEDULE`, `TERMS`, `OTHER_PARTNER`, `NO_REASON` | [코드] `schema.prisma:374-381` |
| 보관함 사유 | `HALTED_REFUND`(운영 확인 뒤 환급)가 이미 있음 | [코드] `schema.prisma:1574-1585` |
| A7·S19 단계 | 서버 `buildSteps`가 다섯 칸(`ACCEPTED, PAID, VISIT, SUBMIT, SETTLE`). 식사권만은 제출 = 정산 시각 | [코드] `api/src/collaborations/collaboration-view.ts:17-80`; 앱 `app/lib/features/collaboration/presentation/collaboration_text.dart:9-90`, `store_collaboration_text.dart:7-35` |

---

## 3. ③ 합의 납품일

### 3.1 바꾸는 것

- `offer_versions`에 `delivery_due_date date NULL`을 더한다(한국 날짜). **비어 있으면 "결제 후 14일"**(지금 규칙)이다.
- 판본을 내는 세 길(사장님 오퍼 A5·F1→F2, 크리에이터 역제안 F6→F2, 사장님 "고쳐서 다시 보내기")이 같은 칸을 받는다. 가게의 모집 조건(`stores`의 보상 사본)에는 날짜를 두지 않는다 — 모집 조건은 날짜가 정해지지 않은 공개 조건이고, 판본 1이 모집 조건에서 만들어질 때 날짜는 비어 있다.
- 수락된 판본의 날짜는 협업 `terms` 사본에 함께 들어간다(`copyOfTerms`).
- 협업의 `submitDueAt`(제출 기한, 이미 있는 칸)을 이렇게 정한다:
  - 날짜가 있으면 그 날 **한국 시간 23:59:59.999**(= 다음 날 0시 − 1ms).
  - 없으면 지금처럼 보관 시작(`fundedAt`) + 14일.
- 기한 작업(미제출 환급, 3·1일 전 알림)과 기한 뒤 제출 거부는 **그대로** 이 `submitDueAt`을 쓴다. 회의의 "날짜를 넘겨도 포스팅이 없으면 돈을 주지 않음" = 지금의 미제출 전액 환급이다.

### 3.2 날짜 검사

| 때 | 검사 | 어기면 |
|---|---|---|
| 판본을 낼 때 | 오늘(KST)+4일 ≤ 날짜 ≤ 오늘+60일 | 400 `VALIDATION_FAILED` "납품일은 {M월 D일}부터 {M월 D일}까지 고를 수 있어요." [제안] |
| 수락할 때 | 날짜 끝 시각 ≥ 지금 + 4일 (결제 기한 3일 + 하루) | 409 `CONFLICT` "납품일이 너무 가까워 수락할 수 없어요. 날짜를 바꿔 다시 제안해 주세요." [제안] (수락하려던 쪽은 F1/F6로 새 판본을 낸다) |
| 결제를 만들 때(A8) | 날짜 끝 시각 ≥ 지금 + 24시간 | 409 `CONFLICT` "합의한 납품일이 너무 가까워 결제할 수 없어요." [제안] (결제 기한이 지나 오퍼가 만료되면 새 제안) |

- 날짜가 비어 있으면 세 검사 모두 통과다(14일 규칙).
- 판본은 응답 기한이 7일이라 판본을 낸 때의 검사만으로는 수락 때 이미 지난 날짜를 막지 못한다. 그래서 수락 때 다시 본다.
- Ruling R1: **납품일은 판본의 "날짜" 칸이고, 비우면 결제 후 14일** — 회의가 "날짜만 입력"이라 했고, 기본값을 지금 규칙으로 두면 날짜를 넣지 않는 판본·이미 진행 중인 협업이 하나도 바뀌지 않는다 — 틀리면(예: 날짜가 아니라 "결제 후 N일"을 원했다면) 판본 한 칸의 뜻만 바뀌는 수준이라 칸을 `delivery_days int`로 더해 옮기면 된다. 이미 합의된 날짜는 계약이라 바꾸지 않는다.
- Ruling R2: **수락 때 4일, 결제 때 24시간 여유를 요구하고 최대 60일** — 수락 뒤 결제까지 최대 3일이 걸리므로 그보다 가까운 날짜는 결제하자마자 환급되는 협업을 만든다. 60일은 보관 기간 상한~~(브랜드 60일 점검과 같은 값)~~ (2026-11-26, 광고주 통합 M13) — 틀리면 경계값만 서버 상수(`DELIVERY_MIN_LEAD_DAYS`, `DELIVERY_MAX_DAYS`)로 바꾼다. 돈 손실은 없다(거절은 결제 전에 일어난다).

### 3.3 화면

| 화면 | 바뀌는 것 [제안] |
|---|---|
| F2 보내기 전 검토 | 사용권 줄 아래에 "납품일" 줄: 값 "결제 후 14일 안" 또는 "{M월 D일}까지". 누르면 날짜 고르기(달력, 범위는 3.2). "결제 후 14일 안"으로 되돌리는 선택지 |
| F6 내 방식으로 제안 | 표현 원칙 아래 같은 줄 |
| 제안 상세(F3에서 엶) | 같은 줄. 이전 판본과 다르면 바뀐 표시(초록) |
| A6 받은 오퍼 / D2 | 보상 아래 한 줄 "납품일 {M월 D일}까지" (비어 있으면 줄 없음) |
| A8 결제 | 내역 위에 "납품일 {M월 D일}까지 · 지나도 콘텐츠가 없으면 전액 돌려드려요" |
| A7·S19 | 제출 단계 아래 글이 이미 `dueLabel(submitDueAt)`("11월 23일까지")라 바뀌지 않는다 [코드] `collaboration_text.dart:23` |

- 화면 문구는 모두 [제안]이다. 새 줄이 기존 캔버스 화면에 들어가므로 소유자 지시(회의 우선)와 ⑦ 원칙("새 것은 토큰·공용 위젯으로, 문구는 [제안]")을 따른다.

---

## 4. ③ 납품 확인 후 지급

### 4.1 흐름

```text
가게 오퍼:
AWAITING_PAYMENT → FUNDED ──(링크 제출)──→ COUNTING ─────────────────────────→ SETTLED
                     │                       │  납품 확인 대기(48h)                  ▲
                     │                       │   ├ 사장님 "납품 확인" / 48h 자동 ──┤ (제공 혜택만: 확인 즉시)
                     │                       │   │                                  │ (돈 있음: 측정 7일 끝 + F4 확인 뒤, 지금과 같음)
                     │                       │   └ 사장님 "문제가 있어요" → HALTED(DELIVERY_DISPUTED) → 운영 resolve-delivery
                     └─(합의 납품일 지남)→ REFUNDED
```

- **단계(`stage`) 값을 더하지 않는다.** 링크 제출 뒤의 "납품 확인 대기"는 `COUNTING` 안의 하위 상태로, 새 표 `delivery_confirmations`가 담는다. 공통 21장이 이미 "`COUNTING`은 조회 자료가 확인될 때까지 이어진다"로 같은 모양을 쓰고 있다 [읽음].
- 제공 혜택만(`settlementMethod = NONE`) 오퍼: 제출 때 `FUNDED → COUNTING`(지금은 `FUNDED → SETTLED`)이고, 납품이 확인되는 트랜잭션에서 `COUNTING → SETTLED` + 보관함 줄(`endings.onEnded`). 두 전이 모두 이미 허용된 전이라 전이 표는 그대로다 [코드] `collaboration-stage.ts:42-43`.
- 돈이 있는 오퍼(고정 현금만, 조회수 수당 포함): 측정 7일 일정은 **링크 제출 시각부터** 그대로 시작한다(조회수는 게시 직후부터 세야 한다). 납품 확인은 그 7일 중 앞의 48시간에 끝난다. 정산 작업(`settle`)이 돌 때 납품이 확인돼 있지 않으면 정산하지 않는다(4.3 관문).
- Ruling R3: **납품 확인은 가게 오퍼 전부(제공 혜택만·고정 현금·조회수 수당)에 두고~~, 브랜드 계약에는 두지 않는다~~** — 회의는 "받은 쪽이 확인해야 돈이 나감"을 일반 규칙으로 말했고 한 화면(A7/S19)에서 갈래가 줄어든다. 조회수 수당 오퍼에서 F4는 "숫자가 맞는가", 납품 확인은 "약속한 게시물이 올라왔는가"로 뜻이 다르다. ~~브랜드 계약은 초안 승인(`APPROVED`) 뒤에만 링크를 받으므로 같은 확인이 이미 있다~~ (2026-11-26, 광고주 통합 M5) — 틀리면(조회수 수당 오퍼는 F4만으로 충분했다면) 사장님 확인 한 번이 늘 뿐 돈은 늦어지지 않는다(48시간 < 7일). 되돌리기: 제출 때 `settlementMethod`가 `PER_VIEW`·`FIXED_AND_PER_VIEW`면 확인 행을 만들지 않게 한 줄 바꾸면 관문이 "행 없음 = 확인됨"으로 통과한다(R8).
- Ruling R4: **새 `stage` 값 없이 `COUNTING` + `delivery_confirmations` 표로 담는다** — 새 단계 값은 `HALTABLE`·`isMoneyHeld`·`storeInProgressStages`·`buildSteps`·앱 `CollaborationStage`·운영 `FORCEABLE_STAGES`·지갑·탈퇴 검사 등 열 곳 넘게 바뀐다 [코드]. 하위 상태 표는 전이 표를 건드리지 않는다 — 틀리면(단계 값이 꼭 필요했다면) 표의 상태에서 단계를 계산해 옮길 수 있다(정보 손실 없음). 대가: "지금 어디인가"를 `stage`만으로 답하지 못하고 협업 모델의 `delivery` 칸을 함께 봐야 한다(공통 1장 "stage가 유일한 기준"의 예외를 공통 모델에 적었다).

### 4.2 납품 확인 표와 상태

`delivery_confirmations` (새 표, RLS 켬, 정책 없음)

| 칸 | 뜻 |
|---|---|
| `collaboration_id` (유일) | 협업 하나에 한 줄 |
| `status` | `PENDING` / `CONFIRMED` / `DISPUTED` (새 enum `delivery_status`) |
| `confirm_due_at` | 제출 시각 + 48시간. 이 시각에 `delivery-auto-confirm` 작업 |
| `confirmed_at`, `confirmed_by` | 확인 시각, `COMMISSIONER` / `AUTO` / `OPERATOR` (기존 enum `settlement_confirmer` 재사용) |
| `dispute_reason` | `LINK_BROKEN` / `NOT_AS_AGREED` / `POST_REMOVED` / `OTHER` (새 enum) |
| `dispute_note` | 200자 이하, 선택 |
| `disputed_at` | |
| `created_at`, `updated_at`, `deleted_at` | 공통 규칙 |

- 행은 **링크 제출 트랜잭션**에서 만든다(`FUNDED → COUNTING`과 같은 트랜잭션). 제출을 되돌릴 때(`undoSubmission`) 행도 지운다(소프트 삭제가 아니라 같은 트랜잭션 롤백 또는 삭제 — 실행 계획에서 정한다).
- 사장님 "납품 확인": `PENDING → CONFIRMED`(조건부). 제공 혜택만이면 같은 트랜잭션에서 `COUNTING → SETTLED` + `onEnded`.
- 48시간 자동 확인: 같은 길, `confirmed_by = AUTO`. 작업 키 `delivery-auto-confirm:{협업 id}`.
- 사장님 "문제가 있어요": `PENDING → DISPUTED`(조건부) + 협업 `COUNTING → HALTED`(사유 `DELIVERY_DISPUTED`, `stageBeforeHalt = COUNTING`) + 작업 취소(`haltJobKeys`에 자동 확인 키 추가) + 운영자 메일 + 양쪽 알림 "협업이 잠시 멈췄어요. 운영팀이 확인하고 연락드릴게요."(기존 `COLLABORATION_HALTED` 문구, 공통 19장과 같다). 이의는 **사장님만, 확인 기한 안에, 한 번**.
- 크리에이터는 확인·이의를 할 수 없다(받은 쪽의 확인이다). 남의 협업은 404, 크리에이터가 누르면 403, 상태가 맞지 않으면 409.

| 동작 | API | 권한 |
|---|---|---|
| 확인 | `POST /collaborations/:id/delivery/confirm` | 그 협업의 맡긴 쪽(가게 오퍼) |
| 이의 | `POST /collaborations/:id/delivery/dispute` `{ reason, note? }` | 같음 |
| 보기 | `GET /collaborations/:id`의 새 칸 `delivery: { status, confirmDueAt, confirmedAt, confirmedBy } \| null` | 당사자 |

### 4.3 정산 관문

`settle`(측정 7일 끝)과 고정 현금 한 걸음 정산이 돈을 옮기기 전에 본다:

| 확인 행 | 처리 |
|---|---|
| 없음 | **확인된 것으로 본다**(배포 전에 제출한 협업, R8. 되돌리기 스위치를 껐을 때, R9) |
| `CONFIRMED` | 지금처럼 진행 |
| `PENDING`이고 `confirm_due_at`이 지남 | 정산 작업이 **그 자리에서 자동 확인**(`AUTO`)하고 진행. 자동 확인 작업이 빠졌거나 실패해도 돈이 묶이지 않게 |
| `PENDING`이고 기한 전 | 던져서 큐가 다시 시도하게 한다(정상 흐름에서는 생기지 않는다: 48시간 < 7일) |
| `DISPUTED` | 협업이 이미 `HALTED`라 정산 작업은 단계에서 걸러진다 [코드] `settlements.service.ts:144-167` |

- F4 계산·자동 확인(조회 자료 48시간)은 관문 뒤에 지금 그대로다.
- Ruling R5: **정산은 납품 확인이 끝난 뒤에만. 기한이 지난 대기는 정산 작업이 직접 풀고, 확인 행이 없는 협업은 확인된 것으로 본다** — "확인해야 돈이 나감"을 장부 직전에 한 번 더 지키면서 "확인 대기가 끝나지 않아 돈이 묶이는" 실패를 막는다 — 틀리면(관문 버그로 정산이 멈추면) 돈은 보관에 남을 뿐 잘못 나가지 않는다. 운영 `resume-settlement`·`force-payout`으로 끝낼 수 있다. 거꾸로 관문이 너무 느슨하면(확인 전 지급) 장부를 되돌릴 수 없으니 관문 시험이 계획의 1순위 검토 항목이다.

### 4.3.1 확인 대기의 자가 복구 (교차 검토 C-1, 2026-11-25)

관문(4.3)은 돈이 있는 오퍼만 지킨다. **제공 혜택만 오퍼에는 정산(`settle`) 작업이 없다.** 그래서 이 설계의 첫 판에는 두 구멍이 있었다 [코드]:

1. `delivery-auto-confirm` 작업 하나가 빠지면(Redis 유실, 재시도 소진) 대신 풀어 줄 작업이 없어 협업이 `COUNTING`에 남는다. 그동안 `isMoneyHeld`가 참이라 탈퇴·차단이 막힌다(`collaboration-stage.ts:179-184`).
2. 확인 대기 중 신고가 들어오면 협업이 `HALTED`(`stageBeforeHalt = COUNTING`)가 되고(`safety.service.ts:190`, `HALTABLE` `collaboration-stage.ts:145-147`) `haltJobKeys`가 자동 확인 작업까지 취소한다. 운영 `resume`은 `COUNTING`으로 돌아갈 때 `submittedAt`·`countingEndsAt`이 모두 있어야 하는데(`ops.service.ts:168-175`) 제공 혜택만 제출은 `countingEndsAt`을 넣지 않는다(`submissions.service.ts:97-110`, `counted`일 때만). `force-refund`도 보관 금액 0원이라 거절된다(`ops.service.ts:389-391`). `resume`이 통과하더라도 `rescheduleCounting`(`:299-331`)은 자동 확인 작업을 다시 올리지 않는다.

고치는 길(셋이 겹쳐서 지킨다):

| 길 | 대상 | 하는 일 |
|---|---|---|
| ① 정산 관문(4.3) | 돈 있는 오퍼 | 지금 그대로. 기한 지난 `PENDING`을 정산 작업이 자동 확인 |
| ② 읽을 때 확인 | 모든 가게 오퍼 | 협업을 읽는 길(`GET /collaborations/:id`, 협업 목록, 납품 확인·이의 API 앞)이 `stage = COUNTING`이고 확인 행이 `PENDING`이며 `confirm_due_at ≤ 지금`이면 그 자리에서 `DeliveriesService.autoConfirm`(자동 확인 작업과 같은 메서드, 조건부 갱신)을 부른 뒤 읽는다. `HALTED`에서는 하지 않는다 |
| ③ 운영 재개 | 신고·운영 `halt`로 멈춘 확인 대기 | `resume`이 `COUNTING`으로 돌아갈 때 확인 행이 `PENDING`이면: `countingEndsAt` 검사를 제공 혜택만에는 요구하지 않고, `confirm_due_at = max(원래 기한, 지금 + 24시간)`으로 늘리고(같은 트랜잭션), 커밋 뒤 자동 확인 작업을 새 기한에 다시 올린다. 돈 있는 오퍼는 정산 작업을 `max(지금, countingEndsAt, 새 confirm_due_at)`에 올린다(관문의 "기한 전" 가지에 걸려 재시도를 소진하지 않게). 납품 이의(`DISPUTED`)로 멈춘 협업은 지금처럼 `resume`이 거절한다(4.4) |

- Ruling R18: **확인 대기는 정산 관문·읽을 때 확인·운영 재개의 세 길로 스스로 풀리게 하고, 제공 혜택만 제출에 `countingEndsAt`을 넣는 안과 하루 한 번 정리 작업은 고르지 않는다** — 제공 혜택만 협업에 `countingEndsAt`을 넣으면 `rescheduleCounting`이 낼 돈이 없는 협업에 `settle` 작업을 올리고 앱 줄 설명이 "집계 중 · N일 남음"(`collaboration_text.dart:79-80`)으로 바뀌어 뜻이 틀어진다. 하루 한 번 정리 작업은 반복 작업 기반이 없어(`jobs/job-names.ts`의 작업은 모두 한 번짜리) 새 기반을 들여야 한다. 읽을 때 확인은 오퍼의 "읽을 때 만료"(`offer-rules.ts:29-43`, `offers.service.ts:872-897`)와 같은 모양이라 새 기반 없이 끝나고, 조건부 갱신이라 몇 번 불려도 결과가 같다. 재개 때 24시간을 보장하는 것은 멈춘 동안 사장님이 이의할 기회를 잃지 않게 하려는 것이다 — 틀리면 비용: GET이 상태를 바꾸는 예외가 하나 늘고(오퍼에 이미 있는 예외와 같은 종류), 아무도 협업을 읽지 않으면 제공 혜택만 협업은 그동안 `COUNTING`에 남는다(돈 0원). 돈 있는 오퍼의 지급은 측정 7일·F4 일정이 정하므로 재개 연장 24시간으로 늦어지는 경우는 재개가 측정 끝 하루 안쪽일 때뿐이다. 되돌리기: ②는 읽는 곳 한 줄 호출을 빼면 되고, ③은 연장 계산만 빼면 된다.

### 4.4 이의와 운영 명령

새 운영 명령 **`resolve-delivery --collaboration <id> --decision confirm|reject --reason <글>`** (`api/src/ops`).

| 결정 | 제공 혜택만 | 돈 있음 |
|---|---|---|
| `confirm` | 확인 행 `CONFIRMED(OPERATOR)`, `HALTED → SETTLED` + 보관함 "완료한 협업" | 확인 행 `CONFIRMED(OPERATOR)`, `HALTED → COUNTING`, 남은 측정·정산 작업 다시 올림(기존 `rescheduleCounting`) |
| `reject` | `HALTED → REFUNDED`(돈 없음), 보관함 사유 `HALTED_REFUND`(아래) | 기존 `force-refund`와 같은 길: 보관액 + **수수료 전액 환급**, `REFUNDED`, 사유 `HALTED_REFUND`(아래) |

- 보관함 사유: 지금 가게 오퍼의 `REFUNDED`는 단계만 보고 늘 `MISSED_DEADLINE`("기한 안에 올리지 못함")이 된다 [코드] `api/src/keep/keep-rules.ts:93`(~~`:62`는 브랜드 계약 분기~~ (2026-11-26, 광고주 통합 M5)). 납품 불인정은 기한을 지킨 협업이므로 `HALTED_REFUND`로 남겨야 한다. 그런데 판단 재료를 협업의 멈춤 사유(`haltedReason`)에 기댈 수 없다 [코드]: `EndedCollaboration`에는 그 칸이 없고(`keep-rules.ts:12-22`, 읽기는 `keep.repository.ts:87-102`), `forceRefund`는 `REFUNDED`로 옮기는 같은 갱신에서 `haltedReason: null, stageBeforeHalt: null`로 지운 뒤 `endings.onEnded`를 부른다(`ops.service.ts:395-400`). 그래서 **확인 행의 상태**를 쓴다: 가게 오퍼의 `REFUNDED`이고 `delivery_confirmations.status = 'DISPUTED'`이면 `HALTED_REFUND`, 아니면 지금처럼 `MISSED_DEADLINE`. `resolve-delivery --decision reject`는 확인 행을 `DISPUTED`로 둔 채 끝낸다(지우거나 바꾸지 않는다). 운영자가 `resolve-delivery` 대신 `force-refund`를 바로 써도 같은 결과다.
- Ruling R19: **납품 불인정 환급의 보관함 사유는 확인 행 `DISPUTED`로 판정한다** — 확인 행은 종료 뒤에도 지워지지 않고, 협업의 멈춤 칸은 `forceRefund`가 종료 갱신에서 지운다. 판정이 칸 하나(행 상태)라 `onEnded`를 부르는 순서에 기대지 않는다 — 틀리면 비용: 보관함 사유 글자 하나("기한 안에 올리지 못함" ↔ "운영 확인 후 환급")가 틀리고 돈은 영향 없다. 이의 뒤 운영 `confirm`으로 `CONFIRMED`가 된 협업이 나중에 다른 이유로 환급되면 `MISSED_DEADLINE`으로 남는다(지금 규칙과 같다).
- 이의 중인 협업에 `resume`을 쓰면 거절한다("납품 이의는 resolve-delivery로만 풀어요."). 이의 행(`DISPUTED`)은 `resume`이 풀 수 없어 관문에 다시 걸리므로 막아 두는 편이 안전하다 [추정].
- 신고·운영 `halt`로 멈춘 **확인 대기(`PENDING`)** 협업의 `resume`은 허용하고, 확인 기한 연장·자동 확인 작업 재등록을 함께 한다(4.3.1 ③, Ruling R18).
- `show`의 출력에 "납품 확인: {상태} / 기한 {시각} / {확인한 쪽}" 한 줄을 더한다.
- 모든 결정은 `ops_audit_logs`와 장부에 남는다(공통 2장).
- Ruling R6: **납품 이의는 협업을 멈추고 운영자가 confirm/reject 둘 중 하나로 끝낸다. reject는 수수료까지 전액 환급** — 회의 R27이 "관리자·약관으로"라 했고 지금 신고·F4 이의도 같은 모양(`HALTED` → 운영 명령)이다. 수수료 환급은 미제출 환급(공통 2장, 결제 설계 7장 4번)과 같은 기준 — 틀리면(수수료를 남겨야 했다면) 이미 나간 수수료는 회수할 수 없다. 그래서 reject는 운영자 손으로만 하고 자동 경로가 없다. 기준을 바꾸려면 `postingsForFullRefund` 대신 보관액만 돌려주는 줄을 쓰도록 명령 한 곳만 바꾼다.

### 4.5 알림

`NotificationsService` 하나로 보낸다(공통 13장). 새 종류는 `notification-catalog.ts`에 더한다.

| 사건 | 받는 사람 | 종류 | 문구 [제안] | 탭 / 끄기 |
|---|---|---|---|---|
| 링크 제출(가게 오퍼) | 사장님 | `DELIVERY_CONFIRM_REQUESTED`(새, 가게 오퍼의 `CONTENT_SUBMITTED`를 대신) | "{활동 이름}님이 콘텐츠를 올렸어요. {M월 D일 HH시}까지 확인해 주세요." | 협업 / 끌 수 없음 |
| 납품 확인(사장님·자동·운영) | 크리에이터 | `DELIVERY_CONFIRMED`(새) | "{가게 이름}이 납품을 확인했어요." (자동: "납품이 확인됐어요.") | 협업 / 끌 수 없음 |
| 납품 이의 | 양쪽 | 기존 `COLLABORATION_HALTED` | "협업이 잠시 멈췄어요. 운영팀이 확인하고 연락드릴게요." | 기존 |
| 운영 confirm | 크리에이터 | `DELIVERY_CONFIRMED`(`DeliveriesService`가 보낸다 — 운영 모듈은 알림을 보내지 않으므로 확인 처리를 정산 모듈 서비스에 맡긴다) | "납품이 확인됐어요." | 협업 / 끌 수 없음 |
| 운영 reject | — | **보내지 않는다.** [코드] 운영 명령은 지금 어떤 알림도 보내지 않는다(`api/src/ops/`에 `NotificationsService` 사용이 없다. `force-refund`도 같다). 이의 때 양쪽에 간 "운영팀이 확인하고 연락드릴게요"대로 운영자가 직접 연락한다 | — | — |

- ~~브랜드 계약의 `CONTENT_SUBMITTED`는 그대로다.~~ (2026-11-26, 광고주 통합 M5)
- 제공 혜택만 오퍼는 지금도 정산 알림을 보내지 않는다 [코드] (시험 `settlements.e2e-spec.ts:967`). 확인으로 끝날 때도 사장님에게 따로 알리지 않는다.

### 4.6 화면 — A7(크리에이터)·S19(사장님 진행 화면)

- 단계 막대는 **다섯 칸 그대로**다(캔버스 A7). 납품 확인은 "콘텐츠 올리고 링크 제출" 단계 아래 글과 S19의 상자로 보인다.
- Ruling R7: **새 단계 칸을 만들지 않고 제출 단계 아래 글·상자로 보인다** — 기존 화면의 캔버스 일치 규칙을 최대한 지키고, 서버 `buildSteps`의 다섯 칸(앱 `StepKey`)을 바꾸지 않아 시험이 덜 깨진다 — 틀리면 단계 칸을 하나 더하는 앱·서버 작업 한 번(돈과 무관).

| 화면 | 상태 | 보이는 것 [제안] |
|---|---|---|
| A7 제출 단계 아래 | `PENDING` | "사장님 확인을 기다려요 · {M월 D일 HH시} 자동 확인" |
| | `CONFIRMED` | "사장님이 확인했어요" / 자동이면 "확인됐어요" |
| | `DISPUTED`(협업 `HALTED`) | "운영팀이 확인하고 있어요" |
| A7 협업 탭 줄 설명(`activeRowSubtitle`) | 제공 혜택만 + `PENDING` | "사장님 확인을 기다려요" (지금은 `countingEndsAt`이 없어 "집계 중"이 나온다 [코드] `collaboration_text.dart:76-80`) |
| | `DISPUTED`(협업 `HALTED`) | "운영팀이 확인하고 있어요" (지금은 `HALTED`면 늘 "집계를 확인하고 있어요" [코드] `collaboration_text.dart:81-82`. 다른 사유의 `HALTED`는 그대로) |
| S19 제출 단계 아래 + 상자 | `PENDING` | 상자 제목 "올라온 콘텐츠를 확인해 주세요", 링크 줄(누르면 열림), 안내 "{M월 D일 HH시}까지 확인하지 않으면 자동으로 확인돼요. 확인해야 크리에이터에게 지급돼요.", 버튼 "문제가 있어요"(보조) / "납품 확인"(주) |
| | "문제가 있어요" 시트 | 사유 넷: "링크가 열리지 않아요", "약속한 콘텐츠가 아니에요", "게시물이 내려갔어요", "기타" + 설명(200자, 선택). 버튼 "운영팀에 알리기". 안내 "협업이 잠시 멈추고 운영팀이 양쪽에 연락드려요." |
| | `CONFIRMED` | 상자 없음. 제출 단계 아래 "납품을 확인했어요" |

- 새 시트·상자는 `core/theme` 토큰과 공용 위젯으로 만든다(⑦).
- Ruling R22: **납품 이의로 멈춘 협업은 A7 탭 줄 설명도 "운영팀이 확인하고 있어요"로 바꾼다(다른 사유의 멈춤은 "집계를 확인하고 있어요" 그대로)** — 같은 화면에서 제출 단계 아래 글("운영팀이 확인하고 있어요")과 탭 줄("집계를 확인하고 있어요")이 다른 말을 하면 크리에이터가 집계 문제로 오해한다. 이의 멈춤은 집계와 무관하고, 문구는 4.2의 멈춤 알림("운영팀이 확인하고 연락드릴게요")과 맞는다 — 틀리면 비용: 앱 문구 한 줄. 판단 재료는 협업 모델의 `delivery.status = DISPUTED`(Task 8이 내려 줌)라 서버 변경이 없다.

### 4.7 협업 단계·작업·알림·화면에 미치는 영향 (한눈에)

| 곳 | 지금 | 바뀐 뒤 | 파일 |
|---|---|---|---|
| `stage` 전이 | 제공 혜택만: 제출 `FUNDED→SETTLED` | 제출 `FUNDED→COUNTING`, 확인 `COUNTING→SETTLED`. 전이 표 변경 없음 | `submissions.service.ts`, 새 `deliveries` 서비스(정산 모듈 안) |
| `submitDueAt` | 결제·수락 + 14일 | 판본 날짜가 있으면 그 날 끝, 없으면 + 14일 | `collaboration-stage.ts`(`initialStoreOfferState`), `payments.service.ts:545` |
| 작업 큐 | 14종 + 초안 3종 | + `delivery-auto-confirm`(제출 + 48h) | `jobs/job-names.ts`, `settlements/job-keys.ts`(`haltJobKeys`에 추가) |
| 정산 | `settle`가 바로 계산·지급 | 관문(4.3) 뒤에 | `settlements.service.ts:132-172`, `:277-301` |
| 미제출 환급·기한 알림 | 그대로 | 그대로(기한 값만 다름) | `deadlines.service.ts` |
| 운영 | 13개 명령 | + `resolve-delivery`, `resume`의 이의 거절과 확인 대기 재개(4.3.1 ③), `show` 한 줄 | `ops/commands/command-specs.ts`, `ops.service.ts`(`resume`, `rescheduleCounting`), `ops.runner.ts` |
| 협업 읽기 | 읽기만 | 기한 지난 확인 대기를 그 자리에서 자동 확인(4.3.1 ②) | `collaborations.service.ts`(상세·목록), `deliveries.service.ts` |
| 알림 | `CONTENT_SUBMITTED`(사장님) | 가게 오퍼는 `DELIVERY_CONFIRM_REQUESTED`, + `DELIVERY_CONFIRMED` | `notification-catalog.ts` |
| 보관함 | 제공 혜택만은 제출 때 "완료" | 확인 때 "완료" | `keep/collaboration-endings.service.ts` 호출 위치 |
| 협업 모델 | `submitDueAt` 등 | + `delivery`, `terms.deliveryDueDate` | `collaborations/dto/collaboration.model.ts`, `collaborations.service.ts:700-740` |
| 단계 막대 | 제공 혜택만: 제출 = 정산 시각 | 정산 시각 = 확인 시각(정산 행이 없으니 확인 행의 `confirmed_at`) | `collaboration-view.ts` |
| 앱 A7 | 다섯 칸 | 다섯 칸 + 제출 아래 상태 글, 탭 줄 설명 | `collaboration_text.dart`, `collaboration_page.dart` |
| 앱 S19 | 다섯 칸 | + 확인 상자·시트 | `store_collaboration_page.dart`, `store_collaboration_text.dart`, 새 `widgets/delivery_dispute_sheet.dart` |
| 탈퇴·차단 | `COUNTING`은 돈 보관 중 | 제공 혜택만 협업도 확인 대기 48시간 동안 `COUNTING`이라 탈퇴·차단이 막힌다(돈은 0원) | `isMoneyHeld` [코드] `collaboration-stage.ts:179-184` — 바꾸지 않는다, 48시간이라 받아들임. 48시간을 넘겨 남지 않게 하는 것은 4.3.1 |

### 4.8 기존 시험이 깨지는 곳

| 시험 | 깨지는 이유 | 고치는 방향 |
|---|---|---|
| `api/test/settlements.e2e-spec.ts:463` "keeps the voucher only path settling on submission" | 제출 즉시 `SETTLED`가 아니다 | "waits for the owner's delivery confirmation before settling a voucher only collaboration"로 바꾸고 확인 뒤 `SETTLED` |
| `api/test/keep-endings.e2e-spec.ts:424` "creates completed entries immediately when a voucher only offer is submitted" | 보관함 줄이 확인 때 생긴다 | 제출 뒤 없음, 확인 뒤 있음 |
| `api/test/collaborations.e2e-spec.ts:1542` "lets the owner send a new offer after a voucher-only collaboration settled" | 제출만으로 `SETTLED`가 안 된다 | 확인을 한 단계 더한다 |
| `api/src/collaborations/collaboration-view.spec.ts:120` "settles a voucher-only offer on submission with the submit time as the settle time" | 정산 시각 = 확인 시각 | 기대값 수정 |
| `api/test/keep-endings.e2e-spec.ts:980` 근처(`submit(none, REEL)` 뒤 정리 작업) | 제출 뒤 단계가 `COUNTING` | [확인 필요] 기대 단계 |
| `api/test/settlements.e2e-spec.ts:821`·`:832`·`:795` 고정 현금·조회수 수당 정산 | 관문 — 시험 시계가 7일 넘게 가면 4.3의 "기한 지난 대기 → 자동 확인"으로 통과할 것 [추정] | 통과하면 그대로, 실패하면 확인 단계를 더한다 |
| `api/test/payments.e2e-spec.ts:755` "schedules the unsubmitted refund 14 days after funding" | 날짜 없는 판본은 그대로 14일 | 그대로 통과 [추정]. 날짜 있는 판본 시험을 더한다 |
| `api/test/offers.e2e-spec.ts:2098` "creates a FUNDED collaboration with a 14 day due date when a voucher-only offer is accepted" | 같음 | 그대로 [추정] |
| `api/src/collaborations/collaborations.service.spec.ts:418`, `api/test/store-result.e2e-spec.ts:231` | 제공 혜택만 협업의 모양 | [확인 필요] 돌려 보고 판단 |
| 앱 `app/test/features/collaboration/collaboration_text_test.dart`, `collaboration_page_test.dart`, `store_collaboration_page_test.dart` | 협업 모델에 `delivery`가 생기고 줄 설명이 바뀐다 | 가짜 저장소 고정값에 `delivery: null`을 기본으로 두면 대부분 그대로 |
| DB 시험 `api/test/db/collaboration-schema.db-spec.ts` | 새 표·enum | 새 시험 파일로 더한다 |

### 4.9 마이그레이션 (모두 additive)

```sql
-- 계획 1, 마이그레이션 하나. public. 접두를 쓰지 않는다.
ALTER TABLE "offer_versions" ADD COLUMN "delivery_due_date" DATE;          -- NULL = 결제 후 14일
CREATE TYPE "delivery_status" AS ENUM ('PENDING', 'CONFIRMED', 'DISPUTED');
CREATE TYPE "delivery_dispute_reason" AS ENUM ('LINK_BROKEN', 'NOT_AS_AGREED', 'POST_REMOVED', 'OTHER');
CREATE TABLE "delivery_confirmations" (...);                                -- 4.2
ALTER TABLE "delivery_confirmations" ENABLE ROW LEVEL SECURITY;             -- 정책 없음
ALTER TABLE "delivery_confirmations" ADD CONSTRAINT ... CHECK (char_length("dispute_note") <= 200);
-- 새 알림 종류(4.5). notification_kind는 Postgres enum이다(schema.prisma:983-1026). 값 추가만 하고 같은 마이그레이션 안에서 이 값을 쓰지 않는다.
ALTER TYPE "notification_kind" ADD VALUE 'DELIVERY_CONFIRM_REQUESTED';
ALTER TYPE "notification_kind" ADD VALUE 'DELIVERY_CONFIRMED';
```

- enum 값 추가는 기존 `20261122143214_draft_reminder_notifications/migration.sql:3-4`와 같은 방식이다 [코드] (교차 검토 I-1).

- 기존 행은 바꾸지 않는다(백필 없음). `delivery_due_date`가 NULL인 판본은 지금 규칙.
- `collaborations.terms` JSON 사본에 `deliveryDueDate`가 없으면 NULL로 읽는다(`readTerms`가 옛 사본을 읽는 길과 같다 [코드] `stores/reward-terms.ts`).

### 4.10 이미 진행 중인 협업의 이행 규칙

| 배포 시점의 상태 | 납품일 | 납품 확인 | 근거 |
|---|---|---|---|
| 오퍼 `SENT`(판본에 날짜 없음) | 없음 → 결제 후 14일. 새 판본부터 날짜를 넣을 수 있다 | 제출할 때 새 규칙 | 판본은 고치지 않는다(공통 7장) |
| 협업 `AWAITING_PAYMENT` | 사본에 날짜 없음 → 결제 후 14일 | 제출할 때 새 규칙 | |
| 협업 `FUNDED`(아직 제출 전) | 저장된 `submitDueAt` 그대로 | **배포 뒤 제출하면 새 규칙**(확인 대기 48시간) | Ruling R8 |
| 협업 `COUNTING`(이미 제출) | — | **확인 행 없음 = 확인된 것**. 옛 규칙대로 정산 | 4.3 |
| `HALTED` | 그대로 | 확인 행 없음 → 옛 규칙. 운영 명령은 지금처럼 | |
| `SETTLED`·`REFUNDED`·`CANCELLED` | 그대로 | 해당 없음 | |

- Ruling R8: **배포 뒤에 링크를 제출한 협업부터 새 규칙, 배포 전에 제출한 협업은 옛 규칙** — 기준이 "확인 행이 있는가" 하나라 코드가 시각을 비교하지 않고, 돈이 이미 측정 중인 협업의 지급일이 바뀌지 않는다. 배포 전 결제·배포 뒤 제출인 협업은 확인이 하나 늘지만 48시간 < 7일이라 지급일은 같다(제공 혜택만은 종료가 최대 48시간 늦다, 돈 없음) — 틀리면(옛 협업도 확인을 받아야 했다면) 이미 정산된 돈은 되돌릴 수 없다. 그러나 배포 전 규칙 자체가 "확인 없이 지급"이었으므로 새로 생기는 손실은 없다.

### 4.11 틀렸을 때와 되돌리는 법

- Ruling R9: **서버 설정 `DELIVERY_CONFIRMATION_ENABLED`(기본 `true`)를 둔다. 끄면 링크 제출이 확인 행을 만들지 않고 제공 혜택만은 지금처럼 바로 `SETTLED`** — 관문(4.3)이 "행 없음 = 확인됨"이라 스위치 하나로 옛 동작으로 돌아가고, 이미 만든 `PENDING` 행은 자동 확인 작업이 48시간 안에 끝낸다. 마이그레이션을 되돌리지 않는다 — 틀리면(스위치가 운영에서 꺼진 채 잊히면) 확인 없이 지급되는 옛 동작이다. 그래서 `GET /config`에 값을 내려 S19가 상자를 숨기고, 꺼져 있으면 서버 시작 때 경고 한 줄을 남긴다. [코드] 지금 서버에는 시작 로그가 없고 시작 검사(`main.ts:15-19`의 `assertNoFakesInProduction`, `assertWorkerOnInProduction`)만 있으니 그 옆에 둔다(계획 1 T5a). 납품일(3장)은 스위치가 없다: 이미 합의된 날짜는 계약이고, 날짜 칸을 숨기면(앱) 새 판본은 모두 14일 규칙이 된다.

| 틀린 경우 | 비용 | 되돌리기 |
|---|---|---|
| 관문 버그로 정산이 안 됨 | 지급 지연(돈은 보관 중) | 스위치 끄기 + 운영 `resume-settlement`/`force-payout` |
| 관문 버그로 확인 전 지급 | 장부를 되돌릴 수 없음 | 예방: 계획 1의 검토 1순위, 관문 시험을 db 시험으로 |
| 자동 확인 작업 누락 | 돈 있음: 정산 작업이 7일째에 풀어 줌(4.3). 제공 혜택만: 협업을 읽을 때 풀림(4.3.1 ②) | 없음(자체 복구) |
| 확인 대기 중 신고로 멈춤 | 운영자가 확인할 때까지 대기 | 운영 `resume`(4.3.1 ③) |
| 납품일 검사가 너무 빡빡함 | 수락·결제 거절 → 새 판본 | 상수 조정 |
| 사장님이 이의를 남발 | 운영 부담, 지급 지연 | 운영 confirm. 반복되면 이의 횟수 제한(10장) |

---

## 5. ② 제안 단계 대화방

### 5.1 바꾸는 것

- **가게 오퍼의 대화방은 오퍼와 일대일이다.** 오퍼가 만들어질 때(사장님이 오퍼를 보냄 A5→F2, 크리에이터가 가게 페이지에서 "내 방식으로 제안" F6→F2) 같은 트랜잭션에서 방을 `OPEN`으로 만든다. 최신 판본이 수락돼 협업이 생기면 **같은 방에 협업을 붙인다**(`conversations.collaboration_id`를 채움). 새 방을 만들지 않는다~~ — 브랜드 쪽 `INQUIRY → MATCHED`가 같은 방을 쓰는 것과 같은 원리다(공통 1장)~~ (2026-11-26, 광고주 통합 M14).
- 판본 주고받기(F3·F6·F1→F2)는 그대로다. 대화방에서는 조건을 바꾸지 못한다. 대화로 말하고 판본 버튼으로 정한다(대조 ② 추천 (나)).
- ~~브랜드 계약의 방은 바뀌지 않는다(협업과 일대일).~~ (2026-11-26, 광고주 통합 M5)

### 5.2 데이터

- `conversations.collaboration_id`: NOT NULL → **NULL 허용**(제약을 푸는 변경이라 기존 행에 영향 없음). UNIQUE는 그대로.
- `conversations.offer_id uuid NULL UNIQUE REFERENCES offers(id)` 추가.
- CHECK `collaboration_id IS NOT NULL OR offer_id IS NOT NULL`.
- `closed_reason` CHECK를 `('BLOCKED', 'OFFER_ENDED')`로 넓힌다.
- 수락된 오퍼의 방은 `offer_id`와 `collaboration_id`를 둘 다 가진다.
- Ruling R10: **방의 주인을 "협업 또는 오퍼"로 넓히고, 협업이 생기면 같은 방에 붙인다** — 협업을 오퍼 때 미리 만드는 길(가게 오퍼에 계약 전 단계를 더하기)은 "가게 오퍼의 거절·만료는 협업이 생기기 전"(공통 12장), 추천 제외("끝나지 않은 협업이 있는 상대", 공통 5장), 진행 중 수, 보관함까지 바꾼다. 방 쪽은 대화 모듈 안에서 끝난다 — 틀리면(오퍼마다 방이 너무 많아지면) 방 목록에서 끝난 제안 방을 숨기는 화면 변경으로 줄인다. 방을 지우지 않는다(메시지는 법정 보관, 공통 20장).

### 5.3 규칙

| 일 | 규칙 |
|---|---|
| 참가자 | 가게 주인(오퍼의 가게 `ownerId`)과 크리에이터. `conversation_members` 두 줄. 권한은 지금처럼 **멤버 기준**(`requireMember`) |
| 열림 | 오퍼가 생길 때 `OPEN`. 두 사람 사이에 차단이 있으면 처음부터 `CLOSED(BLOCKED)`(지금 `openForCollaboration`과 같다). (2026-11-26 구현 Ruling) 새 오퍼는 만들 때 두 사람 사이 차단이 보이면 만들지 않고 받는 사람 확인과 같은 404를 준다. 두 사람 advisory lock으로 차단과 오퍼 생성을 줄 세운다. 그래서 "처음부터 `CLOSED(BLOCKED)`"는 옛 오퍼의 "대화하기"로 그때 만드는 방에만 쓰인다 |
| 안내 줄 | 오퍼 생성 "{이름}님이 제안을 보냈어요."(`OFFER_SENT`), 새 판본 "{이름}님이 판본 {n}을 보냈어요."(`OFFER_VERSION`), 수락(기존 `OFFER_ACCEPTED`), 종료 "제안이 종료됐어요."(`OFFER_ENDED`) [제안] |
| 끝난 제안 | 오퍼가 협업 없이 끝나면(`DECLINED`·`CANCELLED`·`EXPIRED`) 방을 `CLOSED(OFFER_ENDED)`로 닫는다. 읽기만 된다. 만료는 응답 기한 작업과 "읽을 때 만료" 두 길이 모두 `OffersService.settle` → `OffersRepository.expire`로 저장하므로, 방 닫기를 그 `expire`의 같은 트랜잭션(`alongWith`)에 넣는다(R20). (2026-11-26 구현 Ruling) 거절은 누른 순간이 아니라 30초 되돌리기가 끝나 확정될 때 방을 닫는다 |
| 수락 | 오퍼 수락 트랜잭션에서 방에 `collaboration_id`를 채운다. 방이 없으면(옛 오퍼) 그때 만든다 |
| 옛 오퍼 | 배포 전에 만든 `SENT` 오퍼는 방이 없다. `POST /offers/:id/conversation`(당사자만, 멱등: `offer_id` 유일)이 있으면 돌려주고 없으면 만든다. 앱의 "대화하기"가 이것을 부른다. (2026-11-26 구현 Ruling) 이미 끝난 옛 오퍼면 "제안이 종료됐어요." 줄 하나가 있는 `CLOSED(OFFER_ENDED)` 방을 돌려준다 |
| 차단 | 오퍼 방에서 차단하면 방을 닫고 **열린 오퍼(`SENT`)도 끝낸다**(종료 사유 `BLOCKED` 추가, 상대에게는 "제안이 종료됐어요"만). 수락된 오퍼(협업 `AWAITING_PAYMENT`)는 지금 규칙(결제 전이라 차단 가능 여부는 공통 9장 그대로). (2026-11-26 구현 Ruling) 차단으로 끝난 오퍼의 저장 모양은 보통 종료와 같다: 차단한 쪽이 응답할 차례였으면 `DECLINED`, 최신 판본을 쓴 쪽이면 `CANCELLED`, `endedBy` = 차단한 쪽, 사유 `BLOCKED`. 방은 `CLOSED(BLOCKED)`로 닫고 "제안이 종료됐어요." 줄 하나를 남긴다. 제안함에서 차단한 쪽은 "차단해서 종료"를 본다. 상대는 서버가 사유를 `NO_REASON`으로 주어 보통의 "이유 없이" 종료("종료")를 보고, 보통의 `OFFER_ENDED` 알림만 받는다 — 차단한 쪽이 "이유 없이"를 골라 끝낸 것과 응답·알림·방 줄이 모두 같다. 사유 없는 끝(사장님 자신의 결제 전 취소)은 옛 규칙대로 "종료"다. 거절 30초 되돌리기 동안의 차단은 거절을 확정하고 방을 `CLOSED(OFFER_ENDED)`로 "제안이 종료됐어요." 줄과 함께 닫으며 되돌리기를 거부한다. 이미 끝난 옛 오퍼를 차단한 사이에서 "대화하기"로 열면 방은 `CLOSED(BLOCKED)`로 생기고 같은 줄 하나를 단다 |
| 신고 | 오퍼 방 신고는 돈이 없으므로 멈춤 없이 저장·운영자 메일만(`safety.service.ts:316-333`가 이미 `collaborationId = null`을 다룬다 [코드]) |
| 방 머리 | 가게 이름, 최신 판본 요약 한 줄("판본 {n} · {형식} {편 수}편 · 최대 {금액}원"), 상태 한 줄("내가 응답할 차례" / "상대 대기"), 버튼 "제안 보기"(제안 상세로) [제안]. 조건 수정 버튼 없음. 차례는 F3 제안함과 **같은 함수**(`proposalGroup`)로 계산한다(R21) |
| 대화 목록 | 오퍼 방도 같은 목록. 이름 옆 꼬리 "제안 중" [제안]. `unreadCount` 계산은 그대로(멤버의 `lastReadSeq`) |
| 연락처 | 지금처럼 전화번호·이메일은 없다(공통 10장) |

- Ruling R11: **방은 오퍼를 보내는 순간 `OPEN`이다(받는 쪽의 "대화 열기" 없음)** — 회의가 역제안을 "대화방에서 글로" 하자 했고, 오퍼는 이미 받는 사람을 정해 보낸 것이라 메시지 요청(11번 화면)의 보호가 필요한 낯선 연락이 아니다. 앱에 전화번호·이메일 노출이 없다 — 틀리면(사장님이 크리에이터에게 메시지를 쏟아 내면) 차단·신고가 있고, 받은 쪽이 답하기 전까지 보낸 쪽 메시지를 5개로 제한하는 규칙을 더한다(서버 한 곳). 소유자 질문 Q3.
- Ruling R12: **대화방에서는 조건을 바꾸지 않는다. 판본은 지금처럼 F3·F6·F1에서 낸다** — F3·F6·판본 규칙(공통 7장)을 버리지 않고 회의의 "글로 협의"만 더한다 — 틀리면(대화 안에서 조건 카드를 보내야 했다면) ~~브랜드 쪽 "조건 수정 제안" 첨부처럼~~ (2026-11-26, 광고주 통합 M5) 더하기 버튼에 "새 판본 보내기"(F1로 이동)를 붙이는 화면 작업.
- Ruling R13: **옛 `SENT` 오퍼에는 방을 미리 만들지 않고 "대화하기"를 누를 때 만든다** — 데이터 이관 SQL이 없어 되돌리기 쉽고, 앞으로 생길 다른 오퍼 생성 경로(8번 연락 전환 등)도 같은 길로 덮인다 [확인 필요: 연락 → 오퍼 전환 경로가 지금 `OffersRepository.create`를 쓰는지] — 틀리면 이관 SQL 한 번.
- Ruling R20: **오퍼 방을 닫는 일은 만료를 저장하는 한 곳(`OffersService.settle`의 `SENT → EXPIRED`, `expire`의 `alongWith`)에 둔다** — 만료는 작업이 아니라 시각이 지나면 저절로 되는 것이라 목록·상세·제안함을 읽는 길마다 `settle`로 저장된다(`offer-rules.ts:29-43`, `offers.service.ts:872-897`) [코드]. 작업 처리기만 고치면 작업이 늦거나 빠질 때 `EXPIRED` 오퍼의 방이 `OPEN`으로 남는다(교차 검토 I-4). `ACCEPTED → EXPIRED`(결제 기한)는 협업이 있는 방이라 닫지 않는다(공통 9장) — 틀리면 비용: 방 닫기가 오퍼 만료 트랜잭션에 묶여, 방 닫기가 실패하면 만료 저장도 되돌아간다(다음 읽기에서 다시 시도한다. 상태는 `storedStatusAt`이 계산하므로 화면은 이미 만료로 보인다).
- Ruling R21: **"차례" 판정 순수 함수(`OfferTimes`, `storedStatusAt`, `canUndoDecline`, `ProposalOfferState`, `proposalGroup`)를 `api/src/common/offer-turn.ts`로 옮기고, 오퍼 모듈(`offer-rules.ts`·`proposal-rules.ts`)은 같은 이름으로 다시 내보낸다. 대화 모듈은 방 머리를 만들 때 `common/offer-turn`을 직접 쓴다** — `OffersModule`이 이미 `ConversationsModule`을 import하므로(`offers.module.ts`) 대화 쪽이 오퍼 모듈을 부르면 순환이고, CLAUDE.md는 다른 모듈의 내부 파일 import를 금지한다 [코드]. `common/`에는 이미 두 모듈이 함께 쓰는 순수 규칙(`collaboration-policy.ts`, `collaboration-end.ts`)이 있다. 옮길 함수는 시각과 DB를 모르는 순수 함수라(`proposal-rules.ts:7`) 옮겨도 동작이 같고, 다시 내보내기로 기존 import 7곳을 고치지 않는다. 다른 안(오퍼 쪽이 방을 만들 때 머리 요약을 방에 저장)은 판본·만료마다 요약을 다시 써야 하고 만료가 시각으로 저절로 되는 규칙과 어긋난다 — 틀리면 비용: 파일 하나를 되돌려 옮기는 수준. 방 머리와 제안함이 같은 함수를 쓰므로 둘이 다르게 보이는 일은 없다.
- Ruling R14: **오퍼 방의 차단은 열린 제안도 끝낸다(`OfferEndReason`에 `BLOCKED` 추가)** — 차단한 상대의 제안이 제안함에 "응답하기"로 남으면 차단의 뜻이 없다 — 틀리면 종료 사유 한 값과 방 닫기 한 곳만 바뀐다.

### 5.4 대화방 생성 시점이 바뀌어 영향받는 곳

| 곳 | 영향 | 파일 |
|---|---|---|
| 오퍼 만들기 2곳 | 같은 트랜잭션에서 방 열기 + 안내 줄 | `offers/offers.service.ts`(`send`, `proposeToStore`), `offers.repository.ts:173-240` |
| 새 판본·종료·만료 | 안내 줄, 협업 없이 끝나면 방 닫기 | `offers.service.ts`(`proposeVersion`, `end`, `decline`, `cancel`, 만료를 저장하는 `settle` `:872-897`), `offers.repository.ts`(`expire` `:429-441`의 `alongWith`). 응답 기한 작업(`offer-response-expiry.handler.ts` → `expireUnanswered` `:717-721`)은 이미 `settle`을 거치므로 따로 고치지 않는다 [코드] |
| 수락 | `openForCollaboration` → `attachCollaboration(offerId, collaborationId)`(없으면 만듦) | `offers.service.ts:360-378`, `conversations.service.ts:130-176` |
| 방 목록·상세 | `room.collaboration`이 null일 수 있다. 제목·머리를 오퍼에서 만든다 | `conversations.service.ts:505-652`, `:874-982` |
| 실시간·푸시 | `MessageCreated.collaborationId`가 null일 수 있다 | `conversations.service.ts:426-500`, `message-notifier.ts` |
| 차단 | 오퍼 방에서 열린 오퍼 끝내기 | `safety/safety.service.ts` |
| 운영 `show-conversation` | 이미 방 id로 찾는다 [코드] `ops/commands/command-specs.ts:99-110`. 두 사람을 협업에서 읽는 `OpsRepository.readConversation`을 멤버 기준으로 고치고(8.1 K2), 출력에 "협업 없음(제안 중 · 오퍼 {id})"을 더한다 | `ops.service.ts:840-900`, `ops.repository.ts:72-101` |
| 보관함 | 협업 기준이라 영향 없음 [코드] `keep/keep.repository.ts`가 방을 읽는 이유 [확인 필요] | |
| ~~계약·브랜드~~ | ~~영향 없음(브랜드 방은 늘 협업이 있다)~~ (2026-11-26, 광고주 통합 M5) | |

### 5.5 기존 시험이 깨지는 곳

| 시험 | 이유 | 고치는 방향 |
|---|---|---|
| `api/test/offers.e2e-spec.ts:1979` "opens no conversation when the accept loses" | 방은 오퍼 때 이미 있다 | "attaches no collaboration to the offer room when the accept loses" |
| `api/test/offers.e2e-spec.ts:1920`, `:1356` 수락 때 방이 열림 | 방은 이미 있고 수락이 협업을 붙인다 | 기대를 "같은 방에 협업이 붙고 수락 안내 줄"로 |
| `api/test/conversations.e2e-spec.ts` 목록 수·상세 | 오퍼를 보내는 준비 단계가 방을 하나 더 만든다 | [확인 필요] 목록 길이를 세는 시험 |
| `api/test/conversations.e2e-spec.ts:784` "shows the accepted terms of a store offer in the room head" | 머리 모델에 오퍼 칸이 생김 | 기대 칸 추가 |
| `api/test/db/chat-contract-schema.db-spec.ts:179`(방 유일), `:200`(기존 협업마다 방 백필) | `collaboration_id` 유일·필수 | 유일은 그대로, NULL 허용 시험과 CHECK 시험을 더한다. (`:229`부터는 계약 유일성 시험이라 영향 없음) |
| `api/test/safety.e2e-spec.ts` 차단 | 오퍼 방 차단이 오퍼를 끝냄 | 새 시험 |
| 앱 `app/test/features/chat/*` | `Conversation.collaborationId`가 null일 수 있음 | 고정값 추가 |

### 5.6 마이그레이션 (계획 2)

```sql
ALTER TABLE "conversations" ALTER COLUMN "collaboration_id" DROP NOT NULL;
ALTER TABLE "conversations" ADD COLUMN "offer_id" UUID;
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_offer_id_key" UNIQUE ("offer_id");
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id");
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_owner" CHECK ("collaboration_id" IS NOT NULL OR "offer_id" IS NOT NULL);
ALTER TABLE "conversations" DROP CONSTRAINT "conversations_closed_reason";
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_closed_reason" CHECK ("closed_reason" IS NULL OR "closed_reason" IN ('BLOCKED', 'OFFER_ENDED'));
ALTER TYPE "offer_end_reason" ADD VALUE 'BLOCKED';
```

- 되돌리기: 오퍼 방이 생긴 뒤에는 `collaboration_id`를 다시 NOT NULL로 만들 수 없다(오퍼 방 행 때문에). 되돌릴 때는 기능만 끈다(앱의 "대화하기" 숨김 + 오퍼 생성 때 방을 만들지 않게). 이것이 이 묶음에서 유일하게 되돌리기 어려운 스키마 변경이라 계획 2의 첫 작업에서 소유자에게 알린다.

---

## 6. ⑤ 제안 읽음 — "상대가 봤어요"

- `offers`에 `seen_version int NULL`, `seen_at timestamptz NULL`을 더한다. 판본 행은 고치지 않는다(공통 7장 "판본은 고칠 수 없다").
- 받는 쪽(최신 판본을 쓰지 않은 쪽)이 제안 상세(F3에서 엶) 또는 받은 오퍼 상세(A6→D2)를 열어 **최신 판본이 화면에 보이면** 앱이 `POST /offers/:id/seen { version }`을 부른다. 서버는 당사자이고 차례인 쪽이며 `version = latest_version`일 때만 `seen_version = version, seen_at = now`(조건부, 이미 같으면 아무 일도 안 함). 그 밖에는 204로 조용히 무시한다(앱이 늦게 부른 경우). 조회(GET)가 상태를 바꾸지 않게 따로 둔다. (2026-11-26 구현 Ruling) 기록은 열린 제안(`SENT`, 응답 기한 전)에서 차례인 쪽이 부를 때만 한다. 끝난 제안에도 값이 남으므로 앱은 상대 답을 기다리는 열린 제안에서만 표시한다.
- 보낸 쪽이 보는 것: F3 "상대 대기" 줄 설명 끝에 " · 상대가 봤어요"(`seen_version = latest_version`일 때), 제안 상세 상태 줄 "상대가 봤어요 · {M월 D일 HH:mm}" [제안]. 새 판본을 내면 `latest_version`이 올라가 표시가 저절로 사라진다.
- 제안함 줄 모델 `ProposalRowModel`·상세 모델에 `seenByCounterpart: boolean`, `seenAt: string | null`(보낸 쪽에게만 값, 받는 쪽에게는 false/null).
- 대화 말풍선의 읽음은 하지 않는다(대화 설계 24행 유지).
- Ruling R15: **읽음은 오퍼의 최신 판본 단위로, 받는 쪽이 상세를 열었을 때만 기록한다** — 회의 R21은 "제안을 읽었는지"이고, 판본이 바뀌면 다시 봐야 하므로 판본 단위다. 목록에 줄이 보이는 것은 읽음이 아니다 — 틀리면(받는 쪽이 읽음을 원치 않으면) 기록을 끄는 개인 설정 하나. ~~브랜드 조건 버전에는 이번에 하지 않는다(10장).~~ (2026-11-26, 광고주 통합 M5)

---

## 7. R26 면책 문구 · R28 예약 안내

### 7.1 R26 면책

- 서버 `GET /config`에 `notices.collaborationDisclaimer: string`을 더한다. 기본값 [제안]: "Cora는 협업을 연결하고 대금을 보관해요. 방문·체험 중 생긴 사고나 손해는 가게와 크리에이터가 직접 해결해야 해요. 자세한 내용은 이용약관을 확인해 주세요." 앱을 다시 빌드하지 않고 문구를 바꿀 수 있게 서버 설정(`COLLAB_DISCLAIMER_TEXT`, 비면 기본값)으로 둔다.
- 보이는 곳(작은 글씨 한 줄, 공용 안내 위젯): F2 보내기 전 검토의 안내 아래, 제안 상세의 수락 버튼 위, A8 결제 버튼 위. (2026-11-26 구현 Ruling) F2는 가게 오퍼 쪽(새 오퍼, 다음 판본, 역제안, 공개 모집)에서만 보이고 ~~브랜드 제안으로 연 F2에서는 보이지 않는다(문구가 가게 방문·체험을 말한다)~~ (2026-11-26, 광고주 통합 M12).
- 약관 본문은 소유자가 쓴다(9번 계획). [코드] 앱에는 약관 화면이 없다(경로 표 `core/navigation/app_routes.dart`에 없음, 로그인 화면의 "이용약관"도 밑줄 모양 글일 뿐 누르는 곳이 없다 `features/auth/presentation/pages/login_page.dart:318-340`). 그래서 이 줄의 "이용약관"은 **링크 없이 글만** 둔다. 약관 화면이 생기는 계획(계정·설정)에서 링크를 붙인다.
- Ruling R16: **면책 문구는 서버가 내려 주는 한 줄을 세 화면에 둔다** — 법 문구는 소유자·법률 확인 전이라 바뀔 가능성이 커서 빌드 없이 바꿀 수 있어야 한다 — 틀리면 문구만 서버 설정으로 고친다. 이 한 줄은 법적 효력을 보장하지 않는다(결제 설계 6장 법적 확인 목록에 "면책 고지의 효력"을 더한다).

### 7.2 R28 예약 안내

- `stores.reservation_required boolean NOT NULL DEFAULT false`를 더한다(additive).
- 사장님: A3 가게 페이지(고치기)에 스위치 줄 "예약이 필요한 가게예요" [제안]. (2026-11-26 구현 Ruling) 스위치는 A3 고치기 화면에 있고 다른 칸과 함께 "저장"으로 보낸다.
- 크리에이터: D2 가게 상세의 방문 정보 아래, A7의 "방문하고 촬영하기" 단계 아래 글에 "예약이 필요한 가게예요. 방문 전에 가게에 예약해 주세요." [제안]. A7은 협업 모델에 `store.reservationRequired`를 더해 읽는다.
- Ruling R17: **예약 필수는 가게의 켜고 끄는 값 하나와 안내 한 줄** — 회의가 "그냥 예약하라고 안내"로 정했고 예약 기능을 만들지 않는다 — 틀리면 값 하나와 줄 하나.
- A3·D2 화면은 (나) 묶음이 고치지 않는다(8.2). 겹치는 것은 `stores.service.ts`의 다른 함수뿐이다.

---

## 8. 다른 묶음과의 경계

### 8.1 (다)와의 계약 — 관리자 웹, 방 합류

(다)가 이 묶음의 결과를 부르거나 같은 데이터를 쓰는 곳이다. (다) 설계(`2026-11-25-meeting-1123-admin-web-design.md` 6.3 K1~K6)가 먼저 적은 가정에 맞춰 답한다. 이 계약을 바꿀 때는 두 설계를 함께 고친다.

| 계약 | (가)가 보장하는 것 | (다)가 하는 것 |
|---|---|---|
| 방 참여자 모델 (K2) | 방의 참여자는 `conversation_members`의 **두 사람(맡긴 쪽·크리에이터)뿐**이다. 오퍼 방도 같다. 운영자는 참여자가 아니다((다) Ruling R12 안 A). 권한은 지금처럼 멤버 기준(`requireMember`). (가) 계획 2가 `OpsRepository.readConversation`(`ops.repository.ts:72-101`)을 `include: collaboration` 대신 `members` 기준으로 고친다(K2가 (가) 몫으로 정함) | 운영팀 메시지는 `OPERATOR_NOTE` 안내 줄로 넣는다(참여자 모델을 건드리지 않는다) |
| 방 찾기 (K1·K4) | 방은 `collaboration_id`(null 가능) 또는 `offer_id`(유일)로 찾는다. 수락된 오퍼의 방은 둘 다 가진다. `show-conversation` 출력에 `offerId`를 더한다 | 읽기 저장소의 "협업 → 방", "방 → 협업" 질의 두 줄을 이 칸에 맞춘다. 감사 `detail`에 `offerId`를 남긴다 |
| 안내 줄 코드 (K3) | `postSystem(conversationId, code, params, tx?)`는 공개 메서드로 남는다. (가)는 `OFFER_SENT`, `OFFER_VERSION`, `OFFER_ENDED`를 `system-lines.ts`의 두 목록(`SystemCode`, `SYSTEM_CODES`)에 줄만 더한다(먼저 들어간 쪽 뒤에 이어 쓴다) | `OPERATOR_NOTE`를 같은 방식으로 |
| 신고 대상 (K5) | 오퍼 방 신고는 지금의 대상 종류 `CONVERSATION`을 그대로 쓴다. 새 대상 종류를 만들지 않는다 | 열람 조건 질의를 바꿀 필요 없음 |
| 방 상태 (K6) | 새 상태 값을 만들지 않는다. 오퍼 방은 `OPEN`, 끝난 제안은 `CLOSED`(`closed_reason = 'OFFER_ENDED'`) | "`OPEN`일 때만 보낸다" 그대로 |
| 납품 이의 처리 | 운영 명령 `resolve-delivery --collaboration --decision confirm\|reject --reason`(4.4)과 멈춤 사유 상수 `DELIVERY_DISPUTED` | 관리자 웹의 "멈춘 협업" 목록에 사유를 보이고, 버튼 두 개("납품 인정"/"납품 불인정·환급")로 이 명령을 부른다. 인증·감사는 (다) 설계 |
| 운영 `show` | 출력에 납품 확인 한 줄 | 읽기 화면에 같은 값 |
| 운영자 메일 | 제목 "납품 확인에 이의가 제기됐어요. 확인해 주세요." 본문 `협업 ID` | 관리자 웹 링크를 본문에 넣는 일은 (다) |
| 순서 | 계획 1이 `resolve-delivery`를 만든다 | (다)의 버튼은 계획 1 뒤에 연결한다. 먼저 하면 명령이 없다는 오류를 보이는 자리만 둔다 |

### 8.2 (나)와 겹치는 곳 (2026-11-25 교차 검토 M-16으로 고침)

처음 판은 (나)가 `stores` 테이블과 A3·D2 화면을 고친다고 가정했다. (나) 설계·계획을 다시 보니 (나)는 `stores` **테이블**과 가게 DTO를 고치지 않고(탐색·프로필 Ruling 4: 가게에는 "지역 상관없음"이 없다), D2·A3 **화면**도 고치지 않는다. 실제 겹침은 아래 둘뿐이라 "멈추고 묻기"가 필요 없다.

| 파일 | (가)가 하는 일 | (나)가 하는 일 | 규칙 |
|---|---|---|---|
| `api/src/stores/stores.service.ts` | 계획 2 T6: 가게 모델 변환과 `update`(`PATCH`)에 `reservationRequired` | (나) T2: 사본 `regionTier`(`:92-101`)를 지우고 `listPublished`(`:499-511`)가 공용 함수를 쓰게 함 | 같은 파일의 다른 함수. 줄 단위 병합만. 뒤에 실행하는 계획이 앞의 변경 위에 얹는다 |
| `app/lib/features/store_browse/**` | 계획 2 T10: D2 `presentation/pages/store_detail_page.dart`에 예약 안내 한 줄 | (나) T6: `presentation/viewmodels/my_region.dart`(전국이면 null) | 같은 기능 폴더의 다른 파일. 충돌 없음 |
| `stores` 테이블·마이그레이션 | 계획 2 T1: `reservation_required` | 없음 | — |
| A3 `store_onboarding/**` | 계획 2 T10: 예약 스위치 줄 | 없음 | — |
| 크리에이터 상세 B5 | 하지 않음 | (나) | — |

---

## 9. 소유자 질문 (갈리는 곳만, 추천은 첫 번째)

1. **Q1 납품 확인의 범위.** (가) 가게 오퍼 전부(추천, R3) / (나) 제공 혜택만·고정 현금만(조회수 수당은 F4로 충분). — (가)는 사장님 확인 한 번이 늘지만 지급일은 같다.
2. **Q2 납품 불인정(reject) 때 수수료.** (가) 전액 환급(추천, 미제출 환급과 같은 기준, R6) / (나) 수수료는 남김.
3. **Q3 제안 대화방이 열리는 때.** (가) 오퍼를 보내는 순간 양쪽이 쓸 수 있음(추천, R11) / (나) 받은 쪽이 "대화 열기"를 눌러야 열림(메시지 요청과 같게).
4. **Q4(알림만) 확인 대기 중 신고로 멈춘 협업.** 추천대로 정했다(R18: 운영 `resume`이 확인 대기를 다시 올리고 기한을 최소 24시간 늘림, 협업을 읽을 때 기한 지난 대기를 확인 처리). 돈 규칙 문서를 고치므로 알린다. 다른 답을 원하면 (나) 재개 때 기한을 늘리지 않고 지난 기한이면 바로 자동 확인.

---

## 10. 보류

| 항목 | 이유 | 필요한 소유자 확인 |
|---|---|---|
| 입찰 공고형(R15·R16·R20) | 입찰 주체가 자막으로 갈림, 교수 비딩 설계 대기 | 누가 공고를 올리는가 |
| 모집 중만 노출·보증금·3회 거절(R10) | 회의에서도 "아이디어", 보증금은 선불·보관 규제 확인 필요 | 법률 확인 뒤 채택 여부 |
| 틱톡 노출(R5) | 앱 출시·심사 선행 | 출시 일정 |
| 유료 콘텐츠 10개(R12) | 결제 상품은 출시 뒤 | 가격·상품 |
| 블로그 사진 자동 추출(R4) | 법 확인 전 | 법률 확인 |
| ~~브랜드 조건 버전의 "상대가 봤어요"~~ | ~~회의는 "제안"만 말함, 브랜드 쪽은 서로 확인 표시가 이미 있음~~ | ~~필요 여부~~ (2026-11-26, 광고주 통합 M5) |
| 대화 말풍선 읽음 | ⑤ 추천 (다), 대화 설계가 일부러 뺌 | — |
| 납품 이의 횟수 제한·악용 제재 | 운영 데이터가 없음 | 이의가 쌓인 뒤 |
| 납품 확인 하루 전 사장님 알림 | 알림을 늘리지 않는다(48시간이 짧다) | 사장님 반응을 본 뒤 |

---

## 11. 영향받는 문서 (직접 고치지 않고 계획 작업에서 고친다)

공통 모델(`2026-11-11-collaboration-common-model.md`)은 이 설계가 직접 고쳤다(1장 24·36·40행 근처, 2장 102행 표, 9장, 새 24·25장).

| 문서 | 줄 | 지금 | 바꿀 내용 |
|---|---|---|---|
| `2026-11-11-payment-escrow-payout-design.md` | 40-43 그림 | `FUNDED ──(링크 제출)──→ COUNTING ──(7일)──→ SETTLED`, `(제출 기한 경과)→ REFUNDED` | 그림 아래에 "2026-11-25: 링크 제출 뒤 사장님 납품 확인(48시간 자동)이 있어야 정산한다. 제출 기한 = 합의 납품일(없으면 결제 후 14일). 공통 24장" |
| 같은 문서 | 50 | "보상이 식사권뿐인 오퍼는 … 링크가 제출되면 집계 없이 `SETTLED`가 된다." | "… 링크가 제출되고 사장님이 납품을 확인하면(48시간 무응답이면 자동) `SETTLED`가 된다(2026-11-25, 공통 24장)." |
| 같은 문서 | 85 기한 표 "결제 후 링크 제출 · 14일" | 14일 | "합의 납품일(판본의 날짜, 없으면 결제 후 14일)" + 표에 "링크 제출 뒤 납품 확인 · 48시간 · 자동 확인" 줄 |
| 같은 문서 | 117-124 알림 표 "링크 제출 · 사장님 · {활동 이름}님이 콘텐츠를 올렸어요." | | 가게 오퍼는 4.5의 `DELIVERY_CONFIRM_REQUESTED` 문구로, "납품 확인 · 크리에이터" 줄 추가 |
| 같은 문서 | 149-156 작업 큐 표 | | "납품 자동 확인 · 제출 후 48시간" 줄 추가, "미제출 환급 · 결제 후 14일" → "제출 기한(합의 납품일)" |
| 같은 문서 | 181 소유자 확인 3번 "제출 기한 14일" | | "2026-11-25 회의로 합의 납품일이 됐다(14일은 기본값)" |
| 같은 문서 | 183 소유자 확인 5번 "식사권 사용 확인" | | "2026-11-25 납품 확인이 생겼다. 식사권 사용 자체의 확인은 여전히 없다" |
| 같은 문서 | 166-174 법적 확인 | | "면책 고지 한 줄의 효력(R26)" 추가 |
| `2026-11-11-chat-agreement-contract-design.md` | 24 "읽음 표시, 입력 중 표시…" | | "(2026-11-25) 대화 말풍선의 읽음은 여전히 하지 않는다. 가게 제안의 '상대가 봤어요'는 공통 25장" |
| 같은 문서 | 55-61 대화가 열리는 경우 표 "가게 오퍼의 최신 판본이 수락됨" | | "가게 오퍼가 만들어짐(제안 단계, 2026-11-25). 수락되면 같은 방에 협업이 붙는다" |
| 같은 문서 | 75 "가게 오퍼의 대화방은 … 최신 판본이 수락된 뒤에 열리기 때문이다." | | "가게 오퍼의 대화방은 오퍼가 만들어질 때 열린다. 대화방에서 조건은 바꾸지 않고 판본은 제안함(F3)에서 주고받는다(2026-11-25 회의, 공통 1장)." 머리 모양은 5.3 |
| 같은 문서 | 213 데이터 표 `conversations` "협업 또는 메시지 요청과 연결" | | "협업, 메시지 요청, 또는 가게 오퍼(제안 단계)와 연결" |
| 같은 문서 | 246 소유자 확인 3번 | | "2026-11-25 회의로 정해졌다: 대화방은 제안 단계부터 열리고, 조건 변경은 여전히 제안함에서" |
| `2026-11-12-store-flow-revision-design.md` | 53 흐름 그림 | `결제(A8) → 보관(A7) → 링크 제출 → 7일 → …` | `… → 링크 제출 → 납품 확인(48시간) → 7일 → …` |
| 같은 문서 | 124-133 F2 | | "납품일" 줄(3.3) |
| 같은 문서 | 147-157 F6 | | "납품일" 줄 |
| 같은 문서 | 159-177 F3 | | 상대 대기 줄의 "· 상대가 봤어요"(6장), 제안 상세의 "대화하기" 버튼 |
| 같은 문서 | 194-198 A8 | | 납품일 줄, 면책 한 줄 |
| 같은 문서 | 200-205 A7 | | 4.6 표, 예약 안내(7.2) |
| 같은 문서 | 232 "제공 혜택만 있던 협업에는 G1을 만들지 않는다." | | 그대로. 다만 끝나는 때가 납품 확인 때로 바뀐다 |
| 같은 문서 | 284-297 오퍼 상태 | | 오퍼가 협업 없이 끝나면 방을 닫는다(5.3), 종료 사유 `BLOCKED` |
| 같은 문서 | 315-327 알림 표 | | 4.5의 두 줄 |
| 같은 문서 | 337-338 `offers`·`offer_versions` | | `offers.seen_version/seen_at`, `offer_versions.delivery_due_date` |
| 같은 문서 | 367-372 작업 큐 표 | | "납품 자동 확인 · 제출 후 48시간" |
| `2026-11-11-account-notify-settings-design.md` | 3.2 알림 표 [확인 필요: 줄 번호] | | `DELIVERY_CONFIRM_REQUESTED`, `DELIVERY_CONFIRMED` 두 줄(협업 탭, 끌 수 없음) |
| `2026-11-11-tech-stack-design.md` | — | | 바꾸지 않는다 |
| `CLAUDE.md` | 계획 순서 | | 직접 고치지 않는다. 조율 세션이 소유자에게 수정 제안 한 건으로 올린다(교차 검토 Q14). 제안: (1) "가게 흐름 개정" 뒤, 포트폴리오 앞에 "11/23 회의 협업 규칙 1·2"를 넣는다. (2) **"AI 제작"(8번)을 계획 순서에서 뺀다. 이미 구현된 A4 "AI 글" 탭(사장님 하단 메뉴, 공통 14장)은 남긴다**(브리프 ⑥, 대조 보고서 ⑥ 추천 (가), 교차 검토 I-7). 소유자가 승인하기 전까지 다음 세션들이 AI 제작 계획을 실행하지 않도록 조율 세션이 막는다 |
