# SNS 성과 트래킹 2단계(연결 관리) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 틱톡·스레드 계정의 연결·해제·토큰 갱신·상태 관리·플랫폼 해제/삭제 콜백·플랫폼 게이트와 새 형식(`TIKTOK_VIDEO`·`THREADS_POST`)을 서버에 만들어, 오퍼 → 연결 → 수락 → 제출 → 지표 읽기가 가짜 어댑터로 끝까지 돈다.

**Architecture:** 순수 규칙(게이트·형식→플랫폼·링크·수락 조건·Meta 서명)은 `core/integrations/platform-metrics/`와 각 기능의 rules 파일에 둔다. 연결 관리는 `matching/sns-metrics/`의 새 `SnsConnectionsService`(저장소 → 서비스 → 컨트롤러)가 맡고, 지표 읽기(`SnsMetricsService`)는 읽기 전에 그 서비스의 `ensureFresh`를 부른다. 오퍼·제출·정산은 `sns-metrics` barrel과 전역 `SnsPlatformGate`로만 닿는다. 인스타그램은 옛 길 그대로다.

**Tech Stack:** NestJS 11, Prisma 6.19(Postgres, Supabase 원격 `public`/`cora_test`), BullMQ(`JobScheduler.repeatDaily`), Jest(단위·db·e2e), Flutter 생성 클라이언트(`./scripts/gen-api.sh`).

**Spec:** `docs/superpowers/specs/2026-12-05-sns-metrics-tracking-step2-design.md` (1장 Q1~Q6 모두 (가), 2장 Ruling 1~20, 11장 B1~B9가 앞 장보다 우선). 배경: 1단계 설계 `docs/superpowers/specs/2026-11-23-sns-metrics-tracking-step1-design.md`, API 조사 `docs/integrations/sns-metrics-apis.md`.

## Global Constraints

- CLAUDE.md 전부. 한국어 주석("왜"), 영어 테스트 이름, controller → service → repository, Prisma는 repository에서만, 시각은 `Clock`, 테스트는 손으로 쓴 `Fake*`, 비밀 파일(`api/.env`, `app/config/dev.json`) 읽지 않음, 스크립트에서 `.env`를 `dotenv`로 불러오지 않음.
- 새 표 없음. 마이그레이션 직접 SQL에 `public.` 금지, `prisma migrate reset` 금지, applications·offers의 Prisma 밖 부분 인덱스를 DROP하는 줄이 생기면 지운다.
- **DB 명령(`yarn test:db`, `yarn test:e2e`, `yarn prisma migrate *`)은 컨트롤러가 디스패치에 "cora_test 배정됨"이라고 적은 작업에서만.** `yarn prisma generate`도 컨트롤러가 허락한 때만(다른 세션의 e2e와 겹치면 사고 — 1단계 기록). 개발 DB(`public`) 적용은 하지 않는다(조율 세션 몫).
- 무거운 시험은 한 번에 하나. e2e는 suite 하나씩 순서대로(`yarn test:e2e test/<file>`), `caffeinate -i`. 원격 DB 일시 오류(P1001, 53100, 연결 풀 시간 초과)면 실패한 suite만 `--runInBand`로 한 번 다시, 또 실패하면 멈추고 보고.
- 서버를 띄우면 포트 3100.
- **인스타그램 옛 길을 바꾸지 않는다**: `/instagram/*`, `instagram_connections`, `InstagramService.assertNoPerViewInProgress`, `needsInstagram`의 뜻, `VIA_LEGACY_VIEW_COUNT = ['INSTAGRAM']`, 기존 인스타그램 e2e 줄.
- 새 연결·콜백 경로의 플랫폼은 `TIKTOK`·`THREADS`뿐(경로 값은 소문자 `tiktok`·`threads`, 그 밖은 404).
- 정확한 새 문구(서버 메시지, 그대로 쓴다):
  - 게이트 닫힘(연결): `아직 연결할 수 없는 플랫폼이에요.`
  - 게이트 닫힘(조회수 수당): `아직 조회수 수당을 쓸 수 없는 형식이에요.`
  - state 실패: `연결을 다시 시작해 주세요.`
  - 계정 주인 다름: `이미 다른 크리에이터가 연결한 계정이에요.`
  - 진행 중 해제: `진행 중인 협업이 있어 지금은 연동을 해제할 수 없어요.`
  - 진행 중 교체: `진행 중인 협업이 있어 지금은 다른 계정으로 바꿀 수 없어요.`
  - 연결 없음(해제·조회): `연결된 계정이 없어요.`
  - 계정 아이디 형식: `계정 아이디는 영문, 숫자, 점, 밑줄만 쓸 수 있어요.`
  - 수락 막힘: `틱톡 계정을 연결하면 수락할 수 있어요.` / `스레드 계정을 연결하면 수락할 수 있어요.` (인스타그램은 지금 문구 그대로)
  - 제출 연결 없음: `틱톡 계정을 먼저 연결해 주세요.` / `스레드 계정을 먼저 연결해 주세요.`
  - 제출 재연결 필요: `틱톡 계정을 다시 연결해 주세요.` / `스레드 계정을 다시 연결해 주세요.`
  - 제출 일시 오류(503): `지금은 게시물을 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요.`
  - 재사용 금지: `이미 다른 협업에 쓰인 게시물이에요.`
  - 콜백 서명 틀림(401): `요청의 서명이 올바르지 않아요.`
  - 알림 형식 이름: `TIKTOK_VIDEO: '틱톡 영상'`, `THREADS_POST: '스레드 글'`
- 지금 문구 재사용: `크리에이터 계정만 쓸 수 있어요.`(403), `내 계정의 게시물만 제출할 수 있어요.`(409), `링크 형식을 확인해 주세요.`(400).
- 갱신 기준값: 틱톡 access 남은 시간 < 2시간, 인스타그램·스레드 access 남은 시간 < 7일, 틱톡 refresh token 남은 시간 < 30일(하루 작업만). 갱신 작업 `sns-token-refresh`, 한국 시간 04시, jobKey `sns-token-refresh-daily`.
- 삭제 확인 코드: `randomBytes(16).toString('hex')`(32자).
- 커밋: 경로 지정 커밋만(`git add <내 파일> && git commit -m "…" -- <내 파일>`), `git add -A`·`stash`·`reset`·`checkout --`·`restore`·브랜치 금지. 메시지는 각 작업에 적힌 한국어 conventional commit + `Co-Authored-By: <실제 모델 이름> <noreply@anthropic.com>`. push 금지.

## Review Focus

