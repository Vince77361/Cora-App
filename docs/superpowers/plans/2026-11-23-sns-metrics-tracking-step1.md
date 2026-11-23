# SNS 성과 트래킹 1단계 구현 계획 — DB 기반과 정산 읽기 경로 연결

- 작성일: 2026-11-23
- 설계: `docs/superpowers/specs/2026-11-23-sns-metrics-tracking-step1-design.md`(이 계획의 근거. 이하 "1단계 설계"). 상위: `2026-11-23-sns-metrics-tracking-design.md`(5장, 11장). 공통 모델(`2026-11-11-collaboration-common-model.md`)이 우선한다. 소유자가 2026-11-23 1단계 설계를 승인했다.
- 선행: 0단계 구현이 `main`에 있다(`api/src/integrations/platform-metrics/`, 커밋 fc22991·5aeea3b·d1153db·c3cb957·02bae1b).
- 진행 기록: `.superpowers/sdd/2026-11-23-sns-metrics-tracking/progress.md`(0단계 원장에 이어 쓴다. 1단계 항목은 `## Step 1` 아래).
- 범위 밖(1단계 설계 12장): 공개 API·`openapi.json`·앱·`ContentFormat` 변경, 연결·해제 엔드포인트, 토큰 갱신·해제 작업, Meta 삭제·해제 콜백, 실제 어댑터, 인스타그램의 새 경로 전환, 같은 게시물 재사용 금지, 이상치 운영자 알림.

## Global Constraints

- `CLAUDE.md`의 모든 규칙과 0단계 구현자 규칙(`.superpowers/sdd/2026-11-23-sns-metrics-tracking/implementer-rules.md`). 특히: `main`에 바로 커밋(브랜치·push 금지), 한국어 conventional commit + `Co-Authored-By: <실제 모델 이름> <noreply@anthropic.com>`, 경로 지정 커밋만, 비밀값 파일 읽기 금지, 주석은 한국어로 "왜", 테스트 이름은 영어 문장, 시각은 `Clock` 주입.
- **공개 API 불변**: 이 계획의 어떤 작업도 `api/openapi.json`, `app/**`, `ContentFormat` enum을 바꾸지 않는다. 컨트롤러·DTO·`@ApiProperty`를 더하거나 고치지 않는다(이 단계에는 컨트롤러가 없다). 작업이 끝날 때마다 `git diff --stat -- api/openapi.json app` 가 비어 있음을 보고서에 적는다(다른 세션의 미커밋 변경이 보이면 그 파일들이 내 변경이 아님을 `git diff` 대상 경로를 내 파일로 좁혀 확인).
- **인스타그램은 옛 길 그대로**(1단계 설계 Ruling 2): 인스타그램·네이버 블로그·`platform`이 null인 협업의 조회수 읽기는 지금 코드와 동작이 같다. 기존 e2e(`test/*.e2e-spec.ts`)는 **한 줄도 고치지 않고** 통과해야 한다.
- **DB를 쓰는 명령은 조율 세션이 허락한 작업에서만**: `yarn test:db`, `yarn test:e2e`, `yarn prisma migrate dev/deploy`, `yarn seed:*`. 허락 상태는 원장 `## Step 1`의 첫 줄 "DB 허락:"에 컨트롤러가 적는다(없으면 허락 전). T1·T2·T4·T6은 DB 없이 한다(`yarn jest <경로>` 단위 시험, `yarn prisma generate`는 허용). T3·T5의 마이그레이션 적용·DB 시험·e2e는 허락 뒤. 허락 전에는 마이그레이션 SQL을 쓰고 `yarn prisma generate`·타입 검사·DB 없는 단위 시험까지만 하고 NEEDS_CONTEXT("DB 허락 대기")로 돌아온다. `prisma migrate reset` 금지.
- **다른 세션과 같은 작업 폴더를 쓴다.** 작업 시작 전에 `git status --short <내가 고칠 경로>`로 미커밋 변경이 있는지 본다. **내 작업이 고칠 파일에 다른 세션의 미커밋 변경이 이미 있으면 멈추고 NEEDS_CONTEXT.** 특히 겹칠 수 있는 파일: `api/src/config/env.ts`(+spec), `api/src/integrations/integrations.module.ts`(+spec), `api/src/integrations/assert-no-fakes.spec.ts`, `api/test/setup-env.ts`, `api/prisma/schema.prisma`, `api/src/settlements/**`, `api/test/*.e2e-spec.ts`. 고칠 때는 줄을 더하는 방식으로 최소 변경한다.
- 다른 모듈은 `api/src/integrations/platform-metrics/index.ts`(barrel, T1이 만든다)로만 0단계 코드를 import한다. Prisma `SnsPlatform` enum과 TS `SnsPlatform` 타입이 겹치므로 Prisma 쪽은 `import { SnsPlatform as PrismaSnsPlatform } from '@prisma/client'`로 별칭한다.
- 토큰(access·refresh)은 `SnsMetricsService` 함수 안에서만 복호화하고, 반환값·로그·오류 메시지·BullMQ 작업 데이터에 싣지 않는다. 오류 메시지·로그에 응답 본문, URL 쿼리(`access_token=`), 토큰 값이 들어가지 않는다.
- 새 패키지를 받지 않는다. 서버 Node는 `source ~/.nvm/nvm.sh && cd api && nvm use`(Node 26).
- 한 번에 구현 에이전트 하나. 서버 e2e·db는 `cora_test`를 단독으로 쓴다.

