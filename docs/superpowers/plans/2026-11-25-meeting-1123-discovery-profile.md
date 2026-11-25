# 11/23 회의 반영 (나) 탐색·프로필 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] **Step N**`) syntax for tracking.

**Goal:** 크리에이터가 활동 지역으로 "전국(지역 상관없음)"과 구·군을 고르고, 대표 게시물 한도를 3개로 줄이며, 사장님이 크리에이터를 눌러 공개 프로필(소개·대표 게시물 3개·블로그 바로가기, 성과 숫자 없음)을 보고, 크리에이터의 08 발견에서 가게 카드를 한 화면에 둘씩 본다.

**Architecture:** 서버는 `creator_profiles`에 열 셋(`nationwide`, `bio`, `naver_blog_id`)과 CHECK 제약을 더하는 마이그레이션 하나, 지역 정렬 공용 함수의 "전국" 분기, 대표 게시물 한도 상수와 노출 자르기, `recommendations` 모듈의 새 `GET /creators/:id/profile`(STORE만), 운영 명령 하나. 앱은 C1 프로필 화면(만들기·고치기), 대표 게시물 한도, 새 화면 `/store/creators/:id`와 진입점 셋, 앱 안 브라우저 포트(`url_launcher`의 `inAppBrowserView`), 08의 가게 짝 카드(앱만, 서버 변경 없음).

**Tech Stack:** 앞 계획들과 같다. **새 패키지 없음.** 웹뷰는 부록 A(소유자 승인 뒤에만).

**Spec:** `docs/superpowers/specs/2026-11-25-meeting-1123-discovery-profile-design.md` · 우선 규칙: `2026-11-11-collaboration-common-model.md`(단 이 설계가 고친 4·8·14·16장 줄은 설계가 우선, Task 12가 공통 모델에 옮김) · 관련: `2026-11-19-meeting-revision-design.md` 4·7장, `2026-11-11-portfolio-reels-bidding-design.md` B5

**선행 조건:** 공통 기반, 2~6번, 가게 흐름 개정, 11/19 회의 반영, 네이버 가게 찾기가 `main`에 있다.

**작업 수와 다음 계획(2026-11-25 R4-2 추가):** 이 계획은 **12개 작업 그대로**다. 소유자 지시("RSS로 블로그 사진 후보 가져오는 것도 설계에 넣어줘")로 설계 5-2장(R4-2 블로그 RSS 사진 후보)이 더해졌고, 그 작업 7개는 한 세션 크기를 넘지 않도록 **`docs/superpowers/plans/2026-11-25-meeting-1123-discovery-profile-2.md`로 나눴다.** 순서: **이 계획(T1~T12) → 계획 2(T1~T7)**, 계획 2는 이 계획이 모두 `main`에 들어간 뒤 새 세션에서 실행한다. 계획 2가 기대는 이 계획의 인터페이스: T1 `naver_blog_id`·`normalizeBlogId`, T3 `MAX_FEATURED_POSTS = 3`, T4 `clear-creator-text --field blog`, T7 대표 게시물 화면·`프로필 고치기`, T8 `InAppBrowser`. **이 계획의 작업은 이 인터페이스의 이름·모양을 계획 2와 맞게 유지한다**(바꾸면 계획 2의 해당 줄도 고친다).

**실행 방식(교차 검토 C-2):** 기본은 **직렬**이다. 같은 날 (가) 협업 규칙·(다) 관리자 웹 계획과 병렬로 돌리는 것은 **소유자가 승인한 worktree + 별도 테스트 스키마(`cora_test_pN`)일 때만** 한다(권장 짝은 (가)-1 ∥ 이 계획 하나). 같은 `main` 폴더·같은 개발 DB에서 둘 이상이 `schema.prisma`를 고치지 않는다. **`prisma migrate dev`를 쓰지 않는다**(남의 미커밋 모델을 끌어넣고, 개발 DB에 먼저 적용된 마이그레이션이 있으면 drift로 DB 리셋을 묻는다). 마이그레이션 SQL은 손으로 쓰거나 `prisma migrate diff --from-migrations … --to-schema-datamodel …`로 만들고, **적용은 조율 세션이 정한 순서로 `prisma migrate deploy`로만** 한다(아래 "겹치는 파일").

**구현 에이전트:** 코드를 쓰는 하위 에이전트는 **Sonnet 5.5, effort high**. 작업마다 구현 하나 + 검토 하나. 주 에이전트는 조율만 한다.

## 소유자 준비·승인이 필요한 단계

| 단계 | 무엇 | 없으면 |
|---|---|---|
| 시작 전 | 설계 10장 소유자 질문 1~4. 답이 없으면 추천대로 | 추천대로 진행 |
| Task 1 Step 4 | **DB 쓰기(`yarn prisma migrate deploy`, `yarn test:db`)는 조율 세션 허락 뒤** | 마이그레이션 SQL·`prisma generate`·타입 검사·DB 없는 시험까지만 하고 다음 작업으로 간다. 허락이 나면 몰아서 돌린다 |
| Task 4·11·12 | e2e·시뮬레이터용 서버(개발 DB) | 위와 같음. 시뮬레이터는 위젯 시험으로 대신하고 보고에 "시뮬레이터 못 봄" |
| 부록 A | `webview_flutter` 추가 | **소유자 승인 전에는 하지 않는다.** 의존성을 먼저 추가하지 않는다 |
| 계획 2(R4-2) | 블로그 RSS 사진 후보: 본인 확인 방식·사진 복사 허용(설계 소유자 질문 5·6), 새 패키지(`fast-xml-parser`·`undici`, 질문 7 — 기본은 들이지 않음), **실제 네이버 RSS 첫 호출(외부 호출 켜기, 계획 2 Task 7 Step 1)** | 이 계획에는 영향 없음. 계획 2 머리의 표를 따른다 |

## DB·마이그레이션 영향

- 마이그레이션 **하나**: `api/prisma/migrations/<타임스탬프>_creator_profile_region_bio_blog/migration.sql`
  - `ALTER TABLE "creator_profiles" ADD COLUMN "nationwide" BOOLEAN NOT NULL DEFAULT false;`
  - `ALTER TABLE "creator_profiles" ALTER COLUMN "region_sido" DROP NOT NULL;`
  - `ALTER TABLE "creator_profiles" ADD COLUMN "bio" TEXT, ADD COLUMN "naver_blog_id" TEXT;`
  - `ALTER TABLE "creator_profiles" ADD CONSTRAINT "creator_profiles_region_check" CHECK (("nationwide" AND "region_sido" IS NULL AND "region_sigungu" IS NULL) OR (NOT "nationwide" AND "region_sido" IS NOT NULL));`
- **SQL은 손으로 쓴다**(또는 `prisma migrate diff`로 만든 뒤 눈으로 고친다). `prisma migrate dev`는 쓰지 않는다(위 "실행 방식"). 폴더 이름의 시각은 (가)·(다) 마이그레이션과 **커밋 순서가 같게** 매긴다(병렬로 돌렸다면 합칠 때 이 폴더 이름을 조율 세션이 다시 매긴다).
- additive(열 추가, NOT NULL 해제는 완화). 새 테이블 없음 → RLS 변경 없음. 직접 SQL에 `public.` 쓰지 않음. 기존 행은 모두 제약을 만족한다(nationwide false, 시·도 있음). 데이터를 지우거나 고치지 않는다(대표 게시물 4번째도 지우지 않음).
- **`cora_test` 독점이 필요한 단계:** Task 1 Step 4(`test:db`), Task 3 Step 4(`test:db`), Task 4 Step 4(`test:e2e`), Task 12 Step 2(전체 `test:db`·`test:e2e`). 조율 세션이 허락한 시간에만, 다른 세션과 겹치지 않게.

