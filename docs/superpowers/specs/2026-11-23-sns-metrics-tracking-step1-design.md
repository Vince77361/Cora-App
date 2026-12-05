# SNS 성과 트래킹 1단계 설계 — DB 기반과 정산 읽기 경로 연결

- 작성일: 2026-11-23
- 상태: **1단계 구현 완료(2026-11-23~25).** 소유자가 2026-11-23 이 설계를 승인했고 계획(`docs/superpowers/plans/2026-11-23-sns-metrics-tracking-step1.md`)대로 구현했다. 최종 검토(opus)는 이 문서를 쓴 시점에 아직 하지 않았다. **구현 중 바뀐 결정은 아래 Ruling 표의 *(구현에서 달라짐)* 표시와 12장 뒤 "구현 결과"에 적었다.** 구현 커밋은 구현 결과 장에 있다.
- 상위 문서: `2026-11-23-sns-metrics-tracking-design.md`(이하 "상위 설계", 특히 5장과 11장). 0단계 구현(`api/src/integrations/platform-metrics/`, 커밋 fc22991·5aeea3b·d1153db·c3cb957·02bae1b)이 이 설계의 전제다. 같은 내용이 다르면 이 문서가 상위 설계의 5.6·9장을 고친다. 공통 모델(`2026-11-11-collaboration-common-model.md`)이 우선한다.
- 범위: 서버만이다. **공개 API(`openapi.json`)와 앱을 바꾸지 않는다**(Ruling 1). 실제 어댑터(3단계), 연결 화면·연결 API(2단계), 앱(4단계)은 밖이다.

표기: **[Ruling]** 이 설계가 정함(소유자·조율 세션이 달리 정하면 해당 줄만 고친다) · **[결정 필요]** 소유자·조율 세션만 정할 수 있음 · **[확인 필요]** 계획 단계에서 코드로 확정

---

## 0. 결론 먼저

1. 1단계는 **"틱톡·스레드가 들어올 자리를 DB와 읽기 경로에 만들고, 인스타그램은 지금 길 그대로 두는 것"**이다. 인스타그램의 e2e(주소 쿼리 `?views=N`으로 시나리오를 싣는 20곳 이상)와 앱·API를 하나도 깨지 않는다.
2. **공개 API를 바꾸지 않는다.** `ContentFormat`에 `TIKTOK_VIDEO`·`THREADS_POST`를 더하면 `openapi.json`과 생성된 Dart 클라이언트가 바뀌어 앱의 `switch`가 깨질 수 있고, 지금 작업 폴더에 다른 세션의 미커밋 생성물이 섞여 있다. 그래서 새 형식과 연결 API는 앱이 같이 바뀌는 2·4단계로 미룬다(Ruling 1).
3. 결과: 1단계가 끝나도 사용자는 틱톡·스레드를 고를 수 없다. 대신 (가) DB 구조와 연결 저장소, (나) 제출 때 `platform`·`post_key` 기록, (다) 지표 읽기 라우터와 오류 매핑, (라) 스냅샷의 보조 지표·이상치 저장, (마) OAuth `state`·PKCE 설계가 끝나서 2단계(연결 API)와 3단계(실제 어댑터)가 바로 이어진다. 틱톡·스레드 읽기 경로는 서비스·DB 시험(가짜 어댑터 + 직접 만든 연결·협업 행)으로 검증한다.
4. **DB를 쓰는 작업(T3 이후)은 조율 세션의 허락과 개발 DB 디스크 문제 해결 뒤에 한다.** 허락 전에는 DB 없이 할 수 있는 T1·T2를 먼저 한다(10장).

---

## 1. 결정(Ruling)

상위 설계 11장의 "1단계 전에 정할 것"과 0단계 최종 검토가 넘긴 것에 대한 답이다.