1. **틱톡 갱신 경쟁:** 두 작업(스냅샷과 하루 갱신)이 같은 연결을 동시에 갱신하면 늦은 쪽은 옛 refresh token으로 `SnsTokenExpiredError`를 받는다 — 연결을 `NEEDS_RECONNECT`로 만들지 말고 다시 읽어 새 토큰을 써야 한다. → Task 3 시험 `treats an expired-refresh error as a lost race when the stored token already changed`.
2. **토큰 누출:** 연결 완료·갱신·해제·콜백의 오류 응답·로그(`Logger`와 `console`)·반환값에 토큰이 실리지 않는다. 포트가 `Error`가 아닌 값(토큰이 든 문자열)을 던져도 같다. → Task 3 시험 `never puts tokens in results, logs, console output or thrown errors`.
3. **다른 사람·다른 플랫폼의 state:** 크리에이터 B가 A의 state로 완료하거나, 틱톡 state로 스레드 완료를 부르면 400이다. → Task 3 시험 두 개.
4. **같은 게시물의 다른 주소:** `threads.net`과 `threads.com`, 틱톡 `@아무이름/video/{같은 id}`는 같은 `postKey`라 두 번째 협업 제출이 409다. → Task 6 e2e `rejects the same TikTok video submitted under a different @user path`.
5. **게이트를 닫았을 때 진행 중 협업:** `SNS_PLATFORMS_ENABLED`에서 틱톡을 빼면 이미 `COUNTING`인 틱톡 협업의 스냅샷은 null(→ 3일 캡처 규칙)이고 서버가 던지지 않는다. → Task 4 시험 `returns NO_CONNECTION without calling the platform when the platform gate is closed`.

---

## 작업 순서와 DB

T1(SQL·generate까지, db-spec은 배정 뒤) → T2 → T3 → T4 → T5(DB) → T6(DB) → T7(문서). T1 검토 통과 뒤 컨트롤러가 조율 세션에 개발 DB 적용을 요청한다. `yarn test:db`·`yarn test:e2e`는 실행기가 `cora_test`에 `migrate deploy`를 먼저 하므로 배정 없이 돌리지 않는다.

---

### Task 1: 스키마·마이그레이션과 새 형식의 자리

**Files:**
- Modify: `api/prisma/schema.prisma` (`enum ContentFormat`에 `TIKTOK_VIDEO`, `THREADS_POST`; `model SnsConnection`에서 `@@unique([platform, externalAccountId])`를 지우고 위에 "부분 유일 인덱스 `sns_connections_live_account_key`는 Prisma 밖(마이그레이션 20261205090000)" 주석; `model Collaboration` 위에 `collaborations_sns_post_key` 같은 주석)
- Create: `api/prisma/migrations/20261205090000_sns_connection_management/migration.sql`
- Modify: `api/src/collab/production/production-rules.ts` (`pieceKindFor`)
- Modify: `api/src/core/notifications/notification-catalog.ts` (`FORMAT_LABEL`)
- Test: `api/src/collab/production/production-rules.spec.ts`, `api/src/core/notifications/notification-catalog.spec.ts`(있는 파일에 더하기), `api/test/db/sns-metrics.db-spec.ts`

**Interfaces:**
- Produces: Prisma `ContentFormat`에 `'TIKTOK_VIDEO' | 'THREADS_POST'`. DB 인덱스 이름 `sns_connections_live_account_key`, `collaborations_sns_post_key`(Task 3·6의 P2002 판별이 이 이름을 쓴다).

- [ ] **Step 1: 기존 인덱스 이름 확인** — `grep -n "external_account_id" api/prisma/migrations/20261123140000_sns_connections/migration.sql`로 지울 유일 인덱스의 실제 이름을 본다(설계 3장의 `sns_connections_platform_external_account_id_key`와 다르면 실제 이름을 쓴다).
- [ ] **Step 2: 마이그레이션 SQL 작성** — 설계 3장의 SQL 그대로(`ALTER TYPE "content_format" ADD VALUE IF NOT EXISTS` 두 줄, 옛 유일 인덱스 `DROP INDEX IF EXISTS`, 부분 유일 인덱스 두 개). `public.` 없음.
- [ ] **Step 3: 스키마 고치기**, 그리고 SQL과 스키마가 맞는지 `yarn prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script`는 섀도 DB가 필요하므로 **돌리지 않는다**. 대신 `yarn prisma validate`.
- [ ] **Step 4: 컨트롤러 허락을 받은 뒤 `yarn prisma generate`**(디스패치에 "generate 허락"이 없으면 보고하고 멈춘다).
- [ ] **Step 5: 형식 자리의 실패 시험** — `production-rules.spec.ts`: `it('maps a TikTok video to a video piece and a Threads post to a text-and-photo piece')` → `pieceKindFor('TIKTOK_VIDEO') === 'VIDEO'`, `pieceKindFor('THREADS_POST') === 'BLOG'`. 알림: `it('names the TikTok and Threads formats in offer copy')` → 형식 이름이 `틱톡 영상`·`스레드 글`로 들어간 문장(카탈로그에서 `{형식}`을 쓰는 알림 하나를 골라 단정).
- [ ] **Step 6: 시험 실패 확인** — `yarn jest src/collab/production/production-rules.spec.ts src/core/notifications` → FAIL.
- [ ] **Step 7: 구현** — `pieceKindFor`에 두 case, `FORMAT_LABEL`에 두 줄.
- [ ] **Step 8: 전체 tsc** — `yarn tsc --noEmit -p tsconfig.json` → 오류 0. 새 enum 값 때문에 깨지는 `switch`가 더 있으면 같은 규칙(틱톡=영상, 스레드=글)으로 고치고 보고서에 적는다.
- [ ] **Step 9: db-spec 시험 작성**(`api/test/db/sns-metrics.db-spec.ts`에 더함): `it('lets another creator connect an account whose earlier connection was revoked')`(A의 행을 `REVOKED`로 바꾼 뒤 B가 같은 `(TIKTOK, ext-1)` 생성 성공), `it('still rejects two live connections to the same account')`(P2002, `meta`를 단정에 그대로 찍어 Task 3가 쓸 모양을 고정: `meta.target`이 열 배열인지 인덱스 이름인지), `it('rejects a second collaboration with the same TikTok post key')`(P2002), `it('allows the same Instagram post key on two collaborations')`, `it('stores the new content formats')`. 1단계 Minor 정리: 삭제 요청 중복 시험의 `rejects.toThrow()`를 `P2002` 단정으로 좁힌다.
- [ ] **Step 10: (배정된 때만) `yarn test:db test/db/sns-metrics.db-spec.ts`** → PASS. 배정이 없으면 이 단계는 "대기"로 보고한다.
- [ ] **Step 11: 단위 전체** — `yarn jest` → 전부 통과.
- [ ] **Step 12: 커밋** — `feat: SNS 연결 관리 스키마(새 형식 두 개·부분 유일 인덱스)`

