# SNS 3단계 — 인스타그램 실제 연동 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 인스타그램 연결·소유 확인·조회수 읽기를 실제 Meta API(Instagram Login)로 돌리고, 옛 인스타그램 길을 새 길(`sns_connections`)로 합친다.

**Architecture:**
- 실제 HTTP는 `core/integrations/instagram-login/`의 클라이언트 하나에 모은다. 연결·지표·콜백 어댑터가 그 클라이언트를 쓰고, `*_ADAPTER=real`일 때 플랫폼 라우터로 등록한다.
- 인스타그램은 `CONNECT_PLATFORMS`에 들어가 2단계의 연결·갱신·게이트·콜백을 그대로 탄다.
- `instagram_connections`는 `SnsConnectionsRepository`가 같은 트랜잭션에서 함께 바꾸는 거울 표다.
- 앱은 외부 브라우저 → 서버 https 돌아오는 주소 → `cora://sns-callback` 딥링크 → `complete(code, state)`로 연결한다.

**Tech Stack:** NestJS 11, Prisma, Jest(단위·db·e2e), Flutter(Riverpod `AsyncNotifier`, go_router, url_launcher, app_links).

**Spec:** `docs/superpowers/specs/2026-12-12-sns-metrics-instagram-real-design.md`(승인 2026-12-12). 절 번호(5.1 등)는 이 문서의 것이다.

## Global Constraints