| # | 결정 | 이유 | 틀렸을 때의 비용 |
|---|---|---|---|
| 1 | **1단계는 공개 API·`openapi.json`·앱을 바꾸지 않는다.** `ContentFormat` enum에 새 값을 더하지 않는다. 연결·해제 엔드포인트도 2단계 | 생성 클라이언트가 바뀌면 앱 컴파일에 영향, 다른 세션의 미커밋 생성물과 충돌. 앱 문구는 캔버스가 먼저 | 틱톡·스레드를 오퍼에서 고를 수 있는 시점이 2단계로 밀린다(이미 앱 4단계에 묶여 있어 실제 지연은 작다) |
| 2 | **인스타그램은 1단계 동안 기존 `ViewCountPort`(가짜 `FakeViewCountAdapter`) 길을 그대로 쓴다.** 새 `PlatformMetricsPort`는 틱톡·스레드만 탄다. 구분은 상수 `VIA_LEGACY_VIEW_COUNT = ['INSTAGRAM']` 하나이고, 3단계에서 인스타그램 실제 어댑터를 만들 때 이 상수를 비우고 옛 길을 지운다. *(구현: `viaSnsMetrics(platform)`은 타입 술어가 아니라 `boolean`을 돌려준다 — 인스타그램은 API 플랫폼인데 거짓이라 술어면 거짓 가지에서 TS가 틀리게 좁힌다. 좁힘이 필요한 호출부는 `canReadByApi`를 쓴다. 참인 플랫폼은 틱톡·스레드뿐.)* | 상위 설계 11장 1·2번의 (가)안. e2e 주소를 바꾸지 않아 다른 세션의 e2e 파일과 겹치지 않는다. `ViewCountPort` 인자에 토큰이 없는 문제도 인스타그램에 한해 피한다 | 인스타그램의 새 포트 경로가 e2e로 검증되지 않은 채 3단계로 간다(3단계에서 인스타그램 e2e 주소를 `reel/views-N/` 모양으로 옮기며 검증) |
| 3 | **제출 주소 원문(`submittedUrl`)은 지금처럼 trim한 원문을 저장한다.** `platform`·`post_key`는 따로 기록한다. 정규화 url은 저장하지 않는다 | `submittedUrl`을 읽는 곳(정산, F4, 결과 화면)이 많고 쿼리가 e2e 시나리오를 싣는다 | 정규화 url이 필요해지면 `post_key`와 연결 계정 handle로 다시 만든다(상위 설계 11장 6번) |
| 4 | **링크 형식 판정은 지금처럼 `isAcceptedLink`가 먼저, `parseSnsPostUrl`은 그 뒤에 `platform`·`post_key`를 얻는 데만 쓴다.** `parse`가 null이면(예: `m.blog.naver.com`, `reel/abc/extra`) **제출을 막지 않고** `platform`·`post_key`를 null로 둔다. *(구현: 제출 취소 `undoSubmission`도 두 열을 null로 되돌린다.)* | 기존 제출 흐름과 e2e를 안 깨뜨린다. 틱톡·스레드는 어차피 2단계에서 새 형식과 함께 parse가 기준이 된다 | null이 많이 남으면 중복 방지(Ruling 5) 구멍이 된다. 3단계에서 `isAcceptedLink`를 parse 기준으로 바꾼다 |
| 5 | **같은 게시물을 다른 협업에 다시 쓰는 것을 막는 규칙은 2단계로 미룬다.** 1단계는 `(platform, post_key)`에 **유일 제약 없는 인덱스**만 두고 저장소에 `findActiveByPostKey`를 만든다 | 막으려면 새 오류 문구(캔버스 선행)와 e2e의 같은 주소 재사용(`REELS_URL` 상수를 여러 협업이 쓴다)을 고쳐야 한다 | 그 사이 같은 인플루언서가 한 게시물을 두 가게에 제출할 수 있다. 현재도 그렇다(퇴행 아님) |
| 6 | **OAuth `state`는 서버가 서명하는 무상태 값, PKCE `code_verifier`는 그 `state`에서 결정적으로 유도한다.** 새 테이블을 두지 않는다. 자세한 것은 5장. *(구현: 함수 이름은 `createOAuthState`·`verifyOAuthState`·`pkceVerifierFor`·`pkceChallengeFor`이고 키는 호출하는 쪽이 32바이트 `Buffer`로 넘긴다(2단계 서비스가 `SNS_TOKEN_KEY`를 풀어 넘긴다). payload JSON 키는 `c`·`p`·`n`·`e`, 서명·PKCE 키는 HKDF-SHA256(salt 없음, info `sns-oauth-state`·`sns-oauth-pkce`)로 유도한다. 검증 순서는 형식 → 서명 → payload 모양 → 만료이고 실패 이유는 `MALFORMED`·`BAD_SIGNATURE`·`EXPIRED`. 서명은 디코딩한 바이트가 아니라 base64url 문자열 바이트끼리 `timingSafeEqual`로 비교한다(비표준 표기 차단). 입력이 4096자를 넘으면 `MALFORMED`, 만료 판정은 `now >= e`이고 `now`가 Invalid Date여도 닫힌다. `pkceVerifierFor`는 state를 검증하지 않으므로 `verifyOAuthState`를 통과한 값에만 부른다.)* | 틱톡 PKCE 때문에 DB에 검증자를 저장하는 안보다 단순하다. `state`에 `creatorId`·`platform`·만료가 묶여 있어 다른 사람의 `code`로 내 계정을 연결하는 공격(로그인 CSRF)을 막는다 | 같은 `state`를 만료 안에 두 번 쓸 수 있다. 플랫폼의 `code`가 1회용이라 실제 위험은 낮다 |
| 7 | **토큰 암호화 키는 새 이름 `SNS_TOKEN_KEY`(32바이트 base64).** `SecretBox`를 하나 더 만들어 쓴다(`PAYOUT_ACCOUNT_KEY`와 분리). 지금 `CommonModule`은 클래스 `SecretBox`를 `PAYOUT_ACCOUNT_KEY`로 만든 하나로만 제공하므로(`common.module.ts:25-28`), 새 주입 토큰(예: `SNS_SECRET_BOX`)을 `SnsMetricsModule`에서 `new SecretBox(config.get('SNS_TOKEN_KEY'))`로 제공한다. *(구현: 주입 토큰은 문자열 `'SNS_SECRET_BOX'`(`sns-secret-box.ts`), 제공자는 `snsSecretBoxProvider`. `SNS_TOKEN_KEY`와 `PAYOUT_ACCOUNT_KEY`가 같은 값이어도 시작을 막지 않는다 — 열린 확인거리.)* | 한쪽 키가 새도 다른 쪽이 안전하다 | 키 두 개를 관리한다 |
| 8 | **0단계의 Minor를 이 단계 첫 작업에 넣는다**: 가짜 틱톡 `refresh`가 access token도 바꿔 "새 토큰을 저장하지 않으면 시험이 실패"하게 하기, 가짜 `readMetrics`가 `notmine`일 때 `SnsPostNotOwnedError`, 시나리오 정규식 단어 경계. *(구현: 모두 반영. 단어 경계는 `(?:^|[^a-z0-9])`, `notmine`은 expired 다음 단계에서 판정. 틱톡이 아닌 플랫폼의 refresh는 access token을 그대로 두고 만료만 연장한다.)* | 상위 설계 11장 9번. 원자적 저장 시험(5.3)의 힘이 약하다 | — |
| 9 | **이상치 플래그는 스냅샷 `metrics` JSON에 저장만 한다.** 운영자 알림·화면은 1단계에서 만들지 않는다. 호출부가 `usualViews`를 반올림하고, 계산이 실패해도 정산을 막지 않게 try/catch로 감싼다. *(구현: 스냅샷 시점에는 `usualViews`를 넣지 않으므로 반올림이 필요한 입력은 없다. `buildSnapshotMetrics`는 음수·소수 지표 키를 버리고(`parseSnapshotMetrics`와 왕복이 일치하게), 이상치 계산이 던지면 빈 배열로 저장한다. `SettlementsService.snapshotMetricsOf`는 직전 날 스냅샷 조회 오류까지 같은 try에서 삼키고 `metrics`를 null로 둔다.)* | 이상치는 "정보로만"이다(상위 설계 3.2). 알림 문구는 새 문구 | 운영자가 이상치를 능동적으로 보려면 2단계 이후 운영 명령이 필요하다 |
| 10 | **다른 모듈은 `api/src/integrations/platform-metrics/index.ts`(barrel)로만 가져다 쓴다.** `SnsPlatform` Prisma enum과 이름이 겹치므로 코드에서는 `import { SnsPlatform as PrismaSnsPlatform } from '@prisma/client'`로 별칭한다 | "다른 모듈의 내부 파일을 import하지 않는다"(CLAUDE.md) | 별칭 규칙을 잊으면 두 `SnsPlatform` 타입이 섞인다(타입 검사가 잡는다) *(구현: `sns-metrics/` 안 파일은 barrel 가져오기만 쓴다. `settlements`는 `SnsMetricsService`·`postRefOf`·`buildSnapshotMetrics`·`viaSnsMetrics`를 `sns-metrics/` 파일에서 직접 가져온다 — 모듈 export는 `SnsMetricsService` 하나뿐이라, 순수 함수는 같은 기능 묶음의 내부 파일을 import하는 것이다. 최종 검토가 이 경계를 본다.)* |

