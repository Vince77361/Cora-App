# SNS 성과 트래킹 0단계 구현 계획 — 포트·가짜 구현·URL 해석·지표 정규화

- 작성일: 2026-11-23
- 설계: `docs/superpowers/specs/2026-11-23-sns-metrics-tracking-design.md`(이 계획의 근거. 5.2 포트 형태, 5.3 링크 해석, 3장 정규화). 공통 모델(`2026-11-11-collaboration-common-model.md`)이 우선한다.
- 범위: 설계 9장의 **0단계**만이다. 서버 순수 코드와 단위 시험. **DB·앱·정산 서비스·모듈 등록·환경 검증을 건드리지 않는다.** 마이그레이션(1단계), 실제 어댑터(3단계), 앱 화면(4단계)은 이 계획 밖이다.
- 진행 기록: `.superpowers/sdd/2026-11-23-sns-metrics-tracking/progress.md`.

## Global Constraints

- `CLAUDE.md`의 모든 규칙. 특히: `main`에 바로 커밋(브랜치·push 금지), 한국어 conventional commit + 끝에 `Co-Authored-By: <실제 모델 이름> <noreply@anthropic.com>`, 주석은 한국어로 "왜", 테스트 이름은 영어 문장, 시각은 `Clock` 주입(`new Date()` 금지), 비밀값 파일(`api/.env`, `app/config/dev.json`) 읽기 금지.
- **DB를 쓰는 명령 금지**: `yarn test:db`, `yarn test:e2e`, `yarn prisma migrate *`, `yarn seed:*`. 이 계획의 시험은 모두 DB 없는 단위 시험(`yarn jest <경로>`)이다.
- **건드리지 않는 파일**(다른 세션이 작업 중이거나 이 계획의 범위 밖): `api/src/settlements/**`, `api/src/collaborations/**`, `api/src/stores/**`, `api/src/offers/**`, `api/src/production/**`, `api/src/integrations/integrations.module.ts`와 그 spec, `api/src/config/env.ts`와 그 spec, `api/src/integrations/assert-no-fakes.spec.ts`, `api/test/setup-env.ts`, `api/prisma/**`, `openapi.json`, `app/**`. 기존 `ViewCountPort`·`InstagramPort`·`link-rules.ts`는 읽기만 한다.
- 새 패키지를 받지 않는다.
- 새 코드는 `api/src/integrations/platform-metrics/`(Task 1·2·3)와 `api/src/common/sns-policy.ts`(Task 3)에만 만든다. 플랫폼 이름은 TS 문자열 유니온이다(Prisma enum은 1단계에서 이 값들과 같은 이름으로 만든다).
- 플랫폼 문자열은 설계 5.2의 `'INSTAGRAM' | 'NAVER_BLOG' | 'TIKTOK' | 'THREADS' | 'YOUTUBE' | 'TISTORY'` 그대로.
- 외부 연동은 포트 뒤 + `Fake*`. 가짜 구현의 시나리오는 기존 `FakeViewCountAdapter`의 방식(문자열에 `notmine`, `unavailable` 등이 들어 있으면)을 따른다.

## Review Focus

1. **URL 속임수**: `instagram.com@evil.com`, 포트, http, 호스트 접미 속임수(`evil-tiktok.com`, `tiktok.com.evil.com`), 경로 속임수(`/video/123/../..`)가 모두 null이 된다. 틱톡 단축 링크는 null이다.
2. **정규화가 안정적**: 같은 게시물의 여러 표기(www 유무, 끝 슬래시, 쿼리·해시, `threads.net`↔`threads.com`, 네이버 `PostView.naver?blogId=&logNo=`와 `/{blogId}/{logNo}`)가 같은 `postKey`와 `url`이 된다.
3. **가짜 시나리오가 틀린 플랫폼에서 새지 않는다**: 연결 플랫폼과 게시물 플랫폼이 다르면 소유 확인이 거짓이다.
4. **정규화 함수가 틀린 값을 만들지 않는다**: 대표 조회수가 음수·소수·NaN이면 null. 네이버 블로그는 자동 읽기가 없어 항상 null.
5. **정산·연결·앱 파일을 건드리지 않았다**(Global Constraints의 목록).

---

### Task 1: 플랫폼 타입과 게시물 URL 해석

