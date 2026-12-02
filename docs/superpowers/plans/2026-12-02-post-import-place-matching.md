# 게시글의 가게 맞추기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 게시글 하나가 광고주 가게 하나를 가리키는지 판정하는 규칙, 그 결과를 남기는 연결 표, 가짜 구현 뒤의 글 읽기 포트, A2와 게시글 목록용 "이 가게가 맞나요?" 확인 카드를 만든다.

**Architecture:**
- **판정**은 외부 호출 없는 순수 함수다(`matching/place-links/place-score.ts`). 정규화는 `place-normalize.ts`가 맡는다.
- **저장·API**는 같은 모듈의 service·repository·controller가 맡는다. 표는 `store_place_links` 하나다.
- **글에서 장소 정보 뽑기**는 `core/integrations/post-place-ref`의 포트가 맡는다. 이번에는 `FakePostPlaceRefAdapter`만 만든다.
- **가게 모듈**은 A2 저장 뒤 `PlaceLinksService`만 부른다.
- **앱**은 `features/place_links`에 확인 카드를 두고, A2 제출 뒤 시트로 띄운다.

**Tech Stack:** NestJS 11, Prisma, Postgres(Supabase 원격 개발 DB, 시험은 `cora_test` 스키마), Jest · Flutter, Riverpod `AsyncNotifier`, go_router, 생성 클라이언트 `cora_api`. 새 패키지 없음.

**Spec:** `docs/superpowers/specs/2026-12-02-post-import-place-matching-design.md`. 소유자 결정은 1-A, 2-B, 3-A(2026-12-02)다. 우선 규칙은 `docs/superpowers/specs/2026-11-11-collaboration-common-model.md`다. 실제 연동은 `docs/superpowers/plans/2026-11-11-integrations-launch.md` Task 18·21이 맡는다.

**선행 조건:** 계정·설정 세션이 끝난 뒤 조율 세션이 시작을 알린다. 서버 경로는 묶음 배치다. 쓰는 곳:
- `core/{common,config,integrations}`
- `accounts/stores`
- `matching/*`
- `admin/ops`

## Global Constraints

- **판정 기준값**(설계 6.1·6.2, Ruling P6)
  - 좌표: ≤50m +40, ≤100m +25, ≤300m 0, >300m 거부.
  - 이름: 같음 +30, 비슷함 +15.
  - 도로명: 같음 +30, 도로만 같음 +5, 어긋남 −30.
  - 전화: 같음 +25, 다름 0.
  - 가게 인스타 아이디 언급: +20.
  - 합계는 0~100으로 자른다.
  - AUTO: 80 이상이고 위치 근거(좌표 ≤100m 또는 도로명 같음)가 있다.
  - CONFIRM: 50 이상이다.
- **프랜차이즈 상황**(6.3, 소유자 결정 2-B)
  - 들어가는 조건: 지점 라벨이 한쪽이라도 있다. 또는 이름 핵심이 같은 **다른** 공개 가게(`status='PUBLISHED' AND deleted_at IS NULL`, 자신 제외)가 있다.
  - 지점 라벨이 둘 다 있고 다르면 NONE이다.
  - 그 밖에는 좌표 ≤100m 또는 도로명 같음일 때만 계속한다. 아니면 NONE이고, 카드도 띄우지 않는다.
- **거부 조건**(6.2-2): 이름이 다르고 전화도 같지 않다. 또는 그 ID·글이 이 가게에 `REJECTED`·`REVOKED`로 있다.
- **업종 낱말은 지점 라벨이 아니다**(P16): `서점, 상점, 매점, 주점, 음식점, 편의점, 백화점, 할인점, 전문점, 판매점, 대리점, 정육점, 제과점, 문구점, 잡화점`. 기존 `branchLabelOf`는 바꾸지 않는다.
- **화면 문구**(설계 7.2·7.3 그대로). 캔버스에 없는 화면이므로 기존 카드 모양과 토큰으로 만들고, 라이트·다크 스크린샷을 소유자에게 보인다.
  - 카드 제목·본문: `이 가게가 맞나요?`, `{refName} · {refAddress ?? "주소 없음"}`, `내 가게: {storeName}`.
  - 카드 링크·버튼: `글 보기`, `맞아요`, `아니에요`.
  - 409 문구: `이미 답한 확인이에요.`, `다른 가게에 이미 연결된 곳이에요.`
- **서버 구조**
  - controller → service → repository이고, Prisma는 repository에서만 쓴다.
  - 다른 모듈의 내부 파일을 import하지 않는다. 모듈이 export한 서비스만 쓴다.
  - JSON은 camelCase, DB는 snake_case다.
  - 새 표는 RLS를 켜고 정책은 만들지 않는다. 마이그레이션 SQL에 `public.`을 쓰지 않는다. 더하기만 한다.
- **시각과 테스트**: 시각은 `Clock`으로 받는다. 테스트는 손으로 쓴 `Fake*`를 쓴다. 테스트 이름은 영어 문장이고, 주석은 한국어로 "왜"를 적는다.
- **로그**: 주소·글 주소·본문·블로그 아이디를 남기지 않는다. 분류와 id만 남긴다.
- **앱**
  - 폴더는 `lib/features/place_links/{data,domain,presentation/{viewmodels,widgets}}`다.
  - ViewModel은 Riverpod `AsyncNotifier`다. freezed와 build_runner는 쓰지 않는다.
  - 색·모양은 `core/theme` 토큰만 쓴다. 화면 이름은 '광고주'다.
- **금지**: `api/.env`, `app/config/dev.json`을 읽지 않는다.
- **환경**
  - 테스트 전화번호는 `010-0000-XXXX`만 쓴다. 가게 전화 견본은 `0212345678`처럼 사업장 번호 꼴을 쓴다.
  - 시뮬레이터는 iPhone 15 Pro `A45ED678` 하나만 쓴다. 서버는 3000번이 아닌 `3100`번에서 띄운다.
