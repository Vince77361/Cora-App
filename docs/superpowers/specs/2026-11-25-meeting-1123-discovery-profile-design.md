# 11/23 회의 반영 (나) 탐색·프로필 — 설계

- 작성일: 2026-11-25
- 상태: **소유자 사전 결정(2026-11-25 "충돌하면 회의록 우선")에 따른 Ruling으로 확정, 소유자 확인 전.** 마지막 장의 소유자 질문은 답이 없으면 추천대로 간다.
- 출처: `.superpowers/meeting-unknown-date-requirements.md`의 R4·R6·R9·R12·R13(자동 자막에서 뽑은 것, 확정 아님), 대조 `.superpowers/meeting-unknown-date-comparison.md` 4장 ⑧⑨⑩, 공통 브리프 `.superpowers/meeting-1123-brief.md`.
- 우선순위: 이 문서가 날짜가 뒤라 아래 문서의 해당 줄을 고친다. 공통 모델은 이 문서가 고치는 줄만 계획의 마지막 작업(Task 12)이 공통 모델 문서에 날짜와 함께 옮겨 적는다(이번 커밋은 설계·계획 두 파일만).
  - `2026-11-11-collaboration-common-model.md` 4장(지역), 8장·16장(대표 게시물 4개), 14장(B5)
  - `2026-11-19-meeting-revision-design.md` 4.1(카드), 7장(대표 게시물 4개)
  - `2026-11-11-portfolio-reels-bidding-design.md` B5(공개 프로필)
- 실행 계획: `docs/superpowers/plans/2026-11-25-meeting-1123-discovery-profile.md`
- 다른 묶음: (가) 협업 규칙(납품일·제안 단계 대화방·제안 읽음), (다) 관리자 웹. 겹치는 곳은 8장.

표기: **[코드]** 코드에서 직접 읽음(경로:줄) · **[추정]** 읽은 것에서 이끌어낸 판단 · **[확인 필요]** 확인하지 못함 · **[제안]** 새 화면 문구(캔버스에 없음, 나중에 캔버스에 반영) · **Ruling** `무엇을 — 왜 — 틀리면 비용`

새 화면은 캔버스 시안 없이 `core/theme` 토큰과 공용 위젯으로 만든다(브리프 ⑦). **기존 화면의 문구는 바꾸지 않는다.** 단 대표 게시물 한도의 숫자(4 → 3)는 문구 틀은 그대로 두고 숫자만 바뀐다(3장 Ruling 6).

---

## 1. 무엇을, 왜

| 요구 | 한 줄 | 이 문서 |
|---|---|---|
| R6 | 크리에이터 활동 지역에 "지역 상관없음(전국)"을 고를 수 있다. 구·군도 넣을 수 있다 | 2장 |
| R12 | 크리에이터 콘텐츠는 기본 3개가 보인다. 사장님이 크리에이터를 눌러 프로필을 본다(B5 앞당김) | 3·4장 |
| R4 | 크리에이터 본인의 네이버 블로그를 앱 안에서 보여 준다 | 5장 |
| R13 | 크리에이터가 보는 가게 카드를 한 화면에 두 개씩 보여 준다 | 6장 |
| R9 | 가게 페이지의 지도·과거 협업 사진 동의 | 9장 보류 |

### 하지 않는 것
- 유료 콘텐츠 10개와 결제 상품(R12 뒷부분), 블로그 사진 자동 추출(R4 뒷부분), 블로그 RSS 읽기, 틱톡 노출(R5), 가게 지도·협업 사진(R9), 크리에이터의 성과 집계 공개("최고 성과"). 9장에 이유를 적는다.
- 브랜드의 크리에이터 상세(B5 임시, `/brand/creators/:id`)는 그대로 둔다(4장 Ruling 7).
- 시연 앱(`app/lib/features/demo/**`)은 고치지 않는다.

### 실패로 보는 것
- "전국"을 고른 크리에이터가 정렬에서 사라지거나(맨 뒤), 반대로 같은 구·군 크리에이터보다 앞에 서는 것.
- 크리에이터가 대표 게시물 4개를 가진 채 한도가 3이 된 뒤, 화면이 깨지거나 데이터가 지워지는 것.
- 사장님이 크리에이터 프로필에서 협업 성과(조회수·정산·완료 수)를 보는 것(F4·G1 당사자만 규칙 위반).
- 앱이 크리에이터가 적은 아무 주소나 여는 것(피싱 통로).
- 두 가게가 한 화면에 있을 때 한 번의 밀기가 어느 가게에 대한 결정인지 모호한 것.

---

## 2. R6 지역 상관없음(전국)

### 2.1 현행
- 크리에이터: `creator_profiles.region_sido` **NOT NULL**, `region_sigungu` 선택 [코드: `api/prisma/schema.prisma:273-274`]. 저장 DTO가 `SIDO_LIST` 중 하나를 필수로 받는다 [코드: `api/src/creators/dto/upsert-creator-profile.dto.ts:84-93`].
- 앱의 프로필 만들기(C1)는 시·도 시트만 있고 **구·군 칸이 화면에 없다**(뷰모델 상태에는 있다) [코드: `app/lib/features/creator_profile/presentation/pages/creator_profile_setup_page.dart:351-397, 490-521`, `.../viewmodels/creator_profile_setup_view_model.dart:35,47`]. 프로필이 이미 있으면 이 화면으로 돌아올 길이 없다 [코드: `app/lib/features/creator_profile/domain/creator_entry.dart:10`].
- 가게: `stores.region_sido`·`region_sigungu` 둘 다 null 가능 [코드: `schema.prisma:172-173`]. 공개하려면 시·도가 있어야 한다 [코드: `api/src/stores/stores.service.ts:482-484`]. 가게 구·군은 자유 입력 20자 [코드: `api/src/stores/dto/update-store.dto.ts:106-113`].
- 브랜드: 지역이 없다(공통 4장 "브랜드 캠페인은 방문이 없으므로 지역을 쓰지 않는다").
- 지역이 쓰이는 곳(공통 4장 "거르지 않고 순서에만") [코드]:

| 곳 | 코드 | 지금 규칙 |
|---|---|---|
| 정렬 묶음 공용 함수 | `api/src/common/regions.ts:26-35` `regionTier(store, creator)` | 같은 구·군 0, 같은 시·도 1, 그 밖·가게 지역 없음 2 |
| 사장님 전체 둘러보기 순서 | `api/src/recommendations/recommendations.service.ts:407` | 위 묶음(지원한 사람 다음) |
| 사장님 지원자 목록 순서 | `api/src/applications/applications.service.ts:185` | 위 묶음 |
| 크리에이터의 공개 가게 목록 순서 | `api/src/stores/stores.service.ts:92-100`(같은 함수의 사본), `:499-511` | 위 묶음(크리에이터 프로필이 없으면 모두 2) |
| 크리에이터의 하루 가게 카드 점수 | `api/src/recommendations/match-score.ts:72-96` `regionMatch`·`storeScore` | 같은 구·군 +2, 같은 시·도 +1 |
| 지원자 추천 3명 점수 | `api/src/applications/recommendation.ts`(`sameDistrict`·`sameProvince`·`scoreApplicant`), `api/src/common/collaboration-policy.ts:69-77` | 같은 구·군 +3, 같은 시·도 +1, 이유 글 "같은 동네예요" |
| 가게 카드의 다른 시·도 표지 | `recommendations.service.ts:538-541` `otherSido`, 앱 `discovery_swipe_card.dart:62` | 내 시·도와 다르면 가게 시·도 |
| 가게 상세(D2)의 시·도 표지 | 앱 `store_browse/presentation/viewmodels/my_region.dart` `fetchMySido` | 내 시·도(못 읽으면 null → 표지 없음) |

### 2.2 바꾸는 것

**Ruling 1: 크리에이터에게 `nationwide`(전국) 표시를 더하고, 전국이면 시·도·구·군을 비운다 — `NOT NULL`인 시·도에 "전국" 글자를 넣으면 시·도 목록 검사와 같음 비교가 모두 깨지고, 시·도를 그대로 필수로 두면 "상관없음"을 고른 사람에게 다시 시·도를 묻게 된다 — 틀리면 비용: 마이그레이션 한 번(열 하나, 제약 하나)과 `regionSido: string`을 `string | null`로 바꾼 타입 수정 10곳 안팎.**

- 열: `creator_profiles.nationwide BOOLEAN NOT NULL DEFAULT false`, `region_sido`의 `NOT NULL`을 푼다.
- DB 제약(직접 SQL, `public.` 없이): `CHECK ((nationwide AND region_sido IS NULL AND region_sigungu IS NULL) OR (NOT nationwide AND region_sido IS NOT NULL))`. 기존 행은 모두 `nationwide = false`이고 시·도가 있어 제약을 만족한다. 되돌릴 때는 전국 행이 없을 때만 `NOT NULL`을 다시 걸 수 있다.
- 다른 안(채택 안 함):
  - (나) 시·도는 필수로 두고 "다른 지역도 가요" 스위치만 더함 — "상관없음"이 아니라 "기본 지역 + 원정 가능"이 된다. 회의 말과 다르다.
  - (다) 시·도에 `'전국'` 값 — 서버 `SIDO_LIST` 검사와 앱 목록이 같아야 한다는 약속([코드: `app/lib/core/regions.dart:1-2`])을 깬다.
- API: `CreatorProfileModel`에 `nationwide: boolean`, `regionSido: string | null`. 저장 DTO `UpsertCreatorProfileDto`에 `nationwide?: boolean`(기본 false). 서비스 검사: `nationwide`면 `regionSido`·`regionSigungu`가 오면 400("전국을 고르면 시·도를 함께 보낼 수 없어요." — 서버 오류 문구, 앱에 보이지 않음), 아니면 `regionSido` 필수(지금 규칙).

**Ruling 2: 전국 크리에이터는 정렬·점수에서 "같은 시·도"와 같게 다룬다(묶음 1, 점수는 같은 시·도 점수) — 방문할 수 있다고 스스로 밝혔으니 먼 사람(묶음 2)보다는 앞이어야 하고, 같은 구·군(묶음 0)은 지역 팔로워라는 더 강한 신호라 그보다 앞서면 안 된다. 전국을 고르면 자기 동네의 묶음 0을 잃으므로 모두가 전국을 고르는 쪽으로 쏠리지 않는다 — 틀리면 비용: 함수 하나의 분기와 시험 몇 개.**

| 곳 | 전국 크리에이터일 때 |
|---|---|
| `regionTier` | 가게에 시·도가 있으면 1, 없으면 2(지금처럼 가게 지역을 모르면 모두 2) |
| `regionMatch` | `{ sameSido: true, sameSigungu: false }`(가게에 시·도가 있을 때) |
| `scoreApplicant` | 같은 시·도 점수(+1). 이유 글 "같은 동네예요"는 붙지 않는다 |
| `stores.service.ts`의 사본 `regionTier` | 공용 `common/regions.ts`로 합치고 같은 규칙. 크리에이터 프로필이 없으면 지금처럼 2 |

- 다른 안: 묶음 2(모르는 사람처럼) — 전국을 고른 사람이 모든 가게에서 맨 뒤로 가 회의의 뜻("상관없이 다닌다")과 반대다. 묶음 0 — 모두가 전국을 고르게 된다.

**Ruling 3: 전국 크리에이터에게는 가게 카드와 가게 상세의 "{시·도}" 표지를 붙이지 않는다 — 표지는 "내 지역이 아니에요"라는 경고인데 전국을 고른 사람에게는 모든 가게가 경고가 된다. 가게 주소는 상세에 이미 보인다 — 틀리면 비용: 표지 조건 한 줄.**
- 서버 `otherSido`는 전국이면 null. 앱 `fetchMySido`는 전국이면 null을 돌려준다(지금도 null이면 표지가 없다).

**Ruling 4: 가게(광고주)에는 "지역 상관없음"을 만들지 않는다 — 가게의 시·도·구·군은 선호가 아니라 크리에이터가 찾아가야 할 위치이고, 공개 조건이다(`stores.service.ts:482`). 방문이 없는 광고주는 브랜드이고 브랜드 캠페인은 이미 지역을 쓰지 않는다 — 틀리면 비용: 프랜차이즈 본사처럼 "어디 지점이든 좋다"는 가게가 생기면 가게 쪽 정렬 선호 칸(`stores.creator_region_any`)을 더하는 작은 개정. 소유자 질문 4.**

**Ruling 5: 크리에이터 프로필에 구·군 칸(선택, 자유 입력 20자)을 화면에 낸다 — R6이 "시군구"를 말했고 DB·API는 이미 받는다. 가게 구·군도 자유 입력이라 같은 방식이 같은 값끼리 맞을 가능성이 가장 크다 — 틀리면 비용: "성동"처럼 적으면 "성동구" 가게와 맞지 않는다. 나중에 구·군 고정 목록으로 바꾸면 양쪽 입력을 함께 바꾼다.**
- 서버는 앞뒤 공백을 지우고(지금 `@Transform(trim)`), 빈 값은 null. 비교는 지금처럼 같음.