## 겹치는 파일·인터페이스

| 파일·인터페이스 | 다른 계획 | 다루는 법 |
|---|---|---|
| `app/packages/cora_api/**`(생성물), `api/openapi`, `./scripts/gen-api.sh` | (가)-1(T3·T8), (가)-2(T6), (다) | **생성은 한 세션씩, 커밋 뒤 다음.** 시작 전 `git status`로 생성물의 미커밋 변경이 없는지 본다. 생성물은 손으로 합치지 않고 마지막에 한 번 다시 생성한다. (다)의 관리자 컨트롤러는 `@ApiExcludeController()`로 OpenAPI에서 빠지므로 (다)가 생성물을 바꾸지 않는다(교차 검토 I-8). 이 계획은 `GET /creators/:id/profile`이 생성 클라이언트에 들어와야 하므로 Task 4 뒤 Task 5 앞에 생성한다 |
| `api/src/ops/commands/command-specs.ts`, `ops.service.ts`, `ops.runner.ts`(`dispatch` switch와 보안 로그 `target`) | (가)-1(T7 `resolve-delivery`), (다)(`operator-*`, `post-note`, `OpsActor` 모양) | **새 운영 명령은 `spec` 한 항목 + `ops.service.ts` 메서드 + `ops.runner.ts`의 `dispatch` `case`가 한 벌이다.** `case`가 없으면 CLI·웹 모두 "모르는 명령이에요"로 거절된다. 세 계획이 같은 switch·같은 배열 끝을 고치므로 같은 시각에 고치지 않게 조율 세션이 순서를 정하고, 나중 계획이 앞 계획의 변경 위에 얹는다. (다)가 `OpsActor`·`execute`의 모양을 바꾸면 이 계획의 새 메서드도 그 모양을 받는다. (다)의 역할 표(`admin-roles.ts`)는 deny-by-default라 `clear-creator-text`가 표에 있어야 웹에서 쓸 수 있다 — 이 계획은 명령 이름·인자만 정하고 표는 (다)가 채운다 |
| `api/src/stores/stores.service.ts` | (가)-2 T6(`reservationRequired`를 내 가게·공개 가게 모델과 `PATCH`에 더함) | **같은 파일의 다른 함수.** 이 계획은 T2에서 `:92-101`의 사본 `regionTier`를 지우고 `:499-511`의 `listPublished`가 공용 함수를 쓰게 한다. (가)-2는 가게 모델 변환과 `update`(`:334`)를 고친다. 줄 단위 병합만 필요하고, 나중 계획이 앞 계획의 변경 위에 얹는다. (이 계획은 `stores` **테이블**과 가게 DTO를 고치지 않는다 — 설계 Ruling 4) |
| `AppRoutes.storeOfferNew(creatorId)`와 `extra` 모양 | (가)(A5 납품일 칸) | 이 계획은 호출만 한다. (가)가 모양을 바꾸면 (가)가 세 호출부(저장함·월드컵·프로필)를 고친다 |
| `api/prisma/schema.prisma`, `migrations/` | (가)-1(`OfferVersion` 납품일), (가)-2(`Conversation`·`Offer`·`Store`), (다)(`Operator` 등) | 서로 다른 모델이라 내용은 안 겹치지만 **마이그레이션 타임스탬프 순서**가 커밋 순서와 같아야 한다. **같은 폴더에서 둘 이상이 `schema.prisma`를 동시에 고치지 않는다.** `migrate dev` 금지, 적용은 조율 세션의 `migrate deploy`만. 병렬이면 worktree + 별도 테스트 스키마가 필수(소유자 승인) |
| `core/ui/swipe_deck/**`, 넘김 알림 `이유 남기기` | 11/23 후속 P3(속도·저장 큐)·P4(이유 남기기 제거) | Task 11은 `swipe_deck`을 고치지 않고 08 페이지·뷰모델에서만 다룬다. P4가 먼저 되면 짝 넘김의 이유 저장(Task 11)은 뺀다 |
| `app/lib/features/featured_posts/**` | 7번 포트폴리오(미실행) | 7번이 실행될 때 한도 3과 `hidden`을 전제로 한다 |
| `api/src/recommendations/card-details.*` | 7번 B5 | 7번이 브랜드 B5를 할 때 이 엔드포인트의 역할 검사를 넓힌다 |
| `creator_profiles`(블로그 열), `featured-post-rules.ts`, `featured_posts/**` 화면, `core/browser/in_app_browser.dart`, `ops.service.ts`의 `clearCreatorText` | **계획 2(R4-2, 이 계획 뒤)** | 계획 2가 이 계획 위에 얹는다(확인 열 둘·`NAVER_BLOG`·`source_url` 마이그레이션 따로, 대표 게시물 화면에 줄 하나·표지 하나, `blog` 지울 때 확인 열도). 이 계획은 계획 2를 위해 미리 아무것도 더하지 않는다 |
| `api/src/config/env.ts`, `integrations.module.ts`, `assert-no-fakes.spec.ts` | (가) C1(지금 고치는 중), 계획 2 T2(`BLOG_FEED_ADAPTER`) | 이 계획은 고치지 않는다. 계획 2는 (가) 커밋 뒤 |

## Global Constraints

앞 계획들의 Global Constraints가 모두 적용된다. 더해지는 것:

- **기존 화면 문구를 바꾸지 않는다.** 새 문구는 설계의 `[제안]` 문구 그대로 쓰고, 화면 텍스트 파일에서 `// [제안] 캔버스 밖(2026-11-25 설계)` 주석으로 묶는다. 예외: 대표 게시물 한도 숫자(설계 Ruling 6) — 문구 틀은 그대로, 숫자를 상수에서 만든다.
- 새 화면은 캔버스 시안 없이 `core/theme` 토큰과 `core/ui` 공용 위젯만 쓴다(색·모양 직접 값 금지).
- **화면 확인:** 앱 작업(Task 5~11)마다 iPhone 15 Pro 시뮬레이터(A45ED678-1E3E-44DB-A804-C7D5EEE74127) **한 대로만** 라이트·다크·글자 1.3배를 찍는다. 스크린샷은 `.superpowers/sdd/2026-11-25-meeting-1123-discovery-profile/shots/task<N>/`. 전화번호는 `010-0000-XXXX`만.
- **새 패키지·도구·이미지를 들이지 않는다.** openapi-generator jar를 새로 내려받아야 하면 멈추고 조율 세션에 알린다.
- 비밀값 파일(`api/.env`, `app/config/dev.json`)은 읽지 않는다.
- 내가 만든 파일만 `git add <경로>`(`-A`·`commit -a` 금지). 작업 트리의 남의 미커밋 변경(예: `app/test/features/production/draft_upload_view_model_test.dart`)은 건드리지 않는다.
- 시연 앱(`app/lib/features/demo/**`, `app/test/demo/**`)은 고치지 않는다.
- `main`에 바로 커밋, 한국어 conventional commit, 커밋 끝에 `Co-Authored-By`. push는 하지 않는다(계획 끝에 소유자 확인).
- 시험 이름은 영어 문장. 시각은 `Clock` 주입. 시험에는 손으로 쓴 `Fake*`.

## Review Focus