- **DB 시험**
  - `yarn test:db`, `yarn test:e2e`는 조율 세션(`local_3f17846b-588e-4a7f-8922-df3aa5e1f3f1`)에 단독 사용을 허락받은 뒤 돌리고, 끝나면 반납한다.
  - 57014·풀 타임아웃·53100은 재시도 한 번 뒤 멈추고 알린다.
  - 개발 DB `migrate deploy`는 조율 세션 허락 뒤에 한다.
- **Git**: `main`에 바로 커밋한다. 한국어 conventional commit, 커밋마다 시험 통과, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. push하지 않는다.
- **Node**: `export PATH=$HOME/.nvm/versions/node/v26.13.1/bin:$PATH`.

## Review Focus

1. **두 광고주가 거의 동시에 같은 장소 ID를 연결함**(확인 카드 "맞아요"가 겹치거나, A2 지도 링크 둘이 겹침) → 하나만 `LINKED`다. 다른 쪽은 409 `다른 가게에 이미 연결된 곳이에요.`(카드)이거나, 조용히 저장하지 않고 `place_link_conflict` 로그를 남긴다(A2). (Task 2 DB 시험, Task 4 시험)
2. **거절·해제한 글이나 ID가 다시 가져와짐** → 자동 경로에서는 늘 NONE이다. 카드가 다시 뜨지 않는다. 사장님 지도 링크나 운영자만 되살린다. (Task 4 시험)
3. **다른 광고주의 대기 카드 id로 confirm·reject·unlink를 보냄** → 404다. 남의 줄이 바뀌지 않는다. (Task 4 e2e)
4. **맛집 모음 글(지도 카드 여럿) 하나에 대기 카드가 여러 장 생김** → 대기는 최고점 카드 하나뿐이다. AUTO가 하나라도 있으면 대기를 만들지 않는다. (Task 4 시험)
5. **사장님이 주소를 고친 뒤에도 옛 좌표·전화로 자동 연결됨** → 주소를 고치면 `latitude`·`longitude`·`place_phone`이 함께 null이 된다. (Task 5 시험)

---

## 파일 구조

```text
api/prisma/schema.prisma
api/prisma/migrations/<ts>_store_place_links/migration.sql
api/src/matching/place-links/
├── place-normalize.ts      # 순수: nameCore·branchOf·roadKey·phoneDigits·distanceM·mentions
├── place-score.ts          # 순수: scorePlace(anchor, ref, ctx) → PlaceDecision
├── place-links.module.ts, place-links.controller.ts, place-links.service.ts, place-links.repository.ts
└── dto/{place-link-card.model.ts, pending-place-links.model.ts}
api/src/core/integrations/post-place-ref/
├── post-place-ref.port.ts
├── naver-map-link.ts       # 순수: 지도 주소에서 플레이스 ID 뽑기(실제 어댑터도 씀)
└── fake-post-place-ref.adapter.ts
api/src/core/integrations/place-search/{place-search.port.ts, naver-place.mapper.ts, fake-place-search.adapter.ts}  # telephone
api/src/accounts/stores/{stores.service.ts, stores.module.ts, dto/my-store.model.ts}
api/src/admin/ops/{commands/command-specs.ts, ops.service.ts, ops.module.ts}
api/test/place-links.e2e-spec.ts, api/test/db/place-links.db-spec.ts

app/lib/features/place_links/
├── domain/{place_link_card.dart, place_link_repository.dart}
├── data/api_place_link_repository.dart
└── presentation/{viewmodels/pending_place_links_view_model.dart,
                  widgets/{place_link_confirm_card.dart, pending_place_links_section.dart, place_link_confirm_sheet.dart}}
app/lib/features/store_onboarding/presentation/{pages/store_links_page.dart, viewmodels/store_links_view_model.dart}
```

## 설계와 다른 점 (계획이 정함)

1. **API 경로.** 설계 7.3의 `/store/place-links/...` 대신 기존 관례 `/stores/me/...`를 따른다. 경로는 `GET /stores/me/place-links/pending`, `POST /stores/me/place-links/:id/{confirm,reject,unlink}`다.
2. **A2 지도 링크의 플레이스 ID.** 설계 10장은 `StoreLinkResult.naverPlaceId`를 더하라고 한다. 이 계획은 `PostPlaceRefPort.naverPlaceIdOf`가 그 일을 한다. `StoreLinkPort` 모양은 바꾸지 않는다. Task 18의 실제 어댑터는 `naverPlaceIdOf`를 구현하면 된다. 설계 10장의 Task 18 줄은 이 계획이 끝날 때 한 줄로 고친다(Task 7 Step 9).
3. **게시글 목록 자리.** 게시글 목록 화면은 아직 없다. "실제 게시글 가져오기" 계획이 만든다. 이 계획은 대기 카드 묶음 위젯 `PendingPlaceLinksSection`과 그 ViewModel까지 만들고 시험한다. 화면에 놓는 일은 그 계획이 한다.

---

### Task 1: 정규화와 판정 순수 함수

**Files:**
- Create: `api/src/core/common/phone-digits.ts`(가게 모듈과 장소 검색 매퍼도 쓰므로 core에 둔다), `api/src/matching/place-links/place-normalize.ts`, `api/src/matching/place-links/place-score.ts`
- Test: `api/src/core/common/phone-digits.spec.ts`, `api/src/matching/place-links/place-normalize.spec.ts`, `api/src/matching/place-links/place-score.spec.ts`

