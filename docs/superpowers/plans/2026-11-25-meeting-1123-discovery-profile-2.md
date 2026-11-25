# 11/23 회의 반영 (나) 탐색·프로필 2 — 블로그 RSS 사진 후보(R4-2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] **Step N**`) syntax for tracking.

**Goal:** 크리에이터가 자기 네이버 블로그를 본인 확인(소개글의 확인 코드를 RSS로 검사)한 뒤, 블로그 RSS의 최근 글 20개와 글 속 사진을 후보로 보고, 고른 사진만 우리 저장소로 복사해 대표 게시물로 저장한다. 크롤링 없음, 고르기 전 저장 없음.

**Architecture:** 서버는 바깥 호출 안전 래퍼 `safeGet`(`node:https` + 연결 시점 공용 IP 검사, 리다이렉트 없음, 크기·시간 한도), 새 패키지 없는 최소 RSS 파서, `BlogFeedPort` + `NaverBlogRssAdapter` + `FakeBlogFeedAdapter`(`BLOG_FEED_ADAPTER`), 새 모듈 `blog-import`(본인 확인·후보 목록·import), 마이그레이션 하나(확인 열 둘, 출처 `NAVER_BLOG`, `source_url`). 앱은 본인 확인 화면, 가져오기(글 단위 사진 격자) 화면, 대표 게시물 화면의 진입 한 줄과 표지.

**Tech Stack:** 앞 계획들과 같다. **새 패키지 없음**(XML 파서·`undici` 들이지 않음 — 설계 Ruling 25·26).

**Spec:** `docs/superpowers/specs/2026-11-25-meeting-1123-discovery-profile-design.md` **5-2장(R4-2)**, Ruling 20~27 · 근거 `2026-11-23-sns-metrics-tracking-design.md` 2.4 · 보안: Vince_Wiki `wiki/patterns/security-baseline.md`(외부 호출·업로드 — 서버 작업 전에 읽는다)

**선행 조건·순서:** **계획 1(`2026-11-25-meeting-1123-discovery-profile.md`) 12개 작업이 모두 `main`에 있다**(특히 T1 `naver_blog_id`·`normalizeBlogId`, T3 한도 3, T7 대표 게시물 화면, T8 `InAppBrowser`). 그리고 (가) 협업 규칙 C1의 `api/src/config/env.ts`·`assert-no-fakes.spec.ts` 변경이 커밋된 뒤. 이 계획은 계획 1 다음 **별도 세션 하나**에서 실행한다.

**실행 방식:** 계획 1과 같다 — 기본 직렬, `prisma migrate dev` 금지, 마이그레이션 SQL은 손으로, 적용은 조율 세션 순서의 `prisma migrate deploy`만.

**구현 에이전트:** 코드를 쓰는 하위 에이전트는 **Sonnet 5.5, effort high**. 작업마다 구현 하나 + 검토 하나. 주 에이전트는 조율만 한다. 서버 Task 1·2·4의 검토는 보안 관점(SSRF·크기·형식)을 따로 본다.

## 소유자 준비·승인이 필요한 단계

| 단계 | 무엇 | 없으면 |
|---|---|---|
| 시작 전 | 설계 10장 소유자 질문 5(본인 확인 방식)·6(사진 복사 허용). **2026-11-25 소유자 확정: 추천대로** — (가) 블로그 소개글의 `CORA-` 확인 코드, 고른 사진만 우리 저장소에 복사, 새 패키지 없음(최소 파서) | 확정됨. 실제 RSS 호출(Task 7 Step 1)은 별도 승인 |
| 언제든 | **새 패키지(`fast-xml-parser`, `undici` 등)는 소유자 승인 전에는 추가하지 않는다**(설계 소유자 질문 7). 최소 파서가 실제 RSS에서 깨지면 멈추고 묻는다 | 최소 파서·`node:https`로만 |
| Task 3 Step 4 | DB 쓰기(`migrate deploy`, `test:db`)는 조율 세션 허락 뒤 | 계획 1과 같음(SQL·generate·DB 없는 시험까지) |
| Task 4·6 | e2e·시뮬레이터용 서버(개발 DB) | 계획 1과 같음 |
| **Task 7 Step 1** | **외부 호출을 처음 켜는 단계: 개발 서버에서 `BLOG_FEED_ADAPTER=real`로 실제 `rss.blog.naver.com`을 부르는 것.** 소유자가 고른 공개 블로그 아이디(본인 것)로만 | 하지 않는다. 가짜 어댑터로 끝내고 보고에 "실제 RSS 확인 못 함 — 허용 호스트·채널 설명·리다이렉트 `[확인 필요]` 남음" |

## DB·마이그레이션 영향

- 마이그레이션 **하나**: `api/prisma/migrations/<타임스탬프>_blog_rss_import/migration.sql`(타임스탬프는 계획 1의 `_creator_profile_region_bio_blog`보다 뒤)
  - `ALTER TABLE "creator_profiles" ADD COLUMN "naver_blog_verify_code" TEXT, ADD COLUMN "naver_blog_verified_at" TIMESTAMPTZ(3);`
  - `ALTER TYPE "featured_post_source" ADD VALUE 'NAVER_BLOG';`
  - `ALTER TABLE "featured_posts" ADD COLUMN "source_url" TEXT;`