1. **전국 크리에이터의 정렬**: 같은 구·군(0) < 전국 = 같은 시·도(1) < 그 밖(2). 가게 지역이 없으면 모두 2. 다섯 곳(설계 2.1 표)이 같은 함수를 쓴다. (T2)
2. **DB 제약과 API 검사가 같은 규칙**: 전국이면 시·도·구·군이 null, 아니면 시·도 필수. 둘이 어긋나면 500이 난다. (T1)
3. **대표 게시물 4개였던 사람**: 남에게는 1~3만, 본인에게는 4번째가 `hidden`, 데이터 안 지움, 저장은 3개 이하만. (T3, T7)
4. **프로필에 성과가 새지 않음**: 응답 모델에 완료 협업·조회수·정산·좋아요 수가 없다. 차단·피하는 업종·본인은 404. STORE 아닌 역할은 403. (T4)
5. **블로그 주소로 다른 사이트를 열 수 없음**: 서버는 아이디만 받고 주소를 만든다. 앱은 `https://m.blog.naver.com/`만 연다. (T1, T8)
6. **소개 글로 연락처 우회**: URL·이메일·전화번호 모양 거부. 운영 명령으로 지울 수 있다. (T1, T4)
7. **짝 카드의 모호함**: 오른쪽·위·하트·저장은 받지 않는다. 넘김은 두 가게 모두. 되돌리기는 짝을 되살린다. 한쪽만 끝나면 한 장 카드. (T10, T11)
8. **글자 1.3배·다크·긴 가게 이름·소개 100자·게시물 0개** → 넘침 없음. (앱 작업)

---

## 파일 구조

| 곳 | 새 파일 / 바뀌는 파일 | 책임 |
|---|---|---|
| 서버 `api/prisma/` | `schema.prisma`(`CreatorProfile`), `migrations/<ts>_creator_profile_region_bio_blog/migration.sql` | 열·제약 |
| 서버 `api/src/creators/` | `creators.repository.ts`, `creators.service.ts`, `dto/{upsert-creator-profile.dto,creator-profile.model,featured-post.model}.ts`, `creator-text-rules.ts`(새: 소개·블로그 아이디 검사), `featured-post-rules.ts`, `featured-posts.repository.ts`, `featured-posts.service.ts` | 프로필 저장, 한도 |
| 서버 `api/src/common/regions.ts` | `regionTier`(전국 분기) | 정렬 공용 |
| 서버 `api/src/recommendations/` | `match-score.ts`, `recommendations.service.ts`, `card-details.{controller,service}.ts`, `dto/card-details.model.ts`(`CreatorPublicProfileModel`) | 점수, 표지, 프로필 |
| 서버 `api/src/applications/` | `recommendation.ts`, `applications.service.ts` | 지원자 점수·순서 |
| 서버 `api/src/stores/stores.service.ts` | 사본 `regionTier` 제거 | 공개 가게 목록 순서 |
| 서버 `api/src/ops/` | `commands/command-specs.ts` + 처리기 | `clear-creator-text` |
| 앱 `app/lib/core/browser/` | `in_app_browser.dart`(새) | 앱 안 브라우저 포트 |
| 앱 `features/creator_profile/` | `domain/*`, `data/*`, `presentation/{pages/creator_profile_setup_page,viewmodels/creator_profile_setup_view_model}.dart`, `presentation/creator_profile_text.dart`(새 문구) | C1 만들기·고치기 |
| 앱 `features/featured_posts/` | `domain/featured_post.dart`, `presentation/{featured_posts_text,pages/featured_posts_page,widgets/post_row,viewmodels/*}.dart` | 한도 3, 숨김 줄, "프로필 고치기" |
| 앱 `features/creator_public_profile/`(새) | `data/api_creator_public_profile_repository.dart`, `domain/{creator_public_profile,creator_public_profile_repository}.dart`, `presentation/{pages/creator_public_profile_page,viewmodels/creator_public_profile_view_model,creator_public_profile_text}.dart` | B5 |
| 앱 `features/store_interests/`, `store_discover/`, `store_home/`(지원자 목록) | 진입점 | B5 열기 |
| 앱 `features/discovery/` | `domain/creator_deck_item.dart`(새), `presentation/widgets/store_pair_card.dart`(새), `presentation/pages/creator_discovery_page.dart`, `presentation/viewmodels/creator_discovery_view_model.dart`, `presentation/creator_discovery_text.dart` | R13 |
| 앱 `features/store_browse/presentation/viewmodels/my_region.dart` | 전국이면 null | D2 표지 |
| 앱 `core/navigation/` | `app_routes.dart`, `app_router.dart` | `/store/creators/:id` |

---

### Task 1: 서버 — 크리에이터 프로필의 전국·구·군·소개·블로그 (스키마·마이그레이션·저장)

**Files:**
- Modify: `api/prisma/schema.prisma`(`CreatorProfile`), `api/src/creators/{creators.repository,creators.service}.ts`, `api/src/creators/dto/{upsert-creator-profile.dto,creator-profile.model}.ts`, 타입이 깨지는 호출부(`CreatorSummary.regionSido: string | null`을 받는 곳)
- Create: `api/prisma/migrations/<ts>_creator_profile_region_bio_blog/migration.sql`, `api/src/creators/creator-text-rules.ts`
- Test: `api/src/creators/creator-text-rules.spec.ts`, `api/src/creators/creators.service.spec.ts`, `api/test/db/creator-profile-region.db-spec.ts`(작성, 실행은 허락 뒤)

**Interfaces:**
- Prisma: `regionSido String? @map("region_sido")`, `nationwide Boolean @default(false)`, `bio String?`, `naverBlogId String? @map("naver_blog_id")`. CHECK는 마이그레이션 SQL(위 "DB 영향")에만, 스키마에 주석.
- `UpsertCreatorProfileDto`: `regionSido?: Sido`(이제 선택), `nationwide?: boolean`, `regionSigungu?`(그대로), `bio?: string`(`@MaxLength(100)`), `naverBlogId?: string`(`@MaxLength(60)`, 형식은 서비스가).
- `CreatorProfileModel`: `regionSido: string | null`, `nationwide: boolean`, `bio: string | null`, `naverBlogId: string | null`.
- `creator-text-rules.ts`: `normalizeBio(raw?: string | null): string | null`(앞뒤 공백 제거, 빈 값 null, 100자 초과·제어 문자·`https?://`·`www.`·이메일 모양·숫자 9자 이상(사이 `-`·공백·`.` 무시)이면 `AppError('VALIDATION_FAILED','소개에는 연락처나 주소를 넣을 수 없어요.')`, 길이·제어 문자는 기존 검사 문구 틀), `normalizeBlogId(raw?: string | null): string | null`(소문자, 앞뒤 공백 제거, 빈 값 null, `^[a-z0-9_-]{4,20}$` 아니면 `AppError('VALIDATION_FAILED','블로그 아이디를 확인해 주세요.')`), `blogUrlOf(id: string | null): string | null` = `https://m.blog.naver.com/${id}`.
- 서비스 `upsert`: `nationwide`면 `regionSido`·`regionSigungu`가 오면 400 "전국을 고르면 시·도를 함께 보낼 수 없어요.", 저장은 둘 다 null. 아니면 `regionSido` 필수(400 기존 문구 틀). 구·군은 빈 값이면 null.
- 타입 변경 `regionSido: string | null`이 깨는 곳(`creators.repository.ts:11` `CreatorSummary`, `regions.ts`·`match-score.ts`·`recommendation.ts`의 입력 타입)은 **이 작업에서는 컴파일만 되게** `nationwide` 필드를 통과시키고, 동작 규칙은 Task 2가 바꾼다(이 작업에서 정렬 시험은 그대로 통과해야 한다).

