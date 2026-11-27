# 광고주 통합 2 — 서버·DB에서 브랜드 걷어내기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] **Step N**`) syntax for tracking.

**Goal:** 서버에서 브랜드 전용 모듈·끝점·작업·`kind` 갈래를 걷어내 광고주(역할 값 `STORE`)의 가게 오퍼 흐름 하나만 남기고, 개발 DB의 옛 브랜드 데이터를 소프트 삭제·역할 비우기 한 뒤 DB 가드로 다시 생기지 않게 한다. 가게 오퍼의 동작·돈 규칙·시험 기대값은 바뀌지 않는다.

**Architecture:** 지우는 순서는 "소비자 먼저, 제공자 나중"이다. 공용 모듈(탐색·대화·보관함·협업·결제·정산·운영)의 브랜드 갈래와 브랜드 모듈 import를 먼저 걷어내고(Task 4~8), 아무도 부르지 않게 된 브랜드 모듈 넷과 production의 서비스·컨트롤러·작업을 지운 뒤 `kind`를 받는 순수 함수의 몸을 접는다(Task 9). DB는 데이터 갱신 마이그레이션(Task 3)과 가드 마이그레이션(Task 10 끝, M7)을 나눈다. enum 값·표·칸은 지우지 않는다(M5). 생성 클라이언트는 앱 계획(통합 1)이 지운 API를 이미 부르지 않는 상태에서 Task 11이 한 번 다시 만든다(M17).

**Tech Stack:** 앞 계획들과 같다(NestJS·Prisma·BullMQ·Jest, Flutter·OpenAPI Generator 7.26.0). **새 패키지·도구 없음.**

**Spec:** `docs/superpowers/specs/2026-11-26-advertiser-merge-design.md`(Ruling M1~M18, 소유자 승인 2026-11-27) · 우선 규칙: `2026-11-11-collaboration-common-model.md` · 보안 기준: Vince_Wiki `wiki/patterns/security-baseline.md`(DB·권한 변경이라 Task 3·10 전에 읽는다)

**구현 에이전트:** 코드를 쓰는 하위 에이전트는 **Sonnet 5.5, effort high**. 작업마다 구현 에이전트 하나 + 검토 에이전트 하나. 주 에이전트는 조율만 한다. 진행 기록: `.superpowers/sdd/2026-11-26-advertiser-merge-2-server/progress.md`(세션 시작 때 먼저 읽는다).

**선행 조건:**
- 통합 1(`docs/superpowers/plans/2026-11-26-advertiser-merge-1-app.md`)이 끝나 `main`에 커밋돼 있다(M17). 로컬 태그 `before-advertiser-merge`가 있다(`git tag -l before-advertiser-merge`, 통합 1이 단다).
- 관리자 웹 계획이 끝났다(HEAD 072eb9c 기준 완료, M16).
- 작업 트리에 남의 미커밋 변경이 없다(`git status --short`가 비어 있음. 있으면 멈추고 조율 세션에 묻는다).
- 시험은 Node 26: 셸마다 `export PATH=$HOME/.nvm/versions/node/v26.13.1/bin:$PATH`를 먼저 하고 아래 `yarn`·`node` 명령을 `api/`에서 돌린다(하위 에이전트의 셸은 매번 새로 시작하므로 명령마다 앞에 붙인다).

## 소유자 준비·승인

| 단계 | 필요한 것 | 없으면 |
|---|---|---|
| **Task 1 끝** | 사전 점검 보고서를 **소유자에게 보고**하고 Task 2를 할지 답을 받는다 | Task 2·3 적용으로 가지 않는다(Task 1 커밋까지만) |
| **Task 2** | **소유자 확인**: 공유 개발 DB의 보관 중 브랜드 협업을 운영 명령(`halt` → `force-refund`)으로 끝낸다. 되돌릴 수 없다(가짜 결제라 실제 돈은 없지만 장부 줄이 남는다). 조율 세션이 실행한다 | 0건이면 건너뛴다. 소유자 답이 없으면 멈춘다(Task 3 적용 금지: 보관 중 브랜드 협업을 소프트 삭제하면 운영 명령으로 다시 닿을 수 없다) |
| Task 3·10 마이그레이션의 개발 DB 적용 | **조율 세션이 DB 사용을 허락**한 뒤 조율 세션이 `prisma migrate deploy` | SQL·db 시험 파일·타입 검사까지만 하고 멈춘다 |
| `cora_test` 독점 | 아래 "DB·마이그레이션 영향" 표의 단계마다 조율 세션 허락 | 단위 시험·타입 검사까지만 |
| Task 11 `gen-api.sh` | `java`·`dart`가 있어야 한다(스크립트가 없으면 기존 생성물을 건드리지 않고 멈춘다). jar 내려받기는 기존 스크립트의 고정 버전·체크섬 그대로 | 멈추고 소유자에게 알린다(새 도구 설치는 소유자 승인) |
| Task 12 `CLAUDE.md` 고침 | 고치지 않는다. 설계 6.4.4의 제안 한 건을 조율 세션에 넘긴다 | — |
| 계획 끝 push | 소유자 확인 뒤 한 번. 태그 `before-advertiser-merge`를 원격에 올릴지 따로 묻는다 | push하지 않는다 |

## DB·마이그레이션 영향

- 새 마이그레이션 둘, **스키마 변경 없음**(`schema.prisma`는 주석 두 줄만, 가드 이름을 적는다). `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script`가 빈 결과인지로 확인한다.
  1. Task 3: `api/prisma/migrations/<ts1>_advertiser_merge_retire_brand/migration.sql` — 데이터 갱신만(멱등, 소프트 삭제 + 역할 비우기).
  2. Task 10: `api/prisma/migrations/<ts2>_advertiser_merge_guards/migration.sql` — CHECK 제약 둘.
- `<ts>`는 만들기 직전 `ls api/prisma/migrations | tail -3`로 확인하고 마지막 폴더(작성 시점 `20261126110000_admin_operators`)보다 뒤, 커밋 순서와 같게 한다. 예: `20261127090000_…`, `20261127100000_…`.
- **`prisma migrate dev` 금지.** SQL은 손으로 쓴다. 직접 SQL에 `public.`을 쓰지 않는다(`cora_test`에서도 돈다). 새 표 없음 → RLS 일 없음.
- 개발 DB 적용 순서: Task 2(있으면) → Task 3 마이그레이션 `migrate deploy` → … → Task 10 가드 `migrate deploy`. 모두 조율 세션이 한다.

| `cora_test` 독점이 필요한 단계 | 명령 |
|---|---|
| Task 3, Task 10 | `yarn test:db`(마이그레이션 적용 포함) |
| Task 4~10(4b 포함) | `yarn test:e2e`(작업 끝마다 **전체**를 돌린다: 지운 갈래가 다른 모듈 시험을 깨는지 보려고) |
| Task 1 Step 7, Task 2, Task 3 Step 6, Task 10 Step 9 | 개발 DB(`public`) 읽기·쓰기 — 조율 세션만 |

## 다른 계획과 겹치는 파일·인터페이스

통합 1(앱)과는 **설계의 인터페이스로만** 맞춘다. 통합 1 계획 파일은 이 계획을 쓸 때 아직 없었다. 실행 전에 그 계획의 "겹치는 곳" 표를 읽고 아래와 다르면 멈추고 조율 세션에 묻는다.

| 파일·인터페이스 | 이 계획 | 통합 1(앱) | 규칙 |
|---|---|---|---|
| `app/packages/cora_api/**`, `api/openapi.json` | Task 11만 다시 만든다 | 고치지 않는다(설계 6.2.3) | 통합 1은 생성 클라이언트를 다시 만들지 않는다. Task 11 전에 다른 작업도 만들지 않는다 |
| 지워지는 operationId: `getBrandProfile`류(Brands), Campaigns·Terms·Contracts·Guides·Drafts·CollaborationDrafts·ProposalInbox API 전부, `listCreatorRecommendations`, `getCampaignDetail`, `getCreatorCard`, `listInterests`, `listReceivedProposals`, `createInquiry`, `compareCandidates`, `dropCollaboration`, `acceptMessageRequest`, `declineMessageRequest` | 서버에서 지운다(Task 4~9) | 앱이 더 부르지 않는다 | Task 4 Step 1과 Task 11 Step 1이 `app/lib`에서 이 이름을 grep해 0건인지 본다. 있으면 멈춘다 |
| 바뀌는 응답 모델: `AppConfig`(`feeRates.brandContract`, `fixedCash.maxByCommissioner.brand` 없음), `Conversation`(조건 버전·캠페인 조건 칸 없음), `KeepEntry.counterpart.kind`·`NextStep`(`BRAND`·"관심 보내기" 없음) | 서버에서 뺀다 | 앱이 읽지 않는다 | Task 11의 `flutter analyze`가 확인 |
| 그대로인 모델: `UserRole`(`BRAND` 값 남음), `CollaborationKind`, `CollaborationStage`, `CampaignRecommendationsModel`·`CampaignListCardModel`(이름·칸 그대로, 카드는 가게만) | 바꾸지 않는다(M5, M12) | 서버 `BRAND`를 null로 읽는다 | — |
| 크리에이터 03 목록(설계 M18, 통합 1 "설계 빈틈 — 03 데이터") | Task 4b: `GET /applications/mine`(`listMyApplications`, `MyApplicationModel`), `ProposalRowModel.initiatedBy: OfferParty`. Task 11: `app/lib/features/interests/data/api_creator_interests_repository.dart`의 빈 구현을 실제 호출로 | 통합 1 Task 5: 포트 `app/lib/features/interests/domain/creator_interests_repository.dart`(`fetchAppliedStores`·`fetchSentProposals`, `AppliedStore`), 화면·뷰모델, 빈 API 구현 | 통합 1은 포트·`AppliedStore` 칸(`storeId`, `name`, `photoUrl`, `appliedAt`)을 정하고 이 계획은 그 모양에 맞춘다. 이 계획은 포트·화면을 고치지 않고 API 구현 파일과 provider 연결만 바꾼다 |
| `PATCH /me/role` | Task 10에서 `STORE`·`CREATOR`만(M10) | `BRAND`를 보내지 않는다 | — |
| 공통 모델·설계 문서 줄(설계 6.4) | Task 12: 6.4.1 중 통합 1이 고치지 않은 줄 전부, 6.4.3 나머지 | 통합 1 Task 11: 앱 쪽 줄, 6.4.2 대체됨 표시, 6.4.3 일부 | 이미 취소선·"광고주 통합 M" 표시가 있는 줄은 건너뛴다. 공통 모델 머리의 "2026-11-26 개정 (광고주 통합)" 문단은 먼저 쓴 쪽이 쓰고 다른 쪽은 줄만 더한다 |
| 휴면 production(설계 6.2.4) | 서버 쪽(Task 9) | 앱 쪽 | 남는 파일 머리 주석 문구는 같다(아래 Task 9) |
| 관리자 웹 `api/src/admin/**`, `api/admin-web/**` | Task 8: 브랜드 이름·캠페인 제목 갈래만 | 없음 | 관리자 웹 계획은 끝났다. `kind`·`STAGE_LABELS`·`KIND_LABELS`(`admin-web/views/common.js:5`)는 그대로(M5·M16) |