---

## 2. 데이터 모델 (마이그레이션 — DB 허락 뒤에 적용)

CLAUDE.md 규칙을 따른다: 새 테이블마다 `ALTER TABLE "<t>" ENABLE ROW LEVEL SECURITY;`(정책 없음), 직접 SQL에 `public.` 쓰지 않음, DB snake_case, 모든 테이블에 `id`·`created_at`·`updated_at`·`deleted_at`. 마이그레이션은 `yarn prisma migrate dev --create-only` → SQL 확인 → `migrate deploy`(기존 계획들의 절차). **`prisma migrate reset` 금지.** 새 마이그레이션에서 `applications`·`offers`의 부분 유니크 인덱스를 DROP하는 줄이 생기면 지운다(이 인덱스들은 Prisma 스키마 밖에 있다).

```prisma
enum SnsPlatform {            // TS 유니온(0단계 sns-platform.ts)과 같은 이름·같은 순서
  INSTAGRAM
  NAVER_BLOG
  TIKTOK
  THREADS
  YOUTUBE
  TISTORY
  @@map("sns_platform")
}

enum SnsConnectionStatus {
  ACTIVE
  NEEDS_RECONNECT
  REVOKED
  @@map("sns_connection_status")
}

model SnsConnection {
  id                String              @id @default(uuid()) @db.Uuid
  creatorId         String              @map("creator_id") @db.Uuid
  platform          SnsPlatform
  externalAccountId String              @map("external_account_id")
  handle            String              // 소문자로 맞춘 값(인스타그램 연결과 같은 규칙)
  scopes            String[]
  accessTokenEnc    String?             @map("access_token_enc")
  refreshTokenEnc   String?             @map("refresh_token_enc")
  accessExpiresAt   DateTime?           @map("access_expires_at") @db.Timestamptz(3)
  refreshExpiresAt  DateTime?           @map("refresh_expires_at") @db.Timestamptz(3)
  status            SnsConnectionStatus @default(ACTIVE)
  lastReadAt        DateTime?           @map("last_read_at") @db.Timestamptz(3)
  lastErrorCode     String?             @map("last_error_code")
  consentedAt       DateTime            @map("consented_at") @db.Timestamptz(3)
  createdAt         DateTime            @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt         DateTime            @updatedAt @map("updated_at") @db.Timestamptz(3)
  deletedAt         DateTime?           @map("deleted_at") @db.Timestamptz(3)

  creator User @relation(fields: [creatorId], references: [id])

  @@unique([creatorId, platform])
  @@unique([platform, externalAccountId])
  @@map("sns_connections")
}

model SnsDataDeletionRequest {   // Meta 데이터 삭제 콜백의 confirmation_code로 처리 상태를 조회하게 한다(2단계가 쓴다)
  id                String      @id @default(uuid()) @db.Uuid
  platform          SnsPlatform
  externalAccountId String      @map("external_account_id")
  confirmationCode  String      @unique @map("confirmation_code")
  completedAt       DateTime?   @map("completed_at") @db.Timestamptz(3)
  createdAt         DateTime    @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt         DateTime    @updatedAt @map("updated_at") @db.Timestamptz(3)
  deletedAt         DateTime?   @map("deleted_at") @db.Timestamptz(3)
  @@map("sns_data_deletion_requests")
}
```

기존 표 변경(모두 null 허용이라 옛 행이 그대로 유효):
- `collaborations`: `platform SnsPlatform?`, `post_key String?`, 인덱스 `@@index([platform, postKey])`(**유일 제약 아님** — Ruling 5). 열 의미: 링크 제출 때 기록한다. 옛 협업은 null이고 코드는 null이면 `submittedUrl`을 그때그때 `parseSnsPostUrl`로 해석해 쓴다(백필 SQL 없음 — SQL로 URL을 해석하지 않는다).
- `view_snapshots`: `metrics Json?`(6장 모양).
- **`content_format` enum은 바꾸지 않는다**(Ruling 1).
- `instagram_connections`는 건드리지 않는다. 3단계에서 인스타그램 실제 어댑터를 만들 때 `sns_connections`로 옮기고(행 복사 마이그레이션) 옛 표를 비운다.
- `User`에 `snsConnections SnsConnection[]` 역관계를 더한다.