- 마감 2026-12-14. 작업마다 구현 1명 + 검토 1명. 커밋은 작업마다 하고, 이 작업 파일만 `git commit -- <paths>`로 올린다. 브랜치 전환·stash·reset 금지.
- 커밋 메시지는 한국어 conventional commit이고, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`을 단다.
- `api/.env`, `app/config/dev.json` 등 비밀값 파일은 읽지 않는다. 키 이름은 `api/.env.example`에만 적는다.
- 마이그레이션은 `cora_test`에만 적용한다. 개발 DB 적용과 push는 소유자에게 직접 답을 받고 한다.
- 외부 HTTP는 `HTTP_FETCH`를 주입받아 `forService('instagram', http)`·`readJson`으로만 한다. 시험은 `test/support/fake-http-fetch.ts`의 `FakeHttpFetch`만 쓴다.
- 토큰, `code`, 앱 시크릿, 응답 본문은 로그, 오류 메시지, 오류 응답, 작업 데이터 어디에도 싣지 않는다. 로그에는 오류 종류(`kindOf`)와 플랫폼만 남긴다.
- 그래프 API 버전은 상수 `INSTAGRAM_GRAPH_VERSION = 'v27.0'` 하나로 둔다.
- scope는 `instagram_business_basic,instagram_business_manage_insights` 두 개뿐이다.
- 화면 문구는 바꾸지 않는다. 서버 문구는 설계와 2단계에 있는 것만 쓴다. 개인 계정 문구는 "개인 계정은 연동할 수 없어요. 인스타그램 앱에서 프로페셔널 계정으로 바꾼 뒤 다시 연동해 주세요."다.
- 주석은 한국어로 "왜"를 적는다. 테스트 이름은 영어 문장이다.
- 서버 시험 명령:
  - 단위: `cd api && yarn jest <경로>`
  - db: `cd api && yarn test:db <경로>`
  - e2e: `cd api && yarn test:e2e <경로>`
  - 정적 검사: `cd api && yarn lint && yarn build`
- 앱 시험 명령: `cd app && flutter analyze && flutter test`
- 화면 확인은 iPhone 15 Pro 시뮬레이터 EA28D105 하나로만 한다. 시험 전화번호는 010-0000-XXXX만 쓴다.

## Review Focus

1. **인가 거절·취소:** 사용자가 인스타그램 동의 화면에서 거절하거나 브라우저를 닫는다. 기대 동작: 앱의 바쁨 표시가 풀리고 실패 문구가 보인다. 서버에는 아무것도 남지 않는다. → T3(거절 302), T5(오류 딥링크·생명주기 복귀) 시험.
2. **토큰이 든 오류 응답:** 그래프 API 오류 응답 본문이나 요청 주소에 토큰이 들어 있다. 기대 동작: 던져진 오류의 `message`와 로그에 그 문자열이 없다. → T1 시험 `never puts the token, code or secret into error messages`.
3. **남의 state:** 다른 사용자가 만든 `state`로 complete를 부른다(링크를 공유받은 경우). 기대 동작: 400 "연결을 다시 시작해 주세요.", 연결 없음. → T4 e2e.
4. **조회수 수당 없는 협업:** 연결 없는 크리에이터가 고정 현금 릴스 협업 링크를 제출한다. 기대 동작: 소유 확인 없이 받는다(설계 5.2). → T4 e2e.
5. **긴 게시물 목록:** 크리에이터 게시물이 많아 제출한 릴스가 10쪽 밖에 있다. 기대 동작: 무한히 넘기지 않고 "내 게시물 아님"으로 끝난다. → T1 시험 `stops after the page limit`.

---

### Task 1: Instagram Login 클라이언트와 연결·지표 어댑터

**Files:**
- Create: `api/src/core/integrations/instagram-login/instagram-login.client.ts`
- Create: `api/src/core/integrations/instagram-login/instagram-errors.ts`
- Create: `api/src/core/integrations/instagram-login/instagram-connect.adapter.ts`
- Create: `api/src/core/integrations/instagram-login/instagram-metrics.adapter.ts`
- Create: `api/src/core/integrations/instagram-login/index.ts`
- Test: 위 파일마다 `*.spec.ts`
- Modify: `api/src/core/integrations/platform-metrics/sns-connect.port.ts`. `completeConnect` 반환형에 `followers: number | null`을 더한다. `fake-sns-connect.adapter.ts`(인스타그램은 0, 그 밖은 null)와 그 시험도 함께 고친다.

**Interfaces:**
- Produces:
  - `interface InstagramLoginConfig { appId: string; appSecret: string; redirectUri: string }`
  - `class InstagramLoginClient`
    - 생성자: `constructor(deps: { http: HttpFetch; clock: Clock; config: InstagramLoginConfig })`
    - `authorizeUrl(state: string): string`
    - `exchangeCode(code: string): Promise<{ shortToken: string }>`
    - `exchangeLongLived(shortToken: string): Promise<{ accessToken: string; expiresAt: Date }>`
    - `refresh(accessToken: string): Promise<{ accessToken: string; expiresAt: Date }>`
    - `me(accessToken: string): Promise<{ userId: string; username: string; accountType: string; followers: number | null }>`
    - `findMediaByShortcode(accessToken: string, userId: string, shortcode: string): Promise<{ id: string } | null>`
    - `insights(accessToken: string, mediaId: string): Promise<Partial<Record<'views'|'reach'|'likes'|'comments'|'saved'|'shares', number>>>`
  - `toPortError(body: unknown, status: number, headers: Headers): Error`(`instagram-errors.ts`)
  - `class InstagramConnectAdapter`: `SnsConnectPort`의 인스타그램 한 플랫폼 구현이다. `platform !== 'INSTAGRAM'`이면 `Error('instagram adapter got <platform>')`.
  - `class InstagramMetricsAdapter`: `PlatformMetricsPort`의 인스타그램 구현이다.
  - 상수 `INSTAGRAM_MEDIA_PAGE_LIMIT = 10`, `INSTAGRAM_MEDIA_PAGE_SIZE = 50`, `INSTAGRAM_SCOPES = ['instagram_business_basic', 'instagram_business_manage_insights']`
- Consumes: `HttpFetch`·`forService`·`readJson`·`ExternalServiceError`(`core/integrations/http/`), 포트 오류 클래스(`platform-metrics.port.ts`), `Clock`.

- [ ] **Step 1: 클라이언트 시험을 먼저 쓴다** (`instagram-login.client.spec.ts`, `FakeHttpFetch`·`FakeClock`)
  - `builds the authorize url with both scopes, state and force_reauth`: URL이 `https://www.instagram.com/oauth/authorize`로 시작한다. 쿼리는 `client_id`=appId, `redirect_uri`=redirectUri, `response_type=code`, `scope=instagram_business_basic,instagram_business_manage_insights`, `state`, `force_reauth=true`다.
  - `exchanges a code using form fields and accepts both wrapped and flat responses`: `POST https://api.instagram.com/oauth/access_token`의 form 본문에 `client_id, client_secret, grant_type=authorization_code, redirect_uri, code`가 있다. 응답 `{data:[{access_token:'S'}]}`와 `{access_token:'S'}` 둘 다 `shortToken==='S'`다.
  - `computes expiresAt from expires_in on long-lived exchange and refresh`: now + 5184000초.
  - `reads me fields from flat or data-wrapped responses`
  - `pages media via paging.next then cursors.after and matches shortcode or permalink`
  - `stops after the page limit`: 11쪽을 준비해도 요청은 10번이고 결과는 null이다.
  - `returns null views when insights data is empty or views is missing`
  - `sends the access token in the Authorization header, not the query, for graph calls`: `/me`·`/media`·`/insights` 요청의 URL에 `access_token`이 없고 헤더 `authorization: Bearer <token>`이 있다.