## Review Focus

1. **인스타그램·블로그·null 협업의 동작이 그대로**: `readViews`·제출·스냅샷 경로가 `viaSnsMetrics(platform)`이 거짓이면 옛 코드와 같은 호출·같은 결과다. 기존 e2e 무수정 통과. (T5)
2. **토큰이 새지 않는다**: 복호화한 토큰이 반환값·로그·오류·작업 데이터에 안 실린다. 오류 메시지에 URL 쿼리·응답 본문이 안 실린다. (T4, T5)
3. **OAuth `state` 변조·재사용 범위**: 서명·만료·사용자·플랫폼 불일치가 모두 거절된다. 서명 비교는 상수 시간이다. 키가 없으면 만들지도 검증하지도 않고 오류다. (T1)
4. **마이그레이션 안전**: 새 테이블마다 RLS를 켜고 정책이 없다. 직접 SQL에 `public.`이 없다. 기존 표의 열은 null 허용이고 옛 행이 그대로 읽힌다. `applications`·`offers`의 Prisma 밖 인덱스를 DROP하지 않는다. `content_format` enum이 바뀌지 않았다. (T3)
5. **정산을 막지 않는다**: 이상치 계산·`metrics` 저장 실패가 스냅샷 저장·정산을 막지 않는다. 오류 매핑 표대로 "못 읽음"과 "다시 던짐"이 갈린다. (T2, T5)
6. **공개 API 불변**: `git diff -- api/openapi.json app` 비어 있음. (모든 작업)

---

### Task 1: 0단계 Minor 반영, 포트 시그니처(OAuth state·PKCE), `oauth-state.ts`, barrel

**Files:**
- Modify: `api/src/integrations/platform-metrics/sns-connect.port.ts`, `fake-sns-connect.adapter.ts`(+ spec), `fake-platform-metrics.adapter.ts`(+ spec)
- Create: `api/src/integrations/platform-metrics/index.ts`, `api/src/sns-metrics/oauth-state.ts`, `api/src/sns-metrics/oauth-state.spec.ts`
- 먼저 읽을 것: 1단계 설계 5장·Ruling 8·10, 0단계 최종 검토 `.superpowers/sdd/2026-11-23-sns-metrics-tracking/final-review.md`의 "1단계로 넘길 것" 3번, `task-2-review.md`의 Minor 1·4, `api/src/common/clock.ts`, `api/test/support/fake-clock.ts`.

**Interfaces — Produces:**

```ts
// sns-connect.port.ts (시그니처 변경)
abstract beginConnect(platform: ApiMetricPlatform, creatorId: string,
  params: { state: string; codeChallenge?: string }): Promise<{ connectUrl: string }>;
abstract completeConnect(platform: ApiMetricPlatform, creatorId: string,
  params: { code: string; codeVerifier?: string }):
  Promise<{ externalAccountId: string; handle: string; token: SnsTokenSet; scopes: string[] }>;

// sns-metrics/oauth-state.ts — 순수 함수(시각은 Clock 값을 인자로 받는다)
export interface OAuthStatePayload { creatorId: string; platform: ApiMetricPlatform }
export function createOAuthState(key: Buffer, payload: OAuthStatePayload, now: Date): string;
export type OAuthStateResult =
  | { ok: true; payload: OAuthStatePayload }
  | { ok: false; reason: 'MALFORMED' | 'BAD_SIGNATURE' | 'EXPIRED' };
export function verifyOAuthState(key: Buffer, state: string, now: Date): OAuthStateResult;
export function pkceVerifierFor(key: Buffer, state: string): string;          // base64url(HMAC-SHA256(pkceKey, state))
export function pkceChallengeFor(verifier: string): string;                   // base64url(SHA256(verifier)), S256
```