- additive. 새 테이블 없음 → RLS 변경 없음. 직접 SQL에 `public.` 쓰지 않음. 기존 행은 모두 null.
- `ALTER TYPE … ADD VALUE`는 같은 트랜잭션 안에서 새 값을 쓸 수 없다. 이 마이그레이션은 새 값을 쓰지 않으므로 문제없다 [추정: Postgres 12+ 규칙].
- **`cora_test` 독점이 필요한 단계:** Task 3 Step 4(`test:db`), Task 4 Step 4(`test:e2e`), Task 7 Step 3(전체).

## 겹치는 파일·인터페이스

| 파일·인터페이스 | 다른 계획 | 다루는 법 |
|---|---|---|
| `api/src/config/env.ts`(`BLOG_FEED_ADAPTER`, `DEV_DEFAULT_ADAPTER_KEYS`), `api/src/integrations/integrations.module.ts`, `assert-no-fakes.spec.ts`, `api/.env.example` | (가) 협업 규칙 C1(지금 `env.ts`·`assert-no-fakes.spec.ts`·`.env.example`을 고치는 중) | **(가) 커밋 뒤에 시작**. 시작 전 `git status`로 이 파일들에 남의 미커밋 변경이 없는지 본다. 있으면 멈추고 조율 세션에 알린다. `.env.example`은 키 이름만 더한다(`api/.env`는 읽지 않는다) |
| `api/src/creators/{featured-post-rules,featured-posts.service,creators.service}.ts`, `dto/featured-post*.ts` | 계획 1 T1·T3, 7번 포트폴리오 | 계획 1 위에 얹는다. `upsert`에 "아이디가 바뀌면 확인 지움" 한 줄 |
| `app/lib/features/featured_posts/**`(`featured_posts_page`, `featured_posts_text`, `post_row`, 줄 시트) | 계획 1 T7, 7번 | 계획 1 T7 위에 얹는다. 기존 문구·자리는 그대로, 줄 하나·표지 하나 추가 |
| `app/lib/core/browser/in_app_browser.dart` | 계획 1 T8 | 호출만 한다 |
| `api/src/ops/ops.service.ts`(`clearCreatorText --field blog`) | 계획 1 T4, (다) | `blog`를 지울 때 확인 열 둘도 null. 같은 메서드 한 줄 |
| 생성 클라이언트 `app/packages/cora_api/**` | (가)·(다) | 한 세션씩. Task 4 뒤 Task 5 앞에 생성 |
| `api/prisma/schema.prisma`, `migrations/` | (가)·(다) | 계획 1과 같은 규칙 |

## Global Constraints

계획 1의 Global Constraints가 모두 적용된다. 더해지는 것:

- **바깥 호출은 `safeGet` 한 곳으로만.** 다른 파일에서 `fetch`·`https.get`으로 네이버를 부르지 않는다. 주소는 서버가 만든다(사용자 입력은 블로그 아이디뿐).
- 블로그 아이디·주소·RSS 본문을 로그에 남기지 않는다(분류와 길이만).
- 고르기 전에는 DB·저장소에 아무것도 쓰지 않는다(본인 확인 코드 발급·확인 시각만 예외).
- 화면 확인: iPhone 15 Pro 시뮬레이터(A45ED678-1E3E-44DB-A804-C7D5EEE74127) 한 대로만 라이트·다크·글자 1.3배. 스크린샷은 `.superpowers/sdd/2026-11-25-meeting-1123-discovery-profile-2/shots/task<N>/`. 진행 기록 `.superpowers/sdd/2026-11-25-meeting-1123-discovery-profile-2/progress.md`.
- 커밋은 경로 지정(`git commit <경로들> -m …`) 또는 내 파일만 `git add <경로>` 뒤 바로 커밋. `-A`·`commit -a` 금지.

## Review Focus

1. **SSRF**: 사용자 값은 아이디(형식 검사)뿐, RSS 호스트 고정, 사진 호스트 허용 목록 정확히 일치, 리다이렉트 안 따름, 연결 시점 사설·루프백·링크로컬·CGNAT·메타데이터 IP 차단(IPv6·`::ffff:` 포함). (T1, T2)
2. **크기·시간**: RSS 1MB, 사진 5MB를 읽은 바이트로 셈, 시간 초과, DOCTYPE·ENTITY 거부. (T1, T2)
3. **형식**: 사진은 매직 넘버로 JPEG·PNG만. `Content-Type`을 믿지 않음. (T2, T4)
4. **본인 확인 전 차단**: 목록·import 모두 확인된 아이디만. 아이디 바뀌면 확인 풀림. import는 서버가 읽은 RSS에 있는 글·사진만. (T3, T4)
5. **속도 제한·예산**: 사람당 RSS 10분 5번·import 10분 3번, 전체 하루 2,000번, 429. (T4)
6. **Fake 선택 거부**: 운영에서 `BLOG_FEED_ADAPTER=fake`면 서버가 시작을 거부. (T2)
7. **저장 전 무저장**: 목록 API는 DB·저장소에 쓰지 않는다. (T4)
8. 글자 1.3배·다크·긴 글 제목·사진 없는 글·사진 30장 이상 → 넘침 없음. (T5, T6)

---

## 파일 구조