## Global Constraints

앞 계획들의 Global Constraints가 모두 적용된다. 이 계획에서 더해지는 것:

- **가게 갈래의 줄은 고치지 않는다**(M8). `if (kind === 'BRAND_CONTRACT') {…} else {…}` 꼴은 브랜드 갈래와 조건만 지운다. 가게 돈 흐름 e2e(`payments`·`settlements`·`deliveries`·`offers`·`proposals`의 가게 부분)와 db 시험(`delivery-gate`, `settlement-confirmation`, `offer-versions`, `offer-conversation`, `ledger.repository`)의 **기대값을 바꾸지 않는다**. 바꿔야 통과하면 멈추고 조율 세션에 묻는다.
- `kind`를 받는 순수 함수(`canTransition`, `isMoneyHeld`, `measurementStageOf`, `submittableStage`, `requestsDeliveryConfirmation`, `rewardOf`)는 **서명을 바꾸지 않는다**. `BRAND_CONTRACT`가 오면 "허용 안 함/해당 없음"(false, 빈 목록, 또는 `rewardOf`는 던짐)을 돌려준다.
- **소비자 먼저, 제공자 나중.** Task 4~8은 공용 모듈 안의 브랜드 갈래와 브랜드 모듈 import만 지운다. `src/{brands,campaigns,terms,contracts,production}/**`가 아직 import하거나 부르는 공용 심볼(예: `canTransition`·`negotiableStages`·`BRAND_HALT_CHECK_DAYS`·`preContractStages`·`BRAND_BEFORE_LINK_STAGES`, `scheduleDraftDueReminder`·`draftBrandReminderRunAt`, `brandHaltJobKey`, `BrandPayments`와 그 타입, `PaymentsService.brandFeeRate/createForContract/lockOpenPayments/openCheckout/reconcilePendingBeforeNewPayment`, `CollaborationsRepository.listBrandContractsForInbox/allowExtraRevision/voidPendingContract/findOpenPayment/hasOpenPayment`, `ConversationsService.idForCollaboration/postSystem/publishCreated/publishUpdated`, `collaborations/dto/drop-collaboration.dto`)은 Task 9까지 남긴다. 아직 남은 다른 공용 소비자가 부르는 심볼도 마지막 소비자를 지우는 작업이 지운다(예: `SettlementsService.brandTermsOf/brandTermsOrNull`은 운영이 쓰므로 Task 8). 작업마다 `yarn tsc --noEmit`이 통과해야 한다.
- 지운 브랜드 흐름 때문에 실패하는 **브랜드 시험**(브랜드 기대값의 `it`, 브랜드 픽스처만 쓰는 `describe`, 브랜드 전용 파일)은 그 실패를 만든 작업에서 지운다. 가게·크리에이터 기대값의 시험은 지우지 않는다. 가게 시험이 브랜드 픽스처를 빌려 쓰면 가게 픽스처로 바꾼다(기대값은 그대로).
- `JOB_NAMES`의 이름은 지우지 않는다(정리 판까지). 처리기만 지운다(아래 Task 9의 `RETIRED_JOB_NAMES`).
- 오류 문구: 지운 갈래 때문에 대상이 줄어드는 문구만 고친다(예: `'브랜드나 크리에이터 계정만 쓸 수 있어요.'` → `'크리에이터 계정만 쓸 수 있어요.'`). `가게 계정만 쓸 수 있어요.`의 "광고주"화는 이 계획에서 하지 않는다(설계 11장 보류).
- 한국어 주석은 "왜"를 적는다. 주석의 "브랜드" 언급은 지운 코드와 함께 지운다. 시험 이름은 영어 문장.
- 커밋: 작업마다 하나(Task 10은 둘), 한국어 conventional commit, `main`에 직접, **경로를 적은 `git add`**(`git add -A`·`git add .` 금지). 지운 파일은 `git rm <경로>`. 커밋마다 `yarn jest`·`yarn tsc --noEmit` 통과, DB 허락이 있으면 `yarn test:e2e`·`yarn test:db` 통과.
- 비밀값 파일(`api/.env`, `app/config/dev.json`)을 읽지 않는다. 스크립트는 `dotenv`로 스스로 읽고 값을 출력하지 않는다. 키가 비어 실패하면 어떤 키인지 알리고 멈춘다.

## Review Focus

1. **배포 전에 저장된 크리에이터의 오늘 추천 목록**(`daily_recommendations`, scope `CREATOR`, `items`에 `{kind:'CAMPAIGN'}`가 섞임): 배포 당일 08 덱에 캠페인 카드가 나오거나 지운 캠페인을 읽다 500이 나면 안 된다. 가게 카드만 낸다. (Task 4)
2. **Redis에 남은 옛 작업**(`brand-halt-check`, `settle-fixed`, `draft-due-reminder`, `draft-brand-reminder`, `draft-file-cleanup`)이 배포 뒤 때가 되어 돈다: 다시 시도하지 않고 실패로 끝나며 작업자·다른 작업에 영향이 없어야 한다. (Task 9)
3. **옛 브랜드 계정의 다음 로그인**: 역할이 null이라 `GET /me`가 `role: null`을 주고, 광고주를 골라 `PATCH /me/role {STORE}` → 가게 등록까지 막힘이 없어야 한다(소프트 삭제된 `brand_profiles`가 걸리지 않음). 같은 계정의 옛 협업 id로 `GET /collaborations/:id`는 404. (Task 3, Task 10)
4. **옛 브랜드 알림 행**(`NotificationKind`의 브랜드 값 14개)이 알림함 목록·읽음 처리에서 500을 내지 않는다. (Task 5)
5. **소유자의 `api/.env`에 남은 `FEE_RATE_BRAND_CONTRACT=` 줄**: 설정 검사가 모르는 키로 시작을 거부하지 않는다(`plainToInstance(..., { excludeExtraneousValues: true })`, `env.ts:375-379`라 무시될 것으로 보임 — 시험으로 고정). (Task 7)

---

## 파일 구조

| 곳 | 바뀌는 것 | 작업 |
|---|---|---|
| `api/scripts/check-advertiser-merge.ts`, `api/seed/lib/advertiser-merge-check.ts`(+`.spec.ts`), `api/package.json` | 사전 점검(읽기만) | 1 |
| `api/prisma/migrations/<ts1>_advertiser_merge_retire_brand/`, `api/test/db/advertiser-merge.db-spec.ts`, `api/seed/lib/dev-accounts.ts`(+spec), `api/test/db/seed-dev.db-spec.ts` | 데이터 갱신, 시드 | 3 |
| `api/src/{discovery,recommendations,visibility}/**` | 탐색·추천·가시성·카드 상세 | 4 |
| `api/src/applications/**`(`GET /applications/mine`), `api/src/offers/dto/proposal-row.model.ts`, `api/src/offers/proposals.service.ts` | 크리에이터 03 서버 목록 | 4b |
| `api/src/{conversations,safety,keep,retrospectives,wallet,uploads}/**`, `api/seed/lib/keep-entries-check.ts` | 대화·신고·보관함·회고·지갑·업로드 | 5 |
| `api/src/collaborations/**` | 협업 서비스·그만두기·60일 멈춤 | 6 |
| `api/src/{payments,settlements,app-config,common,stores,config}/**`, `api/.env.example` | 결제·정산·설정 | 7 |
| `api/src/{ops,admin}/**` | 운영 명령·관리자 웹 읽기 | 8 |
| `api/src/{brands,campaigns,terms,contracts}/` 삭제, `api/src/production/**` 휴면, `api/src/app.module.ts`, `api/src/jobs/job-names.ts`, `api/src/collaborations/collaboration-stage.ts`, `api/test/openapi-retired-paths.e2e-spec.ts` | 모듈 삭제·순수 함수 접기 | 9 |
| `api/src/users/dto/update-role.dto.ts`, `api/prisma/migrations/<ts2>_advertiser_merge_guards/`, `api/test/**`·`api/test/db/**`의 남은 `BRAND` 행 | 역할 허용 목록, 가드 | 10 |
| `api/openapi.json`, `app/packages/cora_api/**`, `app/lib/features/interests/data/api_creator_interests_repository.dart`(+시험) | 생성 클라이언트, 03 연결 | 11 |
| `docs/superpowers/specs/**` | 문서 | 12 |

---

### Task 1: 사전 점검 스크립트와 보고 (설계 6.1.1 1번)

**Files:**
- Create: `api/seed/lib/advertiser-merge-check.ts`, `api/seed/lib/advertiser-merge-check.spec.ts`, `api/scripts/check-advertiser-merge.ts`
- Modify: `api/package.json`(`"check:advertiser-merge": "ts-node scripts/check-advertiser-merge.ts"`, `check:keep-entries` 줄 옆), `api/src/jobs/job-names.ts`(상수 하나 추가, 동작 변화 없음)

**Interfaces:**
- Produces: `api/src/jobs/job-names.ts`에 `export const RETIRED_JOB_NAMES = ['brand-halt-check', 'settle-fixed', 'draft-due-reminder', 'draft-brand-reminder', 'draft-file-cleanup'] as const satisfies readonly JobName[];` + 주석 "처리기 없이 이름만 남긴다(광고주 통합): 배포 전 큐에 남은 작업이 '처리기 없음'으로 재시도 없이 끝나게. 정리 판에서 지운다". 처리기 등록은 Task 6·7·9가 지운다. `settle-fixed`는 설계 목록에 없지만 브랜드 계약 전용이다(`settlements.service.ts:245-247`이 `kind !== 'BRAND_CONTRACT'`면 바로 돌아감, `settle-fixed.handler.ts:7`).
- Produces: `MONEY_HELD_BRAND_STAGES = ['CONTRACTED','GUIDED','REVIEWING','APPROVED','PUBLISHED']`.
- `interface AdvertiserMergeCounts { brandUsers: number; brandCollaborationsByStage: Record<string, number>; moneyHeldBrandCollaborationIds: string[]; pendingBrandPayouts: number; pendingBrandRefunds: number; liveCampaigns: number; liveBrandProfiles: number; brandSwipeDecisions: number; brandDailyRecommendations: number; queuedRetiredJobs: Record<string, number> }`
- `formatAdvertiserMergeReport(counts: AdvertiserMergeCounts): string[]` — 순수 함수. 보관 중 협업이 있으면 끝에 `Task 2 필요: <n>건` 줄, 없으면 `Task 2 건너뜀`.
- 스크립트: `check-keep-entries.ts`와 같은 틀(`config({ quiet: true })`, `assertCheckLedgerTarget`으로 개발·테스트 DB만, 읽기만). "보관 중" = `kind='BRAND_CONTRACT' AND deleted_at IS NULL AND (stage IN MONEY_HELD_BRAND_STAGES OR (stage='HALTED' AND stage_before_halt IN MONEY_HELD_BRAND_STAGES))`. 기다리는 지급·환급 = 그 협업들의 `payouts`·`refunds` 중 끝나지 않은 상태. Redis는 `JOB_QUEUE_NAME`(`bullmq-job-scheduler.ts:15`) 큐의 `delayed`·`waiting`·`active` 작업을 이름별로 센다(`Queue.getJobs`, 연결은 `REDIS_URL`, 끝나면 닫는다).

