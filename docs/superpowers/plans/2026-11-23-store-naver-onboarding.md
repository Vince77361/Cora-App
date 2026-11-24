# 네이버로 가게 찾기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x] **Step N**`) syntax for tracking.

**Goal:** 사장님이 가게 이름(과 동네)을 넣으면 네이버 공식 지역 검색 API로 후보를 찾고, 고른 가게의 이름·업종·주소로 가게 페이지(A3)를 자동으로 만든다. 사진·메뉴·영업시간은 공식 API가 주지 않으므로 사장님이 채운다. 같은 가게의 중복 공개를 막는다.

**Architecture:** 새 외부 연동 포트 `PlaceSearchPort`(`Fake*` 먼저, 실제 `NaverPlaceSearchAdapter`는 `fetch`를 주입받아 시험). 서버는 `GET /stores/me/naver-search`와 `POST /stores/me/from-naver`를 `stores` 모듈에 더하고, 고른 후보는 클라이언트 값을 믿지 않고 서버가 다시 검색해 `placeKey`로 찾는다. 가게에 주소·좌표·`naverPlaceKey`·`naverFilledFields`를 더하고 `naverPlaceKey`는 공개된 가게끼리만 부분 유니크다. 앱은 `store_onboarding`에 N1~N4 화면을 더하고 가게가 없을 때의 첫 화면을 N1로 바꾸며 A3에 "네이버" 표시와 주소 칸·빈 칸 안내를 더한다.

**Tech Stack:** 앞 계획들과 같다. 새 패키지 없음(HTTP는 Node 내장 `fetch`).

**Spec:** `docs/superpowers/specs/2026-11-23-store-naver-onboarding-design.md`(문구 원본: `.superpowers/canvas-2026-11-23-drafts/project/` 시안 `N1Search`·`N2Results`·`N3Empty`·`N4Taken`·`N5Page`, 다크는 `Dark` 접두) · 우선 규칙: `2026-11-11-collaboration-common-model.md` · 상위: `2026-11-12-store-flow-revision-design.md`(A2·F7·A3)

**선행 조건:** 공통 기반, 2~5번, 가게 흐름 개정, 11/19 회의 반영이 `main`에 있다. 6번(제작·검토·회고) 세션이 같은 작업 폴더에서 동시에 일한다.

## Global Constraints

앞 계획들의 Global Constraints가 모두 적용된다. 이 계획에서 더해지는 것:

- **크롤링 금지.** 네이버 지도·스마트플레이스 화면을 읽지 않는다. 쓰는 것은 검색 API 지역 검색 하나뿐이다.
- **같은 작업 폴더를 6번 계획 세션과 나눠 쓴다.** 내가 만든 파일만 `git add <경로>`로 올린다(`git add -A`·`git commit -a` 금지). 6번 쪽 파일(`app/lib/features/production/**`, `app/lib/core/network/api_error.dart`, `app/pubspec.*`, `api/src/production/**` 등 `git status`에 이미 보이는 변경)은 건드리지 않는다. 같은 파일을 둘 다 고쳐야 하면 멈추고 조율 세션에 묻는다.
- **DB를 쓰는 일은 조율 세션 허락 뒤에만.** `yarn test:db`, `yarn test:e2e`, `yarn prisma migrate dev/deploy`, `yarn seed:*`는 허락 전에 돌리지 않는다(`cora_test` 스키마를 6번 세션도 쓰고, 개발 Supabase DB가 `No space left on device`로 쓰기에 실패하는 중이다). 허락 전에는 마이그레이션 SQL을 쓰고 `yarn prisma generate`와 타입 검사, DB 없는 단위 시험까지만 한다.
- 비밀값 파일(`api/.env`, `app/config/dev.json`)은 읽지 않는다. 키 이름은 `.env.example`에 적는다. `PLACE_SEARCH_ADAPTER=real`로 실제 호출하는 시험은 소유자가 키를 넣은 뒤에만 한다(단위 시험은 `fetch`를 가짜로 주입한다).
- 네이버로 나가는 값은 가게 이름과 동네뿐이다. 사용자 ID·전화번호 등을 보내지 않는다. 검색어를 로그에 남기지 않는다(길이만).
- 화면은 시안(라이트·다크)과 100% 같게. 시안의 점선 밑줄 문구는 설계 문서 2~5장의 것이 원본이고 보고서의 "캔버스 밖" 목록에 적는다.
- 시연 앱(`app/lib/features/demo/**`, `app/lib/main_demo.dart`, `app/test/demo/**`)은 고치지 않는다.
- 새 패키지·이미지·도구를 들이지 않는다. `./scripts/gen-api.sh`가 쓰는 openapi-generator jar가 로컬에 없어 내려받아야 하면 멈추고 조율 세션에 알린다.
- 작업 브랜치를 만들지 않고 `main`에 바로 커밋한다. 커밋마다 내가 건드린 범위의 테스트가 통과한 상태여야 한다. push는 하지 않는다.

## Review Focus

1. **고른 후보를 클라이언트가 조작** → 서버는 `placeKey`만 믿고 다시 검색해 찾는다. 가짜 키는 404, 남의 가게 데이터가 내 가게에 섞이지 않는다. (T4)
2. **같은 가게 중복 공개, 두 계정이 동시에 공개** → 부분 유니크가 늦은 쪽을 막고 409 `PLACE_TAKEN`이 된다. 등록 중 가게끼리는 서로 막지 않는다. (T3, T4)
3. **네이버가 이상한 값을 줄 때**(좌표 형식 두 가지, 범위 밖 좌표, 빈 카테고리, `<b>` 태그, 시·도가 목록에 없음, 5건 넘음) → 틀린 값을 저장하지 않고 비운다. (T1)
4. **키·검색어·네이버 응답 본문이 오류·로그·응답에 샘** → 새지 않는다. 한도(분당 10회, 하루 24,000회)가 지켜진다. (T2, T4)
5. **링크 분석·직접 입력이 네이버로 만든 가게를 덮음** → 주소·좌표·키·표시가 같이 비워진다. 이미 공개한 가게는 덮이지 않는다. (T4)
6. **글자 1.3배, 다크 모드, 긴 가게 이름·주소, 후보 5개** → 넘침 없이 시안 모양을 지킨다. (앱 작업)

