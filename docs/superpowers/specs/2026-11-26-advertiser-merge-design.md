# 광고주 통합 — 가게 사장님·브랜드를 하나의 광고주로, 흐름은 가게 오퍼 하나

- 작성일: 2026-11-26
- 상태: 소유자 결정(2026-11-26) 다섯 가지를 바탕으로 쓴 **[Ruling]** 설계. 결정 1~4는 소유자가 정했고 다시 열지 않는다. 결정 5(가)(나)(다)는 **조율 세션 판단**이고 소유자가 고칠 수 있다. 갈리는 곳은 10장 "소유자 질문"에 모았다.
- 근거: 소유자 결정 원문(2026-11-26), `2026-11-23-meeting-1119-followup-design.md` 3.2~3.8, `2026-11-11-collaboration-common-model.md`(이하 "공통"), 현황 지도(조율 세션 스크래치, 이 문서 2장에서 코드로 다시 확인함)
- 우선 규칙: 공통 모델. 이 설계는 공통 모델을 **직접 고치지 않는다**. 고칠 줄은 6.4.1에 적었고 실행 계획의 문서 작업이 고친다.
- 실행 계획(제안, 9장): `plans/2026-11-26-advertiser-merge-1-app.md` → `plans/2026-11-26-advertiser-merge-2-server.md`. 정리 마이그레이션과 "초안 검토 받기"는 뒤의 별도 계획.

표기: **[코드]** 코드를 직접 읽음(경로:줄) · **[읽음]** 문서에서 읽음 · **[추정]** 읽은 것에서 이끌어냄 · **[확인 필요]** 읽어서 정하지 못함(대개 개발 DB 값) · **[제안]** 새 화면 문구(캔버스에 없음, 나중에 캔버스에 반영) · **(조율 세션 판단)** 소유자 결정 5에서 조율 세션이 정한 것

경로 약어: `S` = `api/prisma/schema.prisma`, `CM` = 공통 모델, `FU` = `2026-11-23-meeting-1119-followup-design.md`

Ruling 형식: `Ruling Mn: <무엇을> — <왜> — <틀리면 비용 / 되돌리는 법>` (이 문서의 Ruling은 M1부터 센다. 다른 문서에서 인용할 때는 "광고주 통합 M<번호>")

---

## 1. 무엇을, 왜

### 1.1 소유자 결정 (2026-11-26, 다시 열지 않음)

1. 가게 사장님(`STORE`)과 브랜드(`BRAND`)를 **광고주 하나로 완전히 합친다.** 소유자: "브랜드는 어차피 소상공인처럼 크리에이터에게 광고하는게 목적이니까, 합치고 인터페이스를 재설계하면 될거같아".
2. 흐름은 **가게 오퍼 흐름 하나**다(소유자 "가"): 판본을 주고받고 한쪽이 수락 → 3일 안 결제 → 방문·촬영 → 링크 제출 → 납품 확인(48시간 자동) → 측정 → 정산. 11/23 회의로 이미 만든 것(합의 납품일, 제안 단계 대화방, "상대가 봤어요")을 포함한다. 브랜드의 매칭·캠페인·조건 버전(협업 안)·계약 단계는 없어진다.
3. **물리적 장소(가게나 팝업)가 있는 광고주만** 받는다. 배송·상품만 있는 광고주, 온라인 전용 브랜드는 범위 밖이다.
4. 만드는 방식은 **안 1**(소유자 "1"): 내부 역할 값 `STORE`, 모델 이름(`Store`), `/store/*` 라우트는 그대로 둔다. 브랜드 쪽을 지운다(브랜드 전용 서버 모듈 brands·campaigns·terms·contracts, 공용 모듈의 브랜드 갈래, 앱 `/brand/*` 라우트와 브랜드 전용 기능, `kind` 분기는 가게 갈래로 접는다). 화면 문구는 **고른 곳만** "사장님" → "광고주"로 바꾸고 새 문구는 `[제안]`. 기존 `BRAND` 계정은 개발 DB의 시험 데이터뿐이라(출시 전) 역할을 비워 광고주 입구로 다시 들어오게 한다. 전부 `ADVERTISER`로 이름을 바꾸는 안(사용자 이익 없는 변경)과 브랜드 코드를 숨기기만 하는 안(죽은 코드 7.6k줄, 두 벌 유지보수)은 버렸다.
5. 조율 세션 판단 (소유자가 고칠 수 있음):
   - (가) 가이드·초안 검토(production 모듈)는 지금 가게 협업에 옮기지 않는다. 뒤의 별도 계획("초안 검토 받기" — 판본의 선택 칸)으로 미룬다. production의 브랜드용 코드는 **지우지 않고 휴면**으로 두어 그 계획이 다시 쓰게 한다 → 6.2.4, Ruling M9.
   - (나) 입찰(B4·B7)의 주체는 교수가 아직 정하지 않았다. 통합이 입찰에 주는 영향만 적고 열어 둔다 → 6.5, Ruling M15.
   - (다) "협업 원칙이 없는 크리에이터는 브랜드에게만 숨김"(CM:327)과 브랜드 전용 탐색 끝점은 항목마다 없앨지 광고주에게 넘길지 정한다 → 5.3, Ruling M11·M12.

### 1.2 왜 이 모양인가

- FU 3.2의 네 단계로 보면 이번 결정은 **단계 3(제안 모델 하나)** 이다. 다만 두 모델을 섞은 새 모델을 짓지 않고 **한쪽(가게 오퍼)을 남기고 다른 쪽(브랜드 계약)을 걷어낸다.** FU 3.2가 예상한 "서버 약 15,000줄·앱 약 35,000줄 재설계"는 없고, 지우는 일과 갈래를 접는 일이 대부분이다.
- 단계 2(역할 값 `ADVERTISER`, 한 계정이 두 프로필)는 **하지 않는다.** 남는 광고주가 가게 하나뿐이라 역할 값이 하나면 충분하고, 그 값이 이미 `STORE`다(결정 4).
- FU 3.6이 단계 2·3 전에 정하라던 것은 결정으로 모두 답이 났다: 한 계정 = 한 역할(그대로), 결제 시점 = 수락 뒤 3일 안(가게), 제작·검토 = 지금은 없음(뒤의 선택 칸, 결정 5(가)), 6번 계획 산출물 = 휴면.

### 1.3 목표

- 크리에이터의 상대는 "광고주" 하나이고, 광고주는 **가게 오퍼 흐름 하나**로 크리에이터에게 제안한다.
- 앱에 브랜드로 들어가는 길이 없다(A1, 라우트, 리다이렉트, 알림 경로, 데모 역할).
- 서버에 브랜드 전용 끝점·작업·분기가 없다. 남는 `kind`·`stage` 분기는 가게 갈래 하나로 접힌다.
- 개발 DB의 `BRAND` 계정은 역할이 비고, 브랜드 데이터는 되살릴 수 있게 소프트 삭제된다.
- 가게 오퍼의 동작·돈 규칙·시험 결과가 바뀌지 않는다.

### 1.4 하지 않는 것 (non-goals)

- 역할 값·모델·라우트 이름 바꾸기(`STORE`→`ADVERTISER`, `Store`→`Advertiser`, `/store/*`→`/advertiser/*`). 결정 4.
- 이번 판에서 Postgres enum 값·테이블·칸을 **지우는 일**. 6.1.3의 정리 마이그레이션으로 미룬다(Ruling M5).
- 가이드·초안 검토를 가게 협업에 여는 일. 결정 5(가).
- 입찰 실행. 결정 5(나).
- 온라인 전용 광고주·배송형 협찬. 결정 3.
- 크리에이터 협업 원칙 화면(희망 제작비 구간·제품 체험 기간·얼굴·대본 질문)의 문항 정리. 데이터는 그대로 두고 쓰지 않는 칸이 남을 뿐이다(10장 Q3).
- 캔버스 갱신. 새 문구는 `[제안]`으로 두고 캔버스 반영은 소유자가 한다.

### 1.5 실패로 보는 것 (anti-goals)

- **가게 오퍼 흐름이 깨지는 것**: 오퍼·역제안·지원, 판본(10개·7일), 수락 → 결제 3일, 링크 제출, 납품 확인 48시간, 측정 7일, F4 자료 확인, 미제출 환급, 결제 뒤 취소, 신고 멈춤과 운영 재개. 이 흐름의 시험(단위·db·e2e)은 지우지 않고 그대로 통과해야 한다(6.7).
- **11/23 회의로 만든 동작을 잃는 것**: 합의 납품일(`offer_versions.delivery_due_date`), 납품 확인(`delivery_confirmations`, `resolve-delivery`), 제안 단계 대화방(`conversations.offer_id`, `OFFER_ENDED`), "상대가 봤어요"(`offers.seen_version`), 예약 안내. CM 24·25장 그대로.
- **가게 오퍼의 돈 규칙을 건드리는 것**: 수수료율 `FEE_RATE_STORE_OFFER`, 결제 금액 계산, 장부 분개, `PAYMENT_DUE_DAYS`, `SUBMIT_DUE_DAYS`, 측정 기간, 정산·환불 계산. 갈래를 접을 때 가게 갈래의 코드 줄은 바꾸지 않고 브랜드 갈래만 지운다.
- 개발 DB의 데이터를 되돌릴 수 없게 지우는 것(하드 삭제). 이번 판은 소프트 삭제와 역할 비우기만 한다.
- 관리자 웹 계획(진행 중)과 같은 파일을 동시에 고치는 것.
- 다른 세션의 미커밋 변경(`app/lib/features/discovery/presentation/pages/campaign_detail_page.dart`, `app/test/features/production/draft_upload_view_model_test.dart` — 작성 시점 git status)을 덮어쓰거나 지우는 것.

---

## 2. 제약

| 제약 | 근거 | 이 설계에서 뜻하는 것 |
|---|---|---|
| `prisma migrate dev` 금지. SQL은 손으로 쓰거나 `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script`로 만든 뒤 고친다. 적용은 조율 세션이 `prisma migrate deploy`로만 | [읽음] `plans/2026-11-25-meeting-1123-collab-rules-1.md:17`, `plans/2026-11-25-meeting-1123-admin-web.md:17,34` | 이번 마이그레이션은 **데이터 갱신 + 추가 제약(가드)** 뿐이다. 스키마에서 지우는 줄이 없으므로 `migrate diff`는 빈 결과여야 한다 |
| 추가 먼저(additive-first) | 같은 문서들의 "모두 additive" 관행 | enum 값·테이블·칸 삭제는 정리 판(6.1.3)으로 |
| 새 테이블은 RLS 켜고 정책 없음 | `CLAUDE.md` | 이번 판에는 새 테이블이 없다 |
| 직접 SQL에 `public.` 금지 | `CLAUDE.md` (`cora_test` 스키마에서도 돈다) | 데이터 갱신 SQL도 스키마 이름 없이 쓴다 |
| 개발 DB 공유, 로컬 Supabase 없음, 시험은 `cora_test` | `CLAUDE.md` | 데이터 갱신은 `public`에서만 의미가 있고 `cora_test`·운영(출시 전, 빈 DB)에서는 0행이다. 멱등으로 쓴다 |
| 외부 연동은 포트 뒤, `Fake*`로 시작. 시각은 `Clock` | `CLAUDE.md` | 새 포트 없음. 지우는 코드의 포트 사용(`OperatorAlertPort` 등)은 가게 갈래가 계속 쓴다 |
| 한국어 주석, "왜"를 적음. 시험 이름은 영어 문장 | `CLAUDE.md` | — |
| 화면 문구: 기존 화면은 기획 캔버스와 **똑같이**(라이트·다크 포함), 새 문구는 `[제안]` | `CLAUDE.md`, 소유자 메모 "design matches artifact exactly" | "사장님" → "광고주"는 결정 4가 허락한 **고른 곳만**(6.3.4). 나머지 기존 화면은 손대지 않는다 |
| 화면 확인은 iPhone 15 Pro(A45ED678) 시뮬레이터 한 대, 전화번호는 `010-0000-XXXX`만 | 소유자 메모 | 앱 계획의 수동 확인 |
| 비밀값 파일을 읽지 않음 | `CLAUDE.md` | `FEE_RATE_BRAND_CONTRACT`는 `api/.env.example:84`에서만 본다 [코드] |
| 계획 하나 = 세션 하나, 작업마다 구현 1 + 검토 1, 작업마다 커밋(테스트 통과), push는 계획 끝에 확인받고 | `CLAUDE.md` | 9장 |

---

## 3. 접근 — 세 안