**동작(1단계 설계 5장 그대로):**
- `state` = `base64url(JSON payload) + '.' + base64url(HMAC-SHA256(signKey, 그 앞부분 문자열))`. payload = `{ c: creatorId, p: platform, n: 16바이트 난수 base64url, e: 만료(발급 + 10분, epoch ms) }`. `signKey`와 `pkceKey`는 인자 `key`에서 HKDF-SHA256(`crypto.hkdfSync`, info `'sns-oauth-state'`·`'sns-oauth-pkce'`, 32바이트)로 각각 유도한다. 난수는 `crypto.randomBytes`(시험은 만료·서명만 보므로 난수가 달라도 된다).
- `verifyOAuthState`: 형식이 점 하나로 나뉘지 않거나 base64url·JSON이 깨지면 `MALFORMED`, 서명이 틀리면 `BAD_SIGNATURE`(서명 비교는 `crypto.timingSafeEqual`, 길이가 다르면 `BAD_SIGNATURE`), `now ≥ 만료`면 `EXPIRED`. 호출한 쪽(2단계 서비스)이 `payload.creatorId`가 로그인 사용자와 같은지, `payload.platform`이 경로와 같은지 비교한다 — 이 함수는 그 비교를 하지 않는다(payload를 돌려준다). 길이 4KB를 넘는 입력은 `MALFORMED`.
- 유도 키 길이는 `key`가 32바이트가 아니면 `Error`(키가 없거나 틀리면 만들지도 검증하지도 않는다).
- `index.ts`(barrel): 0단계 폴더의 **공개할 것만** export — `sns-platform`(`SNS_PLATFORMS`, `SnsPlatform`, `API_METRIC_PLATFORMS`, `ApiMetricPlatform`, `canReadByApi`, `PostRef`), `parseSnsPostUrl`, `platform-metrics.port`(포트·타입·오류 5개), `sns-connect.port`, `view-definitions`(`VIEW_DEFINITIONS`, `primaryViewsOf`), `anomaly`(`detectViewAnomalies`, `ANOMALY_POLICY`, `AnomalyFlag`). **가짜 어댑터는 barrel에 넣지 않는다**(DI 모듈만 직접 import한다).
- 가짜 `FakeSnsConnectAdapter`: `beginConnect(platform, creatorId, params)`의 `connectUrl`에 `state`(와 있으면 `code_challenge`)를 `URLSearchParams`로 싣는다. `completeConnect(platform, creatorId, params)`는 `params.code`가 핸들이다(0단계와 같음). 틱톡 `refresh`는 **access token도 바꾼다**(`accessToken`의 끝 `#N`처럼 갱신 횟수를 세어, 새 토큰을 저장하지 않으면 시험이 실패하게 한다. refresh token의 `#N`과 같은 방식).
- 가짜 `FakePlatformMetricsAdapter.readMetrics`: 시나리오 `notmine`이면 `SnsPostNotOwnedError`(우선순위는 `expired` 다음, 플랫폼 불일치와 같은 단계). 시나리오 정규식 `views-(\d+)`·`likes-(\d+)`에 단어 경계를 더한다(`(?:^|[^a-z0-9])`로 앞을 확인해 `reviews-5`·`dislikes-3`이 걸리지 않게).

**Tests:**
- `oauth-state.spec.ts`: 정상 왕복(payload 보존), payload 한 글자 변조 → `BAD_SIGNATURE`, 서명 한 글자 변조 → `BAD_SIGNATURE`, 다른 키 → `BAD_SIGNATURE`, 만료 1ms 전 통과·정각 `EXPIRED`, 점이 없는/둘인 문자열·빈 문자열·4KB 초과 → `MALFORMED`, 깨진 base64url·JSON → `MALFORMED`, 같은 입력에서 두 번 만든 `state`가 서로 다름(난수), `pkceVerifierFor`가 같은 `state`에 결정적·다른 `state`에 다른 값·43자 이상 base64url, `pkceChallengeFor`가 RFC 7636 부록 B 예시(verifier `dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk` → challenge `E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM`)와 같음, 키 길이 오류, 만료 시각이 `now` 기준 정확히 10분.
- 가짜 시험: 위 변경 동작(틱톡 refresh 뒤 access가 옛 값과 다름, `notmine` 읽기 오류, `reviews-5` 핸들이 views 5가 아님, `connectUrl`에 `state`·`code_challenge`가 인코딩되어 들어감).

**Steps:** 시험부터(RED) → 구현 → `cd api && source ~/.nvm/nvm.sh && nvm use && yarn jest src/integrations/platform-metrics src/sns-metrics src/common/sns-policy.spec.ts` 통과 → `yarn tsc --noEmit -p tsconfig.json` → eslint·prettier(바꾼 파일만) → 커밋.
**Commit:** `feat: SNS 연결 포트에 OAuth state·PKCE 추가와 서명된 state 구현, 0단계 가짜 구현 보강`

---

### Task 2: 읽기 경로의 순수 함수 — 오류 매핑, 스냅샷 `metrics`, 길 선택, 협업의 게시물 해석

**선행:** Task 1.

**Files:**
- Create: `api/src/sns-metrics/view-read-errors.ts`, `snapshot-metrics.ts`, `via-sns-metrics.ts`, `post-ref-of.ts`와 각각의 `*.spec.ts`
- 먼저 읽을 것: 1단계 설계 4장(오류 표)·6장(metrics 모양)·7장, `api/src/integrations/view-count/view-count.port.ts`(`ViewCountUnavailableError`), `api/src/integrations/platform-metrics/{platform-metrics.port.ts,view-definitions.ts,anomaly.ts,sns-post-url.ts}`, `api/src/settlements/settlements.service.ts`의 `readViews`(약 620-645행, 현재 동작 그대로 이어져야 한다).

**Interfaces — Produces:**