---

## 파일 구조

| 곳 | 새 파일 / 바뀌는 파일 | 책임 |
|---|---|---|
| 서버 `api/src/integrations/place-search/` | `place-search.port.ts`, `place-key.ts`, `naver-place.mapper.ts`, `fake-place-search.adapter.ts`, `naver-place-search.adapter.ts`(+각 `.spec.ts`) | 포트, 순수 매핑, 가짜·실제 어댑터 |
| 서버 `api/src/integrations/` | `integrations.module.ts`, `integrations.module.spec.ts`, `store-link/*`(findBranches 제거) | 어댑터 고르기 |
| 서버 `api/src/config/` | `env.ts`, `env.spec.ts` | `PLACE_SEARCH_ADAPTER`와 키 |
| 서버 `api/prisma/` | `schema.prisma`, `migrations/<ts>_store_naver_place/migration.sql` | 가게 새 칸과 부분 유니크 |
| 서버 `api/src/stores/` | `stores.repository.ts`, `stores.service.ts`, `stores.controller.ts`, `dto/{naver-place-candidate.model,naver-search-query.dto,create-from-naver.dto,my-store.model,update-store.dto,store-public.model}.ts` | 검색, 만들기, 중복 방지, 표시 빼기 |
| 앱 `app/packages/cora_api` | 생성물 | 클라이언트 |
| 앱 `features/store_onboarding/` | `domain/{naver_place,my_store,store_repository}.dart`, `data/api_store_repository.dart`, `presentation/{pages/store_naver_search_page,viewmodels/store_naver_search_view_model,viewmodels/store_entry_path,pages/store_page_preview_page,...}.dart` | N1~N4, A3 |
| 앱 `core/navigation/` | `app_routes.dart`, `app_router.dart` | 라우트 |

---

### Task 1: 서버 — 포트, 순수 매핑, 장소 키, 가짜 어댑터

**Files:**
- Create: `api/src/integrations/place-search/place-search.port.ts`, `place-key.ts`, `naver-place.mapper.ts`, `fake-place-search.adapter.ts`
- Test: `place-key.spec.ts`, `naver-place.mapper.spec.ts`, `fake-place-search.adapter.spec.ts`

**Interfaces:**
- Produces(`place-search.port.ts`): `PlaceCandidate`(설계 4.1의 필드 그대로: `placeKey, name, category, industry, address, neighborhood, regionSido, regionSigungu, branchLabel, latitude, longitude, mapLink`), `PlaceSearchError`(`Error` 하위, 기본 메시지 '네이버에 연결하지 못했어요.'), `abstract class PlaceSearchPort { abstract search(query: string, area?: string): Promise<PlaceCandidate[]> }`(최대 5건).
- Produces(`place-key.ts`): `placeKeyOf(name: string, address: string): string` = `sha256("naver-local|" + 이름의 소문자·모든 공백 제거 + "|" + 주소의 모든 공백 제거)` 16진수 앞 32자.
- Produces(`naver-place.mapper.ts`): `NaverLocalItem`(`title, link, category, description, telephone, address, roadAddress, mapx, mapy` 모두 `string`) 타입과 `toCandidate(item: NaverLocalItem, query: string): PlaceCandidate | null`(이름이나 주소를 못 얻으면 null), 그 안의 순수 함수 `stripTitle(title)`, `displayCategory(category)`, `industryOf(category)`, `parseCoordinate(mapx, mapy)`, `splitAddress(address)`, `branchLabelOf(title, query, neighborhood)`, `mapLinkOf(name, area)`.
- Produces(`fake-place-search.adapter.ts`): `FakePlaceSearchAdapter extends PlaceSearchPort`. 견본: "한그릇 라멘"(성수점 서울 성동구 성수이로 100 성수동2가 / 합정점 서울 마포구 양화로 45 합정동), "한그릇 분식"(서울 성동구 아차산로 33), "하루 카페"(서울 성동구 서울숲2길 10), "달빛 이자카야"(업종 `ALCOHOL`). 검색어가 견본 이름과 부분 일치하면 그 견본(최대 5)을 돌려주고, `area`가 있으면 주소·동네에 포함된 것만 남긴다. 검색어에 `fail`이 있으면 `PlaceSearchError`, `none`이 있으면 빈 목록. 좌표는 견본마다 성수 근처 값.

규칙(전부 시험으로 못 박는다):
- `stripTitle`: `<b>`·`</b>` 등 태그 제거, `&amp; &lt; &gt; &quot; &#39; &apos;` 풀기, 연속 공백을 하나로, 앞뒤 공백 제거, 30자까지.
- `displayCategory`: 비면 null, `>`로 나눈 마지막 마디, 앞뒤 공백 제거, 20자까지. `"음식점>일식>라멘"`→`"라멘"`, `"카페,디저트>카페"`→`"카페"`.
- `industryOf`: 설계 4.3 표의 순서(위에서 처음 맞는 줄). 빈 카테고리는 null, 표에 없는 것은 `OTHER`. 포함 여부는 소문자·공백 제거 뒤 `includes`.
- `parseCoordinate`: 소수점이 있으면 `parseFloat`, 없으면 정수로 보고 `/ 1e7`. `mapx`=경도, `mapy`=위도. 위도 33~39·경도 124~132를 벗어나거나 `NaN`이면 둘 다 null.
- `splitAddress("서울특별시 성동구 성수동2가 273-1")` → `{regionSido:'서울특별시', regionSigungu:'성동구', neighborhood:'성수동2가'}`. 첫 마디가 축약("서울", "경기", "강원", "전북", "제주" 등)이면 `SIDO_LIST` 값으로 바꾼다. 둘째 마디가 "성남시"처럼 시이고 셋째가 구이면 `regionSigungu`는 "성남시 분당구"이고 동네는 넷째. 목록에 없는 시·도는 `regionSido` null(나머지는 그대로 채움). 읽·면·동·가·리로 끝나는 마디가 동네(가장 먼저 나온 것).
- `branchLabelOf`: 제목이 검색어 이름으로 시작하고 남은 말이 있으면 그 남은 말(예: "한그릇 라멘 성수점" → "성수점", 12자까지), 아니면 null. (동네는 후보 줄에 이미 주소로 보인다.)
- `mapLinkOf(name, area)`: `https://map.naver.com/p/search/` + `encodeURIComponent((area ? area + ' ' : '') + name)`. 이 주소는 기존 `source-link-rules`의 `NAVER_MAP` 검사(`isValidSourceLinkUrl`)를 통과해야 한다(시험에 넣는다). 500자 이하.
- `toCandidate`: `address`는 `roadAddress`가 있으면 그것, 없으면 `address`. 둘 다 비면 null. `placeKeyOf(name, address)`. 지역·동네는 **지번 주소 `address`**를 쪼개 얻고, 지번 주소가 비면 도로명 주소를 쪼갠다.