### 2.3 화면 (C1 프로필 만들기·고치기)

- 시·도 시트 맨 위에 한 줄 `[제안] 전국 (지역 상관없음)`을 더하고 그 아래에 지금 17개. 고르면 칸에 `[제안] 전국`이 보이고 구·군 칸은 숨는다.
- 시·도를 고르면 그 아래에 `[제안] 구·군 (선택)` 칸, 힌트 `[제안] 예: 성동구`.
- 기존 칸 이름 `활동 지역`, 기존 버튼과 문구는 그대로다.
- 프로필이 있는 크리에이터가 고칠 길: 대표 게시물 화면(하단 `프로필` 탭) 맨 아래에 글자 링크 `[제안] 프로필 고치기`를 더하고, 누르면 같은 C1 화면을 지금 값으로 채워 연다(제목·버튼 문구는 기존 그대로, 저장은 같은 `PUT /creators/me`). 대표 게시물 화면의 기존 요소는 바꾸지 않는다.
- 지원자 줄 등 크리에이터의 지역을 글로 보이는 곳이 있으면 전국은 `[제안] 전국`으로 쓴다(계획 Task 6이 쓰는 곳을 찾아 바꾼다) [확인 필요: 지원자 줄이 지역을 글로 보이는지].

### 2.4 영향
- 테이블: `creator_profiles`(열 하나, 제약 하나, NOT NULL 해제). 새 테이블 없음.
- API: `GET/PUT /creators/me`의 모양(필드 추가, `regionSido` nullable). 생성 클라이언트(`app/packages/cora_api`) 재생성.
- 시험: 지역 정렬·점수 단위 시험(`regions`, `match-score`, `recommendation`, `stores.service`), 프로필 저장 시험, DB 제약 시험.

---

## 3. R12 대표 게시물 기본 3개

### 3.1 현행
- 한도 4: 서버 `MAX_FEATURED_POSTS = 4` [코드: `api/src/creators/featured-post-rules.ts:3`, 검사 `:37-39`, DTO `dto/replace-featured-posts.dto.ts:85-87`], 앱 `FeaturedPostLimits.maxPosts = 4` [코드: `app/lib/features/featured_posts/domain/featured_post.dart:80-81`].
- 숫자가 박힌 문구 [코드: `app/lib/features/featured_posts/presentation/featured_posts_text.dart:5,14,30,50`]: `가게 사장님에게 가장 먼저 보여요. 최대 4개, 언제든 바꿀 수 있어요.`, `{n} / 4`, `대표 게시물로 보여줄 것만 골라요. 최대 4개예요.`, `대표 게시물은 4개까지예요. {n}개만 더 고를 수 있어요.`
- 카드가 쓰는 곳: 사장님 전체 둘러보기·브랜드 01 카드(최대 4개 넘겨 보기), 첫 장 사본(하트·대화) [개정1119 7.5]. 카드 재료 `CreatorCardSource.posts` [코드: `api/src/creators/dto/creator-card-source.ts`].

### 3.2 선택지

| 안 | 내용 | 좋은 점 | 나쁜 점 |
|---|---|---|---|
| (가) 저장 4 · 보이는 것 3 | 4개까지 고르되 사장님 카드·프로필에는 앞 3개만 | 데이터·시험 그대로 | 4번째는 누구에게도 안 보이는 칸이 된다. 크리에이터가 "왜 4개를 고르게 하나"를 묻는다 |
| **(나) 한도 3** | 고르는 한도도 3. 이미 4개인 사람의 4번째는 지우지 않고 남에게 안 보이게 하고, 본인에게만 "이제 보이지 않아요"로 보인다 | 회의 숫자와 같고, 나중에 유료 10개가 "사람마다 한도"로 자연스럽게 커진다 | 숫자가 박힌 문구·시험을 고친다 |
| (다) 4 유지 | 현행 | 일이 없다 | 회의(R12)와 다르다. 소유자 지시는 회의 우선 |

**Ruling 6: (나) 한도를 3으로 바꾼다. 문구 틀은 그대로 두고 숫자만 바꾼다(`최대 3개`, `{n} / 3`, `3개까지예요`) — 회의가 "기본 3개"를 말했고 저장 한도와 노출 수가 다르면 고른 게시물이 사라지는 칸이 생긴다. 숫자는 문구가 아니라 한도 값이다 — 틀리면 비용: 상수 둘과 문구 넷, 시험의 숫자를 되돌리는 것.**

- 서버: `MAX_FEATURED_POSTS = 3`. 저장(`PUT /creators/me/featured-posts`)은 3개 넘으면 400(지금 문구 틀).
- **이미 4개인 크리에이터(마이그레이션 없음, 데이터 안 지움)**:
  - 남에게 보이는 모든 곳(카드 재료 `listForCards`, 4장의 프로필)은 순서 1~3만 읽는다. 첫 장 사본은 1번이라 그대로다.
  - 본인 목록 `GET /creators/me/featured-posts`는 4번째도 내려 주고 `FeaturedPostModel`에 `hidden: boolean`(순서 > 한도)을 더한다.
  - 앱 대표 게시물 화면: 4번째 줄은 흐리게 보이고 줄 아래 `[제안] 이제 3개까지만 보여요. 하나를 빼 주세요.`. 4개인 동안 `저장하기`는 꺼진다. 줄 시트(빼기·교체·맨 앞으로)는 지금처럼 쓴다.
  - 인스타에서 고르기 한도는 `max(0, 3 − 지금 개수)`.
- 앱: `FeaturedPostLimits.maxPosts = 3`, 위 네 문구의 숫자를 상수에서 만든다(예: `'$count / ${FeaturedPostLimits.maxPosts}'`). 개정1119 7장과 공통 16장의 "4개"는 Task 12가 "3개"로 고친다.
- 사장님 카드의 진행 막대·`대표 게시물 {i} / {n}`은 게시물 수를 따르므로 따로 고칠 것이 없다 [코드: `featured_post_viewer.dart`].
- 유료 10개(R12)는 하지 않는다(9장). 그때는 한도가 사람마다 달라지므로 서버가 본인 목록에 한도를 함께 내려 주는 개정이 필요하다 [추정].

---

## 4. R12 사장님이 보는 크리에이터 프로필 (B5 앞당김)