- [ ] **Step 1: 실패하는 시험 작성** — `advertiser-merge-check.spec.ts`:
  - `it('reports that Task 2 can be skipped when no brand collaboration holds money')` → 마지막 줄 `'Task 2 건너뜀'`
  - `it('lists every money-held brand collaboration id, including halted ones')` → `moneyHeldBrandCollaborationIds` 둘이면 `'Task 2 필요: 2건'`과 두 id가 줄에 있다
  - `it('prints counts only and never prints account phone numbers')` → 출력에 `010-`이 없다
- [ ] **Step 2: 실패 확인** — `cd api && yarn jest seed/lib/advertiser-merge-check` → FAIL(모듈 없음)
- [ ] **Step 3: 구현** — 위 서명. 쿼리는 스크립트에서 `prisma.$queryRaw`(스키마 이름 없이).
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS. `yarn tsc --noEmit` 통과.
- [ ] **Step 5: 작업 큐 동작 기록** — 코드로 확인된 것을 progress에 적는다: 처리기 없는 이름은 `JobHandlerRegistry.run`이 `NoJobHandlerError`(`job-handler-registry.ts:38-41`) → `BullMqJobScheduler.process`가 `UnrecoverableError`(`bullmq-job-scheduler.ts:184-187`)로 바꿔 재시도하지 않는다. `JOB_NAMES`에 없는 이름도 같은 길(`job.name as JobName`)이다. 설계 6.2.2 `jobs` 줄의 [추정]이 맞다.
- [ ] **Step 6: 커밋** — `git add api/seed/lib/advertiser-merge-check.ts api/seed/lib/advertiser-merge-check.spec.ts api/scripts/check-advertiser-merge.ts api/package.json api/src/jobs/job-names.ts` → `git commit -m "chore: 광고주 통합 사전 점검 스크립트를 더함"`
- [ ] **Step 7: 점검 실행(조율 세션, DB 허락 뒤)** — `cd api && yarn check:advertiser-merge`(개발 DB `public`). 출력 전체를 progress에 붙인다.
- [ ] **Step 8: 소유자 보고 — 멈춤** — 보고서 요약(결론부터: 보관 중 브랜드 협업 n건, 끝내는 방법, 되돌릴 수 없음)과 질문 "Task 2를 진행할까요?"를 조율 세션이 소유자에게 보낸다. 답 전에는 Task 2·Task 3 적용으로 가지 않는다(Task 4~9의 코드 작업은 DB를 쓰지 않는 범위에서 조율 세션 판단으로 먼저 해도 된다. 단 Task 8의 `assertForceable` 브랜드 갈래 삭제는 Task 2 뒤).

**완료 기준:** 단위 시험 통과 출력, 개발 DB 점검 출력, 소유자 답이 progress에 있음, 검토 통과.

### Task 2: 보관 중 브랜드 협업 끝내기 (설계 6.1.1 2번) — 소유자 확인 필요

**Files:** 없음(운영 명령만). 기록: progress.

**Interfaces:**
- Consumes: Task 1 보고의 `moneyHeldBrandCollaborationIds`. 운영 명령 `halt`·`force-refund`·`show`(`api/src/ops/commands/command-specs.ts:27,46,145`, 플래그 `--collaboration <uuid>`). `force-refund`의 브랜드 갈래는 HALTED에서만 환급한다(`ops.service.ts:1419-1433` `assertForceable`).

- [ ] **Step 1: 0건이면** progress에 "Task 2 건너뜀(0건)"을 적고 Task 3으로 간다.
- [ ] **Step 2: 소유자 답 확인** — progress에 소유자의 "진행" 답이 없으면 멈춘다.
- [ ] **Step 3: 협업마다(조율 세션)** — `yarn build && yarn ops show --collaboration <id> …` → HALTED가 아니면 `yarn ops halt --collaboration <id> --operator <조율 세션 이름> --reason "광고주 통합: 브랜드 협업 정리"` → `yarn ops force-refund --collaboration <id> …`(공통 플래그 형식은 `yarn ops --help`로 확인). 출력 끝의 경고 줄까지 progress에 붙인다.
- [ ] **Step 4: 장부 확인** — `yarn check:ledger` 통과 출력, `yarn check:advertiser-merge`를 다시 돌려 `Task 2 건너뜀`.

**완료 기준:** 위 두 출력, 검토(검토 에이전트가 출력만 보고 n건이 모두 REFUNDED인지 확인). 커밋 없음.

### Task 3: 데이터 갱신 마이그레이션과 개발 시드 (설계 6.1.1 3번, M4·M6)

**Files:**
- Create: `api/prisma/migrations/<ts1>_advertiser_merge_retire_brand/migration.sql`, `api/test/db/advertiser-merge.db-spec.ts`
- Modify: `api/seed/lib/dev-accounts.ts:5,13`(`role: UserRole | null`, `010-0000-0002` → `role: null`, 주석 "옛 브랜드 계정: A1부터 광고주로 들어가 보는 계정"), `api/seed/lib/dev-accounts.spec.ts:48-51`, 시드가 역할을 쓰는 곳(`api/seed/lib/*seed*`의 upsert가 `null`을 그대로 쓰게), `api/test/db/seed-dev.db-spec.ts:18-23`

**Interfaces:**
- SQL(설계가 정한 범위, 멱등, `public.` 없음, 한 파일 = 한 트랜잭션). 브랜드 협업은 `kind`로, 브랜드 계정은 `role`과 `brand_profiles.user_id`로 찾는다(두 번째 실행에서는 역할이 이미 비어 있어도 같은 행을 찾게):

```sql
-- 광고주 통합(설계 6.1.1 3번, M4·M6): 옛 브랜드 데이터를 지우지 않고 소프트 삭제하고 역할을 비운다. 다시 돌아도 같다.
-- 장부·결제·지급·환급·감사·알림·회고·초안 표는 건드리지 않는다(법정 보관, 협업이 지워지면 읽는 길이 없다).
-- keep_entries는 deleted_at 칸이 없고 보관함 목록이 협업의 deletedAt으로 거른다(keep.repository.ts:202).
-- BEGIN advertiser-merge-retire-brand
UPDATE conversations SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND collaboration_id IN (SELECT id FROM collaborations WHERE kind = 'BRAND_CONTRACT');
UPDATE matches SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND collaboration_id IN (SELECT id FROM collaborations WHERE kind = 'BRAND_CONTRACT');
UPDATE terms_versions SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND collaboration_id IN (SELECT id FROM collaborations WHERE kind = 'BRAND_CONTRACT');
UPDATE contracts SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND collaboration_id IN (SELECT id FROM collaborations WHERE kind = 'BRAND_CONTRACT');
UPDATE collaborations SET deleted_at = now()
  WHERE kind = 'BRAND_CONTRACT' AND deleted_at IS NULL;
UPDATE campaigns SET status = 'CLOSED', deleted_at = COALESCE(deleted_at, now())
  WHERE status <> 'CLOSED' OR deleted_at IS NULL;
UPDATE brand_profiles SET deleted_at = now() WHERE deleted_at IS NULL;
UPDATE swipe_decisions SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND (target_kind = 'CAMPAIGN'
      OR campaign_id IS NOT NULL
      OR actor_id IN (SELECT user_id FROM brand_profiles)
      OR actor_id IN (SELECT id FROM users WHERE role = 'BRAND'));
UPDATE daily_recommendations SET deleted_at = now()
  WHERE deleted_at IS NULL AND (scope = 'BRAND' OR campaign_id IS NOT NULL);
-- 역할은 마지막에 비운다(위 쿼리가 role로 계정을 찾는다).
UPDATE users SET role = NULL WHERE role = 'BRAND';
-- END advertiser-merge-retire-brand
```

- db 시험은 `reward-migration.db-spec.ts:12-25`처럼 BEGIN/END 사이를 읽어 `prisma.$executeRawUnsafe`로 다시 돌린다(각 문장을 `;`로 나눠 실행).

- [ ] **Step 1: 실패하는 시험 작성** — `advertiser-merge.db-spec.ts`(브랜드 계정·프로필·캠페인·`BRAND_CONTRACT` 협업·대화방·match·판본·계약, 캠페인 결정·`BRAND` 추천 행, 그리고 같은 크리에이터의 **가게 오퍼 협업·가게 결정·`CREATOR` 추천(캠페인 없음)**을 만든 뒤):
  - `it('soft-deletes every brand row and empties the brand role')` → 브랜드 쪽 행 모두 `deletedAt` 있음, 캠페인 `status === 'CLOSED'`, 브랜드 계정 `role === null`
  - `it('leaves store offer collaborations, store decisions and creator recommendations untouched')` → 가게 쪽 행 `deletedAt === null`, `updatedAt` 그대로
  - `it('keeps the first deletion time when run twice')` → 두 번째 실행 뒤 `deletedAt`이 첫 값과 같다
  - `it('does not touch ledger, payment, payout, refund, notification or keep rows')` → 해당 표 행 수와 칸이 실행 전과 같다
  - `seed-dev.db-spec.ts`: `it('stores one row per account with the matching role')`의 기대 배열에서 `'BRAND'` → `null`; `dev-accounts.spec.ts:48` 이름을 `it('defines one STORE, one role-less former brand and five CREATOR accounts')`로, 배열의 `'BRAND'` → `null`
- [ ] **Step 2: 실패 확인(허락 뒤)** — `yarn test:db -- advertiser-merge seed-dev` → FAIL(마이그레이션 폴더 없음)
- [ ] **Step 3: 구현** — 위 SQL 파일, 시드 변경. `schema.prisma`는 고치지 않는다.
- [ ] **Step 4: 통과 확인** — `yarn test:db -- advertiser-merge seed-dev` PASS, `yarn jest seed/lib/dev-accounts` PASS, `yarn prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script` → 빈 결과(shadow DB가 필요하면 조율 세션에 묻는다)
- [ ] **Step 5: 커밋** — `git add api/prisma/migrations/<ts1>_advertiser_merge_retire_brand/migration.sql api/test/db/advertiser-merge.db-spec.ts api/seed/lib/dev-accounts.ts api/seed/lib/dev-accounts.spec.ts api/test/db/seed-dev.db-spec.ts <바꾼 시드 파일>` → `git commit -m "feat: 옛 브랜드 데이터를 소프트 삭제하고 역할을 비우는 마이그레이션을 더함"`
- [ ] **Step 6: 개발 DB 적용(조율 세션)** — Task 2가 끝났거나 건너뛴 뒤에만 `yarn prisma migrate deploy`. 그 뒤 `yarn check:advertiser-merge`가 브랜드 계정 0, 살아 있는 브랜드 행 0을 보이는지 progress에 붙인다.

**완료 기준:** 위 시험 통과 출력, 개발 DB 적용 뒤 점검 출력, 검토 통과.

### Task 4: 탐색·추천·가시성·카드 상세 (설계 5.3, M11·M12)