- [x] **Step 1: 실패하는 시험을 쓴다.** `naver-place.mapper.spec.ts`(위 규칙마다 케이스, 이름은 영어 문장: `it('strips bold tags and decodes entities from the title')`, `it('uses the last segment of the category as the display label')`, `it('treats a coordinate without a decimal point as degrees times 1e7')`, `it('drops coordinates outside Korea')`, `it('splits a jibun address into sido, sigungu and neighborhood')`, `it('expands abbreviated sido names')`, `it('keeps a two-part city and district as one sigungu')`, `it('maps drinking places to ALCOHOL before restaurants')`, `it('returns null when neither name nor address is available')`, `it('builds a naver map search link that passes the source link rules')`), `place-key.spec.ts`(`it('gives the same key regardless of spacing and case')`, `it('gives different keys for different branches')`), `fake-place-search.adapter.spec.ts`(`it('returns the Seongsu and Hapjeong branches for 한그릇 라멘')`, `it('filters by area')`, `it('throws PlaceSearchError when the query contains fail')`, `it('returns nothing when the query contains none')`, `it('never returns more than five items')`).
- [x] **Step 2: 실행해 실패를 본다.** `source ~/.nvm/nvm.sh && cd api && nvm use && yarn jest src/integrations/place-search` → FAIL(파일 없음).
- [x] **Step 3: 구현.** 위 Interfaces와 규칙대로. 시·도 축약표(`서울→서울특별시, 부산, 대구, 인천, 광주, 대전, 울산, 세종→세종특별자치시, 경기→경기도, 강원→강원특별자치도, 충북→충청북도, 충남, 전북→전북특별자치도, 전남, 경북, 경남, 제주→제주특별자치도`)는 `naver-place.mapper.ts` 안에 상수로 둔다.
- [x] **Step 4: 통과를 본다.** `yarn jest src/integrations/place-search && yarn lint && yarn tsc --noEmit` → 전부 통과.
- [x] **Step 5: 커밋.** `git add api/src/integrations/place-search && git commit -m "feat: 장소 검색 포트와 네이버 응답 매핑, 가짜 어댑터 추가"` (끝에 Co-Authored-By)

---

### Task 2: 서버 — 실제 네이버 어댑터, 설정, 어댑터 고르기

**Files:**
- Create: `api/src/integrations/place-search/naver-place-search.adapter.ts`, `naver-place-search.adapter.spec.ts`
- Modify: `api/src/config/env.ts`, `env.spec.ts`, `api/src/integrations/integrations.module.ts`, `integrations.module.spec.ts`, `api/.env.example`

**Interfaces:**
- Produces: `NaverPlaceSearchAdapter extends PlaceSearchPort`, 생성자 `({ clientId, clientSecret, api: 'openapi'|'apihub', fetchFn?: typeof fetch, clock?: Clock, dailyBudget?: number })`. `search(query, area)`는 요청 `GET` 하나(`display=5&start=1&sort=random`, `query=` = `area ? "{area} {query}" : query`), 헤더는 `openapi`면 `X-Naver-Client-Id`/`X-Naver-Client-Secret`(주소 `https://openapi.naver.com/v1/search/local.json`), `apihub`면 `X-NCP-APIGW-API-KEY-ID`/`X-NCP-APIGW-API-KEY`(주소 `https://naverapihub.apigw.ntruss.com/search/v1/local`). 시간 제한 5초(`AbortSignal.timeout`), 재시도 없음. 응답은 `items`가 배열일 때만 받고 `toCandidate`로 바꿔 null을 버리고 5건까지.
- 한도: 한국 날짜별 메모리 카운터가 `dailyBudget`(기본 24,000)에 닿으면 네이버를 부르지 않고 `AppError('RATE_LIMITED', …)`. 날짜는 주입한 `Clock`으로 정한다.
- 오류: 네트워크·시간 초과·HTTP 오류·JSON 아님·`items` 배열 아님 → 모두 `PlaceSearchError`. 원인은 `Logger.warn`으로 **상태 코드와 이유 분류만** 남기고 키·검색어·응답 본문은 남기지 않는다.
- Env: `PLACE_SEARCH_ADAPTER: 'fake'|'real'`(기존 어댑터 키와 같은 검사·기본 `fake`), `NAVER_SEARCH_API?: 'openapi'|'apihub'`(기본 `openapi`), `NAVER_SEARCH_CLIENT_ID?`, `NAVER_SEARCH_CLIENT_SECRET?`(운영에서 `PLACE_SEARCH_ADAPTER=real`이면 둘 다 필수라 비면 서버가 시작을 거부한다. 개발에서 real인데 비면 서버는 시작하고 검색 때 `PlaceSearchError`가 난다 — 기존 `PAYOUT_ACCOUNT_KEY` 방식과 같다. 아래 `integrations.module.spec.ts`의 "refuses to start with real but without keys"는 운영 설정으로 시험한다).
- `.env.example`에 `PLACE_SEARCH_ADAPTER=fake`와 키 이름·설명(발급처: 네이버 개발자센터 오픈 API의 검색, 또는 NAVER API HUB)만 적는다. 값은 적지 않는다.