**Interfaces:**
- Consumes: `SIDO_ABBREVIATIONS`는 지금 `naver-place.mapper.ts` 안의 `const`다. 이 Task에서 `export`만 더한다(다른 변경 없음). `PlaceRef`의 정의는 Task 3에 있다. 이 Task는 같은 모양의 `PlaceRefLike`를 `place-score.ts`에 직접 정의한다. Task 3은 `PlaceRef`를 이 타입과 호환되게 둔다.
- Produces (`place-normalize.ts`):
  - `nameCore(name: string): { core: string; branch: string | null }`
  - `compareNames(a: string, b: string): 'SAME' | 'SIMILAR' | 'DIFFERENT'` — 핵심끼리
  - `roadKey(address: string): { road: string; building: string } | null`
  - `compareRoads(a: string | null, b: string | null): 'SAME' | 'ROAD_ONLY' | 'CONFLICT' | 'UNKNOWN'`
  - `phoneDigits(raw: string | null): string | null` — `core/common/phone-digits.ts`에서 export하고, `place-normalize.ts`는 그것을 쓴다.
  - `distanceM(a: LatLng | null, b: LatLng | null): number | null` — 하버사인, 반지름 6,371,000. 한국 범위(위도 33~39, 경도 124~132) 밖은 null.
  - `mentionsHandle(handle: string | null, refHandles: string[]): boolean`
- Produces (`place-score.ts`):
  - `type PlaceAnchor = { storeId: string; name: string; roadAddress: string | null; latitude: number | null; longitude: number | null; phone: string | null; instagramHandle: string | null }`
  - `type PlaceRefLike = { name: string | null; roadAddress: string | null; latitude: number | null; longitude: number | null; phone: string | null; mentionedHandles: string[] }`
  - `type PlaceSignals = { refName: string | null; refAddress: string | null; distanceM: number | null; name: 'SAME' | 'SIMILAR' | 'DIFFERENT'; road: 'SAME' | 'ROAD_ONLY' | 'CONFLICT' | 'UNKNOWN'; phone: 'SAME' | 'NONE'; handle: boolean; franchise: boolean; rulesVersion: 1 }`
  - `type PlaceDecision = { result: 'AUTO' | 'CONFIRM' | 'NONE'; score: number | null; signals: PlaceSignals }` — 거부로 끝나면 `score`는 null이다.
  - `scorePlace(anchor: PlaceAnchor, ref: PlaceRefLike, ctx: { sameNameStoreExists: boolean }): PlaceDecision` — ID 단계는 다루지 않는다(Task 4).

- [ ] **Step 1: 정규화 실패 테스트 작성** (`place-normalize.spec.ts`)

```ts
it('strips spaces, brackets and a trailing branch word from a store name', () => {
  expect(nameCore('한그릇 라멘 성수점')).toEqual({ core: '한그릇라멘', branch: '성수점' });
  expect(nameCore('하루 카페(서울숲)')).toEqual({ core: '하루카페', branch: null });
});
it('does not treat a trade word such as 서점 as a branch', () => {
  expect(nameCore('하루 서점')).toEqual({ core: '하루서점', branch: null });
});
it('keeps a glued branch word such as 한그릇라멘성수점 inside the core', () => {
  expect(nameCore('한그릇라멘성수점').branch).toBeNull();
});
it('calls names similar when the shorter core of three or more letters is inside the longer', () => {
  expect(compareNames('한그릇라멘 성수', '한그릇 라멘 성수점')).toBe('SIMILAR');
  expect(compareNames('라멘', '한그릇 라멘')).toBe('DIFFERENT');
});
it('reads road name and building number and ignores the unit detail', () => {
  expect(roadKey('서울 성동구 성수이로 100 2층 (성수동2가)')).toEqual({ road: '성수이로', building: '100' });
  expect(compareRoads('서울특별시 성동구 성수이로 100', '성수이로 120')).toBe('ROAD_ONLY');
  expect(compareRoads('서울숲2길 10', '아차산로 33')).toBe('CONFLICT');
  expect(compareRoads(null, '아차산로 33')).toBe('UNKNOWN');
});
it('treats +82 and 0-prefixed phone numbers as the same digits', () => {
  expect(phoneDigits('+82 2-1234-5678')).toBe('0212345678');
  expect(phoneDigits('123')).toBeNull();
});
it('returns no distance when either point is missing or outside Korea', ...);
it('matches a handle mention case-insensitively but not as a prefix of a longer handle', ...);
```

- [ ] **Step 2: 실패 확인** — Run: `cd api && yarn jest src/matching/place-links/place-normalize.spec.ts`. Expected: FAIL(모듈 없음).
- [ ] **Step 3: `place-normalize.ts` 구현**
  - 규칙은 설계 5.1~5.6 그대로다.
  - `roadKey` 정규식: `/([가-힣A-Za-z0-9]+(?:로|길))\s*(\d+(?:-\d+)?)/`. 시·도 줄임말과 괄호를 먼저 정리하고 첫 일치를 쓴다.
  - 이름 기호 목록: `·・.,'"&-_/!~|`.
  - 지점 라벨 조건: 마지막 마디가 "점"으로 끝나고, 12자 이하이고, 업종 낱말 목록에 없다.
- [ ] **Step 4: 통과 확인** — 같은 명령, PASS.
- [ ] **Step 5: 판정 실패 테스트 작성** (`place-score.spec.ts`)
  - 설계 6.4의 기준 가게 둘(`한그릇 라멘 성수점`, `하루 카페`)을 `PlaceAnchor`로 둔다.
  - 6.4 표의 #3~#15와 #7a를 `it.each(CASES)('decides case %s', ...)`로 만든다. #1·#2는 ID 단계라 Task 4에서 시험한다.
  - 결과는 늘 비교한다. 점수는 표에 값이 있는 줄만 비교한다.
  - `sameNameStoreExists`는 모두 false로 둔다. `한그릇 라멘 성수점`은 지점 라벨만으로 프랜차이즈 상황이다.
  - 2-B 반영 값: #6 → CONFIRM 60, #7 → AUTO 85, #7a → NONE, #8 → NONE.