`SnsConnection`을 **지우지 않고** `status`로 다룬다(삭제 요청도 토큰을 지우고 `REVOKED`로 두며, 정산 증빙의 `view_snapshots`는 그대로 — 상위 설계 5.4, 법무 확인 D8).

*(구현: 마이그레이션 `20261123140000_sns_connections`. 위 모델에서 `scopes`에 `@default([])`가 더해졌다. 저장소의 `markStatus('REVOKED')`는 토큰을 지우지 않으므로 "토큰을 지우고 `REVOKED`"는 2단계 서비스 몫이다. `(platform, external_account_id)` 유일 인덱스는 `REVOKED`·`deleted_at` 행도 세므로 해제 뒤 다른 사람이 같은 계정을 연결하는 규칙은 2단계가 정한다.)*

---

## 3. 서버 구조

새 모듈 `api/src/sns-metrics/`(기능별 모듈, controller → service → repository 규칙. 이 단계에는 controller가 없다):

```
sns-metrics/
  sns-connections.repository.ts      // Prisma는 여기서만. findActive(creatorId, platform), findByAccount, upsert, markStatus, markRead
  sns-connections.reader.ts          // 서비스가 아는 읽기 면(SnsConnectionsReader, findActive만). 저장소가 구현한다
  sns-metrics.service.ts             // 아래 라우터
  sns-metrics.module.ts              // 다른 모듈에 export: SnsMetricsService
  sns-secret-box.ts                  // SNS_SECRET_BOX 주입 토큰
  snapshot-metrics.ts                // 6장: PostMetrics → JSON 직렬화/역직렬화(순수)
  view-read-errors.ts                // 4장 오류 매핑(순수)
  via-sns-metrics.ts, post-ref-of.ts // 길 선택(viaSnsMetrics)과 협업 → PostRef(postRefOf, 순수)
  oauth-state.ts                     // 5장
```

- `SnsMetricsService`(공개 메서드는 둘뿐):
  - `verifyOwned(creatorId, ref): Promise<'owned' | 'not-owned' | 'no-connection'>` — 활성 연결을 찾고(`no-connection`), 토큰을 `SNS_TOKEN_KEY`로 복호화해 `PlatformMetricsPort.verifyOwnership`을 부른다. 토큰은 이 함수 안에서만 복호화하고 반환·로그·작업 데이터에 싣지 않는다.
  - `readViews(collaboration, { finalAttempt }): Promise<ViewReadOutcome>` — 4장의 오류 매핑을 적용한다. *(구현: 반환은 `{ kind: 'VIEWS', views, metrics: PostMetrics }` 또는 `{ kind: 'UNREADABLE', reason }`이다. 스냅샷용 `SnapshotMetrics`로 바꾸는 일은 `SettlementsService`가 `buildSnapshotMetrics`로 한다. 정상 읽기 뒤 연결의 `lastReadAt`을 기록하는 호출은 하지 않았다 — `markRead`는 저장소에만 있다.)*
- **어떤 길로 갈지** 정하는 함수 `viaSnsMetrics(platform)`: `platform`이 `canReadByApi`이고 `VIA_LEGACY_VIEW_COUNT`에 없으면 참(Ruling 2). 참이 아니면(인스타그램, 네이버 블로그, null) 기존 `ViewCountPort` 길 또는 캡처 길이다.
- 의존: `SnsMetricsModule`은 `PlatformMetricsPort`·`SecretBox`(SNS 키용)·`Clock`만 안다. `settlements`가 이 모듈을 import한다(settlements → sns-metrics, 반대 방향 없음). `forwardRef` 금지.
- 연결 상태를 바꾸는 갱신·해제 작업은 2단계다. 1단계의 읽기는 **만료됐으면 `SnsTokenExpiredError`로 끝낸다**(갱신하지 않는다). *(구현: `accessExpiresAt <= now`이면 플랫폼을 부르지 않고 `UNREADABLE/TOKEN_EXPIRED`(`verifyOwned`는 `no-connection`)로 끝낸다. 활성 연결이 없거나 `accessTokenEnc`가 null이면 `NO_CONNECTION`/`no-connection`. 토큰 복호화 실패는 `error` 로그(플랫폼·종류만)를 남기고, 재시도가 남았으면(`finalAttempt` 거짓) `SnsReadFailedError('UNKNOWN')`로 던져 큐가 다시 시도하고 재시도 실패 로그로 드러나게 한다. 마지막 시도(`finalAttempt` 참)에서는 던지지 않고 `UNREADABLE/NO_VALUE`로 돌려준다: 던지면 그날 스냅샷이 비고 settle 작업이 영구 실패해 정산 불변식(날이 줄 없이 빠지지 않음)을 어긴다. 설정 오류는 이 `error` 로그로 숨지 않는다. `verifyOwned`(제출 경로)는 시도 횟수가 없어 항상 던진다. `verifyOwned`는 만료→`no-connection`, `SnsPostNotOwnedError`→`not-owned`, 속도 제한·지표 없음·그 밖→`SnsReadFailedError`.)*

---

## 4. 읽기 경로와 오류 매핑