**Files:**
- Create: `api/src/integrations/platform-metrics/sns-platform.ts`, `sns-post-url.ts`
- Test: `api/src/integrations/platform-metrics/sns-post-url.spec.ts`

**Interfaces — Produces (`sns-platform.ts`):**

```ts
export const SNS_PLATFORMS = ['INSTAGRAM','NAVER_BLOG','TIKTOK','THREADS','YOUTUBE','TISTORY'] as const;
export type SnsPlatform = (typeof SNS_PLATFORMS)[number];
// 공식 API로 연결 계정의 지표를 읽을 수 있는 플랫폼(설계 0장). 네이버 블로그는 공식 API가 없어 캡처 증빙이다.
export const API_METRIC_PLATFORMS = ['INSTAGRAM','THREADS','TIKTOK'] as const;
export type ApiMetricPlatform = (typeof API_METRIC_PLATFORMS)[number];
export function canReadByApi(platform: SnsPlatform): platform is ApiMetricPlatform;
// 게시물 하나를 가리키는 값. postKey는 플랫폼 안에서 게시물을 가리키는 정규화된 키, url은 정규화한 주소다.
export interface PostRef { platform: SnsPlatform; postKey: string; url: string }
```

**Interfaces — Produces (`sns-post-url.ts`):** `export function parseSnsPostUrl(url: string): PostRef | null` — 순수 함수(시각·DB를 모른다). 지원하는 플랫폼은 인스타그램·틱톡·스레드·네이버 블로그 넷뿐이고 그 밖(유튜브·티스토리 포함)은 null이다.

**공통 검사(기존 `settlements/link-rules.ts`의 `isAcceptedLink`와 같은 규칙):** 문자열이고 길이 1~2000, `new URL`로 파싱되고, `https:`만, 사용자·비밀번호·포트가 없어야 한다. 호스트는 소문자로 비교한다. 쿼리와 해시는 아래에서 따로 말한 것 말고는 버린다.

**규칙표(받는 주소 → `postKey`, 정규화한 `url`):**

| 플랫폼 | 받는 호스트 | 받는 경로 | postKey | 정규화 url |
|---|---|---|---|---|
| INSTAGRAM | `instagram.com`, `www.instagram.com` | `/reel/{code}` 또는 `/p/{code}`(끝 슬래시 허용). `{code}`는 `[A-Za-z0-9_-]+` | `{code}` | `https://www.instagram.com/{reel|p}/{code}/` |
| TIKTOK | `tiktok.com`, `www.tiktok.com` | `/@{user}/video/{id}`(끝 슬래시 허용). `{user}`는 `[A-Za-z0-9._]+`, `{id}`는 숫자 1~25자리 | `{id}` | `https://www.tiktok.com/@{user}/video/{id}` |
| THREADS | `threads.com`, `www.threads.com`, `threads.net`, `www.threads.net` | `/@{user}/post/{code}` 또는 `/t/{code}`(끝 슬래시 허용). `{user}`는 `[A-Za-z0-9._]+`, `{code}`는 `[A-Za-z0-9_-]+` | `{code}` | `https://www.threads.com/@{user}/post/{code}` 또는 `https://www.threads.com/t/{code}` |
| NAVER_BLOG | `blog.naver.com`, `m.blog.naver.com` | `/{blogId}/{logNo}`(끝 슬래시 허용) 또는 `/PostView.naver`·`/PostView.nhn`에 쿼리 `blogId={blogId}&logNo={logNo}`. `{blogId}`는 `[A-Za-z0-9_-]+`, `{logNo}`는 숫자 1~20자리 | `{blogId}/{logNo}` | `https://blog.naver.com/{blogId}/{logNo}` |

- 틱톡 단축 주소(`vm.tiktok.com`, `vt.tiktok.com`)와 `m.tiktok.com`은 null이다(설계 5.3 — 처리 방법이 문서에 없음).
- 네이버 블로그에서 `{blogId}`가 `PostView.naver`·`PostView.nhn`·`PostList.naver` 같은 예약 경로이면 `/{blogId}/{logNo}` 해석으로 받지 않는다(블로그 홈·목록은 null).
- 경로 조각이 정확히 위 모양일 때만 받는다. 조각이 더 많거나(`/reel/abc/extra`) `..`·`%2e%2e`가 섞이면 null이다.