```ts
it('never auto-links without coordinates within 100m or the same road address', () => {
  // 이름 30 + 전화 25 + 언급 20 = 75 → CONFIRM, 그리고 위치 근거 없는 85점 경우도 CONFIRM
});
it('rejects a different branch even when everything else matches', ...);       // #5
it('treats a same-name public store as a franchise even without a branch label', () => {
  // 하루 카페, ctx.sameNameStoreExists = true, 좌표 없음·도로명 없음 → NONE
});
it('does not lower the score when only the phone number differs', ...);        // #11 = 55
it('clamps the total between 0 and 100', ...);
```

- [ ] **Step 6: 실패 확인** — Run: `cd api && yarn jest src/matching/place-links/place-score.spec.ts`. Expected: FAIL.
- [ ] **Step 7: `scorePlace` 구현**
  - 순서는 설계 6.2의 2~5이고, 프랜차이즈 검사(6.3)는 거부 조건 안에 넣는다.
  - `signals`는 늘 채운다. 거부일 때도 화면·로그 근거로 쓰기 때문이다.
- [ ] **Step 8: 통과 확인** — Run: `cd api && yarn lint && yarn jest src/matching/place-links`. Expected: PASS.
- [ ] **Step 9: Commit** — `feat: 게시글과 가게를 맞추는 정규화와 점수 판정 추가`

---

### Task 2: 연결 표 마이그레이션과 저장소

**Files:**
- Modify: `api/prisma/schema.prisma`(`StorePlaceLink`, enum 셋, `Store.placeLinks`, `Store.placePhone`, `User`에 역관계)
- Create: `api/prisma/migrations/<ts>_store_place_links/migration.sql`(설계 8.1 SQL 그대로), `api/src/matching/place-links/place-links.repository.ts`
- Test: `api/test/db/place-links.db-spec.ts`

**Interfaces:**
- Produces (`PlaceLinksRepository`, Prisma enum 타입 `PlaceLinkSource`·`PlaceMatchMethod`·`PlaceLinkStatus` 사용):
  - `findByKey(storeId: string, source: PlaceLinkSource, externalId: string): Promise<StorePlaceLink | null>`
  - `findLinkedElsewhere(source: PlaceLinkSource, externalId: string, storeId: string): Promise<boolean>`
  - `upsert(row: { storeId; source; externalId; method; status; score: number | null; signals: PlaceSignals | null; evidenceUrl: string | null; confirmedBy: string | null; confirmedAt: Date | null }): Promise<StorePlaceLink | 'LINKED_ELSEWHERE'>`
    - `(store_id, source, external_id)`로 고쳐 쓴다.
    - `LINKED` 부분 유니크 위반(P2002, 인덱스 `store_place_links_linked_external_key`)은 `'LINKED_ELSEWHERE'`로 돌려준다.
  - `findOwned(id: string, storeId: string): Promise<StorePlaceLink | null>`
  - `listPending(storeId: string, limit: number): Promise<StorePlaceLink[]>` — `created_at` 최신순.
  - `revokeOwnerMapLinks(storeId: string): Promise<void>` — `NAVER_PLACE` + `OWNER_LINK` + `LINKED` → `REVOKED`.
  - `revokeAllForStore(storeId: string): Promise<void>` — `LINKED`·`PENDING` → `REVOKED`.
  - `existsOtherPublishedSameName(storeId: string, namePrefix: string): Promise<string[]>`
    - `status='PUBLISHED' AND deleted_at IS NULL AND id <> storeId`인 가게 중 이름이 `namePrefix`로 시작하는 것의 `name`을 돌려준다. 최대 50개.
    - 핵심 비교는 서비스가 `nameCore`로 한다.

- [ ] **Step 1: 실패하는 DB 테스트 작성**

```ts
it('allows a place to be LINKED to one store only', ...);                 // 둘째 upsert → 'LINKED_ELSEWHERE'
it('allows the same place to be PENDING for two stores', ...);
it('keeps one row per store and place and updates it in place', ...);
it('rejects a score outside 0..100 and an empty external id', ...);       // CHECK 제약
it('lists pending rows newest first for the given store only', ...);
it('finds same-name published stores but not the store itself or drafts', ...);
```

- [ ] **Step 2: 실패 확인** — 조율 세션에 DB 사용을 허락받은 뒤 Run: `cd api && yarn test:db test/db/place-links.db-spec.ts`. Expected: FAIL.
- [ ] **Step 3: 스키마·마이그레이션·저장소 구현**
  - 마이그레이션 SQL은 설계 8.1 그대로다. `public.`을 쓰지 않는다.
  - `schema.prisma`의 `StorePlaceLink` 위에 부분 유니크 인덱스를 설명하는 주석을 단다. 기존 관례와 같다.
  - Run: `cd api && npx prisma generate`.
- [ ] **Step 4: 통과 확인** — Run: `cd api && yarn lint && yarn test && yarn test:db test/db/place-links.db-spec.ts`. Expected: PASS. 끝나면 DB를 반납한다.
- [ ] **Step 5: Commit** — `feat: 가게와 외부 장소의 연결 표와 가게 전화번호 칸 추가`

---

### Task 3: 글 읽기 포트와 가짜 구현