**Files:**
- Modify: `api/src/discovery/discovery.service.ts`(`decide` `:108-121`의 `BRAND` 갈래, `brandDecide` `:243-288`, `creatorDecide` `:375-407`, `requireVisibleCampaign`, `inquire` `:436-560`, `saveAndMatch`·`createMatch`·`notifyMutual`의 브랜드 갈래, `setPassReason` `:149-165`·`undoLast` `:192-240`의 `BRAND`·`CAMPAIGN` 갈래), `discovery.controller.ts`(`:73-145`의 `interests`·`received-proposals`·`inquiry`·`compare` 핸들러), `discovery.module.ts`, `discovery-rules.ts:2`, `interests.service.ts`·`compare.service.ts`(삭제), 쓰지 않게 된 `discovery/dto/*`
- Modify: `api/src/recommendations/recommendations.controller.ts:18-28`(E1 삭제), `recommendations.service.ts`(`listCreators` `:87-147`, `listCampaigns` `:208-295`의 캠페인 부분, `buildCampaignList`), `card-details.controller.ts:17-43`(E3·E4 삭제), `card-details.service.ts:38-118`, `card-models.ts:2`, `recommendations.module.ts`
- Modify: `api/src/visibility/visibility.service.ts:9,50`
- Delete(`git rm`): `api/test/{brands,campaigns,contracts,terms,terms-propose,brand-settlement,guides,drafts-review,drafts-upload,draft-jobs,message-requests,compare,drop}.e2e-spec.ts`, `api/test/helpers/contracted-collaboration.ts`, `api/test/support/fake-brands.service.ts` — 이 파일들의 브랜드 흐름은 모두 `PUT /discovery/decisions`의 브랜드 서로 관심에서 시작한다
- Test(고침): `api/test/{discovery,interests,recommendations,visibility,store-discovery}.e2e-spec.ts`, `api/src/recommendations/recommendations.service.spec.ts`, `api/src/visibility/*.spec.ts`, `api/src/discovery/*.spec.ts` — 그리고 위 헬퍼를 쓰던 `keep`·`retrospectives`·`retro-privacy` e2e의 브랜드 `it`(가게 `it`은 그대로)

**Interfaces:**
- Consumes: 없음. Produces(이후 작업이 기대는 것): 공용 모듈이 `BrandsService`·`CampaignsService`·`TermsService`를 더 주입받지 않는 첫 묶음.
- `PUT /discovery/decisions`: `STORE` 역할 + `targetKind: 'CREATOR'`만 받는다. 그 밖(크리에이터, `CAMPAIGN` 대상)은 400 `VALIDATION_FAILED`(E6). 크리에이터의 가게 넘김은 `PUT /discovery/store-passes/:storeId` 그대로.
- `PUT /discovery/decisions/pass-reason`: `STORE`→`CREATOR`, `CREATOR`→`STORE`만. `DELETE /discovery/decisions/last`: `STORE`·`CREATOR`만.
- 지우는 끝점: `GET /recommendations/creators`, `GET /campaigns/{id}/detail`, `GET /creators/{id}/card`, `GET /discovery/interests`, `GET /discovery/received-proposals`, `POST /discovery/received-proposals/{campaignId}/inquiry`, `GET /discovery/compare`. `GET /discovery/interests`는 **끝점째 지운다**: 브랜드 갈래는 E7대로 없어지고 크리에이터 갈래(`interests.service.ts:113-117`)도 캠페인 결정만 읽어 남는 것이 없다. 크리에이터 03은 통합 1이 이미 있는 끝점으로 채운다(M18).
- `GET /recommendations/campaigns`(E2): 이름·응답 모델(`CampaignRecommendationsModel`, `CampaignListCardModel`) 그대로, 카드는 가게만. **저장된 오늘 목록의 `CAMPAIGN` 항목은 읽지 않고 건너뛴다**(Review Focus 1). `total`은 남은 가게 카드 수.
- `VisibilityViewer.kind: 'STORE'`(`'BRAND'` 삭제). `filterCreators`의 `:50` 줄 삭제(M11).

- [ ] **Step 1: 앱 호출 확인** — `grep -rnE "listCreatorRecommendations|getCampaignDetail|getCreatorCard|listInterests|listReceivedProposals|createInquiry|compareCandidates|BrandsApi|CampaignsApi|TermsApi|ContractsApi|GuidesApi|DraftsApi|CollaborationDraftsApi|ProposalInboxApi|dropCollaboration|acceptMessageRequest|declineMessageRequest" app/lib` → 0건. 있으면 멈추고 조율 세션에 묻는다(통합 1이 덜 끝남).
- [ ] **Step 2: 실패하는 시험 작성**
  - `recommendations.e2e-spec.ts`: `it('returns only store cards for a creator even when today\'s stored list has campaign items')` — `daily_recommendations`(scope `CREATOR`, campaign null)에 `[{kind:'CAMPAIGN',id:<임의 uuid>},{kind:'STORE',id:<가게>}]`를 직접 넣고 `GET /recommendations/campaigns` → 200, `cards.every(c => c.kind === 'STORE')`, `total === 1`
  - `recommendations.e2e-spec.ts`: `it('no longer serves the brand daily creator list')` → `GET /recommendations/creators` 404
  - `discovery.e2e-spec.ts`: `it('rejects a decision on a campaign card')` → 크리에이터 `PUT /discovery/decisions {targetKind:'CAMPAIGN', …}` 400 `VALIDATION_FAILED`
  - `discovery.e2e-spec.ts`: `it('no longer serves received proposals, inquiries, interests or comparison')` → 네 끝점 404
  - `visibility.e2e-spec.ts`(또는 단위): `it('shows a creator without principles to a store owner')` → 원칙 없는 크리에이터가 `filterCreators` 결과에 있다
- [ ] **Step 3: 실패 확인** — `yarn jest src/recommendations src/visibility src/discovery`, 허락 뒤 `yarn test:e2e -- recommendations discovery visibility` → 새 시험 FAIL
- [ ] **Step 4: 구현** — 위 Interfaces. 브랜드 e2e 파일·헬퍼 삭제, 남은 파일의 브랜드 `it` 삭제(Global Constraints 규칙). 모듈 import에서 `BrandsModule`·`CampaignsModule`·`TermsModule` 제거.
- [ ] **Step 5: 통과 확인** — `yarn tsc --noEmit`, `yarn jest` 전체, 허락 뒤 `yarn test:e2e` 전체 PASS. `grep -nE "BRAND|Campaign|campaign" api/src/{discovery,recommendations,visibility} -r`의 남은 줄은 응답 모델 이름(`CampaignRecommendationsModel`, `CampaignListCardModel`, `listCampaigns`)과 DB 칸 이름뿐인지 검토 에이전트가 본다.
- [ ] **Step 6: 커밋** — `git add <바꾼 파일 경로들>` + `git rm <지운 파일들>` → `git commit -m "feat: 탐색·추천·가시성에서 브랜드 갈래와 브랜드 흐름 시험을 걷어냄"`

**완료 기준:** 위 통과 출력, 검토 통과.

### Task 4b: 크리에이터 03 목록 — 내 지원 목록 끝점과 제안 줄의 `initiatedBy` (설계 M18·Q1 (가), 통합 1 "설계 빈틈 — 03 데이터")

설계 9.2에 없던 작업이다. 통합 1 Task 5가 크리에이터 03을 포트 `CreatorInterestsRepository.fetchAppliedStores()`·`fetchSentProposals()` 뒤에 빈 API 구현으로 지었다. 지금 서버에는 크리에이터가 자기 지원 목록을 읽는 끝점이 없고(`GET /stores/me/applications`는 사장님의 지원자 목록, `applications.controller.ts:30-31`), 제안 줄(`ProposalRowModel`)에는 첫 판본을 누가 썼는지가 없다. 새 기능(추가만)이라 브랜드 삭제 작업과 따로 검토한다. DB 변경 없음: `applications`와 `offers.initiated_by`(`OfferParty`)가 이미 있다.

**Files:**
- Modify: `api/src/applications/applications.controller.ts`(새 컨트롤러 클래스 `MyApplicationsController`를 같은 파일이나 `my-applications.controller.ts`에), `applications.service.ts`, `applications.repository.ts`, `applications.module.ts`
- Create: `api/src/applications/dto/my-application.model.ts`
- Modify: `api/src/offers/dto/proposal-row.model.ts`, `api/src/offers/proposals.service.ts`(줄을 만드는 곳에서 `offer.initiatedBy`를 채움)
- Test: `api/test/applications.e2e-spec.ts`, `api/test/proposals.e2e-spec.ts`, `api/src/applications/applications.service.spec.ts`

**Interfaces:**
- Produces: `GET /applications/mine`(새 `@Controller('applications')`; `/stores/...` 아래에 두지 않는 이유: `/stores/:id` 계열과 경로가 겹친다), `operationId: 'listMyApplications'`, 크리에이터만(그 밖 역할 403 `FORBIDDEN` "크리에이터 계정만 쓸 수 있어요."). 응답 `MyApplicationModel[]`:
  `class MyApplicationModel { applicationId: string; storeId: string; storeName: string; photoUrl: string | null; status: ApplicationStatus; appliedAt: string /* ISO, applications.created_at */ }`
  대상: 내 `applications` 중 `deleted_at IS NULL`, `status IN ('APPLIED','OFFERED')`(거둔 `CANCELLED`·끝난 `CLOSED`는 빼서 "보낸 관심"이 살아 있는 지원만 보이게), 가게가 지금 공개된 것만(`StoresService.findPublishedCards(storeIds, userId)`, `stores.service.ts:523` — 비공개·피하는 업종 가게는 빠짐). 정렬 `appliedAt` 내림차순. 페이지 없음(크리에이터의 살아 있는 지원 수는 작다) [추정].
- Produces: `ProposalRowModel.initiatedBy: OfferParty`(`@ApiProperty({ enum: OfferParty, enumName: 'OfferParty' })`, 필수). 첫 판본을 쓴 쪽 = `offers.initiated_by`. 끝점·탭은 그대로(`GET /offers/proposals?tab=…`). 앱은 `initiatedBy == CREATOR`로 "보낸 제안"을 거른다(서버 필터를 따로 두지 않는다: 칸 하나가 가장 작고, F3 제안함도 같은 줄을 쓴다).
- 통합 1 Task 5 포트와의 대응: `fetchAppliedStores()` ← `listMyApplications`(`storeId`·`storeName`→`name`·`photoUrl`·`appliedAt`), `fetchSentProposals()` ← `listProposals`(탭은 통합 1 Task 5가 쓰는 탭 그대로) 중 `initiatedBy == CREATOR`.

- [ ] **Step 1: 실패하는 시험 작성**
  - `applications.e2e-spec.ts`: `it('lists the live stores a creator applied to, newest first')` → 두 가게에 지원, 하나는 거둠(`DELETE /stores/:id/applications/mine`) → `GET /applications/mine` 200, 길이 1, `storeName`·`appliedAt` 있음
  - `applications.e2e-spec.ts`: `it('keeps an application that turned into an offer')` → 사장님이 지원자에게 오퍼를 보내 `OFFERED` → 목록에 있고 `status === 'OFFERED'`
  - `applications.e2e-spec.ts`: `it('hides a store that is no longer published')` → 가게 비공개 뒤 목록에서 빠짐
  - `applications.e2e-spec.ts`: `it('refuses my applications to a store owner')` → 사장님 토큰 403
  - `proposals.e2e-spec.ts`: `it('tells who wrote the first version of each proposal')` → 사장님 오퍼 줄은 `initiatedBy === 'STORE'`, 크리에이터 F6 제안 줄은 `'CREATOR'`(양쪽 계정에서 같은 값)