### Task 2: 순수 규칙·게이트·barrel

**Files:**
- Create: `api/src/core/integrations/platform-metrics/via-sns-metrics.ts` (기존 `api/src/matching/sns-metrics/via-sns-metrics.ts`와 시험을 옮기고 옛 파일은 지운다; import 고침)
- Create: `api/src/core/integrations/platform-metrics/sns-platform-gate.ts` + spec
- Create: `api/src/core/integrations/platform-metrics/meta-signed-request.ts` + spec
- Modify: `api/src/core/integrations/platform-metrics/index.ts`
- Create: `api/src/core/common/sns-platform-gate.service.ts` + spec; Modify: `api/src/core/common/common.module.ts`
- Modify: `api/src/money/settlements/link-rules.ts` + spec
- Modify: `api/src/accounts/stores/reward-terms.ts` + spec
- Modify: `api/src/collab/offers/offer-rules.ts` + spec
- Modify: `api/src/matching/sns-metrics/post-ref-of.ts`의 호출 쪽 `api/src/money/settlements/settlements.service.ts`(길 가르기) + spec
- Modify: `api/src/core/common/errors/app-error.ts` + `all-exceptions.filter.spec.ts`
- Modify: `api/src/core/config/env.ts` + `env.spec.ts`
- Create: `api/src/matching/sns-metrics/index.ts`; Modify: `settlements` 쪽 `sns-metrics/*` 직접 import를 barrel로

**Interfaces:**
- Produces (platform-metrics barrel):
  - `CONNECT_PLATFORMS = ['TIKTOK', 'THREADS'] as const`, `type ConnectPlatform`
  - `viaSnsMetrics(platform: SnsPlatform | null): boolean`, `VIA_LEGACY_VIEW_COUNT`
  - `isSnsPlatformOpen(platform: SnsPlatform, enabled: readonly string[]): platform is ConnectPlatform` — `viaSnsMetrics(platform) && enabled.includes(platform)`
  - `platformOfFormat(format: ContentFormat): SnsPlatform | null` — `REELS`·`CARD_NEWS`→`INSTAGRAM`, `TIKTOK_VIDEO`→`TIKTOK`, `THREADS_POST`→`THREADS`, `SHORTS`→`YOUTUBE`, `BLOG`→`null`
  - `parseMetaSignedRequest(raw: string, appSecret: string): { userId: string; issuedAt: number | null } | null`
- Produces (core/common, 전역): `class SnsPlatformGate { isOpen(platform: SnsPlatform): boolean; openPlatforms(): ConnectPlatform[]; static of(enabled: readonly string[]): SnsPlatformGate }` — `ConfigService.get('SNS_PLATFORMS_ENABLED')`(없으면 빈 목록).
- Produces: `buildReward(input, opts: { format; commissioner?; defaults?; openPlatforms?: readonly string[] })`, `buildTerms(input, defaults?, gate?: { openPlatforms: readonly string[] })`, `buildBidTerms(defaults, amount, gate?: { openPlatforms: readonly string[] })` — `openPlatforms` 기본값은 빈 목록(닫힘).
- Produces: `requiredConnectionFor(terms: { format: ContentFormat; perViewCap: number | null }, connected: { instagram: boolean; active: ReadonlySet<ConnectPlatform> }, openPlatforms: readonly string[]): 'INSTAGRAM' | 'TIKTOK' | 'THREADS' | null` (offer-rules)
- Produces: `ErrorCode`에 `'UNAVAILABLE'`(503).
- Produces (`api/src/matching/sns-metrics/index.ts`): `SnsMetricsModule`, `SnsMetricsService`, `postRefOf`, `buildSnapshotMetrics`, `SnsReadFailedError`, 그 밖에 settlements가 지금 쓰는 것. Task 3이 `SnsConnectionsService`를 더한다.

- [ ] **Step 1: 실패 시험 작성**
  - `sns-platform-gate.spec.ts`: `opens TikTok and Threads only when listed`(`isSnsPlatformOpen('TIKTOK', ['TIKTOK']) === true`, `('THREADS', ['TIKTOK']) === false`), `never opens Instagram through the gate`(`('INSTAGRAM', ['INSTAGRAM']) === false`), `ignores blog and other names in the list`(`('NAVER_BLOG', ['NAVER_BLOG']) === false`), `maps every content format to its platform`(6개 형식 표), `CONNECT_PLATFORMS equals the platforms viaSnsMetrics routes to the new path`(`SNS_PLATFORMS.filter(viaSnsMetrics)`와 같음).
  - `meta-signed-request.spec.ts`(시험 시크릿 `'test-meta-secret'`로 시험 안에서 서명을 만든다): `accepts a correctly signed request and returns the user id`, `rejects a tampered signature`, `rejects a tampered payload`, `rejects an algorithm other than HMAC-SHA256`, `rejects input without exactly one dot`, `rejects input longer than 4096 characters`, `rejects a payload without a string user_id`, `rejects an empty secret`.
  - `sns-platform-gate.service.spec.ts`: `reads the enabled list from config`, `treats a missing config value as all closed`.
  - `link-rules.spec.ts`: `accepts a canonical TikTok video link for TIKTOK_VIDEO`(`https://www.tiktok.com/@cora/video/7300000000000000001`), `rejects a TikTok short link`(`https://vm.tiktok.com/ZM123/`), `rejects an Instagram link for TIKTOK_VIDEO`, `accepts threads.net and threads.com post links for THREADS_POST`, `rejects a TikTok link for THREADS_POST`. 옛 네 형식 시험은 그대로 통과.
  - `reward-terms.spec.ts`: `rejects per-view pay on a TikTok video while TikTok is closed`(문구 `아직 조회수 수당을 쓸 수 없는 형식이에요.`, `VALIDATION_FAILED`), `allows per-view pay on a TikTok video when TikTok is open`, `allows fixed cash on a TikTok video while TikTok is closed`, `keeps Instagram per-view pay unaffected by the gate`.
  - `offer-rules.spec.ts`(`requiredConnectionFor`): `requires a TikTok connection for any TikTok offer when TikTok is open`(고정 현금만이어도), `requires nothing for a TikTok offer while TikTok is closed`, `requires nothing when the TikTok connection is active`, `keeps the Instagram rule (per-view only)`(`needsInstagram`과 같은 결과), `requires nothing for shorts and blog`.
  - `settlements.service.sns-metrics.spec.ts`: `keeps a row whose platform column is null on the legacy path even if its URL parses as TikTok`(설계 Ruling 8: 길은 열 `collaboration.platform`으로 가른다).
  - `all-exceptions.filter.spec.ts`: `maps UNAVAILABLE to 503`.
  - `env.spec.ts`: `rejects the same SNS_TOKEN_KEY and PAYOUT_ACCOUNT_KEY in production`(메시지 `SNS_TOKEN_KEY는 PAYOUT_ACCOUNT_KEY와 다른 값이어야 해요.`), `allows the same keys in development`.