**Files:**
- Create: `api/src/core/integrations/post-place-ref/{post-place-ref.port.ts, naver-map-link.ts, fake-post-place-ref.adapter.ts}`
- Modify: `api/src/core/integrations/integrations.module.ts`(`PostPlaceRefPort` 제공, `POST_PLACE_REF_ADAPTER`), `api/src/core/config/env.ts`(`POST_PLACE_REF_ADAPTER!: 'fake' | 'real'`, `DEV_DEFAULT_ADAPTER_KEYS`에 더함), `api/src/core/config/env.spec.ts`, `api/.env.example`
- Test: `api/src/core/integrations/post-place-ref/{naver-map-link.spec.ts, fake-post-place-ref.adapter.spec.ts}`

**Interfaces:**
- Produces:
  - 포트 타입은 설계 9.2 그대로다: `PlaceRefSource`, `PlaceRef`, `PostToRead`, `PostPlaceRefError`, `abstract class PostPlaceRefPort { extract(post: PostToRead): Promise<PlaceRef[]>; naverPlaceIdOf(mapLink: string): Promise<string | null> }`.
    - `PostToRead`의 인스타 갈래는 지금 `InstagramPost`를 그대로 받는다. 위치 칸은 Task 21이 더한다.
    - `PlaceRef`는 Task 1의 `PlaceRefLike`에 `source`와 `externalId`를 더한 모양이다.
  - `naver-map-link.ts`: `naverPlaceIdFromUrl(url: string): string | null` — `https`이고 호스트가 `map.naver.com`, `m.place.naver.com`, `pcmap.place.naver.com` 중 하나일 때, 경로의 `/place/(\d{1,20})` 또는 `/{업종}/(\d{1,20})`를 뽑는다. 실제 어댑터도 리다이렉트 끝에서 이것을 쓴다.
  - `FakePostPlaceRefAdapter`: 설계 9.2의 견본 규칙 그대로다.
    - `place-auto`·`place-confirm`·`place-other`·`place-none`·`place-fail`.
    - `naver.me`는 sha256 앞 8자리를 10진수로 바꾼 값 앞에 `1`을 붙인다.
    - `naver.me/place-auto`는 견본 ID `1000000001`이다.
    - 견본 가게는 `FakePlaceSearchAdapter`의 `한그릇 라멘 성수점`과 같은 이름·주소·좌표, 전화 `0212345678`이다.

- [ ] **Step 1: 실패 테스트 작성**

```ts
it('reads the place id from an entry, mobile and pc place address', ...);
it('returns null for a search address or a host outside the list', ...);   // map.naver.com/p/search/…, evil.com
it('returns the sample place with its naver id for a place-auto link', ...);
it('returns a similar name 40m away without an id for a place-confirm link', ...);
it('returns the 합정 branch for a place-other link', ...);
it('returns an empty list for place-none and throws unavailable for place-fail', ...);
it('gives different place ids for different naver.me links', ...);
it('rejects startup in production when POST_PLACE_REF_ADAPTER is fake', ...);  // env.spec의 기존 패턴
```

- [ ] **Step 2: 실패 확인** — Run: `cd api && yarn jest src/core/integrations/post-place-ref src/core/config`. Expected: FAIL.
- [ ] **Step 3: 구현**
  - 모듈의 `real` 분기는 `AppError('INTERNAL', 'POST_PLACE_REF_ADAPTER=real은 아직 없어요.')`를 던진다. 실제 어댑터는 Task 18·21에서 만든다. 다른 연동과 같다.
- [ ] **Step 4: 통과 확인** — Run: `cd api && yarn lint && yarn test`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat: 게시글에서 장소 정보를 뽑는 포트와 가짜 구현 추가`

---

### Task 4: 연결 서비스와 확인 카드 API

**Files:**
- Create: `api/src/matching/place-links/{place-links.service.ts, place-links.controller.ts, place-links.module.ts, dto/place-link-card.model.ts, dto/pending-place-links.model.ts}`
- Modify: `api/src/app.module.ts`(모듈 등록), `api/openapi.json`(생성)
- Test: `api/src/matching/place-links/place-links.service.spec.ts`(손으로 쓴 `FakePlaceLinksRepository`), `api/test/place-links.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 1 `scorePlace`·`nameCore`, Task 2 저장소, Task 3 `PlaceRef`.
- Produces (`PlaceLinksService`, 모듈이 export):
  - `matchPost(input: { anchor: PlaceAnchor; refs: PlaceRef[]; postUrl: string }): Promise<{ result: 'AUTO' | 'CONFIRM' | 'NONE'; linkId: string | null }>`
    - 카드마다 다음 순서로 판정한다.
      1. ID 단계: 이 가게에 `LINKED` → AUTO. 다른 가게에 `LINKED` → NONE. 이 가게에 `REJECTED`·`REVOKED` → NONE.
      2. 그 밖에는 `scorePlace`로 판정한다. 프랜차이즈 여부는 `existsOtherPublishedSameName` 결과를 `nameCore`로 비교해 정한다.
    - 결과를 고르는 규칙은 P14다. AUTO가 있으면 최고점 하나만 쓴다. ID AUTO가 점수 AUTO보다 먼저다. AUTO가 없으면 CONFIRM 중 최고점 하나를 `PENDING`으로 남긴다.
    - 외부 ID: 고른 카드에 ID가 있으면 `(source, externalId)`, 없으면 `('POST_URL', postUrl)`.
    - 저장: 점수 AUTO는 `LINKED`·`SCORE_AUTO`, CONFIRM은 `PENDING`·`CONFIRM_CARD`다. `evidenceUrl = postUrl`.
    - 이미 있는 `PENDING` 줄을 다시 만나면 점수와 `signals`를 새 판정으로 고쳐 쓴다(P15).
    - 저장이 `'LINKED_ELSEWHERE'`면 NONE이다.
  - `setOwnerMapLink(storeId: string, userId: string, naverPlaceId: string | null): Promise<void>`
    - 예전 `OWNER_LINK`를 `revokeOwnerMapLinks`로 `REVOKED`한다.
    - id가 있으면 `NAVER_PLACE`·`OWNER_LINK`·`LINKED`·`confirmedBy=userId`·`confirmedAt=clock.now()`로 upsert한다. 같은 줄이 `REJECTED`·`REVOKED`여도 되살린다(P15).
    - `'LINKED_ELSEWHERE'`면 `logger.warn('place_link_conflict', { storeId, source })`만 남긴다. 주소는 남기지 않는다.
  - `answer(userId: string, linkId: string, action: 'confirm' | 'reject' | 'unlink'): Promise<PlaceLinkCardModel>`
    - 내 가게의 줄이 아니면 404다.
    - 같은 답을 다시 보내면 200이다. 반대 답이면 409 `이미 답한 확인이에요.`
    - confirm이 `'LINKED_ELSEWHERE'`면 409 `다른 가게에 이미 연결된 곳이에요.`이고, 줄은 `PENDING`으로 둔다.
    - unlink는 `LINKED`이면서 방법이 `SCORE_AUTO`나 `CONFIRM_CARD`인 줄만 받는다. 그 밖은 409다(문구 `이 연결은 여기서 뗄 수 없어요.`, 캔버스 밖 최소 문구).
  - `listPending(userId: string): Promise<PendingPlaceLinksModel>` — 최대 20개. `PendingPlaceLinksModel = { items: PlaceLinkCardModel[] }`.
  - `revokeAllForStore(storeId: string): Promise<void>` — 탈퇴(계획 9번 Task 25)가 부른다(P13).
  - `PlaceLinkCardModel`은 설계 7.3 그대로다. `{ id, status: 'PENDING' | 'LINKED' | 'REJECTED', refName, refAddress, postUrl, storeName }`. `REVOKED`는 카드로 내지 않는다.