| 곳 | 새 파일 / 바뀌는 파일 | 책임 |
|---|---|---|
| 서버 `api/src/integrations/blog-feed/` | `safe-get.ts`, `public-address.ts`, `naver-rss-parser.ts`, `naver-hosts.ts`, `image-sniff.ts`, `blog-feed.port.ts`, `naver-blog-rss.adapter.ts`, `fake-blog-feed.adapter.ts` | 바깥 호출·파싱·어댑터 |
| 서버 `api/src/config/env.ts`, `integrations/integrations.module.ts`, `api/.env.example` | `BLOG_FEED_ADAPTER` | 어댑터 고르기 |
| 서버 `api/prisma/` | `schema.prisma`, `migrations/<ts>_blog_rss_import/migration.sql` | 열·enum |
| 서버 `api/src/blog-import/`(새 모듈) | `blog-import.{module,controller,service,repository}.ts`, `blog-verify-code.ts`, `blog-import-limits.ts`, `dto/*` | 확인·목록·import |
| 서버 `api/src/creators/` | `featured-post-rules.ts`(`NAVER_BLOG`), `featured-posts.service.ts`, `creators.service.ts`(`upsert`), `dto/featured-post*.ts` | 저장 규칙 |
| 서버 `api/src/ops/ops.service.ts` | `clearCreatorText`의 `blog` | 확인 열도 지움 |
| 앱 `features/blog_import/`(새) | `data/api_blog_import_repository.dart`, `domain/{blog_post_candidate,blog_import_repository,naver_image_hosts}.dart`, `presentation/{pages/{blog_verify_page,blog_pick_page},viewmodels/{blog_verify_view_model,blog_pick_view_model},blog_import_text}.dart` | 확인·고르기 |
| 앱 `features/featured_posts/` | `featured_posts_text.dart`, `pages/featured_posts_page.dart`, `widgets/post_row.dart`, 줄 시트, `domain/featured_post.dart`(`FeaturedPostSource.naverBlog`) | 진입·표지 |
| 앱 `core/navigation/` | `/creator/blog/verify`, `/creator/blog/pick` | 경로 |

---

### Task 1: 서버 — 안전한 바깥 GET(`safeGet`)과 공용 IP 검사

**Files:**
- Create: `api/src/integrations/blog-feed/{public-address,safe-get}.ts`
- Test: `api/src/integrations/blog-feed/{public-address,safe-get}.spec.ts`

**Interfaces:**
- `isPublicAddress(ip: string): boolean` — IPv4 `0/8`, `10/8`, `100.64/10`, `127/8`, `169.254/16`(메타데이터 포함), `172.16/12`, `192.0.0/24`, `192.168/16`, `198.18/15`, `224/4` 이상 거부. IPv6 `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8` 거부, `::ffff:a.b.c.d`는 IPv4 규칙. 형식이 틀리면 false.
- `safeGet(url: URL, opts: { allowedHosts: ReadonlySet<string>; maxBytes: number; timeoutMs: number; accept: string }): Promise<{ status: number; contentType: string | null; body: Buffer }>` — `https:`만, `url.hostname`이 `allowedHosts`에 정확히 있을 때만, 포트는 기본(443)만, `node:https.request`에 `lookup`(이름 확인 결과의 모든 주소가 `isPublicAddress`일 때만 넘김)을 넣는다. 3xx는 따르지 않고 `SafeGetError('redirect')`. 본문은 읽은 바이트로 세어 넘으면 끊고 `SafeGetError('too_large')`. 시간 초과 `SafeGetError('timeout')`. 사용자 정보(`user:pass@`)가 있는 주소 거부. 쿠키·Referer 보내지 않음, `User-Agent`는 일반 이름(`Cora/1.0`).
- `SafeGetError(kind: 'host_not_allowed' | 'not_public_ip' | 'redirect' | 'too_large' | 'timeout' | 'network')`, 메시지에 주소를 넣지 않는다.
- 시험에서 `node:https`를 부르지 않도록 `safeGet`은 내부 `requestFn`·`lookupFn` 주입을 받는다(기본값은 `https.request`·`dns.lookup`).

- [ ] **Step 1: 실패하는 시험.** `public-address.spec.ts`: `it('rejects loopback private link-local and cgnat ipv4 addresses')`, `it('rejects the cloud metadata address')`, `it('rejects loopback unique-local and link-local ipv6 addresses')`, `it('applies ipv4 rules to ipv4-mapped ipv6 addresses')`, `it('accepts a public ipv4 and ipv6 address')`, `it('rejects malformed input')`. `safe-get.spec.ts`: `it('refuses a host that is not in the allowed set')`, `it('refuses http and non-default ports')`, `it('refuses urls with credentials')`, `it('refuses to connect when dns resolves to a private address')`, `it('refuses when any resolved address is private')`, `it('does not follow redirects')`, `it('stops reading once the body exceeds the limit even without content-length')`, `it('times out a slow response')`, `it('does not put the url in error messages')`, `it('sends no cookie or referer header')`.
- [ ] **Step 2: 실패를 본다.** `source ~/.nvm/nvm.sh && cd api && nvm use && yarn jest src/integrations/blog-feed` → FAIL.
- [ ] **Step 3: 구현.** 새 패키지 없음(`node:https`, `node:dns`, `node:net`의 `isIP`).
- [ ] **Step 4: 통과.** `yarn jest src/integrations/blog-feed && yarn lint && yarn tsc --noEmit`.
- [ ] **Step 5: 검토(보안) → 커밋.** `git commit api/src/integrations/blog-feed -m "feat: 블로그 RSS용 안전한 바깥 GET과 공용 IP 검사를 더함"`