- [ ] **Step 2: 오류 매핑 시험을 쓴다** (`instagram-errors.spec.ts`)
  - `maps code 190 to SnsTokenExpiredError`
  - `maps 4, 17, 613, 80002 to SnsRateLimitedError with retry seconds from estimated_time_to_regain_access minutes`: 헤더 `x-business-use-case-usage`의 값 19 → 1140초. 헤더가 없으면 null.
  - `maps code 10 with 'not business or creator' to SnsPersonalAccountError`
  - `maps other 4xx and 5xx to ExternalServiceError`
  - `never puts the token, code or secret into error messages`: 응답 본문 message에 `EAAC-TOKEN-123`을 넣고, 던져진 오류의 `message`·`name`·`String(err)`에 그 문자열이 없다.
- [ ] **Step 3: 시험이 실패하는지 본다.** `cd api && yarn jest src/core/integrations/instagram-login` → 모듈 없음으로 FAIL
- [ ] **Step 4: `InstagramLoginClient`와 `toPortError`를 구현한다.**
  - 그래프 호출 주소는 `https://graph.instagram.com/${INSTAGRAM_GRAPH_VERSION}/…`다.
  - `access_token` 교환(`ig_exchange_token`)과 `refresh_access_token`은 문서대로 쿼리 `access_token`으로 보낸다. 설계 10장 3번은 확인될 때까지 쿼리로 둔다.
  - 이 두 호출의 오류 경로에서는 URL을 메시지에 싣지 않는다.
  - code 교환의 오류 모양 `{error_type, code, error_message}`는 `ExternalServiceError('instagram','REJECTED',status)`로 바꾼다.
  - `me()`는 `account_type`이 `Business`·`Media_Creator`가 아니면 `SnsPersonalAccountError`를 던진다.
- [ ] **Step 5: 어댑터 시험을 쓴다** (`instagram-connect.adapter.spec.ts`, `instagram-metrics.adapter.spec.ts`)
  - `beginConnect returns the authorize url with the given state`
  - `completeConnect exchanges code, upgrades to long-lived and returns me.userId as externalAccountId with followers and scopes`: `token.refreshToken===null`, `refreshExpiresAt===null`이다.
  - `refresh returns a new token set`
  - `revoke resolves without calling the network`
  - `verifyOwnership is false for a non-instagram ref or connection, true when the shortcode is found`
  - `readMetrics returns views and secondary metrics with viewsMetricName 'views'`
  - `readMetrics throws SnsPostNotOwnedError when the media is not found`
- [ ] **Step 6: 두 어댑터를 구현하고 `index.ts`에서 내보낸다.** `readMetrics`의 `observedAt`은 `clock.now()`이고, `saved`는 `saves`로 옮긴다.
- [ ] **Step 7: 통과를 확인한다.** `cd api && yarn jest src/core/integrations/instagram-login src/core/integrations/platform-metrics && yarn lint && yarn build` → 모두 PASS
- [ ] **Step 8: 커밋한다.** `feat: 인스타그램 Instagram Login 실제 클라이언트와 연결·지표 어댑터 추가`

