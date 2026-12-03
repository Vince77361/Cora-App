# 게시글의 가게 맞추기 (실제 게시글 가져오기) 설계

- 날짜: 2026-12-02
- 상태: **소유자 승인 (2026-12-02, 1분 무응답 기본 승인).** 방향 1~6은 소유자가 12/2에 정했다(추천안). 15장의 질문 셋도 추천안(1-A, 2-B, 3-A)으로 정해졌다. 처음 기준값은 이 문서가 정하고 "Ruling"으로 표시했다. 계획 작성과 구현은 아직 하지 않는다.
- 우선 규칙: `2026-11-11-collaboration-common-model.md`. 관련 설계는 `2026-11-23-store-naver-onboarding-design.md`(4.4 중복 방지 키), `2026-11-25-meeting-1123-discovery-profile-design.md`(5-2 블로그 가져오기), `2026-11-23-sns-metrics-tracking-design.md`(연결 계정·게시물 주소), `2026-11-11-integrations-launch-design.md`.
- 실행 계획에서 고칠 곳: `docs/superpowers/plans/2026-11-11-integrations-launch.md` Task 18·21(10장).

## 1. 목적

실제 게시글 가져오기는 네이버 블로그, 티스토리, 인스타그램, 체험단 후기 글에서 게시글을 읽는다. 출처마다 가게를 가리키는 방식이 다르다.

- 지도 카드의 장소 ID를 싣는 글이 있다(네이버 지도, 카카오맵, 구글 지도).
- 위치 태그를 싣는 글이 있다(인스타그램).
- 글자로만 가게를 말하는 글도 있다.

이 문서는 게시글 하나가 Cora의 광고주 가게 하나(`Store`, 화면 이름 '광고주')를 가리키는지 판정하는 규칙을 정한다. 판정 결과를 남기는 연결 표도 정한다.

이 설계가 지키려는 것은 하나다. **잘못 붙는 것이 못 붙는 것보다 나쁘다.** 다른 가게의 글이 내 가게 글로 보이면 사장님이 숫자와 후기를 잘못 믿는다. 협업 증빙이 엉뚱한 가게로 가기도 한다. 그래서 자동 연결 기준은 높게 잡는다. 애매하면 사람에게 묻는다.

## 2. 범위

**범위 안**
- **판정 함수.** 게시글에서 뽑은 장소 정보(`PlaceRef`)와 가게 하나의 기준 정보(`PlaceAnchor`)를 받아 `AUTO`·`CONFIRM`·`NONE` 중 하나를 낸다(5·6장). 외부 호출이 없는 순수 함수다.
- **연결 표 `store_place_links`.** 가게와 외부 장소 ID 또는 게시글 주소의 연결을 남긴다. 확인 대기와 거절도 이 표에 남는다(8장).
- **기준 ID 얻기.** A2 네이버 지도 링크에서 가게의 네이버 플레이스 ID를 얻는다(4.1).
- **글에서 장소 정보 뽑기.** 포트 `PostPlaceRefPort`와 가짜 구현 `FakePostPlaceRefAdapter`(9장).
- **확인 카드의 서버 API와 앱 카드 하나**(7장).
- **가게 전화번호 칸 `stores.place_phone`.** 전화번호 신호에 쓴다. 네이버 지역 검색에서 채운다(5.4).

**범위 밖 (다른 계획이나 나중)**
- 게시글을 어디서 찾고 어떤 표에 저장하고 어느 화면에 보이는지. 이것은 "실제 게시글 가져오기" 계획이 정한다. 이 문서는 그 계획이 부를 함수와 표만 준다.
- **모든 가게 중에서 "이 글은 어느 가게 글인가"를 찾는 일(1:N 식별).** 첫 출시는 "이 글이 가게 S의 글인가"만 판정한다(1:1 검증). 호출하는 쪽이 늘 가게를 안다. 근거는 Ruling P1.
- 크리에이터의 대표 게시물(`featured_posts`)에 가게를 붙이는 일.
- 주소를 좌표로 바꾸는 지오코딩. 링크 분석이나 직접 입력으로 만든 가게는 좌표가 없고, 그대로 둔다(Ruling P9).
- 구글 Places API와 카카오 로컬 API 호출. 글에 든 정보만 쓴다(Ruling P8).
- 체험단 플랫폼(레뷰 등)의 목록 수집. 체험단 후기 글은 사장님이 A2에 넣은 블로그·티스토리 주소만 다룬다.
- 기존 `stores.naver_place_key`(중복 등록 방지 해시)는 바꾸지 않는다.

## 3. 지금 코드에서 이 설계가 붙는 곳

| 곳 | 지금 | 이 설계와의 관계 |
|---|---|---|
| `Store`(`api/prisma/schema.prisma`) | `address`(도로명, 없으면 지번), `latitude`·`longitude`(네이버로 찾았을 때만 있음. 사장님이 주소를 고치면 null), `naverPlaceKey`, `name` | 기준 정보(`PlaceAnchor`)의 출처다. **전화번호 칸이 없다** → `place_phone`을 더한다(5.4). |
| `naverPlaceKey`(`core/integrations/place-search/place-key.ts`) | `sha256("naver-local|이름|주소")`의 앞 32자. 코드 주석대로 **네이버 지역 검색 응답에는 장소 고유 ID가 없다** | **네이버 플레이스 ID가 아니다.** 그래서 지금 가게에는 ID로 맞출 기준이 없다. 기준 ID는 A2 지도 링크에서 새로 얻는다(4.1, 소유자 결정 1-A). |
| `naver-place.mapper.ts` `toCandidate` | 응답의 `telephone`을 버린다. `branchLabelOf`가 이름 끝 "…점"을 지점으로 뗀다. `parseCoordinate`·`splitAddress`·`SIDO_ABBREVIATIONS`가 있다 | `PlaceCandidate`에 `telephone`을 더해 `place_phone`을 채운다. 지점 떼기와 주소 정규화는 이 파일의 함수를 다시 쓴다(5장). |
| `accounts/stores/source-link-rules.ts` | `NAVER_MAP` 호스트는 `naver.me`·`map.naver.com`, `REVIEW_POST`는 네이버 블로그와 `*.tistory.com`. `instagramHandleOf`가 가게 인스타 아이디를 꺼낸다 | 지도 링크에서 플레이스 ID를 뽑는 함수를 더한다(4.1). 가게 인스타 아이디는 언급 신호에 쓴다(5.6). |
| A2 입력란 셋(`app/.../store_onboarding/presentation/pages/store_links_page.dart`) | 네이버 지도, 체험단 후기 글(선택), 인스타그램(선택). `StoreSourceLink`로 저장한다 | 네이버 지도 → 기준 ID(4.1). 체험단 후기 글 → 판정해 연결(4.3). 인스타그램 → 언급 신호의 아이디. |
| `core/integrations/store-link`(`StoreLinkPort.analyze`) | 가짜 구현만 있다. 결과에 장소 ID가 없다 | 결과에 `naverPlaceId`를 더한다(Task 18, 10장). |
| `core/integrations/blog-feed`(`BlogFeedPort`, `safe-get.ts`, `naver-hosts.ts`) | RSS 목록. 본문을 담지 않는다. SSRF를 막는 안전한 GET이 있다 | 실제 `PostPlaceRefPort`는 글 페이지를 `safe-get`으로 읽는다(9장). |
| `core/integrations/instagram`(`InstagramPost`) | id, 종류, 캡션, 썸네일뿐이다. 위치 정보가 없다 | 위치·태그 칸을 더한다. Graph API가 주는지는 [확인 필요](10장 Task 21). |
| `matching/blog-import`, `matching/instagram` | 크리에이터 본인 글을 대표 게시물로 가져온다. 가게와 연결하지 않는다 | 이번 범위 밖이다(2장). 같은 판정 함수를 나중에 쓸 수 있게 판정을 순수 함수로 둔다. |
| `core/integrations/platform-metrics`(`sns-post-url.ts`) | 협업 게시물 주소를 정규화하고 소유를 확인한다 | 게시글 주소를 정규화할 때 이 규칙을 따른다(`POST_URL`의 `external_id`, 8장). |