- 컨트롤러는 `@Controller('stores/me/place-links')`이고 `STORE` 역할만 받는다. 다른 역할은 403이다.
  - `GET pending`, `POST :id/confirm`, `POST :id/reject`, `POST :id/unlink`. 셋 다 200이다.
  - `:id`는 `ParseUUIDPipe`로 받는다.

- [ ] **Step 1: 서비스 실패 테스트 작성**

```ts
it('auto-links a post whose place id is already linked to the store', ...);           // 6.4 #1, 새 줄 없음, linkId = 그 줄
it('refuses a place id already linked to another store', ...);                         // #2
it('saves a first-seen place id after an automatic match and reuses it next time', ...);
it('does not ask again about a post the owner rejected or an operator revoked', ...);
it('keeps only the best card of a multi-place post and makes no pending card when one auto-links', ...);
it('reuses the pending row and turns it into a link when a later read auto-matches', ...);
it('stores a POST_URL row when the post has no place id', ...);
it('revives a rejected naver place row when the owner enters that map link', ...);
it('logs place_link_conflict without the address when the map link belongs to another store', ...);
it('lets only the owning advertiser confirm or reject a pending card', ...);
it('returns 409 for the opposite answer and 200 for the same answer again', ...);
it('turns a confirm into a conflict when another store linked the place meanwhile', ...);
it('unlinks an automatic link and refuses to unlink an owner map link', ...);
it('revokes linked and pending rows when the store is withdrawn', ...);
```

- [ ] **Step 2: 실패 확인** — Run: `cd api && yarn jest src/matching/place-links/place-links.service.spec.ts`. Expected: FAIL.
- [ ] **Step 3: 서비스·DTO·컨트롤러·모듈 구현**
- [ ] **Step 4: e2e 실패 테스트 작성** (`place-links.e2e-spec.ts`, 기존 `test/helpers`로 광고주 둘과 크리에이터 하나를 만든다)

```ts
it('lists only my pending cards', ...);
it('returns 404 when another advertiser answers my card', ...);
it('returns 403 for a creator', ...);
it('confirms a card and then refuses the opposite answer with 409', ...);
```

- [ ] **Step 5: 통과 확인** — DB 허락 뒤 Run: `cd api && yarn lint && yarn test && yarn test:e2e test/place-links.e2e-spec.ts`. Expected: PASS. 이어서 `./scripts/gen-api.sh`로 `openapi.json`을 갱신한다.
- [ ] **Step 6: Commit** — `feat: 게시글 가게 연결 서비스와 확인 카드 API 추가`

---

### Task 5: 가게 쪽 연결 (전화번호, A2 지도 링크, A2 후기 글)

**Files:**
- Modify:
  - `api/src/core/integrations/place-search/place-search.port.ts`(`PlaceCandidate.telephone: string | null`)
  - `naver-place.mapper.ts`(`telephone` → Task 1의 `core/common/phone-digits.ts`의 `phoneDigits`. 정규화 규칙을 한 곳에만 둔다.)
  - `fake-place-search.adapter.ts`(견본에 전화. `한그릇 라멘 성수점` = `0212345678`, 나머지 일부는 빈 값)
  - `api/src/accounts/stores/stores.service.ts`, `stores.module.ts`(`PlaceLinksModule`·`PostPlaceRefPort` 사용), `dto/my-store.model.ts`
- Test: `stores.service.spec.ts`, `naver-place.mapper.spec.ts`, `api/test/stores*.e2e-spec.ts` 중 A2 분석을 다루는 기존 파일