**Tests (`sns-post-url.spec.ts`)** — 영어 문장 이름, 표로 `it.each`:
- 각 플랫폼의 정상 주소 3~4개씩이 위 `postKey`·`url`이 된다(끝 슬래시 유무, `www` 유무, 쿼리·해시 붙은 형태 포함).
- 같은 게시물의 표기들이 같은 `PostRef`가 된다: 스레드 `threads.net`/`threads.com`, 네이버 `/{blogId}/{logNo}` vs `PostView.naver?blogId=&logNo=` vs 모바일 호스트.
- null이어야 하는 것: 빈 문자열·2,001자·`http://`·`ftp://`, `https://instagram.com@evil.com/reel/abc/`, 포트(`:8443`), 사용자·비밀번호, `evil-tiktok.com`, `tiktok.com.evil.com`, `notinstagram.com`, 틱톡 `vm.tiktok.com/xyz`·`vt.tiktok.com/xyz`, 인스타 프로필(`/someuser/`)·`/reels/`, 틱톡 비숫자 id, 틱톡 id 26자리, 스레드 `/@user/`, 네이버 블로그 홈(`/blogId`)·`/PostView.naver`(쿼리 없음)·logNo 비숫자, 유튜브·티스토리 주소, `..`가 섞인 경로, 문자열이 아닌 입력(`undefined as unknown as string`).
- `canReadByApi`: 인스타·스레드·틱톡만 참이다.
- 이 파일이 기존 `isAcceptedLink`와 충돌하지 않음을 보이는 시험을 하나 둔다: 인스타그램 `reel`/`p` 정상 주소는 `isAcceptedLink('REELS', url)`도 참이다(`api/src/settlements/link-rules.ts`를 import만 한다).

**Steps:** 시험부터 쓰고 RED를 확인 → 구현 → `cd api && source ~/.nvm/nvm.sh && nvm use && yarn jest src/integrations/platform-metrics` 통과 → `yarn tsc --noEmit -p tsconfig.json`에서 새 파일이 오류를 만들지 않는지(다른 세션 파일 오류는 무시) → 커밋.
**Commit:** `feat: SNS 게시물 URL 해석(인스타그램·틱톡·스레드·네이버 블로그)과 플랫폼 타입 추가`

---

### Task 2: 지표 읽기·계정 연결 포트와 가짜 구현

**선행:** Task 1(`SnsPlatform`, `ApiMetricPlatform`, `PostRef`).

**Files:**
- Create: `api/src/integrations/platform-metrics/platform-metrics.port.ts`, `fake-platform-metrics.adapter.ts`, `sns-connect.port.ts`, `fake-sns-connect.adapter.ts`
- Test: `fake-platform-metrics.adapter.spec.ts`, `fake-sns-connect.adapter.spec.ts`
- 먼저 읽을 것(패턴): `api/src/integrations/view-count/{view-count.port.ts,fake-view-count.adapter.ts,fake-view-count.adapter.spec.ts}`, `api/src/integrations/instagram/{instagram.port.ts,fake-instagram.adapter.ts}`, `api/src/common/clock.ts`.

**Interfaces — Produces (`platform-metrics.port.ts`):**