### Task 2: 콜백 어댑터, 플랫폼 라우터, 옛 조회수 어댑터, 환경 키와 등록

**Files:**
- Create: `api/src/core/integrations/instagram-login/instagram-callback.adapter.ts` (+spec)
- Create: `api/src/core/integrations/platform-metrics/routing-adapters.ts` (+spec). 연결·지표·콜백 라우터 세 클래스를 한 파일에 둔다.
- Create: `api/src/core/integrations/view-count/legacy-view-count.adapter.ts` (+spec)
- Modify: `api/src/core/integrations/integrations.module.ts`(`PlatformMetricsPort`·`SnsConnectPort`·`SnsCallbackPort`·`ViewCountPort` 팩토리의 real 가지), `integrations.module.spec.ts`
- Modify: `api/src/core/config/env.ts`, `env.spec.ts`(또는 기존 env 시험 파일), `api/.env.example`

**Interfaces:**
- Consumes: Task 1의 `InstagramLoginClient`·`InstagramConnectAdapter`·`InstagramMetricsAdapter`·`InstagramLoginConfig`
- Produces:
  - `class InstagramCallbackAdapter`: `SnsCallbackPort` 구현이다. `rawBody`(form)에서 `signed_request`를 꺼내 `parseMetaSignedRequest(raw, appSecret)`로 검증하고 `{ externalAccountId: userId }`를 돌려준다.
  - `class RoutingSnsConnectAdapter`, `class RoutingPlatformMetricsAdapter`, `class RoutingSnsCallbackAdapter`: 생성자는 `({ instagram })`이다. `TIKTOK`·`THREADS`면 `SnsPlatformNotSupportedError`(이 파일에서 export, `name` = 클래스 이름)를 던진다.
  - `class LegacyViewCountAdapter extends ViewCountPort`: `read`·`readAccountAverage`는 `ViewCountUnavailableError`, `isOwnedBy`는 `true`(설계 5.5).
  - env 키(모두 optional string): `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `SNS_OAUTH_REDIRECT_BASE_URL`
  - 순수 함수 `instagramRedirectUri(base: string): string` = `${base 끝 / 제거}/sns/oauth/instagram/callback`. `instagram-login/index.ts`에서 export한다. T3이 쓴다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - 콜백: `accepts a valid signed_request form body and returns user_id`, `returns null for a bad signature, missing field or other secret`.
  - 라우터: `routes INSTAGRAM to the instagram adapter`, `throws SnsPlatformNotSupportedError for TIKTOK and THREADS`.
  - 옛 어댑터: `read and readAccountAverage throw ViewCountUnavailableError`, `isOwnedBy is true`.
  - env:
    - `refuses production real SNS adapters without INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET, https SNS_OAUTH_REDIRECT_BASE_URL, SNS_TOKEN_KEY or API_PUBLIC_BASE_URL when INSTAGRAM is enabled`(키 하나씩 빼며)
    - `refuses real SNS adapters when TIKTOK or THREADS is enabled`
    - `defaults SNS_PLATFORMS_ENABLED to INSTAGRAM outside production when the key is unset`
    - `keeps an explicitly empty or listed value as given`
  - 모듈: `PLATFORM_METRICS_ADAPTER=real builds the routing adapter`, `VIEW_COUNT_ADAPTER=real builds LegacyViewCountAdapter`.
- [ ] **Step 2: 실패를 확인한다.** `cd api && yarn jest src/core/integrations src/core/config` → FAIL
- [ ] **Step 3: 구현한다.**
  - 개발 기본값: 값이 **없을 때만**(`undefined`) `['INSTAGRAM']`이다. 빈 문자열은 빈 목록 그대로 둔다. 시험이 일부러 닫는 경우를 지키려는 것이다.
  - `INSTAGRAM_ADAPTER=real`의 팩토리는 이 작업에서 건드리지 않는다(T6).
  - `.env.example`: 설계 5.5의 세 줄과 주석을 더한다. `META_APP_*` 주석에 "스레드용, 인스타그램은 INSTAGRAM_APP_*"를 적는다. `SNS_PLATFORMS_ENABLED` 주석에 "개발에서 비우면 INSTAGRAM"을 적는다.
- [ ] **Step 4: 통과를 확인한다.** `cd api && yarn jest src/core && yarn lint && yarn build` → PASS
- [ ] **Step 5: 커밋한다.** `feat: 인스타그램 콜백 검증·플랫폼 라우터·옛 조회수 어댑터와 환경 키 추가`

### Task 3: OAuth 돌아오는 주소(서버)

**Files:**
- Create: `api/src/matching/sns-metrics/sns-oauth-return.controller.ts` (+spec)
- Modify: `api/src/matching/sns-metrics/sns-metrics.module.ts`(컨트롤러 등록)
- Modify: 요청 로그가 쿼리를 남기는 곳이 있으면 이 경로를 빼거나 쿼리를 지운다. 계획 작업이 `grep -rn "originalUrl\|req.url" api/src/core`로 찾는다.

**Interfaces:**
- Produces: `GET /sns/oauth/instagram/callback`. `@Public()`, `@ApiExcludeController()`, 302 응답.
  - 정상: `cora://sns-callback?platform=instagram&code=<code>&state=<state>`
  - 그 밖: `cora://sns-callback?platform=instagram&error=denied`
  - 헤더: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`
- 값 검사: `code`는 1~1024자 `[A-Za-z0-9._#-]`(끝의 `#_`는 오지 않지만 받으면 잘라 낸다). `state`는 1~2048자 base64url·`.`. 어긋나거나 `error`가 있으면 `error=denied`다.

- [ ] **Step 1: 시험을 쓴다.**
  - `redirects code and state to the app scheme`
  - `redirects error=denied when instagram sends error=access_denied`
  - `redirects error=denied for missing or malformed code or state`
  - `sets no-store and no-referrer headers`
  - `does not require login`(e2e 한 줄은 T4의 e2e 파일에 둔다)
- [ ] **Step 2: 실패 → 구현 → 통과.** `cd api && yarn jest src/matching/sns-metrics/sns-oauth-return && yarn lint && yarn build`
- [ ] **Step 3: 커밋한다.** `feat: 인스타그램 OAuth 돌아오는 주소를 앱 딥링크로 넘기기`

### Task 4: 인스타그램을 새 길로 합치기(서버·마이그레이션·e2e)

시작 전에 `git status -- api/test`로 다른 세션이 e2e 파일을 고치는 중인지 본다. 고치는 중이면 멈추고 조율 세션에 알린다.

**Files:**
- Modify: `api/src/core/integrations/platform-metrics/sns-platform-gate.ts`(`CONNECT_PLATFORMS = ['INSTAGRAM','TIKTOK','THREADS']`)
- Modify: `api/src/core/integrations/platform-metrics/via-sns-metrics.ts`(`VIA_LEGACY_VIEW_COUNT = []`)
- Modify: `api/src/matching/sns-metrics/sns-platform-path.pipe.ts`(`instagram` 받음), `sns-connections.service.ts`(`REFRESH_WINDOW_MS.INSTAGRAM = 7*DAY_MS`, 개인 계정 409, `followers`를 저장소로 넘김)
- Modify: `api/src/matching/sns-metrics/sns-connections.repository.ts`(+db-spec). 거울 동기화 대상은 `upsert`·`revoke`·`revokeAllForCreator`·`softDeleteAllForAccount`이고, 모두 `$transaction` 안에서 한다.
- Modify: `api/src/matching/sns-metrics/index.ts` + 서비스에 `openInstagramAccessToken(creatorId: string): Promise<string | null>`
- Modify: `api/src/money/settlements/submissions.service.ts`(`assertOwnPost(creatorId, url, post, { perView: boolean })`)
- Modify: `api/src/collab/offers/offers.service.ts`(`connected.instagram = active.has('INSTAGRAM')`)
- Modify: `api/src/matching/instagram/instagram.controller.ts`, `instagram.service.ts`, 관련 DTO·spec. `connect`·`connect/complete`·`DELETE connection`과 `assertNoPerViewInProgress`를 지운다. `requireToken`·`refreshStaleFollowers`는 `openInstagramAccessToken`을 쓴다.
- Create: `api/prisma/migrations/20261212090000_instagram_to_sns_connections/migration.sql`(설계 5.6). `schema.prisma`의 부분 인덱스 주석을 고친다.
- Modify: e2e
  - `test/settlements.e2e-spec.ts`, `collaborations`, `view-report`, `store-result`, `sns-metrics`, `keep-endings`, `deliveries`, `ops`, `store-insights`, `safety`, `admin-commands`, `instagram`, `offers`, `sns-connections`, `sns-tiktok-flow`
  - `test/support/port-contracts/instagram.contract.ts`, `test/helpers/*`
  - 새 도우미 `test/helpers/connect-instagram.ts`: `connectInstagram(server, auth, handle): Promise<void>`가 begin → connectUrl의 `state` → complete를 거친다.
- Modify: `api/openapi.json`(`yarn openapi:export`)

**Interfaces:**
- Consumes: Task 3의 경로(e2e 한 줄)
- Produces (T5·T6이 쓴다):
  - `POST /sns/connections/instagram/connect` → `{ connectUrl }`
  - `POST /sns/connections/instagram/connect/complete` `{ code, state }` → `SnsConnectionModel`(platform `INSTAGRAM`)
  - `DELETE /sns/connections/instagram` → 204
  - `GET /instagram/connection` 그대로
  - 사라지는 것: `POST /instagram/connect`, `POST /instagram/connect/complete`, `DELETE /instagram/connection`
  - `openInstagramAccessToken(creatorId)`(barrel)

- [ ] **Step 1: 중복 확인(읽기만).** `cora_test`에서 아래 쿼리를 돌린다.
  ```sql
  SELECT platform, post_key, count(*) FROM collaborations
  WHERE platform = 'INSTAGRAM' AND post_key IS NOT NULL AND deleted_at IS NULL
  GROUP BY 1, 2 HAVING count(*) > 1
  ```
  0행이면 마이그레이션 2)를 넣는다. 개발 DB에 같은 쿼리를 돌리는 것은 T7에서 소유자 답을 받은 뒤다.