- [x] **Step 1: 실패하는 시험을 쓴다.** `creator-text-rules.spec.ts`: `it('trims the bio and turns blank into null')`, `it('rejects a bio over 100 characters')`, `it('rejects urls, emails and phone-like numbers in the bio')`, `it('accepts a bio with short numbers like 2 years')`, `it('lowercases the blog id and accepts letters digits dash underscore')`, `it('rejects a blog id with dots slashes or spaces')`, `it('builds the mobile blog url from the id')`. `creators.service.spec.ts`: `it('saves a nationwide creator with no sido or sigungu')`, `it('rejects sido together with nationwide')`, `it('still requires sido when not nationwide')`, `it('stores the sigungu trimmed and blank as null')`, `it('returns nationwide bio and blog id in the profile model')`. DB(`creator-profile-region.db-spec.ts`): `it('rejects a nationwide row that has a sido')`, `it('rejects a non-nationwide row without a sido')`, `it('keeps existing rows valid after the migration')`.
- [x] **Step 2: 실행해 실패를 본다.** `source ~/.nvm/nvm.sh && cd api && nvm use && yarn jest src/creators` → FAIL.
- [x] **Step 3: 구현.** 마이그레이션 SQL(손으로 씀. `migrate dev` 금지), 스키마, `yarn prisma generate`(DB 안 씀), DTO·모델·서비스·규칙 파일.
- [x] **Step 4: 통과를 본다.** `yarn jest src/creators && yarn jest src/common src/recommendations src/applications src/stores && yarn lint && yarn tsc --noEmit`. **조율 세션 허락 뒤에만** `yarn prisma migrate deploy`(개발 DB. 적용은 조율 세션이 정한 순서로 한 번에)와 `yarn test:db test/db/creator-profile-region.db-spec.ts`.
- [x] **Step 5: 검토 → 커밋.** `git add api/prisma api/src/creators <타입 수정 파일> api/test/db/creator-profile-region.db-spec.ts && git commit -m "feat: 크리에이터 프로필에 전국·소개·블로그 아이디를 더하고 시·도를 전국일 때 비움"`

**완료 기준:** 위 jest·lint·tsc 통과 출력, 검토 통과. DB 시험은 허락 뒤 통과 출력(허락 전이면 진행 기록에 "DB 시험 대기").

---

### Task 2: 서버 — 정렬·점수·표지에서 "전국"

**Files:**
- Modify: `api/src/common/regions.ts`, `api/src/recommendations/{match-score,recommendations.service}.ts`, `api/src/applications/{recommendation,applications.service}.ts`, `api/src/stores/stores.service.ts`(사본 `regionTier` 삭제, 공용 함수 사용)
- Test: `api/src/common/regions.spec.ts`(없으면 만든다), `api/src/recommendations/match-score.spec.ts`, `api/src/applications/recommendation.spec.ts`, `api/src/stores/stores.service.spec.ts`, `api/src/recommendations/recommendations.service.spec.ts`

**Interfaces:**
- `regionTier(store, creator: { regionSido: string | null; regionSigungu: string | null; nationwide: boolean }): 0 | 1 | 2` — 가게 시·도 없음 → 2, `creator.nationwide` → 1, 그 밖 지금 규칙.
- `regionMatch`: 전국이고 가게 시·도가 있으면 `{ sameSido: true, sameSigungu: false }`.
- `scoreApplicant`·`reasonsFor`: 전국은 같은 시·도 점수(+1), "같은 동네예요" 없음. `ApplicantFacts`에 `nationwide`.
- `otherSido`: 크리에이터가 전국이면 null.
- `stores.service.ts` `listPublished`: 공용 `regionTier` 사용(프로필 없으면 2).

- [x] **Step 1: 실패하는 시험.** `it('puts a nationwide creator in the same tier as a same-sido creator')`, `it('keeps same-sigungu creators ahead of nationwide creators')`, `it('puts everyone in the last tier when the store has no sido')`, `it('gives a nationwide creator the same-sido store score but not the sigungu score')`, `it('scores a nationwide applicant like a same-sido applicant without the neighborhood reason')`, `it('does not mark other-sido stores for a nationwide creator')`, `it('orders published stores by recency only for a nationwide creator')`, 사장님 전체 둘러보기 순서 `it('ranks applied then same sigungu then same sido or nationwide then others')`.
- [x] **Step 2: 실패를 본다.** `yarn jest src/common src/recommendations src/applications src/stores` → FAIL.
- [x] **Step 3: 구현.** 설계 2.2 Ruling 2·3 표대로.
- [x] **Step 4: 통과.** 같은 명령 + `yarn lint && yarn tsc --noEmit`.
- [x] **Step 5: 검토 → 커밋.** `git commit -m "feat: 전국 크리에이터를 지역 정렬과 점수에서 같은 시·도로 다루고 다른 시·도 표지를 붙이지 않음"`

**완료 기준:** jest·lint·tsc 통과 출력, 검토 통과.

---

### Task 3: 서버 — 대표 게시물 한도 3과 노출 자르기

**Files:**
- Modify: `api/src/creators/{featured-post-rules,featured-posts.repository,featured-posts.service,creators.service}.ts`, `api/src/creators/dto/{featured-post.model,replace-featured-posts.dto}.ts`
- Test: `featured-post-rules.spec.ts`, `featured-posts.service.spec.ts`, `api/test/db/featured-posts-limit.db-spec.ts`(작성, 실행은 허락 뒤)

**Interfaces:**
- `MAX_FEATURED_POSTS = 3`. 저장 4개 이상 → 400 `대표 게시물은 3개까지예요.`(같은 틀).
- 카드 재료(`listForCards`/`findCardSources`가 읽는 대표 게시물)는 `position <= MAX_FEATURED_POSTS`만.
- `FeaturedPostModel`에 `hidden: boolean`(본인 목록에서 `position > MAX`). 남에게 가는 모델에는 늘 false(그런 행이 안 나가므로).
- 본인 목록(`GET /creators/me/featured-posts`)은 살아 있는 행 전부.
- 인스타 가져오기의 남은 칸 계산이 서버에 있으면 `max(0, MAX − 개수)`.

- [x] **Step 1: 실패하는 시험.** `it('rejects saving four featured posts')`, `it('shows only the first three posts on cards for a creator who still has four')`, `it('returns the fourth post to its owner marked hidden')`, `it('keeps the first post copy unchanged')`, DB `it('does not delete the fourth post of an existing creator')`.
- [x] **Step 2: 실패를 본다.** `yarn jest src/creators src/recommendations` → FAIL.
- [x] **Step 3: 구현.**
- [x] **Step 4: 통과.** `yarn jest src/creators src/recommendations src/discovery && yarn lint && yarn tsc --noEmit`. 허락 뒤 `yarn test:db test/db/featured-posts-limit.db-spec.ts`와 기존 대표 게시물 DB·e2e 시험(숫자 4를 박은 것을 3으로 고친다).
- [x] **Step 5: 검토 → 커밋.** `git commit -m "feat: 대표 게시물 한도를 3개로 줄이고 이미 4개인 사람의 4번째는 본인에게만 숨김으로 보임"`

**완료 기준:** 통과 출력, 검토 통과.

---

### Task 4: 서버 — 사장님용 크리에이터 공개 프로필 API와 운영 명령