```ts
// 지표를 읽을 때 쓰는 연결 한 개. 토큰은 호출하는 쪽이 복호화해서 준다.
export interface SnsConnection { platform: ApiMetricPlatform; externalAccountId: string; handle: string; accessToken: string }

export interface PostMetrics {
  // 보상 계산의 입력인 대표 조회수. 읽지 못했거나 값이 아직 없으면 null(0으로 두지 않는다 — 플랫폼은 없는 데이터를 0이 아니라 빈 값으로 준다).
  views: number | null;
  // 이 views가 플랫폼 API의 어느 지표인지(정의가 바뀌면 추적하려고 남긴다): 인스타 'views', 스레드 'views', 틱톡 'view_count'.
  viewsMetricName: string;
  likes?: number; comments?: number; shares?: number; saves?: number;
  reach?: number; replies?: number; reposts?: number; quotes?: number;
  observedAt: Date;
}

// 오류 종류(설계 5.2). 처리가 갈리므로 클래스를 나눈다. 모두 Error 하위이고 name을 클래스 이름으로 둔다.
export class SnsPersonalAccountError extends Error {}      // 인스타 개인 계정 → 서비스가 안내 409로 바꿈
export class SnsTokenExpiredError extends Error {}          // 토큰 만료·철회 → 재연결 요청, 읽기 중단, 캡처 경로
export class SnsRateLimitedError extends Error { constructor(readonly retryAfterSeconds: number | null) }  // 작업 큐가 재시도
export class SnsMetricUnavailableError extends Error {}     // 지표가 아직 없음 → 그날 스냅샷은 null
export class SnsPostNotOwnedError extends Error {}          // 연결 계정의 게시물이 아님

export abstract class PlatformMetricsPort {
  // 연결 계정의 게시물 목록·단건에서 ref.postKey를 찾는다(설계 5.4). connection.platform과 ref.platform이 다르면 거짓이다. 못 찾으면 거짓이다.
  abstract verifyOwnership(connection: SnsConnection, ref: PostRef): Promise<boolean>;
  // submittedAt은 가짜 구현이 "제출 후 지난 날 수"를 계산하는 데 쓴다. 실제 구현은 무시한다.
  abstract readMetrics(connection: SnsConnection, ref: PostRef, options?: { submittedAt: Date }): Promise<PostMetrics>;
}
```

**Interfaces — Produces (`sns-connect.port.ts`):**

```ts
export interface SnsTokenSet { accessToken: string; refreshToken: string | null; accessExpiresAt: Date | null; refreshExpiresAt: Date | null }

export abstract class SnsConnectPort {
  abstract beginConnect(platform: ApiMetricPlatform, creatorId: string): Promise<{ connectUrl: string }>;
  // 인스타 개인 계정이면 SnsPersonalAccountError를 던진다.
  abstract completeConnect(platform: ApiMetricPlatform, creatorId: string, code: string):
    Promise<{ externalAccountId: string; handle: string; token: SnsTokenSet; scopes: string[] }>;
  // 토큰이 만료·철회됐으면 SnsTokenExpiredError를 던진다.
  abstract refresh(platform: ApiMetricPlatform, token: SnsTokenSet): Promise<SnsTokenSet>;
  abstract revoke(platform: ApiMetricPlatform, token: SnsTokenSet): Promise<void>;
}
```

**`FakePlatformMetricsAdapter(clock: Clock)` 동작:**
- 시나리오 문자열 = `` `${connection.handle} ${ref.postKey}` ``(틱톡 id는 숫자뿐이라 틱톡 시나리오는 핸들로 낸다). 이 문자열에서 찾는다:
  - `notmine` → `verifyOwnership`이 거짓.
  - `unavailable` → `readMetrics`가 `SnsMetricUnavailableError`.
  - `expired` → `readMetrics`·`verifyOwnership`이 `SnsTokenExpiredError`.
  - `ratelimited` → `readMetrics`가 `SnsRateLimitedError(60)`.
  - `views-(\d+)` → `views`가 그 값. 없으면 제출 후 지난 날 수 × 하루 600회(`options.submittedAt`이 없으면 0일).
  - `likes-(\d+)` → `likes`. 없으면 views의 3%(내림). 틱톡·스레드도 같다.
- `viewsMetricName`: 인스타 `'views'`, 스레드 `'views'`, 틱톡 `'view_count'`.
- 플랫폼별 보조 지표(실제 API가 주는 것만 흉내): 인스타 `comments`·`saves`·`shares`·`reach`, 스레드 `replies`·`reposts`·`quotes`·`shares`, 틱톡 `comments`·`shares`. 값은 `likes`에서 결정적으로 계산(예: 댓글 = likes의 10% 내림)해 시험이 값을 단정할 수 있게 한다. 틱톡에는 `saves`·`reach`가 없다(Display API에 없음).
- `observedAt`은 `clock.now()`. `connection.platform !== ref.platform`이면 `verifyOwnership`은 거짓이고 `readMetrics`는 `SnsPostNotOwnedError`.

