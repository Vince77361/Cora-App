# 통화 전 확인 4가지 — Business Discovery·인사이트 권한·테스터·네이버 조회수 공개

- 확인일: 2026-12-12. 근거는 Meta 공식 문서(아래 링크)이고, 같은 날 읽었다.
- 함께 볼 문서: `sns-metrics-apis.md` 2장(인스타그램)·3장(네이버).
- 표시:
  - **[문서]** 공식 문서에 적혀 있다.
  - **[추론]** 문서에서 끌어낸 판단이다.
  - **[소유자 확인 필요]** 문서끼리 어긋나거나, Meta 앱 관리 화면·실제 계정으로만 알 수 있다.

---

## 1. Business Discovery를 회사 계정 하나로 쓸 수 있나, 조회수 숨기기를 켜면 어떻게 되나

**결론**
- 회사 계정 하나로 다른 프로페셔널 계정의 공개 릴스 `view_count`를 읽는 길은 있다.
- 다만 **Facebook Login 쪽 API**다. 그래서 지금 쓰는 Instagram Login 앱 설정과는 따로, 이런 준비가 필요하다.
  - Facebook Login 사용 사례
  - 회사 인스타그램 계정에 연결된 **페이스북 페이지**
  - 권한 세 개
- 심사 없는 Standard Access로 되는지는 **문서에 적혀 있지 않다.**
- 크리에이터가 조회수 숨기기를 켜면 그 값은 **오지 않는다.**

| 항목 | 내용 | 표시 |
|---|---|---|
| 로그인 방식 | Business Discovery는 "Facebook Login과 Unified Login에서 쓸 수 있다"고 적혀 있다. Instagram Login은 목록에 없다 | [문서] [D1][D2] |
| 필요한 토큰·권한 | 페이스북 사용자 토큰과 `instagram_basic`, `instagram_manage_insights`, `pages_read_engagement`. 페이지 역할을 비즈니스 관리자로 받았으면 `ads_management` 또는 `ads_read`도 필요하다 | [문서] [D2] |
| 페이스북 페이지 | Facebook Login은 "앱 사용자의 인스타그램 프로페셔널 계정이 페이스북 페이지에 연결돼 있어야 한다". Cora라면 회사 계정이 그 사용자다 | [문서] [D3] |
| Standard로 되나 | Business Discovery 문서에는 접근 수준이 **적혀 있지 않다.** 개요에는 두 가지만 있다. Standard는 "앱에 역할이 있는 사람만 쓰는 앱·개발·시험용"이다. Advanced는 "내가 소유·관리하지 않는 계정에 서비스하는 앱"용이고 심사와 사업자 인증(Business Verification)이 필요하다 | [문서] [D3] |
| ↳ 판단 | 호출하는 사람은 앱 역할이 있는 Cora 회사 계정이다. 그래서 Standard로 호출 자체는 될 수 있다. 하지만 남의 계정 데이터를 서비스에 쓰는 것이라 운영에서는 Advanced가 필요할 가능성이 있다. **개발 모드에서 한 번 호출해 보고, 앱 관리 화면의 권한 목록에서 위 세 권한의 접근 수준을 확인한다** | [추론] **[소유자 확인 필요]** |
| `view_count`가 세는 것 | "릴스의 조회수, 유료(광고)와 유기를 합친 값", "Business Discovery에서만". 2026-04-22부터는 페이스북에 같이 올린 영상의 페이스북 조회수도 합친다. 2025-12-03 changelog의 "인스타그램 조회수만"이라는 문구를 이 변경이 바꿨다 | [문서] [D4][D5] |
| 대상 형식 | 2025-06-16 changelog: "릴스에만, Business Discovery로만". **카드뉴스(캐러셀)·사진에는 `view_count`가 없다** | [문서] [D5] |
| 조회수 숨기기 | IG Media 제한 사항: "게시물 주인이 좋아요·댓글·조회수·리포스트·공유 표시를 끌 수 있고, 그러면 해당 필드가 오지 않는다". 숨기면 읽을 수 없다. 약관의 "숨기기 금지"는 "필드가 없으면 보류"로 바로 잡아낼 수 있다 | [문서] [D4] |
| 소유 확인 | Business Discovery는 아이디(username)로 공개 정보를 읽는다. 크리에이터가 그 아이디의 주인이라는 증명은 되지 않는다. 연결 없이 쓰려면 다른 증명이 필요하다. 예를 들어 Cora가 준 문구를 프로필 소개에 넣게 하고 `biography` 필드로 확인하는 방식이다 | [추론] |
| 부스트 금지 약관과의 관계 | `view_count`에 광고 조회가 섞여도 API로는 나눌 수 없다. 반면 Instagram Login 인사이트 `views`는 "유기 반응만" 센다(`sns-metrics-apis.md` 2.5). 부스트 금지는 약관으로만 지킬 수 있다 | [문서]+[추론] |