- [ ] **Step 2: 실패 확인** — 허락 뒤 `yarn test:e2e -- applications proposals` → 새 시험 FAIL(404, 칸 없음)
- [ ] **Step 3: 구현** — 위 Interfaces. 저장소 질의는 `applications.repository.ts`에만(Prisma는 repository에서만).
- [ ] **Step 4: 통과 확인** — `yarn tsc --noEmit`, `yarn jest`, 허락 뒤 `yarn test:e2e` 전체 PASS(기존 `proposals` 기대값은 칸이 하나 늘 뿐 바뀌지 않는다: `toEqual`로 줄 전체를 비교하는 시험이 있으면 `initiatedBy`만 더한다)
- [ ] **Step 5: 커밋** — `git add api/src/applications/<바꾼 파일> api/src/applications/dto/my-application.model.ts api/src/offers/dto/proposal-row.model.ts api/src/offers/proposals.service.ts api/test/applications.e2e-spec.ts api/test/proposals.e2e-spec.ts` → `git commit -m "feat: 크리에이터의 지원 목록 끝점과 제안 줄의 첫 판본 작성자 칸을 더함"`

**완료 기준:** 위 통과 출력, 검토 통과.

### Task 5: 대화·신고·보관함·회고·지갑·업로드의 브랜드 갈래, 메시지 요청 (설계 6.2.2, M14)

**Files:**
- Modify: `api/src/conversations/conversations.service.ts`(`:17-18,29-30` import, `:148-170` 요청 방 갈래, `:378-400` 요청 거두기, `:450-575` 조건부터 질문·수락·거절, `:600` `BRAND` 행위자, `:755-826` 브랜드 제목·`campaignTerms`), `conversations.controller.ts:111-141`(요청 수락·거절 삭제), `conversations/dto/conversation.model.ts:14`(`TermsVersionModel` 칸·캠페인 조건 칸 삭제), `conversations.module.ts`
- Modify: `api/src/safety/safety.service.ts:116,312`
- Modify: `api/src/keep/keep-rules.ts:126-205`, `keep-context.service.ts:3-4,22,96-196`, `keep.module.ts:2-3`, `collaboration-endings.service.ts:71-84`(초안 정리 예약), `dto/next-step.model.ts:13,64`, `dto/keep-entry.model.ts:5,15`; `api/seed/lib/keep-entries-check.ts`(+spec)
- Modify: `api/src/retrospectives/**`의 상대 종류 `BRAND`(있는 곳만, grep으로)
- Modify: `api/src/wallet/wallet-entries.ts:29,70-89`, `wallet.service.ts:50-61,113-130`
- Modify: `api/src/uploads/uploads.service.ts:31`, `uploads/photo-rules.ts:20`
- Test(고침): `api/test/{conversations,safety,keep,keep-endings,retrospectives,retro-privacy,realtime,notifications,uploads,wallet}.e2e-spec.ts`, 각 모듈 `*.spec.ts`

**Interfaces:**
- Consumes: Task 4(공용 모듈의 브랜드 import 정리 방식).
- `ConversationsService`에서 지우는 public 메서드: 메시지 요청 수락·거절·첫 메시지, 요청 거두기. **남기는 것**: `idForCollaboration`, `postSystem`, `publishCreated`, `publishUpdated`(브랜드 모듈이 Task 9까지 부름). `ensureRoom`류의 `opts.status`는 `'OPEN'`만 받는다.
- `KEEP_COUNTERPART_KINDS = ['STORE', 'CREATOR'] as const`. `NextStep` 종류에서 `'BRAND'`와 "관심 보내기"(`campaignId` 칸 포함) 삭제.
- `UploadPurpose`에서 `BRAND_PHOTO` 삭제(요청하면 400).
- 지갑 줄은 가게 줄만(`kind === 'BRAND_CONTRACT'` 갈래 삭제). `wallet.service`는 `settlements.brandWalletTermsOf`를 더 부르지 않는다(그 메서드 삭제는 Task 7).

- [ ] **Step 1: 실패하는 시험 작성**
  - `conversations.e2e-spec.ts`: `it('no longer accepts or declines message requests')` → 두 끝점 404
  - `uploads.e2e-spec.ts`: `it('rejects the retired brand photo purpose')` → 400 `VALIDATION_FAILED`
  - `notifications.e2e-spec.ts`: `it('lists an old brand notification row without failing')` — `notifications`에 `kind: 'MUTUAL_INTEREST'` 행을 직접 넣고 목록 200, 그 행이 있고 읽음 처리 204(Review Focus 4)
  - `keep-rules.spec.ts`(단위): `it('never offers the like-campaign next step')` → 어떤 입력에서도 `NextStep` 종류에 `'BRAND'`가 없다
  - `collaboration-endings.service.spec.ts`(있으면, 없으면 e2e `keep-endings`): `it('schedules no draft file cleanup when a collaboration ends')` → `FakeJobScheduler`에 `draft-file-cleanup`이 없다
- [ ] **Step 2: 실패 확인** — `yarn jest src/keep src/conversations src/uploads src/wallet src/safety`, 허락 뒤 해당 e2e → 새 시험 FAIL
- [ ] **Step 3: 구현** — 위 Interfaces. 브랜드 픽스처로 가게 동작을 보던 시험(`safety` `seedParties('BRAND')` 기본값 등)은 기본값을 `'STORE'`로 바꾸고 브랜드 전용 `it`은 지운다.
- [ ] **Step 4: 통과 확인** — `yarn tsc --noEmit`, `yarn jest`, 허락 뒤 `yarn test:e2e` 전체 PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: 대화·신고·보관함·지갑·업로드에서 브랜드 갈래와 메시지 요청을 걷어냄"`

**완료 기준:** 위 통과 출력, 검토 통과.

### Task 6: 협업 모듈 — 브랜드 서비스 갈래, 그만두기, 60일 멈춤 (설계 6.2.2 `collaborations`, M13)

**Files:**
- Modify: `api/src/collaborations/collaborations.service.ts`(`:9-14,30-31` import, `budgetLeft`·`readSnapshot`·`isMyTurn`·`termsMaxCash` 쓰는 갈래, `drop`), `collaborations.controller.ts:48-62`(`POST :id/drop` 삭제), `collaborations-api.module.ts:2-3,17,23,66,86-88`(`BrandHaltService`·`brand-halt-check` 등록 삭제), `dto/collaboration.model.ts`(브랜드 전용 칸: 진행 단계·다음 할 일·캠페인), `submissions.controller.ts:44`, `dto/view-report.model.ts:65`(설명 문장만)
- Delete: `api/src/collaborations/brand-halt.service.ts`, `jobs/brand-halt-check.handler.ts`(+spec 있으면)
- Modify: `collaboration-stage.ts` — 이 작업에서는 **브랜드 모듈이 쓰지 않는** 것만 지운다: `UNSECURED_BRAND_STAGES`, `BrandProgress`·`brandProgress`·`BRAND_PROGRESS`, `NextAction`·`nextActionFor`(브랜드 모듈이 부르면 Task 9로). `BRAND_NEXT`·`HALTABLE`·`NEXT`·`preContractStages`·`negotiableStages`·`BRAND_BEFORE_LINK_STAGES`·`BRAND_HALT_CHECK_DAYS`는 Task 9.
- Test(고침): `api/src/collaborations/*.spec.ts`(`collaborations.service.spec.ts:21,23`의 `CampaignsService`·`TermsService` 가짜 제거), `api/test/collaborations.e2e-spec.ts`

**Interfaces:**
- `CollaborationModel`에서 브랜드 전용 칸(`campaign`, `campaignBudgetLeft`, 브랜드 진행·다음 할 일) 삭제. 가게 칸은 그대로.
- `CollaborationsRepository`: 브랜드 모듈이 부르는 메서드는 남긴다(Global Constraints 목록). 이 모듈 안에서만 쓰던 브랜드 메서드(`findBrandContract`, `listCampaignIdsWithBrandContract`, `listSecuredBrandContracts` — 마지막 호출처가 지워졌는지 grep)는 지운다.
- `GET /collaborations/:id`가 소프트 삭제된 협업이면 지금처럼 404(바꾸지 않음, 시험으로 고정).

- [ ] **Step 1: 실패하는 시험 작성** — `collaborations.e2e-spec.ts`:
  - `it('no longer offers dropping a negotiation')` → `POST /collaborations/:id/drop` 404
  - `it('returns 404 for a soft-deleted former brand collaboration')` → `kind: 'BRAND_CONTRACT'`, `deletedAt` 있는 행을 직접 넣고 당사자로 `GET` → 404(Review Focus 3)
  - `collaborations-api.module` 단위(또는 `jobs.e2e`는 Task 9): `it('registers no brand-halt-check handler')` → `registry.registeredNames()`에 없다
- [ ] **Step 2: 실패 확인** — `yarn jest src/collaborations`, 허락 뒤 `yarn test:e2e -- collaborations` → FAIL
- [ ] **Step 3: 구현** — 위. `jobs.e2e-spec.ts:48-52`("every job name has a handler")는 이 작업에서 깨진다 → 기대값을 "`JOB_NAMES`에서 지금까지 처리기를 지운 은퇴 이름(`'brand-halt-check'`)을 뺀 목록"으로 고친다. Task 7은 `'settle-fixed'`를 더 빼고, Task 9가 `RETIRED_JOB_NAMES` 전체로 바꾼다.
- [ ] **Step 4: 통과 확인** — `yarn tsc --noEmit`, `yarn jest`, 허락 뒤 `yarn test:e2e` 전체 PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: 협업 모듈에서 브랜드 갈래와 계약 전 그만두기·60일 멈춤을 걷어냄"`

**완료 기준:** 위 통과 출력, 검토 통과.

### Task 7: 결제·정산·설정 — 브랜드 갈래, 수수료 키, `GET /config` (설계 6.2.2, M13)

**Files:**
- Modify: `api/src/payments/payments.service.ts`(`:115-117` 견적, `:436` 역할 검사 `role !== 'STORE'`, `:532` 승인 갈래, `approveBrand` `:611-…`, `:696-697` 재시도, `:857`·`:866-885` 거절·브랜드 결제 막기). `brandFeeRate`·`createForContract`·`lockOpenPayments`·`openCheckout`·`reconcilePendingBeforeNewPayment`는 계약 모듈이 부르므로 Task 9에서 정리(이 작업에서는 브랜드 전용이면 남기고 공용이면 그대로).
- Modify: `api/src/settlements/submissions.service.ts`(`:8` import, `:75-80` 브랜드 제출 갈래, `submitBrand` `:157-230`, `:259` 60일 작업 취소, `:416`), `settlements.service.ts`(`:25-26` import, `:147-153` 측정 단계의 브랜드 지급 건너뛰기, `brandWalletTermsOf` `:186-224`, `settleFixed` `:239-…`, `:666`), `settlement-reward.ts:2,12-36`, `payouts.service.ts:4,209-240`, `settlement-finish.service.ts:65`, `view-report.service.ts:263-268,900`, `measurement.ts:10-16`, `settlements.module.ts:95,111`(`settle-fixed` 등록), `jobs/settle-fixed.handler.ts`(삭제)
- `brandTermsOf`·`brandTermsOrNull`은 **남긴다**(운영이 부름, Task 8에서 삭제).
- Modify: `api/src/app-config/app-config.service.ts:21-23,40-42,61`, `api/src/common/collaboration-policy.ts:10-13`, `api/src/stores/reward-terms.ts:56`, `api/src/config/env.ts:40,270-276`, `api/.env.example:84`
- Test(고침): `api/src/payments/*.spec.ts`, `api/src/settlements/*.spec.ts`(`measurement.spec`, `settlement-reward.spec`, `job-keys.spec`), `api/src/config/env.spec.ts`, `api/src/app-config/*.spec.ts`, `api/test/{app-config,payments,settlements,deliveries,view-report,wallet}.e2e-spec.ts`의 브랜드 `it`만