- [ ] **Step 2: 실패 확인** — `yarn jest src/core/integrations/platform-metrics src/core/common src/money/settlements src/accounts/stores src/collab/offers/offer-rules.spec.ts src/core/config` → 새 시험 FAIL.
- [ ] **Step 3: 구현** — 위 Interfaces. `parseMetaSignedRequest`: `split('.')` 두 조각, 서명 비교는 base64url 문자열끼리 `timingSafeEqual`(길이 다르면 먼저 거절 — `oauth-state.ts`와 같은 방식), payload `algorithm` 대소문자 무시 `HMAC-SHA256`, `issued_at`은 숫자면 그대로 아니면 null. `link-rules`는 `../../core/integrations/platform-metrics` barrel의 `parseSnsPostUrl`을 쓴다. `buildReward`의 게이트 검사는 기존 블로그 검사 바로 뒤. `settlements.service.ts`의 길 가르기는 `viaSnsMetrics(collaboration.platform)`(열)로 바꾸고, 새 길에서만 `postRefOf`를 쓴다.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS. `yarn tsc --noEmit -p tsconfig.json` → 0. `yarn lint` → 오류 0.
- [ ] **Step 5: 단위 전체** — `yarn jest` → 통과(기존 `buildTerms` 호출부는 인자를 안 바꿨으므로 인스타그램·쇼츠·블로그 오퍼는 그대로).
- [ ] **Step 6: 커밋** — `feat: SNS 플랫폼 게이트·새 형식 링크·수락 조건·Meta 서명 검증 규칙`

### Task 3: 연결 관리 서비스와 콜백 포트

**Files:**
- Modify: `api/src/matching/sns-metrics/sns-connections.repository.ts`
- Modify: `api/src/collab/collaborations/collaborations.repository.ts` (읽기 함수 하나)
- Create: `api/src/matching/sns-metrics/sns-connections.service.ts` + `sns-connections.service.spec.ts`
- Create: `api/src/core/integrations/platform-metrics/sns-callback.port.ts`, `fake-sns-callback.adapter.ts` + spec; Modify: `index.ts`(포트만 export, 가짜는 빼기), `api/src/core/integrations/integrations.module.ts` + spec
- Modify: `api/src/matching/sns-metrics/sns-metrics.module.ts`, `index.ts`
- Create: `api/test/support/fake-sns-connections.store.ts`(손으로 쓴 가짜 저장소, 시험용)

**Interfaces:**
- Consumes: Task 2의 `ConnectPlatform`, `SnsPlatformGate`, `platformOfFormat`; 1단계의 `createOAuthState(key, {creatorId, platform}, now)`, `verifyOAuthState(key, state, now)`, `pkceVerifierFor(key, state)`, `pkceChallengeFor(verifier)`, `SnsConnectPort`, `SNS_SECRET_BOX`.
- Produces (저장소, 모두 `deletedAt: null` 행만):
  - `type LiveSnsConnection = { id; creatorId; platform: ConnectPlatform; externalAccountId; handle; status: 'ACTIVE' | 'NEEDS_RECONNECT'; accessTokenEnc: string | null; refreshTokenEnc: string | null; accessExpiresAt: Date | null; refreshExpiresAt: Date | null; consentedAt: Date }`
  - `findLive(creatorId, platform: ConnectPlatform): Promise<LiveSnsConnection | null>` / `findLiveById(id): Promise<LiveSnsConnection | null>` (`REVOKED` 제외)
  - `listLive(creatorId): Promise<LiveSnsConnection[]>`
  - `findLiveByAccount(platform, externalAccountId): Promise<{ id: string; creatorId: string; status: SnsConnectionStatus } | null>` (옛 `findByAccount`를 지우고 이것으로)
  - `revoke(id, p: { reason: string; deleted: boolean; at: Date }): Promise<void>` — 토큰 둘·만료 둘 null, `scopes: []`, `status: 'REVOKED'`, `lastErrorCode: reason`, `deleted`면 `deletedAt: at`
  - `saveRefreshed(id, expected: { accessTokenEnc: string | null; refreshTokenEnc: string | null }, next: { accessTokenEnc: string; refreshTokenEnc: string | null; accessExpiresAt: Date | null; refreshExpiresAt: Date | null }): Promise<boolean>` — `updateMany`(id·두 값이 같을 때만), 1행이면 true
  - `findDueForRefresh(c: { accessBefore: Record<ConnectPlatform, Date>; tiktokRefreshBefore: Date }): Promise<{ id: string }[]>` — `ACTIVE`이고 (그 플랫폼 `accessExpiresAt <= accessBefore[platform]`) 또는 (틱톡이고 `refreshExpiresAt <= tiktokRefreshBefore`)
  - `recordRead(id, at): Promise<void>`(`lastReadAt = at`, `lastErrorCode = null`), `recordError(id, code: string): Promise<void>`, 기존 `markStatus`
  - `createDeletionRequest(p: { platform; externalAccountId; confirmationCode; completedAt: Date }): Promise<void>`, `findDeletionRequest(code): Promise<{ completedAt: Date | null } | null>`
  - `isAccountTaken`은 `meta.target`의 열 이름 `external_account_id` **또는** 인덱스 이름 `sns_connections_live_account_key`를 알아본다(Task 1 db-spec이 고정한 모양).