## 2. 조회수 권한(`instagram_business_manage_insights`)을 Instagram Login으로 Advanced Access 신청할 수 있나

**결론: 문서끼리 어긋난다. 소유자가 Meta 앱 관리 화면에서 직접 봐야 한다.**

| 문서 | 내용 | 출처 |
|---|---|---|
| 개요(Instagram Login 열) | Advanced Access 권한 목록: `instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_comments`, `instagram_business_manage_messages`, Human Agent. **`instagram_business_manage_insights`가 없다** | [D3] |
| 앱 심사 문서 | 위와 같은 목록이고, 역시 **없다**(Facebook Login 쪽에는 `instagram_manage_insights`가 있다) | [D6] |
| 2025-03-24 Meta 개발자 블로그 | Instagram Login에 인사이트를 열면서 "`instagram_business_manage_insights` 권한을 요청해야 한다", "모든 앱 사용자에게 받으려면 Advanced Access가 필요하다" | [D7] |
| 미디어 인사이트 문서 | Instagram Login에서는 `instagram_business_basic`과 `instagram_business_manage_insights`가 필요하다 | [D8] |

- 블로그는 이 권한에 Advanced Access가 "필요하다"고 쓴다. 그런데 심사 문서의 신청 목록에는 없다. 목록이 갱신되지 않았을 가능성이 높다 [추론].
- **[소유자 확인 필요]** 이렇게 확인한다.
  1. 앱 관리 화면 → 인스타그램 → "Instagram 로그인으로 API 설정" → "앱 검수 완료"로 들어간다.
  2. 신청 목록(App Review → 권한 및 기능)에 `instagram_business_manage_insights`가 보이는지 본다.
  3. 보이면 그대로 신청한다.
  4. 안 보이면 두 길이 있다: Meta 지원에 문의하거나, Facebook Login 사용 사례의 `instagram_manage_insights`로 신청한다. 후자는 크리에이터에게 페이스북 페이지가 필요하다.
- 일부 권한은 Advanced Access를 신청하기 전에 **성공한 API 호출이 1번 이상** 있어야 한다 [D6]. 테스터 계정으로 조회수를 한 번 읽는 것이 그 조건도 채운다.

## 3. 인스타 테스터 초대를 어떻게 수락하나, 앱 하나에 몇 명까지인가

| 항목 | 내용 | 표시 |
|---|---|---|
| 인원 | "대부분의 앱은 (비즈니스와) 연결되지 않으면 테스터 50명까지". **사업자 인증을 마친 비즈니스 포트폴리오에 연결하면 분석 사용자와 테스터를 합쳐 500명까지.** 관리자는 500명까지 | [문서] [D9] |
| 추가 | 앱 관리 화면에서 인스타그램 계정을 테스터로 추가한다. "계정은 공개여야 한다", "여러 계정을 추가할 수 있다" | [문서] [D10] |
| 페이스북 계정 필요 여부 | 테스터는 "등록된 Meta 개발자와 일반 사용자" 모두 초대할 수 있다. 관리자·개발자·분석 사용자와 달리 Meta 개발자 계정이 꼭 필요하지는 않다. Instagram Login 테스터에게 페이스북 계정이 필요한지는 적혀 있지 않다 | [문서] [D9] / **[소유자 확인 필요]** |
| 수락 방법 | 공식 문서에는 인스타그램 쪽 수락 경로가 **없다**(페이스북 테스터 경로만 있다). Meta 개발자 커뮤니티 답변과 여러 연동 안내서는 이 경로를 적는다: 인스타그램 웹에 로그인 → 프로필 설정 → "앱 및 웹사이트" → "테스터 초대" 탭 → 수락. 앱 관리 화면에서는 일반 "Tester"가 아니라 **"Instagram Tester"** 역할로 초대해야 한다고도 적는다 | [3자] [D11] **[소유자 확인 필요 — 첫 테스터 한 명으로 경로를 확인한다]** |
| 개발 모드에서 권한 받기 | "테스터는 개발 중인 앱에 어떤 권한이든 줄 수 있다"(앱 역할 문서). Standard Access는 "앱에 역할이 있는 사람만 쓰는 앱·개발·시험용". 테스터인 크리에이터는 심사 전에도 연결하고 조회수를 읽을 수 있다. 다만 두 인스타 권한을 콕 집어 적은 문장은 없다 | [문서]+[추론] [D3][D9] |
| 계정 유형 | "앱 사용자는 인스타그램 프로페셔널 계정이 있어야 한다. 프로페셔널 계정은 비즈니스나 크리에이터다." 개인 계정은 연결할 수 없다. 소유자가 정한 "비즈니스·크리에이터 계정만 가입"과 맞다 | [문서] [D3] |