### 4.1 현행
- 사장님 저장함(S14)의 줄·`프로필` 버튼은 준비 중 화면을 연다 [코드: `app/lib/features/store_interests/presentation/pages/store_interests_page.dart:125-129`, 제목 `store_interests_text.dart:53` `크리에이터 상세`].
- 사장님 전체 둘러보기 카드는 누르는 동작이 없고 탭은 게시물 넘기기뿐이다 [코드: `app/lib/features/store_discover/presentation/pages/store_discover_page.dart:271-278`].
- 서버의 크리에이터 카드 상세 `GET /creators/:id/card`는 **브랜드만**(진행 중 캠페인 필요) [코드: `api/src/recommendations/card-details.service.ts:79-111`].
- 7번 설계 B5: 이름, `@아이디, 분야`, 꼬리표, 숫자(팔로워, 받은 좋아요, 완료 협업), 소개 글(100자, 크리에이터가 프로필에서 씀), 콘텐츠 격자, 좋아요·오퍼 보내기 [`2026-11-11-portfolio-reels-bidding-design.md` B5]. 7번 계획은 미실행.
- 성과 공개: F4·G1(조회수·지급)은 협업 당사자만, 11/17 Q9 미결 [대조 R12].

**Ruling 7: 사장님(STORE)용 크리에이터 프로필을 이 계획에서 만든다. 브랜드는 지금의 임시 상세를 그대로 둔다 — 회의가 "사장님에게 보여 주고 눌러서 상세"를 말했고 사장님 쪽만 준비 중으로 비어 있다. 브랜드 상세는 캠페인 맞춤 정보(`잘 맞는 점`)가 있어 화면이 다르다 — 틀리면 비용: 7번 계획이 B5를 할 때 브랜드도 이 화면으로 옮기는 일(서버 역할 검사 한 줄, 화면 진입점 하나).**

**Ruling 8: 프로필에는 "공개한 것"만 싣는다: 사진, 활동 이름, 인스타그램 아이디, 팔로워 수, 분야, 활동 지역, 협업 원칙 꼬리표, 소개 글, 대표 게시물(최대 3), 블로그 바로가기. 완료 협업 수·받은 좋아요·조회수·"최고 성과"는 싣지 않는다 — F4·G1은 당사자만 본다는 규칙과 11/17 Q9가 아직 열려 있고, 집계값 공개는 크리에이터 동의 규칙이 먼저다. 팔로워 수는 이미 사장님 카드에 보이므로(`{분야} · 팔로워 {n}`) 노출이 넓어지지 않는다. 인스타 아이디는 공개 프로필 정보다(공통 10장) — 틀리면 비용: 성과 칸을 나중에 더하는 것은 새 필드 추가라 되돌릴 일이 없다.**

**Ruling 18: 프로필 조회는 내 결정(넘김·저장·하트)과 상관없다. 공통 가시성(나 자신, 차단, 피하는 업종)만 본다 — 프로필은 추천 카드가 아니라 사람의 공개 정보이고, 지원자·저장함 어디에서 와도 같아야 한다. 브랜드 카드 상세가 넘긴 상대를 404로 막는 규칙(`card-details.service.ts:113-`)은 카드 상세의 것이다 — 틀리면 비용: 넘긴 크리에이터를 다시 볼 수 있는 것이 문제라면 조건 한 줄.**

### 4.2 서버

- 새 엔드포인트 `GET /creators/:id/profile`(`operationId: getCreatorProfile`), `recommendations` 모듈의 `CardDetailsController`에 둔다(크리에이터·가시성·원칙 서비스를 이미 함께 쓰는 곳. 다른 모듈 내부 파일 import 금지 규칙을 지킨다).
- 역할: STORE만(그 밖 403 "가게 계정만 볼 수 있어요."). 가게가 없으면 지금 규칙대로 409/404(구현 시 `requireMyStore`를 따름).
- 보이지 않으면 404 "크리에이터를 찾을 수 없어요."(본인, 차단, 그 가게 업종을 피함 — `VisibilityService.creatorVisibleTo(id, {kind:'STORE', industry})`. 사장님에게는 원칙이 없는 크리에이터도 보인다).
- 응답 `CreatorPublicProfileModel`:

| 필드 | 값 |
|---|---|
| `creatorId` | |
| `displayName`, `photoUrl` | 프로필 사진(없으면 null) |
| `instagramHandle` | 카드와 같은 값(`creator_profiles.instagram_handle`) [코드: `api/src/creators/creators.service.ts:208,241`] |
| `followers` | 카드와 같은 값(연동 계정의 팔로워, null 가능) [코드: 같은 파일 `:228`] |
| `contentFocus` | null 가능 |
| `nationwide`, `regionSido`, `regionSigungu` | 2장 |
| `tags` | 협업 원칙에서 만드는 꼬리표(카드와 같은 함수). 원칙이 없으면 빈 목록 |
| `bio` | 4.4. null 가능 |
| `blogUrl` | 5장. 서버가 아이디로 만든 `https://m.blog.naver.com/{아이디}`, 없으면 null |
| `posts` | 대표 게시물 순서 1~3(공개 주소, 카드와 같은 모델) |

### 4.3 앱 화면 (`/store/creators/:id`)

새 화면. 토큰·공용 위젯(`CoraPageHeader`, `CoraNetworkPhoto`, `CoraPrimaryButton`, `CoraSecondaryButton`, `CoraStateView`)으로 만든다.

위에서 아래로:
1. 머리: 뒤로, 제목 `[제안] 크리에이터 프로필`.
2. 사진(원형 72), 활동 이름(큰 글자), `@{아이디}`(있을 때), 한 줄 `{분야} · 팔로워 {n}`(지금 카드 문구 함수 재사용).
3. 지역 줄 `[제안] 활동 지역 · {시·도} {구·군}` / `[제안] 활동 지역 · 전국`.
4. 꼬리표(있을 때).
5. 소개: 제목 `[제안] 소개`, 본문, 없으면 `[제안] 아직 소개가 없어요.`
6. 대표 게시물: 제목 `대표 게시물`(기존 말), 게시물을 세로로(사진 4:5, 아래 한 줄). 없으면 이 칸을 그리지 않는다.
7. 블로그(있을 때): 버튼 `[제안] 블로그 보기`(약한 색), 아래 작은 글 `[제안] 크리에이터가 직접 적은 블로그 주소예요.` 열기 실패 `[제안] 블로그를 열지 못했어요.`
8. 아래 고정 버튼 `제안하기`(형광, 저장함 줄의 기존 말). 누르면 그 크리에이터가 받는 사람으로 채워진 A5(`AppRoutes.storeOfferNew(creatorId)`, 저장함과 같은 `extra`).
- 상태: 불러오는 중·실패(`다시 시도`)·404는 공용 상태 화면(공통 22장). 404 문구 `[제안] 볼 수 없는 크리에이터예요.`
- 하트·저장 버튼은 두지 않는다(카드에서 한다). 성과 숫자 칸 없음(Ruling 8).
- 접근성: 사진에 이름 라벨, 게시물마다 `"{n}번 게시물, {한 줄}"`, 블로그 버튼은 "새 창이 앱 안에서 열림"을 힌트로 [제안]. 글자 1.3배에서 넘침 없음.