**Files:**
- Modify: `api/src/recommendations/{card-details.controller,card-details.service}.ts`, `dto/card-details.model.ts`, `api/src/ops/commands/command-specs.ts`(spec 한 항목), `api/src/ops/ops.service.ts`(`clearCreatorText`), `api/src/ops/ops.repository.ts`(해당 열을 null로 쓰는 함수), **`api/src/ops/ops.runner.ts`(`dispatch`의 `case 'clear-creator-text'`와 보안 로그 `target`에 `v.user` 추가)**, `api/openapi` 출력(있으면)
- Test: `card-details.service.spec.ts`, `api/test/creator-profile.e2e-spec.ts`(작성, 실행은 허락 뒤), `api/src/ops/ops.service.spec.ts`와 `api/src/ops/ops.runner.spec.ts`(없으면 만든다. 기존 명령 시험 방식)

**Interfaces:**
- `GET /creators/:id/profile` `operationId: getCreatorProfile` → `CreatorPublicProfileModel { creatorId; displayName; photoUrl: string|null; instagramHandle: string|null; followers: number|null; contentFocus: string|null; nationwide: boolean; regionSido: string|null; regionSigungu: string|null; tags: string[]; bio: string|null; blogUrl: string|null; posts: FeaturedPostModel[] }`. **완료 협업·조회수·정산·좋아요 수 필드를 두지 않는다**(시험이 키 목록을 못 박는다).
- 역할 STORE만(403 "가게 계정만 볼 수 있어요."), 내 가게를 `requireMyStore`로 읽어 업종을 얻는다. 가시성 `creatorVisibleTo(id, {userId, kind:'STORE', industry})`가 거짓이거나 프로필이 없으면 404 "크리에이터를 찾을 수 없어요.". 내 결정(넘김 등)은 보지 않는다(설계 Ruling 18). UUID가 아니면 `ParseUUIDPipe`로 400.
- 꼬리표는 카드가 쓰는 함수 그대로(원칙 없으면 `[]`), `posts`는 Task 3 규칙(1~3).
- 운영 명령 `clear-creator-text --user <uuid> --field bio|blog`: 해당 열을 null로, 기존 명령처럼 감사 기록(`OpsAuditLog`)과 확인 출력. 인자 `--user`는 `uuid` 종류, `--field`는 `text`이고 `bio`·`blog` 외 값은 서비스가 `OpsError`로 거절한다.
- **명령 한 벌(교차 검토 I-6):** `ops.runner.ts`의 `dispatch` switch는 `spec.name`으로만 분기하고 모르는 이름은 "모르는 명령이에요"로 거절하므로(`ops.runner.ts:79-125`), spec만 더하면 CLI도 관리자 웹도 동작하지 않는다. `execute`의 보안 로그 `target`은 `collaboration`·`payout`·`refund`·`payment`·`report`·`conversation`만 읽으므로(`ops.runner.ts:35-42`) `v.user`를 더해야 대상이 `OPS_COMMAND` 로그에 남는다.
- 시험은 서비스를 직접 부르지 않고 **`OpsRunner.execute`(파서를 거친 `ParsedOpsCommand`)를 거쳐** 부른다 — `case` 누락과 `target` 누락을 잡으려는 것이다.

- [x] **Step 1: 실패하는 시험.** `it('returns the public profile for a store owner')`, `it('has no performance fields in the response')`(키 목록 비교), `it('returns 404 for a creator who avoids the store industry')`, `it('returns 404 when blocked either way')`, `it('returns 404 for my own id')`, `it('shows a creator without principles to a store owner with empty tags')`, `it('ignores my pass decision')`, `it('returns 403 for brand and creator roles')`, `it('limits posts to three')`, `it('builds blogUrl from the blog id')`. ops(`OpsRunner.execute` 경유): `it('clears the bio through the runner and writes an audit log')`, `it('clears the blog id through the runner')`, `it('rejects an unknown field')`, `it('records the user id as the security log target')`, `it('is not rejected as an unknown command')`.
- [x] **Step 2: 실패를 본다.** `yarn jest src/recommendations src/ops` → FAIL.
- [x] **Step 3: 구현.**
- [x] **Step 4: 통과.** `yarn jest src/recommendations src/ops && yarn lint && yarn tsc --noEmit`. 허락 뒤 `yarn test:e2e test/creator-profile.e2e-spec.ts`.
- [x] **Step 5: 검토 → 커밋.** `git commit -m "feat: 사장님이 보는 크리에이터 공개 프로필 API와 소개·블로그 지우기 운영 명령 추가"`

**완료 기준:** 통과 출력(e2e는 허락 뒤), 검토 통과(Review Focus 4·6). 새 명령이 `dispatch`에 연결되어 있고 로그 `target`에 사용자 id가 남는 것을 `OpsRunner.execute` 시험 출력으로 보인다.

---

### Task 5: 앱 — 생성 클라이언트, C1 프로필 만들기·고치기(전국·구·군·소개·블로그)

**Files:**
- 생성: `./scripts/gen-api.sh` → `app/packages/cora_api/**`(겹치는 파일 표의 순서 규칙)
- Modify: `app/lib/features/creator_profile/{domain/creator_profile.dart,domain/creator_profile_repository.dart,data/api_creator_profile_repository.dart,presentation/pages/creator_profile_setup_page.dart,presentation/viewmodels/creator_profile_setup_view_model.dart}`, `app/lib/core/navigation/{app_routes,app_router}.dart`(고치기 모드 진입: 같은 경로 + `extra` 또는 `?edit=1`)
- Create: `app/lib/features/creator_profile/presentation/creator_profile_text.dart`(새 `[제안]` 문구만), `app/lib/features/creator_profile/domain/blog_id.dart`(붙여 넣은 주소에서 아이디 떼기, 순수 함수)
- Test: `app/test/features/creator_profile/…`

**Interfaces:**
- 도메인 `CreatorProfile`: `regionSido: String?`, `nationwide: bool`, `regionSigungu`, `bio`, `naverBlogId`.
- 뷰모델: 처음 열 때 `fetchMine()`이 있으면 값을 채운다(고치기). `시작하기` 켜짐 조건: 이름 + (전국 또는 시·도).
- 화면: 시·도 시트 맨 위 `[제안] 전국 (지역 상관없음)`(고르면 칸 값 `전국`, 구·군 칸 숨김), `[제안] 구·군 (선택)`(힌트 `[제안] 예: 성동구`, 20자), `[제안] 소개 (선택)`(여러 줄, `{n}/100`), `[제안] 네이버 블로그 (선택)`(힌트 `[제안] blog.naver.com/ 뒤의 아이디`). 서버 400 메시지는 해당 칸 아래에.
- `blogIdFrom(String input)`: `https://blog.naver.com/abc`, `m.blog.naver.com/abc/223…`, `abc` → `abc`. 다른 호스트면 입력 그대로(서버가 거절).

- [x] **Step 1: 실패하는 시험.** 뷰모델: `it('enables start with a name and nationwide')`, `it('clears the sigungu when nationwide is picked')`, `it('prefills the form when a profile exists')`, `it('sends nationwide without sido')`, `it('shows the server message under the bio field')`. 순수: `it('extracts the blog id from pasted naver urls')`. 페이지(라이트·다크): `it('shows the nationwide row first in the sido sheet')`, `it('hides the sigungu field for nationwide')`, `it('counts bio characters')`, `it('lays out without overflow at text scale 1.3 with a 100 character bio')`.
- [x] **Step 2: 실패를 본다.** `cd app && flutter test test/features/creator_profile` → FAIL.
- [x] **Step 3: 구현.** 생성 → 도메인·데이터 → 뷰모델 → 화면.
- [x] **Step 4: 통과.** `flutter analyze && flutter test`(전체. 남의 미커밋 변경 때문에만 실패하면 내 경로로 좁혀 보고).
- [x] **Step 5: 시뮬레이터.** iPhone 15 Pro(A45ED678) 한 대. C1 만들기(전국 고르기, 시·도+구·군), 고치기(값 채워짐) — 라이트·다크·1.3배. `shots/task5/`. 서버가 없으면(허락 전) 위젯 시험 렌더로 대신하고 "시뮬레이터 못 봄".
- [x] **Step 6: 검토 → 커밋.** `git add app/packages/cora_api app/lib/features/creator_profile app/lib/core/navigation app/test/features/creator_profile && git commit -m "feat: 크리에이터 프로필에서 전국·구·군·소개·블로그를 넣고 고칠 수 있게 함"`