`SettlementsService.readViews`(`api/src/settlements/settlements.service.ts`의 비공개 메서드)는 지금 연결(`instagram.getConnection`)이 없으면 null, `ViewCountUnavailableError`면 null, 마지막 시도의 예상 밖 오류면 null, 그 밖은 던진다. 1단계에서 이 메서드가 `viaSnsMetrics(platform)`이면 `SnsMetricsService.readViews`를 부르도록 갈라진다. 반환 규칙(음수·소수는 null 등)은 그대로다.

| `PlatformMetricsPort`가 준 것 | 래퍼(`view-read-errors.ts`)가 할 일 |
|---|---|
| `PostMetrics.views === null` 또는 `primaryViewsOf`가 null | `views: null`(그날은 읽지 못한 날) |
| `SnsMetricUnavailableError` | `views: null` |
| `SnsTokenExpiredError` | `views: null` + 로그에 `TOKEN_EXPIRED`(종류만). 재시도하지 않는다 — 3일 연속 못 읽으면 기존 캡처 규칙(공통 모델 21장)이 이어진다. 연결 상태를 `NEEDS_RECONNECT`로 바꾸는 것은 2단계 |
| `SnsPostNotOwnedError`(제출 뒤 게시물 삭제·소유 변경) | `views: null` + 로그 `NOT_OWNED`. **[결정 필요]** 설계에 처리가 없다: 지금은 "못 읽음"으로 보내 3일 규칙을 타게 하고, 운영자 알림·가게 알림은 만들지 않는다 |
| `SnsRateLimitedError` | 다시 던진다. `retryAfterSeconds`를 쓰려면 스케줄러(`bullmq-job-scheduler.ts`)에 지연 재시도를 더해야 하는데 하루 1회라 하지 않는다(**재시도는 고정 지수 백오프**임을 시험 이름에 적는다). 마지막 시도면 기존 규칙대로 `views: null` |
| 그 밖의 오류 | 다시 던진다(기존 규칙). **오류 메시지·스택에 응답 본문·URL 쿼리·토큰을 싣지 않는다** — 스케줄러가 `e.message`를 그대로 로그에 남기므로, 래퍼가 종류 이름만 남기는 새 오류로 감싼다(`SnsReadFailedError(kind)`). *(구현: 생성자는 `(kind, originalName?)`이고 `kind`는 `'RATE_LIMITED' | 'UNKNOWN'`. `originalName`은 `/^[A-Z][A-Za-z0-9]{0,47}(Error|Exception)$/`에 맞는 클래스 이름일 때만 보관한다 — 토큰 모양 이름이 로그에 실리는 것을 막는 필터이지 비밀이 없다는 보장은 아니다. 로그의 `console`·`process.stdout` 직접 출력은 시험이 보지 못한다(서비스는 쓰지 않음).)* |

BullMQ 작업 데이터에는 `collaborationId`만 싣는다(토큰을 Redis에 넣지 않는다 — 지금도 그렇다).

---

## 5. OAuth `state`와 PKCE (포트 변경은 1단계, 엔드포인트는 2단계)

공격: 공격자가 자기 인스타·틱톡 계정의 인가 `code`를 피해자에게 열게 해, 피해자의 Cora 크리에이터 계정에 공격자 계정이 연결되게 한다(로그인 CSRF). 지금 `InstagramPort.beginConnect(creatorId)`·`completeConnect(creatorId, code)`에는 이를 막을 값이 없다.

- **`state`** = `base64url(payload) + '.' + base64url(HMAC-SHA256(key, payload))`. `payload` = `{ creatorId, platform, nonce(16바이트), exp(발급 + 10분) }` JSON. `key` = `SNS_TOKEN_KEY`에서 HKDF(info `'sns-oauth-state'`)로 유도한 별도 키(암호화 키와 서명 키를 분리). 검증: 서명(상수 시간 비교) → `exp` → `creatorId`가 요청한 로그인 사용자와 같은가 → `platform`이 경로와 같은가. 하나라도 틀리면 400(문구는 "연결을 다시 시작해 주세요." — 새 문구).
- **PKCE `code_verifier`** = `base64url(HMAC-SHA256(key2, state))`(key2 = HKDF info `'sns-oauth-pkce'`). `code_challenge` = `base64url(SHA256(verifier))`(S256). 틱톡은 PKCE가 필요하고 Meta 두 플랫폼은 PKCE가 필요 없으면 `codeChallenge`를 보내지 않는다. 어느 플랫폼이 PKCE를 요구하는지는 3단계에서 문서로 확인한다(**[확인 필요]**).
- **포트 변경(0단계 타입을 고친다):**
  ```ts
  abstract beginConnect(platform, creatorId, params: { state: string; codeChallenge?: string }): Promise<{ connectUrl: string }>;
  abstract completeConnect(platform, creatorId, params: { code: string; codeVerifier?: string }): Promise<{ … }>;
  ```
  가짜의 `connectUrl`은 `URLSearchParams`로 `state`를 싣는다(0단계에서 이미 `URLSearchParams` 사용). 기존 `InstagramPort`는 이 단계에서 고치지 않는다(인스타그램 실제 연결을 만드는 3단계에서 `SnsConnectPort`로 합친다).
- 순수 모듈 `api/src/sns-metrics/oauth-state.ts`: `createState(…)`, `verifyState(…)`, `pkceFor(state)`(*구현에서 이름이 `createOAuthState`·`verifyOAuthState`·`pkceVerifierFor`·`pkceChallengeFor`로 정해졌다 — Ruling 6*). 시계는 호출하는 쪽이 `Clock`에서 읽어 `now`로 넘긴다. 시험은 변조(서명·payload 한 글자), 만료 직전·직후, 다른 사용자·다른 플랫폼, 잘린 문자열, 상수 시간 비교를 다룬다.