| | 안 | 하는 것 | 얻는 것 | 잃는 것 |
|---|---|---|---|---|
| **1 (채택)** | 이름은 두고 브랜드를 걷어낸다 | `STORE`·`Store`·`/store/*` 유지. 브랜드 모듈·라우트·기능·분기 삭제. 고른 문구만 "광고주" | 바뀌는 줄이 대부분 **삭제**라 검토가 쉽고 가게 쪽 코드·시험이 거의 그대로다. 생성 클라이언트·라우트 이름·알림 경로·DB enum 이름이 안 바뀐다 | 코드 속 이름(`Store`, `storeId`, "사장님" 주석)과 화면 말("광고주")이 어긋난다. 새로 오는 사람에게 "store = 광고주"를 한 줄 설명해야 한다 |
| 2 | 전부 `ADVERTISER`로 다시 이름 짓기 | 1 + enum·모델·라우트·DTO·클라이언트 이름 변경 | 코드와 화면 말이 같다 | 서버 수십 파일·라우트 28개·알림 경로·생성 클라이언트·시험 대부분을 고치는데 사용자에게 보이는 이익이 없다. 데이터 이전(enum 값 이름 바꾸기)과 개발 DB 공유 문제가 크다. **소유자가 버림** |
| 3 | 브랜드를 숨기기만 | A1에서 브랜드 입구만 막고(지금 상태, 커밋 64661b8) 코드는 둔다 | 되돌리기 가장 쉽다 | 브랜드 전용 서버 7.6k줄 + 앱 16k줄이 죽은 채로 남고, 가게 쪽을 고칠 때마다 `kind` 분기 두 벌을 같이 유지해야 한다. "완전히 합친다"(결정 1)를 채우지 못한다. **소유자가 버림** |

- Ruling M1: **안 1 — `STORE`/`Store`/`/store/*` 이름을 그대로 두고 브랜드를 걷어낸다** — 소유자 결정 4. 지우는 일은 되돌리기 쉽고(git) 이름 바꾸기는 모든 층을 건드린다 — 틀리면(이름도 바꾸자고 하면) 이 설계를 마친 뒤 이름 바꾸기만 하는 계획 하나를 따로 쓴다. 이 설계의 결과물은 그대로 쓰인다.

---

## 4. 현행 — 코드로 다시 확인한 것

현황 지도(조율 세션 스크래치)의 인용을 코드에서 다시 확인했다. 틀린 곳은 "고침"에 적었다.

### 4.1 데이터

| 항목 | 현행 | 근거 |
|---|---|---|
| 역할 | `UserRole { STORE, BRAND, CREATOR }`, `User.role` nullable 단일 값 | [코드] `S:12-18`, `S:23` |
| 역할 바꾸기 | `PATCH /me/role`이 `UserRole` 전체를 받는다(`@IsEnum(UserRole)`) | [코드] `api/src/users/dto/update-role.dto.ts`, `api/src/users/users.controller.ts:22` |
| 협업 종류 | `CollaborationKind { STORE_OFFER, BRAND_CONTRACT }` | [코드] `S:481-486` |
| 단계 | 한 enum에 두 상태기계: 가게 6값(`AWAITING_PAYMENT`~`CANCELLED`), 브랜드 10값(`INQUIRY`~`DROPPED`), 공용 `HALTED` | [코드] `S:489-510` |
| 협업의 브랜드 칸 | `campaignId`, `creatorNote`, `dropReason`, `droppedById`, `contractedAt`, `extraRevisionsAllowed`; 관계 `match`, `termsVersions`, `contracts`, `productionGuide`, `draftVersions`, `draftPieces` | [코드] `S:567-641` |
| 브랜드 전용 표 | `brand_profiles`(`S:1329`), `campaigns`(`S:1348`), `matches`(`S:1408`), `terms_versions`(`S:1449`), `contracts`(`S:1647`) | [코드] |
| 제작·검토 표 | `production_guides`, `draft_versions`, `draft_pieces`, `draft_files`, `draft_comments`, `draft_approvals` | [코드] `S:1746-1867` |
| 브랜드 전용 enum | `FeeBand`·`ProductTrialDays`(크리에이터 원칙에도 씀), `CampaignStatus`, `NotRequired`, `RevisionScope`, `BrandUsageRights`, `ContractStatus`, `DraftStatus`·`DraftPieceKind`·`CommentPositionKind`, `DropReason` | [코드] `S:1222-1308`, `S:1517-1536`, `S:1674-1698` |
| 공용 표의 브랜드 값 | `SwipeTargetKind.CAMPAIGN`, `SwipeDecision.campaignId`·`proposed*` 4칸, `RecommendationScope.BRAND`, `DailyRecommendation.campaignId`, `ConversationStatus.REQUESTED/DECLINED`(메시지 요청), `NotificationKind` 브랜드 값 14개(`MUTUAL_INTEREST`~`DRAFT_BRAND_REMINDER`, `MESSAGE_REQUEST*`) | [코드] `S:1266-1290`, `S:1379-1447`, `S:1482-1489`, `S:1112-1158` |
| SQL 제약 | `collaborations_brand_campaign_creator_key`(부분 유니크, `WHERE kind = 'BRAND_CONTRACT'`), `campaigns_active_brand_key` | [코드] `api/prisma/migrations/20261116003448_discovery_schema/migration.sql:247-255` |
| 크리에이터 원칙 | `CreatorPrinciples` 주석 "없으면 브랜드에게 보이지 않는다". `blockedIndustries`·`fields`는 가게 필터도 씀 | [코드] `S:1310-1327` |
| 개발 계정 | `010-0000-0002`가 `BRAND`로 시드된다 | [코드] `api/seed/lib/dev-accounts.ts:13` |
| 개발 DB의 브랜드 시험 데이터 | 4번 계획이 계정 `010-0000-0900`~`0955`, 브랜드·캠페인·협업·판본 여럿을 남겼다("지우지 않음") | [읽음] `.superpowers/sdd/2026-11-11-brand-discovery-matching/progress.md` 끝부분. 행 수 [확인 필요] |

### 4.2 서버

| 항목 | 현행 | 근거 |
|---|---|---|
| 브랜드 전용 모듈 | `brands`(6파일, 251줄), `campaigns`(10파일, 795줄), `terms`(23파일, 2,661줄), `contracts`(12파일, 1,771줄), `production`(32파일, 6,556줄). 줄 수는 spec 포함 `wc -l` | [코드] `api/src/{brands,campaigns,terms,contracts,production}` |
| 공용 모듈이 브랜드 모듈을 import | `collaborations`, `conversations`, `discovery`, `keep`, `recommendations`, `settlements`(`contracts/contract-snapshot`의 `readSnapshot`), `ops`(`production/drafts/drafts.service`) | [코드] grep `from '../(brands|campaigns|terms|contracts|production)/'` |
| production이 기대는 곳 | `drafts.service.ts`·`guides.service.ts`가 `BrandsService`, `CampaignsService`, `ContractsService`, `TermsVersionModel`을 쓴다 | [코드] `api/src/production/drafts/drafts.service.ts:8,14,22`; `guides/guides.service.ts:3-4,8,16,213,276,295` |
| production의 순수 부분 | `production-rules.ts`(prisma enum·`common`만), `guides/guide-view.ts`, `drafts/draft-paths.ts`, 두 repository, `jobs/draft-job-payload.ts` | [코드] 각 파일 import |
| 단계 규칙 | `STORE_NEXT`·`BRAND_NEXT`, `preContractStages`, `BRAND_BEFORE_LINK_STAGES` | [코드] `api/src/collaborations/collaboration-stage.ts:38-72` |
| 브랜드 60일 멈춤 | `BrandHaltService`(`brand-halt-check` 작업) | [코드] `api/src/collaborations/brand-halt.service.ts:12-40`, 등록 `collaborations-api.module.ts:86` |
| 수수료 | `FEE_RATE_STORE_OFFER`·`FEE_RATE_BID`·`FEE_RATE_BRAND_CONTRACT`, 기본 10 | [코드] `api/src/config/env.ts:38-40,261-275`; `payments.service.ts:362-364,832,857`; `app-config.service.ts:40-42,61` |
| 고정 현금 상한 | `maxByCommissioner: { STORE: 1000000, BRAND: 10000000 }`, `GET /config`가 `brand`로 내려 줌 | [코드] `api/src/common/collaboration-policy.ts:13`; `app-config.service.ts:23` |
| 결제의 브랜드 갈래 | 견적·읽기·승인·거절에 역할/`kind` 분기 | [코드] `payments.service.ts:115,436,532,872` |
| 정산의 브랜드 갈래 | 측정 시작 단계, 제출 가능 단계, 정산 끝내기, 납품 확인 범위 | [코드] `settlements/measurement.ts:15`; `submissions.service.ts:36-38`; `settlement-finish.service.ts:65`; `delivery-rules.ts:22` |
| 가시성 | `viewer.kind === 'BRAND' && principles === null`이면 숨김 | [코드] `api/src/visibility/visibility.service.ts:50` |
| 탐색 결정 | `PUT /discovery/decisions`가 역할로 `brandDecide`/`creatorDecide`/`storeDecide` | [코드] `api/src/discovery/discovery.service.ts:112-115,150-161` |
| 메시지 요청 | `REQUESTED` 방은 크리에이터의 "조건부터 질문하기"(브랜드)에서만 생긴다 | [코드] `discovery.service.ts:514-545`; `conversations.service.ts:148-160,386-392,511` |
| 비교 | `GET /discovery/compare`는 `BRAND`만 | [코드] `api/src/discovery/compare.service.ts:35` |
| 초안 파일 정리 예약 | 협업이 끝날 때 `BRAND_CONTRACT`만 `draft-file-cleanup`을 건다 | [코드] `api/src/keep/collaboration-endings.service.ts:71-84` |
| 작업 이름 | `JOB_NAMES`에 `brand-halt-check`, `draft-due-reminder`, `draft-brand-reminder`, `draft-file-cleanup` | [코드] `api/src/jobs/job-names.ts` |
| 처리기 없는 작업 | 등록된 처리기가 없으면 다시 시도하지 않고 실패로 끝난다 | [코드] `api/src/jobs/job-scheduler.spec.ts:141,551` |
| 역할/`kind` 토큰이 있는 서버 파일 | spec 제외 52개(브랜드 모듈 포함) | [코드] grep `BRAND_CONTRACT|'BRAND'|UserRole.BRAND` |

### 4.3 앱

| 항목 | 현행 | 근거 |
|---|---|---|
| 역할 enum | 앱 도메인 `UserRole { store, brand, creator }` | [코드] `app/lib/features/onboarding/domain/user_role.dart` |
| 서버 값 옮기기 | `'BRAND' => UserRole.brand`, `UserRole.brand => api.UserRole.BRAND` | [코드] `app/lib/features/onboarding/data/api_me_repository.dart:69,79` |
| 역할 입구 | `defaultRoleEntryResolver`, `roleHomePath`, `roleOwningPath`에 `brand` | [코드] `app/lib/core/navigation/role_entry.dart:25-50` |
| 리다이렉트의 브랜드 갈래 | `brandCollaborations` → `brandCampaignNew` | [코드] `app/lib/core/navigation/app_router.dart:962-965` |
| `/brand/*` 라우트 | 페이지 라우트 12개(`app_router.dart:165-350` 안), 경로 상수 `app_routes.dart:25,119-157,277-293,388-391` | [코드] |
| 브랜드·크리에이터가 함께 쓰는 협업 라우트 | `/collaborations/:id/{terms,agreement,terms/propose,contract,progress,guide,drafts,drafts/:draftId,drafts/upload}`, `/drafts/:draftId` | [코드] `app_routes.dart:173-259` |
| 크리에이터의 브랜드 화면 | `/creator/campaigns/:id`(캠페인 상세), `/creator/received-proposals/:campaignId`(받은 제안·조건부터 질문), `/creator/interests`(03, 캠페인만) | [코드] `app_routes.dart:208-212,327-331,160-171`; 03 탭은 캠페인 결정만 읽음 `api/src/discovery/interests.service.ts:113-117` |
| 브랜드 전용 기능 | `brand_onboarding`(1,987줄), `negotiation`(6,652), `received_proposals`(1,477), `discovery`의 브랜드 페이지, `production`(7,422) | [코드] `wc -l` |
| `negotiation`의 공용 조각 | `presentation/widgets/canvas_text.dart`(16곳: keep·retrospective·production), `domain/negotiation_repository.dart`(chat·proposals 7곳), `presentation/terms_text.dart`(offers·offer_terms·interests 5곳), `domain/brand_usage_rights.dart`(offer_terms·interests 5곳) | [코드] grep import |
| 크리에이터 협업 탭 | A6 "진행 중" 탭에 가게 줄과 브랜드 줄(`brandRowSubtitle`) | [코드] `app/lib/features/offers/presentation/pages/received_offers_page.dart:20-21,605-627` |
| 대화 목록 | 브랜드 하단 메뉴 갈래 | [코드] `app/lib/features/chat/presentation/pages/conversation_list_page.dart:11,177` |
| 알림 경로 | `UserRole.brand => collaborationProgress` | [코드] `app/lib/features/notifications/presentation/notification_routes.dart:47` |
| 서버 설정 | `brandMax`, `brandContract` | [코드] `app/lib/features/server_config/data/api_server_config_repository.dart:45,62` |
| 데모 | `DemoRole.brand` | [코드] `app/lib/features/demo/demo_role.dart:10,64-111` |
| A1 (커밋 64661b8) | 카드 광고주·크리에이터. 광고주 → `STORE`. 기존 `BRAND`는 광고주 카드에 놓이고 저장해도 역할을 바꾸지 않음. 광고주 카드 문구 `일을 맡기는 쪽` / `가게와 브랜드를 알리고 싶어요` / `식당, 미용실, 공방부터 쇼핑몰, 브랜드 담당자까지` / `가게 링크로 시작하기` | [코드] `role_select_view_model.dart:80-108`; `role_select_page.dart:98-101` |
| 생성 클라이언트 | `app/packages/cora_api`(OpenAPI Generator 7.26.0), 만들기는 `scripts/gen-api.sh`, 서버 내보내기 `yarn openapi:export` | [코드] `app/packages/cora_api/README.md:2-7`; `api/package.json:29` |