```ts
// via-sns-metrics.ts
export const VIA_LEGACY_VIEW_COUNT: readonly SnsPlatform[] = ['INSTAGRAM']; // 3단계에서 비운다
export function viaSnsMetrics(platform: SnsPlatform | null): boolean;
// platform이 null이 아니고 canReadByApi이며 VIA_LEGACY_VIEW_COUNT에 없으면 참. 타입 술어가 아니라 boolean이다(거짓 가지에서 타입이 거짓말을 하는 것을 막는다 — Task 2 검토 Minor 4). 참 가지에서 ApiMetricPlatform이 필요하면 canReadByApi로 다시 좁힌다.

// post-ref-of.ts — 협업의 게시물 해석
export function postRefOf(c: { platform: SnsPlatform | null; postKey: string | null; submittedUrl: string | null }): PostRef | null;
// platform·postKey가 둘 다 있으면 그것(url은 submittedUrl을 parse한 url, 없으면 postKey로 만들지 않고 null 반환 대신 { platform, postKey, url: submittedUrl ?? '' }).
// 없으면 submittedUrl을 parseSnsPostUrl로 해석한다. 둘 다 안 되면 null.

// view-read-errors.ts
export class SnsReadFailedError extends Error { constructor(readonly kind: 'RATE_LIMITED' | 'UNKNOWN') } // 메시지는 kind 이름만
export type ViewReadOutcome =
  | { kind: 'VIEWS'; views: number; metrics: PostMetrics }
  | { kind: 'UNREADABLE'; reason: 'NO_VALUE' | 'UNAVAILABLE' | 'TOKEN_EXPIRED' | 'NOT_OWNED' | 'NO_CONNECTION' | 'RATE_LIMITED_FINAL' };
// 던질 것(재시도)은 SnsReadFailedError로 감싸 던진다.
export function mapReadFailure(error: unknown, ctx: { finalAttempt: boolean }): ViewReadOutcome | never;
export function outcomeOfMetrics(platform: ApiMetricPlatform, metrics: PostMetrics): ViewReadOutcome; // primaryViewsOf가 null이면 NO_VALUE

// snapshot-metrics.ts
export interface SnapshotMetrics { v: 1; platform: SnsPlatform; viewsMetricName: string; likes?: number; comments?: number; shares?: number; saves?: number; reach?: number; replies?: number; reposts?: number; quotes?: number; anomalies: AnomalyFlag[] }
export function buildSnapshotMetrics(platform: ApiMetricPlatform, metrics: PostMetrics, input: { previousViews: number | null }): SnapshotMetrics;
export function parseSnapshotMetrics(json: unknown): SnapshotMetrics | null;
```

**동작:**
- `mapReadFailure`(1단계 설계 4장 표): `SnsMetricUnavailableError` → `UNREADABLE/UNAVAILABLE`, `SnsTokenExpiredError` → `UNREADABLE/TOKEN_EXPIRED`, `SnsPostNotOwnedError` → `UNREADABLE/NOT_OWNED`, `SnsRateLimitedError` → `ctx.finalAttempt`이면 `UNREADABLE/RATE_LIMITED_FINAL`, 아니면 `SnsReadFailedError('RATE_LIMITED')`를 던진다, 그 밖의 오류 → `ctx.finalAttempt`이면 `UNREADABLE/NO_VALUE`, 아니면 `SnsReadFailedError('UNKNOWN')`를 던진다. **던지는 오류의 메시지·`cause`·스택에 원래 오류의 메시지를 싣지 않는다**(종류 이름만. 원래 오류의 `name`은 로그용으로 `kind` 옆에 담을 수 있지만 메시지는 담지 않는다).
- `outcomeOfMetrics`: `primaryViewsOf`가 null이면 `NO_VALUE`, 아니면 `{ kind:'VIEWS', views, metrics }`.
- `buildSnapshotMetrics`: 0단계 `detectViewAnomalies`를 `{ views, likes, previousViews }`로 부른다(`usualViews`는 넣지 않는다 — 설계 6장). 이상치 계산이 `Error`를 던지면 삼키고 `anomalies: []`로 둔다(정산을 막지 않는다). 플랫폼이 주지 않은 지표 키는 넣지 않는다(`undefined`를 넣지 않는다). `observedAt`·`views`는 넣지 않는다.
- `parseSnapshotMetrics`: 객체가 아니거나 `v !== 1`이거나 `platform`·`viewsMetricName`·`anomalies`의 모양이 틀리면 null(오류를 던지지 않는다). 지표 값은 0 이상의 안전한 정수일 때만 채운다(아니면 그 키는 버리고 나머지는 유지). `anomalies`는 알려진 플래그만 남긴다.

**Tests:** 매핑 표의 모든 줄(`finalAttempt` 참·거짓 각각), 던진 오류의 메시지에 원래 오류의 메시지(예: `access_token=SECRET` 같은 문자열을 담은 오류)가 없음, `viaSnsMetrics` 6개 플랫폼과 null, `postRefOf`(platform·postKey 있음 / 없고 `submittedUrl` 해석 / 둘 다 안 됨 / 네이버 블로그), `buildSnapshotMetrics`(틱톡 — saves·reach 키 없음, 인스타그램, 이상치 계산이 던지면 빈 배열, previousViews 감소 → `VIEWS_DECREASED`), `parseSnapshotMetrics`(정상 왕복, `v` 2, 객체 아님, 음수·소수 지표 키 버림, 모르는 플래그 버림, `undefined` 키가 JSON에 안 남음).

**Steps:** 시험부터(RED) → 구현 → `yarn jest src/sns-metrics src/integrations/platform-metrics` → tsc → eslint·prettier → 커밋.
**Commit:** `feat: SNS 읽기 경로의 오류 매핑·스냅샷 지표·길 선택 순수 함수 추가`

---

### Task 3: DB 스키마, 마이그레이션, 연결 저장소 (DB 허락 뒤에 적용)

**선행:** Task 1·2(타입). **DB 허락 전에는 SQL 작성·`yarn prisma generate`·타입 검사까지만 하고 NEEDS_CONTEXT로 돌아온다.**