**Interfaces:**
- Consumes: Task 3 `PostPlaceRefPort`, Task 4 `PlaceLinksService.{matchPost,setOwnerMapLink}`.
- Produces:
  - `AnalyzeStoreLinksResultModel`에 `placeLinkCard: PlaceLinkCardModel | null`을 더한다. A2 후기 글이 CONFIRM일 때만 값이 있다.
  - `createFromNaver`가 `placePhone: phoneDigits(chosen.telephone)`을 저장한다.
  - 사장님이 `address`를 고치는 모든 길(`PATCH /stores/me`, 직접 입력)이 `latitude`·`longitude`·`placePhone`을 함께 null로 만든다.
- `analyze`의 흐름(저장 뒤)
  - `NAVER_MAP` 링크
    - 있으면 `naverPlaceIdOf(url)` → `setOwnerMapLink(storeId, userId, id)`를 부른다.
    - 링크가 빠졌으면 `setOwnerMapLink(storeId, userId, null)`을 부른다.
  - `REVIEW_POST` 링크
    - 있으면 `extract({ platform: 'NAVER_BLOG' | 'TISTORY', url })`를 부른다. 플랫폼은 호스트로 고른다.
    - 그다음 가게의 `PlaceAnchor`로 `matchPost`를 부른다. `instagramHandle`은 같은 저장의 `INSTAGRAM` 링크에서 `instagramHandleOf`로 꺼낸다.
    - CONFIRM이면 카드를 응답에 싣는다.
  - `PostPlaceRefError`나 `naverPlaceIdOf` 실패는 분석 결과를 막지 않는다. 연결만 건너뛰고 분류를 로그에 남긴다. 링크 저장은 지금처럼 이어 간다.

- [ ] **Step 1: 실패 테스트 작성**

```ts
it('stores the place phone from a naver candidate and never returns it in the API', ...);
it('clears coordinates and place phone when the owner edits the address', ...);
it('links the naver place id from the A2 map link as an owner link', ...);
it('revokes the owner link when the A2 map link is removed', ...);
it('returns a confirm card when the A2 review post only partly matches', ...);   // 가짜 place-confirm 주소
it('keeps the analysis result when reading the review post fails', ...);          // place-fail
// naver-place.mapper.spec.ts
it('keeps only digits of the telephone and drops an unusable one', ...);
```

- [ ] **Step 2: 실패 확인** — Run: `cd api && yarn jest src/accounts/stores src/core/integrations/place-search`. Expected: FAIL.
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — DB 허락 뒤 Run: `cd api && yarn lint && yarn test && yarn test:e2e && yarn test:db`. Expected: PASS. `./scripts/gen-api.sh` 뒤 `git status`에 `openapi.json`과 생성 클라이언트만 바뀌어야 한다.
- [ ] **Step 5: Commit** — `feat: A2 지도 링크와 후기 글을 가게 연결에 잇고 가게 전화번호를 저장`

---

### Task 6: 운영 명령

**Files:**
- Modify: `api/src/admin/ops/commands/command-specs.ts`, `api/src/admin/ops/ops.service.ts`, `api/src/admin/ops/ops.module.ts`(`PlaceLinksModule` import), `PlaceLinksService`(운영용 두 메서드)
- Test: `api/src/admin/ops/ops.service.spec.ts`, `api/src/admin/ops/ops-args.spec.ts`

**Interfaces:**
- Produces:
  - 명령 `place-link-revoke`: `--link <uuid>`. `LINKED`·`PENDING` → `REVOKED`.
  - 명령 `place-link-link`: `--store <uuid> --source <text, choices: NAVER_PLACE|KAKAO_PLACE|GOOGLE_PLACE|INSTAGRAM_LOCATION|POST_URL> --external <text>`. `OPERATOR`·`LINKED`로 upsert하고 `REJECTED`·`REVOKED`도 되살린다. 다른 가게에 `LINKED`면 실패 문구 `다른 가게에 이미 연결된 곳이에요.`
  - 둘 다 읽기 전용이 아니다. `--operator`·`--reason`이 필수이고 `ops_audit_logs`에 한 줄을 남긴다. 기존 명령 관례와 같다.
  - `PlaceLinksService.revokeByOperator(linkId: string): Promise<void>`, `linkByOperator(storeId: string, source: PlaceLinkSource, externalId: string): Promise<void>`.

- [ ] **Step 1: 실패 테스트 작성**

```ts
it('revokes a place link and writes an audit row', ...);
it('links a place for a store as an operator and revives a rejected row', ...);
it('refuses to link a place already linked to another store', ...);
it('requires --operator and --reason for both place link commands', ...);
```