### 4.4 지도에서 고친 것

- 지도는 production을 "사실상 브랜드 쪽 [추정]"이라 했다. **확정**이다: 서비스 두 개가 brands·campaigns·contracts·terms에 기대고(4.2), 앱 쪽 페이지·위젯도 `negotiation`에 기댄다(4.3).
- 지도의 모듈 줄 수(brands 251, campaigns 770, terms 1,860, contracts 1,277, production 3,446)는 spec을 뺀 값으로 보인다 [추정]. spec 포함 값은 4.2.
- 지도에 없던 것: 크리에이터 하단 메뉴의 **"관심"(03) 탭은 캠페인만 담는다** → 통합 뒤 빈 탭이 된다(10장 Q1). `negotiation`의 공용 조각 넷은 지우기 전에 옮겨야 한다(6.3.2). 메시지 요청(11번 화면)·비교(브랜드 비교 화면)·초안 파일 정리 예약도 브랜드 전용이다.

---

## 5. 합친 뒤의 모양

### 5.1 역할과 입구

| | 합친 뒤 |
|---|---|
| 역할 값 | `STORE`(화면 이름 "광고주"), `CREATOR`. `BRAND`는 DB enum에 남지만(Ruling M5) 받지도 만들지도 않는다 |
| A1 | 카드 둘(광고주·크리에이터) 그대로. 광고주 → `STORE` 저장 → 가게 입구(`storeEntryPath`: N1 네이버에서 찾기 / A2 링크 / F7 직접 입력) |
| 기존 `BRAND` 계정 | 역할이 비어(`NULL`) 다음 로그인에 A1이 열린다. 광고주를 고르면 새 가게를 등록한다(브랜드 프로필은 옮기지 않는다) |
| 팝업 | 가게와 같은 등록 길(주로 F7 직접 입력). 새 칸 없음(10장 Q2) |

### 5.2 흐름 하나

```text
광고주 오퍼(A5·F1→F2) / 크리에이터 지원 / 크리에이터 "내 방식으로 제안"(F6)
  → 판본 주고받기(제안함 F3, 판본 10개, 판본마다 7일, 합의 납품일, "상대가 봤어요", 제안 단계 대화방)
  → 최신 판본을 쓰지 않은 쪽이 수락 → 협업 AWAITING_PAYMENT
  → 3일 안 결제(A8) → FUNDED (제공 혜택만이면 결제 없이 FUNDED)
  → 방문·촬영 → 링크 제출 → COUNTING + 납품 확인 대기(48시간 자동)
  → 측정 7일 → F4 자료 확인(조회수 수당) → SETTLED
  (합의 납품일까지 링크 없음 → REFUNDED / 취소 → CANCELLED / 신고·이의 → HALTED → 운영 명령)
```

공통 1·2·7·9·24·25장의 가게 오퍼 규칙이 **그대로** 유일한 규칙이 된다. 브랜드 계약의 단계 그림(CM:51-73), 결제·조건 변경(CM:118-124), 60일 멈춤(CM:108), 버전 1을 서버가 만드는 규칙(CM:204-210)은 쓰지 않는다.

### 5.3 탐색·노출 — 항목별 판단 (조율 세션 판단, 결정 5(다))

| # | 항목 | 지금 | 합친 뒤 | 이유 |
|---|---|---|---|---|
| V1 | 협업 원칙 없는 크리에이터는 브랜드에게만 숨김 (CM:327) | `visibility.service.ts:50` | **없어진다.** 광고주에게 보인다(지금 가게 규칙) | 남는 광고주가 가게이고, 가게 찾기·지원자·추천·공개 프로필 시험이 "원칙 없어도 보임"에 기대고 있다. 숨기면 가게가 보던 후보가 줄어든다(1.5 실패) |
| V2 | 포트폴리오가 빈 크리에이터는 릴스·입찰 카드에 없음 (CM:328) | 7번 계획 | **넘어간다**(브랜드 전용이 아님) | 광고주 찾기의 릴스(7번)에 그대로 적용 |
| V3 | 캠페인 없는 브랜드의 릴스 좋아요·"캠페인을 먼저 만들어 주세요" (CM:329) | 7번 계획 | 없어진다 | 캠페인이 없다 |
| V4 | 피하는 업종 필터 (CM 3장) | 공용 | 넘어간다 | 가게도 쓴다 |
| V5 | 지역 정렬 (CM 4장) | 가게 | 그대로 | — |
| V6 | 추천에서 빼는 상대 (CM 5장) | 캠페인 기준 줄 둘 | "이번 캠페인에서 넘긴 상대", "같은 캠페인에서 무산된 상대" 줄은 없어지고 "내가 넘긴 상대"(가게 규칙, CM:172의 2026-11-19 문장)만 | 캠페인이 없다 |
| E1 | `GET /recommendations/creators` (브랜드 하루 추천) | `recommendations.controller.ts:18` | 없어진다 | 광고주는 `GET /recommendations/store-creators`(:30)를 쓴다 |
| E2 | `GET /recommendations/campaigns` (크리에이터 08) | 캠페인 카드 + 가게 카드 | **남는다**(이름 그대로, 안 1). 가게 카드(둘씩)만 | 크리에이터 08의 유일한 덱. 이름 변경은 생성 클라이언트를 흔든다 |
| E3 | `GET /campaigns/:id/detail` | `card-details.controller.ts:17` | 없어진다 | — |
| E4 | `GET /creators/:id/card` (브랜드 B5 임시 상세) | `card-details.controller.ts:31` | 없어진다 | 광고주 B5는 `GET /creators/:id/profile`(:45, 가게용, CM:321)이 이미 있다 |
| E5 | `GET /creators/:id/profile` | 가게만 | 그대로(광고주 B5) | — |
| E6 | `PUT /discovery/decisions` | 세 역할 갈래 | 광고주(→크리에이터 하트·저장·넘김)와 크리에이터(→가게 넘김) 갈래만. `CAMPAIGN` 대상은 400 | — |
| E7 | `GET /discovery/interests` | 브랜드·크리에이터 | 브랜드 갈래 없어짐. 크리에이터 갈래는 10장 Q1 | 광고주는 `GET /discovery/store-interests` |
| E8 | `GET /discovery/received-proposals`, `POST …/:campaignId/inquiry` | 크리에이터 | 없어진다 | 브랜드 제안·조건부터 질문하기 |
| E9 | `GET /discovery/compare` | 브랜드 | 없어진다 | 광고주 비교는 저장함의 월드컵(store_interests)이 한다 |
| E10 | `GET /terms/proposal-inbox` | F3의 브랜드 줄 | 없어진다 | F3 가게 줄은 offers 모듈이 낸다 [추정: `api/src/offers/proposals.controller.ts`] |
| E11 | `PUT /discovery/store-passes/:storeId`, `GET /stores`, `/browse`, `GET /recommendations/preview` | 가게·크리에이터 | 그대로 | — |

- Ruling M11: **V1 — "원칙 없는 크리에이터는 브랜드에게만 숨김"을 없애고 광고주에게 보인다** — 남는 광고주의 지금 규칙이 "보인다"이고 가게 쪽 시험이 그것에 기댄다 — 틀리면(광고주에게도 숨기자) `filterCreators`의 조건 한 줄을 `viewer.kind === 'STORE'`로 바꾸고 가게 찾기·지원자 시험의 기대값을 고친다.
- Ruling M12: **E1·E3·E4·E8·E9·E10과 브랜드 갈래는 지우고, E2는 이름 그대로 가게 카드만 낸다** — 결정 2(흐름 하나)와 결정 4(이름 유지) — 틀리면 지운 끝점은 git에서 되살린다(정리 판 전이면 DB도 그대로다).

---

## 6. 재고 목록

### 6.1 DB

#### 6.1.1 이번 판(통합 2 계획)의 마이그레이션 — 데이터 갱신 + 가드, 스키마 삭제 없음

폴더 이름 예: `<ts>_advertiser_merge_retire_brand` (시각은 만들기 직전 `ls`로 확인, 커밋 순서와 같게).

순서:

1. **사전 점검 (마이그레이션 전, 읽기만, 통합 2 Task 1).** 개발 DB(`public`)에서 센다 [확인 필요]: `users.role = 'BRAND'` 수, `collaborations.kind = 'BRAND_CONTRACT'`의 단계별 수, 그중 돈이 보관 중인 것(`CONTRACTED`·`GUIDED`·`REVIEWING`·`APPROVED`·`PUBLISHED`, 그리고 `stage_before_halt`가 그 값인 `HALTED`), 기다리는 지급(`payouts`)·환급, Redis에 남은 `brand-halt-check`·`draft-*` 작업. 결과를 소유자에게 보고한다.
2. **보관 중인 브랜드 협업 끝내기 (코드를 지우기 전).** 돈이 보관된 브랜드 협업이 있으면 **브랜드 갈래 코드가 아직 있을 때** 기존 운영 명령(`force-refund`, 브랜드 갈래 `ops.service.ts:1422-1425`)으로 끝낸다. 가짜 결제라 실제 돈은 없지만 장부 불변식(`scripts/check-ledger.ts`)을 지키기 위해서다. 공유 개발 DB에 쓰는 일이라 **소유자 확인 뒤** 조율 세션이 한다. 0건이면 건너뛴다.
3. **데이터 갱신 SQL (멱등, 소프트 삭제).** 같은 트랜잭션에서:
   - `UPDATE users SET role = NULL WHERE role = 'BRAND'` — 결정 4.
   - `collaborations`(`kind = 'BRAND_CONTRACT'`), 그 협업의 `conversations`, `matches`, `terms_versions`, `contracts`; `campaigns`(+ `status = 'CLOSED'`), `brand_profiles`; `swipe_decisions`(`target_kind = 'CAMPAIGN'` 또는 행위자가 옛 브랜드 계정), `daily_recommendations`(`scope = 'BRAND'`): `deleted_at = now()` (이미 값이 있으면 그대로). `keep_entries`는 `deleted_at` 칸이 없어(`api/prisma/schema.prisma:1889-1913`) 갱신하지 않는다 — 보관함 목록이 이미 협업의 `deletedAt: null`로 거른다(`api/src/keep/keep.repository.ts:202`). (조율 세션 판단, 빌더 검토 반영)
   - `notifications`, `retrospectives`, `draft_*`, `production_guides`는 건드리지 않는다. 알림은 앱이 갈 곳을 못 찾으면 누르기만 안 되고(6.3.3), 나머지는 협업이 소프트 삭제되면 읽는 길이 없다 [추정: 읽는 쿼리가 협업에서 시작함. 통합 2 Task 2가 확인].
   - 장부·결제·지급·환급·감사 기록은 건드리지 않는다(법정 보관, CM 20장과 같은 원칙).
4. **가드 (추가 제약).**
   - `ALTER TABLE users ADD CONSTRAINT users_role_not_brand CHECK (role IS DISTINCT FROM 'BRAND')` — 3번 뒤라 바로 `VALID`.
   - `ALTER TABLE collaborations ADD CONSTRAINT collaborations_kind_store_only CHECK (kind = 'STORE_OFFER' OR deleted_at IS NOT NULL)` — 옛 브랜드 행은 소프트 삭제돼 통과한다.
   - 왜: 이번 판은 enum에 `BRAND`·`BRAND_CONTRACT`가 남으므로, 지운 코드가 다시 들어오거나 시드·스크립트가 옛 값을 쓰면 DB가 막는다. 정리 판에서 enum 값을 지울 때 함께 없앤다.
5. 적용: 조율 세션이 `prisma migrate deploy`. `cora_test`에도 적용되고(0행 갱신) 가드가 시험 데이터에 걸리는지 `test:db`로 확인한다. `schema.prisma`는 바꾸지 않는다(가드는 Prisma로 적을 수 없는 CHECK, 주석으로만 남긴다).