**Files:**
- Modify: `api/prisma/schema.prisma`(1단계 설계 2장의 enum 둘, 모델 둘, `Collaboration.platform`·`postKey`·인덱스, `ViewSnapshot.metrics`, `User.snsConnections` 역관계 — 줄을 더하는 방식으로만), `api/src/sns-metrics/sns-connections.repository.ts`
- Create: `api/prisma/migrations/<타임스탬프>_sns_connections/migration.sql`(`yarn prisma migrate dev --create-only`로 생성 후 SQL 확인·수정), `api/src/sns-metrics/sns-connections.repository.spec.ts`(DB 없는 부분이 있으면), `api/test/db/sns-metrics.db-spec.ts`
- 먼저 읽을 것: 1단계 설계 2장, `api/prisma/migrations/`의 최근 마이그레이션 두어 개(RLS·인덱스 쓰는 방식), `api/src/instagram/instagram.repository.ts`(패턴), `api/test/db/instagram.repository.db-spec.ts`·`rls.db-spec.ts`(시험 패턴), `api/test/db/setup-db.ts`.

**마이그레이션 규칙:**
- 새 테이블 `sns_connections`, `sns_data_deletion_requests`마다 `ALTER TABLE "<t>" ENABLE ROW LEVEL SECURITY;`(정책 없음). 직접 SQL에 `public.`을 쓰지 않는다. enum 타입 이름은 `sns_platform`, `sns_connection_status`(`@@map`).
- `collaborations`에 `platform sns_platform NULL`, `post_key text NULL`, 인덱스 `collaborations_platform_post_key_idx`(`(platform, post_key)`, **유일 아님**). `view_snapshots`에 `metrics jsonb NULL`. **`content_format` 타입을 건드리지 않는다.**
- `yarn prisma migrate dev --create-only`가 만든 SQL에 `applications`·`offers`의 부분 유니크 인덱스를 DROP하는 줄이 있으면 지운다(Prisma 스키마 밖 인덱스). drift·reset을 말하면 멈추고 BLOCKED.
- 적용은 `yarn prisma migrate deploy`(허락 뒤). `migrate dev`로 개발 DB를 바로 바꾸지 않는다(기존 계획들과 같은 절차).

**`SnsConnectionsRepository`(Prisma는 여기서만):**
```ts
findActive(creatorId: string, platform: PrismaSnsPlatform): Promise<SnsConnection | null>; // status ACTIVE, deletedAt null
findByAccount(platform, externalAccountId): Promise<SnsConnection | null>;
upsert(creatorId, platform, data: {...}): Promise<SnsConnection | null>; // (platform, externalAccountId)를 다른 크리에이터가 먼저 가졌으면 null — instagram.repository의 handleTaken 방식
markStatus(id, status, lastErrorCode?): Promise<void>;
markRead(id, at: Date): Promise<void>;
// 이 단계에서 쓰는 것은 findActive뿐이고 나머지는 2단계(연결 API)가 쓴다. 만들어 두되 DB 시험으로 고정한다.
```
`findActive`는 `status = 'ACTIVE'`이고 `deleted_at`이 null인 행만 돌려준다. 시간은 인자로 받는다(저장소에서 `new Date()` 금지).

**DB 시험(`sns-metrics.db-spec.ts`):** 마이그레이션이 적용된 스키마에서 — 연결 저장·`(creator_id, platform)` 유일(같은 크리에이터가 같은 플랫폼 두 번 → 한 줄 갱신), `(platform, external_account_id)` 유일(다른 크리에이터 → `upsert`가 null), `status` 전이와 `findActive`가 `NEEDS_RECONNECT`·`REVOKED`를 안 돌려줌, `scopes` 배열 왕복, `collaborations.platform`·`post_key` 기록과 null 옛 행이 그대로 읽힘, `view_snapshots.metrics` JSON 왕복과 null, `rls.db-spec.ts` 패턴으로 새 두 테이블에 RLS가 켜지고 정책이 없음, `content_format` enum 값이 그대로 4개(`SHORTS`, `REELS`, `CARD_NEWS`, `BLOG`).

**Steps:** 스키마·SQL 작성 → `yarn prisma generate`·tsc(허락 전 여기까지) → (허락 뒤) `yarn prisma migrate deploy` → `yarn test:db`(이 작업의 db-spec과 기존 db-spec 전부) → 커밋. `git diff --stat -- api/openapi.json app` 비어 있음 확인.
**Commit:** `feat: SNS 연결·삭제 요청 표와 협업·스냅샷 열 추가, 연결 저장소`

---

### Task 4: `SnsMetricsModule`·`SnsMetricsService`, 환경 키, 어댑터 등록

**선행:** Task 1·2. 저장소는 Task 3이 만든 인터페이스를 쓰지만 이 작업의 시험은 **손으로 쓴 가짜 저장소**로 돈다(DB 없음). Task 3의 `SnsConnectionsRepository` 클래스가 아직 없으면 Task 4가 `sns-metrics/sns-connections.reader.ts`에 `SnsConnectionsReader` 추상 클래스(`findActive`만)를 정의하고 Task 3의 저장소가 그것을 구현하게 한다(T3가 먼저 끝났으면 저장소가 `SnsConnectionsReader`를 `extends`/`implements`하도록 한 줄 더한다).