---

## 6. 스냅샷 `metrics` JSON 모양

`view_snapshots.views`(열)는 대표 조회수 그대로다. `metrics`에는 보조 지표와 출처만 둔다:

```jsonc
{
  "v": 1,                          // 모양 버전
  "platform": "TIKTOK",
  "viewsMetricName": "view_count", // 정의가 바뀌면 추적
  "likes": 126, "comments": 12, "shares": 6,   // 플랫폼이 준 것만(없는 키는 넣지 않는다)
  "anomalies": ["LOW_ENGAGEMENT"]  // 0단계 detectViewAnomalies의 결과, 없으면 빈 배열
}
```

- `observedAt`은 넣지 않는다(`takenAt` 열이 있다). `views`도 중복하지 않는다.
- 읽기 쪽 `parseSnapshotMetrics(json: unknown): SnapshotMetrics | null` — 모르는 `v`나 잘못된 모양은 null(오류를 던지지 않는다).
- 이상치 입력: `views` = 이번 값, `likes` = 이번 값, `previousViews` = 같은 협업의 직전 날 스냅샷 `views`, `usualViews` = 정산 때만 있는 값이라 **스냅샷 시점에는 넣지 않는다**(정산의 `usual_views`는 기존대로 정산 마무리에서 읽는다). `usualViews`를 쓰는 `SPIKE_VS_USUAL`은 3단계에서 정산 계산 시점에 붙인다.
- `likes`가 없는 플랫폼이면 `LOW_ENGAGEMENT`를 판정하지 않는다.
- *(구현: `metrics` 열은 인스타그램·옛 길·캡처로 읽은 날 null이다. 알려진 지표 키는 `likes`·`comments`·`shares`·`saves`·`reach`·`replies`·`reposts`·`quotes`이고 0 이상 안전한 정수만 저장한다. `parseSnapshotMetrics`는 모르는 `v`·잘못된 모양에 null을 돌려주고 모르는 여분 키는 복사하지 않는다. 직전 날 스냅샷이 없거나 그날 `views`가 null이면 `previousViews`는 null이라 `DAILY_JUMP`·`VIEWS_DECREASED`를 판정하지 않는다.)*

---

## 7. 제출 흐름 변경 (`SubmissionsService`)

기존 순서(역할 → 내 협업 → 단계 → 링크 형식 → 소유 확인)를 지킨다.
1. 링크 형식: 지금처럼 `isAcceptedLink(format, url)`(Ruling 4).
2. **`parseSnsPostUrl(url)`을 호출해 `platform`·`postKey`를 얻는다**(null이면 둘 다 null, 막지 않는다).
3. 소유 확인: `viaSnsMetrics(platform)`이면 `SnsMetricsService.verifyOwned` — `no-connection`이면 `409 "내 계정의 게시물만 제출할 수 있어요."`(지금 문구. 1단계에서는 틱톡·스레드를 고를 수 없어 닿지 않는다), 아니면 기존 `viewCount.isOwnedBy`.
4. `collaborations`의 `advance(..., patch)`에 `platform`·`postKey`를 더한다(같은 조건부 갱신 한 번 — 트랜잭션·잠금 순서 변경 없음).
5. 브랜드 계약 제출(`submitBrand`)도 같은 방식으로 기록한다.

네이버 블로그(`NAVER_BLOG`)는 연결이 없으니 `verifyOwned`를 부르지 않는다(`canReadByApi`로 먼저 가른다).

*(구현: `SubmissionsService.assertOwnPost`가 `parse`가 non-null이고 `viaSnsMetrics`가 참일 때만 `verifyOwned`를 부르고, 아니면 지금과 같은 `getConnection` → `viewCount.isOwnedBy` 순서다. `verifyOwned`가 던지는 `SnsReadFailedError`(속도 제한·알 수 없는 오류)는 제출 API에서 아직 매핑하지 않아 500이 된다 — 1단계에서는 형식이 인스타그램 링크만 받아 닿지 않으며, 틱톡·스레드를 열 때(2단계) 409/503으로 매핑한다.)*

---

## 8. 환경·가드

- `config/env.ts`: `PLATFORM_METRICS_ADAPTER`, `SNS_CONNECT_ADAPTER`를 `DEV_DEFAULT_ADAPTER_KEYS`에 더한다(개발·테스트에서 비면 fake, 운영에서는 직접 적어야 하고 `fake`면 `assertNoFakesInProduction`이 시작을 거부 — 기존 규칙). `SNS_PLATFORMS_ENABLED`(쉼표 구분, 기본 빈 목록, 알 수 없는 이름은 시작 거부), `SNS_TOKEN_KEY`(32바이트 base64; 운영에서 `SNS_PLATFORMS_ENABLED`가 비어 있지 않으면 필수, 형식이 틀리면 시작 거부 — `PAYOUT_ACCOUNT_KEY`와 같은 방식). `config/env.spec.ts`·`assert-no-fakes.spec.ts`의 키 목록 시험을 더한다.
- `integrations.module.ts`: `PlatformMetricsPort`·`SnsConnectPort`를 `fake`면 가짜, `real`이면 기존 패턴대로 `AppError('INTERNAL', '실제 … 연동은 아직 구현되지 않았어요.')`로 시작 거부(3단계가 채운다).
- `api/test/setup-env.ts`: `PLATFORM_METRICS_ADAPTER=fake`, `SNS_CONNECT_ADAPTER=fake`. *(구현: 이 두 키만 더했고 `SNS_TOKEN_KEY` 시험 값은 `sns-metrics.e2e-spec.ts`가 앱을 만들기 전에 설정하고 끝나면 되돌린다. 어댑터 키 목록을 따로 가진 `src/jobs/jobs.module.spec.ts`에도 두 키를 더했다(계획의 파일 목록 밖). `SNS_PLATFORMS_ENABLED`는 `string[]`로 보관하고 알려진 `SnsPlatform` 이름이 아니면 시작을 거부하지만 `NAVER_BLOG`·`YOUTUBE`·`TISTORY`도 이름이라 통과한다 — 2단계 게이트는 `canReadByApi`를 같이 봐야 한다.)* **이 파일들(`env.ts`, `integrations.module.ts`, 그 spec, `setup-env.ts`)은 다른 세션이 같은 시각에 고칠 수 있다** — 작업 시작 전에 `git status`로 미커밋 변경이 없는지 확인하고, 있으면 그 세션이 커밋한 뒤에 한다(10장).
- `.env.example`의 11개 키 주석을 이 단계에서 `config/env.ts`가 읽게 되는 것만 푼다(`SNS_PLATFORMS_ENABLED`, `SNS_TOKEN_KEY`, 두 `*_ADAPTER`). Meta·TikTok 앱 키는 3단계까지 주석으로 둔다. *(구현: 줄 앞의 `#`는 풀지 않고 그대로 두었다(개발에서는 코드가 기본값을 채우고 값은 소유자가 적는다). 대신 "이 네 키는 `config/env.ts`가 읽는다"는 설명을 더했다.)*