**`FakeSnsConnectAdapter(clock: Clock)` 동작:**
- `beginConnect`: `connectUrl`은 `https://fake.cora.invalid/connect/{platform소문자}?creator={creatorId}`.
- `completeConnect`: `code`가 핸들이 된다(기존 가짜 인스타그램처럼 아이디를 입력받는 방식). 인스타그램이고 `code`에 `personal`이 들어 있으면 `SnsPersonalAccountError`. 결과: `externalAccountId = fake-{platform소문자}-{code}`, `handle = code`, 토큰 `accessToken = fake:{code}`, `refreshToken = fakerefresh:{code}`(인스타·스레드 장기 토큰은 갱신 토큰이 따로 없어 `null`로 두고 만료만 60일), 만료: 인스타·스레드 access 60일(`refresh` 없음), 틱톡 access 24시간 + refresh 365일. `scopes`는 설계 5.4의 최소 목록 그대로(인스타 `instagram_business_basic`·`instagram_business_manage_insights`, 스레드 `threads_basic`·`threads_manage_insights`, 틱톡 `user.info.basic`·`video.list`).
- `refresh`: `accessToken`에 `expired`가 있으면 `SnsTokenExpiredError`. 아니면 만료 시각을 `clock.now()` 기준으로 다시 계산하고 틱톡은 **새 refresh token을 준다**(옛 것과 다른 값. 틱톡은 갱신 때마다 새 refresh token이 오고 옛 것은 즉시 무효 — 설계 2.3).
- `revoke`: 항상 성공.

**Tests:** 위 동작을 항목마다 시험한다. 손으로 쓴 `Clock`(기존 시험이 쓰는 고정 시각 가짜 — `api/src/common/clock.ts`와 기존 시험을 보고 같은 방식)으로 날 수 계산을 단정한다. 플랫폼 불일치, 시나리오 문자열 우선순위(`expired`가 `unavailable`보다 먼저), 틱톡 refresh token 교체, 인스타 개인 계정 오류, 오류 클래스의 `name`이 클래스 이름인 것까지.

**Steps:** 시험부터(RED 확인) → 구현 → `yarn jest src/integrations/platform-metrics` → tsc → 커밋.
**Commit:** `feat: 플랫폼 지표 읽기·계정 연결 포트와 가짜 구현 추가`

---

### Task 3: 대표 조회수 정의, 이상치 표시, 플랫폼별 단가 범위, 환경 키 이름

**선행:** Task 1·2.

**Files:**
- Create: `api/src/integrations/platform-metrics/view-definitions.ts`, `anomaly.ts`, `api/src/common/sns-policy.ts`
- Test: `view-definitions.spec.ts`, `anomaly.spec.ts`, `api/src/common/sns-policy.spec.ts`
- Modify: `api/.env.example`(키 이름 추가만 — 아래)
- 먼저 읽을 것: `api/src/common/collaboration-policy.ts`(`REWARD_POLICY`), 설계 3장.

**Interfaces — Produces (`view-definitions.ts`):**

```ts
export interface ViewDefinition {
  // 보상 입력으로 쓰는 API 지표 이름. 자동으로 읽을 수 없는 플랫폼은 null.
  metricName: string | null;
  autoReadable: boolean;
  // 광고(유료) 조회가 섞이는지. 모르면 null.
  includesPaid: boolean | null;
  // 사람이 읽는 짧은 정의(운영자·소유자용 주석. 화면 문구가 아니다).
  summary: string;
}
export const VIEW_DEFINITIONS: Record<SnsPlatform, ViewDefinition>;
export function primaryViewsOf(platform: SnsPlatform, metrics: Pick<PostMetrics, 'views'>): number | null;
```

값(설계 3.1 표): INSTAGRAM `{metricName:'views', autoReadable:true, includesPaid:false, summary:'인스타그램에서 미디어가 재생된 총 횟수(유기적). 개발 중 지표.'}`, THREADS `{'views', true, null, '게시물이 재생되거나 표시된 횟수. 글은 노출에 가깝다. 개발 중 지표.'}`, TIKTOK `{'view_count', true, null, '영상의 조회수. 몇 초 이상인지·중복 제거 여부는 문서에 없다.'}`, NAVER_BLOG `{null, false, null, '글별 누적 조회수(페이지 열람 횟수). 공식 API가 없어 캡처 증빙으로만 받는다.'}`, YOUTUBE·TISTORY `{null, false, null, '이 계획 밖(지금 그대로).'}`.
`primaryViewsOf`: `autoReadable`이 아니면 null. `metrics.views`가 `Number.isInteger`이고 0 이상일 때만 그 값, 아니면 null.