**Ruling 15: 진입점은 세 곳이다 — 저장함(S14)의 줄과 `프로필` 버튼(준비 중 대체), 전체 둘러보기(S13) 카드의 글자 덮개 탭(브랜드 01과 같은 `detailZoneFrom = 0.55` 규칙, 게시물이 하나면 카드 전체), 지원자 목록(S12) 줄의 이름·사진 탭(기존 `오퍼 보내기` 버튼은 그대로). 사장님 홈 "추천 3명" 줄은 이번에 넣지 않는다 — 사장님이 사람을 고르는 화면이 이 셋이고, 홈 줄은 이미 `제안하기`가 주 동작이다 — 틀리면 비용: 진입점 하나는 줄 탭 하나.**
- S13 카드의 덮개 탭은 지금 "게시물 넘기기"였던 아래쪽 45%를 상세로 바꾼다. 브랜드 01과 같은 동작이라 앱 안에서 규칙이 하나가 된다.
- 준비 중 제목 상수 `creatorDetailSoon`은 쓰는 곳이 없어지므로 지운다(화면 문구가 아니라 자리 화면 제목).

### 4.4 소개 글 (bio)

**Ruling 9: 크리에이터 프로필에 소개 글(선택, 100자)을 더하고, 주소·전화번호 모양은 받지 않는다 — 7번 B5가 "소개 글은 크리에이터가 프로필에서 쓴다(100자까지)"로 이미 정했다. 공통 10장 "앱은 전화번호와 이메일을 보여 주는 기능이 없다"를 소개 글로 우회하지 못하게 한다 — 틀리면 비용: 걸러진 사람이 다시 쓰는 수고. 판별이 약하면 신고와 운영 명령(Ruling 17)으로 받친다.**
- 열 `creator_profiles.bio TEXT NULL`. 검사(서버): 앞뒤 공백 제거, 빈 값은 null, 100자 이하, 제어 문자 거부, `https?://`·`www.`·이메일 모양(`@`와 `.`가 있는 낱말)·숫자 9자 이상(사이의 `-`·공백·`.` 무시) 거부. 오류 문구 `[제안] 소개에는 연락처나 주소를 넣을 수 없어요.`(서버가 400 메시지로 내리고 앱이 칸 아래에 보인다).
- C1 화면: `[제안] 소개 (선택)` 칸, 여러 줄, 오른쪽 아래 `{n}/100`.

**Ruling 17: 운영 명령에 "크리에이터 소개·블로그 지우기"를 더한다(`yarn ops clear-creator-text --user <id> --field bio|blog`, 감사 기록 남김) — 이용자가 쓰는 공개 글이 새로 생겼고, 공통 19장의 신고·조치 체계(스토어 심사)에 맞춰 지울 수단이 있어야 한다. (다) 관리자 웹이 이 명령을 버튼으로 부를 수 있다 — 틀리면 비용: 명령 하나.**
- 명령은 spec 한 항목, `ops.service.ts` 메서드, **`ops.runner.ts`의 `dispatch` `case`** 한 벌이다 [코드: `api/src/ops/ops.runner.ts:79-125`가 `spec.name`으로만 분기하고 모르는 이름은 거절한다]. 보안 로그 `target`은 지금 협업·지급·환급·결제·신고·대화 id만 읽으므로 `user`를 더한다 [코드: `ops.runner.ts:35-42`]. 시험은 `OpsRunner.execute`를 거친다.

---

## 5. R4 크리에이터 블로그를 앱 안에서

### 5.1 현행
- 노출용 블로그 연결은 설계에 없다. `SnsConnection`에 `NAVER_BLOG` 값이 있으나 **네이버 블로그는 연결(토큰)이 불가능**하고 조회수는 캡처 증빙뿐이다 [`2026-11-23-sns-metrics-tracking-design.md` 2.4, 표 27행; 코드 `schema.prisma:855-902`].
- 네이버 정책: robots.txt를 무시한 수집에 법적 책임, **RSS로 공개된 것은 예외** [SNS 설계 114행]. 11/17 결정 "크롤링 안 함".
- 앱에는 웹뷰 패키지가 없고 `url_launcher ^6.3.3`만 있다 [코드: `app/pubspec.yaml`, `pubspec.lock` url_launcher 6.3.3 / url_launcher_ios 6.4.2]. 지금 쓰는 곳은 바깥 브라우저 열기 [코드: `app/lib/features/collaboration/presentation/link_launcher.dart:23` `LaunchMode.externalApplication`].

### 5.2 `url_launcher`의 앱 안 브라우저 모드 조사 결과
- `url_launcher` 6.3.3에는 `LaunchMode.inAppBrowserView`·`inAppWebView`가 있고 `supportsLaunchMode`, `closeInAppWebView`도 있다 [코드: `~/.pub-cache/.../url_launcher-6.3.3/lib/src/url_launcher_uri.dart:88,97`, `url_launcher_platform_interface-2.3.2/lib/src/types.dart:17,21`].
- iOS(`url_launcher_ios` 6.4.2): 앱 안 모드는 **`SFSafariViewController`**로 연다 [코드: `URLLaunchSession.swift:11-31`]. 앱 위에 전체 화면 시트로 뜨고 왼쪽 위 "완료"로 Cora에 돌아온다. 사파리 앱으로 나가지 않는다. 주소창·공유 버튼이 있다.
- Android: `inAppBrowserView`는 Custom Tabs(기기 기본 브라우저가 앱 위에 뜸), `inAppWebView`는 플러그인의 WebView 화면 [추정: 공식 문서 설명, 기기에서 확인 안 함 — 브리프 기준 화면 확인은 iPhone 한 대].
- 할 수 없는 것: Cora 화면 **안의 한 칸**(예: 프로필 아래 블로그 미리 보기)에 블로그를 끼워 넣는 것, 페이지 내용을 앱이 읽는 것. 둘 다 `webview_flutter` 같은 새 패키지가 필요하다.

### 5.3 바꾸는 것