**Files:**
- Create: `api/src/sns-metrics/sns-connections.reader.ts`, `sns-metrics.service.ts`, `sns-metrics.module.ts`, `sns-metrics.service.spec.ts`, `api/test/support/fake-sns-connections.reader.ts`
- Modify: `api/src/config/env.ts`(+ `env.spec.ts`), `api/src/integrations/integrations.module.ts`(+ `integrations.module.spec.ts`), `api/src/integrations/assert-no-fakes.spec.ts`, `api/test/setup-env.ts`, `api/.env.example`
- 먼저 읽을 것: 1단계 설계 3장·8장, `api/src/config/env.ts`(`DEV_DEFAULT_ADAPTER_KEYS`, `PAYOUT_ACCOUNT_KEY` 검증 방식), `api/src/integrations/integrations.module.ts`(기존 `fake`/`real` 팩토리 패턴), `api/src/common/common.module.ts`(`SecretBox` 제공 방식), `api/src/integrations/assert-no-fakes.ts`. **겹침 확인:** `git status --short api/src/config api/src/integrations api/test/setup-env.ts api/.env.example` — 다른 세션의 미커밋 변경이 있으면 멈추고 NEEDS_CONTEXT.

**환경(1단계 설계 8장):**
- `PLATFORM_METRICS_ADAPTER`, `SNS_CONNECT_ADAPTER`를 `DEV_DEFAULT_ADAPTER_KEYS`에 더한다(개발·테스트에서 비면 `fake`, 운영에서는 직접 적어야 하고 `fake`면 `assertNoFakesInProduction`이 시작을 거부 — 이 파일의 기존 규칙, 시험으로 고정).
- `SNS_PLATFORMS_ENABLED`: 쉼표 구분 목록, 기본·빈 값은 빈 목록, 공백을 trim하고 중복을 제거, `SnsPlatform` 이름이 아닌 값이 있으면 시작 거부. 서비스는 `env`에서 읽은 파싱 결과(`readonly SnsPlatform[]`)를 `ConfigService`로 받는다(파싱 함수는 `env.ts` 옆 순수 함수로 두고 시험).
- `SNS_TOKEN_KEY`: 32바이트 base64(`PAYOUT_ACCOUNT_KEY`와 같은 방식·같은 오류 문구 형태). 개발·테스트에서는 비어도 시작(있으면 형식 검사), 운영에서는 `SNS_PLATFORMS_ENABLED`가 비어 있지 않으면 필수.
- `integrations.module.ts`: `PlatformMetricsPort`·`SnsConnectPort`를 `fake`면 가짜(`FakePlatformMetricsAdapter(clock)`, `FakeSnsConnectAdapter(clock)`), 그 밖(`real`)이면 기존 패턴대로 `AppError('INTERNAL', '실제 SNS 지표·연결 연동은 아직 구현되지 않았어요.')`로 시작 거부. 두 포트를 exports에 더한다.
- `test/setup-env.ts`·시험 env 목록: `PLATFORM_METRICS_ADAPTER=fake`, `SNS_CONNECT_ADAPTER=fake`(`assert-no-fakes.spec.ts`·`env.spec.ts`·`integrations.module.spec.ts`의 어댑터 키 목록에도 더한다 — 기존 시험이 키 목록을 전수로 검사한다).
- `.env.example`: 0단계가 주석으로 넣은 11개 키 중 이 단계에서 `env.ts`가 읽는 것(`PLATFORM_METRICS_ADAPTER`, `SNS_CONNECT_ADAPTER`, `SNS_PLATFORMS_ENABLED`, `SNS_TOKEN_KEY`)의 주석("아직 읽지 않는다")을 현재 동작에 맞게 고치고, 나머지 7개(Meta·스레드·틱톡 앱 키, 리다이렉트 주소)는 "3단계가 읽는다"로 남긴다. 값은 쓰지 않는다. `api/.env`는 읽지 않는다.

**`SnsMetricsModule`/`SnsMetricsService`(1단계 설계 3장):**
- 주입: `SnsConnectionsReader`, `PlatformMetricsPort`, 새 토큰 `SNS_SECRET_BOX`(= `new SecretBox(config.get('SNS_TOKEN_KEY'))`, 이 모듈이 제공), `Clock`.
- `verifyOwned(creatorId: string, ref: PostRef): Promise<'owned' | 'not-owned' | 'no-connection'>`: `ref.platform`이 `canReadByApi`가 아니면 `Error`(호출한 쪽이 먼저 `viaSnsMetrics`로 가른다). 활성 연결이 없으면 `no-connection`. 토큰 복호화 실패(키 없음·변조)는 `no-connection`이 아니라 `SnsReadFailedError('UNKNOWN')`로 던진다(운영 설정 오류이므로 조용히 거부하지 않는다). 포트가 `SnsTokenExpiredError`를 던지면 `no-connection`으로 본다(토큰이 죽은 연결은 없는 것과 같다). 그 밖은 포트의 불리언.
- `readViews(collaboration: { id, creatorId, submittedAt, platform, postKey, submittedUrl }, ctx: { finalAttempt: boolean }): Promise<ViewReadOutcome & { previousViews?: never }>`: `postRefOf`로 ref를 얻고(없으면 `UNREADABLE/NO_VALUE`), 활성 연결이 없으면 `UNREADABLE/NO_CONNECTION`, 토큰을 복호화해 `PlatformMetricsPort.readMetrics(connection, ref, { submittedAt })`를 부르고 `outcomeOfMetrics`/`mapReadFailure`로 돌려준다. 성공하면 연결의 `lastReadAt`을 갱신하지 **않는다**(갱신은 2단계 저장소 쓰기 — 이 단계의 서비스는 읽기 전용 `SnsConnectionsReader`만 안다).
- 복호화한 토큰은 함수 지역 변수에만 두고 로그를 남기지 않는다. 로거를 쓴다면 `kind`·플랫폼·협업 id만.
- `SnsMetricsModule`은 `SnsMetricsService`를 export하고, `SnsConnectionsReader`는 `SnsConnectionsRepository`(T3)를 `useExisting`으로 묶는다(T3가 끝나 있을 때). T3가 아직 없으면 `SnsConnectionsReader`에 대한 provider는 Task 5가 연결한다 — 이 경우 보고서에 적는다.