- [ ] **Step 2: db 시험을 쓴다** (`sns-connections.repository.db-spec`)
  - `upsert of INSTAGRAM also upserts instagram_connections and creator_profiles.instagram_handle in one transaction`
  - `revoke, revokeAllForCreator and softDeleteAllForAccount of INSTAGRAM delete the mirror row`
  - `a mirror handle held by another creator rolls back both tables and returns null`
  - `migration moves legacy rows to NEEDS_RECONNECT with external id legacy:{handle}`
  - `the widened partial unique index rejects a second INSTAGRAM collaboration with the same post_key`
- [ ] **Step 3: 단위 시험을 고치거나 더한다.**
  - 게이트: `CONNECT_PLATFORMS equals the platforms viaSnsMetrics sends to the new path`. 이 시험은 이미 있으니 기대값만 고친다.
  - 제출:
    - `instagram post without connection and without per-view pay is accepted without ownership check`
    - `instagram post with per-view pay and no connection is 409 '인스타그램 계정을 먼저 연결해 주세요.'`
    - `platformLabel(INSTAGRAM)`는 `인스타그램`이다.
  - 오퍼: `requiredConnection INSTAGRAM depends on an ACTIVE sns connection, not the mirror row`
- [ ] **Step 4: 마이그레이션을 `cora_test`에만 적용한다.** `cd api && node scripts/with-test-db.js npx prisma migrate deploy`. 실제 명령은 `scripts/with-test-db.js`가 하는 방식을 따른다. `prisma generate`는 조율 세션에 먼저 알리고 한다(2단계 3장 주의).
- [ ] **Step 5: 구현한다.**
  - 위 파일을 고친다.
  - e2e 주소 `?views=N`·`?views=unavailable`은 `reel/views-N/`·`reel/unavailable/` 모양으로 옮긴다. 상수 함수 이름은 빌더가 정한다.
  - 인스타그램 연결이 필요한 e2e는 `connectInstagram`을 쓴다.
  - `SNS_PLATFORMS_ENABLED`를 명시하는 e2e(`sns-connections`, `sns-tiktok-flow`)는 필요한 곳에 `INSTAGRAM`을 더한다.