**Ruling 10: 크리에이터는 네이버 블로그 아이디만 적고, 서버가 `https://m.blog.naver.com/{아이디}`를 만들어 내려 주며, 앱은 `url_launcher`의 `LaunchMode.inAppBrowserView`로 연다 — 새 패키지 없이 "새 브라우저 앱으로 나가지 않고 앱 안에서 모바일 블로그 화면"이라는 R4의 앞부분이 된다. 주소 대신 아이디만 받으므로 앱이 다른 사이트(피싱)를 열 수 없다. 내용을 읽거나 저장하지 않으므로 크롤링이 아니다 — 틀리면 비용: 아이디 규칙이 실제 네이버 규칙과 달라 일부 아이디가 거절되는 것(규칙 하나 고침).**
- 열 `creator_profiles.naver_blog_id TEXT NULL`. 검사: 소문자로 바꾸고 `^[a-z0-9_-]{4,20}$`(`[확인 필요]` 네이버 아이디 규칙: 5~20자 영소문자·숫자·`-`·`_`로 알려져 있으나 옛 아이디 예외가 있을 수 있어 4자부터 받는다). 사용자가 `blog.naver.com/abc`나 `https://m.blog.naver.com/abc` 주소를 붙여 넣으면 앱이 아이디만 떼어 보낸다(서버는 아이디만 받는다).
- 본인 확인을 하지 않는다: 블로그는 계정 연결 수단이 없다(5.1). 그래서 프로필에 `[제안] 크리에이터가 직접 적은 블로그 주소예요.`를 붙이고(4.3), 남의 블로그를 적으면 사용자 신고 → Ruling 17 명령으로 지운다. 본인 확인이 필요해지면 "블로그 소개 글에 확인 문구를 넣으면 공개 RSS로 확인"하는 길이 있다(9장, 법 확인 뒤).
- 앱: 새 포트 `core/browser/in_app_browser.dart` — `abstract class InAppBrowser { Future<bool> open(Uri url); }`, 구현 `UrlLauncherInAppBrowser`(`LaunchMode.inAppBrowserView`, 실패나 예외는 false), 시험용 `FakeInAppBrowser`, Riverpod `Provider`. 여는 주소는 `https`이고 호스트가 `m.blog.naver.com`일 때만 연다(서버를 믿지 않는 이중 검사).
**Ruling 19: 새 포트 `core/browser/InAppBrowser`는 만들되, 이미 있는 링크 검사 `openableLink`는 `core/browser/openable_link.dart`로 옮겨 하나만 두고 기존 `link_launcher.dart`가 다시 내보낸다(`export`). 바깥 브라우저 포트 `ExternalLinkLauncher`는 그 자리에 둔다 — 지금 `features/collaboration/presentation/link_launcher.dart`에 `ExternalLinkLauncher`(`externalApplication`)와 `openableLink`(http·https만 통과)가 있고 세 화면(`store_collaboration_page`, `store_result_page`, `view_report_page`)이 쓴다 [코드: `link_launcher.dart:5-15`, 위 세 파일의 `openableLink`·`externalLinkLauncherProvider`]. 새 포트(`open(Uri)`)는 모양이 같고 열리는 방식만 다르다(앱 안 `inAppBrowserView` / 바깥 `externalApplication`). 검사 함수가 둘이면 규칙이 갈라지므로 하나로 합치고, 두 포트 자체는 목적이 달라(증빙 링크는 바깥 앱, 블로그는 앱 안) 합치지 않는다. 앱 기능 폴더끼리 서로 파일을 import하지 않으려면 공용은 `core/`에 있어야 한다. `allowedBlogUrl`은 `openableLink`로 통과시킨 뒤 `https`·호스트 `m.blog.naver.com`·경로 한 마디로 좁힌다 — 틀리면 비용: 기존 세 화면은 파일을 고치지 않고 export 덕에 그대로 동작하므로, 합친 것이 문제면 export 한 줄을 지우고 두 사본으로 되돌린다. 나중에 `ExternalLinkLauncher`도 `core/browser/`로 옮기는 일은 협업 화면을 고치는 계획(7번 등)이 할 때 함께 한다.**
- C1 화면: `[제안] 네이버 블로그 (선택)` 칸, 힌트 `[제안] blog.naver.com/ 뒤의 아이디`, 오류 `[제안] 블로그 아이디를 확인해 주세요.`

**Ruling 11: `webview_flutter`(Cora 화면 안에 블로그를 끼워 넣기)는 들이지 않는다 — 새 패키지는 소유자 승인이 필요하고, 5.3의 앱 안 브라우저로 회의의 요구 대부분이 된다 — 틀리면 비용: 승인이 나면 같은 `InAppBrowser` 포트 뒤에 웹뷰 구현을 하나 더하는 작업(계획 부록 A, 소유자 승인 필요).**

---

## 6. R13 가게 카드를 한 화면에 두 개씩

### 6.1 현행
- 크리에이터 08의 덱은 캠페인 카드와 가게 카드를 한 장씩 섞어 보인다(하루 최대 10장). 가게 카드: 오른쪽 = `조건 그대로 지원`, 왼쪽 = 넘김, 위(보류)는 받지 않음 [코드: `app/lib/features/discovery/presentation/pages/creator_discovery_page.dart:281-296`, `.../viewmodels/creator_discovery_view_model.dart:156-219`]. 카드를 누르면 D2 가게 상세 [코드: 같은 페이지 `_openDetail`].
- 가게 사진은 대표 사진 한 장뿐이다(`stores.cover_photo_path`) [코드: `schema.prisma:183`].
- 되돌리기는 "오늘 내 마지막 결정 하나"를 서버에서 지운다 [코드: `api/src/discovery/discovery.service.ts:189-238`]. 지원(오른쪽)은 결정 기록이 아니라 되돌리지 못한다(`lastWasApply`) [코드: view model `:225-232`].
- 월드컵 대결(X21): 두 카드 위아래, 가운데 `VS`, 카드 전체가 "이거보다 좋아" 버튼, 사장님·브랜드 저장함에서만 [개정1119 4.4, 코드 `app/lib/features/world_cup/presentation/widgets/world_cup_card.dart`, 토큰 `core/theme/cora_world_cup_tokens.dart`].

### 6.2 해석

| 안 | 뜻 | 데이터 |
|---|---|---|
| **(가) 한 화면에 가게 둘** | 위·아래 반쪽에 서로 다른 가게. 하나를 눌러 상세 | 지금 데이터로 됨 |
| (나) 한 가게의 사진 둘 | 카드 하나를 위·아래로 쪼개 한 가게의 사진 두 장 | 가게 사진 여러 장 칸(새 테이블, 사장님 올리기 화면)이 필요 |