**완료 기준:** jest·lint·tsc 통과 출력, 보안 검토 통과(Review Focus 1·2).

---

### Task 2: 서버 — RSS 최소 파서, 사진 검사, `BlogFeedPort`와 두 어댑터, `BLOG_FEED_ADAPTER`

**Files:**
- Create: `api/src/integrations/blog-feed/{naver-rss-parser,naver-hosts,image-sniff,blog-feed.port,naver-blog-rss.adapter,fake-blog-feed.adapter}.ts`
- Modify: `api/src/config/env.ts`(`BLOG_FEED_ADAPTER!: 'fake' | 'real'`, `DEV_DEFAULT_ADAPTER_KEYS`), `api/src/integrations/integrations.module.ts`(고르기, 잘못된 값이면 시작 거부 — `PLACE_SEARCH_ADAPTER`와 같은 모양), `api/.env.example`(키 이름과 주석만)
- Test: 각 `*.spec.ts`, `api/src/integrations/assert-no-fakes.spec.ts`(한 경우 추가), `api/src/config/env.spec.ts`(필요 시)

**Interfaces:**
- `parseNaverRss(xml: string, limit = 20): { channelDescription: string; items: { title: string; link: string; pubDate: string | null; descriptionHtml: string }[] }` — `<!DOCTYPE`·`<!ENTITY`가 있으면 `BlogFeedError('invalid')`. CDATA, `&amp; &lt; &gt; &quot; &apos;`와 숫자 엔티티만 푼다. `<item>` 20개에서 멈춘다. 루트가 `rss`/`channel`이 아니면 `invalid`.
- `extractImageUrls(html: string, max = 10): string[]` — `<img`의 `src`·`data-lazy-src`만, 엔티티 풀기, `https`·허용 호스트만, 중복 제거.
- `NAVER_BLOG_IMAGE_HOSTS: ReadonlySet<string>`(설계 5-2.5 목록, 확정은 Task 7), `NAVER_RSS_HOST = 'rss.blog.naver.com'`.
- `sniffImage(bytes: Buffer): 'image/jpeg' | 'image/png' | null` — `FF D8 FF`, `89 50 4E 47 0D 0A 1A 0A`만.
- 포트(설계 5-2.7): `readFeed(blogId)`, `fetchImage(url)`. `NaverBlogRssAdapter`는 `blogId`를 다시 `^[a-z0-9_-]{4,20}$`로 검사(포트 단에서도), 주소 `https://rss.blog.naver.com/${blogId}.xml`, `safeGet`(RSS 1MB·5초, 사진 5MB·10초), 404 → `not_found`, 그 밖 비정상 → `unavailable`, 하루 예산 2,000(장소 검색 어댑터와 같은 `Clock`·한국 날짜 카운터, 넘으면 `AppError('RATE_LIMITED', …)`). `link`는 `https://blog.naver.com/{blogId}/{숫자}` 또는 `m.` 형식만 남기고 나머지 항목은 버린다(남의 블로그 글 주소가 섞여 들어오지 않게).
- `FakeBlogFeedAdapter`: 아이디별 고정 글 3개(사진 0·2·4장, 허용 호스트 주소), `fetchImage`는 코드 안 작은 PNG 바이트. 시험용 `setChannelDescription(blogId, text)`.

- [ ] **Step 1: 실패하는 시험.** 파서: `it('reads the channel description and up to twenty items')`, `it('unwraps cdata and decodes basic and numeric entities')`, `it('rejects a document with a doctype or entity declaration')`, `it('rejects a document that is not rss')`. 사진 주소: `it('extracts img src and data-lazy-src from naver hosts only')`, `it('drops http and lookalike hosts such as pstatic.net.evil.example')`, `it('caps images per post at ten')`. 형식: `it('recognizes jpeg and png by magic bytes and rejects gif and webp')`. 어댑터(`safeGet` 가짜 주입): `it('builds the rss url from the blog id only')`, `it('rejects an invalid blog id before calling out')`, `it('maps 404 to not found and other failures to unavailable')`, `it('drops items whose link is not a post of the same blog')`, `it('rejects an image whose bytes are not jpeg or png')`, `it('stops after the daily budget')`, `it('does not log the blog id or body')`. 고르기: `it('refuses to start in production when BLOG_FEED_ADAPTER is fake')`, `it('defaults BLOG_FEED_ADAPTER to fake in development')`, `it('refuses an unknown BLOG_FEED_ADAPTER value')`.
- [ ] **Step 2: 실패를 본다.** `yarn jest src/integrations src/config` → FAIL.
- [ ] **Step 3: 구현.** 새 패키지 없음. 파서가 다루지 못하는 모양이 생기면 패키지를 들이지 말고 멈춘다(소유자 질문 7).
- [ ] **Step 4: 통과.** `yarn jest src/integrations src/config && yarn lint && yarn tsc --noEmit`.
- [ ] **Step 5: 검토(보안) → 커밋.** `git commit api/src/integrations api/src/config/env.ts api/.env.example -m "feat: 네이버 블로그 RSS 포트와 실제·가짜 어댑터를 더하고 운영에서 가짜를 막음"`(`env.spec.ts`를 고쳤으면 경로에 더함)

**완료 기준:** 통과 출력, 보안 검토 통과(Review Focus 1·2·3·6). `assertNoFakesInProduction`이 새 키를 잡는 시험 출력.