- Ruling M4: **기존 `BRAND` 데이터는 지우지 않고 소프트 삭제하고, 역할만 `NULL`로 비운다** — 결정 4가 "역할을 비워 광고주 입구로"라 했고, 하드 삭제는 장부·결제와 외래 키(RESTRICT)로 얽혀 되돌릴 수 없다. `deleted_at`은 `keep_entries`를 뺀 대상 표에 이미 있다 — 틀리면(되살리자) `deleted_at`을 되돌리고 `brand_profiles.user_id`로 역할을 다시 채우는 SQL 한 번. 대가: 정리 판 전까지 행이 남는다.
- Ruling M6: **데이터 갱신을 일회용 스크립트가 아니라 마이그레이션으로 한다** — 개발·`cora_test`·운영(출시 전)이 같은 상태가 되고, 적용 순서를 조율 세션의 `migrate deploy` 하나로 관리한다. 멱등이라 다시 돌아도 같다 — 틀리면(데이터 마이그레이션을 피하자) 같은 SQL을 `scripts/`의 개발 전용 스크립트(`check-ledger.ts`처럼 대상 DB 검사)로 옮긴다. 가드는 마이그레이션에 남는다.
- Ruling M7: **DB 가드 둘(`users_role_not_brand`, `collaborations_kind_store_only`)을 더한다** — enum 값을 이번에 지우지 않으므로 "다시 생기지 않음"을 DB가 지킨다 — 틀리면 `DROP CONSTRAINT` 두 줄. **가드는 데이터 갱신과 다른 마이그레이션으로 나눠, 서버 계획에서 브랜드 행을 직접 만드는 e2e 17개 파일을 고친 뒤(9.2 Task 10 뒤)에 넣는다** — 먼저 넣으면 Task 4~9 커밋의 시험이 깨져 "커밋마다 시험 통과" 규칙과 부딪힌다(조율 세션 판단, 빌더 검토 반영).

#### 6.1.2 이번 판에서 남기는 것 (정리 판까지)

| 대상 | 이번 판 | 왜 |
|---|---|---|
| `user_role.BRAND` | 남김(가드로 막음) | Postgres는 `ALTER TYPE … DROP VALUE`가 없다. 값을 빼려면 새 타입 만들기 → 칸을 `USING` 캐스트로 옮기기 → 옛 타입 지우기 → 이름 바꾸기이고, 그 enum을 쓰는 모든 칸·기본값·인덱스를 함께 다시 만든다. 공유 개발 DB에서 다른 세션의 Prisma 클라이언트가 옛 enum을 들고 있는 동안 위험하다 |
| `collaboration_kind.BRAND_CONTRACT`, `Collaboration.kind` 칸 | 남김. 새 협업은 모두 `STORE_OFFER` | 같은 이유. 칸을 지우면 관리자 웹(`admin/dto/collaboration-row.model.ts:7`)·운영 `show`(`ops-format.ts:34`)·생성 클라이언트가 바뀐다. 정리 판에서 칸을 남길지(입찰이 종류를 다시 쓸 수 있다) 정한다 |
| `collaboration_stage`의 브랜드 10값 | 남김(쓰지 않음) | 위 이유 + "초안 검토 받기" 계획이 `REVIEWING`·`APPROVED` 같은 값을 다시 쓸지 아직 모른다. `Record<CollaborationStage, …>` 표(관리자 `STAGE_LABELS` `admin-read.service.ts:50`, 앱 단계 문구)가 그대로 컴파일된다 |
| `swipe_target_kind.CAMPAIGN`, `recommendation_scope.BRAND`, `SwipeDecision.campaignId`·`proposed*`, `DailyRecommendation.campaignId` | 남김(쓰지 않음, 행은 소프트 삭제) | 부분 유니크 인덱스(`swipe_decisions_no_campaign_key` 등)가 `campaign_id`에 걸려 있어 정리 판에서 함께 다시 만든다 |
| `brand_profiles`, `campaigns`, `matches`, `terms_versions`, `contracts` 표 | 남김(행 소프트 삭제) | 외래 키 순서대로 한 번에 지우는 것은 정리 판 |
| 협업의 브랜드 칸(`campaign_id`, `creator_note`, `drop_reason`, `dropped_by_id`, `contracted_at`, `extra_revisions_allowed`) | 남김 | 같은 이유 |
| 제작·검토 표 6개와 enum, 버킷 `drafts` | 남김(휴면, 6.2.4) | "초안 검토 받기" 계획이 다시 쓴다. 정리 판이 아니라 **그 계획이** 남길지 지울지 정한다 |
| `NotificationKind`의 브랜드 값 | 남김 | 알림 목록 표(`notification-catalog.ts`)가 enum 전체를 키로 쓴다 [추정]. 지난 알림 행이 이 값을 가진다 |
| `ConversationStatus.REQUESTED/DECLINED` | 남김 | 메시지 요청 방의 지난 행 |
| `FeeBand`, `ProductTrialDays` | 남김 | 크리에이터 원칙이 쓴다(1.4) |

- Ruling M5: **이번 판에서는 enum 값·표·칸을 하나도 지우지 않고, 지우는 일은 뒤의 정리 마이그레이션으로 미룬다** — Postgres enum 값 삭제는 타입 재생성과 칸 재작성이 필요하고 공유 개발 DB에서 다른 세션과 부딪힌다. 쓰지 않는 값이 남아도 가드(M7)와 코드 삭제로 동작은 막힌다. 관리자 웹·생성 클라이언트·`Record` 표가 그대로 컴파일된다 — 틀리면(지금 지우자) 정리 판의 SQL을 이번 판 끝에 붙이면 되고, 그 경우 관리자 웹 `STAGE_LABELS`와 앱 단계 표를 같이 고친다.

#### 6.1.3 정리 마이그레이션 (뒤의 계획, 이번 판 아님)

- 조건: 통합 1·2 완료 + "초안 검토 받기" 계획이 제작·검토 표를 쓸지 정한 뒤 + 입찰 주체 결정(종류 칸을 남길지).
- 내용(초안): 소프트 삭제된 브랜드 행 하드 삭제(외래 키 순서: `draft_*` → `production_guides` → `contracts` → `terms_versions` → `matches` → 협업 하위 표 → 협업은 장부가 있으면 남김 [확인 필요: 장부 보관 의무와 충돌]) → 브랜드 표 삭제 → 칸 삭제 → enum 값 삭제(새 타입 방식) → 가드 삭제. `prisma migrate diff`로 만든 뒤 enum 부분은 손으로 고친다.
- 이 설계는 정리 판의 SQL을 확정하지 않는다.

### 6.2 서버

#### 6.2.1 지우는 모듈

| 모듈 | 처리 | 끝점(사라짐) |
|---|---|---|
| `brands` | 전부 삭제 | `GET/PUT /brands/me` |
| `campaigns` | 전부 삭제. 단 `campaign-rules.ts`의 `CAMPAIGN_RULES`를 `terms/proposal-rules.ts`·`terms/dto/propose-reward.dto.ts`가 쓰지만 그 둘도 지운다 | `GET /campaigns/mine/active`, `POST /campaigns`, `PATCH /campaigns/:id`, `POST /campaigns/:id/close` |
| `terms` | 전부 삭제. `terms-version.model.ts`를 `contracts`·`conversations/dto/conversation.model.ts:14`·production이 쓰므로 그쪽을 먼저 걷어낸다 | `/collaborations/:id/terms` 4개, `GET /terms/proposal-inbox` |
| `contracts` | 전부 삭제. **`contract-snapshot.ts`의 `readSnapshot`을 settlements가 쓴다**(`settlements/payouts.service.ts:4`, `settlement-reward.ts:2`, `settlements.service.ts:26`, `submissions.service.ts:8`) → 가게 갈래만 남긴 읽기 함수를 settlements 안으로 옮긴 뒤 지운다 [추정: 가게 협업은 `terms` 사본을 읽는 갈래만 쓴다, `settlement-reward.ts:12-36`] | `/collaborations/:id/contract` 3개 |
| `production` | **휴면**(6.2.4) | `/collaborations/:id/guide` 4개, `/collaborations/:id/drafts` 3개, `/drafts/:draftId` 7개 |

#### 6.2.2 공용 모듈에서 접는 곳

원칙: `if (kind === 'BRAND_CONTRACT') { 브랜드 } else { 가게 }` 꼴은 **가게 갈래의 줄을 그대로 두고** 브랜드 갈래와 조건만 지운다. 함수 인자에서 `kind`를 받던 순수 함수(`measurementStageOf`, `submittableStage`, `requestsDeliveryConfirmation`, `canTransition`, `isMoneyHeld`)는 이번 판에서 **서명을 바꾸지 않고** 몸만 가게 값으로 접는다(부르는 곳이 많고, 관리자 웹·운영이 같은 함수를 부른다). `kind`가 `BRAND_CONTRACT`면 "허용 안 함/해당 없음"을 돌려준다(소프트 삭제 행을 실수로 읽어도 상태를 바꾸지 않게).

| 모듈 | 지우는 것 | 근거 |
|---|---|---|
| `collaborations` | `BRAND_NEXT`, `preContractStages`, `BRAND_BEFORE_LINK_STAGES`와 60일 상수; `BrandHaltService` + `jobs/brand-halt-check.handler.ts` + 등록; `POST /collaborations/:id/drop`(계약 전 그만두기, `preContractStages`만 받음); `collaborations.service.ts`의 브랜드 import(`BrandsService`, `CampaignsService`, `TermsService`, `readSnapshot`, `budgetLeft`)와 갈래; `collaborations.repository.ts`의 `listBrandContractsForInbox` 등 | [코드] `collaboration-stage.ts:47-72`; `brand-halt.service.ts`; `collaborations.controller.ts:48-61`; `collaborations.service.ts:9-14,30-31,180,256` |
| `payments` | `brandPayments`(계약 모듈이 넣던 포트)와 갈래(견적·읽기 역할·승인·거절); `FEE_RATE_BRAND_CONTRACT` 읽기 | [코드] `payments.service.ts:115,362-364,436,532,857,872-885` |
| `settlements` | 측정 시작 단계·제출 가능 단계·정산 끝내기의 브랜드 갈래; `brandTermsOf`; 지급 알림의 `role: 'BRAND'` | [코드] `measurement.ts:15`; `submissions.service.ts:36-38,416`; `settlement-finish.service.ts:65`; `payouts.service.ts:218`; `settlements.service.ts:666` |
| `discovery` | `brandDecide`, `CAMPAIGN` 결정, 받은 제안·조건부터 질문하기(E8), 비교(E9), `interests.service`의 브랜드 갈래 | [코드] `discovery.service.ts:112-115,150-161,255-274,379-545,566-684`; `compare.service.ts`; `interests.service.ts:42,48-111,175-185` |
| `recommendations` | `GET /recommendations/creators`(E1), 캠페인 카드 섞기(E2는 가게만), `card-details`의 E3·E4 | [코드] `recommendations.service.ts:88-115,208-290`; `card-details.service.ts:38-118` |
| `visibility` | `viewer.kind`의 `'BRAND'`와 V1 | [코드] `visibility.service.ts:9,50` |
| `conversations` | 브랜드·캠페인 제목 갈래, `TermsVersionModel` 칸(대화 모델의 조건 요약), 메시지 요청(`REQUESTED`) 만들기·수락·거절 | [코드] `conversations.service.ts:17-18,29-30,148-160,386-392,448-511`; `conversations/dto/conversation.model.ts:14` |
| `safety` | 돈 보관 판단·멈춤 알림의 브랜드 갈래 | [코드] `safety.service.ts:116,312` |
| `keep` | 상대 종류 `BRAND`, 다음 걸음 "관심 보내기", 브랜드 이름·캠페인 읽기, 초안 파일 정리 예약 | [코드] `keep-rules.ts:126-205`; `keep-context.service.ts:22,96-196`; `collaboration-endings.service.ts:71-84`; `dto/next-step.model.ts:13`; `dto/keep-entry.model.ts:5` |
| `wallet` | 브랜드 고정 제작비 줄 | [코드] `wallet-entries.ts:70,87`; `wallet.service.ts:51` |
| `uploads` | `BRAND_PHOTO` | [코드] `uploads.service.ts:31` |
| `app-config`, `common` | `GET /config`의 `feeRates.brandContract`, `fixedCash.maxByCommissioner.BRAND`; `collaboration-policy.ts`의 `BRAND`; `stores/reward-terms.ts:56`의 `'BRAND'` | [코드] `app-config.service.ts:23,40-42,61`; `collaboration-policy.ts:10-13` |
| `config/env.ts` | `FEE_RATE_BRAND_CONTRACT` 키(목록 `:40`, 칸 `:275`)와 `api/.env.example:84` 줄. `FEE_RATE_BID`는 남긴다(입찰 미정) | [코드]. 소유자의 `api/.env`에 이 줄이 남아도 검사가 모르는 키를 무시하는지 [확인 필요: `env.ts:380` `validateSync` 설정] — 무시하지 않으면 소유자에게 "그 줄을 지워 주세요"를 알린다 |
| `users` | `PATCH /me/role`이 `STORE`·`CREATOR`만 받음(`@IsIn`). `BRAND`는 400 `VALIDATION_FAILED`. 응답 모델 `MeModel.role`의 enum은 그대로(`enumName: 'UserRole'`) | [코드] `users/dto/update-role.dto.ts`, `me.model.ts` |
| `jobs` | 처리기 등록만 지운다. `JOB_NAMES`의 브랜드 작업 이름 넷은 **정리 판까지 남긴다**: Redis에 남은 옛 작업이 "모르는 이름"이 아니라 "처리기 없음"으로 실패해 다시 시도되지 않게 [추정: 모르는 이름의 처리 방식은 통합 2 Task 1이 확인] | [코드] `job-names.ts`, `job-scheduler.spec.ts:141` |
| `notifications` | 브랜드 종류의 보내는 곳(지운 서비스 안)이 사라진다. 목록 표는 enum이 남아 그대로 [추정] | — |
| `seed` | `dev-accounts.ts:13`의 `010-0000-0002`를 역할 없음으로(소유자가 A1부터 광고주로 들어가 보는 계정). 타입이 `role: UserRole`이라 `UserRole \| null`로 | [코드] |