**완료 기준:** `flutter analyze`·`flutter test` 통과 출력, 스크린샷(또는 못 본 이유), 검토 통과.

---

### Task 6: 앱 — 지역 표시의 "전국"과 D2 표지

**Files:**
- Modify: `app/lib/features/store_browse/presentation/viewmodels/my_region.dart`, 크리에이터 지역을 글로 보이는 곳(구현자가 `grep -rn "regionSido" app/lib`로 찾는다: `applicant_picks`, `store_home` 지원자 줄 등), `app/lib/features/discovery/domain/discovery_card.dart`(필요 시)
- Test: 해당 시험

**Interfaces:**
- `fetchMySido`: 프로필이 전국이면 null(설계 Ruling 3).
- 크리에이터 지역을 글로 보이는 곳: 전국이면 `[제안] 전국`.

- [x] **Step 1: 실패하는 시험.** `it('returns no sido for a nationwide creator so no region chip shows')`, 지역 글이 있는 곳마다 `it('shows 전국 for a nationwide creator')`. 찾은 곳이 없으면 그 사실을 진행 기록에 적고 `my_region` 시험만.
- [x] **Step 2~3: 실패 → 구현.** `flutter test test/features/store_browse test/features/store_home …`
- [x] **Step 4: 통과.** `flutter analyze && flutter test`.
- [x] **Step 5: 시뮬레이터.** 전국 크리에이터로 08 가게 카드·D2에 시·도 표지가 없는 것, 사장님 지원자 목록(전국 지원자) — 라이트·다크·1.3배. `shots/task6/`.
- [x] **Step 6: 검토 → 커밋.** `git commit -m "feat: 전국 크리에이터에게 다른 시·도 표지를 숨기고 지역 글을 전국으로 보임"`

**완료 기준:** 통과 출력, 스크린샷, 검토 통과.

---

### Task 7: 앱 — 대표 게시물 한도 3과 숨김 줄, "프로필 고치기" 링크

**Files:**
- Modify: `app/lib/features/featured_posts/domain/featured_post.dart`(`FeaturedPostLimits.maxPosts = 3`, `FeaturedPost.hidden`), `data/api_featured_posts_repository.dart`, `presentation/featured_posts_text.dart`(숫자를 `FeaturedPostLimits.maxPosts`에서 만든다: `intro`, `counter`, `pickRule`, `pickLimit` — **틀은 그대로**), `presentation/pages/featured_posts_page.dart`, `presentation/widgets/post_row.dart`, `presentation/viewmodels/{featured_posts_view_model,instagram_pick_view_model}.dart`, `creator_profile_setup_page.dart`의 `대표 게시물 n / 4` 줄
- Test: `app/test/features/featured_posts/…`(숫자 4를 박은 기존 시험을 상수 기준으로 고친다)

**Interfaces:**
- `hidden`인 줄: 흐린 모양(토큰의 꺼진 색), 줄 아래 `[제안] 이제 3개까지만 보여요. 하나를 빼 주세요.`. 4개인 동안 `저장하기` 꺼짐. 고르기 남은 칸 `max(0, 3 − n)`.
- 대표 게시물 화면 맨 아래 글자 링크 `[제안] 프로필 고치기` → Task 5의 고치기 모드. 기존 요소의 자리·문구는 그대로.

- [x] **Step 1: 실패하는 시험.** `it('shows the counter out of three')`, `it('says up to three in the intro and pick rule')`, `it('dims the fourth post and disables save while there are four')`, `it('enables save after removing the hidden post')`, `it('lets the instagram pick choose at most the remaining slots')`, `it('opens the profile edit screen from the edit link')`, `it('lays out without overflow at text scale 1.3 with four posts in dark mode')`.
- [x] **Step 2~3: 실패 → 구현.** `flutter test test/features/featured_posts test/features/creator_profile`
- [x] **Step 4: 통과.** `flutter analyze && flutter test`.
- [x] **Step 5: 시뮬레이터.** 0·3·4(숨김) 상태, 인스타에서 고르기 한도, `프로필 고치기` — 라이트·다크·1.3배. `shots/task7/`.
- [x] **Step 6: 검토 → 커밋.** `git commit -m "feat: 대표 게시물 화면을 3개 한도로 바꾸고 넘치는 게시물을 숨김으로 보임"`

**완료 기준:** 통과 출력, 스크린샷, 검토 통과.

---

### Task 8: 앱 — 사장님의 크리에이터 프로필 화면(B5)과 앱 안 브라우저 포트

**Files:**
- Create: `app/lib/core/browser/in_app_browser.dart`, `app/lib/core/browser/openable_link.dart`(`openableLink`을 옮겨 옴), `app/lib/features/creator_public_profile/{data,domain,presentation/{pages,viewmodels}}/…`, `creator_public_profile_text.dart`
- Modify: `app/lib/features/collaboration/presentation/link_launcher.dart`(`openableLink` 정의를 지우고 `export 'package:…/core/browser/openable_link.dart';` 한 줄. `ExternalLinkLauncher`는 그대로. 이 파일을 쓰는 세 화면은 고치지 않는다)
- Modify: `app/lib/core/navigation/{app_routes,app_router}.dart`(`/store/creators/:id`, `AppRoutes.storeCreator(id)`)
- Test: `app/test/core/browser/in_app_browser_test.dart`, `app/test/core/browser/openable_link_test.dart`, `app/test/features/creator_public_profile/…`

**Interfaces:**
- `abstract class InAppBrowser { Future<bool> open(Uri url); }`, `UrlLauncherInAppBrowser`(`launchUrl(url, mode: LaunchMode.inAppBrowserView)`, 예외·false → false), `inAppBrowserProvider`. 시험용 `FakeInAppBrowser`(연 주소 기록, 결과 지정).
- `openableLink(String? raw): Uri?`는 `core/browser/openable_link.dart`로 **옮긴다**(내용은 그대로: http·https만). 기존 `link_launcher.dart`는 이를 다시 내보내 세 화면의 import가 그대로 동작한다. `ExternalLinkLauncher`는 옮기지 않는다(설계 Ruling 19).
- `allowedBlogUrl(String? raw): Uri?` — `openableLink`를 먼저 통과시킨 뒤 `https`이고 호스트가 정확히 `m.blog.naver.com`이고 경로가 한 마디일 때만.
- 뷰모델 `CreatorPublicProfileViewModel`(`AsyncNotifier`, family: creatorId). 404는 별도 상태.
- 화면: 설계 4.3 순서·문구 그대로. `제안하기` → `AppRoutes.storeOfferNew(creatorId)`(저장함의 `_offerArgs`와 같은 `extra` 모양 — 필요하면 저장함의 함수를 공용으로 옮긴다).