---

## 9. 시험 계획

| 종류 | 무엇 | DB |
|---|---|---|
| 단위 | `oauth-state`(변조·만료·사용자·플랫폼 불일치·상수 시간), `view-read-errors` 매핑 표(오류마다 한 줄), `snapshot-metrics` 직렬화·파싱(`v` 모름, 잘못된 모양, `undefined` 키), `viaSnsMetrics`, 0단계 Minor(가짜 틱톡 refresh의 access 변경, `notmine`→`SnsPostNotOwnedError`), 이상치 입력 반올림·실패 흡수 | 없음 |
| 서비스 단위(가짜 저장소) | `SnsMetricsService.verifyOwned`(no-connection/not-owned/owned, 토큰 복호화 실패), `readViews`(오류 매핑, 토큰이 결과·로그·오류 메시지에 안 실림) | 없음 |
| DB 시험(`yarn test:db`) | 마이그레이션 적용, `SnsConnectionsRepository`(유일 제약 두 개, 같은 플랫폼 계정 중복, `status` 전이), `collaborations.platform`·`post_key` 기록과 인덱스, `view_snapshots.metrics` 왕복, 옛 행(null)이 그대로 읽힘 | **필요** |
| e2e(`yarn test:e2e`) | **기존 인스타그램 e2e가 한 줄도 바뀌지 않고 통과**(Ruling 2·3), 제출 뒤 `collaborations.platform = INSTAGRAM`·`post_key`가 채워짐, 틱톡·스레드: 협업 행을 시험 도우미로 직접 만들고(`terms.format`은 기존 값, `platform`만 `TIKTOK`) 스냅샷 작업이 가짜 틱톡 어댑터로 `views`·`metrics`를 저장, 토큰 만료 시나리오는 `views` null로 3일 규칙을 탐 | **필요** |
| 불변 확인 | `git diff openapi.json app/` 가 비어 있음(Ruling 1) | 없음 |

DB·e2e 시험은 `cora_test`를 쓴다. 6번 계획 세션·네이버 연동 세션도 같은 스키마를 쓰므로 **조율 세션이 허락한 시간에 서버 구현 에이전트 하나만** 돌린다.

---

## 10. 작업 분할과 규모 (실행 계획에 그대로 옮긴다)

| 작업 | 내용 | 규모 | DB | 겹칠 수 있는 파일(시작 전 `git status` 확인) |
|---|---|---|---|---|
| T1 | 0단계 Minor 반영(Ruling 8), `SnsConnectPort` 시그니처에 `state`·PKCE 추가, `oauth-state.ts` + 시험, barrel `index.ts`(Ruling 10) | S | 없음 | 없음(0단계가 만든 폴더와 새 `sns-metrics/`) |
| T2 | `view-read-errors.ts`, `snapshot-metrics.ts`, `viaSnsMetrics`, `refOfCollaboration`(null이면 `submittedUrl` 해석) 순수 함수 + 시험 | S | 없음 | 없음 |
| T3 | `prisma/schema.prisma` + 마이그레이션 두 개(enum·테이블·열·인덱스·RLS) + `SnsConnectionsRepository` + db-spec | M | **있음(허락 뒤)** | `prisma/schema.prisma`(다른 세션과 같은 파일 — 줄 단위로 더하기만) |
| T4 | `SnsMetricsModule`·`SnsMetricsService` + `SNS_TOKEN_KEY` `SecretBox` + env·DI·`assert-no-fakes` 연결 + 서비스 시험 | M | 없음(저장소는 가짜) | `config/env.ts`, `integrations.module.ts`와 spec, `test/setup-env.ts` — **다른 세션과 겹칠 수 있음** |
| T5 | 제출 흐름(7장)·`readViews` 갈라짐(4장)·스냅샷 `metrics` 저장(6장)·e2e | M~L | **있음(허락 뒤)** | `settlements/**`(6번·협업 세션이 읽는 곳 — 줄 단위 최소 변경), `test/*.e2e-spec.ts` |
| T6 | 마무리: `.env.example`, 진행 기록, 상위 설계 5.6·9장 갱신, 최종 검토 | S | 없음 | 없음 |