---

### Task 3: 서버 — 마이그레이션, 대표 게시물 출처 `NAVER_BLOG`, 블로그 본인 확인 API

**Files:**
- Modify: `api/prisma/schema.prisma`(`CreatorProfile.naverBlogVerifyCode`·`naverBlogVerifiedAt`, `FeaturedPostSource.NAVER_BLOG`, `FeaturedPost.sourceUrl`), `api/src/creators/{featured-post-rules,featured-posts.service,featured-posts.repository,creators.service,creators.repository}.ts`, `dto/featured-post*.ts`, `api/src/ops/ops.service.ts`(`blog` 지울 때 확인 열도), `api/src/app.module.ts`(새 모듈)
- Create: `api/prisma/migrations/<ts>_blog_rss_import/migration.sql`, `api/src/blog-import/{blog-import.module,blog-import.controller,blog-import.service,blog-import.repository,blog-verify-code}.ts`, `dto/{blog-verification.model}.ts`
- Test: `featured-post-rules.spec.ts`, `blog-verify-code.spec.ts`, `blog-import.service.spec.ts`(확인 부분), `creators.service.spec.ts`, `ops.runner.spec.ts`, `api/test/db/blog-import.db-spec.ts`(작성, 실행은 허락 뒤)

**Interfaces:**
- `newVerifyCode(randomInt = crypto.randomInt): string` → `CORA-` + 6자(`ABCDEFGHJKMNPQRSTUVWXYZ23456789`).
- `containsVerifyCode(channelDescription: string, code: string): boolean` — 대소문자 무시, 앞뒤가 영숫자가 아닐 때만(다른 글자에 붙은 일부 일치 방지).
- `POST /creators/me/blog/verification` → `BlogVerificationModel { blogId; code; verified: boolean; verifiedAt: string | null }`. 블로그 아이디가 없으면 409 `[제안] 먼저 프로필에서 네이버 블로그 아이디를 적어 주세요.` 이미 코드가 있으면 같은 코드.
- `POST /creators/me/blog/verification/check` → 같은 모델. `BlogFeedPort.readFeed`(캐시 안 씀)로 채널 설명 검사. 찾으면 `naver_blog_verified_at = clock.now()`. 못 찾으면 `verified: false`(200). 포트 오류는 5-2.5 문구로.
- 역할 CREATOR만(그 밖 403). `ParseUUIDPipe` 없음(본인 경로).
- `creators.service.upsert`: `naverBlogId`가 바뀌거나 null이 되면 확인 열 둘을 null.
- `ops clear-creator-text --field blog`: `naver_blog_id`와 확인 열 둘을 null.
- `validateReplacement`(설계 Ruling 24): `NAVER_BLOG`는 사진만, 한 줄 필수, `instagramMediaId` 없음, `sourceUrl` 필수이고 확인된 아이디의 글 주소 형식(`verifiedBlogId` 인자를 서비스가 넘김; 확인되지 않았으면 `NAVER_BLOG` 새 항목 거부. **이미 저장된** `NAVER_BLOG` 행을 순서만 바꿔 다시 보내는 것은 확인이 풀린 뒤에도 허용 — 같은 `mediaPath`의 기존 행이면 통과).
- `FeaturedPostModel`(본인 목록)에 `sourceUrl: string | null`. 남에게 가는 카드·프로필 모델은 그대로.

- [ ] **Step 1: 실패하는 시험.** `it('makes a code of CORA and six unambiguous characters')`, `it('finds the code in a channel description regardless of case')`, `it('does not match the code inside a longer word')`, `it('issues the same code twice')`, `it('refuses to issue a code without a blog id')`, `it('marks the blog verified when the rss description has the code')`, `it('answers not verified without failing when the code is missing')`, `it('clears verification when the blog id changes')`, `it('clears verification when an operator clears the blog')`, `it('returns 403 for store and brand roles')`, `it('accepts a naver blog post with a verified blog url')`, `it('rejects a naver blog post from another blog')`, `it('rejects a new naver blog post when the blog is not verified')`, `it('keeps an already saved naver blog post when reordering after verification is cleared')`, `it('rejects a naver blog video')`. DB: `it('stores NAVER_BLOG source and source_url')`, `it('keeps existing rows valid after the migration')`.
- [ ] **Step 2: 실패를 본다.** `yarn jest src/creators src/blog-import src/ops` → FAIL.
- [ ] **Step 3: 구현.** 마이그레이션 SQL 손으로(`migrate dev` 금지), `yarn prisma generate`, 규칙·서비스·컨트롤러.
- [ ] **Step 4: 통과.** `yarn jest src/creators src/blog-import src/ops src/instagram && yarn lint && yarn tsc --noEmit`. 허락 뒤 `yarn prisma migrate deploy`와 `yarn test:db test/db/blog-import.db-spec.ts`.
- [ ] **Step 5: 검토 → 커밋.** `git commit api/prisma api/src/creators api/src/blog-import api/src/ops/ops.service.ts api/src/app.module.ts api/test/db/blog-import.db-spec.ts <고친 spec 경로> -m "feat: 블로그 본인 확인 코드와 대표 게시물 출처 NAVER_BLOG를 더함"`

**완료 기준:** 통과 출력(DB는 허락 뒤), 검토 통과(Review Focus 4).

---