**Interfaces:**
- `readSnapshot`(계약 조건 사본)은 **옮기지 않는다**: settlements의 네 호출처(`settlement-reward.ts:29`, `payouts.service.ts:231`, `submissions.service.ts:167`, `settlements.service.ts:211,228,237`)가 모두 브랜드 갈래 안이라 갈래와 함께 import가 사라진다. 가게 협업은 `readTerms`(`settlement-reward.ts:22`)만 쓴다. 설계 6.2.1의 "가게 갈래 읽기 함수를 settlements로 옮김"은 할 일이 없다.
- `rewardOf(collaboration, repository, tx?)` 서명 그대로. `kind === 'BRAND_CONTRACT'`면 `AppError('CONFLICT', …)`를 던진다(읽을 사본이 없는 협업의 돈을 움직이지 않음). `repository` 인자 타입은 `Pick<SettlementsRepository, 'findConcludedContractSnapshot'>` 그대로 둔다(서명 불변, M8).
- `measurementStageOf(kind)` → 언제나 `'COUNTING'`. `submittableStage(kind)` → `'FUNDED'`(브랜드 kind도 — 단계가 `FUNDED`인 브랜드 협업은 없다). `requestsDeliveryConfirmation`은 이미 가게만이라 그대로.
- `GET /config`: `feeRates`는 `{ storeOffer, bid }`, `fixedCash.maxByCommissioner`는 `{ store }`. `COLLABORATION_POLICY.fixedCash.maxByCommissioner = { STORE: 1000000 }`(타입 `Record<'STORE', number>`). `RewardTerms` 검사의 `commissioner?: 'STORE'`.
- `Env`에서 `FEE_RATE_BRAND_CONTRACT` 칸과 `BLANK_MEANS_DEFAULT_KEYS`의 이름 삭제. `FEE_RATE_BID`는 남긴다(M15). 지급 알림 `role`은 `'STORE'`만.
- `JOB_NAMES`의 `'settle-fixed'`는 남긴다(Task 9가 `RETIRED_JOB_NAMES`로). `jobs.e2e`의 기대 목록에서 `'settle-fixed'`도 뺀다.
- `haltJobKeys`(`job-keys.ts:68-83`)의 `settleFixedJobKey`·`brandHaltJobKey`·`draftDueJobKey`는 **남긴다**: 배포 전 Redis에 남은 옛 작업을 멈춤·종료 때 지우는 데 여전히 쓸모 있고 지울 것이 없어도 오류가 아니다(`:63-64` 주석). 정리 판에서 지운다.

- [ ] **Step 1: 실패하는 시험 작성**
  - `env.spec.ts`: `it('ignores a leftover FEE_RATE_BRAND_CONTRACT line')` → `validateEnv({...기본, FEE_RATE_BRAND_CONTRACT: '15'})`가 던지지 않고 결과에 그 키가 없다(Review Focus 5)
  - `app-config.e2e-spec.ts`: `it('serves only the store offer and bid fee rates and the store cash cap')` → `feeRates`의 키가 정확히 `['bid','storeOffer']`, `fixedCash.maxByCommissioner`의 키가 `['store']`, `store === 1000000`
  - `settlement-reward.spec.ts`: `it('refuses to read the reward of a brand contract')` → `rewardOf({kind:'BRAND_CONTRACT',…})` rejects
  - `measurement.spec.ts`: `it('measures every collaboration in COUNTING')` → 두 kind 모두 `'COUNTING'`
  - `submissions` 단위 또는 e2e: `it('rejects a link submission on a brand contract')` → 소프트 삭제 안 된 가짜 `BRAND_CONTRACT`(단위 가짜 저장소)에서 409, 작업 예약 없음
- [ ] **Step 2: 실패 확인** — `yarn jest src/config src/settlements src/payments src/app-config`, 허락 뒤 `yarn test:e2e -- app-config` → FAIL
- [ ] **Step 3: 구현** — 위. 가게 줄(`FEE_RATE_STORE_OFFER`, 결제 금액, 장부 분개, `PAYMENT_DUE_DAYS`, `SUBMIT_DUE_DAYS`, 측정·정산·환불 계산)은 한 줄도 바꾸지 않는다. `git diff -U0`에서 `+` 줄이 브랜드 갈래 삭제로 생긴 들여쓰기·괄호뿐인지 검토 에이전트가 확인한다.
- [ ] **Step 4: 통과 확인** — `yarn tsc --noEmit`, `yarn jest`, 허락 뒤 `yarn test:e2e`·`yarn test:db` 전체 PASS(가게 돈 시험의 기대값 diff 0줄: `git diff --stat api/test/{payments,settlements,deliveries,offers,proposals}.e2e-spec.ts`가 지운 브랜드 `it`만 보여야 한다)
- [ ] **Step 5: 커밋** — `git commit -m "feat: 결제·정산·설정에서 브랜드 갈래와 브랜드 수수료 키를 걷어냄"`

**완료 기준:** 위 통과 출력, 가게 돈 시험 기대값 불변 확인, 검토 통과.

### Task 8: 운영 명령과 관리자 웹 읽기 (설계 6.6, M16)

**선행:** Task 2가 끝났거나 0건으로 건너뜀(`assertForceable`의 브랜드 갈래가 사라지면 보관 중 브랜드 협업을 끝낼 길이 없다).

**Files:**
- Modify: `api/src/ops/ops.service.ts`(`:14-15,26,38` import, `:125` `DraftsService` 주입, `:274-…` 재개의 `BRAND_CONTRACT` 갈래, `:283-345` 브랜드 재개(60일 재예약·초안 알림·`PUBLISHED` 지급 재예약), `:1418-1434` `assertForceable` 브랜드 갈래와 주석), `ops.module.ts:9`(`ProductionModule` import 삭제), `ops.service.spec.ts`
- Modify: `api/src/settlements/settlements.service.ts`(`brandTermsOf`·`brandTermsOrNull` 삭제 — 마지막 소비자)
- Modify: `api/src/admin/admin-read.service.ts:112-116`(`titleOf`는 가게 이름만), `admin-read.repository.ts:36-37,69-70,102-103,163-164`(`campaign`·`brandProfile` select 삭제, `kind`는 남김), `api/test/admin-read.e2e-spec.ts:117`(`newUser` 역할 유니언에서 `'BRAND'` 삭제, 브랜드 행 픽스처는 가게 협업으로)
- 그대로: `ops/commands/command-specs.ts`, `ops-format.ts:34`, `admin-read.service.ts:50-` `STAGE_LABELS`, `admin/dto/collaboration-row.model.ts:7`, `admin-web/views/common.js:5` `KIND_LABELS`, `admin-read.service.ts:105-108` 목록 필터(저장소가 `deleted_at IS NULL`로 거른다, `admin-read.repository.ts:220`)

**Interfaces:**
- `OpsService` 생성자에서 `drafts: DraftsService` 삭제. `resume`은 가게 단계만 다시 예약한다(가게 줄 그대로).
- `admin-read.service.ts`의 `titleOf(s)` → 가게 이름(없으면 기존 가게 갈래의 대체 문구 그대로).

- [ ] **Step 1: 실패하는 시험 작성**
  - `ops.service.spec.ts`: `it('refuses force-refund on a brand contract collaboration')` → 가짜 저장소의 `BRAND_CONTRACT`·`HALTED` 협업에 `OpsError`(가게 문구 "…FUNDED·COUNTING·HALTED 단계만 가능해요."가 아니라 대상 없음 문구여도 됨 — 돈이 움직이지 않음을 단언: 장부 가짜에 줄 0)
  - `admin-read.e2e-spec.ts`: `it('lists collaborations without reading campaign or brand names')` → 가게 협업 제목이 가게 이름, 소프트 삭제된 브랜드 협업은 목록에 없음
- [ ] **Step 2: 실패 확인** — `yarn jest src/ops src/admin`, 허락 뒤 `yarn test:e2e -- admin-read ops` → FAIL
- [ ] **Step 3: 구현** — 위.
- [ ] **Step 4: 통과 확인** — `yarn tsc --noEmit`, `yarn jest`, 허락 뒤 `yarn test:e2e` 전체 PASS(`ops`·`admin-*` e2e의 가게 기대값 불변)
- [ ] **Step 5: 커밋** — `git commit -m "feat: 운영 명령과 관리자 웹 읽기에서 브랜드 갈래를 걷어냄"`

**완료 기준:** 위 통과 출력, 검토 통과.

### Task 9: 브랜드 모듈 넷 삭제, production 휴면, 작업 등록, 순수 함수 접기 (설계 6.2.1·6.2.4, M8·M9·M13)

**Files:**
- Delete(`git rm -r`): `api/src/brands/`, `api/src/campaigns/`, `api/src/terms/`, `api/src/contracts/`
- Delete(production, 설계 6.2.4 "지움" 열): `api/src/production/production.module.ts`, `drafts/drafts.controller.ts`, `drafts/drafts.service.ts`(+spec), `guides/guides.controller.ts`, `guides/guides.service.ts`(+spec), `jobs/draft-due-reminder.handler.ts`·`draft-brand-reminder.handler.ts`·`draft-file-cleanup.handler.ts`(+spec 셋), `drafts/dto/*`, `guides/dto/guide-scenes.dto.ts`
- Keep(휴면): `production-rules.ts`(+spec), `guides/guide-view.ts`(+spec), `guides/dto/production-guide.model.ts`, `drafts/draft-paths.ts`(+spec), `drafts/drafts.repository.ts`, `guides/guides.repository.ts`, `jobs/draft-job-payload.ts` — 각 파일 첫 줄 주석: `// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.`
- Modify: `api/src/app.module.ts:7-8,11,30,39,60-61,65,75-76`
- Modify: `api/src/payments/brand-payments.ts`(삭제), `payments.module.ts:12,37-40`, `payments.service.ts`(`brandPayments` 주입·브랜드 전용 메서드 삭제)
- Modify: `api/src/collaborations/collaboration-stage.ts`(`BRAND_NEXT`, `preContractStages`, `BRAND_BEFORE_LINK_STAGES`, `negotiableStages`, `BRAND_HALT_CHECK_DAYS`, 남은 브랜드 심볼 삭제; `HALTABLE.BRAND_CONTRACT = []`, `NEXT.BRAND_CONTRACT = {}`), `collaboration-jobs.ts`(`scheduleDraftDueReminder`·`draftBrandReminderRunAt` 삭제, `draftDueJobKey`는 `haltJobKeys`가 쓰므로 남김), `collaborations.repository.ts`·`conversations.service.ts`·`collaborations/dto/drop-collaboration.dto.ts` 등 Global Constraints 목록의 남은 브랜드 전용 심볼(호출처 0인지 grep)
- Modify: `api/test/jobs.e2e-spec.ts:48-52`
- Create: `api/test/openapi-retired-paths.e2e-spec.ts`
- Test(고침): `api/src/collaborations/collaboration-stage.spec.ts`