**Interfaces — Produces (`anomaly.ts`):** 설계 3.2 — 정보로만 쓰고 자동 차단하지 않는다.

```ts
// 제안 값(소유자·운영 경험으로 조정). 한 파일에 모아 바뀌면 한 줄만 고친다.
export const ANOMALY_POLICY = { spikeMultiplier: 10, lowEngagementMinViews: 1000, lowEngagementRatio: 0.002, dailyJumpMultiplier: 10, dailyJumpMinViews: 5000 } as const;
export type AnomalyFlag = 'SPIKE_VS_USUAL' | 'LOW_ENGAGEMENT' | 'DAILY_JUMP' | 'VIEWS_DECREASED';
export function detectViewAnomalies(input: {
  views: number; likes?: number | null; usualViews?: number | null; previousViews?: number | null;
}): AnomalyFlag[];
```

규칙: `SPIKE_VS_USUAL` = `usualViews > 0`이고 `views / usualViews ≥ spikeMultiplier`. `LOW_ENGAGEMENT` = `views ≥ lowEngagementMinViews`이고 `likes`가 숫자이고 `likes / views < lowEngagementRatio`. `DAILY_JUMP` = `previousViews > 0`이고 `views ≥ dailyJumpMinViews`이고 `views / previousViews ≥ dailyJumpMultiplier`. `VIEWS_DECREASED` = `previousViews`가 숫자이고 `views < previousViews`(누적값은 줄지 않는다). 입력이 정수가 아니거나 음수면 `Error`를 던진다. 반환 순서는 위 선언 순서, 중복 없음.

**Interfaces — Produces (`common/sns-policy.ts`):** 설계 Ruling 4 — 단가 범위를 플랫폼별로 두는 틀. **초기값은 모두 현행 `REWARD_POLICY.viewRate`와 같다**(실제 값은 소유자 결정 D4).

```ts
export const VIEW_RATE_BY_PLATFORM: Record<SnsPlatform, { min: number; max: number; step: number; default: number }>;
export function viewRateRangeOf(platform: SnsPlatform): { min: number; max: number; step: number; default: number };
```
`REWARD_POLICY.viewRate`를 import해 그 값을 복사하지 않고 참조한다(현행이 바뀌면 같이 바뀌게). 새 `collaboration-policy.ts`를 **수정하지 않는다**.

**`.env.example` 추가(이름만, 값 없이, 주석은 한국어):** 설계 5.7의 블록 그대로 — `PLATFORM_METRICS_ADAPTER`, `SNS_CONNECT_ADAPTER`, `SNS_PLATFORMS_ENABLED`, `SNS_TOKEN_KEY`, `META_APP_ID`, `META_APP_SECRET`, `THREADS_APP_ID`, `THREADS_APP_SECRET`, `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `SNS_OAUTH_REDIRECT_BASE_URL`. 이 키들은 **아직 `config/env.ts`가 읽지 않는다**는 주석을 단다("1단계에서 환경 검증과 모듈 등록을 더한다"). 기존 줄을 지우거나 바꾸지 않는다. `api/.env`는 읽지 않는다.

**Tests:** 정의표(플랫폼 6개 전부), `primaryViewsOf`(정수·0·음수·소수·NaN·null, 네이버 블로그 항상 null), 이상치 각 규칙의 경계값(정확히 임계값, 직전), 여러 플래그 동시, 잘못된 입력, `viewRateRangeOf`가 모든 플랫폼에서 현행 범위와 같음.

**Steps:** 시험부터(RED) → 구현 → `yarn jest src/integrations/platform-metrics src/common/sns-policy.spec.ts` → tsc → 전체 단위 `yarn test`(DB 없는 것만 도는 기본 스크립트인지 `package.json`으로 확인하고, DB가 필요하면 돌리지 말고 `yarn jest src/integrations src/common`으로 좁힌다) → 커밋.
**Commit:** `feat: 플랫폼별 대표 조회수 정의, 이상치 표시, 단가 범위 틀과 환경 키 이름 추가`