- Ruling M8: **브랜드 갈래를 지울 때 가게 갈래의 줄은 손대지 않고, `kind`를 받는 순수 함수는 서명을 유지한 채 몸만 접는다** — 1.5의 돈 규칙 불변이 목표이고, 서명을 바꾸면 운영·관리자 웹·시험이 줄줄이 바뀐다 — 틀리면 정리 판에서 서명 정리(인자 제거)를 한 번 더 한다.
- Ruling M10: **`PATCH /me/role`은 `STORE`·`CREATOR`만 받는다** — 결정 1·4. 응답 enum은 남겨 생성 클라이언트의 `UserRole`이 바뀌지 않게 한다 — 틀리면 DTO 한 줄.
- Ruling M13: **브랜드 60일 멈춤(`brand-halt-check`)과 브랜드 수수료 설정(`FEE_RATE_BRAND_CONTRACT`), 고정 현금 상한의 `BRAND` 값을 없앤다** — 브랜드 계약이 없다. 입찰 수수료(`FEE_RATE_BID`)는 입찰이 미정이라 남긴다 — 틀리면 설정 키 하나와 처리기 하나를 되살린다(정리 판 전이면 DB 변화 없음).
- Ruling M14: **메시지 요청(11번 화면, `REQUESTED` 방)과 "조건부터 질문하기"를 없앤다** — 둘 다 브랜드 캠페인에만 붙는다 [코드] `discovery.service.ts:514`. 가게 오퍼는 제안 단계 대화방이 이미 같은 일을 한다(CM 25장) — 틀리면 크리에이터가 가게에 먼저 말을 거는 새 길을 설계한다(이 문서 범위 밖).

#### 6.2.3 OpenAPI와 생성 클라이언트

- 통합 2의 마지막 서버 작업이 `yarn openapi:export` → `scripts/gen-api.sh`로 `app/packages/cora_api`를 다시 만든다. 사라지는 API 클래스: Brands, Campaigns, Terms(+ proposal inbox), Contracts, Drafts, Guides [추정: 생성기 태그 이름]. 사라지는 끝점: 6.2.1·5.3의 E1·E3·E4·E8·E9·E10, `POST /collaborations/:id/drop`. 바뀌는 모델: `AppConfig`(`brandContract`, `maxByCommissioner.brand` 없음), `Conversation`(조건 버전 칸 없음), `KeepEntry`/`NextStep`(상대 종류·다음 걸음 값), `UpdateRoleDto`(설명만, enum 이름 같음).
- 남는 것: `UserRole`·`CollaborationKind`·`CollaborationStage` enum(DB enum이 남으므로 값 그대로).
- **앱이 먼저 이 API들을 부르지 않게 된 뒤에** 다시 만든다(9장 순서). 그래야 클라이언트를 다시 만든 커밋에서 앱이 그대로 컴파일된다.

#### 6.2.4 production 휴면 (조율 세션 판단, 결정 5(가))

목표: "초안 검토 받기" 계획이 다시 쓸 것을 남기되, **라우트·DI·작업 등록이 없어 닿을 수 없고**, 빌드·시험이 깨지지 않는다.

서버

| 남김 (휴면) | 지움 |
|---|---|
| `production/production-rules.ts` + spec, `guides/guide-view.ts` + spec, `guides/dto/production-guide.model.ts`(guide-view가 씀), `drafts/draft-paths.ts` + spec, `drafts/drafts.repository.ts`, `guides/guides.repository.ts`, `jobs/draft-job-payload.ts` | `production.module.ts`, 두 controller, `drafts.service.ts`·`guides.service.ts` + spec, 작업 처리기 3개 + spec, 남는 파일이 쓰지 않는 DTO |
| DB 표 6개·enum·버킷 `drafts` (6.1.2) | `AppModule`의 `ProductionModule` 등록, `ops.module.ts:9`·`ops.service.ts:26,125,315`의 `DraftsService`, `collaboration-endings.service.ts:71-84`의 정리 예약, 작업 등록 3개 |

- 남는 파일은 prisma·`common`·`jobs` 타입만 import하므로 지운 모듈 없이 컴파일된다 [코드] 4.2. 어느 모듈도 provider로 올리지 않으니 Nest가 만들지 않고 라우트가 없다.
- 각 남는 파일 머리에 한 줄 주석: "휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 `before-advertiser-merge`에 있다."
- 닿을 수 없음 확인: `test/` e2e 하나가 OpenAPI 문서(앱 생성과 같은 문서)에 `/drafts`·`/collaborations/{id}/guide`·`/collaborations/{id}/drafts` 경로가 없음을 확인한다.

앱

| 남김 (휴면) | 지움 |
|---|---|
| 올리기 기반: `data/image_picker_draft_media_picker.dart`, `data/supabase_resumable_draft_uploader.dart`, `data/upload_support.dart`, `domain/draft_media_picker.dart`, `domain/draft_upload_session.dart`, `domain/draft_uploader.dart`, `domain/draft_version.dart`, `domain/draft_overview.dart`. `negotiation`을 쓰지 않는 위젯: `draft_confirm_sheet.dart`, `draft_playback.dart`, `revision_confirm_sheet.dart`. `canvas_text`만 쓰던 위젯(`draft_video_player`, `image_pager`, `comment_*`, `version_switcher`, `blog_body_view`, `scene_editor`, `guide_columns`, `draft_pill_button`)은 `canvas_text`를 `core/ui`로 옮긴 뒤 남긴다 [추정: 이 위젯들이 기대는 domain 파일(`draft_comment.dart` 등)이 `collaboration/`의 남는 타입만 쓰는지 Task에서 `flutter analyze`로 정한다. 컴파일되지 않는 것은 지운다] | `data/api_production_repository.dart`(생성 클라이언트의 Drafts·Guides API를 씀), 세 page, 세 viewmodel, `presentation/draft_arrival.dart`, `main.dart:52-59`의 provider 연결, `app_router.dart:37-38`과 라우트 6개, `app_routes.dart:223-259`의 상수 |
| 남는 파일의 시험(`tus_uploader_test.dart` 등) | 지운 파일의 시험 |

- 되살리는 길: 통합 1 첫 커밋 **직전**에 로컬 태그 `before-advertiser-merge`를 단다. 태그를 원격에 올리는 것은 push 때 소유자에게 따로 묻는다(`CLAUDE.md` 원격 작업 규칙).
- Ruling M9 (조율 세션 판단): **production은 순수 규칙·저장소·표·버킷·앱 올리기 기반만 휴면으로 남기고, 브랜드 모듈에 기대는 서비스·컨트롤러·작업·화면은 지우되 태그로 되살린다** — 서비스는 계약·조건 버전·브랜드 이름에 깊이 묶여 있어(4.2) 그대로 남기면 지운 모듈 없이 컴파일되지 않는다. 컴파일에서 빼는 방식(tsconfig exclude 등)은 코드가 눈에 보이지 않게 썩는다. 남기는 부분은 "초안 검토 받기"가 그대로 쓸 수 있는, 브랜드를 모르는 층이다 — 틀리면(전부 지우자) 남긴 파일과 그 시험을 지우는 작업 하나. (전부 남기자) 태그에서 되살리되 브랜드 모듈 의존을 그 계획이 다시 짠다.

### 6.3 앱

#### 6.3.1 역할·입구·라우터

| 곳 | 바꾸는 것 |
|---|---|
| `onboarding/domain/user_role.dart` | `enum UserRole { store, creator }`. 주석에 "store = 광고주(화면 이름)" 한 줄 |
| `onboarding/data/api_me_repository.dart:69,79` | 서버 `BRAND`는 **역할 없음(null)** 으로 읽는다(마이그레이션 전후 어느 쪽에서도 A1로 간다). `UserRole.brand` 보내기 없음 |
| `core/navigation/role_entry.dart` | `brand` 갈래 셋과 `brand_entry` import 삭제 |
| `core/navigation/app_router.dart` | `/brand/*` 라우트 12개, `/collaborations/:id/{terms,agreement,terms/propose,contract,progress,guide,drafts…}`, `/drafts/:draftId`, `/creator/campaigns/:id`, `/creator/received-proposals/:campaignId` 삭제. 리다이렉트 `:962-965` 삭제 |
| `core/navigation/app_routes.dart` | 위 경로 상수 삭제 |
| `notifications/presentation/notification_routes.dart:47` | `brand` 갈래 삭제. 브랜드 종류 알림(옛 행)은 `null`(눌러도 이동 없음) |
| `chat/presentation/pages/conversation_list_page.dart:177` | 브랜드 하단 메뉴 갈래 삭제 |
| `server_config` | `brandMax`, `brandContract` 읽기 삭제(서버는 통합 2에서 뺌) |
| `demo/demo_role.dart` | `DemoRole.brand`와 브랜드 경로 묶음 삭제 [확인 필요: 데모 화면(g3 등)이 브랜드 역할로만 열리는 것이 있는지] |

#### 6.3.2 지우는 기능과 옮기는 조각

| 기능 | 처리 |
|---|---|
| `brand_onboarding` | 전부 삭제 |
| `negotiation` | 먼저 공용 조각을 옮긴다: `presentation/widgets/canvas_text.dart` → `core/ui/`(keep·retrospective·production이 씀). `terms_text.dart`의 `brandRowSubtitle`은 부르는 곳(A6 진행 중 탭)과 함께 삭제하고, 다른 함수를 offers·offer_terms·interests가 쓰면 그 기능으로 옮긴다. `domain/negotiation_repository.dart`는 chat·proposals가 쓰는 부분(협업 그만두기 등)이 브랜드 전용인지 Task에서 확인해 지우거나 옮긴다 [추정: 브랜드 전용]. `domain/brand_usage_rights.dart`는 F1·F2(`offer_terms/domain/proposal_draft.dart`)와 interests의 브랜드 갈래에서 걷어낸 뒤 삭제. 그 뒤 기능 전체 삭제 |
| `received_proposals` | 전부 삭제 |
| `discovery` | `brand_discovery_page.dart`, `campaign_detail_page.dart`(**다른 세션의 미커밋 변경이 있다 — 그 세션이 끝난 뒤**), `creator_card_detail_page.dart`(브랜드 B5 임시) [추정: 가게는 `creator_public_profile`을 씀], `widgets/brand_bottom_nav.dart`, 캠페인 카드 모델·뷰모델 삭제. 크리에이터 08(`creator_discovery_page.dart`)은 가게 카드(둘씩)만 |
| `interests` | 브랜드 쪽(`isBrand: true`, 비교 `compare_page`, 서로 관심 시트) 삭제. 크리에이터 03은 10장 Q1에 따름 |
| `proposals` | `ProposalParty.brand`와 브랜드 줄 삭제. F3 가게 줄은 그대로 |
| `offer_terms` | F1·F2의 브랜드 항목(성과 추가 이름, 브랜드 사용권, 제작비 상한 `brandMax`) 삭제. 가게 항목 그대로 |
| `offers` | A6 "진행 중" 탭의 브랜드 줄 삭제(`received_offers_page.dart:605-627`) |
| `chat` | 메시지 요청 화면(`message_request_page.dart`), 협의 그만두기(`widgets/drop_sheet.dart`), 대화 모델의 조건 버전 칸 삭제 |
| `keep`, `retrospective` | 상대 종류 브랜드, 다음 걸음 "관심 보내기" 삭제 |
| `view_report` | 브랜드 보는 쪽(`ViewReportViewer.brand`) 삭제 |
| `collaboration` | `Collaboration.kind`는 읽기만 남김. 브랜드 단계 문구는 앱 단계 표가 enum 전체를 키로 쓰면 그대로 두고 [추정] 아니면 삭제 |
| `production` | 6.2.4 |
| `world_cup` | 그대로(가게 저장함이 씀) |

#### 6.3.3 A1 (커밋 64661b8)의 마지막 모양