- [x] **Step 1: 실패하는 시험.** 포트: `it('opens only https m.blog.naver.com urls')`, `it('returns false when launching throws')`. 옮긴 검사: `it('accepts http and https links and rejects other schemes')`(옮기기 전 시험이 있으면 그대로 옮긴다), `it('still lets the collaboration link launcher export openableLink')`, `it('rejects a blog url that passes openableLink but is not m.blog.naver.com')`. 뷰모델: `it('loads the profile')`, `it('exposes not found for a 404')`, `it('retries after a failure')`. 페이지(라이트·다크): `it('shows name handle region tags bio and three posts')`, `it('shows 전국 for a nationwide creator')`, `it('shows the empty bio text')`, `it('hides the posts section when there are none')`, `it('opens the blog in the in-app browser')`, `it('shows an error when the blog cannot open')`, `it('opens the offer screen with the creator filled in')`, `it('has no performance numbers on screen')`, `it('lays out without overflow at text scale 1.3 with a 100 character bio')`, `it('labels each post for screen readers')`.
- [x] **Step 2~3: 실패 → 구현.** `flutter test test/core/browser test/features/creator_public_profile`
- [x] **Step 4: 통과.** `flutter analyze && flutter test`.
- [x] **Step 5: 시뮬레이터.** 라우트로 직접 열어(진입점은 Task 9) 프로필 — 일반·전국·소개 없음·게시물 없음·404, `블로그 보기`가 앱 안(SFSafariViewController)에서 열리고 "완료"로 돌아오는 것 — 라이트·다크·1.3배. `shots/task8/`.
- [x] **Step 6: 검토 → 커밋.** `git commit -m "feat: 사장님이 보는 크리에이터 프로필 화면과 앱 안 브라우저로 블로그 열기 추가"`

**완료 기준:** 통과 출력, 스크린샷(블로그 앱 안 열림 포함), 검토 통과(Review Focus 4·5).

---

### Task 9: 앱 — 프로필 진입점 셋(저장함·전체 둘러보기·지원자 목록)

**Files:**
- Modify: `app/lib/features/store_interests/presentation/{pages/store_interests_page.dart,store_interests_text.dart}`(`_openProfile`, `creatorDetailSoon` 삭제), `app/lib/features/store_discover/presentation/{pages/store_discover_page.dart,widgets/featured_post_card.dart}`(`onOpenDetail`), `app/lib/features/store_home/presentation/pages/store_applicants_page.dart`(줄의 이름·사진 탭)
- Test: 해당 시험

**Interfaces:**
- 저장함 줄 탭·`프로필` 버튼 → `AppRoutes.storeCreator(id)`(`extra: AppRoutes.stacked`).
- 전체 둘러보기 카드: `FeaturedPostViewer.onOpenDetail`을 준다(아래 45% 덮개, 게시물이 하나면 카드 전체 — 브랜드 01과 같은 규칙). 위쪽 탭은 지금처럼 게시물 넘기기.
- 지원자 줄: 이름·사진 탭 → 프로필. `오퍼 보내기` 버튼은 그대로.
- 돌아오면 저장함은 지금처럼 새로 읽는다.

- [x] **Step 1: 실패하는 시험.** `it('opens the creator profile from a saved row')`, `it('opens the creator profile from the profile button on a sent heart row')`, `it('opens the profile when the bottom overlay of a discover card is tapped')`, `it('still moves to the next post when the top half is tapped')`, `it('opens the profile for a single-post card anywhere')`, `it('opens the profile from an applicant name')`, `it('keeps the offer button on applicant rows')`. 기존 `준비 중` 기대 시험은 지운다.
- [x] **Step 2~3: 실패 → 구현.** `flutter test test/features/store_interests test/features/store_discover test/features/store_home`
- [x] **Step 4: 통과.** `flutter analyze && flutter test`.
- [x] **Step 5: 시뮬레이터.** 세 진입점에서 프로필로 갔다 돌아오기, 둘러보기 위·아래 탭 구분 — 라이트·다크·1.3배. `shots/task9/`.
- [x] **Step 6: 검토 → 커밋.** `git commit -m "feat: 저장함·전체 둘러보기·지원자 목록에서 크리에이터 프로필을 엶"`

**완료 기준:** 통과 출력, 스크린샷, 검토 통과.

---

### Task 10: 앱 — 가게 짝 묶기와 짝 카드 위젯(R13)

**Files:**
- Create: `app/lib/features/discovery/domain/creator_deck_item.dart`, `app/lib/features/discovery/presentation/widgets/store_pair_card.dart`
- Modify: `app/lib/features/discovery/presentation/creator_discovery_text.dart`(`[제안]` 문구)
- Test: `app/test/features/discovery/creator_deck_item_test.dart`, `store_pair_card_test.dart`

**Interfaces:**
- `sealed class CreatorDeckItem` — `SingleCard(DiscoveryCard card)`, `StorePair(StoreCard first, StoreCard second)`. `List<CreatorDeckItem> pairStores(List<DiscoveryCard> cards, Set<DiscoveryTarget> done)`: 끝난 카드는 빼고, 가게 카드를 나온 차례로 둘씩 묶어 첫 가게 자리에 둔다. 짝 중 하나가 끝났으면 남은 하나는 `SingleCard`. 홀수의 마지막 가게는 `SingleCard`. 캠페인은 그대로. 같은 입력이면 같은 출력(순수).
- `StorePairCard({first, second, onOpenStore(StoreCard)})`: 설계 6.3 모양. 토큰은 `CoraRadius`, `CoraShadows.swipeCard`, `CoraWorldCupTokens.scrim`/`scrimStops`(월드컵 위젯은 고치지 않는다). 반쪽 사진 `Hero(CoraHeroTag.of('store', id))`. 맨 위 표지 `[제안] 마음에 드는 가게를 눌러 보세요`. 시맨틱스: 전체 `[제안] 가게 두 곳`, 반쪽 버튼(라벨 이름·보상 줄·시·도, 힌트 `[제안] 두 번 눌러 가게 자세히 보기`).

- [x] **Step 1: 실패하는 시험.** `it('pairs store cards in order and leaves campaigns alone')`, `it('keeps an odd last store as a single card')`, `it('turns a pair with one finished store into a single card')`, `it('drops a pair when both stores are finished')`, `it('is stable for the same input')`. 위젯(라이트·다크): `it('shows two stores with name reward line and region chip')`, `it('calls onOpenStore with the tapped half')`, `it('exposes two buttons for screen readers')`, `it('ellipsizes long names at text scale 1.3 without overflow')`, `it('keeps each half taller than 44')`.
- [x] **Step 2~3: 실패 → 구현.** `flutter test test/features/discovery`
- [x] **Step 4: 통과.** `flutter analyze && flutter test`.
- [x] **Step 5: 시뮬레이터.** 이 작업은 위젯만이라 시험용 화면 대신 Task 11에서 함께 찍는다. 위젯 시험 렌더(라이트·다크·1.3배) 골든 없이 넘침 검사만.
- [x] **Step 6: 검토 → 커밋.** `git commit -m "feat: 크리에이터 발견의 가게 카드를 둘씩 묶는 규칙과 짝 카드 위젯 추가"`

**완료 기준:** 통과 출력, 검토 통과. (화면 확인은 Task 11)

---

### Task 11: 앱 — 08에 짝 카드 붙이기(손동작·둘 다 넘김·되돌리기)