- [ ] **Step 6: e2e 시험을 더한다** (`test/instagram.e2e-spec.ts`)
  - `connects instagram through the sns connections api and shows it in GET /instagram/connection`
  - `rejects complete with another user's state (400)`
  - `rejects a personal account (409 with the personal account message)`
  - `old instagram connect endpoints are gone (404)`
  - `instagram deauthorize callback revokes and deletes the mirror`
  - `oauth return route redirects without login`
  - `per-view reels end to end: connect → accept → pay → submit (someone else's post 409, same post twice 409) → snapshot stores views and metrics → disconnect blocked while in progress`
- [ ] **Step 7: 전부 돌린다.**
  - `cd api && yarn jest`
  - `yarn test:db`
  - `yarn test:e2e`(파일 하나씩 순차로, 2단계와 같다)
  - `yarn lint && yarn build`
  - `git diff --stat -- api/openapi.json`이 연결 API 변화만 보이는지 본다.

  기대: 모두 통과. 실패하면 출력을 그대로 기록한다.
- [ ] **Step 8: 커밋한다.** `feat: 인스타그램 연결·조회수를 새 SNS 길로 합치고 옛 연결 행 옮기기`

### Task 5: 앱 — 실제 OAuth 연결과 딥링크

**Files:**
- Run: `./scripts/gen-api.sh`(Task 4의 `openapi.json` 기준)
- Modify: `app/pubspec.yaml`(`app_links`를 직접 의존성으로, 잠금 파일에 있는 버전 그대로)
- Modify: `app/lib/features/instagram_connect/domain/instagram_repository.dart`
  - `Future<String> begin()` → `Future<InstagramConnectStart> begin()`. `InstagramConnectStart { String connectUrl; String state; }`이고, `state`는 `connectUrl`의 쿼리에서 읽는다.
  - `complete(String code)` → `complete({required String code, required String state})`