- Produces (`CollaborationsRepository`): `listStagesWithTermsForCreator(creatorId): Promise<Pick<Collaboration, 'kind' | 'stage' | 'terms'>[]>` (지워지지 않은 행).
- Produces (`SnsConnectionsService`, barrel로 export):
  - `begin(userId, platform: ConnectPlatform): Promise<{ connectUrl: string }>`
  - `complete(userId, platform: ConnectPlatform, input: { code: string; state: string }): Promise<SnsConnectionSummary>`
  - `listMine(userId): Promise<SnsConnectionSummary[]>` — `type SnsConnectionSummary = { platform: ConnectPlatform; handle: string; status: 'ACTIVE' | 'NEEDS_RECONNECT'; connectedAt: Date }`(`connectedAt = consentedAt`)
  - `disconnect(userId, platform: ConnectPlatform): Promise<void>`
  - `activePlatforms(creatorId): Promise<ReadonlySet<ConnectPlatform>>` — `ACTIVE`만(설계 B3)
  - `ensureFresh(connectionId, opts?: { force?: boolean }): Promise<'OK' | 'RECONNECT'>` — 일시 오류로 갱신 못 했는데 지금 access가 이미 만료면 `SnsReadFailedError(kind)`를 던진다
  - `refreshDue(): Promise<void>`(하루 작업 본문; 한 연결 실패가 나머지를 막지 않음)
  - `recordRead(id)`, `recordError(id, code)`(실패를 삼키고 warn — 정산을 막지 않음)
  - `handleCallback(platform: ConnectPlatform, kind: SnsCallbackKind, req: SnsCallbackRequest): Promise<{ ok: false } | { ok: true; deletion: { url: string; confirmationCode: string } | null }>`
  - `deletionStatus(code): Promise<'COMPLETED' | 'PENDING' | null>`
- Produces (포트): `type SnsCallbackKind = 'DEAUTHORIZE' | 'DATA_DELETION'`; `interface SnsCallbackRequest { rawBody: string; headers: Record<string, string | undefined> }`; `abstract class SnsCallbackPort { abstract verify(platform: ConnectPlatform, kind: SnsCallbackKind, req: SnsCallbackRequest): Promise<{ externalAccountId: string } | null> }`. 가짜: 헤더 `x-fake-sns-signature`가 `fake-signed`이고 본문 JSON에 문자열 `externalAccountId`가 있을 때만. 등록 키는 `SNS_CONNECT_ADAPTER`(`fake`면 가짜, `real`이면 다른 두 포트와 같은 `AppError('INTERNAL', …)` 시작 거부).
- 규칙(설계 Ruling 10·11·12·13·17, B1·B3·B5):
  - 모든 사용자 메서드는 먼저 `UsersService.getRole(userId) === 'CREATOR'`(아니면 403).
  - `begin`·`complete`는 `gate.isOpen(platform)`이 아니면 409(게이트 문구). `disconnect`·`listMine`은 게이트와 무관.
  - state 키는 `SNS_TOKEN_KEY`(base64 → 32바이트 `Buffer`); 키가 없거나 `secretBox.isConfigured()`가 거짓이면 `error` 로그(종류만) + `AppError('INTERNAL', 'SNS 연결 설정이 아직 끝나지 않았어요.')`.
  - `complete` 순서: 역할 → 게이트 → `verifyOAuthState`(실패 400) → `payload.creatorId === userId`(아니면 400) → `payload.platform === platform`(아니면 400) → `connect.completeConnect(platform, userId, { code: code.trim(), codeVerifier: 틱톡이면 pkceVerifierFor(key, state) })` → handle 정리(trim, 앞 `@` 제거, 소문자, `/^[a-z0-9._]{1,30}$/` 아니면 400) → 내 연결이 다른 계정이면 진행 중 검사(교체 문구) → 다른 크리에이터의 살아 있는 연결이면 409 → `upsert`(토큰은 `secretBox.seal`, `consentedAt = now`) → null이면 409(주인 다름).
  - 진행 중 검사(B1): `listStagesWithTermsForCreator`에서 `platformOfFormat(readTerms(terms).format) === platform`이고 `stage === 'AWAITING_PAYMENT' || isMoneyHeld(kind, stage)`인 것이 있으면 409.
  - `disconnect`: 살아 있는 연결 없으면 404(`연결된 계정이 없어요.`) → 진행 중 검사(해제 문구) → 토큰을 열 수 있으면 `connect.revoke`(실패하면 종류만 warn) → `revoke(id, { reason: 'USER_DISCONNECTED', deleted: false })`.
  - `ensureFresh`: 기준(Global Constraints) 밖이고 `force`가 아니면 갱신하지 않고 `'OK'`. 갱신 성공 → `saveRefreshed`가 거짓이면 다시 읽고 `'OK'`. `SnsTokenExpiredError` → 다시 읽어 토큰이 바뀌었으면 `'OK'`, 그대로면 `markStatus(id, 'NEEDS_RECONNECT', 'TOKEN_EXPIRED')` 후 `'RECONNECT'`. 그 밖 오류 → `recordError(id, 'RATE_LIMITED' | 'UNKNOWN')`, 지금 access가 아직 유효하면 `'OK'`, 아니면 `SnsReadFailedError`. 토큰을 열 수 없으면 `SnsReadFailedError('UNKNOWN')`(1단계 `openConnection`과 같은 error 로그).
  - `handleCallback`: `verify`가 null이면 `{ ok: false }`. 찾은 살아 있는 연결이 있으면 `revoke(id, { reason: kind === 'DATA_DELETION' ? 'DATA_DELETION' : 'PLATFORM_DEAUTHORIZED', deleted: kind === 'DATA_DELETION', at: now })`. 삭제 요청이면 연결 유무와 상관없이 `createDeletionRequest(completedAt = now)` 후 `url = (API_PUBLIC_BASE_URL ?? '') + '/sns/data-deletion/' + code`(`API_PUBLIC_BASE_URL`은 `env.ts`에 선택 키로 더하고 `.env.example`에 주석 한 줄).