## 4. 출처별 맞추는 방법

모든 경로는 같은 판정(6장)을 거친다. 출처마다 다른 것은 **글에서 무엇을 뽑을 수 있는가**뿐이다.

### 4.1 가게의 기준 ID: A2 네이버 지도 링크 (Ruling P2)

- 사장님이 A2에 넣은 네이버 지도 링크를 링크 분석(Task 18)이 리다이렉트까지 따라간다. 마지막 주소에서 플레이스 ID를 뽑는다. 예: `naver.me/xxxx` → `map.naver.com/p/entry/place/{숫자}`, 또는 `m.place.naver.com/{업종}/{숫자}`. 주소 꼴은 [확인 필요].
- ID를 뽑으면 연결 표에 남긴다: `NAVER_PLACE`, 방법 `OWNER_LINK`, 상태 `LINKED`, 점수 null, 확인한 사람 = 사장님, 시각 = 지금. 사장님이 직접 넣은 자기 가게 링크라서 확인 카드 없이 연결한다.
- 그 ID가 이미 **다른 가게**에 `LINKED`이면 저장하지 않는다. 연결도 덮지 않는다. 화면은 지금 흐름 그대로 둔다. 운영 로그에 `place_link_conflict`(두 가게 ID와 출처만, 주소 없음)를 남긴다. 누가 진짜 주인인지는 이 설계가 가리지 않는다. 네이버 온보딩 설계 4.4 Ruling 5와 같은 한계이고, 운영자가 정리한다(7.4).
- 사장님이 A2의 지도 링크를 바꾸거나 지우면, 예전 `OWNER_LINK` 줄을 `REVOKED`로 바꾸고 새 ID로 다시 남긴다.
- 링크 분석이 그 장소 페이지에서 좌표·전화번호까지 읽을 수 있으면 [확인 필요, Task 18], 가게의 `latitude`·`longitude`·`place_phone`이 비어 있을 때만 채운다. 사장님이 넣은 값은 덮지 않는다. 좌표가 생기면 프랜차이즈 가게도 본문 글이 아닌 위치 태그 글로는 맞출 수 있다. (P18)
- **A2에 지도 링크가 없는 가게**(N1 검색이나 직접 입력만 쓴 가게)는 기준 ID가 없다. 이런 가게는 처음 판정이 점수로만 된다. 점수로 `AUTO`나 확인 카드 "맞아요"가 나오면, 그 글의 플레이스 ID를 기준 ID로 저장한다(방향 2: "한 번 맞춘 외부 ID는 저장해 두고 다음부터 바로 씁니다").

### 4.2 ID가 있는 글: 지도 카드가 박힌 블로그 글

- 네이버 블로그(스마트에디터)의 "장소" 카드에는 플레이스 ID가 들어 있다. 이름·주소·좌표도 들어 있을 수 있다. 티스토리 글의 카카오맵 카드는 카카오 장소 ID를 싣는다(`place.map.kakao.com/{숫자}`). 구글 지도 링크는 구글 장소 ID를 싣는다. 모두 [확인 필요](9.3).
- 순서는 이렇다.
  1. 글의 ID가 이 가게에 `LINKED`로 있으면 `AUTO`다. 방법은 그 줄의 방법을 그대로 따른다. 새 줄은 만들지 않는다. 게시글 쪽은 그 줄의 id를 가리킨다.
  2. 같은 ID가 **다른 가게**에 `LINKED`로 있으면 `NONE`이다. 다른 가게의 장소다.
  3. 같은 ID가 이 가게에 `REJECTED`로 있으면 `NONE`이다. 사장님이 이미 "아니에요"라고 했다. 다시 묻지 않는다.
  4. 위 셋이 아니면(처음 보는 ID) 카드에 든 이름·주소·좌표·전화번호로 점수 판정(6장)을 한다. `AUTO`면 `SCORE_AUTO`로 그 ID를 `LINKED` 저장한다. `CONFIRM`이면 `PENDING` 저장 후 확인 카드를 띄운다. `NONE`이면 아무것도 저장하지 않는다.
- **한 글에 지도 카드가 여럿이면**(맛집 모음 글) 카드마다 판정한다(Ruling P14).
  - `AUTO`가 하나라도 있으면 그중 점수가 가장 높은 카드 하나만 연결한다. ID 단계의 `AUTO`가 점수보다 먼저다. 나머지 카드는 아무것도 남기지 않는다.
  - `AUTO`가 없고 `CONFIRM`이 있으면 점수가 가장 높은 카드 하나만 `PENDING`으로 남긴다. 모음 글이 사장님에게 카드를 여러 장 쌓지 않게 하려는 것이다.
  - `matchPost`는 늘 결과 하나와 `linkId` 하나만 돌려준다.
- **이미 있는 줄을 다시 만났을 때**(Ruling P15). 한 `(store_id, source, external_id)`에는 줄이 하나뿐이다. 새 줄을 만들지 않고 그 줄을 고친다.
  - `PENDING`인 ID나 글이 다시 나오면 같은 줄을 쓴다. 점수와 `signals`는 새 판정으로 바꾼다. 새 판정이 `AUTO`면 `LINKED`·`SCORE_AUTO`로 바꾼다. `NONE`이면 그대로 둔다.
  - `REJECTED`와 `REVOKED`는 자동 경로(점수·ID)에서 모두 `NONE`이다. 사람이 아니라고 한 연결을 기계가 되살리지 않는다.
  - 사람이 하는 경로는 이 줄을 되살린다. 사장님의 A2 지도 링크(`OWNER_LINK`)나 운영자(`OPERATOR`)가 그 줄을 `LINKED`로 바꾸고, 방법·확인한 사람·시각을 새로 적는다.
- **게시글이 가리키는 줄**: ID로 맞으면 그 ID 줄(`NAVER_PLACE` 등)을 가리킨다. 그 글만의 `POST_URL` 줄은 만들지 않는다. `POST_URL` 줄은 글에 ID가 없을 때만 만든다.

### 4.3 ID가 없는 글: 체험단 후기 글, 지도 카드 없는 블로그 글

- 글 본문에서 뽑을 수 있는 것만 쓴다: 제목·본문의 가게 이름 후보, 도로명 주소 꼴의 문자열, 전화번호 꼴의 문자열. 뽑는 규칙은 9.2에 있다.
- 장소 ID가 없으므로 연결 표의 외부 ID는 **글의 정규화한 주소**다. `source = POST_URL`. 같은 글을 다시 가져와도 같은 줄을 찾는다. 정규화는 `place-links/post-url-key.ts`의 `canonicalReviewPostUrl(url): string | null`이 한다(네이버 블로그는 `https://blog.naver.com/{id}/{logNo}`, 티스토리는 `https://{host}/{경로}`, 질의·`#`은 버리고, 그 밖이면 null이라 판정하지 않는다). `evidence_url`에는 사장님이 넣은 원래 주소를 둔다.
- **사장님이 A2에 직접 넣은 체험단 후기 글**도 판정한다(Ruling P3). 결과가 `AUTO`면 `LINKED`, `CONFIRM`이면 그 자리에서 확인 카드를 띄운다. 사장님이 A2를 쓰는 중이라 바로 답할 수 있다. `NONE`이면 연결하지 않는다. 이 경우에도 링크 자체는 지금처럼 `StoreSourceLink`로 남는다. 그 글에 지도 카드가 있으면 4.2를 먼저 적용한다.

### 4.4 인스타그램 게시물: 위치 태그와 언급