- Modify: `app/lib/features/instagram_connect/data/api_instagram_repository.dart`. begin·complete는 `SnsConnectionsApi`(`instagram`)를 쓰고, `fetch`는 그대로다.
- Create: `app/lib/features/instagram_connect/data/sns_callback_link.dart`. `SnsCallback? parseSnsCallback(Uri uri)`는 `scheme=='cora' && host=='sns-callback' && platform=='instagram'`일 때만 값을 돌려준다. `SnsCallback`은 `code`·`state` 또는 `denied` 중 하나다.
- Create: `app/lib/features/instagram_connect/data/connect_url_launcher.dart`. 포트 `ConnectUrlLauncher { Future<void> open(String url); }`와 `url_launcher`의 `externalApplication` 실제 구현이다.
- Modify: `app/lib/features/instagram_connect/presentation/viewmodels/instagram_connect_view_model.dart`
  - `begin()`은 주소를 열고 바쁨을 유지한다.
  - `onCallback(SnsCallback)`은 `complete` 또는 실패 문구다.
  - 앱이 앞으로 돌아왔는데 딥링크가 없으면 바쁨을 푼다(`AppLifecycleSignal` 재사용).
- Modify: `app/lib/features/instagram_connect/presentation/pages/fake_instagram_connect_page.dart`(begin으로 state를 받은 뒤 complete)
- Modify: `app/lib/core/navigation/app_router.dart`(`onEnter`에서 `cora://sns-callback`도 `Block.stop`), `app/lib/main.dart`(app_links 구독 → 공급자로 전달, 초기 링크 포함, 로그인 전이면 버림)
- Modify: `app/android/app/src/main/AndroidManifest.xml`(`<data android:scheme="cora" android:host="sns-callback"/>`)
- Test: `app/test/features/instagram_connect/…`

- [ ] **Step 1: 시험을 쓴다.**
  - `parseSnsCallback accepts cora://sns-callback?platform=instagram&code&state, rejects other hosts, schemes and login-callback`
  - `begin opens the connect url in the external launcher and stays busy`
  - `a callback with code and state completes the connection`
  - `a denied callback shows connectFailedMessage and clears busy`
  - `resuming the app without a callback clears busy`
  - `fake connect page completes with the state from begin`
  - 라우터: `sns-callback link is blocked in place, not routed`