- [x] **Step 1: 실패하는 시험을 쓴다**(`fetchFn`을 가짜로 주입, 손으로 쓴 `FakeClock`): `it('sends the query with the openapi headers and parses items')`(요청 URL의 `query`·`display=5`와 헤더 두 개, 결과가 `PlaceCandidate`), `it('prefixes the area to the query')`, `it('uses the apihub url and header names when configured')`, `it('returns an empty list when items is empty')`, `it('maps a non-2xx response to PlaceSearchError without leaking the key or body')`(오류 메시지와 `Logger` 호출 인자에 키·검색어가 없음), `it('maps a timeout to PlaceSearchError')`, `it('rejects a response that is not an items array')`, `it('stops calling naver after the daily budget and resets the next day')`, `it('drops items that cannot be mapped and keeps at most five')`. `env.spec.ts`: `it('requires naver search keys in production when the place search adapter is real')`, `it('rejects fake place search in production')`(`assertNoFakesInProduction` 시험에 더함). `integrations.module.spec.ts`: `it('uses the fake place search adapter by default')`, `it('refuses to start with real but without keys')`(위 결정대로).
- [x] **Step 2: 실행해 실패를 본다.** `yarn jest src/integrations src/config` → FAIL.
- [x] **Step 3: 구현.** 위 Interfaces대로. `IntegrationsModule`의 `PlaceSearchPort` provider가 `PLACE_SEARCH_ADAPTER`로 고른다(`fake`→`FakePlaceSearchAdapter`, `real`→`NaverPlaceSearchAdapter`), `PlaceSearchPort`를 export한다.
- [x] **Step 4: 통과를 본다.** `yarn jest src/integrations src/config && yarn lint && yarn tsc --noEmit`.
- [x] **Step 5: 커밋.** `git add <바꾼 파일들> && git commit -m "feat: 실제 네이버 지역 검색 어댑터와 설정 추가"`

---

### Task 3: 서버 — 가게의 새 칸과 부분 유니크 (스키마·마이그레이션·저장소)

**Files:**
- Modify: `api/prisma/schema.prisma`(`Store`), `api/src/stores/stores.repository.ts`
- Create: `api/prisma/migrations/<타임스탬프>_store_naver_place/migration.sql`
- Test(작성만, 실행은 허락 뒤): `api/test/db/stores-naver-place.db-spec.ts`

**Interfaces:**
- `Store`에 더하는 열(모두 `@map` snake_case): `address String?`, `latitude Float?`, `longitude Float?`, `naverPlaceKey String? @map("naver_place_key")`, `naverFilledFields String[] @default([]) @map("naver_filled_fields")`.
- 마이그레이션 SQL(직접 SQL에 `public.`을 쓰지 않는다. 새 테이블이 아니라 RLS 변경 없음): `ALTER TABLE "stores" ADD COLUMN ...` 다섯 개, `naver_filled_fields`는 `text[] NOT NULL DEFAULT ARRAY[]::text[]`, 그리고 `CREATE UNIQUE INDEX "stores_naver_place_key_published_key" ON "stores" ("naver_place_key") WHERE "naver_place_key" IS NOT NULL AND "status" = 'PUBLISHED' AND "deleted_at" IS NULL;`. Prisma는 부분 인덱스를 모델에 못 적으므로 스키마에는 `naverPlaceKey`에 주석으로 "공개된 가게끼리 부분 유니크(마이그레이션 SQL)"만 적는다.
- `StoreFields`에 같은 다섯 항목을 **필수**로 더한다(`address: string|null`, `latitude: number|null`, `longitude: number|null`, `naverPlaceKey: string|null`, `naverFilledFields: string[]`). `StoreUpdateData`는 `Partial`이라 선택이다. 저장소 새 메서드: `findPublishedByPlaceKey(placeKey: string, exceptOwnerId: string): Promise<Store | null>`(다른 주인의 **공개된** 가게), `saveNaverDraft(ownerId, fields: StoreFields, link: SourceLinkData, now: Date): Promise<StoreWithLinks | null>`(`replaceDraft`와 같은 조건부 갱신·출처 링크 교체, 링크는 하나), 그리고 `publish`가 유일 제약 위반(`P2002`, 대상이 `naver_place_key`)을 `PlaceTakenError`(저장소 파일의 작은 클래스)로 바꿔 던진다.
- `replaceDraft`·`saveManualDraft`는 이미 `{...fields}`를 쓰므로 `StoreFields`가 필수가 되면 호출한 서비스가 값을 채워야 한다(T4).

- [x] **Step 1: DB 시험을 쓴다**(`stores-naver-place.db-spec.ts`, 실행은 허락 뒤): 같은 키를 가진 등록 중 가게 둘은 허용, 하나를 공개한 뒤 다른 하나도 공개하면 `PlaceTakenError`, 지운 가게(`deleted_at`)는 막지 않음, `findPublishedByPlaceKey`가 자기 가게와 등록 중 가게를 돌려주지 않음, 새 열 기본값(`naver_filled_fields = {}`), `saveNaverDraft`가 이미 공개한 가게면 null.
- [x] **Step 2: 마이그레이션 SQL과 스키마를 쓴다.** `yarn prisma generate`만 돌린다(DB 안 씀). `yarn tsc --noEmit`이 `StoreFields` 변경 때문에 깨지는 곳(서비스, 가짜 저장소)은 **T4가 고친다** — 이 작업에서는 타입 검사가 깨진 채로 둘 수 없으므로 `StoreFields`의 새 항목 채우기는 최소로 이 작업에서 함께 한다: `stores.service.ts`의 `fieldsFrom`·`createManually`에 `address: null, latitude: null, longitude: null, naverPlaceKey: null, naverFilledFields: []`를 넣고 `stores.service.spec.ts`의 `FakeStoresRepository`·`makeStore`에 같은 기본값을 더한다.
- [x] **Step 3: 통과를 본다(DB 없는 것까지).** `yarn prisma generate && yarn tsc --noEmit && yarn jest src/stores && yarn lint`. DB 시험과 `migrate deploy`는 **조율 세션 허락 뒤** 구현자가 아니라 컨트롤러가 알린다.
- [x] **Step 4: 커밋.** `git add api/prisma api/src/stores api/test/db/stores-naver-place.db-spec.ts && git commit -m "feat: 가게에 주소·좌표·네이버 장소 키를 더하고 공개된 가게끼리 중복을 막음"`