**Interfaces:**
- Consumes: `RETIRED_JOB_NAMES`(Task 1, `api/src/jobs/job-names.ts`). 이 작업 뒤 다섯 이름 모두 처리기가 없다(`brand-halt-check`는 Task 6, `settle-fixed`는 Task 7, `draft-*` 셋은 여기서).
- `canTransition('BRAND_CONTRACT', …)` → 언제나 `false`. `isMoneyHeld('BRAND_CONTRACT', stage)` → `stage === 'HALTED'`이면 지금처럼 `true`(서명·HALTED 규칙 불변; 소프트 삭제 행이라 읽는 길이 없다), 그 밖 `false`.
- OpenAPI 시험은 `buildOpenApiDocument(app)`(`api/src/openapi.ts:5`)로 만든 문서의 `paths` 키를 본다.

- [ ] **Step 1: 실패하는 시험 작성**
  - `openapi-retired-paths.e2e-spec.ts`: `it('publishes none of the retired brand paths')` → `paths`에 다음이 하나도 없다: `/brands/me`, `/campaigns`, `/campaigns/mine/active`, `/campaigns/{id}`, `/campaigns/{id}/close`, `/campaigns/{id}/detail`, `/collaborations/{id}/terms`, `/collaborations/{id}/terms/latest`, `/collaborations/{id}/terms/{version}/confirm`, `/terms/proposal-inbox`, `/collaborations/{id}/contract`, `/collaborations/{id}/contract/brand-consent`, `/collaborations/{id}/contract/creator-consent`, `/collaborations/{id}/guide`, `/collaborations/{id}/guide/review-request`, `/collaborations/{id}/guide/revision-request`, `/collaborations/{id}/drafts`, `/collaborations/{id}/drafts/allow-extra`, `/drafts/{draftId}`, `/drafts/{draftId}/ad-disclosure`, `/drafts/{draftId}/approve`, `/drafts/{draftId}/comments`, `/drafts/{draftId}/complete`, `/drafts/{draftId}/upload-tokens`, `/collaborations/{id}/drop`, `/recommendations/creators`, `/creators/{id}/card`, `/discovery/interests`, `/discovery/received-proposals`, `/discovery/received-proposals/{campaignId}/inquiry`, `/discovery/compare`, `/conversations/{id}/request/accept`, `/conversations/{id}/request/decline`(목록은 2026-11-27 `api/openapi.json`에서 뽑음)
  - 같은 파일: `it('still publishes the store offer paths')` → `/recommendations/campaigns`, `/discovery/store-interests`, `/creators/{id}/profile`, `/stores/me/content-drafts`가 있다
  - `jobs.e2e-spec.ts`: `it('has a handler for every live job name and none for the retired ones')` → `registered.sort()`가 `JOB_NAMES - RETIRED_JOB_NAMES`와 같고 `RETIRED_JOB_NAMES`는 하나도 등록돼 있지 않다
  - `jobs.e2e-spec.ts` 또는 `bullmq-job-scheduler.spec.ts`: `it('fails a leftover retired job once without retrying')` → `process({ name: 'draft-brand-reminder', data: { payload: { collaborationId: 'c1' } } })`가 `UnrecoverableError`로 거절(Review Focus 2)
  - `collaboration-stage.spec.ts`: `it('allows no transition for a brand contract')` → 모든 단계 쌍에 `canTransition('BRAND_CONTRACT', a, b) === false`; `it('keeps every store offer transition')` → 기존 가게 전이 표 시험 그대로 통과
- [ ] **Step 2: 실패 확인** — `yarn jest src/collaborations/collaboration-stage`, 허락 뒤 `yarn test:e2e -- openapi-retired-paths jobs` → FAIL
- [ ] **Step 3: 구현** — 모듈 삭제 → `yarn tsc --noEmit` 오류가 가리키는 남은 브랜드 심볼을 지운다(가게 심볼이면 멈추고 묻는다). 남은 production 파일이 지운 파일을 import하지 않는지 확인.
- [ ] **Step 4: 통과 확인** — `yarn tsc --noEmit`, `yarn lint` 경고 0, `yarn jest` 전체, 허락 뒤 `yarn test:e2e`·`yarn test:db` 전체 PASS. `grep -rnE "BRAND_CONTRACT|'BRAND'|brand" api/src --include='*.ts' | grep -v spec`의 남은 줄을 progress에 붙이고 각각 "`kind` 접힘 갈래 / `STAGE_LABELS` / `haltJobKeys` 옛 작업 키 / 휴면 production / 남겨야 하는 DB 칸 이름" 중 무엇인지 검토 에이전트가 표시한다.
- [ ] **Step 5: 커밋** — `git rm -r …` + `git add …` → `git commit -m "feat: 브랜드 모듈 넷을 지우고 제작·검토 서버 코드를 휴면으로 둠"`

**완료 기준:** 위 통과 출력과 남은 grep 표, 검토 통과.

### Task 10: 역할 허용 목록, 남은 `BRAND` 시험 행, DB 가드 (설계 M7·M10, 9.2 Task 4의 역할 부분)

설계 9.2는 `PATCH /me/role` 허용 목록을 Task 4에 두었지만, 그때는 브랜드 흐름 e2e(Task 4·9에서 지움)와 여러 e2e가 `setRole('BRAND')`로 HTTP를 거쳐 브랜드 계정을 만든다(`applications:331`, `creator-profile:320`, `featured-posts:188`, `instagram:409`, `proposals:196`, `store-discovery:161`, `uploads:173` 등). 커밋마다 시험 통과를 지키려고 가드와 함께 여기로 옮긴다.

**Files:**
- Modify: `api/src/users/dto/update-role.dto.ts`(`@IsIn(['STORE', 'CREATOR'])`, `@ApiProperty({ enum: UserRole, enumName: 'UserRole' })`는 그대로, 설명에 "BRAND는 받지 않는다"), `api/src/users/users.service.spec.ts`, `api/test/me.e2e-spec.ts`
- Modify(남은 `BRAND` 행): `git grep -nE "'BRAND'|BRAND_CONTRACT|UserRole\.BRAND" api/test api/seed api/scripts`의 남은 곳 — 작성 시점 기준 e2e `setRole` 유니언 타입(`applications:44`, `content-drafts:28`, `creators:24`, `featured-posts:22`, `instagram:68`, `notifications:52`, `offers:101`, `payout-accounts:33`, `principles:24`, `stores:56`, `uploads:25`, `visibility:33`), `deliveries:510-514,684`(STRANGER를 `CREATOR`로), db 시험 `discovery-schema.db-spec.ts:26-27,63`, `chat-contract-schema.db-spec.ts:47,74`, `production-schema.db-spec.ts:12,35,62`, `users.repository.db-spec.ts:27-29`
- Create: `api/prisma/migrations/<ts2>_advertiser_merge_guards/migration.sql`
- Modify: `api/prisma/schema.prisma`(주석만: `User.role` 위 "DB 가드 users_role_not_brand(광고주 통합 M7)", `Collaboration.kind` 위 "DB 가드 collaborations_kind_store_only")
- Modify: `api/test/db/advertiser-merge.db-spec.ts`(가드 시험 + Task 3 시험이 가드 아래에서도 돌게)

**Interfaces:**
- 가드 SQL(설계 6.1.1 4번 그대로):

```sql
-- 광고주 통합 M7: enum에 BRAND·BRAND_CONTRACT가 남는 동안(정리 판까지) 옛 값이 다시 생기지 않게 DB가 막는다.
ALTER TABLE users ADD CONSTRAINT users_role_not_brand CHECK (role IS DISTINCT FROM 'BRAND');
ALTER TABLE collaborations ADD CONSTRAINT collaborations_kind_store_only
  CHECK (kind = 'STORE_OFFER' OR deleted_at IS NOT NULL);
```

- db 시험의 브랜드 행 고치는 법: 브랜드 계정은 `role: null`(브랜드 프로필·캠페인 표에는 역할 제약이 없다), `BRAND_CONTRACT` 협업은 `deletedAt: new Date()`로 넣는다. 그 표의 제약을 보는 시험(`collaborations_brand_campaign_creator_key` 등)은 소프트 삭제 행으로도 그대로 걸린다(부분 인덱스 조건이 `kind`뿐, `20261116003448_discovery_schema/migration.sql:252-255`).
- Task 3 시험이 살아 있는 브랜드 행을 만들어야 하므로 `advertiser-merge.db-spec.ts`에 `withGuardsLifted<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>` 헬퍼를 둔다: 한 트랜잭션에서 두 제약을 `DROP` → `fn` → 단언 → 일부러 던져 되돌린다(DDL도 되돌아간다). `cora_test` 독점 중에만 돈다.

- [ ] **Step 1: 실패하는 시험 작성**
  - `me.e2e-spec.ts`: `it('rejects BRAND as a role')` → `PATCH /me/role {role:'BRAND'}` 400 `VALIDATION_FAILED`, 역할 그대로
  - `me.e2e-spec.ts`: `it('lets a former brand account choose STORE and register a store')` → `role: null` 사용자 + 소프트 삭제된 `brand_profiles` 행 → `PATCH /me/role {STORE}` 200 → 가게 등록(`stores.e2e`의 최소 등록 요청) 201(Review Focus 3)
  - `advertiser-merge.db-spec.ts`: `it('rejects a user with the BRAND role')` → `prisma.user.create({ role: 'BRAND' })` rejects(check violation); `it('rejects a live brand contract collaboration')`; `it('accepts a soft-deleted brand contract collaboration')`; `it('still soft-deletes brand rows when the guards are lifted for the test')`(Task 3의 첫 시험을 `withGuardsLifted` 안으로)