**Ruling 12: (가) 한 화면에 가게 둘로 한다 — 회의 말 "사진을 두 개씩 쪼개서 … 이상형 월드컵 같은 UI에도 편함 … 누르면 상세"는 둘 중 하나를 고르는 모양이고, 월드컵이 바로 그 모양이다. (나)는 가게 사진 여러 장이 먼저 있어야 한다 — 틀리면 비용: 이 묶음의 Task 10·11(앱만, 서버 변경 없음)을 버리고 가게 사진 여러 장(DB·A3·사장님 올리기)부터 하는 일. 소유자 질문 1.**

### 6.3 화면 구조 (짝 카드)

- **묶는 규칙(앱, 순수 함수)**: 오늘 목록에서 가게 카드를 차례대로 둘씩 묶는다. 짝은 첫 번째 가게의 자리에 놓이고, 짝이 안 맞는 마지막 한 가게는 지금처럼 한 장 카드다. 캠페인 카드는 그대로다. 서버는 바꾸지 않는다.
- **모양**: 덱 카드 한 장 크기 안에 위·아래 반쪽 두 개, 사이 간격 8. 반쪽마다 가게 사진(꽉 채움, `CoraNetworkPhoto`), 아래쪽 어둡게(월드컵 토큰의 `scrim`), 가게 이름(1줄), 보상 줄(최대 2줄), 다른 시·도면 오른쪽 위 시·도 표지(2장 Ruling 3 적용). 소개 한 줄과 꼬리표는 반쪽에 넣지 않는다(상세에 있다). 카드 맨 위 표지(지금 `내 원칙과 맞는 캠페인 {n} / {total}` 자리)에 `[제안] 마음에 드는 가게를 눌러 보세요`. `VS`는 두지 않는다(겨루기가 아니다).

**Ruling 13: 짝 카드의 손동작 — 반쪽 탭 = 그 가게의 D2 상세(지원·제안은 D2에서), 왼쪽 밀기·`넘기기` 버튼 = 두 가게 모두 넘김, 오른쪽·위 밀기와 `하트`·`저장` 버튼 = 받지 않고 제자리(안내 알림 `[제안] 두 가게 중 하나를 눌러 골라 주세요.`). 고르지 않은 쪽에는 아무 결정도 남기지 않는다 — 한 번의 밀기가 두 가게 중 어느 쪽인지 모호하면 지원(돈이 걸린 협업의 시작)이 잘못 나간다. 넘김은 둘 다라고 말할 수 있어 모호하지 않다 — 틀리면 비용: 앱 덱 조건 몇 줄. 실제 써 보고 "하나씩 넘기고 싶다"가 나오면 반쪽마다 작은 넘김 버튼을 더한다.**
- 둘 다 넘김: `PUT /discovery/store-passes/:storeId`를 두 번(지금 API). 두 번째가 실패하면 첫 번째는 남고 짝은 남은 한 가게짜리 카드로 다시 보인다.
- 넘김 알림은 지금 문구(`넘겼어요. …`)와 `이유 남기기` 그대로. 이유를 고르면 두 가게에 같은 이유를 저장한다(두 번 호출). (11/23 후속 P4가 `이유 남기기`를 없애면 함께 없어진다.)
- 되돌리기: 마지막 동작이 짝 넘김이면 서버 되돌리기를 두 번 부르고, 돌아온 대상이 그 짝의 가게일 때만 짝을 되살린다. 하나만 돌아오면 그 가게 한 장 카드로 되살린다. D2에서 지원한 뒤에는 지금처럼 되돌리지 못한다.
- 반쪽 하나가 끝나면(D2에서 지원·넘김, 되돌리기 일부) 짝은 남은 가게의 한 장 카드로 바뀐다.
- `Hero`: 반쪽 사진의 태그는 지금처럼 `store:<id>`(D2로 이어짐).
- 접근성: 짝 카드 전체에 `[제안] 가게 두 곳` 라벨, 반쪽마다 버튼 시맨틱스(라벨 `"{가게 이름}, {보상 줄}"` + 시·도, 힌트 `[제안] 두 번 눌러 가게 자세히 보기`). 밀기 대신 아래 버튼(`넘기기`)이 같은 일을 해서 스크린 리더로도 다 된다. 반쪽은 높이가 최소 44를 넘는다. 글자 1.3배에서 이름 1줄·보상 2줄이 넘치면 말줄임.
- 둘러보기(X4, 역할 없음)의 가게 카드는 바꾸지 않는다.

**Ruling 14: 월드컵 위젯(`WorldCupCard`)을 그대로 가져다 쓰지 않고, 같은 토큰(모서리·그림자·어둡게 덮개)과 같은 위아래 배치로 새 위젯 `StorePairCard`를 만든다 — `WorldCupCard`는 크리에이터 후보 모델과 `이거보다 좋아`를 품은 기존 화면(캔버스 100% 일치 대상)이라 고치면 월드컵 화면 시험이 흔들린다 — 틀리면 비용: 비슷한 위젯 둘. 나중에 디자이너가 손볼 때 공용 틀로 합친다.**

---

## 7. 서버와 데이터 (요약)

| 변경 | 내용 |
|---|---|
| `creator_profiles` | `nationwide BOOLEAN NOT NULL DEFAULT false`, `region_sido` NULL 허용, CHECK 제약, `bio TEXT NULL`, `naver_blog_id TEXT NULL`. **마이그레이션 하나**(`<ts>_creator_profile_region_bio_blog`), 새 테이블 없음(RLS 변경 없음), 직접 SQL에 `public.` 없음 |
| `featured_posts` | 구조 변경 없음. 한도 상수 3, 남에게는 순서 1~3만 |
| API | `GET/PUT /creators/me`(필드 추가·nullable), `GET /creators/me/featured-posts`(`hidden`), 새 `GET /creators/:id/profile` |
| 운영 명령 | `clear-creator-text`(Ruling 17) |
| 정렬 | 2.2 Ruling 2 |
| 생성 클라이언트 | `./scripts/gen-api.sh` 재생성 |

---

## 8. (가)·(다)와의 계약