- 카드 둘(광고주·크리에이터)과 레이아웃·토큰은 그대로.
- 뷰모델: `_card`(브랜드 → 광고주)와 "기존 브랜드면 역할을 안 바꿈" 갈래(`role_select_view_model.dart:80-82,100-105`)를 지운다. 역할 enum에 `brand`가 없고 서버의 `BRAND`는 null로 읽으므로 옛 브랜드 계정은 역할 없는 사용자처럼 광고주 카드가 골라진 채 시작한다.
- 광고주 카드 문구(`role_select_page.dart:98-101`): 지금 문구가 "쇼핑몰, 브랜드 담당자까지"로 결정 3(장소가 있는 광고주만)과 어긋난다. **[제안]**
  - 윗줄 `일을 맡기는 쪽` (그대로)
  - 제목 `내 가게를 알리고 싶어요` **[제안]**
  - 설명 `식당, 카페, 미용실, 공방부터 팝업 스토어까지` **[제안]**
  - 버튼 `가게 링크로 시작하기` (그대로, 가는 곳이 가게 입구)
- 카드 이름 "광고주"는 A1 머리·카드 라벨에 이미 있다면 그대로 [확인 필요: 커밋 64661b8의 화면에서 "광고주" 글자가 보이는 자리].
- Ruling M3: **물리적 장소가 있는 광고주만 받으므로 A1 광고주 카드 문구에서 "쇼핑몰, 브랜드 담당자"를 뺀다** — 결정 3. FU 3.8의 카드 문구 Ruling을 고친다 — 틀리면 `[제안]` 문자열 두 개.

#### 6.3.4 "사장님" → "광고주" — 고른 곳

기준: **크리에이터가 보는 화면에서 상대를 3인칭으로 부르는 "사장님"** 만 "광고주"로 바꾼다. 팝업 운영자도 받는 범위에서 크리에이터에게 "사장님"은 틀린 말이 될 수 있기 때문이다. 광고주 자신의 화면(사장님 홈, 내 가게, 사장님에게 하는 말)은 캔버스 그대로 둔다(1인칭·호칭은 팝업 운영자에게도 어색하지 않고, 캔버스 일치 원칙). 서버 DTO 설명·주석은 바꾸지 않는다(화면 문구가 아님).

| 파일:줄 [코드] | 지금 | 바꿈 **[제안]** |
|---|---|---|
| `collaboration/presentation/collaboration_text.dart:46` | `사장님 확인을 기다려요` | `광고주 확인을 기다려요` |
| `collaboration/presentation/collaboration_text.dart:62` | `사장님이 확인했어요` | `광고주가 확인했어요` |
| `keep/presentation/keep_text.dart:95` | `지원했어요. 사장님이 고르면 오퍼가 도착해요.` | `지원했어요. 광고주가 고르면 오퍼가 도착해요.` |
| `discovery/presentation/creator_discovery_text.dart:50` | 같은 문장 | 같은 바꿈 |
| `store_browse/presentation/pages/store_detail_page.dart:45` | 같은 문장 | 같은 바꿈 |
| `store_browse/presentation/pages/store_detail_page.dart:51` | `사장님의 답을 기다리고 있어요.` | `광고주의 답을 기다리고 있어요.` |
| `proposals/presentation/pages/counter_proposal_page.dart:190` | 같은 문장 | 같은 바꿈 |
| `offers/presentation/pages/received_offers_page.dart:49` | `사장님이 결제하면 알려드릴게요.` | `광고주가 결제하면 알려드릴게요.` |
| `proposals/presentation/pages/proposal_detail_page.dart:65` | 같은 문장 | 같은 바꿈 (크리에이터가 보는 줄일 때만 [확인 필요]) |
| `creator_profile/presentation/pages/creator_profile_setup_page.dart:265` | `가게 사장님에게 이 이름으로 보여요.` | `광고주에게 이 이름으로 보여요.` |
| `featured_posts/presentation/featured_posts_text.dart:8` | `가게 사장님에게 가장 먼저 보여요. …` | `광고주에게 가장 먼저 보여요. …` |
| `view_report/presentation/pages/view_report_page.dart:50`, `store_result/presentation/pages/store_result_page.dart:43` | `사장님께 환불` | 크리에이터가 보는 화면이면 `광고주에게 환불` [확인 필요: G1(`store_result`)은 광고주 자신의 화면이라 그대로일 수 있다] |
| 그대로 두는 곳 | `store_home_page.dart:36,48`(`사장님 홈`), `trial_compare_page.dart:35`·`trial_info_page.dart:25`(광고주 본인에게 하는 말), `demo/**` | — |

- 문자열 목록은 한 줄짜리 따옴표 문자열만 grep으로 모은 것이다. 여러 줄 문자열과 서버가 내려 주는 문구(알림, 오류 메시지 `가게 계정만 쓸 수 있어요.` 등)는 Task에서 다시 모은다 [확인 필요]. 서버 오류 문구는 "광고주 계정만 쓸 수 있어요." **[제안]**.
- Ruling M2: **"광고주"로 바꾸는 문구는 크리에이터가 상대를 부르는 3인칭 "사장님"과 A1뿐이고, 광고주 본인 화면의 "사장님"은 캔버스대로 둔다** — 결정 4가 "고른 곳만"이라 했고 캔버스 일치 원칙과 가장 적게 부딪힌다 — 틀리면(본인 화면도 바꾸자) 남은 문자열 목록이 7개 남짓이라 작업 하나로 끝난다(10장 Q4).

### 6.4 문서 (고칠 곳 — 실행 계획의 문서 작업이 고친다)

#### 6.4.1 공통 모델 (`2026-11-11-collaboration-common-model.md`)

머리(`:11-17` 다음)에 "2026-11-26 개정 (광고주 통합)" 문단을 더하고, 아래 줄에는 지우지 않고 ~~취소선~~ + "(2026-11-26, 광고주 통합 M<번호>)"를 단다. 이 설계가 우선한다는 문장은 넣지 않는다(공통 모델이 여전히 최상위이고, 이 설계의 내용을 공통 모델에 반영하는 것이다).

| 줄 | 지금 | 바꿀 내용 |
|---|---|---|
| 23-29 | 협업 생성 표의 "브랜드 계약" 줄, 대화방 줄의 브랜드 부분, `INQUIRY`→`MATCHED` | 브랜드 줄 취소선. 대화방 줄은 가게 오퍼 부분만 |
| 51-73 | 브랜드 계약 단계 그림·표 | 절 전체 취소선 + "브랜드 계약은 없다. enum 값은 정리 판까지 남는다(M5)" |
| 79-91 | 보상 표의 브랜드 열, 측정 기간 브랜드 | 브랜드 열 취소선 |
| 101 | 수수료율 세 개 | 둘(가게 오퍼, 입찰) |
| 105-108 | 기한 표 브랜드 줄(60일 `HALTED`) | 취소선 |
| 110 | 6번 설계 기한 알림 | 취소선(휴면) |
| 118-124 | 브랜드 계약의 결제와 조건 변경 | 절 취소선 |
| 151, 161 | 업종·지역의 브랜드 줄 | 취소선 |
| 172-173 | 캠페인 기준 빼기 두 줄 | 취소선(V6) |
| 175-180 | 6장 캠페인 | 장 취소선 |
| 186-241 | 7장의 브랜드 열·"버전 1은 서버가", 항목 표, 수정 범위 | 브랜드 부분 취소선. 가게 오퍼 판본 규칙은 그대로 |
| 245-249 | 8장 관심의 "좋아한 점"·받은 제안(브랜드) | 광고주 하트 규칙만 남김 |
| 255-256 | 차단 불가 범위의 브랜드 단계 | 가게 `FUNDED`·`COUNTING`만 |
| 265-275 | 11장 초안 구조 | "휴면(M9)" 표시 |
| 279-284 | 12장 계약서·다음 걸음 "관심 보내기" | 브랜드 부분 취소선 |
| 288, 293 | 13장 계획 순서 | 브랜드 계획은 끝났음 + 통합 계획 두 개 추가(제안) |
| 300-308 | 14장 하단 메뉴 표 브랜드 줄, 크리에이터 협업 탭의 "진행 단계(브랜드)" | 취소선. 사장님 줄 이름을 "광고주(역할 값 `STORE`)" |
| 312-321 | 찾는 화면 전환 표 브랜드 줄, B5 브랜드용 | 취소선 |
| 323 | 2026-11-26 A1만 합침, "기존 BRAND 계정은 그대로", "역할 값 하나로 합치기·제안 모델 통합은 하지 않았다" | 그 아래에 "(2026-11-26 같은 날 소유자 결정으로 대체: 광고주 통합 설계)" 한 줄. 옛 문장은 취소선 |
| 327-329 | 누구에게 보이나 | 327 취소선(M11), 328 그대로, 329 취소선 |
| 333 | 입찰 "누가(사장님인지 브랜드인지)" | "누가"는 광고주 하나로 줄었다, 보상 종류·실행 여부는 여전히 소유자 확인(M15) |
| 377, 385, 392, 397 | 신고·탈퇴의 브랜드 단계·캠페인·브랜드 프로필 | 브랜드 부분 취소선 |
| 407 | F4 "맡기는 쪽(사장님, 브랜드)" | "광고주" |
| 413 | 21장 브랜드 계약 단계 | 취소선 |
| 438 | 24장 "브랜드 계약은 … 적용하지 않는다" | 문장 취소선(대상이 없다) |

#### 6.4.2 대체됨 표시를 다는 설계·계획

| 문서 | 표시 |
|---|---|
| `specs/2026-11-11-brand-discovery-matching-design.md`, `plans/2026-11-11-brand-discovery-matching.md` | 머리에 "2026-11-26 광고주 통합으로 대체됨. 기록으로만 둔다" |
| `specs/2026-11-11-chat-agreement-contract-design.md`, `plans/…chat-agreement-contract.md` | "**계약·조건 버전·메시지 요청 부분은 대체됨.** 대화(방·메시지·차단·신고) 부분은 유효" |
| `specs/2026-11-11-production-review-retro-design.md`, `plans/…production-review-retro.md` | "**가이드·초안 검토는 휴면**(M9, 뒤의 '초안 검토 받기' 계획). 회고·보관함은 유효(브랜드 줄 제외)" |
| `specs/2026-11-23-meeting-1119-followup-design.md` 3.8 뒤 | "3.9 2026-11-26 이후" 한 줄: 같은 날 소유자가 단계 3(가게 흐름 하나)을 정했다 → 이 설계. 3.8의 Ruling 셋(기존 BRAND 계정 유지, 카드 문구, 단계 2·3은 하지 않음)은 M1·M3·M4로 대체 |

#### 6.4.3 브랜드 줄만 고칠 설계·계획 (줄 번호는 계획 작업이 다시 잡는다)

- `specs/2026-11-11-tech-stack-design.md:11,22,118,191` (역할 표).
- `specs/2026-11-11-portfolio-reels-bidding-design.md:9,21,70,79,85,140` + `plans/…portfolio-reels-bidding.md`(10곳): 브랜드 릴스·브랜드 B5·"브랜드도 입찰을 쓰는지".
- `specs/2026-11-11-account-notify-settings-design.md:60,77,88,101,139,210,224,262,332,334,398,406,409` + `plans/2026-11-11-account-settings.md`(16곳): 브랜드 E4 입구, 메시지 요청·고정 제작비 알림 줄, E7 `PUBLISHED`.
- `specs/2026-11-19-meeting-revision-design.md`(20곳), `specs/2026-11-11-payment-escrow-payout-design.md`(5곳), `specs/2026-11-25-meeting-1123-collab-rules-design.md`(13곳, "하지 않는 것"의 브랜드 줄), `specs/2026-11-25-meeting-1123-discovery-profile-design.md`(11곳), `specs/2026-11-25-meeting-1123-admin-web-design.md`(2곳), `specs/2026-11-11-integrations-launch-design.md`·plan(2·3곳), `specs/2026-11-12-store-flow-revision-design.md`(6곳) — 대부분 "사장님·브랜드" 나열이라 "광고주"로 줄이거나 브랜드 부분 취소선. [확인 필요: 줄마다]

#### 6.4.4 `CLAUDE.md` (고치지 않음 — 조율 세션이 소유자에게 제안 한 건으로)

- 3행 "가게 사장님·브랜드와 크리에이터를 잇는" → "광고주(가게·팝업)와 크리에이터를 잇는" **(제안)**.
- 9행 계획 순서: 끝난 브랜드 세 계획 뒤에 "광고주 통합 1(앱) → 광고주 통합 2(서버·DB)"를 넣고, 포트폴리오·릴스·입찰 앞에 둔다 **(제안)**. "초안 검토 받기"와 "정리 마이그레이션"은 소유자 승인 뒤 순서에 넣는다.
- 코드 절에 "역할 값 `STORE`·모델 `Store`·`/store/*`의 화면 이름은 '광고주'다" 한 줄 **(제안)**.

### 6.5 입찰에 미치는 영향 (조율 세션 판단, 결정 5(나))