- [ ] **Step 1: 손으로 쓴 가짜 저장소** `FakeSnsConnectionsStore`(저장소 메서드와 같은 시그니처, 메모리 배열; `saveRefreshed`는 진짜처럼 기대값 비교).
- [ ] **Step 2: 실패 시험 작성**(`sns-connections.service.spec.ts`, 가짜 저장소·`FakeSnsConnectAdapter`·`FakeClock`·`SnsPlatformGate.of(['TIKTOK','THREADS'])`·시험 키 `Buffer.alloc(32, 9)`):
  - `begins a TikTok connect with a signed state and a PKCE challenge`, `begins a Threads connect without a PKCE challenge`, `refuses to begin while the platform is closed`, `refuses a non-creator`
  - `completes a connection and stores sealed tokens`(저장된 `accessTokenEnc !== 'fake:…'`이고 `secretBox.open`이 원래 값), `lowercases the handle and drops a leading @`
  - `rejects a state issued to another creator`, `rejects a state issued for another platform`, `rejects an expired state`(11분 뒤) — 모두 400 `연결을 다시 시작해 주세요.`
  - `passes the PKCE verifier derived from the state to TikTok only`(가짜 포트를 감싼 spy로 `codeVerifier` 단정)
  - `rejects an account another creator is connected to`, `lets a creator take over an account whose earlier connection was revoked`
  - `blocks switching to another account while a TikTok collaboration holds money`, `allows reconnecting the same account while a collaboration holds money`, `ignores collaborations of other formats when checking progress`
  - `disconnects by clearing tokens and marking REVOKED even when the platform revoke fails`, `refuses to disconnect while a TikTok collaboration awaits payment`, `returns 404 when there is no live connection`
  - `does not refresh a token that is far from expiry`, `refreshes a TikTok token within two hours of expiry and stores the new pair`, `refreshes an Instagram-style token only within seven days`(스레드)
  - `treats an expired-refresh error as a lost race when the stored token already changed`(Review Focus 1), `marks NEEDS_RECONNECT when the refresh token is rejected and nothing changed`, `keeps ACTIVE and records RATE_LIMITED when refresh is rate limited`, `throws SnsReadFailedError when refresh fails temporarily and the access token already expired`, `compares only the access token when the platform has no refresh token`(B9)
  - `refreshDue continues after one connection fails`
  - `revokes the connection on a verified deauthorize callback`, `soft-deletes and records a completed deletion request on a data deletion callback`, `answers a data deletion callback for an unknown account without revealing it`, `returns ok false for an unverified callback`, `reports deletion status by confirmation code`
  - `never puts tokens in results, logs, console output or thrown errors`(Review Focus 2: `Logger` spy + `jest.spyOn(console, …)` + 포트가 `'fake:secret-token'` 문자열을 그대로 던지는 경우 포함)
  - `listMine hides revoked connections and token fields`
- [ ] **Step 3: 실패 확인** — `yarn jest src/matching/sns-metrics src/core/integrations` → 새 시험 FAIL.
- [ ] **Step 4: 구현** — 위 Interfaces·규칙. `SnsMetricsModule` imports에 `UsersModule`, `CollaborationsModule` 추가(순환 없음: 두 모듈은 `sns-metrics`를 import하지 않는다 — 확인하고 보고).
- [ ] **Step 5: 통과·tsc·lint** — `yarn jest src/matching/sns-metrics src/core/integrations src/collab/collaborations` PASS, `yarn tsc --noEmit -p tsconfig.json` 0, `yarn lint` 0.
- [ ] **Step 6: 커밋** — `feat: SNS 연결·해제·토큰 갱신·해제 콜백 서비스`

### Task 4: 읽기 경로의 갱신·기록·게이트와 하루 갱신 작업

**Files:**
- Modify: `api/src/matching/sns-metrics/sns-metrics.service.ts` + `sns-metrics.service.spec.ts`
- Modify: `api/src/matching/sns-metrics/sns-metrics.module.ts` (작업 등록, `instagram.module.ts`의 `onModuleInit`/`onApplicationBootstrap` 모양 그대로)
- Modify: `api/src/core/jobs/job-names.ts`, `api/src/core/jobs/jobs.module.spec.ts`(작업 이름 목록 시험이 있으면)

**Interfaces:**
- Consumes: Task 3의 `SnsConnectionsService.ensureFresh/recordRead/recordError`, `findLive`; Task 2의 `SnsPlatformGate`.
- Produces: `verifyOwned(creatorId, ref): Promise<'owned' | 'not-owned' | 'no-connection' | 'needs-reconnect'>`(던지는 것은 `SnsReadFailedError`만). `readViews` 시그니처 그대로.
- 규칙(설계 Ruling 14·15, B3):
  - `readViews`: 게이트가 닫혔으면 플랫폼·저장소 쓰기 없이 `UNREADABLE/NO_CONNECTION`. 활성 연결 → `ensureFresh(id)`(`'RECONNECT'`면 `TOKEN_EXPIRED`) → 다시 `findActive` → 읽기. 플랫폼이 `SnsTokenExpiredError`면 `ensureFresh(id, { force: true })` 후 한 번만 다시 읽기, 그래도 만료면 `TOKEN_EXPIRED`. 결과 `VIEWS`면 `recordRead`, `UNREADABLE`이면 `recordError(id, reason)`(연결이 있을 때만). `ensureFresh`가 던진 `SnsReadFailedError`는 기존 규칙(마지막 시도면 `NO_VALUE`, 아니면 던짐)을 따른다.
  - `verifyOwned`: `findLive`가 `NEEDS_RECONNECT`면 `'needs-reconnect'`, 없으면 `'no-connection'`, 있으면 `ensureFresh` → `'RECONNECT'`면 `'needs-reconnect'` → 소유 확인. 실패 가지마다 종류만 담은 로그 한 줄(warn).
  - 하루 작업: `JOB_NAMES`에 `'sns-token-refresh'`, 처리기 `connections.refreshDue()`, `repeatDaily('sns-token-refresh', { hourKst: 4, jobKey: 'sns-token-refresh-daily' })`(작업자 꺼진 프로세스에서는 올리지 않음).

- [ ] **Step 1: 실패 시험** — `sns-metrics.service.spec.ts`: `returns NO_CONNECTION without calling the platform when the platform gate is closed`(Review Focus 5), `refreshes a TikTok token before reading when it is close to expiry`, `retries the read once after a token-expired error and a successful refresh`, `returns TOKEN_EXPIRED and leaves NEEDS_RECONNECT when refresh is rejected`, `records lastReadAt after a successful read`, `records the reason after an unreadable read`, `still returns the views when recording the read fails`, `returns NO_VALUE on the final attempt when refresh fails temporarily`, `verifyOwned returns needs-reconnect for a NEEDS_RECONNECT connection`, `verifyOwned refreshes before checking ownership`. 1단계 시험은 새 생성자 인자(게이트 열림)로 고쳐 그대로 통과. 모듈 spec에 `registers the sns-token-refresh handler`.
- [ ] **Step 2: 실패 확인** — `yarn jest src/matching/sns-metrics src/core/jobs` → FAIL.
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과·tsc·lint·단위 전체** — 같은 명령 PASS, `yarn tsc --noEmit -p tsconfig.json` 0, `yarn jest` 통과.
- [ ] **Step 5: 커밋** — `feat: SNS 지표 읽기 전 토큰 갱신·읽기 기록·게이트와 하루 갱신 작업`

### Task 5: 연결·콜백 API와 e2e (cora_test 배정 필요)