### Task 4: 서버 — 후보 목록·import API, 캐시와 속도 제한, e2e

**Files:**
- Modify: `api/src/blog-import/{blog-import.controller,blog-import.service}.ts`
- Create: `api/src/blog-import/blog-import-limits.ts`(사용자별 창 카운터·블로그별 10분 캐시, `Clock` 주입), `dto/{blog-post-candidate.model,import-blog-photos.dto}.ts`
- Test: `blog-import.service.spec.ts`, `blog-import-limits.spec.ts`, `api/test/blog-import.e2e-spec.ts`(작성, 실행은 허락 뒤)

**Interfaces:**
- `GET /creators/me/blog/posts` → `BlogPostCandidateModel[] { title; link; publishedAt: string | null; imageUrls: string[] }`(최대 20, 사진 각 최대 10). 확인 안 됨 403 `[제안] 블로그 본인 확인을 먼저 해 주세요.` **DB·저장소에 쓰지 않는다.**
- `POST /creators/me/blog/posts/import` 몸 `ImportBlogPhotosDto { items: { postLink: string; imageUrl: string }[] (1..3, ArrayMaxSize 3), rightsConfirmed: true }`. `rightsConfirmed !== true` → 400. 남은 칸(`3 − 살아 있는 대표 게시물 수`, 숨김 포함)보다 많으면 400(기존 한도 문구 틀). 각 항목이 **서버가 읽은 목록(캐시 또는 새로 읽기)에 실제로 있는** 글·사진일 때만. 사진마다 `fetchImage` → 매직 넘버·5MB → `featured-posts/{userId}/{uuid}.{jpg|png}`로 `storage.upload` → `FeaturedPostDraftModel { source: 'NAVER_BLOG', kind: 'PHOTO', mediaPath, thumbnailPath: null, caption: firstLine(글 제목), instagramMediaId: null, sourceUrl: postLink, photoUrl }`. 사진 하나가 실패하면 그 항목만 `failed`로 돌려주고 나머지는 계속(응답 `{ drafts, failed: { imageUrl }[] }`).
- 제한(설계 5-2.5): 사용자당 RSS 읽기(목록·확인 합) 10분 5번, import 10분 3번 → 429 `[제안] 잠시 뒤에 다시 불러와 주세요.` 블로그별 목록 캐시 10분(확인 `check`는 캐시 안 씀). 메모리·서버 한 대 기준(주석에 한계).

- [ ] **Step 1: 실패하는 시험.** `it('lists twenty posts with images for a verified blog')`, `it('returns 403 for an unverified blog')`, `it('writes nothing to the database or storage when listing')`, `it('serves the same blog from cache within ten minutes')`, `it('reads again after the cache expires')`, `it('limits rss reads to five per user in ten minutes')`, `it('limits imports to three per user in ten minutes')`, `it('rejects import without rights confirmation')`, `it('rejects an image url that was not in the feed')`, `it('rejects a post link from another blog')`, `it('rejects more photos than the remaining featured slots')`, `it('copies only the picked photos under the creator featured-posts path')`, `it('returns drafts with NAVER_BLOG source and the post title as caption')`, `it('reports a failed photo and still imports the others')`, `it('rejects a gif disguised as image/jpeg')`. e2e: `it('verifies lists imports and saves a blog photo as a featured post with the fake adapter')`, `it('rejects listing for another creator blog id that is not verified')`.
- [ ] **Step 2: 실패를 본다.** `yarn jest src/blog-import` → FAIL.
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과.** `yarn jest src/blog-import src/creators && yarn lint && yarn tsc --noEmit`. 허락 뒤 `yarn test:e2e test/blog-import.e2e-spec.ts`. 그 뒤 `./scripts/gen-api.sh`(한 세션씩 규칙).
- [ ] **Step 5: 검토(보안) → 커밋.** 서버: `git commit api/src/blog-import api/test/blog-import.e2e-spec.ts -m "feat: 블로그 RSS 사진 후보 목록과 고른 사진만 복사하는 가져오기 API를 더함"`. 생성물은 따로: `git commit app/packages/cora_api api/openapi -m "chore: 블로그 가져오기 API로 생성 클라이언트를 다시 만듦"`(`api/openapi`가 없으면 빼고).

**완료 기준:** 통과 출력(e2e는 허락 뒤), 보안 검토 통과(Review Focus 3·4·5·7).

---

### Task 5: 앱 — 블로그 본인 확인 화면과 대표 게시물 화면의 진입·표지

**Files:**
- Create: `app/lib/features/blog_import/{data/api_blog_import_repository.dart,domain/{blog_import_repository,blog_verification}.dart,presentation/{pages/blog_verify_page.dart,viewmodels/blog_verify_view_model.dart,blog_import_text.dart}}`
- Modify: `app/lib/features/featured_posts/{domain/featured_post.dart(FeaturedPostSource.naverBlog),presentation/featured_posts_text.dart,presentation/pages/featured_posts_page.dart,presentation/widgets/post_row.dart}`, 줄 시트(교체 줄), `app/lib/core/navigation/{app_routes,app_router}.dart`(`/creator/blog/verify`)
- Test: `app/test/features/blog_import/…`, `app/test/features/featured_posts/…`