---

### Task 4: 서버 — 검색·만들기 API, 중복 방지, 표시 빼기, 지점 찾기 이전

**Files:**
- Modify: `api/src/stores/{stores.service,stores.controller,stores.module}.ts`, `api/src/stores/dto/{my-store.model,update-store.dto,store-public.model}.ts`, `api/src/integrations/store-link/{store-link.port,fake-store-link.adapter}.ts`(+ 각 시험), `api/src/stores/stores.service.spec.ts`
- Create: `api/src/stores/dto/{naver-search-query.dto,create-from-naver.dto,naver-place-candidate.model}.ts`, `api/src/stores/naver-fill.ts`(+`naver-fill.spec.ts`)
- Test: `stores.service.spec.ts`, `naver-fill.spec.ts`, `api/test/stores-naver.e2e-spec.ts`(작성만, 실행은 허락 뒤)

**Interfaces:**
- DTO: `NaverSearchQueryDto { name: string(1~30, trim, 제어문자 거부); area?: string(0~20, trim) }`, `CreateFromNaverDto { name; area?; placeKey: string(32자 16진수) }`, `NaverPlaceCandidateModel { placeKey; name; category: string|null; address; neighborhood: string|null; regionSido: string|null; regionSigungu: string|null; branchLabel: string|null }`(**업종 분류·좌표·지도 링크는 응답에 내지 않는다**).
- `MyStoreModel`에 `address: string|null`, `naverFilledFields: string[]`. `StoreDetailModel`(공개 상세)에 `address: string|null`. 좌표·`naverPlaceKey`는 어느 응답에도 없다. `UpdateStoreDto`에 `address?: string`(1~100, trim, null 가능은 기존 칸과 같은 규칙).
- 라우트(`@Controller('stores')`, 이름 `me/...`는 `:id`보다 위): `GET me/naver-search`(`operationId: 'searchNaverPlaces'`, `@Throttle`로 사용자당 분당 10회 — 기존 요청 수 제한 구조에 맞춰 `rate-limit` 모듈의 방식으로 더한다. 구조가 `@Throttle`을 허용하지 않으면 서비스에서 사용자별 슬라이딩 카운터를 쓴다), `POST me/from-naver`(`operationId: 'createMyStoreFromNaver'`, `@HttpCode(200)`).
- `StoresService`: `searchNaver(userId, dto): Promise<NaverPlaceCandidateModel[]>`, `createFromNaver(userId, dto): Promise<MyStoreModel>`. 흐름: `assertStoreRole` → 공개된 내 가게면 409 기존 문구 → `PlaceSearchPort.search(name, area)`를 다시 불러 `placeKey`가 같은 후보를 찾음(없으면 `AppError('NOT_FOUND','가게를 다시 찾아 주세요.')`) → `findPublishedByPlaceKey(key, userId)`가 있으면 `AppError('CONFLICT','이미 Cora에 등록된 가게예요.', {reason:'PLACE_TAKEN'})` → `saveNaverDraft`(칸: `name, category, industry(null이면 'FOOD_CAFE'), neighborhood, regionSido, regionSigungu, address, latitude, longitude, naverPlaceKey, naverFilledFields = ['name','category'(값이 있을 때),'industry'(industryOf가 null이 아닐 때),'address','region'(시·도나 구·군이나 동네 중 하나라도 있을 때)]`, 사진·메뉴·영업시간·좌석·소개 null, 꼬리표·손님 말 `[]`, 출처 링크 `NAVER_MAP` = `mapLink`·요약 '네이버 지도에서 찾음') → `ensureSlug`. `PlaceSearchError`는 `AppError('INTERNAL','네이버에 연결하지 못했어요.')`로 바꾼다.
- `naver-fill.ts`: 순수 함수 `removeFilledOnEdit(filled: string[], edited: StoreUpdateData): string[]`(설계 4.2의 대응표), `filledFieldsFor(candidate): string[]`.
- `update`: 고친 칸에 따라 `naverFilledFields`를 줄이고, `address`를 고치면 `latitude/longitude`를 null로 한다. `publish`는 `PlaceTakenError`를 `AppError('CONFLICT','이미 Cora에 등록된 가게예요.', {reason:'PLACE_TAKEN'})`로 바꾼다.
- `analyze`·`createManually`는 새 칸을 비운다(`StoreFields`에 null·`[]`). `findBranches(userId, name)`는 `PlaceSearchPort.search(name)` 결과를 `StoreBranchModel`로 바꾼다(`label = branchLabel ?? neighborhood ?? '본점'`, 오류는 빈 목록이 아니라 기존 동작처럼 호출자가 판단하도록 `PlaceSearchError`면 빈 목록 — F7은 못 찾아도 계속 진행한다). `StoreLinkPort`에서 `findBranches`와 `StoreBranch` 타입을 지우고 `FakeStoreLinkAdapter`의 `SAMPLE_BRANCHES`를 지운다(견본은 T1 가짜 어댑터에 있다). `StoreBranch` 타입은 `StoreBranchModel`로 대체한다.