**Files:**
- Create: `api/src/matching/sns-metrics/sns-connections.controller.ts`, `sns-callbacks.controller.ts`, `dto/sns-connection.model.ts`, `dto/sns-connect-url.model.ts`, `dto/complete-sns-connect.dto.ts`, `dto/sns-deletion-status.model.ts`
- Modify: `api/src/matching/sns-metrics/sns-metrics.module.ts`(controllers)
- Create: `api/test/sns-connections.e2e-spec.ts`
- Modify: `api/test/sns-metrics.e2e-spec.ts` (앱을 만들기 전 `SNS_PLATFORMS_ENABLED='TIKTOK,THREADS'`, 끝나면 되돌림 — `SNS_TOKEN_KEY`와 같은 방식. 이것 말고 단정은 바꾸지 않는다)
- Modify: `api/openapi.json`(생성), `app/packages/cora_api/**`(생성)

**Interfaces:**
- Consumes: Task 3 `SnsConnectionsService` 전부.
- Produces (공개 API, operationId):
  - `GET /sns/connections` `listSnsConnections` → `SnsConnectionModel[]`; `SnsConnectionModel = { platform: SnsConnectPlatform; handle: string; status: SnsConnectionState; connectedAt: string(ISO) }`, `enumName: 'SnsConnectPlatform'`(`TIKTOK`,`THREADS`), `enumName: 'SnsConnectionState'`(`ACTIVE`,`NEEDS_RECONNECT`)
  - `POST /sns/connections/{platform}/connect` `beginSnsConnect` → `{ connectUrl }` (200)
  - `POST /sns/connections/{platform}/connect/complete` `completeSnsConnect` body `{ code: string(1~2000), state: string(1~4096) }` → `SnsConnectionModel` (200)
  - `DELETE /sns/connections/{platform}` `disconnectSns` → 204
  - `{platform}`은 `tiktok`|`threads`만(파이프에서 대문자로 바꿔 `ConnectPlatform`; 그 밖은 404 `플랫폼을 찾을 수 없어요.`)
  - 콜백(`@ApiExcludeController`, `@Public`, `@SkipRateLimit` — `payments.webhook.controller.ts`와 같은 모양, 원문 본문 사용): `POST /sns/callbacks/{platform}/deauthorize` → 200 `{}`, `POST /sns/callbacks/{platform}/data-deletion` → 200 `{ url, confirmation_code }`(Meta 규격이라 이 응답만 snake_case), 서명 실패 401 `요청의 서명이 올바르지 않아요.`; `GET /sns/data-deletion/{code}` → `{ status: 'COMPLETED' | 'PENDING' }`, 없으면 404. `instagram` 경로는 404(설계 B4).

- [ ] **Step 1: e2e 시험 작성**(`sns-connections.e2e-spec.ts`, 앱 생성 전 `SNS_PLATFORMS_ENABLED='TIKTOK,THREADS'`·`SNS_TOKEN_KEY` 시험 값, 끝나면 되돌림): `connects a TikTok account through begin and complete`(begin의 `connectUrl`에서 `state` 쿼리를 꺼내 complete에 넘김; 응답 `{platform:'TIKTOK', handle, status:'ACTIVE'}`, DB 토큰은 봉한 값), `lists my live connections without token fields`, `rejects completing with another user's state`(USER_B의 begin state를 USER_A가 씀 → 400), `rejects an unknown platform path with 404`, `rejects instagram on the new connect path with 404`, `disconnects and hides the connection from the list`, `refuses to disconnect while a TikTok collaboration holds money`(협업 행을 직접 만듦, `terms.format = 'TIKTOK_VIDEO'`), `revokes on a fake-signed deauthorize callback`, `answers a data deletion callback with a status url and confirmation code`, `rejects an unsigned callback with 401`, `reports COMPLETED for the confirmation code`, `refuses to begin while TikTok is closed`(게이트를 비운 두 번째 앱을 같은 파일에서 만들어 409), `refreshDue moves a connection whose refresh is rejected to NEEDS_RECONNECT`(handle에 `expired`를 넣은 연결, 처리기를 직접 부름).
- [ ] **Step 2: 컨트롤러·DTO 구현**(controller → service만 부름, 응답 모델은 필드를 하나씩 골라 만든다).
- [ ] **Step 3: tsc·lint·단위** — `yarn tsc --noEmit -p tsconfig.json`, `yarn lint`, `yarn jest` 통과.
- [ ] **Step 4: (배정된 때만) e2e 순서대로** — `caffeinate -i yarn test:e2e test/sns-connections.e2e-spec.ts` → PASS, 이어서 `caffeinate -i yarn test:e2e test/sns-metrics.e2e-spec.ts` → PASS(1단계 7개 그대로), `caffeinate -i yarn test:e2e test/instagram.e2e-spec.ts` → PASS(인스타그램 불변 확인).
- [ ] **Step 5: 공개 API 생성** — 레포 루트에서 `./scripts/gen-api.sh` → `api/openapi.json`에 operationId 4개와 스키마 3개가 더해짐(`git diff --stat -- api/openapi.json`). 콜백 경로는 없어야 한다(`grep -c "sns/callbacks" api/openapi.json` → 0).
- [ ] **Step 6: 앱 확인** — `cd app && flutter analyze` → No issues, `flutter test` → 통과(생성 클라이언트에 새 enum `ContentFormat.TIKTOK_VIDEO` 등이 생겨 깨지는 `switch`가 있으면 기존 기본 가지 방식으로만 고치고 화면 문구는 건드리지 않는다; 고친 곳을 보고서에 적는다).
- [ ] **Step 7: 커밋** — `feat: SNS 연결·해제 API와 플랫폼 해제·삭제 콜백`(생성물 포함, 앱 수정이 있으면 같은 커밋)

### Task 6: 오퍼·제출·정산 연결과 틱톡 끝까지 e2e (cora_test 배정 필요)

**Files:**
- Modify: `api/src/collab/offers/offers.service.ts`(수락·판본 막기 3곳, 입찰 조건 1곳, `buildTerms` 3곳에 게이트), `proposals.service.ts`, `offers.module.ts`(SnsMetricsModule import)
- Modify: `api/src/collab/offers/dto/received-offer.model.ts`, `proposal-detail.model.ts`(그 밖에 `needsInstagram`이 있는 모델 전부에 `requiredConnection`)
- Modify: `api/src/accounts/stores/stores.service.ts`(`buildTerms`에 게이트)
- Modify: `api/src/money/settlements/submissions.service.ts` + `submissions.service.sns-metrics.spec.ts`
- Modify: `api/src/collab/collaborations/collaborations.repository.ts`(재사용 조회 `findOtherByPostKey(platform, postKey, exceptId): Promise<{ id: string } | null>` — 1단계 `findActiveByPostKey`가 있으면 그것을 쓴다)
- Modify: `api/src/money/settlements/settlement-finish.service.ts` + spec
- Create: `api/test/sns-tiktok-flow.e2e-spec.ts`
- Modify: `app/lib/core/network/api_error.dart`(`static const unavailable = 'UNAVAILABLE';` 한 줄), `api/openapi.json`·`app/packages/cora_api/**`(생성)