- CM:333의 열린 질문 "누가(사장님인지 브랜드인지) 어떤 보상(조회수 수당인지 고정 현금인지)" 가운데 **"누가"는 광고주 하나로 줄었다.** 캔버스 줄 제목의 "(브랜드용)"은 더 가리킬 대상이 없다.
- ~~**"어떤 보상"과 "실행하는가"는 여전히 열려 있다.** 교수가 정하지 않았다.~~ 이 설계는 입찰 코드(이 설계 당시 아직 없음)와 `FEE_RATE_BID`를 건드리지 않는다. (2026-12-01, 입찰 설계 B1·B4) 입찰을 실행했다(`2026-11-30-bidding-design.md`). 보상은 조회수 수당이고(B1, 소유자 답 2026-11-30), 협업 종류는 `STORE_OFFER` 그대로이며 수수료(`FEE_RATE_BID`)는 오퍼의 `kind`로 고른다(B4). 정리 판은 `Collaboration.kind`를 입찰 때문에 남길 필요가 없다.
- 브랜드 릴스(7번 계획의 브랜드 "발견" 릴스 전환)는 없어지고, 릴스는 광고주 "찾기" 탭의 전환 하나로 남는다.
- Ruling M15 (조율 세션 판단): **입찰은 주체만 "광고주"로 줄이고 보상 종류·실행 여부는 열어 두며 `FEE_RATE_BID`를 남긴다** — 교수 결정 전이다 — 틀리면(입찰을 없애자) 설정 키 하나를 지우고 7번 계획의 B4·B7 작업을 뺀다. (2026-12-01, 입찰 설계 B1·B4) 입찰 실행, 보상 = 조회수 수당, 협업 종류는 `STORE_OFFER` 그대로 — 정리 판은 `Collaboration.kind`를 입찰 때문에 남길 필요가 없다.

### 6.6 운영 명령과 관리자 웹

**순서: 이 통합의 서버 계획은 관리자 웹 계획(`plans/2026-11-25-meeting-1123-admin-web.md`, 작성 시점 Task 8 진행 중, 12개 중)이 끝나고 커밋된 뒤에 시작한다.** 그 계획이 `api/src/admin/**`, `api/src/ops/**`, `api/admin-web/**`를 지금 고치고 있고 미커밋 변경이 있다(작성 시점 git status).

| 곳 [코드] | 지금 | 통합 2가 하는 일 |
|---|---|---|
| `api/src/ops/commands/command-specs.ts` | 명령 목록에 브랜드 전용 명령이 없다(halt·resume·resume-settlement·force-refund·force-payout·retry-*·refund-payment·confirm-evidence·resolve-dispute·resolve-delivery·resolve-report·show-conversation·clear-creator-text·show·operator-*·post-note) | 바꾸지 않는다 |
| `ops/ops.service.ts:135,180,197-203` | 멈춤·재개 전이 검사와 가게 갈래 | 가게 줄 그대로 |
| `ops/ops.service.ts:274,313-323` | 재개 때 브랜드 단계(`REVIEWING` 반응 알림 재예약, `PUBLISHED` 측정 재예약) | 브랜드 갈래 삭제(`DraftsService` 의존 제거) |
| `ops/ops.service.ts:538,715,1422-1425` | 가게 전용 검사, 측정 단계, 브랜드 강제 종료 | 브랜드 갈래 삭제. **단 6.1.1 2번(보관 중 브랜드 협업 끝내기)이 끝난 뒤** |
| `ops/ops-format.ts:34` | `show`가 `종류 ${c.kind}` 출력 | 그대로(칸이 남음) |
| `admin/admin-read.service.ts:50-` `STAGE_LABELS` | 17개 단계 전부 | 그대로(enum이 남음, M5) |
| `admin/admin-read.service.ts:112-116` `titleOf` | `STORE_OFFER`면 가게 이름, 아니면 캠페인 제목·브랜드 이름 | 가게 이름만(브랜드 갈래 삭제) |
| `admin/admin-read.repository.ts:28,36-37,65-68,98-101,159-162` | `kind`, `campaign.headline`, `commissioner.brandProfile.name` select | 캠페인·브랜드 select 삭제, `kind`는 남김 |
| `admin/dto/collaboration-row.model.ts:7` | `kind` 노출 | 그대로 |
| `admin/admin-read.service.ts:105-108` 목록 필터 `active` | enum 전체에서 계산 | 그대로. 소프트 삭제 행은 저장소가 거르는지 [확인 필요] |
| `api/admin-web/views/collaboration(s).js` | 종류·단계 표시 [확인 필요: 관리자 웹 Task 10 결과] | 브랜드 이름 표시가 있으면 삭제 |
| `test/admin-read.e2e-spec.ts` | 브랜드 협업 행을 시드로 쓸 수 있음 [코드: 파일에 BRAND/campaign 토큰 있음] | 가게 협업으로 바꿈 |

- Ruling M16: **통합의 서버 계획은 관리자 웹 계획이 끝난 뒤에 실행하고, 관리자 웹은 `kind`·`STAGE_LABELS`를 그대로 두고 브랜드 이름·캠페인 제목 갈래만 지운다** — 같은 파일을 두 세션이 고치지 않는다는 원칙(관리자 웹 계획 `:17`)과 M5 — 틀리면 관리자 웹 계획을 멈추고 이 설계의 6.6 표를 그 계획의 남은 작업에 넣는다(조율 세션 판단).

### 6.7 시험

#### 6.7.1 서버

| 처리 | 파일 |
|---|---|
| 삭제 (모듈과 함께) | `src/{brands,campaigns,terms,contracts}/**/*.spec.ts` 전부; production의 `drafts.service.spec`, `guides.service.spec`, `jobs/*.spec`; `collaborations`의 brand-halt 시험 |
| 남김 (휴면 순수 규칙) | `production-rules.spec.ts`, `guides/guide-view.spec.ts`, `drafts/draft-paths.spec.ts` |
| e2e 삭제 | `brands`, `campaigns`, `contracts`, `terms`, `terms-propose`, `brand-settlement`, `guides`, `drafts-review`, `drafts-upload`, `draft-jobs`, `message-requests`, `compare` |
| e2e 고침 (브랜드 갈래·픽스처만 빼거나 가게 픽스처로) | `discovery`, `interests`, `recommendations`, `proposals`, `collaborations`, `conversations`, `drop`(브랜드 그만두기면 삭제 [추정]), `keep`, `keep-endings`, `retrospectives`, `retro-privacy`(브랜드 픽스처 11곳), `safety`, `visibility`, `notifications`, `uploads`(`BRAND_PHOTO`), `realtime`, `admin-read`, `principles`, `creators`, `creator-profile`, `instagram`, `payout-accounts`, `featured-posts`, `stores`, `offers`, `applications`, `deliveries`, `store-discovery` — 이름에 BRAND/campaign 토큰이 있는 40개 e2e 파일 중 위 삭제 목록 밖의 것 [코드: grep]. 기대값이 가게 흐름이면 **바꾸지 않는다** |
| db 시험 | `discovery-schema`, `chat-contract-schema`, `production-schema`, `collaboration-schema`는 표가 남으므로 그대로. **새로**: `advertiser-merge.db-spec.ts` — 가드 두 개(`BRAND` 역할 거부, 살아 있는 `BRAND_CONTRACT` 협업 거부, 소프트 삭제된 것은 허용)와 데이터 갱신의 멱등 |
| 새 단위·e2e | `PATCH /me/role`이 `BRAND`를 400으로 거절; OpenAPI에 지운 경로가 없음(6.2.4); `GET /config`에 `brandContract` 없음 |
| 바뀌면 안 되는 것 | 가게 돈 흐름 e2e(`payments`·`settlements`·`deliveries`·`offers`·`proposals`의 가게 부분)와 db 시험(`delivery-gate`, `settlement-confirmation`, `offer-versions`, `offer-conversation`, `ledger.repository`)의 **기대값** |

#### 6.7.2 앱

| 처리 | 파일 |
|---|---|
| 삭제 | `test/features/brand_onboarding/**`(7), `test/features/negotiation/**`(17, 옮긴 `canvas_text`·`terms_text` 조각의 시험은 옮긴 곳으로), `test/features/received_proposals/**`(3), production의 page·viewmodel·api 시험(`draft_review_*`, `draft_upload_page_test`, `draft_upload_view_model_test`(**다른 세션의 미커밋 변경 — 그 세션 뒤**), `guide_*`, `api_production_repository_test`, `draft_notification_entry_test`, `draft_approval_page_test`), discovery의 브랜드 페이지 시험 |
| 남김 | production의 `tus_uploader_test.dart`와 남는 위젯 시험 [추정] |
| 고침 | A1(`role_select_*`), `role_entry`·라우터 리다이렉트, 알림 경로, 대화 목록, A6 진행 중, F1·F2(`offer_terms`), F3(`proposals`), 03(`interests`, Q1에 따름), 크리에이터 08, keep, retrospective, server_config, demo — `UserRole.brand`나 brand 토큰이 있는 90개 시험 파일 중 삭제 목록 밖의 것 [코드: grep] |
| 화면 확인 | iPhone 15 Pro(A45ED678): A1(라이트·다크), 옛 브랜드 계정(`010-0000-0002`)이 A1로 가는지, 크리에이터 08(가게 둘씩만)·03·협업 탭·대화 목록, 바뀐 "광고주" 문구가 들어간 화면 |

---

## 7. (정리) 남기는 것과 뒤로 미루는 것

| 무엇 | 언제 | 누가 정하나 |
|---|---|---|
| enum 값·브랜드 표·칸 삭제, 소프트 삭제 행 하드 삭제, 가드 삭제, 작업 이름 정리, `kind` 서명 정리 | 정리 마이그레이션 계획 | 소유자(통합 1·2 뒤, "초안 검토 받기"와 입찰 결정 뒤) |
| 제작·검토 표와 휴면 코드 | "초안 검토 받기" 계획 | 소유자 |
| 크리에이터 원칙의 브랜드용 문항 | Q3 | 소유자 |
| 입찰 | 7번 계획 머리의 소유자 준비 확인 | 교수·소유자 |

---

## 8. Ruling 목록 (앞선 설계를 바꾸는 결정)