- [x] **Step 1: 실패하는 시험을 쓴다.** `naver-fill.spec.ts`(`it('removes name when the name is edited')`, `it('maps neighborhood, sido and sigungu edits to region')`, `it('leaves other entries untouched')`). `stores.service.spec.ts`(손으로 쓴 `FakePlaceSearchPort` 추가): `it('creates a draft store from a naver candidate with filled fields marked')`, `it('does not fill photo, menu, hours, seats or intro')`, `it('stores one NAVER_MAP source link built from the search')`, `it('re-searches and rejects a placeKey that is not in the results')`(404), `it('rejects a place already published by another account with reason PLACE_TAKEN')`, `it('allows a place that only another draft holds')`, `it('does not overwrite an already published store')`(409 기존 문구), `it('turns PlaceSearchError into a generic naver connection error')`, `it('rejects non-store roles')`, `it('drops naver markers and coordinates when the address is edited')`, `it('clears naver data when the store is re-created from links or manually')`, `it('maps a PlaceTakenError at publish to PLACE_TAKEN')`, `it('finds branches through the place search port')`. 컨트롤러 e2e는 `stores-naver.e2e-spec.ts`로 작성만 한다(검색 200·5건 이하, 이름 비면 400, 가게 아닌 역할 403, from-naver 404/409, 두 번째 계정이 같은 가게를 공개하면 409).
- [x] **Step 2: 실행해 실패를 본다.** `yarn jest src/stores src/integrations` → FAIL.
- [x] **Step 3: 구현.** 위 Interfaces대로. 오류 메시지에 네이버 본문·키가 들어가지 않게 한다. 검색어는 로그에 남기지 않는다(`Logger`를 쓰면 길이만).
- [x] **Step 4: 통과를 본다.** `yarn lint && yarn tsc --noEmit && yarn jest`(DB 없는 단위 전체). 실패가 6번 세션의 미커밋 변경 때문이면 내 경로로 좁혀 보고서에 적는다.
- [x] **Step 5: OpenAPI.** `yarn openapi:export`가 DB 없이 되면 돌려 새 라우트 두 개와 모델이 들어갔는지 확인한다(`DB가 필요하면 멈추고 보고`).
- [x] **Step 6: 커밋.** `git add api/src/stores api/src/integrations api/test/stores-naver.e2e-spec.ts && git commit -m "feat: 네이버로 가게 찾기 API와 중복 공개 방지"`
- **컨트롤러 몫(구현자가 아님):** 조율 세션 허락을 받아 `yarn prisma migrate deploy`(개발 DB, 추가만), `yarn test:db`, `yarn test:e2e`를 돌려 통과 출력을 `.superpowers/sdd/2026-11-23-store-naver-onboarding/`에 남긴다.

---

### Task 5: 앱 — 생성 클라이언트와 도메인·데이터 계층

**Files:**
- Modify: `app/packages/cora_api`(생성물, `./scripts/gen-api.sh`), `app/lib/features/store_onboarding/domain/{my_store,store_repository}.dart`, `data/api_store_repository.dart`, `app/test/features/store_onboarding/{fake_store_repository,api_store_repository_test}.dart`
- Create: `app/lib/features/store_onboarding/domain/naver_place.dart`

**Interfaces:**
- 먼저 `git status`로 6번 세션의 미커밋 `api/` 변경이 OpenAPI에 영향을 주는지 본다(`api/src/production`의 컨트롤러 등). 영향이 있으면 생성물에 그쪽 변경이 섞이므로 멈추고 조율 세션에 알린다.
- `NaverPlace { placeKey, name, category, address, neighborhood, regionSido, regionSigungu, branchLabel }`(domain).
- `StoreRepository`에 `Future<List<NaverPlace>> searchNaverPlaces(String name, {String? area})`, `Future<MyStore> createFromNaver({required String name, String? area, required String placeKey})`.
- `StoreFailure`에 `isPlaceTaken`(409이며 오류 `details.reason == 'PLACE_TAKEN'`)와 `isNotFound`(404)를 더한다. **`app/lib/core/network/api_error.dart`는 6번 세션이 고치는 파일이라 건드리지 않는다.** 서버 오류 본문을 읽는 방법이 거기에 없으면 `ApiStoreRepository` 안에서 `DioException`/생성 클라이언트 예외의 응답 본문을 직접 읽는다(읽을 방법이 없으면 멈추고 조율 세션에 알린다).
- `MyStore`에 `address`(String?)와 `naverFilledFields`(List<String>, 기본 빈 목록)를 더한다. `StoreEdit`에 `address`를 더하고 `ApiStoreRepository.update`가 보낸다.

- [x] **Step 1: 실패하는 시험을 쓴다**(`api_store_repository_test.dart`: `it('maps a search response to NaverPlace')`, `it('throws StoreFailure with isPlaceTaken for a PLACE_TAKEN conflict')`, `it('throws StoreFailure with isNotFound when the key is gone')`, `it('maps address and naverFilledFields into MyStore')`; `fake_store_repository.dart`에 두 메서드와 실패 주입 스위치를 더한다).
- [x] **Step 2: 생성.** `./scripts/gen-api.sh`(jar가 없어 내려받아야 하면 멈춤). `cd app && flutter analyze`가 깨지는 곳을 data 계층만 최소로 맞춘다.
- [x] **Step 3: 구현·통과.** `cd app && flutter analyze && flutter test test/features/store_onboarding`.
- [x] **Step 4: 커밋.** `git add app/packages/cora_api app/lib/features/store_onboarding app/test/features/store_onboarding && git commit -m "feat: 앱의 네이버 가게 찾기 데이터 계층 추가"`

---

### Task 6: 앱 — N1~N4 화면과 흐름 (찾기·고르기·만들기)

**Files:**
- Create: `app/lib/features/store_onboarding/presentation/viewmodels/store_naver_search_view_model.dart`, `presentation/pages/store_naver_search_page.dart`, `app/test/features/store_onboarding/{store_naver_search_view_model_test,store_naver_search_page_test}.dart`
- Modify: `app/lib/core/navigation/app_routes.dart`(`storeOnboardingSearch = '/store/onboarding/search'`), `app_router.dart`, `presentation/viewmodels/store_entry_path.dart`, `presentation/pages/store_links_page.dart`(뒤로 갈 곳은 그대로, 위쪽에서 N1으로 돌아오는 길만 확인), `store_manual_page.dart`는 바꾸지 않는다

