# SNS 성과 자동 수집(쇼츠 조회수·블로그 게시 확인·추적 링크 클릭 수당) 실행 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 쇼츠 조회수를 YouTube Data API로 매일 읽고, 블로그 글을 RSS로 확인하며, 블로그 추적 링크 클릭 수로 조회수 수당 틀을 그대로 써서 정산한다.

**Architecture:** 세는 단위는 형식이 정한다(BLOG=클릭, 나머지=조회). 정산·상한·확인·이의는 기존 경로를 그대로 쓴다. 쇼츠는 옛 길 분기에서 인스타 연결 검사보다 먼저 새 `YoutubeStatsPort`로 읽는다. 블로그 클릭은 새 모듈 `collab/tracking-links`가 발급·리다이렉트·집계한다. 스냅샷 보조 지표 경로는 API 플랫폼 밖(YOUTUBE, 클릭)도 받도록 넓힌다.

**Tech Stack:** NestJS, Prisma(Supabase Postgres, `cora_test` 스키마 시험), BullMQ 작업, Flutter(Riverpod `AsyncNotifier`, openapi 생성 클라이언트 `cora_api`).

**Spec:** `docs/superpowers/specs/2026-12-14-sns-metrics-auto-shorts-blog-design.md`

## Global Constraints

- 작업마다 구현 에이전트 1명(Sonnet, effort high)과 검토 에이전트 1명. 완료 기준은 둘 다다: 테스트 통과 실제 출력, 검토 통과. 작업마다 `main`에 커밋한다. 자기 파일만 `git add`하고, stash·reset·브랜치 전환은 하지 않는다.
- 커밋 메시지는 한국어 conventional commit이고, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`를 붙인다.
- 비밀값 파일(`api/.env`, `app/config/*.json`, `key.properties`)은 읽지 않는다. 키 이름은 `api/.env.example`에서 본다.
- **개발 DB(`public`) 마이그레이션 적용과 push는 소유자에게 직접 답을 받는다.** 1분 무응답 기본값을 쓰지 않는다.
- e2e·DB 시험(`yarn test:e2e`, `yarn test:db`)은 `cora_test`를 쓴다. 돌리기 전에 다른 세션이 쓰고 있는지 확인한다(출시 준비 세션 `local_2cfd5742`).
- 출시 준비 세션이 고치는 앱의 계정 전환·토스트, 인증·설정 파일은 건드리지 않는다.
- 외부 연동은 포트 뒤에 두고 `Fake*`로 시작한다. 운영에서 fake면 `assertNoFakesInProduction`이 거부한다(`_ADAPTER` 키 자동 검사). 시각은 `Clock`으로 받는다.
- 새 테이블은 RLS를 켜고 정책은 만들지 않는다. 직접 SQL에 `public.`을 쓰지 않는다.
- 공개 페이지 HTML을 받아 숫자를 뽑는 코드는 쓰지 않는다.
- 클릭한 사람의 IP·User-Agent 원문은 DB·로그 어디에도 남기지 않는다. YouTube API 키는 오류 메시지·로그에 남기지 않는다.
- 블로그 클릭 단가 임시값: `{ min: 50, max: 1000, step: 50, default: 200 }`(원/클릭). 상한은 `REWARD_POLICY.perViewCap` 그대로다.
- 클릭 이상치 임시 문턱: 하루 10배·최소 300회.
- 화면 확인은 iPhone 15 Pro 시뮬레이터(EA28D105) 한 대만 쓴다. 테스트 전화번호는 010-0000-XXXX만 쓴다.
- 문서·주석은 한국어로 쓰고, 주석은 "왜"를 적는다. 테스트 이름은 영어 문장이다.
- 진행 기록: `.superpowers/sdd/2026-12-15-sns-metrics-auto-shorts-blog/progress.md`

## Review Focus

1. 측정 기간 경계의 클릭: 제출 전, `countingEndsAt` 직후, 협업이 HALTED·REFUNDED인 때. 독자는 302로 가게에 가고, 클릭은 세지 않는다 → Task 7 시험.
2. 측정 중 쇼츠가 비공개·삭제된다. 그날은 null이고, 3일 연속이면 기존 캡처 요청으로 간다. 앞선 값으로 몰래 정산하지 않는다 → Task 5 시험.
3. 같은 블로그 글을 다른 표기(쿼리스트링·대소문자·`?fromRss=true`)로 두 협업에 낸다. 같은 postKey라 409다 → Task 6 시험.
4. 이의가 30일 넘게 이어진 쇼츠 협업. 확정 전이라 정리 작업이 비우지 않는다 → Task 9 시험.
5. 알 수 없는 code, 또는 지워진 협업의 code. 안내 화면을 보여 주고 클릭 행은 남기지 않는다 → Task 7 시험.

---

### Task 1: 세는 단위와 정산식, 블로그 클릭 단가

**Files:**
- Create: `api/src/core/common/count-unit.ts`, `api/src/core/common/count-unit.spec.ts`
- Modify: `api/src/core/common/collaboration-policy.ts`(`REWARD_POLICY`에 `blogClickRate` 추가)
- Modify: `api/src/money/settlements/settlement-math.ts:13-30`(`settleReward`에 `unit` 추가)
- Modify: `settleReward` 호출 5곳 — `settlements.service.ts:657,684`, `view-report.service.ts:171,425`, `collab/collaborations/collaboration-view.ts:165`
- Modify: `api/src/accounts/stores/reward-terms.ts:73-79,150`(BLOG 막힘 제거, 단위별 단가 범위)
- Modify: `api/src/core/app-config/app-config.service.ts`, `api/src/core/app-config/dto/app-config.model.ts`(`reward.clickRate`)
- Test: `settlement-math.spec.ts`, `reward-terms.spec.ts`, `app-config` 스펙

**Interfaces:**
- Produces:
  - `type CountUnit = 'VIEW' | 'CLICK'`
  - `countUnitOf(format: ContentFormat): CountUnit`
  - `rateDivisorOf(unit: CountUnit): number`(VIEW 1000, CLICK 1)
  - `settleReward(p: { views: number; ratePerThousand: number; cap: number; fixedCash: number; unit: CountUnit })`. 필드 이름 `ratePerThousand`는 그대로 두고, 주석에 "CLICK이면 원/클릭"이라고 적는다.
  - `REWARD_POLICY.blogClickRate`
  - `RewardConfigModel.clickRate: RewardRangeModel`

- [ ] **Step 1: 실패하는 시험을 쓴다**
  - `countUnitOf`: `'BLOG'`은 `'CLICK'`, `'SHORTS'`·`'REELS'`는 `'VIEW'`.
  - `settleReward`
    - `{views: 123, ratePerThousand: 200, cap: 60000, fixedCash: 0, unit: 'CLICK'}` → `viewPay 24600`, `capApplied false`
    - 같은 입력에 `views: 400` → `viewPay 60000`, `capApplied true`
    - `unit: 'VIEW'`의 기존 사례는 값이 그대로다.
  - `buildReward({perView: {rate: 200, cap: 60000}}, {format: 'BLOG'})`는 통과한다.
  - `rate: 1500`(클릭 범위 밖)은 `VALIDATION_FAILED`.
  - `rate: 2000`인 BLOG도 범위 밖이라 실패한다.
- [ ] **Step 2:** `cd api && yarn test count-unit settlement-math reward-terms` → 새 시험이 FAIL.
- [ ] **Step 3: 구현한다.**
  - 호출 5곳은 `countUnitOf(readTerms(collaboration.terms).format)`를 넘긴다.
  - `buildReward`는 BLOG이면 `REWARD_POLICY.blogClickRate`로, 아니면 `viewRate`로 범위를 검사한다.
  - `buildBidTerms`의 BLOG→REELS 바꿈은 그대로 둔다(입찰은 블로그를 다루지 않는다).
  - `/config`에 `reward.clickRate`를 싣는다.
- [ ] **Step 4:** `yarn test` 전체 PASS, `yarn build` 성공.
- [ ] **Step 5: 커밋** `feat: 블로그 클릭 수당 단위와 정산식(조회수 수당 틀 재사용)`

### Task 2: 데이터 — 마이그레이션 1개

**Files:**
- Modify: `api/prisma/schema.prisma`
  - 새 모델 `CreatorChannelBinding`·`TrackingLink`·`TrackingClick`
  - `Collaboration.trackingLinkFound Boolean? @map("tracking_link_found")`
  - `ViewSnapshot.views`·`Settlement.finalViews`에 "블로그는 클릭 수" 주석
- Create: `api/prisma/migrations/20261215090000_auto_shorts_blog_clicks/migration.sql`

**Interfaces:**
- Produces(테이블·열)
  - `creator_channel_bindings(id uuid pk, creator_id uuid fk users, platform sns_platform, external_id text, created_at, deleted_at)`
    - 부분 유일 `(platform, external_id) WHERE deleted_at IS NULL`
    - 부분 유일 `(creator_id, platform) WHERE deleted_at IS NULL`
  - `tracking_links(id uuid pk, collaboration_id uuid unique fk, code text unique, destination_url text, created_at)`
  - `tracking_clicks(id uuid pk, tracking_link_id uuid fk, day date, fingerprint text, created_at)`
    - 유일 `(tracking_link_id, day, fingerprint)`
  - 인덱스 `collaborations_sns_post_key`를 DROP하고 다시 만든다. `WHERE platform IN ('INSTAGRAM','TIKTOK','THREADS','YOUTUBE','NAVER_BLOG','TISTORY') AND post_key IS NOT NULL AND deleted_at IS NULL`이다. 지금 정의는 `20261212090000_instagram_to_sns_connections/migration.sql:24-27`에 있다.
  - 새 세 표에 `ENABLE ROW LEVEL SECURITY`(예: `20261206110000_device_tokens/migration.sql:28`)

- [ ] **Step 1:** 스키마와 SQL을 쓴다. `npx prisma format && npx prisma validate`가 통과한다.
- [ ] **Step 2:** 개발 DB에 중복이 있는지 읽기 전용 조회로 확인할 SQL을 progress에 적는다. `platform IN ('YOUTUBE','NAVER_BLOG','TISTORY')`이고 `post_key`가 같은 행이다. 새 행은 아직 없으므로 0건이 예상이다.
- [ ] **Step 3:** `yarn test:db`(시험 스키마에 마이그레이션 적용) PASS, `yarn test` PASS.
- [ ] **Step 4: 커밋** `feat: 채널 묶기·추적 링크·클릭 표와 게시물 중복 인덱스 확장 마이그레이션`
- [ ] **Step 5: 소유자 승인.** 개발 DB(`public`) 적용 여부를 소유자에게 묻고, 직접 답을 받은 뒤에 적용한다. 답을 기다리는 동안 Task 3을 진행해도 된다(DB를 쓰지 않는다).

### Task 3: YouTube 포트·가짜·실제 어댑터와 환경 키

**Files:**
- Create: `api/src/core/integrations/youtube/youtube-stats.port.ts`, `fake-youtube-stats.adapter.ts`, `real-youtube-stats.adapter.ts`, `youtube-video-id.ts`, `index.ts`, 각 `*.spec.ts`
- Modify: `api/src/core/config/env.ts`
  - `YOUTUBE_STATS_ADAPTER` 선언, `DEV_DEFAULT_ADAPTER_KEYS`에 추가
  - `loadEnv`에서 real + `YOUTUBE_API_KEY` 없음이면 거부(인스타 예 `648-672`)
- Modify: `api/src/core/integrations/integrations.module.ts`(203-215 패턴으로 제공, exports에 추가)
- Modify: `api/.env.example`(`YOUTUBE_STATS_ADAPTER=fake`, `# YOUTUBE_API_KEY=`와 한국어 설명)

**Interfaces:**
- Produces:
  - `parseYoutubeVideoId(url: string): string | null`
    - `youtube.com/shorts/{11자}`, `youtu.be/{11자}`. id 정규식은 `^[A-Za-z0-9_-]{11}$`.
  - `abstract class YoutubeStatsPort { abstract readVideo(videoId: string): Promise<YoutubeVideoStats> }`
  - `interface YoutubeVideoStats { channelId: string; views: number; likes: number | null; comments: number | null; publishedAt: Date }`
  - `class YoutubeVideoNotFoundError`(영상 없음·비공개), `class YoutubeQuotaError`(다시 시도 가능)
  - `FakeYoutubeStatsAdapter`
    - 생성자 `(clock: Clock)`
    - 시험용 `setVideo(videoId, stats)`, `removeVideo(videoId)`
    - 등록되지 않은 id는 시나리오로 값을 만든다. 채널은 `UC_fake_<id 앞 4자>`, 조회수는 `1000 × (제출 뒤 지난 날 + 1)`이다. 이 시나리오 문법을 파일 주석에 적는다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - id 해석: 정상 두 모양, 10자·12자, 다른 호스트는 null.
  - real 어댑터에 손으로 쓴 `FakeHttpFetch`를 넣는다.
    - 정상 응답은 숫자 문자열을 정수로 바꾼다.
    - `likeCount`가 없으면 `likes: null`.
    - 빈 `items`는 `YoutubeVideoNotFoundError`.
    - 403 `quotaExceeded`와 500은 `YoutubeQuotaError`.
    - 키 `test-key-XYZ`를 넣었을 때, 던진 오류의 `message`와 `String(error)`에 `test-key-XYZ`가 없다.
  - env
    - 운영 + fake는 거부한다.
    - real + 키 없음은 거부한다.
    - 개발 기본값은 fake다.
- [ ] **Step 2:** 해당 스펙이 FAIL.
- [ ] **Step 3:** 구현한다. 요청은 `GET https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet&id={id}&key={key}`이다. 시간 제한은 기존 HTTP 어댑터 관례를 따른다.
- [ ] **Step 4:** `yarn test youtube env` PASS, `yarn build` 성공.
- [ ] **Step 5: 커밋** `feat: 유튜브 쇼츠 통계 포트와 가짜·실제 어댑터`

### Task 4: 쇼츠 제출 — 채널 묶기, 중복·게시 시각 검사

**Files:**
- Create: `api/src/accounts/creators/channel-bindings.repository.ts`
- Modify: `api/src/accounts/creators/creators.service.ts`(새 메서드), `creators.module.ts`
- Modify: `api/src/core/integrations/platform-metrics/sns-post-url.ts:152`
  - `parseSnsPostUrl`이 유튜브 쇼츠를 `{platform:'YOUTUBE', postKey: videoId}`로 해석한다(Task 3의 `parseYoutubeVideoId` 사용).
- Modify: `api/src/money/settlements/submissions.service.ts:93-160,237`
- Test: `submissions.service.spec.ts`, `creators.service.spec.ts`, `sns-post-url.spec.ts`, `api/test/settlements.e2e-spec.ts`(쇼츠 사례)

**Interfaces:**
- Consumes:
  - `YoutubeStatsPort.readVideo`, `YoutubeVideoNotFoundError`(Task 3)
  - `creator_channel_bindings`(Task 2)
- Produces:
  - `CreatorsService.bindOrMatchChannel(creatorId: string, platform: 'YOUTUBE', externalId: string): Promise<'BOUND' | 'MATCHED' | 'MISMATCH' | 'TAKEN'>`
  - `CreatorsService.unbindChannel(creatorId: string, platform: 'YOUTUBE'): Promise<boolean>`(Task 9가 쓴다)
  - `CreatorsService.verifiedNaverBlogId(creatorId: string): Promise<string | null>`(`FeaturedPostsRepository.findVerifiedBlogId` 위임, Task 6이 쓴다)
  - `submissions.service.ts`의 `POST_KEY_UNIQUE_PLATFORMS = ['INSTAGRAM','TIKTOK','THREADS','YOUTUBE','NAVER_BLOG','TISTORY']`(중복 검사 대상, 인덱스와 같은 목록)

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - 쇼츠 첫 제출은 BOUND로 통과하고, 협업에 `platform='YOUTUBE'`, `postKey=videoId`가 저장된다.
  - 같은 채널의 두 번째 협업은 MATCHED로 통과한다.
  - 다른 채널은 409 "처음 제출한 유튜브 채널의 영상만 낼 수 있어요."
  - 남에게 묶인 채널은 409 "다른 크리에이터가 이미 쓰는 채널이에요."
  - `publishedAt < fundedAt`이면 409 "협업이 시작된 뒤에 올린 영상만 제출할 수 있어요."
  - 같은 영상을 다른 협업에 내면 기존 중복 409 문구가 나온다.
  - 영상 없음은 409 "영상을 찾지 못했어요. 전체 공개로 올렸는지 확인해 주세요."
  - `YoutubeQuotaError`는 503 "영상을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요."
  - `platformLabel('YOUTUBE')`는 '유튜브', NAVER_BLOG·TISTORY는 '블로그'.
  - 인스타 제출 시험은 바뀌지 않는다.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현한다.
  - 중복 검사 조건을 `viaSnsMetrics`에서 `POST_KEY_UNIQUE_PLATFORMS.includes(platform)`로 바꾼다.
  - 쇼츠는 `assertOwnPost`의 옛 `viewCount.isOwnedBy` 대신 위 흐름을 탄다.
- [ ] **Step 4:** `yarn test` PASS. `cora_test` 확인 뒤 `yarn test:e2e settlements` PASS.
- [ ] **Step 5: 커밋** `feat: 쇼츠 제출에 채널 묶기·중복·게시 시각 검사`

### Task 5: 쇼츠 매일 읽기와 보조 지표 경로 넓히기

**Files:**
- Modify: `api/src/money/settlements/settlements.service.ts:406-460,578-630`
- Modify: `api/src/matching/sns-metrics/snapshot-metrics.ts:12-90`
  - `COUNT_KEYS`에 `clicks`를 더한다.
  - `buildSnapshotMetrics` 플랫폼 인자를 `SnsPlatform`으로 넓힌다.
- Modify: `api/src/core/integrations/platform-metrics/platform-metrics.port.ts:11`(`PostMetrics.clicks?`)
- Modify: `api/src/core/integrations/platform-metrics/anomaly.ts:35`(선택 인자 `policy?: { dailyJumpMultiplier; dailyJumpMinViews }`)
- Test: `settlements.service.sns-metrics.spec.ts`(또는 새 `settlements.service.youtube.spec.ts`), `snapshot-metrics.spec.ts`, `anomaly.spec.ts`, e2e

**Interfaces:**
- Consumes: `YoutubeStatsPort`(Task 3), `countUnitOf`(Task 1)
- Produces:
  - `readViewsWithMetrics`가 `platform === 'YOUTUBE'`이면 인스타 연결 검사보다 먼저 `YoutubeStatsPort`로 읽는다. 돌려주는 값은 `{ views, metrics: { views, viewsMetricName: 'viewCount', likes, comments, observedAt } }`이다.
  - `snapshotMetricsOf`는 `metrics !== null`이면 플랫폼과 상관없이 `buildSnapshotMetrics(platform, …)`로 저장한다.
  - Task 8이 쓸 진입점: `platform`이 NAVER_BLOG·TISTORY이고 단위가 CLICK인 분기는 Task 8이 채운다. 여기서는 기존처럼 null을 돌려주는 자리만 둔다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - 인스타 연결이 없는 쇼츠 협업에서 조회수가 읽혀 스냅샷 `views=1200`이 남고, `metrics.likes`가 저장된다.
  - `YoutubeVideoNotFoundError`면 그날 null이다. 사흘 연속이면 기존 캡처 요청이 나간다(Review Focus 2).
  - `YoutubeQuotaError`이면, 마지막 시도가 아닐 때는 던지고 마지막 시도면 null이다.
  - 인스타그램 스냅샷 시험은 그대로 통과한다.
  - `detectViewAnomalies({views: 900, previousViews: 80}, {dailyJumpMultiplier: 10, dailyJumpMinViews: 300})`의 결과에 `DAILY_JUMP`가 있다.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** `yarn test` PASS. e2e는 쇼츠 오퍼 → 결제 → 제출 → `scheduler.runDue` 7일 → 정산 금액 = `settleReward(views, rate, cap, 'VIEW')`. `test/settlements.e2e-spec.ts`의 `seed()`·`submitAndSettle()`을 쓴다. PASS.
- [ ] **Step 5: 커밋** `feat: 쇼츠 조회수 매일 읽기와 보조 지표 경로 확장`

### Task 6: 블로그 게시 확인(RSS)

**Files:**
- Modify: `api/src/core/integrations/blog-feed/blog-feed.port.ts`, `naver-rss-parser.ts`(티스토리 RSS 2.0, `limit` 인자로 전체), `naver-blog-rss.adapter.ts`, `fake-blog-feed.adapter.ts`
- Create: `api/src/core/integrations/blog-feed/tistory-hosts.ts`(허용 호스트 생성)
- Modify: `sns-post-url.ts`(티스토리 `{name}.tistory.com/{글번호}`, `/entry/{제목}` → `{platform:'TISTORY', postKey:'{name}/{번호 또는 entry 제목}'}`)
- Modify: `submissions.service.ts`(BLOG 분기)
- Test: 각 스펙, e2e 블로그 제출

**Interfaces:**
- Consumes: `CreatorsService.verifiedNaverBlogId`(Task 4), `POST_KEY_UNIQUE_PLATFORMS`(Task 4)
- Produces:
  - `BlogFeedPort.findPost(blog: { platform: 'NAVER_BLOG' | 'TISTORY'; blogId: string }, postKey: string, needle: string | null): Promise<{ found: boolean; publishedAt: Date | null; containsNeedle: boolean }>`
    - 본문은 함수 안에서만 보고 돌려주지 않는다.
    - 실패는 기존 `BlogFeedError(kind)`로 던진다.
  - 제출 결과: `collaborations.tracking_link_found`(needle이 있을 때만 true/false, 없으면 null)

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - 파서: 50개 항목 피드에서 50번째 글을 찾는다. 티스토리 샘플 RSS를 해석한다. `<!DOCTYPE`·엔티티 선언은 해석하지 않는다.
  - `findPost`
    - `link`의 `?fromRss=true&trackingCode=rss`를 떼고 비교한다.
    - needle이 본문에 있으면 `containsNeedle` true다.
  - 제출
    - 글이 있고 `publishedAt >= fundedAt`이면 통과하고 `platform='NAVER_BLOG'`가 저장된다.
    - 글이 없으면 409 "블로그 글을 찾지 못했어요. 전체 공개로 올렸는지 확인하고, 방금 올렸다면 몇 분 뒤 다시 제출해 주세요."
    - 협업 전 글이면 409 "협업이 시작된 뒤에 올린 글만 제출할 수 있어요."
    - `not_found`면 409 "블로그 RSS를 받을 수 없어요. 블로그 설정에서 RSS 공개를 켜 주세요."
    - `unavailable`이면 503 "블로그를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요."
    - 본인 확인된 blogId와 다르면 409 "프로필에서 확인한 블로그의 글만 낼 수 있어요."
    - 확인 안 된 크리에이터와 티스토리는 주인 확인 없이 통과한다.
    - 같은 글을 `?fromRss=true`·대소문자 다른 표기로 두 협업에 내면 409다(Review Focus 3).
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현한다.
  - RSS 주소는 해석한 blogId·이름으로만 만든다.
  - `safeGet`의 `allowedHosts`는 `rss.blog.naver.com`과 `{name}.tistory.com` 하나다.
  - 기존 크기·시간 상수를 그대로 쓴다.
  - 새 npm 패키지를 들이지 않는다.
- [ ] **Step 4:** `yarn test` PASS, e2e 블로그 제출 PASS.
- [ ] **Step 5: 커밋** `feat: 블로그 제출 때 RSS로 게시·기간·본인 블로그 확인`

### Task 7: 추적 링크 발급·리다이렉트·클릭 세기

**Files:**
- Create: `api/src/collab/tracking-links/`
  - `tracking-links.module.ts`, `tracking-links.service.ts`, `tracking-links.repository.ts`, `tracking-links.controller.ts`, `click-rules.ts`, `bot-user-agents.ts`, `index.ts`, 각 스펙
- Modify: `api/src/matching/place-links/place-links.service.ts`, `place-links.repository.ts`(`linkedNaverPlaceId(storeId): Promise<string | null>`)
- Modify: 결제 완료로 협업이 FUNDED가 되는 곳(`advance(… 'FUNDED')` 호출을 grep으로 찾는다). 그 트랜잭션 뒤에 `issueFor(collaborationId)`를 부른다.
- Modify: `api/src/core/config/env.ts`, `.env.example`(`TRACKING_FINGERPRINT_KEY`, 운영 필수)
- Test: 단위 스펙, `api/test/tracking-links.e2e-spec.ts`

**Interfaces:**
- Consumes: `countUnitOf`(Task 1), `tracking_links`·`tracking_clicks`(Task 2), `mapLinkOf(name, area)`(`naver-place.mapper.ts:234`), `WindowCounterStore.tryAcquire`(`core/redis`)
- Produces:
  - `TrackingLinksService.issueFor(collaborationId: string): Promise<void>`
    - BLOG이고 `hasViewPay`일 때만 만든다. 이미 있으면 그대로 둔다.
  - `TrackingLinksService.urlFor(collaborationId: string): Promise<string | null>`. 모양은 `{API_PUBLIC_BASE_URL}/t/{code}`.
  - `TrackingLinksService.cumulativeClicks(collaborationId: string, until: Date): Promise<number>`
  - `TrackingLinksService.purgeClicksBefore(collaborationIds: string[]): Promise<number>`(Task 9가 쓴다)
  - `fingerprintOf(key: string, day: string, ip: string, userAgent: string): string`
    - `HMAC-SHA256(HMAC-SHA256(key, day), ip + '\n' + userAgent)`의 hex다.
    - 날마다 다른 비밀을 서버 키와 날짜로 만들어, Redis에 비밀을 둘 필요를 없앤다. 원문은 함수 밖으로 나가지 않는다.
  - `shouldCount(input: { method: string; userAgent: string | null; now: Date; window: { start: Date; end: Date } | null; stageCounts: boolean }): boolean`
  - 행선지
    - `linkedNaverPlaceId`가 있으면 `https://m.place.naver.com/place/{id}`로 보낸다. PC에서 열리는지 확인하고, 안 열리면 `https://map.naver.com/p/entry/place/{id}`를 쓴다. 고른 것을 progress에 적는다.
    - 없으면 `mapLinkOf(store.name, store.neighborhood)`로 보낸다.
  - `GET /t/:code`: `@Public()` `@SkipRateLimit()`
    - 언제나 302로 보낸다.
    - 알 수 없는 code이거나 지워진 협업이면 200으로 짧은 HTML 안내를 보여 준다. 문구는 "링크를 찾지 못했어요." 클릭 행은 만들지 않는다.
    - IP당 분당 60회가 넘으면 세지 않고 302로 보낸다(`WindowCounterStore`).
    - code는 `crypto.randomBytes` 기반 base62 10자다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `shouldCount`
    - HEAD는 false다.
    - UA가 비었거나 `Googlebot`·`Yeti`·`kakaotalk-scrap`·`facebookexternalhit`이면 false다.
    - 제출 전, `countingEndsAt` 이후, `stageCounts=false`(HALTED·REFUNDED·SETTLED)는 false다(Review Focus 1).
  - `fingerprintOf`
    - 같은 입력이면 같은 값, 날이 다르면 다른 값이다.
    - 결과 문자열에 ip가 들어 있지 않다.
  - 컨트롤러 e2e
    - 같은 IP·UA로 같은 날 3번 누르면 1번만 센다.
    - 다음 날(`FakeClock`)에 누르면 1번 더 센다.
    - 로봇 UA는 302를 받고 세지 않는다.
    - 알 수 없는 code는 200 안내를 받고 클릭 표가 그대로다(Review Focus 5).
  - 발급
    - FUNDED가 된 BLOG + 클릭 수당 협업에는 링크가 하나 생긴다.
    - 고정 현금만 있는 블로그 협업과 쇼츠에는 생기지 않는다.
    - 행선지 두 갈래를 시험한다.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현한다. 로그에는 code 앞 4자와 협업 id만 남긴다.
- [ ] **Step 4:** `yarn test` PASS, `yarn test:e2e tracking-links` PASS.
- [ ] **Step 5: 커밋** `feat: 블로그 추적 링크 발급·리다이렉트·클릭 세기`

### Task 8: 클릭 매일 집계·정산 연결과 단위가 드러나는 응답

**Files:**
- Modify: `settlements.service.ts`(Task 5가 남긴 블로그 CLICK 분기)
- Modify: `anomaly` 호출부(클릭이면 클릭 문턱)
- Modify: `api/src/core/notifications/notification-catalog.ts:247-277`(`params.unit === 'CLICK'`이면 "클릭 수 집계가 끝났어요")
  - 보내는 곳 `settlement-finish.service.ts:111-123`, `view-report.service.ts:228-241`에 `unit`을 싣는다.
- Modify: `api/src/collab/bids/bids.repository.ts:271-297`(terms를 select하고 BLOG를 뺀다)
- Modify: 응답 DTO에 `countUnit`을 싣는다.
  - 오퍼 조건 모델
  - 협업 모델(크리에이터 응답에 `trackingUrl: string | null`, 사장님 응답에 `trackingLinkFound: boolean | null`)
  - `store-result.service.ts`
  - 조회 자료(view report) 모델
  - `wallet-entries.ts`
- Run: `yarn openapi:export`
- Test: 각 스펙, e2e 블로그 클릭 정산

**Interfaces:**
- Consumes: `TrackingLinksService.cumulativeClicks`·`urlFor`(Task 7), `countUnitOf`(Task 1)
- Produces:
  - openapi의 `countUnit: 'VIEW' | 'CLICK'`(위 응답 모델 전부)
  - `CollaborationModel.trackingUrl`, `CollaborationModel.trackingLinkFound`

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - 블로그 협업에서 매일 스냅샷 `views`는 그날까지의 누적 클릭이다. `metrics.clicks`도 같다. 캡처 요청은 나가지 않는다.
  - e2e
    - 오퍼(BLOG, 200원/클릭, 상한 60000) → 결제 → 제출 → `/t/{code}`를 서로 다른 UA로 7번, 같은 UA로 2번 더, 로봇 1번 누른다.
    - 7일 뒤 정산 `viewPay = 7 × 200 = 1400`.
  - 알림 render(`{unit: 'CLICK'}`)는 "클릭 수 집계가 끝났어요. 자료를 확인해 주세요."
  - 입찰 예상 조회수 평균에 블로그 정산이 들어가지 않는다.
  - 응답의 `countUnit`이 블로그는 CLICK, 쇼츠는 VIEW다.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** `yarn test` PASS, `yarn test:e2e` 해당 파일 PASS, `yarn openapi:export` 성공.
- [ ] **Step 5: 커밋** `feat: 블로그 클릭 집계를 정산에 연결하고 응답에 세는 단위 추가`

### Task 9: 30일 정리 작업과 관리자 웹

**Files:**
- Create: `api/src/money/settlements/retention-purge.service.ts`, 스펙
- Modify: `core/jobs/job-names.ts`, 정산 모듈의 `onModuleInit`·`onApplicationBootstrap`(예: `sns-metrics.module.ts:55-86`, 새벽 5시 KST)
- Modify: `admin/ops/commands/command-specs.ts`, `ops.runner.ts`, `ops.service.ts`(`unbind-channel`)
- Modify: `admin/admin/admin-roles.ts`(OPERATOR 목록)
- Modify: `admin/ops/ops-format.ts`·`ops.repository.ts`(`show`에 단위, 묶인 채널, 추적 링크·누적 클릭·링크 찾음 표시)
- Modify: `docs/launch/admin-web.md`(1.6 명령 표에 `unbind-channel`, `resume-settlement`·`resolve-dispute`의 `--views`는 블로그에서 클릭 수)
- Test: 스펙, `ops.service.spec.ts`

**Interfaces:**
- Consumes:
  - `CreatorsService.unbindChannel`(Task 4)
  - `TrackingLinksService.purgeClicksBefore`(Task 7)
- Produces:
  - `RetentionPurgeService.run(now: Date): Promise<{ youtubeCleared: number; clicksDeleted: number }>`
    - 대상은 `settlements.status = 'CONFIRMED'`이고 `confirmedAt <= now - 30일`인 협업이다.
    - YOUTUBE 협업은 `view_snapshots.views`·`metrics`와 `settlements.final_views`를 null로 만든다.
    - BLOG 협업은 `tracking_clicks` 행을 지운다.
    - 이미 비운 행은 건너뛴다.
  - 명령 `unbind-channel --creator <uuid> --platform YOUTUBE --reason <text>`. 감사 기록을 남기고, 돈 명령이 아니라 TOTP 확인 단계가 없다.

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - 확정 뒤 31일 지난 쇼츠는 비운다. 29일이면 남긴다.
  - UNCONFIRMED·DISPUTED는 날짜와 상관없이 남긴다(Review Focus 4).
  - 지급액·환급액은 그대로다.
  - 블로그 클릭 행은 지우고 스냅샷 누적값은 남긴다.
  - `unbind-channel`: 묶인 채널을 풀고 감사 기록을 남긴다. VIEWER 역할은 거부한다.
  - `show` 출력에 "세는 단위: 클릭"과 추적 링크 줄이 나온다.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현한다. 비워진 값의 응답 문구 "보관 기간이 지나 숫자를 지웠어요"는 서버가 `viewsPurged: true`로 알리고, 앱이 그린다(Task 10).
- [ ] **Step 4:** `yarn test` PASS.
- [ ] **Step 5: 커밋** `feat: 유튜브 수치·클릭 기록 30일 정리와 채널 묶기 해제 명령`

### Task 10: 앱 — 단위 문구, 블로그 클릭 수당 입력, 추적 링크 카드

**Files:**
- Run: 루트 `scripts/gen-api.sh`(Task 8·9의 openapi 반영)
- Modify(도메인 모델에 `CountUnit countUnit`):
  - `offer_terms/domain/offer_terms.dart`(`viewPayAllowed`를 모든 형식에 true로. 블로그도 허용)
  - `collaboration/domain/collaboration.dart`(+ `trackingUrl`, `trackingLinkFound`)
  - `store_result/domain/store_result.dart`, `view_report/domain/view_report.dart`
  - 각 data 변환 함수(`offerTermsFromWire`, `_fromModel`들)
- Modify(문구):
  - `offer_terms_text.dart`(`rateLabel`·`rewardHeadline`·`rewardSummary`에 단위 인자)
  - `view_report_text.dart`, `store_result_text.dart`, `collaboration_text.dart:15,122`
  - `received_offers_text.dart:31`, `store_home_text.dart:58`, `counter_proposal_text.dart:19`, `wallet_text.dart:46`
  - 페이지 안 라벨: `review_send_page.dart:62`, `view_report_page.dart:47`, `collaboration_page.dart:39,53`, `store_payment_page.dart:38,64-65`, `store_collaboration_page.dart:41,59`
- Modify:
  - `server_config`(`RewardLimits.clickRate`)
  - `reward_budget_page.dart`(블로그면 `_pickRate`가 `clickRate` 범위, `blogNote` 제거)
  - `reward_preset_step.dart`, `proposal_draft_view_model.dart:120,143`
- Create: `collaboration/presentation/widgets/tracking_link_card.dart`(`collaboration_page.dart`의 `_HeldBox`와 `reportStatus` 사이에 둔다. 복사는 `blog_verify_page.dart:62-70`의 방식)
- Test: `app/test/features/{offer_terms,collaboration,store_result,view_report}/` 해당 시험

**Interfaces:**
- Consumes: openapi `countUnit`, `trackingUrl`, `trackingLinkFound`, `viewsPurged`, `reward.clickRate`
- Produces: `enum CountUnit { view, click }`(`core/` 아래 또는 `offer_terms/domain`. 여러 기능이 쓰므로 `lib/core/`에 둔다)

문구(설계 6장 그대로):
- 클릭 단가: "클릭 1회당 {N}원"
- 수당 이름: "클릭 수당"
- 횟수: "{n}회 클릭"
- 집계 문구: "7일간 클릭 수 집계 후 지급"
- 추적 링크 카드
  - 제목 "추적 링크"
  - 버튼 "복사"
  - 안내 "블로그 글 본문에 이 링크를 넣어 주세요. 독자가 누르면 가게 지도로 가고, 누른 횟수만큼 수당이 쌓여요."
- 사장님 표시: "글에서 추적 링크를 찾지 못했어요"
- 비워진 값: "보관 기간이 지나 숫자를 지웠어요"

- [ ] **Step 1: 실패하는 시험을 쓴다.**
  - `rateLabel(200, CountUnit.click)`은 '클릭 1회당 200원', `rateLabel(2000, CountUnit.view)`는 '1,000회당 2,000원'.
  - 블로그 오퍼 만들기에서 클릭 수당 카드가 보이고 단가 범위가 50~1,000이다.
  - 크리에이터 협업 화면(블로그 + trackingUrl)에 추적 링크 카드와 복사 버튼이 있다.
  - 사장님 결과 화면(click)에 'N회 클릭'이 보인다.
- [ ] **Step 2:** `cd app && flutter test test/features/offer_terms test/features/collaboration test/features/store_result test/features/view_report` → FAIL.
- [ ] **Step 3:** 구현한다. 색과 모양은 `core/theme` 토큰만 쓴다.
- [ ] **Step 4:** `flutter analyze`(새 경고 없음), `flutter test` 전체 PASS.
- [ ] **Step 5: 시뮬레이터 확인.** iPhone 15 Pro(EA28D105)에서 다섯 화면을 띄워 스크린샷을 `.superpowers/sdd/2026-12-15-sns-metrics-auto-shorts-blog/screens/`에 남긴다.
  - 블로그 오퍼 만들기
  - 크리에이터 추적 링크 카드
  - 블로그 제출 오류
  - 사장님 결과의 클릭 문구
  - 쇼츠 결과
  - 시드 데이터는 `seed:dev`를 쓰고 전화번호는 010-0000-XXXX만 쓴다.
- [ ] **Step 6: 커밋** `feat: 앱에 블로그 클릭 수당 입력·추적 링크 카드·세는 단위 문구`

### Task 11: 약관·개인정보 제안과 소유자 준비 목록

**Files:**
- Create: `.superpowers/sdd/2026-12-15-sns-metrics-auto-shorts-blog/legal-proposal.md`
  - 제8조 새 문장: 쇼츠는 YouTube API의 공개 조회수, 블로그는 추적 링크 클릭(같은 기기 하루 1회, 로봇 제외), 처음 제출한 유튜브 채널을 묶는다.
  - 제10조 2항에 "클릭을 사거나 자동 프로그램으로 부풀리는 일"
  - 개인정보처리방침 문장(IP·브라우저 정보는 부정 클릭 방지에만 쓰고 원문은 저장하지 않으며, 하루 단위 지문만 30일 보관)
  - 약관 초안 파일 자체는 고치지 않는다.
- Modify: `docs/launch/`의 소유자 준비 목록(있는 문서에 줄을 더한다. 없으면 legal-proposal.md 끝에 둔다)
  - 구글 클라우드 YouTube Data API v3 키(교수님 계정, API 제한)
  - `TRACKING_FINGERPRINT_KEY` 생성
  - 블로그 클릭 단가·쇼츠 단가 결정

- [ ] **Step 1:** 문서를 쓴다.
- [ ] **Step 2: 커밋** `docs: 쇼츠·블로그 클릭 수당 약관·개인정보 문장 제안과 소유자 준비 목록`

### 마지막: 전체 확인

- [ ] `cd api && yarn build && yarn test`, `cora_test` 확인 뒤 `yarn test:e2e && yarn test:db`, `cd app && flutter analyze && flutter test`. 출력을 progress에 남긴다.
- [ ] 전체 변경을 새 검토 에이전트 1명이 한 번 더 읽는다.
- [ ] push는 소유자에게 확인받고 한 번만 한다.