- Ruling M1: 안 1 — `STORE`/`Store`/`/store/*` 이름을 두고 브랜드를 걷어낸다 — 소유자 결정 4, 지우는 일이 이름 바꾸기보다 좁고 되돌리기 쉽다. FU 3.8 Ruling "단계 2·3은 하지 않는다"를 대체 — 틀리면 이름 바꾸기만 하는 계획을 뒤에 따로 쓴다.
- Ruling M2: "광고주" 문구는 크리에이터가 상대를 부르는 3인칭 "사장님"과 A1만, 광고주 본인 화면은 캔버스대로 — 결정 4 "고른 곳만"과 캔버스 일치 원칙 — 틀리면 남은 문자열 7개 남짓을 작업 하나로 바꾼다.
- Ruling M3: A1 광고주 카드 문구에서 "쇼핑몰, 브랜드 담당자"를 빼고 제목·설명을 `[제안]`으로 바꾼다 — 결정 3, FU 3.8 카드 문구 Ruling을 고침 — 틀리면 `[제안]` 문자열 두 개.
- Ruling M4: 기존 `BRAND` 데이터는 소프트 삭제, 역할은 `NULL` — 결정 4, 하드 삭제는 장부·외래 키로 되돌릴 수 없다. FU 3.8 Ruling "기존 BRAND 계정은 역할 유지"와 CM:323을 대체 — 틀리면 `deleted_at`과 역할을 되돌리는 SQL 한 번.
- Ruling M5: 이번 판은 enum 값·표·칸을 지우지 않고 정리 판으로 미룬다 — Postgres enum 값 삭제는 타입 재생성이 필요하고 공유 개발 DB·관리자 웹·생성 클라이언트를 흔든다 — 틀리면 정리 판 SQL을 이번 판 끝에 붙이고 `Record` 표 둘을 고친다.
- Ruling M6: 데이터 갱신은 멱등 마이그레이션으로 — 모든 환경이 같아지고 적용 순서를 `migrate deploy` 하나로 관리 — 틀리면 같은 SQL을 개발 전용 스크립트로 옮긴다.
- Ruling M7: DB 가드 `users_role_not_brand`, `collaborations_kind_store_only`를 더한다 — enum이 남는 동안 옛 값이 다시 생기지 않게 — 틀리면 `DROP CONSTRAINT` 두 줄.
- Ruling M8: 갈래를 접을 때 가게 줄은 손대지 않고 `kind`를 받는 순수 함수는 서명을 유지한다 — 돈 규칙 불변(1.5), 운영·관리자 웹이 같은 함수를 부른다 — 틀리면 정리 판에서 서명 정리.
- Ruling M9 (조율 세션 판단): production은 브랜드를 모르는 층(순수 규칙·저장소·표·버킷·앱 올리기 기반)만 휴면으로 남기고 나머지는 지우되 태그 `before-advertiser-merge`로 되살린다 — 서비스는 지울 모듈에 묶여 남기면 컴파일되지 않고, 컴파일 제외는 코드를 썩힌다. production-review-retro 설계의 가이드·초안 부분을 휴면으로 바꿈 — 틀리면 남긴 파일 삭제(작업 하나) 또는 태그에서 복원.
- Ruling M10: `PATCH /me/role`은 `STORE`·`CREATOR`만 받는다(응답 enum은 유지) — 결정 1·4 — 틀리면 DTO 한 줄.
- Ruling M11 (조율 세션 판단): "원칙 없는 크리에이터는 브랜드에게만 숨김"(CM:327)을 없애고 광고주에게 보인다 — 남는 광고주의 지금 규칙이고 가게 시험이 기댄다 — 틀리면 가시성 조건 한 줄과 가게 시험 기대값.
- Ruling M12 (조율 세션 판단): 브랜드 전용 탐색 끝점(E1·E3·E4·E8·E9·E10)과 갈래를 지우고, `GET /recommendations/campaigns`는 이름 그대로 가게 카드만 낸다 — 결정 2·4 — 틀리면 git에서 되살린다(정리 판 전이면 DB 그대로).
- Ruling M13: 브랜드 60일 멈춤, `FEE_RATE_BRAND_CONTRACT`, 고정 현금 상한 `BRAND`를 없애고 `FEE_RATE_BID`는 남긴다 — 브랜드 계약이 없다, 입찰은 미정. CM 2장 수수료 "세 개"·기한 표 브랜드 줄을 고침 — 틀리면 키 하나·처리기 하나 복원.
- Ruling M14: 메시지 요청(11번)과 "조건부터 질문하기"를 없앤다 — 브랜드 캠페인에만 붙고 가게는 제안 단계 대화방이 같은 일을 한다. CM 1장 `INQUIRY` 문장과 10장 11번 화면 안내를 고침 — 틀리면 크리에이터가 먼저 말을 거는 길을 새로 설계.
- Ruling M15 (조율 세션 판단): 입찰은 주체만 "광고주"로 줄이고 보상 종류·실행 여부는 열어 둔다 — 교수 결정 전. CM:333 문장을 고침 — 틀리면 `FEE_RATE_BID`와 7번 계획 B4·B7 작업을 뺀다. (2026-12-01, 입찰 설계 B1·B4) 입찰 실행, 보상 = 조회수 수당, 협업 종류는 `STORE_OFFER` 그대로 — 정리 판은 `Collaboration.kind`를 입찰 때문에 남길 필요가 없다.
- Ruling M16: 서버 계획은 관리자 웹 계획이 끝난 뒤 실행하고, 관리자 웹은 `kind`·`STAGE_LABELS`를 두고 브랜드 이름 갈래만 지운다 — 같은 파일 동시 수정 금지와 M5 — 틀리면 6.6 표를 관리자 웹 계획 남은 작업으로 옮긴다.
- Ruling M17: 앱 계획을 서버 계획보다 먼저 실행한다 — 생성 클라이언트를 다시 만드는 커밋에서 앱이 지운 API를 이미 부르지 않아야 커밋마다 시험이 통과한다(`CLAUDE.md`). 앱은 서버 `BRAND`를 null로 읽어 두 계획 사이에도 옛 브랜드 계정이 A1로 간다 — 틀리면(서버 먼저) 서버 계획의 클라이언트 재생성 작업을 앱 계획 끝으로 옮긴다.
- Ruling M18: 크리에이터 하단 메뉴 "관심"(03)은 기본안으로 **탭과 세 칸 이름을 캔버스대로 두고** 내용을 가게 흐름으로 채운다: `저장` 빈 상태, `보낸 관심` = 지원한 가게, `보낸 제안` = 크리에이터가 먼저 보낸 제안(F6). 문구 `[제안]` — 지금 03은 캠페인만 담아 통합 뒤 빈 탭이 되고, 하단 메뉴를 바꾸면 캔버스와 어긋난다 — 틀리면 10장 Q1의 다른 답으로 바꾼다(앱 탭 하나, 서버 목록 끝점 하나).
  - 보낸 관심에는 크리에이터가 시작한(F6) 오퍼로 OFFERED가 된 지원을 넣지 않는다 — 그 가게는 보낸 제안에만 보인다(2026-11-30 소유자 결정). 사장님이 보낸 오퍼로 OFFERED가 된 지원은 보낸 관심에 남는다.

Ruling 수: 18.

---

## 9. 실행 계획 나누기 (제안)

선행 조건(둘 다 공통):
- 관리자 웹 계획(`2026-11-25-meeting-1123-admin-web.md`)이 끝나고 커밋됨(M16).
- 작업 트리에 다른 세션의 미커밋 변경이 없음(작성 시점: `campaign_detail_page.dart`, `draft_upload_view_model_test.dart`, 관리자 웹 파일들).
- 소유자가 10장 Q1을 답함(답이 없으면 M18 기본안).
- 통합 1 첫 커밋 직전 로컬 태그 `before-advertiser-merge`.

### 9.1 `plans/2026-11-26-advertiser-merge-1-app.md` — 앱에서 브랜드 걷어내기 (11 작업, 세션 하나)

| # | 작업 | 확인 |
|---|---|---|
| 1 | 공용 조각 옮기기: `canvas_text` → `core/ui`, `terms_text`·`brand_usage_rights`·`negotiation_repository`의 공용 부분 정리(동작 변화 없음) | `flutter analyze`, 영향 시험 |
| 2 | 역할 enum에서 `brand` 제거, `api_me_repository`(BRAND → null), `role_entry`, 리다이렉트 | 라우터·역할 시험 |
| 3 | A1 마지막 모양(M3, 뷰모델 갈래 삭제) | A1 시험 + 시뮬레이터 라이트·다크 |
| 4 | `/brand/*` 라우트·`brand_onboarding`·브랜드 발견·비교·B5 임시 상세 삭제 | analyze·시험 |
| 5 | 크리에이터 쪽 브랜드 화면 삭제: 캠페인 상세, 받은 제안·조건부터 질문하기, 08 캠페인 카드(가게 둘씩만) | 08 시험 + 시뮬레이터 |
| 6 | 크리에이터 03(M18 또는 Q1 답) | 시험 + 시뮬레이터 |
| 7 | 협의·계약·브랜드 진행 화면(`negotiation`) 삭제, `/collaborations/:id/{terms,agreement,contract,progress}` | analyze·시험 |
| 8 | production 휴면(앱 쪽, 6.2.4): page·viewmodel·api·라우트·main 연결 삭제, 기반 남김 | analyze·남는 시험 |
| 9 | 공용 기능의 브랜드 갈래: F1·F2, F3, A6 진행 중, 대화(메시지 요청·그만두기·브랜드 메뉴), keep·retrospective, view_report, 알림 경로, server_config, demo | 각 시험 + 시뮬레이터(대화 목록, 협업 탭) |
| 10 | "광고주" 문구(6.3.4) | 문구 시험 + 시뮬레이터 |
| 11 | 문서: CM의 앱 쪽 줄(14장 등), 대체됨 표시(6.4.2), 화면 관련 설계 줄(6.4.3 일부) | 문서 검토 |

### 9.2 `plans/2026-11-26-advertiser-merge-2-server.md` — 서버·DB (12 작업, 세션 하나, 통합 1 뒤)

| # | 작업 | 확인 |
|---|---|---|
| 1 | 사전 점검(6.1.1 1번, 읽기만) + 작업 큐가 모르는 이름을 어떻게 다루는지 확인 → 소유자 보고 | 보고서 |
| 2 | (소유자 확인 뒤, 있으면) 보관 중 브랜드 협업을 운영 명령으로 끝내기(6.1.1 2번) | `check-ledger` |
| 3 | 마이그레이션: 데이터 갱신만(6.1.1 3번), `advertiser-merge.db-spec`의 갱신 부분. 가드(4번)는 Task 10 끝에 별도 마이그레이션으로(M7) | `test:db`, 조율 세션 `migrate deploy` |
| 4 | `PATCH /me/role` 허용 목록, 시드 `010-0000-0002` | 단위·e2e·`seed-dev` 시험 |
| 5 | 탐색·추천·가시성·카드 상세(5.3, M11·M12) | e2e(discovery·recommendations·visibility·store-discovery) |
| 6 | 대화·신고·보관함·회고·지갑·업로드의 브랜드 갈래, 메시지 요청 | e2e |
| 7 | 협업 모듈: 단계 규칙 접기, 그만두기, 60일 멈춤 | 단위·e2e(collaborations) |
| 8 | 결제·정산: 브랜드 갈래, `readSnapshot` 옮기기, 수수료 키·`GET /config` | 가게 돈 e2e 기대값 불변 |
| 9 | 운영 명령·관리자 웹 읽기(6.6) | ops·admin 단위·e2e |
| 10 | production 휴면(서버 쪽) + 브랜드 모듈 4개 삭제 + 작업 등록 삭제 | 전체 단위·e2e, OpenAPI 경로 없음 시험 |
| 11 | OpenAPI 내보내기 + `gen-api.sh` + 앱 컴파일·시험 | `flutter analyze`·`flutter test`, 서버 전체 |
| 12 | 문서: CM 나머지 줄(6.4.1), 6.4.3 나머지, `CLAUDE.md` 제안 한 건(조율 세션에게) | 문서 검토 |

### 9.3 뒤의 계획 (이번에 쓰지 않음)

- "초안 검토 받기" — 가게 오퍼 판본의 선택 칸, 휴면 코드 재사용. 소유자 승인 뒤.
- 정리 마이그레이션 — 7장. 위 계획과 입찰 결정 뒤.

---

## 10. 소유자 질문 (짓는 것이 바뀌는 곳만, 추천은 첫 번째)

**소유자 답 (2026-11-26):** Q1 → (가) 칸 이름 유지(M18 그대로). Q4 → (가) 크리에이터가 보는 3인칭과 A1만(M2 그대로). 데모의 브랜드 화면(`DemoRole.brand`) → 지운다(통합 1 Task 9에 넣는다, 11장 보류에서 뺀다). 작업 트리의 남의 미커밋 변경 2개(`app/test/features/production/draft_upload_view_model_test.dart`, `app/lib/features/discovery/presentation/pages/campaign_detail_page.dart`) → 통합 1 계획 시작 때 버린다(두 파일 모두 통합 1이 지우는 파일; 9장 선행 조건의 "미커밋 변경 없음"은 이 둘을 버리는 것으로 채운다).
**조율 세션 판단(소유자가 고칠 수 있음):** Q2 → (가) 팝업도 가게와 같은 등록, 새 칸 없음. Q3 → (가) 크리에이터 협업 원칙의 브랜드용 문항은 이번엔 그대로 두고 쓰지 않는 값으로 남김.

1. **Q1 크리에이터 하단 메뉴 "관심"(03).** 지금 캠페인만 담아 통합 뒤 비게 된다.
   - (가) **[추천, M18]** 탭과 세 칸 이름을 그대로 두고 `보낸 관심` = 지원한 가게, `보낸 제안` = 내가 먼저 보낸 제안, `저장` = 빈 상태(문구 `[제안]`). 캔버스 모양을 지키고 서버는 목록 하나.
   - (나) 가게 카드에도 저장을 열어 `저장` 칸을 채운다. 탐색·프로필 Ruling 12·13(가게 카드는 하트·저장을 받지 않음)을 고쳐야 한다.
   - (다) 하단 메뉴에서 "관심"을 빼 네 칸으로. 가장 적게 짓지만 캔버스와 어긋난다.
2. **Q2 팝업 광고주.** (가) **[추천]** 가게와 같은 등록(주로 F7 직접 입력)으로 받고 새 칸 없음 / (나) 팝업 운영 기간 칸을 더하고 기간이 끝나면 공개를 내린다(새 마이그레이션·화면).
3. **Q3 크리에이터 협업 원칙의 브랜드용 문항**(희망 제작비 구간, 제품 체험 기간, 얼굴·대본 낭독). (가) **[추천]** 이번에는 그대로 두고 쓰지 않는 값으로 남김(캔버스 화면 그대로) / (나) 이번 앱 계획에서 문항을 숨김(화면 변경, `[제안]`).
4. **Q4 "광고주" 문구 범위.** (가) **[추천, M2]** 크리에이터가 보는 3인칭 "사장님"과 A1만 / (나) 광고주 본인 화면까지(`사장님 홈` → `광고주 홈` 등, 캔버스와 더 어긋남).

---

## 11. 보류

| 항목 | 이유 | 필요한 결정 |
|---|---|---|
| 정리 마이그레이션의 하드 삭제 범위 | 장부·결제 보관 의무와 소프트 삭제 행의 관계 [확인 필요] | 정리 판에서 |
| 서버 오류 문구 "가게 계정만 쓸 수 있어요." 등의 "광고주"화 | 화면에 보이는 경로를 아직 다 모르지 않았다 [확인 필요] | 통합 1 Task 10에서 목록을 만들고 Q4 답에 따라 |
| 알림함의 옛 브랜드 알림 행 | 눌러도 이동이 없을 뿐 해는 없다 | 정리 판에서 지울지 |