**Interfaces:**
- `storeNaverSearchViewModelProvider`(`AsyncNotifierProvider.autoDispose<StoreNaverSearchViewModel, StoreNaverSearchState>`, `retry: (_, _) => null`, 기존 뷰모델 형식). 상태: `name, area, results: List<NaverPlace>?`(null = 아직 안 찾음), `searching, creating, selectedKey: String?, problem: StoreNaverProblem?`(`unreachable`, `placeTaken`, `notFound`, `alreadyPublished`, `failed`), `lastQuery`. 계산: `canSearch = name.trim().isNotEmpty && !searching && !creating`, `canCreate = selectedKey != null && !creating`, `sameNameCount`(공백·대소문자를 뺀 이름이 같은 후보 수; 2 이상이면 지점 안내 문구), `isEmpty = results != null && results.isEmpty`.
- 동작: `setName`, `setArea`, `search()`(성공하면 `selectedKey`를 비우고 결과를 채움, 실패하면 `problem = unreachable`이고 입력은 그대로), `select(key)`, `create()`(성공 true; 실패 시 `placeTaken`이면 N4 시트, `notFound`면 결과를 비우고 "가게를 다시 찾아 주세요."), `reset()`.
- 화면 `StoreNaverSearchPage`: 시안 `N1Search`(입력 전), `N2Results`(결과), `N3Empty`(없음), `N4Taken`(시트)과 라이트·다크 모두 같게. 문구는 설계 2장(N1~N4)과 시안 그대로, 상수는 페이지 클래스 안(`static const title = '네이버에서 내 가게를 찾아요.'` 등). 하단 두 줄 링크 "링크로 시작하기"→`AppRoutes.storeOnboardingLinks`, "직접 입력"→`AppRoutes.storeOnboardingManual`(`context.push`). 만들기 성공 시 `context.push(AppRoutes.storeOnboardingPage, extra: AppRoutes.stacked)`. 결과 줄은 `role=radio`에 맞는 `Semantics`(이름·업종·주소·선택 여부), 찾는 동안 버튼 글자 "찾는 중이에요", 만드는 동안 "가게 페이지를 만드는 중이에요". 입력은 가게 이름 30자·동네 20자 `maxLength`.
- 색·모양은 `core/theme` 토큰만(`CoraColors`, `CoraShapes`, `CoraTextStyles`). 기존 `StoreTextBox`·`CoraStepHeader`·`CoraPrimaryButton`·`InlineActionText`를 재사용한다(없는 모양만 새로 만든다). 앱 `store_manual_page`의 입력 칸과 모양이 같다.
- `storeEntryPath`: 가게가 없으면 `AppRoutes.storeOnboardingSearch`.
- 뒤로: N1에서 뒤로는 기존 A2와 같이 `context.canPop() ? pop : go(AppRoutes.role)`.

- [x] **Step 1: 실패하는 시험을 쓴다.** 뷰모델(`FakeStoreRepository` 사용, 시각·타이머 없음): `it('cannot search with an empty name')`, `it('fills results and clears the selection after a search')`, `it('keeps the input and reports unreachable when the search fails')`, `it('counts same-name results ignoring spaces and case')`, `it('enables create only after a candidate is selected')`, `it('reports place taken without losing results')`, `it('clears results and reports not found when the key is gone')`, `it('returns true and the new store after creating')`. 페이지(`store_app_harness.dart` 사용, 라이트·다크 각각): `it('shows the first screen with a disabled search button and two links')`, `it('shows branch guidance when two results share a name')`, `it('shows the empty state with retry and the two links')`, `it('opens the taken sheet and closes it')`, `it('navigates to the store page after creating')`, `it('lays out without overflow at text scale 1.3 and with five long results')`, `it('exposes radio semantics for each result')`. 진입 시험: `it('sends a user without a store to the naver search screen')`(`store_entry_path` 기존 시험을 고친다).
- [x] **Step 2: 실행해 실패를 본다.** `cd app && flutter test test/features/store_onboarding` → FAIL.
- [x] **Step 3: 구현·통과.** `flutter analyze && flutter test`(전체, 시연 앱이나 6번 세션의 미커밋 변경 때문에만 실패하면 내 경로로 좁혀 보고에 적는다).
- [x] **Step 4: 시뮬레이터 확인(스크린샷).** iPhone 15 Pro(A45ED678) 한 대로만. 서버와 앱을 가짜 어댑터로 붙여 N1~N4를 라이트·다크로 찍는다(서버는 개발 DB가 필요하므로 **조율 세션 허락 뒤**. 허락이 없으면 위젯 시험과 Flutter의 시험용 렌더로 대신하고 보고에 "시뮬레이터 못 봄"을 적는다). 스크린샷은 `.superpowers/sdd/2026-11-23-store-naver-onboarding/shots/task6/`에 저장하고 시안과 다른 점을 적는다.
- [x] **Step 5: 커밋.** `git add app/lib/core/navigation app/lib/features/store_onboarding app/test/features/store_onboarding && git commit -m "feat: 네이버에서 내 가게 찾기 화면과 등록 첫 화면 연결"`

---

### Task 7: 앱 — A3 가게 페이지의 "네이버" 표시, 주소 칸, 사진 자리

**Files:**
- Modify: `app/lib/features/store_onboarding/presentation/pages/{store_page_preview_page,store_edit_page}.dart`, `viewmodels/store_edit_view_model.dart`, `domain/store_page_copy.dart`, `app/test/features/store_onboarding/{store_edit_page_test,store_edit_view_model_test}.dart`와 A3 시험
- Create: `presentation/widgets/naver_filled_tag.dart`(작은 글자 알약, 시안 N5의 `tag()`)