**Tests(`sns-metrics.service.spec.ts`, 손으로 쓴 가짜 저장소·가짜 포트·`FakeClock`):** `verifyOwned`(no-connection, 토큰 만료 연결 → no-connection, not-owned, owned, `canReadByApi`가 아닌 플랫폼에 `Error`, 복호화 실패는 던짐), `readViews`(정상 → `VIEWS` + 보조 지표, `views` null → `NO_VALUE`, 오류 매핑 표 전 줄, 연결 없음, ref 없음), **토큰이 새지 않음**(포트가 `accessToken` 문자열을 오류 메시지에 담아 던져도 서비스가 던지는 오류·로그 출력에 그 문자열이 없음 — `Logger`를 가짜로 바꿔 모든 출력에 대해 단정), `env.spec.ts`(새 키 4개: 기본값, 운영 fake 거부, `SNS_PLATFORMS_ENABLED` 파싱·잘못된 이름, `SNS_TOKEN_KEY` 형식·운영 필수 조건), `integrations.module.spec.ts`(`fake` 선택, `real`이면 시작 거부), `assert-no-fakes.spec.ts`(새 `_ADAPTER` 키가 자동 검사됨).

**Steps:** 시험부터(RED) → 구현 → `yarn jest src/sns-metrics src/config src/integrations` 통과 → tsc → eslint·prettier → 커밋(고친 파일 경로를 모두 지정).
**Commit:** `feat: SNS 지표 모듈·서비스와 어댑터·환경 키 연결`

---

### Task 5: 정산 읽기 경로·제출 흐름 연결, 스냅샷 `metrics` 저장, e2e (DB 허락 뒤)

**선행:** Task 1~4. **마이그레이션 적용·`test:db`·`test:e2e`는 DB 허락 뒤.** 허락 전에는 코드·단위 시험·타입 검사까지만 하고 NEEDS_CONTEXT.

**Files:**
- Modify: `api/src/settlements/settlements.service.ts`(`readViews`, `ensureSnapshot`), `settlements.repository.ts`(`NewSnapshot`에 `metrics?: Prisma.InputJsonValue | null`, `createSnapshotIfAbsent`, 직전 날 스냅샷 조회는 기존 `listSnapshots`·`latestSnapshots` 재사용), `submissions.service.ts`, `settlements.module.ts`(`SnsMetricsModule` import), `api/src/collaborations/collaborations.repository.ts`(`CollaborationPatch`에 `platform`·`postKey` 한 줄씩 — 이 인터페이스에 줄만 더한다)
- Test: 위 파일들의 기존 spec에 케이스 추가(기존 단정은 고치지 않는다), 새 `api/test/sns-metrics.e2e-spec.ts`, `api/test/db/`의 기존 정산 관련 db-spec은 무수정 통과
- 먼저 읽을 것: 1단계 설계 4장·6장·7장, `api/src/settlements/settlements.service.ts`(`takeSnapshot`, `ensureSnapshot`, `readViews`), `submissions.service.ts` 전체, `api/test/helpers/contracted-collaboration.ts`·`create-offer.ts`·`api/test/settlements.e2e-spec.ts`의 협업을 COUNTING으로 만드는 방식. **겹침 확인:** `git status --short api/src/settlements api/src/collaborations api/test` — 다른 세션의 미커밋 변경이 있는 파일은 고치지 말고 NEEDS_CONTEXT.

**동작:**
- **`readViews`(settlements.service.ts의 비공개 메서드)**: 맨 위에서 `collaboration.submittedUrl`·`submittedAt`이 없으면 null(지금과 같음). 그다음 `const platform = postRefOf(collaboration)?.platform ?? null`이 `viaSnsMetrics(platform)`이면 `SnsMetricsService.readViews`를 부르고 결과를 옛 규칙으로 돌려준다: `VIEWS` → 그 `views`(음수·소수 검사는 `primaryViewsOf`가 이미 한다), `UNREADABLE` → null, 던진 `SnsReadFailedError`는 그대로 던진다(큐 재시도). `context?.finalAttempt`를 `ctx.finalAttempt`로 넘긴다. **그 밖(인스타그램, 블로그, null)은 지금 코드 그대로**(연결 확인 → `viewCount.read`). `readViews`는 지금 `number | null`만 돌려주므로 보조 지표를 위해 `readViewsWithMetrics(collaboration, context): Promise<{ views: number | null; metrics: PostMetrics | null }>`를 새로 두고 `readViews`가 그것을 부르게 한다(옛 길은 `metrics: null`).
- **`ensureSnapshot`**: `readViewsWithMetrics`를 부르고 `createSnapshotIfAbsent({..., metrics})`에 `buildSnapshotMetrics(platform, metrics, { previousViews })`의 결과를 JSON으로 싣는다. `previousViews`는 `dayIndex − 1`번 스냅샷의 `views`(없으면 null). `metrics`가 null(옛 길·읽기 실패)이면 열도 null. `buildSnapshotMetrics`가 던지면(구현상 던지지 않지만 방어) 삼키고 `metrics: null`로 저장한다 — **스냅샷 저장을 막지 않는다.**
- **`SubmissionsService.submit`·`submitBrand`**: 링크 형식 검사(`isAcceptedLink`) 뒤에 `parseSnsPostUrl(url)`로 `platform`·`postKey`를 얻는다(null이면 둘 다 null, 제출을 막지 않는다). 소유 확인: `viaSnsMetrics(platform)`이면 `SnsMetricsService.verifyOwned`(`no-connection`·`not-owned` → `409 CONFLICT "내 계정의 게시물만 제출할 수 있어요."` 지금 문구 그대로), 아니면 기존 `viewCount.isOwnedBy` 호출 그대로. 단계 이동 `advance(..., patch)`의 `patch`에 `platform`·`postKey`를 더한다(같은 조건부 갱신 한 번, 트랜잭션·잠금 순서 변경 없음).
- 이상치 입력의 `likes`가 없는 플랫폼은 `LOW_ENGAGEMENT`를 판정하지 않는다(0단계 `detectViewAnomalies`가 이미 그렇게 한다 — 시험으로 고정).