순서는 T1 → T2 → (T3·T4는 DB 허락에 따라 서로 독립이라 T4를 먼저 해도 됨) → T5 → T6. 한 번에 구현 에이전트 하나. 합계 약 4~5일(DB 허락 대기 제외). **허락 전에 끝낼 수 있는 것은 T1·T2·T4와 T6의 일부이고, T3·T5(스키마 적용·DB 시험·e2e)는 허락과 개발 DB 디스크 복구 뒤다.**

---

## 11. 소유자·조율 세션에 확인할 것

| # | 무엇 | 지금 가정(추천) |
|---|---|---|
| E1 | 1단계 DB 사용 시점(T3·T5): 개발 Supabase 디스크 부족(53100)이 풀렸는가, 6번·네이버 연동 세션과 `cora_test`를 번갈아 쓸 시간대 | T1·T2·T4 먼저, T3·T5는 허락 뒤 |
| E2 | 인스타그램을 1단계 동안 옛 길로 둔다(Ruling 2)는 것과 3단계에서 e2e 주소를 `reel/views-N/`로 옮기는 것에 동의하는가 | 동의 |
| E3 | 제출 뒤 게시물이 지워지거나 소유가 바뀐 경우(`SnsPostNotOwnedError`): "못 읽음"으로 보내 3일 규칙을 타게 하는 것(4장)으로 충분한가, 가게·운영자 알림이 필요한가 | 못 읽음, 알림 없음 **(2단계 결과: 그대로 "못 읽음", 알림 없음. 이제 `lastErrorCode = NOT_OWNED`로 남는다. 열린 채)** |
| E4 | 같은 게시물 재사용 금지(Ruling 5)를 2단계에서 켤 때의 문구와 범위(모든 협업 vs 조회수 수당이 있는 협업만) | 모든 협업, 문구 "이미 다른 협업에 쓰인 게시물이에요."(새 문구 — 캔버스 반영 필요) **(2단계 결과: 틱톡·스레드만 켰다. 문구 "이미 다른 협업에 쓰인 게시물이에요." 409, 서비스 검사 + 부분 유일 인덱스. 인스타그램은 3단계)** |
| E5 | `SNS_TOKEN_KEY` 생성·`api/.env` 입력은 소유자 몫(코드는 이름만 안다). 개발에서는 비워도 시작하되 틱톡·스레드 연결을 저장하려는 순간 오류 | 소유자가 개발 키를 만들어 넣음 |
| E6 | 상위 설계의 D1~D13(소유자 결정)이 1단계 코드에 영향을 주는 것: D1(블로그 허용 방식)은 2·5단계, D3(새 형식 이름)은 2단계에서 `ContentFormat`에 값을 더할 때 확정, D2(켜는 순서)는 `SNS_PLATFORMS_ENABLED`로 이미 코드에 영향 없음 | 1단계는 D1~D13 중 어느 것도 기다리지 않는다 **(2단계 결과: D3 형식 이름은 `TIKTOK_VIDEO`·`THREADS_POST`로 `ContentFormat`에 더해 확정)** |

---

## 12. 1단계에서 하지 않는 것

- 공개 API·`openapi.json`·앱·`ContentFormat` 변경, 연결·해제 엔드포인트, 토큰 갱신·해제 작업, Meta 삭제·해제 콜백(2단계).
- 실제 Instagram·Threads·TikTok 어댑터와 Meta·TikTok 앱 설정(3단계, 소유자 준비물과 심사 필요).
- 인스타그램의 새 포트 경로 전환과 `instagram_connections` 이전(3단계).
- 같은 게시물 재사용 금지, 운영자 이상치 알림, 사용량 한도 대응(`retryAfterSeconds`), 네이버 블로그 캡처 확정 방식(2·5단계, 상위 설계 D1).

---

## 13. 구현 결과 (2026-11-25 기록)

**커밋(`main`, 시간순):** de2a1cc(T1: 포트 state·PKCE, `oauth-state.ts`, barrel, 0단계 Minor), 612ced9(T1 검토 수정: 만료 검사가 닫히게, 경계 시험), d4467e0(T2: 오류 매핑·스냅샷 지표·길 선택 순수 함수), 911087c(T2 검토 수정: `originalName` 필터, `viaSnsMetrics` boolean), 48ee26b(계획 문서의 `viaSnsMetrics` 반환 타입 정정), 84d3d87(T4: 모듈·서비스·환경 키·어댑터 등록), fc4e111(T3: 스키마·마이그레이션·연결 저장소·db-spec), e81bbbb(T5: 제출·정산 읽기·스냅샷 `metrics` 연결, e2e 7).

**시험:** 단위 `yarn jest`(api/) 147 suites 2106 통과, `yarn test:db` 22 suites 236 통과, `yarn test:e2e` 52 suites 전부 통과. 공개 API 불변: `git diff --stat -- api/openapi.json` 비어 있음(1단계가 `app/`을 바꾼 것도 없다 — 작업 폴더에 보이는 `app/` 변경은 다른 세션의 미커밋 파일이다).

**계획 밖으로 손댄 것:** 단위 시험 fixture 5곳에 `platform: null, postKey: null`(Prisma 타입에 두 열이 필수 키로 생겨서), `wallet.service.spec.ts`의 `SettlementsService` 생성자 인자 하나(`null as never`), `jobs.module.spec.ts`의 어댑터 키 두 개. 모두 단정은 그대로다.

**1단계가 하지 않은 것(12장에 더해 확인):** `readViews` 뒤 `lastReadAt`·`lastErrorCode` 기록(저장소 `markRead`는 호출처 없음), `SNS_PLATFORMS_ENABLED`를 읽어 막는 서비스 로직, `verifyOwned` 오류의 제출 API 매핑, 같은 `SNS_TOKEN_KEY`·`PAYOUT_ACCOUNT_KEY` 값 거부.