**Interfaces:**
- 문구는 설계 5-2.8 `[제안]` 그대로, `blog_import_text.dart`에 `// [제안] 캔버스 밖(2026-11-25 설계 5-2)` 주석으로 묶는다. 대표 게시물 쪽 새 문구 셋(`블로그에서 고르기`, `블로그에서 골라 교체`, 표지 `블로그`)도 같은 주석.
- `BlogVerifyViewModel`(`AsyncNotifier`): 열 때 `startBlogVerification`(코드 받기), `check()`, 상태 `verified`/`notFound`/오류. 복사는 `Clipboard.setData`.
- `블로그 열기`는 계획 1 `inAppBrowserProvider`로 `https://m.blog.naver.com/{아이디}`.
- 대표 게시물 화면: 세 번째 줄 `블로그에서 고르기` → 아이디 없음이면 안내와 `프로필 고치기` / 확인 안 됨이면 `/creator/blog/verify` / 확인됨이면 `/creator/blog/pick`(Task 6). 확인 상태는 확인 API의 `verified`로 판단(본인 프로필 모델에 따로 넣지 않음).

- [ ] **Step 1: 실패하는 시험.** `it('shows the code and copies it')`, `it('opens my blog in the in-app browser')`, `it('moves to the pick screen once verified')`, `it('shows the not found hint when the code is missing')`, `it('shows the rss error text when naver fails')`, `it('reads the code as one label for screen readers')`, `it('lays out without overflow at text scale 1.3 in light and dark')`. 대표 게시물: `it('shows the blog pick row under the existing two')`, `it('asks for a blog id when none is set')`, `it('opens verification for an unverified blog')`, `it('shows the blog badge on a naver blog post')`, `it('keeps the existing texts unchanged')`.
- [ ] **Step 2~3: 실패 → 구현.** `cd app && flutter test test/features/blog_import test/features/featured_posts`
- [ ] **Step 4: 통과.** `flutter analyze && flutter test`.
- [ ] **Step 5: 시뮬레이터.** iPhone 15 Pro(A45ED678) 한 대, 가짜 어댑터 서버. 대표 게시물 → `블로그에서 고르기` → 확인 화면(코드 복사, 블로그 열기 앱 안, 확인 실패·성공) — 라이트·다크·1.3배. `shots/task5/`. 서버가 없으면 위젯 시험 렌더로 대신하고 "시뮬레이터 못 봄".
- [ ] **Step 6: 검토 → 커밋.** `git commit app/lib/features/blog_import app/lib/features/featured_posts app/lib/core/navigation app/test/features/blog_import app/test/features/featured_posts -m "feat: 블로그 본인 확인 화면과 대표 게시물의 블로그에서 고르기 진입을 더함"`

**완료 기준:** 통과 출력, 스크린샷(또는 못 본 이유), 검토 통과.

---

### Task 6: 앱 — 블로그에서 가져오기(글 단위 사진 격자 고르기 → 초안 → 저장)

**Files:**
- Create: `app/lib/features/blog_import/{domain/{blog_post_candidate,naver_image_hosts}.dart,presentation/{pages/blog_pick_page.dart,viewmodels/blog_pick_view_model.dart}}`
- Modify: `blog_import_text.dart`, `data/api_blog_import_repository.dart`, `app/lib/core/navigation/{app_routes,app_router}.dart`(`/creator/blog/pick`), 대표 게시물 뷰모델(돌아온 초안을 목록에 더함 — 인스타 고르기가 돌려주는 방식 그대로)
- Test: `app/test/features/blog_import/…`

**Interfaces:**
- `naverImageHosts`(서버 `NAVER_BLOG_IMAGE_HOSTS`와 같은 목록, 주석에 서버 파일 경로) — 미리 보기 주소가 `https`이고 호스트가 정확히 같을 때만 `CoraNetworkPhoto`로 연다. 아니면 회색 칸.
- `BlogPickViewModel`(`AsyncNotifier`): 목록 읽기, 고르기(순서 기록, 남은 칸 = 대표 게시물 화면이 넘긴 값), 권리 체크, `import()` → 초안 목록과 실패 사진을 돌려줌. 429·403·오류 상태.
- 화면: 설계 5-2.8 순서·문구. 글 머리(제목 2줄·`yyyy.MM.dd`) + 3열 정사각 격자. 고른 순서 번호는 인스타 고르기와 같은 모양(그 위젯이 공용이면 재사용, 아니면 같은 토큰으로). `대표 게시물에 추가`는 기존 `FeaturedPostsText.pickAdd`, 카운터는 기존 `pickCounter`, 한도 알림은 기존 `pickLimit`.
- 실패 사진이 있으면 돌아간 대표 게시물 화면에 `[제안] 사진 {n}장은 가져오지 못했어요.` 알림.