**시범 운영에 주는 뜻 [추론]**
- 사업자 인증 전에는 시범 동네 크리에이터를 50명까지 테스터로 넣을 수 있다. 인증 뒤에는 500명까지다.
- 테스터마다 이 일이 필요하다.
  - 인스타 계정을 공개로 둔다.
  - 초대를 수락한다.
  - 프로페셔널 계정으로 바꾼다.
- 시범에서 성공한 호출과 화면 녹화는 심사 자료로 쓸 수 있다(2장 마지막 줄).

## 4. 네이버 블로그에 글별 조회수 공개 설정이 있나

**결론: 공식 근거를 찾지 못했다. [소유자 확인 필요]**

- 네이버 고객센터(help.naver.com)와 개발자 문서에서 "글별 조회수를 남에게 보이게 하는 설정"을 찾지 못했다.
  - 검색에 나온 것은 3자 블로그뿐이었다. 그 글들도 글 공개 범위(전체·이웃·서로이웃·비공개)만 다룬다.
  - 고객센터는 이 도구로 열리지 않는다(2026-11-23·12-03 조사와 같음).
- 공식 API로는 조회수가 나오지 않는다. RSS에도 조회수 필드가 없다(`sns-metrics-apis.md` 3.1·3.4).
- **확인 방법(2분):**
  1. 소유자 블로그의 PC "관리 → 기본 설정"과 "꾸미기 설정"에서 조회수·방문자 수 표시 항목을 찾는다.
  2. 로그아웃한 브라우저(또는 다른 계정)로 공개 글 하나를 열어, 글에 조회수가 보이는지 본다.
  - 방문자 수(블로그 전체)만 공개 설정이 있고 글별 조회수가 없다면, 소유자 메시지대로 블로그 성과는 **추적 링크 클릭 수나 매장 쿠폰 사용 수**로 재는 쪽으로 간다.

---

## 출처 (2026-12-12 확인)

- [D1] Business Discovery — https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/business-discovery
- [D2] IG User Business Discovery 참조 — https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/business_discovery
- [D3] Instagram Platform 개요 — https://developers.facebook.com/documentation/instagram-platform/overview.md
- [D4] IG Media 참조(필드 표·제한 사항) — https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media
- [D5] Instagram Platform changelog(2025-06-16, 2025-12-03, 2026-04-22) — https://developers.facebook.com/documentation/instagram-platform/changelog/
- [D6] App Review for Instagram API — https://developers.facebook.com/documentation/instagram-platform/app-review
- [D7] Meta 개발자 블로그 2025-03-24 "User and Media Insights on Instagram API with Instagram Login" — https://developers.facebook.com/blog/post/2025/03/24/user-and-media-insights-on-instagram-api-with-instagram-login/
- [D8] Instagram Media Insights — https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights
- [D9] App Roles — https://developers.facebook.com/documentation/development/build-and-test/app-roles
- [D10] Create a Meta App for Instagram Platform — https://developers.facebook.com/documentation/development/create-an-app/other-app-types/instagram-apis.md
- [D11] Meta 개발자 커뮤니티 "Instagram Testers are (pending)…" (3자 답변) — https://developers.facebook.com/community/threads/2645731442173067/