- [ ] **Step 2: 실패 확인** — `yarn jest src/users`, 허락 뒤 `yarn test:e2e -- me`, `yarn test:db -- advertiser-merge` → FAIL
- [ ] **Step 3: 구현 A** — DTO 허용 목록과 e2e·db 시험의 남은 `BRAND` 행(가드 없이도 통과하는 형태로).
- [ ] **Step 4: 통과 확인 A** — `yarn tsc --noEmit`, `yarn jest`, 허락 뒤 `yarn test:e2e`·`yarn test:db` 전체 PASS. `git grep -nE "'BRAND'|BRAND_CONTRACT" api/test api/seed api/scripts`가 소프트 삭제 행·`withGuardsLifted` 안·역할 거절 시험뿐.
- [ ] **Step 5: 커밋 A** — `git commit -m "feat: 역할 바꾸기에서 BRAND를 받지 않고 시험의 브랜드 행을 걷어냄"`
- [ ] **Step 6: 구현 B** — 가드 마이그레이션, `schema.prisma` 주석, 가드 db 시험.
- [ ] **Step 7: 통과 확인 B(허락 뒤)** — `yarn test:db` 전체, `yarn test:e2e` 전체 PASS(가드가 시험 데이터에 걸리지 않음), `migrate diff` 빈 결과.
- [ ] **Step 8: 커밋 B** — `git add api/prisma/migrations/<ts2>_advertiser_merge_guards/migration.sql api/prisma/schema.prisma api/test/db/advertiser-merge.db-spec.ts` → `git commit -m "feat: BRAND 역할과 살아 있는 브랜드 협업을 막는 DB 가드를 더함"`
- [ ] **Step 9: 개발 DB 적용(조율 세션)** — `yarn prisma migrate deploy`. 실패하면(살아 있는 브랜드 행이 남음) 멈추고 `yarn check:advertiser-merge` 출력과 함께 보고.

**완료 기준:** 두 커밋 각각의 통과 출력, 개발 DB 적용 출력, 검토 통과.

### Task 11: OpenAPI 내보내기와 생성 클라이언트, 앱 컴파일, 03 연결 (설계 6.2.3, M17·M18)

**Files:**
- Modify(생성): `api/openapi.json`, `app/packages/cora_api/**`
- Modify: `app/lib/features/interests/data/api_creator_interests_repository.dart`(통합 1 Task 5의 빈 구현을 실제 호출로), 그 시험 `app/test/features/interests/api_creator_interests_repository_test.dart`(새로, 기존 `api_*_repository_test.dart` 형식), 필요하면 `app/lib/main.dart`의 `creatorInterestsRepositoryProvider` 연결(생성 클라이언트의 `ApplicationsApi`·`ProposalsApi`를 넘김)
- Modify(필요할 때만): `app/lib/**`의 컴파일 오류 줄 — **지워진 생성 멤버를 가리키는 줄의 삭제만**. 동작이 바뀌거나 새 코드가 필요하면 멈추고 조율 세션에 묻는다(통합 1의 빠진 곳이다).

**Interfaces:**
- Consumes: Task 4b의 `listMyApplications`(→ 생성 `ApplicationsApi.listMyApplications()`, 모델 `MyApplicationModel`)와 `ProposalRowModel.initiatedBy`(생성 `OfferParty`). 통합 1 Task 5의 포트 `CreatorInterestsRepository.fetchAppliedStores(): Future<List<AppliedStore>>`·`fetchSentProposals(): Future<List<ProposalRow>>`와 실패 타입 `InterestsFailure`는 그대로 쓴다(포트·화면·뷰모델은 고치지 않는다). 생성 클래스·메서드 이름은 Step 3 뒤 `app/packages/cora_api/lib/api/`에서 확인하고 다르면 실제 이름을 쓴다.
- Consumes: Task 4~10의 서버. 사라지는 생성 API 클래스: `BrandsApi`, `CampaignsApi`, `TermsApi`, `ContractsApi`, `GuidesApi`, `DraftsApi`, `CollaborationDraftsApi`, `ProposalInboxApi`(`app/packages/cora_api/lib/api/`의 지금 파일 이름 기준). `CardDetailsApi`는 `getCreatorProfile`만 남는다.

- [ ] **Step 1: 앱 호출 확인** — Task 4 Step 1의 grep을 다시 → 0건.
- [ ] **Step 2: 내보내기** — `cd api && yarn openapi:export` → `api/openapi.json` diff에 사라진 경로(Task 9 목록)와 바뀐 모델(`AppConfig`, `Conversation`, `KeepEntry`, `NextStep`, `UpdateRoleDto` 설명, `CollaborationModel`), 그리고 Task 4b가 더한 `/applications/mine`·`MyApplicationModel`·`ProposalRowModel.initiatedBy`만 있는지 확인.
- [ ] **Step 3: 생성** — 저장소 뿌리에서 `scripts/gen-api.sh`. 도구가 없어 멈추면 소유자에게 알린다.
- [ ] **Step 4: 03 실제 구현** — `ApiCreatorInterestsRepository`: `fetchAppliedStores()` = `listMyApplications()`를 `AppliedStore(storeId, name: storeName, photoUrl, appliedAt)`로, `fetchSentProposals()` = `listProposals`(통합 1 Task 5가 쓰는 탭) 결과 중 `initiatedBy == OfferParty.CREATOR`를 기존 `ProposalRow` 변환(proposals 기능의 API 저장소가 쓰는 변환 함수를 재사용)으로. 오류는 `InterestsFailure`로. 파일 머리의 "서버 목록이 아직 없다" 주석을 지운다. 시험: `test('maps my applications to applied stores')`, `test('keeps only proposals the creator started')`(가짜 API가 `STORE`·`CREATOR` 줄을 하나씩 → 결과 1개), `test('turns an API error into InterestsFailure')`.
- [ ] **Step 5: 앱 확인** — `cd app && flutter analyze` 이슈 0, `flutter test` 전체 PASS. 서버 `cd api && yarn jest`·허락 뒤 `yarn test:e2e` 전체 PASS.
- [ ] **Step 6: 시뮬레이터 확인** — iPhone 15 Pro(A45ED678-1E3E-44DB-A804-C7D5EEE74127)에서 로컬 서버(가짜 어댑터)로: `010-0000-0002`(시드 뒤 역할 없음)로 로그인 → A1 → 광고주 → 가게 입구까지, 크리에이터 계정(`010-0000-0003`)의 08 덱(가게 카드만)·대화 목록·협업 탭, 그리고 03: 가게 하나에 지원하고 F6로 제안 하나를 보낸 뒤 `보낸 관심`·`보낸 제안`에 각각 한 줄씩 보이고 누르면 가게 상세·제안 상세로 가는지. 라이트·다크. 전화번호는 `010-0000-XXXX`만.
- [ ] **Step 7: 커밋** — `git add api/openapi.json app/packages/cora_api app/lib/features/interests/data/api_creator_interests_repository.dart app/test/features/interests/api_creator_interests_repository_test.dart <고친 app/lib 파일>` → `git commit -m "feat: API 클라이언트를 다시 만들고 크리에이터 관심 목록을 서버에 연결함"`(재생성과 03 연결은 생성 클래스가 있어야 컴파일되므로 한 커밋)

**완료 기준:** analyze·test 출력, 서버 시험 출력, 시뮬레이터 확인 기록(스크린샷 경로), 검토 통과.

### Task 12: 문서 (설계 6.4.1·6.4.3·6.4.4)

**Files:**
- Modify: `docs/superpowers/specs/2026-11-11-collaboration-common-model.md`(6.4.1 표 중 통합 1 Task 11이 고치지 않은 줄 전부 — 서버 쪽은 적어도 23-29, 51-73, 79-91, 101, 105-108, 110, 118-124, 151·161, 172-173, 175-180, 186-241, 245-249, 255-256, 265-275, 279-284, 288·293, 327-329, 333, 377·385·392·397, 407, 413, 438)
- Modify: 6.4.3의 설계·계획 중 통합 1이 고치지 않은 것(`tech-stack`, `portfolio-reels-bidding`(+plan), `account-notify-settings`(+`plans/2026-11-11-account-settings.md`), `2026-11-19-meeting-revision`, `payment-escrow-payout`, `2026-11-25-meeting-1123-collab-rules`, `…-discovery-profile`, `…-admin-web`, `integrations-launch`(+plan), `2026-11-12-store-flow-revision`)
- 고치지 않음: `CLAUDE.md`(6.4.4 제안 세 줄을 progress 끝 "조율 세션에 넘길 것"에 적는다)

**Interfaces:**
- 표시 형식(6.4.1): 지우지 않고 `~~취소선~~` + `(2026-11-26, 광고주 통합 M<번호>)`. 공통 모델 머리 `:11-17` 뒤 "2026-11-26 개정 (광고주 통합)" 문단이 없으면 쓴다(설계 6.4.1 첫 문단의 내용, "이 설계가 우선한다"는 문장 없이).
- 이 계획이 정한 것 중 설계와 다른 것도 공통 모델 개정 문단에 한 줄씩 적는다: 작업 이름 `settle-fixed`도 은퇴(M13 범위), `GET /discovery/interests` 끝점째 삭제(E7), `readSnapshot`은 옮기지 않음(6.2.1).

- [ ] **Step 1: 줄 다시 잡기** — 6.4.1 표의 줄 번호는 지금 파일에서 다시 찾는다(`grep -n`). 이미 표시가 있는 줄은 건너뛴다.
- [ ] **Step 2: 고치기** — 위 형식.
- [ ] **Step 3: 확인** — `git grep -nE "브랜드 계약|BRAND_CONTRACT|브랜드" docs/superpowers/specs/2026-11-11-collaboration-common-model.md`의 남은 줄이 모두 취소선 안이거나 "광고주 통합" 표시가 붙었는지 검토 에이전트가 본다.
- [ ] **Step 4: 커밋** — `git add <고친 문서 경로들>` → `git commit -m "docs: 공통 모델과 관련 설계에 광고주 통합 서버 변경을 반영함"`

**완료 기준:** 문서 검토 통과.

---

## 계획을 마칠 때

- progress에 작업별 커밋·시험 출력·검토 결과, Task 1 보고와 소유자 답, Task 2 출력, 두 마이그레이션의 개발 DB 적용 출력을 남긴다.
- 전체 확인: `yarn jest`, `yarn test:e2e`, `yarn test:db`, `yarn check:ledger`, `flutter analyze`, `flutter test` 통과 출력.
- push는 소유자 확인 뒤 한 번. 태그 `before-advertiser-merge` 원격 올리기는 따로 묻는다.
- 조율 세션에 넘길 것: `CLAUDE.md` 제안(설계 6.4.4), 정리 판에 넘길 것(`RETIRED_JOB_NAMES`, `haltJobKeys`의 옛 키, `kind` 서명 정리, 가드 삭제, `CampaignRecommendationsModel` 이름).

## 자체 점검 (계획 작성 때 한 것)

- 설계 대응: 6.1.1 1~5번 → T1·T2·T3·T10 / 6.2.1 → T9 / 6.2.2 표의 줄 → T4(discovery·recommendations·visibility), T5(conversations·safety·keep·wallet·uploads·notifications), T6(collaborations), T7(payments·settlements·app-config·common·config), T8(ops·admin), T9(jobs·나머지), T3(seed), T10(users) / M18·Q1 (가)의 서버 목록(설계 9.2에 없던 것, 통합 1 요청) → T4b, 앱 연결 → T11 / 6.2.3 → T11 / 6.2.4 서버 → T9 / 6.4 → T12 / 6.6 → T8 / 6.7.1 → 각 작업 시험, `advertiser-merge.db-spec`(T3·T10), OpenAPI 경로 시험(T9), `PATCH /me/role`(T10), `GET /config`(T7).
- 설계 9.2와 다른 번호: 9.2 T4(역할·시드) → 시드는 T3, 역할 허용 목록은 T10(이유: Task 10 머리). 9.2 T5~T10 → 이 계획 T4~T9, 가드는 T10 끝(M7 그대로).