| 상대 | 겹치는 것 | 약속 |
|---|---|---|
| (가) 협업 규칙 | 프로필의 `제안하기`가 A5(오퍼 보내기)를 연다 | 이 묶음은 `AppRoutes.storeOfferNew(creatorId)`와 저장함이 넘기는 `extra` 모양만 쓴다. (가)가 A5에 납품일 칸을 더해도 진입 인터페이스(경로·`extra`)를 바꾸지 않으면 영향이 없다. 바꾸면 (가)가 저장함·월드컵·프로필의 세 호출부를 같이 고친다 |
| (가) 협업 규칙 | 제안 단계 대화방 | 프로필에 `대화하기`를 넣지 않는다. (가)가 오퍼 단위 방을 열면 프로필 진입점은 (가) 이후 별도 판단 |
| (가) 협업 규칙 | 받은 제안의 "상대가 봤어요" | 닿지 않는다 |
| (가)·(다) | 생성 클라이언트 `app/packages/cora_api`, `api/openapi` 출력 | 세 묶음이 모두 API를 바꾼다. `gen-api.sh`는 **한 세션씩** 돌리고 커밋한 뒤 다음 세션이 다시 돌린다(조율 세션이 순서를 정함) |
| (다) 관리자 웹 | 크리에이터 정보 보기 | 새 열 `nationwide`·`bio`·`naver_blog_id`가 있다. 관리자 목록이 지역을 보이면 `nationwide`면 "전국"으로 |
| (다) 관리자 웹 | 운영 명령 | `clear-creator-text --user --field bio|blog`를 `api/src/ops/commands/command-specs.ts` 방식으로 더한다. (다)가 버튼으로 부를 수 있다. 명령 이름·인자는 이 문서가 정한 것을 쓴다 |
| (다) 관리자 웹 | `api/src/ops/**` 동시 수정 | 이 묶음은 명령 스펙 한 항목, 서비스 메서드 하나, `ops.runner.ts`의 `dispatch` `case` 하나(와 보안 로그 `target`의 `user`)만 더한다. 같은 파일을 같은 시각에 고치지 않도록 조율 세션이 순서를 정한다 |
| (가) 협업 규칙 2 | `api/src/stores/stores.service.ts` | (가)-2 T6이 `reservationRequired`를 가게 모델·`PATCH`에 더하고, 이 묶음은 같은 파일의 `regionTier` 사본 삭제와 `listPublished` 정렬만 고친다. 같은 파일의 다른 함수라 줄 단위 병합만 필요하다. `stores` **테이블**은 이 묶음이 고치지 않는다(Ruling 4) |

---

## 9. 보류 (이번에 하지 않음)

| 항목 | 이유 | 필요한 소유자 확인 |
|---|---|---|
| R9 가게 페이지 지도·과거 협업 사진(점주 동의) | 이번에는 안 함. 지도는 SDK·키가 필요하고 협업 사진 사용은 동의 흐름·저작권 확인이 먼저다(좌표는 이미 저장됨, 네이버 설계 7장) | 지도 SDK·키 준비, 협업 사진 동의 문안 |
| R12 유료 콘텐츠 10개 | 새 결제 상품이고 12번 출시 준비 뒤 | 가격·결제 방식 |
| R12 "최고 성과" 공개 | F4·G1 당사자만 규칙과 11/17 Q9가 열려 있음 | 크리에이터 동의 방식 또는 공개할 집계 범위 |
| R4 블로그 사진 자동 추출·RSS 읽기 | 법 확인 전. RSS는 "공개 예외"라는 근거가 있으나 본문 이미지 사용권은 따로다 | 변호사 확인(RSS 본문·이미지 사용) |
| R4 블로그 본인 확인(RSS 확인 문구) | RSS를 읽는 일이라 위와 같다 | 같음 |
| R4 Cora 화면 안 웹뷰 | 새 패키지(`webview_flutter`) | 패키지 승인(계획 부록 A) |
| R5 틱톡 노출 | 앱 출시·심사 뒤 | — |
| 입찰 공고형(R15·R16·R20: 입찰을 여러 개 내고, 내 입찰 현황 대시보드, 신청 기간 → 발표 → 체험·포스팅 기간) | 자막상 누가 입찰하는지(사장님 공고에 크리에이터가 입찰 / 크리에이터가 가격 제시)가 갈리고 교수 비딩 설계가 아직 없어 확정이 아니다. 7번 설계 B4·B7과 같은 문제라 이 묶음은 건드리지 않는다 | 입찰 주체와 가격 결정 방식, 신청·발표·체험 기간 도입 여부(교수 비딩 설계가 나온 뒤) |
| 모집 중인 가게만 노출·보증금·3회 거절(R10: 에스크로에 1만~5만 원을 걸고 세 번 거절하면 액티브 지위를 잃음) | 자막에서도 "아이디어, 확정 아님"이다. 보증금은 결제·에스크로 규칙을 바꾸므로 돈 규칙 설계가 먼저고, "모집 중" 상태와 3회 거절의 기준(무엇을 몇 번)도 정해지지 않았다 | 보증금 도입 여부·금액·환급 조건, "모집 중" 상태 개념, 거절 3회의 기준 |
| 가게 쪽 "지역 상관없음" | Ruling 4 | 소유자 질문 4 |
| 크리에이터의 가게 월드컵 | 크리에이터에게는 저장함에서 "제안하기"가 없다(개정1119 4.4). 짝 카드로 고르는 모양만 가져옴 | — |
| 브랜드의 B5 전환 | Ruling 7 | 7번 계획 실행 때 |

---

## 10. 소유자 질문 (설계가 갈리는 곳만)

답이 없으면 추천대로 진행한다.

1. **R13의 뜻**: 한 화면에 (가) 서로 다른 가게 둘(추천) / (나) 한 가게의 사진 둘. (나)면 가게 사진 여러 장 기능이 먼저다.
2. **R12 한도**: (나) 한도 3(추천, 이미 4개인 사람은 4번째를 숨김) / (가) 저장 4·노출 3.
3. **R4 웹뷰 패키지**: Cora 화면 안에 블로그를 끼워 넣기 위해 `webview_flutter`를 들일지. 추천은 지금은 들이지 않음(앱 안 브라우저로 충분).
4. **R6 가게 쪽 "상관없음"**: 가게가 크리에이터 지역 순서를 끄는 선택이 필요한지(프랜차이즈 본사 등). 추천은 만들지 않음.

---

## 11. 이 문서가 계획에 넘기는 것

- 계획: `docs/superpowers/plans/2026-11-25-meeting-1123-discovery-profile.md`(12개 작업).
- 마지막 작업(Task 12)이 공통 모델 4·8·14·16장, 개정1119 4.1·7장, 7번 설계 B5에 "2026-11-25 개정" 줄을 단다.
- 화면 확인은 iPhone 15 Pro 시뮬레이터(A45ED678-1E3E-44DB-A804-C7D5EEE74127) 한 대로 라이트·다크·글자 1.3배.