- [ ] **Step 1: 실패하는 시험.** 뷰모델: `it('loads posts and keeps nothing picked at first')`, `it('picks photos in order up to the remaining slots')`, `it('shows the limit message past the remaining slots')`, `it('keeps add disabled until rights are confirmed')`, `it('returns drafts and failed photos after import')`, `it('exposes the rate limit state on 429')`. 순수: `it('allows only https naver image hosts for previews')`, `it('rejects lookalike hosts')`. 페이지: `it('groups photos under each post title and date')`, `it('shows the no photo line for a post without images')`, `it('shows a grey cell when a preview host is not allowed')`, `it('shows the empty state when there are no posts')`, `it('labels each photo with the post title and position')`, `it('lays out thirty photos and long titles without overflow at text scale 1.3 in light and dark')`.
- [ ] **Step 2~3: 실패 → 구현.** `flutter test test/features/blog_import test/features/featured_posts`
- [ ] **Step 4: 통과.** `flutter analyze && flutter test`.
- [ ] **Step 5: 시뮬레이터.** 가짜 어댑터 서버로 확인된 블로그 → 가져오기 화면(사진 0·2·4장 글), 2장 골라 권리 체크 → 추가 → 대표 게시물 화면에 `블로그` 표지 → `저장하기` → 사장님 프로필(계획 1 Task 8)에서 그 사진이 보이는지. 오류·빈 상태 — 라이트·다크·1.3배, VoiceOver로 사진 칸 읽기. `shots/task6/`.
- [ ] **Step 6: 검토 → 커밋.** `git commit app/lib/features/blog_import app/lib/features/featured_posts app/lib/core/navigation app/test/features/blog_import -m "feat: 블로그 RSS 사진을 글 단위로 골라 대표 게시물로 가져오는 화면을 더함"`

**완료 기준:** 통과 출력, 스크린샷, 검토 통과(Review Focus 8).

---

### Task 7: 실제 RSS 확인(소유자 승인), 문서 개정, 전체 시험, 마무리

**Files:**
- Modify(확인 결과에 따라): `api/src/integrations/blog-feed/naver-hosts.ts`, `app/lib/features/blog_import/domain/naver_image_hosts.dart`, 파서 시험 표본(실제 RSS의 모양을 **개인 정보를 지운** 작은 표본으로)
- Modify: `docs/superpowers/specs/2026-11-25-meeting-1123-discovery-profile-design.md` 5-2장의 `[확인 필요]` 줄(확인한 것만 `[코드]`·`[확인함 YYYY-MM-DD]`로), `docs/superpowers/specs/2026-11-23-sns-metrics-tracking-design.md` 2.4 끝에 한 줄("RSS는 대표 게시물 사진 후보에 씀 — (나) 설계 5-2, 조회수와 무관"), `docs/superpowers/specs/2026-11-11-collaboration-common-model.md` 16장(대표 게시물 출처에 블로그, 2026-11-25 개정 — 이 묶음 줄만), 진행 기록
- Create: `.superpowers/sdd/2026-11-25-meeting-1123-discovery-profile-2/final-report.md`

- [ ] **Step 1: 실제 네이버 RSS 확인 — 소유자 승인 단계.** 승인이 없으면 이 단계를 건너뛰고 보고에 적는다. 승인이 나면: 개발 서버만 `BLOG_FEED_ADAPTER=real`(값을 바꾸는 것은 소유자가 하거나 소유자가 허락한 방식으로 — `api/.env`를 읽지 않는다), 소유자가 고른 **본인 공개 블로그 아이디 하나**로 목록 한 번·확인 한 번·import 한 장. 확인할 것: (1) RSS 주소가 리다이렉트 없이 200인지, (2) 채널 설명이 블로그 소개글인지와 고친 뒤 반영 시간, (3) 본문의 사진 호스트 실제 목록과 `data-lazy-src` 여부, (4) 글마다 사진이 몇 장 오는지(요약만 오는지), (5) 사진 응답 형식(GIF·WebP 비율), (6) 앱 미리 보기가 Referer 없이 열리는지. 결과를 진행 기록에 적고 허용 호스트 상수를 고친다. 표본 XML은 글 제목·본문을 지운 모양만 남긴다. 끝나면 `fake`로 되돌린다.
- [ ] **Step 2: 문서.** 위 개정 줄. 다른 묶음이 같은 문서에 단 줄은 건드리지 않는다. `git commit <문서 경로들> -m "docs: 블로그 RSS 사진 후보의 확인 결과와 개정 줄을 관련 설계에 적음"`
- [ ] **Step 3: 전체 시험.** `cd api && yarn lint && yarn tsc --noEmit && yarn jest`, 허락 뒤 `yarn test:db && yarn test:e2e`. `./scripts/gen-api.sh` 뒤 생성물 변화 없음. `cd app && flutter analyze && flutter test`.
- [ ] **Step 4: 시뮬레이터 한 바퀴.** iPhone 15 Pro(A45ED678) 한 대. 크리에이터: 프로필에 블로그 아이디 → 대표 게시물 → 블로그에서 고르기 → 확인 → 사진 고르기 → 저장. 사장님: 크리에이터 프로필에서 블로그 사진 게시물 보기. 라이트·다크·1.3배. `shots/final/`과 `compare.md`(새 화면은 "캔버스 없음 — [제안] 문구 목록").
- [ ] **Step 5: 최종 보고.** `final-report.md`: 커밋 목록, Ruling 20~27 이행 여부, 실제 RSS 확인 결과(또는 못 한 이유), `[제안]` 문구 전체, 남은 `[확인 필요]`(변호사 확인 포함), 새 패키지 요청 여부, push 여부를 소유자에게 묻는 한 줄. `git commit .superpowers/sdd/2026-11-25-meeting-1123-discovery-profile-2 <바뀐 상수·표본 경로> -m "chore: 블로그 RSS 가져오기 계획 마무리 보고와 허용 호스트 확정"`

**완료 기준:** 전체 시험 통과 출력, 시뮬레이터 대조표, 실제 RSS 확인 결과(또는 소유자 승인 없음 기록), 최종 검토(opus) 통과.