**Files:**
- Modify: `app/lib/features/discovery/presentation/pages/creator_discovery_page.dart`, `app/lib/features/discovery/presentation/viewmodels/creator_discovery_view_model.dart`, `creator_discovery_text.dart`
- Test: `app/test/features/discovery/creator_discovery_view_model_test.dart`, `creator_discovery_page_test.dart`

**Interfaces:**
- 덱 항목은 `CreatorDeckItem`. 짝이 맨 위일 때 `accepts`: `pass`만 받는다. 받지 않은 밀기·버튼(하트·저장) → 제자리 + 알림 `[제안] 두 가게 중 하나를 눌러 골라 주세요.` 덱의 `onTap`은 짝에서는 아무것도 안 한다(반쪽이 처리).
- 뷰모델 `passPair(StorePair)`: `decide(first, pass)` 뒤 `decide(second, pass)`. 두 번째 실패 → 첫 번째는 남기고 던진다(덱이 짝을 제자리로, `pairStores`가 남은 가게를 한 장으로). 알림은 지금 넘김 문구 하나, 상태에 `lastPair`(두 대상)를 기록.
- 이유 남기기: 짝 넘김 알림에서 고른 이유를 두 대상에 저장(11/23 후속 P4가 먼저 들어와 `이유 남기기`가 없으면 이 줄은 하지 않는다).
- `undoLast`: `lastPair`가 있으면 서버 되돌리기를 최대 두 번, 돌아온 대상이 짝의 가게일 때만 `done`에서 뺀다. 첫 대상이 짝이 아니면 지금 규칙대로 그 카드만 되살리고 멈춘다.
- 반쪽 탭 → `AppRoutes.creatorStore(id)`(D2). D2에서 지원·넘김 뒤 돌아오면 지금 08이 D2 결과를 반영하는 방식 그대로(구현자가 확인해 진행 기록에 적는다).

- [x] **Step 1: 실패하는 시험.** 뷰모델(`FakeDiscoveryRepository`·`FakeStoreBrowseRepository`): `it('passes both stores of a pair')`, `it('keeps the first pass when the second fails and leaves one store card')`, `it('undoes a pair pass with two server undos')`, `it('restores only one store when the second undo returns nothing')`, `it('saves the pass reason to both stores')`. 페이지: `it('springs back a right swipe on a pair and shows the hint')`, `it('springs back the heart and save buttons on a pair')`, `it('passes both with the pass button')`, `it('opens the tapped store detail')`, `it('still applies with a right swipe on a single store card')`, `it('lays out a pair without overflow at text scale 1.3 in light and dark')`.
- [x] **Step 2~3: 실패 → 구현.** `flutter test test/features/discovery`
- [x] **Step 4: 통과.** `flutter analyze && flutter test`.
- [x] **Step 5: 시뮬레이터.** 가게 4·3개가 섞인 오늘 목록(가짜 데이터·개발 서버)으로 짝 카드, 반쪽 탭 → D2 → 돌아오기, 왼쪽 밀기 둘 다 넘김 → 되돌리기, 오른쪽 밀기 거부 알림, VoiceOver로 반쪽 읽기 — 라이트·다크·1.3배. `shots/task11/`.
- [x] **Step 6: 검토 → 커밋.** `git commit -m "feat: 크리에이터 발견에서 가게를 한 화면에 둘씩 보이고 하나를 눌러 고르게 함"`

**완료 기준:** 통과 출력, 스크린샷, 검토 통과(Review Focus 7).

---

### Task 12: 문서 개정 줄, 전체 시험, 시뮬레이터 한 바퀴, 마무리

**Files:**
- Modify: `docs/superpowers/specs/2026-11-11-collaboration-common-model.md`(4장 "전국", 8장·16장 "대표 게시물 3개", 14장 "B5 사장님용 앞당김" — 각 줄에 "2026-11-25 개정(11/23 회의 (나))", 이 묶음의 줄만), `2026-11-19-meeting-revision-design.md`(머리 한 줄 + 7장 숫자), `2026-11-11-portfolio-reels-bidding-design.md`(머리 한 줄: B5 사장님용은 이 설계로 먼저 만듦, 성과 숫자 없음), `.superpowers/sdd/2026-11-25-meeting-1123-discovery-profile/progress.md`, 이 계획의 체크박스
- Create: `.superpowers/sdd/2026-11-25-meeting-1123-discovery-profile/final-report.md`

- [x] **Step 1: 문서.** 위 개정 줄. 다른 묶음((가)·(다))이 같은 문서에 단 줄은 건드리지 않는다. `docs:` 커밋 하나.
- [x] **Step 2: 전체 시험.** `cd api && yarn lint && yarn tsc --noEmit && yarn jest`, 허락 뒤 `yarn test:db && yarn test:e2e`. `./scripts/gen-api.sh` 뒤 생성물에 변화 없음 확인. `cd app && flutter analyze && flutter test`.
- [x] **Step 3: 시뮬레이터 한 바퀴.** iPhone 15 Pro(A45ED678) 한 대, 가짜 어댑터 서버. 크리에이터: C1 전국 만들기 → 대표 게시물 3개 → 프로필 고치기(소개·블로그) → 08 짝 카드. 사장님: 둘러보기 카드 아래 탭 → 프로필 → 블로그 보기(앱 안) → 완료 → 제안하기(A5 열림까지). 라이트·다크·1.3배. `shots/final/`과 `shots/final/compare.md`(새 화면은 "캔버스 없음 — [제안] 문구 목록"으로). **(실행 메모 2026-11-26: `블로그 보기` 앱 안 브라우저는 이번엔 못 엶 — 0090이 0001의 지원자도 아니고 오늘 하루 목록에도 없음. 나머지는 `shots/final/compare.md`.)**
- [x] **Step 4: 최종 보고.** `final-report.md`: 커밋 목록, Ruling 이행 여부(Ruling 1~19. 20~27은 계획 2), 계획 2가 기대는 인터페이스(머리 "작업 수와 다음 계획")가 그대로인지, `[제안]` 문구 전체 목록(나중에 캔버스에 반영할 것), 못 한 확인, 조율 세션에 DB 반납 알림, push 여부를 소유자에게 묻는 한 줄.
- [x] **Step 5: 커밋.** `git commit -m "docs: 11/23 회의 (나) 탐색·프로필 반영을 공통 모델과 관련 설계에 적고 진행 기록 마무리"`

**완료 기준:** 전체 시험 통과 출력, 시뮬레이터 대조표, 최종 검토(opus) 통과. 이 계획의 완료는 R4-2를 포함하지 않는다(R4-2의 완료 기준은 계획 2 Task 7).

---

## 부록 A (소유자 승인 뒤에만): Cora 화면 안에 블로그 끼워 넣기

**승인 전에는 하지 않는다. `pubspec.yaml`에 먼저 추가하지 않는다.**

- 패키지: `webview_flutter`(flutter.dev 공식). iOS는 WKWebView, Android는 시스템 WebView.
- 할 일: `InAppBrowser` 포트에 `EmbeddedBlogView` 위젯(높이 고정, 아래로 끌면 전체 화면) 하나를 더하고, 프로필(Task 8)의 `블로그 보기` 아래에 미리 보기 칸을 둔다. 탐색은 `m.blog.naver.com/{아이디}`와 그 아래 경로로만 허용하고 다른 호스트로 가면 앱 안 브라우저(Task 8)로 넘긴다. 자바스크립트로 페이지 내용을 읽지 않는다(크롤링 아님).
- 승인 때 확인할 것: 앱 크기 증가, iOS·Android 빌드, 네이버 모바일 블로그가 웹뷰에서 로그인·앱 열기 유도를 하는지 [확인 필요].