- 위치 태그가 있으면 인스타 위치 ID를 쓴다(`INSTAGRAM_LOCATION`). 이름과 좌표가 있으면 그것도 쓴다. 순서는 4.2와 같다(이미 연결된 ID → 다른 가게 → 거절됨 → 점수). Graph API가 위치를 주는지, 어떤 칸을 주는지 [확인 필요](10장 Task 21).
- 위치를 받지 못하면 캡션의 가게 이름 후보와 **가게 인스타 아이디의 언급**만 남는다. A2 인스타 링크에서 `instagramHandleOf`로 꺼낸 아이디가 캡션의 `@아이디`나 사용자 태그에 있는지 본다. 위치 없이 얻을 수 있는 최고 점수는 이름 30 + 언급 20 = 50이다(6장). 그래서 위치 없는 인스타 글은 잘 돼야 확인 카드이고, 자동으로 붙지 않는다. 프랜차이즈 상황(6.3)인 가게는 좌표도 도로명 주소도 맞지 않으면 확인 카드도 없이 `NONE`이다(6.4 #8).
- 외부 ID: 위치 ID가 있으면 `INSTAGRAM_LOCATION`, 없으면 게시물 주소의 `POST_URL`.

### 4.5 가게 기준 정보 `PlaceAnchor`

```ts
type PlaceAnchor = {
  storeId: string;
  name: string;            // Store.name
  roadAddress: string | null; // Store.address(도로명이 아니면 도로명 비교에서 빠진다, 5.3)
  latitude: number | null;    // Store.latitude
  longitude: number | null;
  phone: string | null;       // Store.placePhone (숫자만)
  instagramHandle: string | null; // A2 INSTAGRAM 링크의 instagramHandleOf
};
```

## 5. 신호와 정규화

정규화 함수는 순수 함수다. 파일은 `api/src/matching/place-links/place-normalize.ts`. 같은 입력에는 늘 같은 출력을 낸다.

### 5.1 좌표 거리

- 하버사인 거리(미터)를 쓴다. 지구 반지름은 6,371,000m. 둘 중 하나라도 좌표가 없으면 "모름"이다. 모름은 0점이고, 프랜차이즈 규칙(6.3)에서는 "맞지 않음"으로 본다.
- 좌표가 한국 범위(위도 33~39, 경도 124~132) 밖이면 없는 것으로 본다. `parseCoordinate`와 같은 기준이다.

### 5.2 이름

`nameCore(name)`는 아래 순서로 바꾼다.
1. 유니코드 NFC로 맞추고 소문자로 바꾼다.
2. 괄호 안을 지운다: `()`, `[]`, `{}`, `【】`.
3. 지점을 뗀다. 공백으로 나눈 **마지막 마디**가 "점"으로 끝나고 12자 이하면 지점 라벨로 떼어 따로 둔다. `branchLabelOf`와 같은 규칙이다. 예: `한그릇 라멘 성수점` → 핵심 `한그릇라멘`, 지점 `성수점`.
4. 공백과 기호(`·・.,'"&-_/!~|`)를 지운다.

비교는 이렇게 한다.
- **같음**: 핵심이 같다.
- **비슷함**: 짧은 쪽이 3자 이상이고, 긴 쪽에 짧은 쪽이 통째로 들어 있다. 예: `한그릇라멘` ⊂ `한그릇라멘본관`.
- 그 밖은 **다름**이다.

**업종 낱말은 지점이 아니다**(Ruling P16). 마지막 마디가 아래 낱말 중 하나와 같으면 떼지 않는다: `서점, 상점, 매점, 주점, 음식점, 편의점, 백화점, 할인점, 전문점, 판매점, 대리점, 정육점, 제과점, 문구점, 잡화점`. 예: `하루 서점`은 지점 라벨이 없다. 이 낱말 목록은 이 모듈의 `place-normalize.ts`에만 둔다. 기존 `branchLabelOf`(N1 지점 고르기)는 바꾸지 않는다. 바꾸면 앱이 이름 끝에서 떼는 꼬리와 어긋나기 때문이다. 그래서 이 모듈은 `branchLabelOf`를 부르지 않고 같은 규칙을 다시 쓴다. 다른 점은 이 목록 하나다.

공백 없이 붙은 지점명(`한그릇라멘성수점`)은 떼지 않는다(Ruling P5). "본점·역점" 같은 꼬리와 가게 이름의 "점"을 구별하지 못해서다. 그래도 핵심 비교에서 "비슷함"으로는 걸린다.

### 5.3 도로명 주소

- `roadKey(address)`는 이렇게 만든다. 시·도 줄임말을 정식 이름으로 바꾼다(`SIDO_ABBREVIATIONS` 재사용). 괄호를 지운다. 정규식 `([가-힣A-Za-z0-9]+(?:로|길))\s*(\d+(?:-\d+)?)`의 **첫 번째 일치**에서 `{도로명, 건물번호}`를 꺼낸다. 동·호수 같은 상세 주소는 버린다. 일치가 없으면 null이다(지번 주소 등).
- **같음**: 도로명과 건물번호가 모두 같다.
- **도로만 같음**: 도로명만 같다.
- **어긋남**: 양쪽이 다 있고 도로명이 다르다.
- 어느 쪽이 null이면 **모름**이다.
- 시·군·구는 비교하지 않는다. 같은 이름의 도로가 다른 구에 있을 수 있지만, 좌표나 이름이 함께 맞아야 높은 점수가 나오므로 따로 막지 않는다.

### 5.4 전화번호 (Ruling P4)

- `phoneDigits`는 숫자만 남긴다. `+82`나 `82`로 시작하면 `0`으로 바꾼다. 9~12자리가 아니면 null이다.
- **같음**: 숫자가 같다. 0507 안심번호끼리 같아도 같음이다.
- 다르면 **0점**이다. 방향 3: 0507 안심번호 때문에 번호가 다른 것만으로 다른 가게로 보지 않는다. 안심번호가 아닌 번호끼리 달라도 감점하지 않는다. 가게 번호가 바뀌거나 대표번호를 쓰는 일이 흔해서다.
- 가게 쪽 번호는 새 칸 `stores.place_phone`에서 온다. N1 네이버 검색으로 가게를 만들거나 덮을 때 `telephone`을 `phoneDigits`로 바꿔 저장한다. 화면과 API에는 내지 않는다. 좌표와 같은 대우다. 사장님이 고치는 화면은 없다. 사장님이 `address`를 고치면 좌표와 함께 null로 만든다(낡은 값을 믿지 않는다). 네이버 지역 검색의 `telephone`이 자주 비어 있는지는 [확인 필요]. 비어 있으면 이 신호가 빠질 뿐이다.

### 5.5 지점 라벨

`branch(ref)`와 `branch(anchor)`는 5.2의 3단계에서 뗀 라벨이다(없으면 null). 프랜차이즈 규칙(6.3)에만 쓴다.

### 5.6 가게 인스타 아이디 언급

- `anchor.instagramHandle`이 있고, 글의 캡션에 `@{아이디}`가 있거나 사용자 태그 목록에 그 아이디가 있으면 맞음이다.
- 대소문자는 무시한다. `@` 뒤 아이디는 `[A-Za-z0-9._]{1,30}`이고, 바로 뒤가 아이디 글자면 다른 아이디로 본다.

## 6. 점수 규칙과 기준값

### 6.1 점수표 (Ruling P6, 처음 값)

| 신호 | 조건 | 점수 |
|---|---|---|
| 좌표 | 50m 이하 | +40 |
| | 50m 초과 100m 이하 | +25 |
| | 100m 초과 300m 이하 | 0 |
| | 300m 초과 | **거부**(점수와 상관없이 `NONE`) |
| | 모름 | 0 |
| 이름 | 같음 | +30 |
| | 비슷함 | +15 |
| | 다름 | 0 |
| 도로명 주소 | 같음 | +30 |
| | 도로만 같음 | +5 |
| | 어긋남 | −30 |
| | 모름 | 0 |
| 전화번호 | 같음 | +25 |
| | 다름·모름 | 0 |
| 가게 인스타 아이디 언급 | 맞음 | +20 |

합계는 0~100으로 자른다. 판정 결과에 신호별 값을 함께 남긴다(8장 `signals`).

### 6.2 판정 순서 (Ruling P6)

1. **ID 단계**(4.2 1~3): 이미 연결된 ID면 `AUTO`, 다른 가게 ID나 거절된 ID면 `NONE`.
2. **거부 조건**이 하나라도 맞으면 `NONE`이다.
   - 좌표 300m 초과.
   - 프랜차이즈 규칙 위반(6.3).
   - 이름이 "다름"이고 전화번호도 "같음"이 아님. 이름이 다른데 주소만 같은 글은 같은 건물의 다른 가게일 때가 많다.
   - `POST_URL`이나 그 ID가 이 가게에 `REJECTED`나 `REVOKED`로 있음(P15).
3. 점수가 **80 이상**이고 **위치 근거**가 있으면 `AUTO`다. 위치 근거는 좌표 100m 이하이거나 도로명 주소 "같음"이다.
4. 점수가 **50 이상**이면 `CONFIRM`이다. 80 이상인데 위치 근거가 없는 경우도 여기로 온다.
5. 그 밖은 `NONE`이다.

### 6.3 같은 이름의 다른 지점(프랜차이즈) (방향 5, Ruling P7)

아래 중 하나면 **프랜차이즈 상황**으로 본다.
- `branch(ref)`나 `branch(anchor)` 중 하나라도 있다.
- 기준 가게의 이름 핵심이 같은 **다른** 가게가 Cora에 공개돼 있다. 공개는 `status = 'PUBLISHED' AND deleted_at IS NULL`이다. 기준 가게 자신은 빼고 찾는다(`id <> 기준 가게`). 판정할 때 `stores`에서 공개된 가게의 `name`으로 찾는다. 이름 핵심은 저장하지 않고 그때 계산한다. 가게가 적은 동안은 이름 접두로 걸러 읽는다. 가게가 1만 개를 넘으면 `name_core` 칸을 더한다.

프랜차이즈 상황이면 다음을 지킨다.
- 양쪽 지점 라벨이 모두 있고 다르면(`성수점` ≠ `합정점`) **`NONE`**이다.
- 그렇지 않으면 **위치가 맞을 때만** 판정을 계속한다. 위치가 맞다는 것은 **좌표 100m 이하이거나 도로명 주소 "같음"(도로명과 건물번호 모두)**이다(소유자 결정 2-B). 둘 다 아니면 **`NONE`**이다. 확인 카드도 띄우지 않는다.
- ID 단계(6.2-1)는 이 규칙보다 먼저다. 이미 이 가게에 연결된 ID는 지점 라벨과 상관없이 같은 가게다.
- **도로명 주소를 위치로 인정하는 까닭**(소유자 결정 2-B, 방향 5 "좌표가 맞아야만"을 넓힘). 본문만 있는 글(4.3)은 좌표가 없다(지오코딩 안 함, P9). 좌표만 인정하면 지점 라벨이 있는 가게의 체험단 후기 글은 지도 카드가 없는 한 연결되지 않는다. 지점마다 건물이 다르므로 도로명과 건물번호가 모두 같으면 같은 지점이다. 위험은 좌표와 비슷하다. 도로명만 같은 경우("도로만 같음")는 위치로 인정하지 않는다.

### 6.4 예시 (테스트 표로 쓴다)

테스트는 결과(AUTO·CONFIRM·NONE)를 비교한다. 점수 칸에 값이 있는 줄만 점수도 비교한다. "—"는 ID 단계나 거부 조건으로 점수 전에 끝난 줄이다.

기준 가게는 `한그릇 라멘 성수점`, `서울특별시 성동구 성수이로 100`, (37.5446, 127.0557), 전화 `0212345678`, 인스타 `hangreut_ramen`이다. 지점 라벨 `성수점`이 있으므로 **이 가게의 모든 줄은 프랜차이즈 상황**(6.3)이다.

| # | 글의 장소 정보 | 점수 | 결과 |
|---|---|---|---|
| 1 | 이 가게에 연결된 네이버 플레이스 ID | — | AUTO |
| 2 | 다른 가게에 연결된 ID | — | NONE |
| 3 | 처음 보는 ID, 이름 `한그릇 라멘 성수점`, 같은 도로명, 30m | 40+30+30=100 | AUTO (ID 저장) |
| 4 | 인스타 위치 `한그릇라멘 성수`, 40m, 주소 없음 | 40+15=55 | CONFIRM ※ 지점 라벨이 기준에만 있음 → 프랜차이즈 상황, 좌표 100m 이하라 계속 |
| 5 | 이름 `한그릇 라멘 합정점`, 30m | — | NONE (지점 라벨 다름) |
| 6 | 이름 `한그릇 라멘`, 좌표 없음, 같은 도로명 | 30+30=60 | CONFIRM (프랜차이즈 상황, 도로명 같음이라 계속) |
| 7 | 체험단 후기 글: 이름 `한그릇 라멘`, 전화 `0212345678`, 같은 도로명 | 30+25+30=85 | AUTO (도로명 같음이 위치 근거) |
| 7a | 이름 `한그릇 라멘`, 전화 `0212345678`, 도로만 같음(`성수이로 120`), 좌표 없음 | — | NONE (프랜차이즈 상황인데 위치가 맞지 않음) |
| 8 | 인스타 캡션 `@hangreut_ramen` + 이름 `한그릇 라멘 성수점`, 위치 없음 | — | NONE (기준에 지점 라벨 → 프랜차이즈 상황인데 좌표도 주소도 없음) |
| 9 | 이름 `달빛 이자카야`, 20m, 같은 도로명 | — | NONE (이름 다름, 전화 다름) |
| 10 | 이름 `한그릇 라멘 성수점`, 450m | — | NONE (300m 초과) |
| 11 | 이름 `한그릇 라멘 성수점`, 80m, 전화 `0507…`(다름) | 25+30=55 | CONFIRM |

지점 라벨이 없는 가게도 하나 둔다: `하루 카페`, `서울특별시 성동구 서울숲2길 10`, (37.5471, 127.0437), 전화 없음, 인스타 `haru_cafe`, Cora에 같은 이름 가게 없음.

| # | 글의 장소 정보 | 점수 | 결과 |
|---|---|---|---|
| 12 | 이름 `하루카페`, 같은 도로명, 좌표 없음 | 30+30=60 | CONFIRM |
| 13 | 이름 `하루 카페(서울숲)`, 같은 도로명, 20m | 100 | AUTO |
| 14 | 이름 `하루 카페`, 도로명 `아차산로 33`(어긋남), 좌표 없음 | 30−30=0 | NONE |
| 15 | 인스타 캡션 `@haru_cafe` + 이름 `하루 카페`, 위치 없음 | 30+20=50 | CONFIRM |

## 7. 확인 카드

### 7.1 누가, 언제 보나 (소유자 결정 3-A)

- **그 가게의 광고주(사장님)**가 본다. "이 가게가 맞나요?"는 자기 가게를 아는 사람만 답할 수 있다. 첫 출시는 1:1 검증이라 대상 가게가 늘 하나다.
- 보이는 곳은 두 군데다.
  - **A2에서 체험단 후기 글을 넣은 직후**(4.3): 저장 응답에 대기 카드가 있으면 그 자리에서 띄운다.
  - **게시글 가져오기 결과를 보이는 화면의 맨 위**: 그 화면은 게시글 가져오기 계획이 정한다. 대기 카드가 있으면 최신 3개를 보인다.
- 푸시나 알림함에는 넣지 않는다. 답하지 않아도 아무 일도 일어나지 않는다. 그동안 그 글은 가게에 붙지 않은 채로 있다(못 붙는 쪽이 안전하다).
- `PENDING`은 만료되지 않는다. 사장님이 답하거나, 같은 글이 나중에 `AUTO`로 판정되면 끝난다. `AUTO`로 끝날 때는 그 줄을 `LINKED`, `SCORE_AUTO`로 바꾼다.

### 7.2 카드 모양과 문구

캔버스에 없는 화면이라 기존 카드 모양과 `core/theme` 토큰으로 만든다. 문구는 아래 최소안이고, 실행할 때 라이트·다크 스크린샷을 보여 소유자가 확정한다.
- 제목: `이 가게가 맞나요?`
- 본문 두 줄: 글이 가리키는 곳 `{글의 장소 이름} · {글의 주소 또는 "주소 없음"}`, 그리고 `내 가게: {가게 이름}`.
- 글 열기 링크: `글 보기`. 외부 브라우저로 원문을 연다.
- 버튼: `맞아요` / `아니에요`.

### 7.3 서버 API

역할 `STORE`만 쓸 수 있고, 자기 가게의 줄만 다룬다. 남의 줄 id면 404다. OpenAPI를 생성하고 앱 클라이언트도 생성한다.

| 메서드·경로 | 응답 | 하는 일 |
|---|---|---|
| `GET /stores/me/place-links/pending` | `{ items: PlaceLinkCardModel[] }` (최신순 최대 20) | `PENDING` 줄 목록 |
| `POST /stores/me/place-links/:id/confirm` | `PlaceLinkCardModel` | `PENDING` → `LINKED`, 방법 `CONFIRM_CARD`, `confirmed_by`·`confirmed_at` 기록 |
| `POST /stores/me/place-links/:id/reject` | `PlaceLinkCardModel` | `PENDING` → `REJECTED`, 같은 기록 |
| `POST /stores/me/place-links/:id/unlink` | `PlaceLinkCardModel` | `LINKED`(방법이 `SCORE_AUTO`나 `CONFIRM_CARD`인 줄만) → `REJECTED`, 같은 기록. 사장님이 잘못 붙은 글을 직접 떼는 길이다(Ruling P17). 버튼과 문구(`내 가게 글이 아니에요`)는 게시글 가져오기 계획의 게시글 목록이 둔다. `OWNER_LINK`·`OPERATOR` 줄은 409다. 지도 링크는 A2에서 바꾼다. |

```ts
type PlaceLinkCardModel = {
  id: string;
  status: 'PENDING' | 'LINKED' | 'REJECTED';
  refName: string | null;
  refAddress: string | null;
  postUrl: string;      // evidence_url
  storeName: string;
};
```

- 이미 답한 줄에 다시 답하면, 같은 답은 그대로 200이다. 반대 답이면 409 `CONFLICT`, 문구 `이미 답한 확인이에요.`
- 확인할 때 같은 `(source, external_id)`가 그 사이 다른 가게에 `LINKED`가 됐으면, 부분 유니크 위반이 난다. 이것을 409로 바꾼다(문구 `다른 가게에 이미 연결된 곳이에요.`). 줄은 `PENDING`으로 둔다.

### 7.4 운영자

운영자는 잘못 붙은 줄을 `REVOKED`로 바꿀 수 있다. `OPERATOR` 방법으로 새로 연결할 수도 있다. 첫 출시는 운영 명령 CLI 한 개다: `place-link-revoke --link <id>`, `place-link-link --store <storeId> --source <source> --external <externalId>`(둘 다 `--operator`·`--reason` 필수). `source`가 `POST_URL`이면 `canonicalReviewPostUrl`로 맞춘 키를 쓴다. `ops_audit_logs`에 남긴다. 관리자 웹 화면은 만들지 않는다.

## 8. 연결 표 스키마

### 8.1 마이그레이션

더하기만 한다. RLS를 켜고 정책은 만들지 않는다. 직접 SQL에 `public.`을 쓰지 않는다. 폴더는 `api/prisma/migrations/<시각>_store_place_links/`.

```sql
CREATE TYPE "place_link_source" AS ENUM ('NAVER_PLACE', 'KAKAO_PLACE', 'GOOGLE_PLACE', 'INSTAGRAM_LOCATION', 'POST_URL');
CREATE TYPE "place_match_method" AS ENUM ('OWNER_LINK', 'SCORE_AUTO', 'CONFIRM_CARD', 'OPERATOR');
CREATE TYPE "place_link_status" AS ENUM ('LINKED', 'PENDING', 'REJECTED', 'REVOKED');

CREATE TABLE "store_place_links" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "store_id"     UUID NOT NULL,
  "source"       "place_link_source" NOT NULL,
  "external_id"  TEXT NOT NULL,
  "method"       "place_match_method" NOT NULL,
  "status"       "place_link_status" NOT NULL,
  "score"        INTEGER,
  "signals"      JSONB,
  "evidence_url" TEXT,
  "confirmed_by" UUID,
  "confirmed_at" TIMESTAMPTZ(3),
  "created_at"   TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"   TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "store_place_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_place_links_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id"),
  CONSTRAINT "store_place_links_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "users"("id"),
  CONSTRAINT "store_place_links_score_check" CHECK ("score" IS NULL OR ("score" BETWEEN 0 AND 100)),
  CONSTRAINT "store_place_links_external_id_check" CHECK (char_length("external_id") BETWEEN 1 AND 500)
);

-- 한 가게와 한 외부 장소의 줄은 하나다. 상태가 바뀌면 그 줄을 고친다.
CREATE UNIQUE INDEX "store_place_links_store_source_external_key"
  ON "store_place_links" ("store_id", "source", "external_id");
-- 한 외부 장소는 동시에 한 가게에만 연결된다. 대기·거절은 여러 가게에 있을 수 있다.
CREATE UNIQUE INDEX "store_place_links_linked_external_key"
  ON "store_place_links" ("source", "external_id") WHERE "status" = 'LINKED';
CREATE INDEX "store_place_links_store_status_idx" ON "store_place_links" ("store_id", "status");

ALTER TABLE "store_place_links" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "stores" ADD COLUMN "place_phone" TEXT;
```

### 8.2 칸의 뜻

- `source`, `external_id`: 외부 장소 ID 또는 정규화한 게시글 주소(`POST_URL`)다. ID는 숫자·영문 그대로 저장한다. 구글 장소 ID처럼 대소문자를 가르는 값이 있으므로 바꾸지 않는다. 주소는 `sns-post-url.ts`와 블로그 가져오기의 `canonicalPostLink`처럼 추적용 질의를 버린 꼴이다.
- `method`: 어떻게 정해졌는지. `OWNER_LINK`는 A2 지도 링크, `SCORE_AUTO`는 점수 자동, `CONFIRM_CARD`는 확인 카드를 거친 것(대기 중이어도 이 값), `OPERATOR`는 운영자다.
- `score`: 점수 판정이면 0~100, ID나 `OWNER_LINK`면 null.
- `signals`: 판정의 근거다. `{ refName, refAddress, distanceM, name: 'SAME'|'SIMILAR'|'DIFFERENT', road: 'SAME'|'ROAD_ONLY'|'CONFLICT'|'UNKNOWN', phone: 'SAME'|'NONE', handle: boolean, franchise: boolean, rulesVersion: 1 }`. 확인 카드 문구와 기준값 조정에 쓴다. 가게·장소의 공개 정보만 담고, 글쓴이 정보는 담지 않는다.
- `evidence_url`: 이 줄을 만든 게시글 주소. 대기 카드의 `글 보기`에 쓴다.
- `confirmed_by`·`confirmed_at`: 사람이 정했을 때만 있다(`OWNER_LINK`·`CONFIRM_CARD`·`OPERATOR`). `SCORE_AUTO`는 null이다.
- 지우지 않는다. 상태로 다룬다. `deleted_at` 칸을 두지 않는 것은 Ruling P11이다. 상태가 같은 일을 하므로 칸을 둘 두면 어긋날 수 있다.

### 8.3 다른 표와의 관계

- 게시글 가져오기 계획이 만드는 게시글 표는 `place_link_id`(null 가능, FK)로 이 표를 가리킨다. 줄이 `REVOKED`나 `REJECTED`가 되면, 그 줄을 가리키는 게시글은 가게에서 떨어진 것으로 본다. 게시글 쪽이 조인할 때 `status = 'LINKED'`로 거른다. 게시글 행을 고치지 않는다.
- Prisma 모델은 `StorePlaceLink`, enum은 `PlaceLinkSource`·`PlaceMatchMethod`·`PlaceLinkStatus`다. `Store.placeLinks StorePlaceLink[]`, `Store.placePhone String? @map("place_phone")`를 더한다. 부분 유니크는 Prisma 스키마에 적을 수 없으므로 모델 위에 주석으로 남긴다. 기존 관례와 같다.

## 9. 포트와 가짜 구현

### 9.1 모듈 배치

- 판정·저장·API는 `api/src/matching/place-links/`에 둔다: `place-normalize.ts`, `place-score.ts`(순수), `place-links.repository.ts`, `place-links.service.ts`, `place-links.controller.ts`, `dto/`. 묶음 배치 규칙(`.superpowers/sdd/api-src-domain-grouping/owner-decisions.md`)의 matching에 맞다. blog-import, instagram과 같은 성격이다.
- `PlaceLinksService`가 내보내는 것:
  - `matchPost({ anchor, refs, postUrl }: { anchor: PlaceAnchor; refs: PlaceRef[]; postUrl: string }): Promise<{ result: 'AUTO' | 'CONFIRM' | 'NONE'; linkId: string | null }>` — 게시글 가져오기 계획과 A2 후기 글이 부른다. `anchor`는 가게의 판정 기준(이름·도로명·좌표·전화·인스타 아이디)이다. `linkId`는 AUTO면 `LINKED` 줄, CONFIRM이면 `PENDING` 줄, NONE이면 null이다.
  - `cardOf(storeId: string, linkId: string): Promise<PlaceLinkCardModel | null>` — 가게의 줄 하나를 확인 카드로 만든다. A2 응답이 대기 카드를 실을 때 쓴다.
  - `setOwnerMapLink(storeId: string, userId: string, naverPlaceId: string | null): Promise<void>` — 가게 서비스가 A2 저장 뒤 부른다(4.1).
- 가게 쪽(`accounts/stores`)은 `PlaceLinksService`만 부른다. 이 모듈의 내부 파일은 import하지 않는다.

### 9.2 `PostPlaceRefPort`

파일은 `api/src/core/integrations/post-place-ref/post-place-ref.port.ts`.

```ts
export type PlaceRefSource =
  'NAVER_PLACE' | 'KAKAO_PLACE' | 'GOOGLE_PLACE' | 'INSTAGRAM_LOCATION';

// 글 하나에서 뽑은 장소 정보 한 덩어리. 지도 카드마다 하나, 카드가 없으면 본문에서 뽑은 것 하나.
export type PlaceRef = {
  source: PlaceRefSource | null;   // ID가 없으면 null
  externalId: string | null;
  name: string | null;
  roadAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  mentionedHandles: string[];      // 인스타 캡션 @아이디·사용자 태그(소문자)
};

export type PostToRead =
  | { platform: 'NAVER_BLOG' | 'TISTORY'; url: string }
  | { platform: 'INSTAGRAM'; post: InstagramPost }; // Task 21에서 위치 칸이 더해진 모양

export class PostPlaceRefError extends Error {
  constructor(readonly kind: 'not_found' | 'unavailable' | 'invalid') {
    super(`post place ref ${kind}`); // 주소·본문을 메시지에 넣지 않는다
    this.name = 'PostPlaceRefError';
  }
}

export abstract class PostPlaceRefPort {
  // 글에서 장소 정보를 뽑는다. 아무것도 못 뽑으면 빈 목록이다(오류 아님).
  abstract extract(post: PostToRead): Promise<PlaceRef[]>;
  // 네이버 지도 링크(단축 주소 포함)에서 플레이스 ID를 뽑는다. 꼴이 다르면 null.
  abstract naverPlaceIdOf(mapLink: string): Promise<string | null>;
  // 네이버 지도 링크가 가리키는 장소의 이름·주소·좌표·전화. 모르면 null. A2가 빈 가게 위치 칸을 채울 때 쓴다(P18).
  abstract placeOf(mapLink: string): Promise<PlaceRef | null>;
}
```

**본문에서 뽑는 규칙**(실제 구현, 지도 카드가 없을 때. Ruling P12)
- 이름 후보: 글 제목에서 `[ ]`·`< >` 안의 말, 아니면 제목 첫 마디 묶음. 체험단 후기 제목의 관례(`[성수 맛집] 한그릇 라멘 성수점 …`)를 따른다. 본문 첫 300자에서 `상호`, `가게명`, `📍` 뒤의 한 줄도 본다. 후보가 여럿이면 판정을 여러 번 해서 가장 높은 점수를 쓴다(최대 3개).
- 주소: 본문에서 `roadKey` 정규식에 맞는 첫 줄.
- 전화: 본문에서 `0\d{1,3}-?\d{3,4}-?\d{4}` 꼴의 첫 값.

**가짜 구현 `FakePostPlaceRefAdapter`**: 견본 표로 답한다. 기존 가짜 장소 검색의 견본 가게(`한그릇 라멘 성수점` 등)와 같은 이름·주소·좌표를 쓴다. 그래야 개발 DB에서 손으로 흐름을 볼 수 있다.
- 주소에 `place-auto`가 있으면, 견본 가게와 같은 네이버 ID·이름·주소·좌표를 준다 → AUTO.
- `place-confirm`이 있으면, ID 없이 이름 비슷함과 40m를 준다 → CONFIRM.
- `place-other`가 있으면 `한그릇 라멘 합정점`을 준다 → NONE.
- `place-none`이 있으면 빈 목록을 준다.
- `place-fail`이 있으면 `PostPlaceRefError('unavailable')`를 던진다.
- `naverPlaceIdOf`는 `/place/(\d+)`를 뽑는다. `naver.me` 단축 주소는 그 주소의 sha256 앞 8자리를 10진수로 바꿔 `1` 뒤에 붙인 ID를 준다. 링크마다 ID가 다르므로 개발 DB의 여러 가게가 서로 충돌하지 않는다. `naver.me/place-auto`는 `place-auto` 견본과 같은 ID를 준다.

**환경값**: `POST_PLACE_REF_ADAPTER: 'fake' | 'real'`. 운영에서 `fake`면 서버가 시작을 거부한다. `assertNoFakesInProduction` 목록에 더한다. 실제 구현은 9.3의 [확인 필요]가 풀린 뒤 따로 만든다(10장).

### 9.3 외부 API 제약

| 출처 | 쓰려는 것 | 제약·불확실 |
|---|---|---|
| 네이버 지역 검색 | 가게 전화번호(`telephone`) | 장소 ID 없음(코드 주석, 온보딩 설계 4.4). `telephone`이 비는 경우가 많은지 [확인 필요]. |
| 네이버 지도 링크 | 플레이스 ID | `naver.me` 리다이렉트 끝의 꼴(`/p/entry/place/{id}`, `m.place.naver.com/{업종}/{id}`, `pcmap.place.naver.com`)[확인 필요]. 모바일 공유 주소가 `m.place.naver.com`이면 A2 허용 호스트에 더해야 한다(Task 18). 서버가 링크를 따라가도 되는지는 Task 18의 약관 확인과 같은 질문이다. |
| 네이버 블로그 글 | 지도 카드의 플레이스 ID·이름·주소·좌표 | 글 본문은 `PostView.naver`(iframe 안쪽 주소)로 읽어야 할 수 있다 [확인 필요]. 스마트에디터 장소 카드의 HTML 구조와 데이터 속성 [확인 필요]. 자동 수집이 이용약관·robots에 맞는지 [확인 필요]. RSS 본문에 카드 정보가 남는지 [확인 필요]. 맞으면 페이지를 읽지 않아도 된다. |
| 티스토리 글 | 카카오맵 카드의 장소 ID·이름·주소 | 오픈 API가 종료됐는지 [확인 필요]. 페이지 HTML의 카카오맵 삽입 꼴 [확인 필요]. |
| 카카오 로컬 API | 쓰지 않음(Ruling P8) | ID로 장소 하나를 조회하는 공식 API가 있는지 [확인 필요]. 있으면 나중에 ID만 있는 카드를 보강할 수 있다. |
| 구글 | 쓰지 않음(Ruling P8) | Places API는 유료이고, 한국 가게의 글에 드물다. 글의 링크에서 장소 ID를 뽑을 수 있으면 ID 단계에만 쓴다. 구글 장소 ID가 이름·주소 없이 오면 점수가 0이라 처음에는 NONE이다. 사장님이나 운영자가 연결한 뒤부터 ID 단계로 맞는다. |
| 인스타그램 Graph API | 게시물 위치 태그(ID·이름·좌표), 사용자 태그 | IG Media에 위치 칸이 있는지, 어떤 권한이 필요한지 [확인 필요]. 없다면 캡션 언급만 쓴다(4.4). 사용자 태그 칸 이름과 권한 [확인 필요]. |

모든 실제 읽기는 Task 5의 `HttpFetch`(10초)와 `blog-feed/safe-get.ts`의 SSRF 방어(허용 호스트, 리다이렉트 3번, 1MB)를 쓴다. 로그에는 분류만 남긴다. 주소·본문·아이디는 남기지 않는다. 기존 블로그 가져오기 관례와 같다.

### 9.4 테스트 (서버, 영어 문장)

```ts
// place-normalize.spec.ts
it('strips spaces, brackets and a trailing branch word from a store name', ...);
it('keeps a glued branch word such as 한그릇라멘성수점 inside the core', ...);
it('reads road name and building number and ignores the unit detail', ...);
it('treats +82 and 0-prefixed phone numbers as the same digits', ...);
// place-score.spec.ts — 6.4의 표 14줄을 표 기반 테스트로
it.each(CASES)('decides %s', ...);
it('never auto-links without coordinates within 100m or the same road address', ...);
it('rejects a different branch even when everything else matches', ...);
it('does not lower the score when only the phone number differs', ...);
// place-links.service.spec.ts (Fake 저장소)
it('auto-links a post whose place id is already linked to the store', ...);
it('refuses a place id already linked to another store', ...);
it('saves a first-seen place id after an automatic match and reuses it next time', ...);
it('does not ask again about a post the owner rejected', ...);
it('lets only the owning advertiser confirm or reject a pending card', ...);
it('turns a confirm into a conflict when another store linked the place meanwhile', ...);
it('revokes the old owner map link when the A2 map link changes', ...);
// fake-post-place-ref.adapter.spec.ts
it('returns the sample place for a place-auto link', ...);
// DB 테스트(cora_test)
it('allows a place to be LINKED to one store only', ...);
```

앱: `testWidgets('shows the confirm card and sends the answer', ...)`. 화면은 iPhone 15 Pro 시뮬레이터에서 띄워 확인한다.

## 10. 실제 연동 계획 Task 18·21에서 고칠 곳

**Task 18 (가게 링크 분석)**
- `PostPlaceRefPort.naverPlaceIdOf`를 실제로 구현한다(리다이렉트 끝에서 `naverPlaceIdFromUrl`).
- 가게 서비스가 분석 뒤 `PlaceLinksService.setOwnerMapLink`를 부른다(4.1).
- `REVIEW_POST` 링크는 `PostPlaceRefPort.extract` → `PlaceLinksService.matchPost`를 거친다(4.3). 응답에 대기 카드가 있으면 A2가 띄운다.
- 허용 호스트 목록(`STORE_LINK_ALLOWED_HOSTS`, `source-link-rules.ts`의 `NAVER_MAP`)에 모바일 공유 주소의 호스트를 더할지 Step 1 문서로 정한다 [확인 필요].
- 테스트를 더한다: `it('extracts the naver place id after following the short link', ...)`, `it('returns no place id when the final address has no place path', ...)`.
- Step 0 약관 확인에 "블로그 글 페이지를 서버가 읽어 지도 카드만 보는 것"을 함께 묻는다.

**Task 21 (인스타그램 연결·가져오기)**
- Step 1 문서 확인에 IG Media의 위치 칸·사용자 태그 칸과 필요한 권한을 더한다 [확인 필요]. 앱 심사 권한 목록에 반영한다.
- 받을 수 있으면 `InstagramPost`에 `location: { id: string; name: string | null; latitude: number | null; longitude: number | null } | null`과 `taggedHandles: string[]`을 더한다. 가짜 구현은 견본 게시물 일부에 견본 가게 위치를 준다. 포트 모양 변경이므로 Global Constraints대로 가짜와 호출부를 함께 고친다.
- 받을 수 없으면 바꾸지 않는다. 인스타 글은 캡션만으로 판정한다. 잘 돼야 확인 카드이고, 프랜차이즈 상황이면 `NONE`이다(4.4).

**이 설계를 실행할 계획(새로 씀)**: 연결 표, 판정, `PostPlaceRefPort`와 가짜, 확인 카드 API·앱 카드, `place_phone`, 지역 검색의 `telephone` 저장을 다룬다. 실제 `PostPlaceRefPort` 어댑터는 9.3의 [확인 필요]가 풀린 뒤 실제 연동 계획에 Task로 더한다.

## 11. 공통 모델과의 관계

- **충돌 없음.** 공통 모델에는 가게와 외부 장소를 맞추는 규칙이 없다. 이 문서가 새로 정한다. 공통 모델에 한 줄을 더하는 것은 소유자 승인 뒤로 둔다: "게시글과 가게의 연결은 `store_place_links`가 유일한 기준이다".
- **3장 업종·4장 지역**: 쓰지 않는다. 지역(`regionSido` 등)은 신호에 넣지 않는다. 좌표와 도로명이 더 정확하다.
- **16장 인스타그램에서 가져오기, 대표 게시물**: 바꾸지 않는다. 크리에이터 대표 게시물에 가게를 붙이지 않는다(범위 밖).
- **20장 회원 탈퇴**: 광고주가 탈퇴하면 그 가게의 `LINKED`·`PENDING` 줄을 `REVOKED`로 바꾼다. 그래야 같은 장소의 새 주인이 연결할 수 있다(Ruling P13). 탈퇴 Task 25의 자동 정리 목록에 더한다.
- **광고주 통합(11-26)**: 역할 `STORE`, 화면 이름 '광고주'를 그대로 쓴다. 팝업처럼 기간이 짧은 광고주는 네이버 장소가 없을 수 있다. 이런 광고주는 점수 경로로만 맞춘다. 좌표가 없으면 자동 연결이 되지 않는 것도 받아들인다.
- **네이버 온보딩 4.4(중복 등록 방지)**: `naver_place_key`는 그대로 둔다. 연결 표의 `NAVER_PLACE` 부분 유니크도 "한 장소에 한 가게"다. 소유 증명이 없다는 한계(Ruling 5)도 같다.

## 12. 접근 방법 (검토한 것)

1. **연결 표 하나 + 순수 판정 함수 (채택).** 방향 6과 같다. 판정을 순수 함수로 두면 기준값을 표 테스트로 고정하고 바꾸기 쉽다.
2. 게시글 행마다 점수·근거를 두고 가게 쪽에는 ID만. 같은 장소의 글이 많을 때 같은 판정이 반복되고, "한 번 맞춘 ID는 다음부터 바로"(방향 2)를 표 둘에 나눠 적어야 해서 뺐다.
3. 처음부터 1:N 식별(모든 가게 중 찾기). 반경 검색 인덱스와 프랜차이즈 묶음이 필요하다. 지금 호출하는 쪽은 모두 가게를 알기 때문에 뺐다(Ruling P1).

## 13. Ruling 목록 (이 문서가 정한 처음 값)

- **P1** 첫 출시는 1:1 검증만 한다. 잘못 붙을 기회를 줄이고, 판정 함수는 1:N에도 그대로 쓸 수 있다.
- **P2** 가게 기준 ID는 A2 네이버 지도 링크에서 얻는다. 없으면 첫 AUTO·확인으로 배운다.
- **P3** A2 체험단 후기 글도 판정한다. 사장님이 넣었어도 다른 가게 글일 수 있다(체험단 모음 링크 등).
- **P4** 전화번호가 다르면 0점이다. 감점하지 않는다. 가게 번호 칸 `place_phone`을 더한다.
- **P5** 붙여 쓴 지점명은 떼지 않는다.
- **P6** 점수표와 기준값 80 / 50. 300m 초과는 거부, 자동에는 위치 근거가 필요하다.
- **P7** 프랜차이즈 상황이면 좌표 100m 이하이거나 도로명 주소 같음일 때만 계속한다(소유자 결정 2-B). 지점 라벨이 다르면 거부한다.
- **P8** 카카오·구글 API는 부르지 않는다. 글에 든 정보만 쓴다.
- **P9** 지오코딩을 하지 않는다. 좌표 없는 가게는 자동 연결이 어렵다.
- **P10** 확인 카드는 그 가게의 광고주가 본다. 푸시 없음, 만료 없음.
- **P11** 연결 표는 상태로만 다룬다. `deleted_at`이 없다.
- **P12** 본문에서 이름·주소·전화를 뽑는 규칙(9.2).
- **P13** 탈퇴하면 연결을 `REVOKED`로 바꿔 장소를 풀어 준다.

- **P14** 지도 카드가 여럿인 글은 카드 하나만 연결하거나 대기로 남긴다.
- **P15** 줄은 고쳐 쓴다. 거절·취소한 연결은 기계가 되살리지 않고, 사장님 지도 링크나 운영자만 되살린다.
- **P16** 업종 낱말(`서점` 등)은 지점 라벨로 떼지 않는다.
- **P17** 자동이나 카드로 붙은 연결은 사장님이 직접 뗄 수 있다(`unlink`).
- **P18** A2 지도 링크 장소의 주소·좌표·전화는 가게 칸이 비어 있을 때만 채운다(4.1 끝 줄을 앞당김, `PostPlaceRefPort.placeOf`, 실제는 Task 18. 소유자 A, 12/3 1분 무응답 기본 승인).

기준값을 바꿀 때는 `signals.rulesVersion`을 올린다. 이미 남은 줄은 다시 판정하지 않는다.

**첫 출시의 호출자**: 판정을 부르는 곳은 A2 체험단 후기 글(4.3)과 A2 지도 링크(4.1) 둘이다. 게시글 가져오기 계획이 셋째 호출자가 된다. 실제 `PostPlaceRefPort`가 만들어지기 전까지 이 경로들은 가짜 구현으로만 돈다.

## 14. 빌더 검토 (2026-12-02)

새 하위 에이전트(Sonnet)가 문서만 보고 계획을 세울 수 있는지 읽었다. 받은 질문과 처리는 다음과 같다.

| 질문 | 처리 |
|---|---|
| 프랜차이즈 상황에서 좌표 없는 본문 글은 영원히 NONE이다. 의도인가? | **소유자 결정 2-B**로 도로명 주소 같음도 위치로 인정한다(6.3). |
| `SCORE_AUTO`로 배운 ID가 잘못이면 계속 붙는다 | 사장님이 떼는 `unlink`를 더했다(P17). 뗀 ID는 `REJECTED`라 다시 붙지 않는다(P15). 배운 ID를 다음부터 바로 쓰는 것은 방향 2 그대로다. |
| 지도 카드 여럿인 글의 저장과 반환 모양 | P14 |
| `PENDING` 재사용, 거절·취소 줄 되살리기 | P15 |
| "공개된 가게"의 뜻, 자기 자신 제외, `하루 서점` | 6.3(`PUBLISHED`, 자신 제외), P16 |
| 4.4와 6.4 #8이 어긋남 | 4.4에 프랜차이즈 예외를 적었다. |
| 6.4 #4의 근거, "—" 칸 | 표 머리에 "이 가게의 모든 줄은 프랜차이즈 상황"과 비교 규칙을 적었다. |
| 4.2-1의 `linkId` | 4.2 "게시글이 가리키는 줄"에 적었다. |
| 가짜 `naverPlaceIdOf`가 늘 같은 ID | 링크별로 다른 ID를 주게 바꿨다. |
| 지도 링크로 좌표·전화도 채울 수 있나 | 4.1에 [확인 필요]로 적었다(Task 18). |
| 첫 출시 호출자가 A2뿐인가 | 13장 끝에 적었다. |

## 15. 소유자 질문과 결정 (2026-12-02, 1분 무응답 기본 승인으로 모두 추천안)

1. **가게의 "기준 ID"를 어디서 얻을까요?** 지금 `naverPlaceKey`는 네이버 플레이스 ID가 아니라 이름·주소의 해시라서, 지금 가게들에는 ID로 맞출 기준이 없다. 네이버 지역 검색이 장소 ID를 주지 않기 때문이다.
   - **A (추천):** A2 네이버 지도 링크에서 플레이스 ID를 뽑아 기준으로 삼는다. 링크가 없는 가게는 첫 자동 연결이나 확인 카드로 배운다(4.1). 사장님이 직접 넣은 링크라 가장 확실하고, 이미 있는 입력란을 쓴다.
   - B: N1 네이버 검색 때 사장님에게 지도 링크를 하나 더 받는다. 확실하지만 등록 단계가 하나 늘고 캔버스가 바뀐다.
   - C: 기준 ID 없이 늘 점수로 맞춘다. 방향 2의 "ID로 바로 연결"이 사라진다.
2. **지점이 있는 가게(이름 끝 `…점`이나 같은 이름의 다른 공개 가게)에서, 도로명 주소와 건물번호가 같으면 "위치가 맞음"으로 볼까요?** 방향 5는 "좌표가 맞아야만"이다. 체험단 후기 글은 대개 좌표가 없어서, 이대로면 이런 가게의 후기 글은 지도 카드가 없는 한 연결되지 않는다.
   - **B (추천):** 좌표 100m 이하 **또는** 도로명+건물번호 같음. 지점마다 건물이 다르므로 다른 지점에 붙을 위험은 좌표와 비슷하고, 후기 글을 살린다.
   - A: 방향 5 그대로 좌표만. 가장 안전하지만 지점 가게의 본문 글은 못 붙는다.
3. **"이 가게가 맞나요?" 확인 카드는 누가 볼까요?**
   - **A (추천):** 그 가게의 광고주(사장님). 푸시 없이 A2와 게시글 목록 화면에서만 보인다(7.1). 자기 가게를 아는 사람이 답하고, 운영 일이 늘지 않는다.
   - B: 운영자만. 사장님 화면은 그대로지만 1인 운영에 확인 일이 쌓인다.
   - C: 카드 없이 중간 점수도 연결하지 않는다. 가장 단순하지만 방향 4가 사라진다.

**결정: 1-A, 2-B, 3-A.** 소유자가 1분 안에 답하지 않아 조율 세션이 기본 승인으로 처리했다. 2-B는 6.2·6.3·6.4·P7에 반영했다.