- [ ] **Step 2: 실패 → 구현 → 통과.** `cd app && flutter analyze && flutter test`
- [ ] **Step 3: 시뮬레이터에서 확인한다(EA28D105, 개발 빌드).**
  1. 가짜 연결 → 수락이 되는지 본다.
  2. `xcrun simctl openurl EA28D105 "cora://sns-callback?platform=instagram&error=denied"`로 실패 문구가 보이는지 본다.
  3. 스크린샷 두 장을 `.superpowers/sdd/2026-12-12-sns-metrics-instagram-real/`에 둔다.
- [ ] **Step 4: 커밋한다.** `feat: 앱 인스타그램 연결을 실제 OAuth와 딥링크로`

### Task 6: 포트폴리오·팔로워용 실제 `InstagramPort` (빠듯하면 뺀다)

**Files:**
- Modify: `api/src/core/integrations/instagram/instagram.port.ts`(`beginConnect`·`completeConnect` 삭제), `fake-instagram.adapter.ts`, `test/support/port-contracts/instagram.contract.ts`
- Create: `api/src/core/integrations/instagram-login/instagram-portfolio.adapter.ts` (+spec)
- Modify: `integrations.module.ts`(`INSTAGRAM_ADAPTER=real`)
- Modify: `InstagramLoginClient`. `listMedia(accessToken, userId, limit: number)`과 `download(url: string): Promise<{ bytes: Buffer; contentType: string }>`를 더한다.

**Interfaces:**
- Consumes: Task 1 클라이언트, Task 4 `openInstagramAccessToken`(서비스 쪽)
- Produces: `class InstagramPortfolioAdapter extends InstagramPort`

- [ ] **Step 1: 시험을 쓴다.**
  - `listPosts maps IMAGE/VIDEO/CAROUSEL_ALBUM to PHOTO/VIDEO (carousel first child), drops posts without media_url, durationSec null`
  - `fetchMedia only downloads https from *.cdninstagram.com or *.fbcdn.net and does not follow redirects`
  - `fetchMedia rejects bodies over 100MB and unexpected content types`
  - `fetchFollowers reads followers_count`
- [ ] **Step 2: 실패 → 구현 → 통과.** 블로그 `safe-get.ts`·`public-address.ts`를 재사용할 수 있으면 쓴다. `cd api && yarn jest src/core/integrations src/matching/instagram && yarn lint && yarn build`, 그리고 `yarn test:e2e test/instagram.e2e-spec.ts test/featured-posts*.e2e-spec.ts`
- [ ] **Step 3: 커밋한다.** `feat: 포트폴리오 가져오기용 실제 인스타그램 어댑터`

### Task 7: 소유자 준비 확인 → 개발 DB → 스테이징 한 번

- [ ] **Step 1: 소유자 준비 확인.** 설계 8장 표를 소유자에게 보내고 답을 기다린다. 키·계정이 없으면 progress.md에 "소유자 준비 대기"로 적고 멈춘다.
- [ ] **Step 2: 개발 DB 마이그레이션(소유자 직접 답 뒤).** Task 4 Step 1의 중복 쿼리를 먼저 개발 DB에 돌린다. 결과를 보고 소유자 답을 받은 뒤 `prisma migrate deploy`를 한다.
- [ ] **Step 3: 스테이징 실제 연동.** 테스터 계정으로 아래를 차례로 한다.
  1. 앱에서 연결
  2. 릴스 링크 제출(소유 확인 통과)
  3. 스냅샷 작업 수동 실행(운영 명령 또는 작업 큐)
  4. `view_snapshots.views`·`metrics` 확인
  5. 사장님 조회 화면 확인
  6. 인스타그램 설정에서 앱을 제거하고 `REVOKED`가 되는지 확인(설계 10장 2번)

  설계 10장 1~5의 결과를 progress.md와 설계 10장에 적는다.
- [ ] **Step 4: push는 소유자 확인 뒤 한 번.**