**Tests:**
- 단위(가짜 저장소·가짜 서비스, DB 없음): `readViews`가 `viaSnsMetrics` 참/거짓에 따라 길을 가르고 거짓일 때 `viewCount.read`·`instagram.getConnection` 호출이 **지금과 똑같이**(호출 인자·횟수) 일어남, `VIEWS`/`UNREADABLE`/던짐 처리, `finalAttempt` 전달, `ensureSnapshot`이 `metrics`를 싣고 `buildSnapshotMetrics` 실패에도 스냅샷이 저장됨, 제출이 `platform`·`postKey`를 patch에 싣고 parse 실패에도 제출됨, 소유 확인 분기.
- **e2e `sns-metrics.e2e-spec.ts`**(`cora_test`): (가) **인스타그램 제출 → `collaborations.platform = 'INSTAGRAM'`·`post_key`가 채워지고 조회수 스냅샷이 옛 가짜로 저장됨**(`metrics`는 null) — 기존 시나리오 주소(`${REELS_URL}?views=4320`)를 그대로 쓴다. (나) 틱톡·스레드: 시험 도우미가 협업을 COUNTING 단계로 직접 만들고(`terms.format`은 기존 값 `REELS`, `platform`만 `TIKTOK`/`THREADS`, `post_key` 지정) 가짜 연결을 `sns_connections`에 직접 넣은 뒤(토큰은 `SNS_SECRET_BOX`로 봉한 `fake:<handle>`), `takeSnapshot`이 가짜 틱톡 어댑터로 `views`와 `metrics`(보조 지표, `anomalies`)를 저장함, 핸들에 `expired`가 들어간 연결은 `views` null로 저장되고 3일 연속이면 기존 캡처 요청 규칙이 돈다(`VIEW_EVIDENCE_REQUESTED` 알림), `unavailable`은 `views` null. 기존 e2e 전부 무수정 통과.
- 모든 e2e·DB 시험은 DB 허락 뒤에 돌린다. 허락 전에는 위 파일들을 작성하고 `yarn jest <단위 spec>`·tsc까지.

**Steps:** 단위 시험부터(RED) → 구현 → 단위·tsc·eslint·prettier → (허락 뒤) `yarn test:db`와 `yarn test:e2e` 전체(기존 포함) → 커밋(고친 파일 경로 지정). `git diff --stat -- api/openapi.json app` 비어 있음을 보고서에 적는다.
**Commit:** `feat: 정산의 조회수 읽기와 제출 흐름에 SNS 지표 경로 연결, 스냅샷에 보조 지표 저장`

---

### Task 6: 마무리 — 문서·원장·최종 검토 준비

**선행:** Task 1~5(또는 DB 허락이 없어 보류된 작업은 그렇다고 적는다).

**Files:**
- Modify: `docs/superpowers/specs/2026-11-23-sns-metrics-tracking-design.md`(5.6의 데이터 모델·9장 단계표를 1단계 실제 결과에 맞게 고치고, 11장에서 이 단계에서 끝낸 항목에 "(1단계에서 처리)"를 붙인다), `docs/superpowers/specs/2026-11-23-sns-metrics-tracking-step1-design.md`(구현 중 바뀐 결정이 있으면 Ruling 표에 반영), `.superpowers/sdd/2026-11-23-sns-metrics-tracking/owner-decisions.md`("구현 진행에서 생긴 확인거리"에 1단계 결과와 남은 확인 — E1~E6의 답, 새로 생긴 질문)
- 코드는 고치지 않는다.

**할 일:** 위 문서를 실제 코드와 대조해 맞추고(거짓 문장 금지), 1단계 전체 단위·DB·e2e 시험 결과(명령·통과 수)와 `git diff --stat -- api/openapi.json app`이 비어 있음을 원장에 적는다. 최종 검토(컨트롤러가 opus로 따로 한다)가 읽을 파일 목록(`git log`의 1단계 커밋 범위)을 원장에 적는다.

**Commit:** `docs: SNS 성과 트래킹 1단계 결과 반영`