**Interfaces:**
- Consumes: Task 2 `requiredConnectionFor`, `SnsPlatformGate`, `buildTerms(…, gate)`, `buildBidTerms(…, gate)`; Task 3 `activePlatforms`; Task 4 `verifyOwned`의 네 결과.
- Produces: 오퍼 응답의 `requiredConnection: RequiredConnection | null`(`enumName: 'RequiredConnection'`, 값 `INSTAGRAM`·`TIKTOK`·`THREADS`). 설명: "이 오퍼를 수락하려면 연결해야 하는 계정. 기다리는 중(WAITING)이 아니면 null".
- 규칙(설계 Ruling 3·6·7·9, B3·B6):
  - 수락·판본: `needsInstagram`을 부르던 자리를 `requiredConnectionFor`로 바꾸고, 결과가 있으면 409(인스타그램 = 지금 문구, 틱톡·스레드 = 새 문구). `needsInstagram` 응답 값은 지금 계산 그대로.
  - 제출: 형식 검사 → parse → (틱톡·스레드이고 게이트 닫힘이면 소유 확인 생략, 쇼츠처럼) → 열렸으면 `verifyOwned` 매핑(`no-connection` → `…먼저 연결해 주세요.`, `needs-reconnect` → `…다시 연결해 주세요.`, `not-owned` → 지금 문구, `SnsReadFailedError` → `AppError('UNAVAILABLE', '지금은 게시물을 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요.')`) → 틱톡·스레드면 재사용 조회(있으면 409) → `advance`의 P2002(인덱스 `collaborations_sns_post_key` 또는 열 `post_key`)도 409.
  - 평소 조회수(`recordUsualViews`): `platformOfFormat(format) !== 'INSTAGRAM'`이면 읽지 않고 `usualViews = null`로 기록(나머지 흐름 그대로).

- [ ] **Step 1: 실패 시험(단위)** — `submissions.service.sns-metrics.spec.ts`: `maps no-connection to a connect-first conflict`, `maps needs-reconnect to a reconnect conflict`, `maps SnsReadFailedError to 503 UNAVAILABLE`, `skips the ownership check while the platform is closed`, `rejects a TikTok post already used by another collaboration`, `maps a unique violation on the post key to the same conflict`. `settlement-finish` spec: `does not compare TikTok collaborations with the store's Instagram average`. 오퍼 spec(있는 파일에): `blocks accepting a TikTok offer without a TikTok connection`, `fills requiredConnection only for waiting offers`.
- [ ] **Step 2: e2e 작성**(`sns-tiktok-flow.e2e-spec.ts`, 게이트 `TIKTOK,THREADS`): `runs a TikTok per-view offer from send to the first snapshot`(사장님이 `format: 'TIKTOK_VIDEO'`, 조회수 수당으로 오퍼 → 크리에이터 수락 409 → 연결 API로 연결 → 수락 → 결제(기존 가짜 경로, `test/helpers` 사용) → 제출 `https://www.tiktok.com/@anyone/video/7300000000000000001` → 스냅샷 작업 → `view_snapshots.metrics.platform === 'TIKTOK'`), `rejects someone else's TikTok video`(가짜 지표의 `notmine` 시나리오), `rejects the same TikTok video submitted under a different @user path`(Review Focus 4, 두 번째 협업 409), `returns 503 when the platform check fails temporarily`(가짜 `ratelimited` 시나리오), `rejects per-view pay on a Threads offer while Threads is closed`(게이트를 `TIKTOK`만 연 앱), `keeps an Instagram reels offer flow unchanged`(기존 도우미로 릴스 오퍼 하나 수락·제출).
- [ ] **Step 3: 실패 확인(단위)** — `yarn jest src/money/settlements src/collab/offers` → FAIL.
- [ ] **Step 4: 구현.**
- [ ] **Step 5: tsc·lint·단위 전체** — 통과.
- [ ] **Step 6: (배정된 때만) e2e 순서대로** — `test/sns-tiktok-flow.e2e-spec.ts`, `test/offers.e2e-spec.ts`, `test/proposals.e2e-spec.ts`, `test/settlements.e2e-spec.ts`, `test/bids.e2e-spec.ts`, `test/stores.e2e-spec.ts` 각각 `caffeinate -i yarn test:e2e <file>` → PASS.
- [ ] **Step 7: 생성·앱** — `./scripts/gen-api.sh`, `git diff --stat -- api/openapi.json`(오퍼 모델에 `requiredConnection`), `cd app && flutter analyze && flutter test` → 통과.
- [ ] **Step 8: 커밋** — `feat: 틱톡·스레드 형식의 수락 조건·제출 소유 확인·게시물 재사용 금지 연결`

### Task 7: 문서·환경 예시 마무리

**Files:**
- Modify: `api/.env.example`(`SNS_PLATFORMS_ENABLED` 주석에 "켠 플랫폼을 끄면 진행 중 협업의 읽기가 멈추고 3일 캡처 규칙으로 넘어간다", `API_PUBLIC_BASE_URL` 한 줄 — Task 3에서 안 했으면)
- Modify: `docs/superpowers/specs/2026-11-23-sns-metrics-tracking-design.md`(9장 2단계 줄에 "완료 2026-12-xx"와 실제로 한 것, 5.4의 "행 잠금"을 "조건부 저장(2단계 설계 Ruling 13)"으로 주석)
- Modify: `docs/superpowers/specs/2026-11-23-sns-metrics-tracking-step1-design.md`(11장 E3·E4·E6에 2단계 결과 한 줄씩)
- Modify: `docs/superpowers/specs/2026-12-05-sns-metrics-tracking-step2-design.md`(끝에 "12. 구현 결과": 커밋 SHA, 계획과 달라진 점)

- [ ] **Step 1:** 위 문서를 실제 코드·커밋과 대조해 고친다(코드 불변).
- [ ] **Step 2: 커밋** — `docs: SNS 성과 트래킹 2단계 결과 반영`