**Interfaces:**
- A3 위쪽 알약: `store.naverFilledFields.isNotEmpty ? '네이버에서 가져왔어요' : '링크에서 자동으로 만들었어요'`(`StorePagePreviewPage.autoFilledChip` 옆에 `naverFilledChip`).
- 사진이 없을 때(`coverPhotoUrl == null`) 사진 자리에 카메라 아이콘과 "사진을 올려 주세요"를 보이고 누르면 기존 사진 올리기(`StoreEditViewModel.changePhoto` 쪽 동작; 이 화면에 연결한 편집 화면을 열면 됨)로 간다. 사진이 있으면 지금과 같다.
- `naverFilledFields`에 `name`이 있으면 이름 옆, `category`나 `region`이 있으면 업종·동네 줄 옆, `address`가 있으면 주소 칸 라벨 옆에 `NaverFilledTag`("네이버", 시안 N5와 같은 모양·크기). 목록이 비면 표시 없음.
- 주소 칸(`store.address`)을 항목 칸 위에 한 줄로 더한다(시안 N5: 핀 아이콘, 라벨 "주소", 값). 값이 없으면 칸을 숨긴다. 누르면 고치는 화면(`StoreTextField.address`를 더해 기존 항목 고치기 화면으로)이 열린다. `StoreEdit`/`StoreEditViewModel`에 `address`(최대 100자)를 더하고 비우면 null.
- 비어 있는 항목 칸(대표 메뉴·영업시간·좌석·찍기 좋은 시간)은 기존 `CoraInfoTile`의 빈 값 모양을 쓴다. 지금 빈 값 문구가 "직접 채워 주세요"와 다르면 **기존 문구를 시안에 맞춰 바꾸지 않고** 구현 보고에 두 문구를 적어 컨트롤러가 정한다(다른 흐름에서도 같은 위젯을 쓴다).
- 아래 안내 글 "네이버 지도에서 가져온 칸에는 ‘네이버’ 표시가 붙어요. 고치면 표시가 사라져요."는 `naverFilledFields`가 비어 있지 않을 때만 보인다.
- 시안 `N5Page`(라이트·다크)와 같게. 높이 계산은 기존 A3(버튼 둘 위치, 소개 상자 등)를 깨지 않는다 — 새 줄(주소 칸, 안내 글)이 더해지면 화면이 스크롤되도록 기존 구조 안에서 처리한다.

- [x] **Step 1: 실패하는 시험을 쓴다.** `it('shows the naver chip and tags only when naverFilledFields is not empty')`, `it('shows the link chip for stores made from links')`, `it('shows a photo prompt when there is no cover photo and opens the photo flow')`, `it('shows the address row with its tag and hides it when empty')`, `it('opens the address editor from the address row')`, `it('removes the naver tag after the address is edited')`(서버 응답으로 `naverFilledFields`가 줄어든 가게를 렌더), `it('lays out without overflow at text scale 1.3 in light and dark')`, 편집 뷰모델 `it('sends address and clears it when blank')`.
- [x] **Step 2: 실행해 실패를 본다.** `cd app && flutter test test/features/store_onboarding`.
- [x] **Step 3: 구현·통과.** `flutter analyze && flutter test`.
- [x] **Step 4: 시뮬레이터 확인.** Task 6 Step 4와 같다(허락·서버 조건 같음). N5와 같은지 라이트·다크 스크린샷을 `shots/task7/`에 저장한다.
- [x] **Step 5: 커밋.** `git add app/lib/features/store_onboarding app/test/features/store_onboarding && git commit -m "feat: 가게 페이지에 네이버에서 가져온 칸 표시와 주소 칸 추가"`

---

### Task 8: 전체 확인과 최종 검토

> 실행 기록(2026-11-25): Step 1은 저장소 전체 `yarn lint` 대신 바뀐 경로의 `eslint`·`prettier --check`로 했다(다른 세션의 미커밋 파일 때문). Step 3의 `gen-api`는 T4에서 한 번 돌렸고 그 뒤 API 모양은 바뀌지 않았다(값만 바뀜). 결과는 `.superpowers/sdd/2026-11-23-store-naver-onboarding/progress.md`, 소유자 확인 거리는 `owner-decisions.md`.

- [x] **Step 1: 서버 전체(DB 없는 것).** `source ~/.nvm/nvm.sh && cd api && nvm use && yarn lint && yarn tsc --noEmit && yarn jest`.
- [x] **Step 2: DB 시험(허락 뒤).** 조율 세션 허락을 받고 마이그레이션을 개발 DB에 적용한 뒤 `yarn test:db`, `yarn test:e2e`(`cora_test`는 다른 세션과 같이 쓰지 않는다).
- [x] **Step 3: 앱 전체.** `./scripts/gen-api.sh` 뒤 `git status`로 생성물에 변화가 없는지, `cd app && flutter analyze && flutter test`.
- [x] **Step 4: 시뮬레이터 통과 확인.** 가짜 어댑터로 서버를 띄워 N1→N2→A3 한 바퀴와 N3·N4를 iPhone 15 Pro(A45ED678)에서 라이트·다크로 찍어 시안과 대조표를 `shots/final/compare.md`에 만든다(다른 점은 "고침 / 캔버스 밖 / 남김").
- [x] **Step 6: 최종 검토.** 서버와 앱을 각각 검토 에이전트(opus)가 전체 diff(시작 HEAD 1cc845f → 마지막)로 본다. Critical/Important는 고치고 다시 검토한다.
- [x] **Step 7: 문서.** 이 계획의 체크박스, `.superpowers/sdd/2026-11-23-store-naver-onboarding/progress.md`와 `owner-decisions.md`를 갱신한다.

---

## 이 계획이 하지 않는 것

크롤링, 네이버 로그인으로 소유 확인, 사업자 확인, 고객센터 화면, 캐치테이블, A2 링크 분석의 실제 구현, 좌표를 쓰는 화면, 실제 네이버 호출 시험(키 값은 소유자가 `api/.env`에 넣은 뒤), 시연 앱, 6번 계획.

## 이 계획이 구체화한 것 (Rulings, 진행 기록에도 같은 번호로 적는다)

1. 응답에 업종 분류·좌표·지도 링크를 내지 않는다. 후보 줄에 필요한 것만 낸다(좌표와 키는 저장만).
2. 개발에서 `PLACE_SEARCH_ADAPTER=real`인데 키가 비면 서버는 시작하고 검색 때 오류를 낸다(운영에서는 시작 거부). 기존 `PAYOUT_ACCOUNT_KEY` 방식과 같다.
3. `StoreLinkPort.findBranches`는 지운다. F7 지점 고르기는 `PlaceSearchPort.search`의 결과를 쓰고, 검색 오류는 빈 목록으로 삼는다(F7은 못 찾아도 계속 진행한다).
4. 등록 중 가게가 같은 키를 가질 수 있다. 막는 것은 다른 계정이 이미 **공개한** 같은 가게뿐이다.