- [ ] **Step 2: 실패 확인** — Run: `cd api && yarn jest src/admin/ops`. Expected: FAIL.
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — Run: `cd api && yarn lint && yarn test`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat: 가게 연결을 고치는 운영 명령 추가`

---

### Task 7: 앱의 확인 카드 (A2 시트, 게시글 목록용 묶음)

**Files:**
- Create: `app/lib/features/place_links/domain/{place_link_card.dart, place_link_repository.dart}`, `data/api_place_link_repository.dart`, `presentation/viewmodels/pending_place_links_view_model.dart`, `presentation/widgets/{place_link_confirm_card.dart, pending_place_links_section.dart, place_link_confirm_sheet.dart}`
- Modify: `app/lib/features/store_onboarding/domain/{my_store.dart, store_repository.dart}`(분석 결과의 `placeLinkCard`), `data/api_store_repository.dart`, `presentation/viewmodels/store_links_view_model.dart`, `presentation/pages/store_links_page.dart`, 생성 클라이언트(`./scripts/gen-api.sh`)
- Test: `app/test/features/place_links/{place_link_confirm_card_test.dart, pending_place_links_view_model_test.dart}`, `app/test/features/store_onboarding/store_links_page_test.dart`(기존 파일에 더함)

**Interfaces:**
- Consumes: Task 4 API, Task 5 `AnalyzeStoreLinksResultModel.placeLinkCard`.
- Produces:
  - `class PlaceLinkCard { final String id; final PlaceLinkStatus status; final String? refName; final String? refAddress; final String postUrl; final String storeName; }`, `enum PlaceLinkStatus { pending, linked, rejected }`.
  - `abstract class PlaceLinkRepository { Future<List<PlaceLinkCard>> pending(); Future<PlaceLinkCard> confirm(String id); Future<PlaceLinkCard> reject(String id); Future<PlaceLinkCard> unlink(String id); }`. 구현은 `ApiPlaceLinkRepository`, 시험은 `FakePlaceLinkRepository`다.
  - `PendingPlaceLinksViewModel extends AsyncNotifier<List<PlaceLinkCard>>`: `answer(String id, bool yes)`. 답한 카드는 목록에서 빠진다. 409는 기존 오류 해석기(`api_error.dart`)의 서버 문구를 그대로 스낵바로 보인다.
  - `PlaceLinkConfirmCard({required PlaceLinkCard card, required void Function(bool yes) onAnswer})`. 문구는 Global Constraints 그대로이고, `글 보기`는 외부 브라우저로 `postUrl`을 연다. 기존 `url_launcher` 사용처를 따른다.
  - `PendingPlaceLinksSection()`: 대기 카드가 없으면 아무것도 그리지 않는다. 있으면 최신 3개를 보인다. 게시글 목록 화면에 놓는 일은 게시글 가져오기 계획이 한다.
  - `showPlaceLinkConfirmSheet(BuildContext, PlaceLinkCard)`: A2 제출 결과에 카드가 있으면, 다음 화면으로 가기 전에 띄운다. 답하거나 닫으면 원래 흐름(A3)으로 간다. 닫으면 대기로 남는다.

- [ ] **Step 1: 실패 위젯·ViewModel 테스트 작성**

```dart
testWidgets('shows the post place and my store and sends yes', ...);
testWidgets('shows 주소 없음 when the post has no address', ...);
testWidgets('draws nothing when there is no pending card', ...);
test('removes a card after it is answered', ...);
test('keeps the card and shows the server message on 409', ...);
testWidgets('shows the confirm sheet after A2 when the analysis returns a card', ...);
testWidgets('goes on to the page preview after the sheet is closed', ...);
```

- [ ] **Step 2: 실패 확인** — Run: `cd app && flutter test test/features/place_links test/features/store_onboarding/store_links_page_test.dart`. Expected: FAIL.
- [ ] **Step 3: 구현** — 카드 모양은 기존 카드 위젯과 `core/theme` 토큰을 쓴다. 새 색·모양 값을 만들지 않는다.
- [ ] **Step 4: 통과 확인** — Run: `cd app && flutter analyze && flutter test`. Expected: PASS(경고 0).
- [ ] **Step 5: 시뮬레이터 확인**
  - 서버를 3100번으로 띄운다(가짜 어댑터).
  - iPhone 15 Pro `A45ED678`에서 광고주로 A2에 체험단 후기 글 `https://blog.naver.com/coratest/place-confirm1`을 넣고 제출한다.
  - 시트가 뜨는지, `맞아요`를 누른 뒤 A3로 가는지 본다.
  - 라이트·다크 스크린샷을 `.superpowers/sdd/2026-12-02-post-import-place-matching/`에 남긴다.
- [ ] **Step 6: 소유자 문구 확인** — 캔버스 밖 화면이므로 스크린샷과 문구 목록을 조율 세션에 보낸다(설계 7.2). 답을 기다리는 동안 다음 단계로 가도 된다. 문구가 바뀌면 고쳐서 다시 커밋한다.
- [ ] **Step 7: Commit** — `feat: 게시글 가게 확인 카드와 A2 확인 시트 추가`
- [ ] **Step 8: 전체 확인** — DB 허락 뒤 Run: `cd api && yarn lint && yarn test && yarn test:e2e && yarn test:db`, `cd app && flutter analyze && flutter test`. 그 뒤 `./scripts/gen-api.sh`를 돌리고 `git status`에 변경이 없어야 한다.
- [ ] **Step 9: 설계 문서 한 줄 고침**
  - 설계 10장 Task 18 첫 줄을 "`PostPlaceRefPort.naverPlaceIdOf`를 실제로 구현한다(리다이렉트 끝에서 `naverPlaceIdFromUrl`)"로 바꾼다.
  - 7.3 경로를 `/stores/me/place-links/...`로 바꾼다.
  - Commit: `docs: 게시글 가게 맞추기 설계를 구현 경로에 맞춤`

---

## 완료 기준

- 커밋마다 시험이 통과한다: `cd api && yarn lint && yarn test`. DB를 바꾼 Task는 `yarn test:db`·`yarn test:e2e`, 앱을 바꾼 Task는 `flutter analyze && flutter test`.
- 설계 6.4 표(2-B 반영)의 모든 줄이 `place-score.spec.ts`에 있다.
- A2 확인 시트를 iPhone 15 Pro에서 라이트·다크로 확인했고, 스크린샷을 소유자에게 보냈다.
- `POST_PLACE_REF_ADAPTER=fake`인 운영 환경은 시작을 거부한다.

## 이 계획이 하지 않는 것

- 실제 `PostPlaceRefPort` 어댑터(네이버 블로그·티스토리 페이지 읽기, 인스타 위치): 계획 9번 Task 18·21.
- 게시글 표, 게시글 목록 화면, 게시글을 찾는 주기 작업: "실제 게시글 가져오기" 계획.
- 탈퇴 정리에서 `revokeAllForStore`를 부르는 일: 계획 9번 Task 25(메서드는 Task 4가 만든다).
- 1:N 식별, 지오코딩, 카카오·구글 API 호출, 크리에이터 대표 게시물의 가게 연결.
