# 인스타그램·네이버 성과 지표 API — 요청·응답 정리

- 확인한 날짜: 2026-12-03 (모든 링크를 이 날 다시 열었다. 키를 쓰거나 실제 API를 부르지 않았다)
- 출발점: `docs/superpowers/specs/2026-11-23-sns-metrics-tracking-design.md` 2.1(인스타그램)·2.4(네이버 블로그). 이 문서는 그 설계가 비워 둔 **엔드포인트·파라미터·권한·응답 모양**을 채우고, 설계 뒤에 달라진 점을 적는다.
- 표기
  - **[공식 예시]** 공식 문서의 예시를 그대로 옮김(주석만 한국어로 덧붙임)
  - **[필드 목록으로 구성]** 공식 문서의 필드 표만 보고 만든 예시. 값은 지어낸 것이고, 실제 응답과 순서·형식이 다를 수 있다
  - **[추론]** 공식 문서의 구조에서 이끌어낸 판단 · **[3자]** 공식이 아닌 출처 · **[확인 못 함]** 문서에서 찾지 못함(없다는 뜻이 아니다)
- 출처 번호 `[S1]` 등은 6장에 있다.

---

## 1. 한눈에 보기

| 플랫폼 | API | 조회수를 주나 | 인증 | 핵심 제한 |
|---|---|---|---|---|
| 인스타그램 | Instagram API with Instagram Login — `GET /{ig-media-id}/insights?metric=views,…` | **예** — `views`(인스타그램 안 재생 수, "개발 중" 지표), 릴스는 `crossposted_views`·`facebook_views`도 | Business Login for Instagram(OAuth 2.0). 크리에이터 본인 동의. `instagram_business_basic` + `instagram_business_manage_insights` [S2][S5] | 프로페셔널(비즈니스·크리에이터) 계정만. 지표 최대 48시간 지연, 2년 보관. 앱·사용자 쌍별 24시간 `4800 × 노출 수`, 초과 시 80002. 남이 모르는 사람을 연결하려면 Advanced Access(앱 심사 + Business Verification) [S5][S9][S11] |
| 인스타그램 | Business Discovery (`business_discovery{media{view_count}}`) | 예(릴스 `view_count`) — 단 **유료 조회 포함**, 2026-04-22부터 페이스북 크로스포스트 포함 | Facebook Login 또는 Unified Login 전용(Instagram Login에서는 안 됨) [S12] | Cora가 고른 Instagram Login 경로와 맞지 않고, 유기 조회만 셀 수 없다 → 쓰지 않는다 |
| 네이버 블로그 | (없음) | **아니오** — 블로그 글 조회수·통계 API는 개발자센터 목록에도 NAVER API HUB 목록에도 없다 [S20][S21][S23] | — | 크리에이터가 본인 통계 화면을 캡처해 제출하는 길뿐 |
| 네이버 | 블로그 검색 (`/v1/search/blog` → API HUB `/search/v1/blog`) | 아니오 — 제목·링크·요약·블로그 이름·블로그 주소·작성일만 [S22][S24] | Client ID/Secret 헤더(로그인 불필요) | 개발자센터: 하루 25,000회. API HUB: 검색 카테고리 합산 **월 775,000건**, 키당 50 RPS, 지금은 한시 무료 [S22][S25]. **검색 API가 API HUB로 옮겨 가는 중**(2.2.2 참고) |
| 네이버 | 네이버 로그인 + 회원 프로필 (`/v1/nid/me`) | 아니오 — 회원 프로필만, **블로그 scope 없음** | OAuth 2.0(또는 OIDC+PKCE) [S26][S27] | 돌려주는 `id`는 앱마다 다른 일련번호이고 네이버 아이디를 주지 않는다 → 블로그 소유 증명에 못 쓴다 |
| 네이버 블로그 | 블로그 RSS (`rss.blog.naver.com/{blogId}.xml`) | 아니오 — 제목·링크·본문·태그·발행일 | 없음(공개 RSS) | 최근 약 50건. HTTP/1.1 이상만(2025-12-04부터) [S29] |

---

## 2. 인스타그램 (Instagram API with Instagram Login)

**왜 이 경로인가.** 공식 개요는 세 가지 설정을 둔다 [S1].

- **Instagram Login**: 인스타그램 아이디로 로그인, 페이스북 페이지 불필요, 비즈니스 포트폴리오도 로그인 흐름에서는 불필요. 호스트 `graph.instagram.com`. 인사이트 지원.
- **Unified Login**: 공식 문서가 **"신규 연동에 권장"**한다. 그러나 앱 쪽에 비즈니스 포트폴리오가 필요하고, 연결하는 사람(크리에이터)도 "인스타그램 자산을 소유한 비즈니스 포트폴리오에 접근"할 수 있어야 한다고 적혀 있다 [S1][S13]. 개인 크리에이터에게 무겁다 [추론].
- **Facebook Login**: 인스타그램 계정이 페이스북 페이지에 연결돼 있어야 한다. Business Discovery·`total_views` 같은 일부 기능은 이쪽 전용이다 [S1][S5][S12].

설계의 결정(Instagram Login)은 그대로 유지할 근거가 있다. 다만 Meta가 신규에 Unified Login을 권한다는 점은 소유자가 알고 있어야 한다.

**API 버전.** 문서 기준 최신은 `v27.0`이다 [S3][S5]. 아래 예시는 공식 예시를 옮긴 것이라 버전이 섞여 있지 않도록 모두 `v27.0`으로 나온다.

---

### 2.1 OAuth — 인가 → 짧은 토큰 → 긴 토큰(60일) → 갱신

#### 2.1.1 인가 URL

- **용도**: 크리에이터를 인스타그램 동의 화면으로 보낸다. 동의하면 `redirect_uri`로 `code`가 돌아온다.
- **요청**: `GET https://www.instagram.com/oauth/authorize` [S2]

| 파라미터 | 필수 | 값 |
|---|---|---|
| `client_id` | 예 | 앱 대시보드의 **Instagram App ID**(Meta App ID가 아니다) |
| `redirect_uri` | 예 | 대시보드에 등록한 OAuth redirect URI와 정확히 같아야 함(대시보드가 끝에 `/`를 붙였을 수 있음) |
| `response_type` | 예 | `code` |
| `scope` | 예 | 쉼표 구분. Cora는 `instagram_business_basic,instagram_business_manage_insights` |
| `state` | 아니오 | CSRF 방지 값. 돌아올 때 그대로 붙어 온다 |
| `force_reauth` | 아니오 | `true`면 이미 인스타그램에 로그인돼 있어도 다시 로그인시킨다. 모바일에서 넣기를 권장(2025-06-14 changelog) |
| `enable_fb_login` | 아니오 | 기본 `true`. 로그인 화면에 "페이스북으로 로그인" 버튼을 보일지 |

- **응답 예시** [공식 예시] [S2]

```text
# 인가 URL (읽기 좋게 줄바꿈)
https://www.instagram.com/oauth/authorize
  ?client_id=990602627938098
  &redirect_uri=https://my.m.redirect.net/
  &response_type=code
  &scope=
    instagram_business_basic,
    instagram_business_manage_messages,
    instagram_business_manage_comments,
    instagram_business_content_publish

# 성공 시 돌아오는 주소. 끝의 #_ 는 code가 아니므로 잘라낸다
https://my.m.redirect.net/?code=abcdefghijklmnopqrstuvwxyz#_

# 사용자가 거절한 경우
https://my.m.redirect.net/auth/
  ?error=access_denied
  &error_reason=user_denied
  &error_description=The+user+denied+your+request
```

- **주의**
  - `code`는 **1시간 유효, 한 번만** 쓸 수 있다 [S2].
  - 옛 scope 값(`business_basic` 등)은 2025-01-27에 폐지됐다. `instagram_business_*`만 쓴다 [S2][S4].
  - `enable_fb_login`은 2025-06-14 changelog에서 "폐지"로 적혔다가 2026-02-06 changelog에서 다시 도입됐다 [S4]. 지금 문서는 파라미터로 설명한다.
  - 앱 심사 문서는 "현재 Instagram Login을 지원하는 플랫폼은 웹·모바일 웹뿐"이라고 적는다 [S10]. Flutter 앱은 인앱 브라우저/외부 브라우저로 이 URL을 열고 서버 콜백으로 받아야 한다 [추론].

#### 2.1.2 code → 짧은 토큰(1시간)

- **용도**: 서버에서 `code`를 짧은 Instagram User 토큰으로 바꾼다.
- **요청**: `POST https://api.instagram.com/oauth/access_token` (form 필드) [S2]

| 필드 | 값 |
|---|---|
| `client_id` | Instagram App ID |
| `client_secret` | Instagram App Secret |
| `grant_type` | `authorization_code` |
| `redirect_uri` | 인가 때와 같은 값 |
| `code` | 콜백으로 받은 값 |

- **응답 예시** [공식 예시] [S2]

```json
{
  "data": [
    {
      "access_token": "EAACEdEose0...",
      "user_id": "1020...",
      "permissions": "instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments,instagram_business_content_publish"
    }
  ]
}
```

실패 예시 [공식 예시] [S2] — 이 엔드포인트만 그래프 API 오류 모양(`error{}`)과 다르다:

```json
{
  "error_type": "OAuthException",
  "code": 400,
  "error_message": "Matching code was not found or was already used"
}
```

- **주의**
  - 공식 예시는 `data` 배열로 감싸져 있다. 감싸지 않은 평면 객체(`{"access_token":…,"user_id":…,"permissions":[…]}`)로 온다는 3자 구현 글들이 있어 **두 모양을 모두 받도록** 파싱한다 [확인 못 함 — 실제 응답은 개발 모드에서 한 번 찍어 확정].
  - `user_id`는 이 앱 범위의 인스타그램 사용자 ID다. `/me`의 `user_id`(= IG 프로페셔널 계정 ID, 웹훅의 `id`)와 같은지는 2.2에서 `/me`로 다시 받아 저장한다 [추론].
  - `permissions`로 사용자가 실제로 동의한 범위를 확인한다. `instagram_business_manage_insights`가 빠졌으면 조회수 수당 계약을 막아야 한다 [추론].

#### 2.1.3 짧은 토큰 → 긴 토큰(60일)

- **요청**: `GET https://graph.instagram.com/access_token` [S2][S7]

| 파라미터 | 값 |
|---|---|
| `grant_type` | `ig_exchange_token` |
| `client_secret` | Instagram App Secret |
| `access_token` | 유효한 짧은 토큰 |

- **응답 예시** [공식 예시] [S7]

```json
{
  "access_token": "lZAfb2dhVW...",
  "token_type": "bearer",
  "expires_in": 5184000
}
```

- **주의**: 앱 시크릿이 들어가므로 **서버에서만** 부른다(문서가 명시) [S2][S7]. `expires_in`(초)을 그대로 저장해 만료 시각을 계산한다.

#### 2.1.4 긴 토큰 갱신

- **요청**: `GET https://graph.instagram.com/refresh_access_token` [S6]

| 파라미터 | 값 |
|---|---|
| `grant_type` | `ig_refresh_token` |
| `access_token` | 만료 전인 긴 토큰 |

- **응답 예시** [공식 예시] [S6]

```json
{
  "access_token": "c3oxd...",
  "token_type": "bearer",
  "expires_in": 5183944
}
```

- **주의**
  - 조건 세 가지: 발급 후 **24시간 이상**, **아직 만료 전**, 사용자가 `instagram_business_basic`을 준 상태. 갱신하면 그 시점부터 60일 [S2][S6].
  - **60일 동안 갱신하지 않으면 만료되고 다시 갱신할 수 없다** → 크리에이터가 재연결해야 한다 [S2]. 매일 측정하는 Cora는 측정 잡에서 "만료 N일 전이면 갱신"을 함께 돌리면 된다 [추론].

---

### 2.2 프로필 — `GET /me`

- **용도**: 연결한 계정의 IG 사용자 ID·아이디·계정 유형·팔로워 수를 받는다. 링크 제출 때 소유 확인(아이디 비교)에 쓴다.
- **요청**: `GET https://graph.instagram.com/v27.0/me?fields={fields}&access_token={token}` [S3][S8]
- **요청할 수 있는 필드** [S3]

| 필드 | 뜻 |
|---|---|
| `id` | 앱 범위 ID |
| `user_id` | 인스타그램 프로페셔널 계정 ID(`<IG_ID>`). 웹훅의 `id`와 같은 값. **미디어 조회의 `{ig-user-id}`에 이것을 쓴다** |
| `username` | 인스타그램 아이디 |
| `name` | 이름 |
| `account_type` | `Business` 또는 `Media_Creator` |
| `profile_picture_url` | 프로필 사진 URL |
| `followers_count` | 팔로워 수 |
| `follows_count` | 팔로잉 수 |
| `media_count` | 게시물 수 |

- **응답 예시** [공식 예시] [S3] (`fields=user_id,username`)

```json
{
  "data": [
    {
      "user_id": "<IG_ID>",
      "username": "<IG_USERNAME>"
    }
  ]
}
```

- **응답 예시** [필드 목록으로 구성] (`fields=user_id,username,account_type,followers_count,media_count`)

```json
{
  "user_id": "17841400000000000",
  "username": "cora_creator_sample",
  "account_type": "Media_Creator",
  "followers_count": 1234,
  "media_count": 87,
  "id": "26000000000000000"
}
```

- **주의**
  - 공식 예시는 `data` 배열로 감싸져 있지만(원문 예시에는 쉼표도 빠져 있다), `/me`는 노드 조회라 평면 객체로 오는 것이 그래프 API의 일반 모양이다 [추론]. 둘 다 받도록 만든다.
  - 개인 계정은 연결 자체가 안 되고, 연결 후 개인 계정으로 바꾸면 호출이 `(#10) Access is denied because the instagram account type is not business or creator.`로 실패한다 [S13].
  - 계정 인사이트(`/{ig-user-id}/insights`) 일부 지표는 팔로워 100명 미만 계정에서 나오지 않는다 [S11]. 게시물 인사이트에는 이런 문구가 없다.

---

### 2.3 미디어 목록 — `GET /{ig-user-id}/media`

- **용도**: 연결 계정의 게시물 목록. 제출된 링크의 shortcode와 맞춰 media id를 찾는다(2.6).
- **요청**: `GET https://graph.instagram.com/v27.0/{ig-user-id}/media?fields=…&access_token=…` [S3][S14]
  - `fields`: `id,caption,media_type,media_product_type,permalink,shortcode,timestamp,like_count,comments_count,thumbnail_url` 중 필요한 것 [S15]
  - 시간 범위: `since`·`until`(Unix 시각) — "time-based pagination" 지원 [S14]
  - 페이지 크기 `limit`: 그래프 API 공통 파라미터. 이 엔드포인트 문서에는 적혀 있지 않다 [확인 못 함]
- **응답 예시** [공식 예시] [S3] (fields 없이 부른 경우 — id만 온다)

```json
{
  "data": [
    { "id": "17918195224117851" },
    { "id": "17895695668004550" },
    { "id": "17899305451014820" },
    { "id": "17896450804038745" },
    { "id": "17881042411086627" },
    { "id": "17869102915168123" }
  ],
  "paging": {
    "cursors": {
      "before": "QVFIUkdGRXA2eHNNTUs4T1ZAXNGFxQTAtd3U4QjBLd1B2NXRMM1NkcnhqRFdBcEUzSDVJZATFoLWtXMWZAGU2VrRTk2RHVtTVlDckI2NjN0UERFa2JrUk4yMW13",
      "after": "QVFIUmlwbnFsM3N2cV9lZAFdCa0hDeV9qMVliT0VuMmJyNENxZA180c0t6VjFQVEJaTE9XV085aU92OUFLNFB6Szd2amo5aV9rTlVBcnNlWmEtMzYxcE1HSFR3"
    }
  }
}
```

- **응답 예시** [필드 목록으로 구성]

```json
{
  "data": [
    {
      "id": "17895695668004550",
      "caption": "성수동 ○○카페 신메뉴 #광고",
      "media_type": "VIDEO",
      "media_product_type": "REELS",
      "permalink": "https://www.instagram.com/reel/DAbCdEfGhIj/",
      "shortcode": "DAbCdEfGhIj",
      "timestamp": "2026-11-30T09:12:00+0000",
      "like_count": 120,
      "comments_count": 8
    }
  ],
  "paging": {
    "cursors": { "before": "QVFI...", "after": "QVFI..." },
    "next": "https://graph.instagram.com/v27.0/17841400000000000/media?fields=...&after=QVFI..."
  }
}
```

- **주의**
  - **최근 만든 순 최대 1만 건**만 돌려준다. 스토리는 나오지 않는다(`/{ig-user-id}/stories`를 따로 부른다) [S14].
  - `paging.next`는 그래프 API의 일반 페이지 모양이다. 공식 예시에는 `cursors`만 있다 → `next`가 없으면 `after` 커서로 다음 페이지를 부른다 [추론].
  - **`media_product_type`은 IG Media 필드 표에 "Instagram API with Facebook Login 전용"이라고 적혀 있다** [S15]. Instagram Login에서 이 필드가 오지 않으면 릴스/피드 구분은 `permalink` 경로(`/reel/` vs `/p/`)와 `media_type`으로 한다 [추론 — 개발 모드에서 확인 필요]. 같은 표에 `caption`도 "Facebook Login 전용"으로 적혀 있어 같은 확인이 필요하다.
  - `like_count`·`comments_count`는 그 게시물 자체의 숫자이고 광고(부스트)에 붙은 반응은 빠진다. 소유자가 좋아요 수를 숨기면 간접 조회에서 `like_count`가 빠질 수 있다 [S15].
  - `media_url`은 저작권 음원이 들어간 영상에서 빠진다(2026-07-30 changelog, 본인 미디어도 해당). 200 응답은 그대로이므로 선택 필드로 다룬다 [S4][S15].

---

### 2.4 미디어 하나 — `GET /{ig-media-id}`

- **용도**: 게시물 하나의 메타데이터. 측정 때 "아직 존재하는가"와 소유자 확인에도 쓴다.
- **요청**: `GET https://graph.instagram.com/v27.0/{ig-media-id}?fields=…&access_token=…` — 권한 `instagram_business_basic` [S15]
- **응답 예시** [공식 예시] [S15]

```json
{
  "id": "17918920912340654",
  "media_type": "IMAGE",
  "media_url": "https://sconten...",
  "owner": {
    "id": "17841405309211844"
  },
  "timestamp": "2019-09-26T22:36:43+0000"
}
```

- **주의**
  - `owner`는 **조회하는 사용자가 그 미디어를 만든 경우에만** 오고, 아니면 `username`이 대신 온다 [S15]. 즉 `owner.id == 연결 계정 user_id`면 소유가 확인된다 [추론].
  - `view_count` 필드는 **Business Discovery 전용**이고 유료+유기 합산이다. 본인 미디어의 조회수는 이 필드가 아니라 2.5 인사이트의 `views`로 읽는다 [S15].
  - `total_views_count`·`saved_count`·`shares_count`·`reposts_count`(2026-04-22 추가)는 **Facebook Login 전용**이다 [S4][S15].
  - 앨범(캐러셀) 자식에는 `permalink`를 쓸 수 없다 [S15].

---

### 2.5 미디어 인사이트 — `GET /{ig-media-id}/insights`

- **용도**: 조회수(`views`)와 도달·좋아요·댓글·저장·공유. **Cora 정산의 입력값을 여기서 읽는다.**
- **요청**: `GET https://graph.instagram.com/v27.0/{ig-media-id}/insights?metric={쉼표 목록}&access_token=…` [S5]
  - 권한(Instagram Login): `instagram_business_basic`, `instagram_business_manage_insights`
  - `metric` 필수. `period`는 받을 수 있는 값이 `day, week, days_28, month, lifetime, total_over_range`로 적혀 있지만, 응답 설명에는 "period는 자동으로 `lifetime`이고 바꿀 수 없다"고 적혀 있다 → 미디어 인사이트는 **누적값 하나**로 본다 [S5]
  - `breakdown`: `profile_activity`에 `action_type`, `navigation`에 `story_navigation_action_type`만 [S5]
- **지표와 미디어 종류** [S5]

| 지표 | FEED(게시물·캐러셀 상위) | REELS | STORY | 비고 |
|---|---|---|---|---|
| `views` | O | O | O | 인스타그램 안 재생 총 횟수. **"개발 중"** |
| `reach` | O | O | O | 고유 계정 수. **추정치** |
| `likes` | O | O | – | 유기만 |
| `comments` | O | O | – | 유기만 |
| `saved` | O | O | – | |
| `shares` | O | O | O | |
| `total_interactions` | O | O | O | 좋아요+저장+댓글+공유 − 취소. **"개발 중"** |
| `reposts` | O | O | O | 2025-12-03 추가 |
| `follows` | O | – | O | |
| `profile_visits` | O | – | O | |
| `profile_activity` | O | – | O | breakdown `action_type` |
| `ig_reels_avg_watch_time` | – | O | – | |
| `ig_reels_video_view_total_time` | – | O | – | 다시보기 포함 총 재생 시간. "개발 중" |
| `reels_skip_rate` | – | O | – | 첫 3초 안에 넘긴 비율. 추정·개발 중 (2025-12-03) |
| `crossposted_views` | – | O | – | 인스타+페이스북 합산. **페이스북 공유가 안 됐으면 오류** |
| `facebook_views` | O | O | O | 페이스북 재생. 공유 안 됐으면 오류. 2026-04-22에 FEED·STORY로 확대 |
| `navigation` | – | – | O | breakdown `story_navigation_action_type` |
| `replies` | – | – | O | 유럽·일본 사용자 스토리는 0 |
| `link_clicks` | – | – | O | **Facebook Login 전용**(2026-06-22) |
| `total_views`·`total_likes`·`total_comments` | O | O | (total_views만 STORY) | 광고·부스트·페이스북 포함 합계. **Facebook Login 전용**(2026-04-22) |
| `impressions` | (2024-07-02 이전 게시물만) | – | (이전만) | 폐지 |

- **폐지된 지표** [S4][S5]: `plays`, `clips_replays_count`, `ig_reels_aggregated_all_plays_count`, `impressions`(2024-07-02 이후 게시물; 모든 버전에 2025-04-21부터 오류), `video_views`(2024-10-02 공지, v21.0+부터, 모든 버전은 2025-01-08부터), 그 밖에 v18 시절 `engagement` 등. 대체는 `views`·`total_interactions`.
- **응답 모양** [공식 예시] [S5]

```json
{
  "data": [
    {
      "name": "<NAME>",
      "period": "<PERIOD>",
      "values": [ { "value": "<VALUE>" } ],
      "title": "<TITLE>",
      "description": "<DESCRIPTION>",
      "total_value": {
        "value": "<VALUE>",
        "breakdowns": [
          {
            "dimension_keys": ["<DIMENSION_KEY_1>"],
            "results": [
              { "dimension_values": ["<DIMENSION_VALUE_1>"], "value": "<VALUE>" }
            ]
          }
        ]
      },
      "id": "<ID>"
    }
  ]
}
```

(원문은 `<VALUE>`를 따옴표 없이 쓴다. 실제 값은 정수다. `total_value`는 breakdown을 요청했을 때만 온다.)

- **응답 예시** [공식 예시 — Instagram Login, 스토리 `navigation`] [S5]

```json
{
  "data": [
    {
      "name": "navigation",
      "period": "lifetime",
      "values": [ { "value": 25 } ],
      "title": "Navigation",
      "description": "This is the total number of actions taken from your story. These are made up of metrics like exited, forward, back and next story.",
      "total_value": {
        "value": 25,
        "breakdowns": [
          {
            "dimension_keys": ["story_navigation_action_type"],
            "results": [
              { "dimension_values": ["tap_forward"], "value": 19 },
              { "dimension_values": ["tap_back"], "value": 4 },
              { "dimension_values": ["tap_exit"], "value": 1 },
              { "dimension_values": ["swipe_forward"], "value": 1 }
            ]
          }
        ]
      },
      "id": "17969782069736348/insights/navigation/lifetime"
    }
  ]
}
```

- **응답 예시** [필드 목록으로 구성 — 릴스, `metric=views,reach,likes,comments,saved,shares,total_interactions`] (title·description 문구는 실제와 다를 수 있다)

```json
{
  "data": [
    { "name": "views", "period": "lifetime", "values": [ { "value": 15320 } ],
      "title": "<TITLE>", "description": "<DESCRIPTION>",
      "id": "17895695668004550/insights/views/lifetime" },
    { "name": "reach", "period": "lifetime", "values": [ { "value": 11040 } ],
      "title": "<TITLE>", "description": "<DESCRIPTION>",
      "id": "17895695668004550/insights/reach/lifetime" },
    { "name": "likes", "period": "lifetime", "values": [ { "value": 120 } ],
      "title": "<TITLE>", "description": "<DESCRIPTION>",
      "id": "17895695668004550/insights/likes/lifetime" },
    { "name": "comments", "period": "lifetime", "values": [ { "value": 8 } ],
      "title": "<TITLE>", "description": "<DESCRIPTION>",
      "id": "17895695668004550/insights/comments/lifetime" },
    { "name": "saved", "period": "lifetime", "values": [ { "value": 31 } ],
      "title": "<TITLE>", "description": "<DESCRIPTION>",
      "id": "17895695668004550/insights/saved/lifetime" },
    { "name": "shares", "period": "lifetime", "values": [ { "value": 12 } ],
      "title": "<TITLE>", "description": "<DESCRIPTION>",
      "id": "17895695668004550/insights/shares/lifetime" },
    { "name": "total_interactions", "period": "lifetime", "values": [ { "value": 171 } ],
      "title": "<TITLE>", "description": "<DESCRIPTION>",
      "id": "17895695668004550/insights/total_interactions/lifetime" }
  ]
}
```

- **오류 모양**

그래프 API 공통 오류 객체 [공식 예시] [S16]:

```json
{
  "error": {
    "message": "Message describing the error",
    "type": "OAuthException",
    "code": 190,
    "error_subcode": 460,
    "error_user_title": "A title",
    "error_user_msg": "A message",
    "fbtrace_id": "EJplcsCHuLu"
  }
}
```

| 상황 | code / 메시지 | 출처 |
|---|---|---|
| 토큰 만료·취소·무효 | `190` (subcode `463` 만료, `467` 무효, `460` 비밀번호 변경, `458` 앱 제거). 조치: 새 토큰(→ 갱신 불가면 재연결) | [S16] |
| 권한 없음·취소 | `10`, `200`~`299` | [S16] |
| 개인 계정 | `(#10) Access is denied because the instagram account type is not business or creator.` | [S13] |
| 스토리 시청자 5명 미만 | `10`, `(#10) Not enough viewers for the media to show insights` | [S5] |
| breakdown을 지원하지 않는 지표에 breakdown | `An unknown error has occurred.` | [S5] |
| 미디어 종류에 맞지 않는 지표(예: STORY에 `likes`), 페이스북 공유 안 된 릴스에 `crossposted_views` | 오류가 난다("Throws")고만 적혀 있고 **코드·문구는 문서에 없다** | [S5] [확인 못 함] |
| 호출 한도(Instagram BUC) | `80002`. 응답 헤더 `X-Business-Use-Case-Usage`의 `call_count`·`total_cputime`·`total_time`(%)과 `estimated_time_to_regain_access`(분) | [S9] |
| 플랫폼 한도 | `4`(앱), `17`(사용자), `613`(사용자 지정 한도) | [S9][S16] |

토큰 만료 응답 [필드 목록으로 구성]:

```json
{
  "error": {
    "message": "Error validating access token: Session has expired ...",
    "type": "OAuthException",
    "code": 190,
    "error_subcode": 463,
    "fbtrace_id": "..."
  }
}
```

`X-Business-Use-Case-Usage` 헤더 [공식 예시를 줄인 것] [S9]:

```text
x-business-use-case-usage: {
  "{business-object-id}": [
    {
      "type": "{rate-limit-type}",
      "call_count": 100,
      "total_cputime": 25,
      "total_time": 25,
      "estimated_time_to_regain_access": 19,
      "ads_api_access_tier": "standard_access"
    }
  ]
}
```

- **주의**
  - **없는 데이터는 0이 아니라 빈 `data`로 온다.** 지표 계산 데이터는 **최대 48시간 늦을 수 있다.** 미디어 지표는 최대 2년 보관 [S5].
  - `views`·`likes`·`comments`·`total_interactions`는 **유기 반응만** 센다(광고 반응 제외) [S5]. 크리에이터가 게시물을 부스트해도 Cora의 조회수에는 안 들어간다.
  - **앨범(캐러셀) 안의 개별 미디어에는 인사이트가 없다** → 카드뉴스는 상위 캐러셀 id로 읽는다 [S5].
  - 스토리 지표는 **24시간만** 읽을 수 있고, 인사이트 웹훅(`story_insights`)은 **Instagram Login에서 지원하지 않는다** [S5][S11] → Cora가 스토리를 정산 대상으로 넣으면 24시간 안에 폴링해야 한다 [추론].
  - 한 요청에 지원 안 되는 지표가 하나라도 섞이면 요청 전체가 실패할 수 있다 [추론 — breakdown 문구에서 "여러 지표를 한 번에 요청할 때 조심하라"는 경고가 있음]. 미디어 종류별로 지표 묶음을 따로 둔다.
  - 이 엔드포인트는 생성·수정·삭제가 없다(읽기 전용) [S5].

---

### 2.6 제출된 링크 → ig-media-id

- **결론**: shortcode로 media id를 바로 찾는 공식 엔드포인트는 **문서에 없다** [확인 못 함 — 2.4·2.3·oEmbed 문서 어디에도 없음]. **연결 계정의 미디어 목록을 받아 `shortcode`(또는 `permalink`)를 비교한다** [S14][S15].
- **요청 흐름** [추론]
  1. 링크 정규화: `https://www.instagram.com/reel/{shortcode}/` 또는 `/p/{shortcode}/`에서 `{shortcode}`만 뽑는다(쿼리스트링 `?igsh=…` 제거). 공식 URL 형식은 oEmbed 문서에 `/p/{media-shortcode}/`(이미지·캐러셀), `/reel/{media-shortcode}/`(영상·릴스)로 적혀 있다 [S17].
  2. `GET /{ig-user-id}/media?fields=id,shortcode,permalink,media_type,timestamp&since={협업 시작 시각}` — 협업 기간 안의 게시물만 받아 페이지를 줄인다 [S14].
  3. `shortcode`가 같은 항목의 `id`가 media id. 없으면 "이 계정의 게시물이 아님(또는 1만 건 밖)"으로 처리한다.
- **주의**
  - oEmbed(`GET /instagram_oembed`)는 2026-05-15부터 토큰 없이 부를 수 있게 됐지만 응답에 media id가 없고, **메타데이터를 분석 용도로 추출·저장하는 것을 문서가 명시적으로 금지**한다 → 소유·지표 확인에 쓰지 않는다 [S4][S17].
  - 스토리는 `/media`에 나오지 않는다 → `/{ig-user-id}/stories`에서 찾는다 [S14].

---

### 2.7 제한·지연·계정 유형·심사

| 항목 | 내용 | 출처 |
|---|---|---|
| 계정 유형 | 프로페셔널(비즈니스·크리에이터)만. 개인 계정 미디어는 읽을 수 없다 | [S1][S11][S15] |
| 지연 | 최대 48시간. 빈 값 = 아직 없음 | [S5] |
| 호출 한도 | 앱·사용자 쌍별 24시간 롤링 `4800 × 노출 수`(노출 수 = 최근 24시간 그 계정 콘텐츠가 화면에 뜬 횟수). 초과 시 `80002` | [S1][S9] |
| 접근 수준 | Standard Access: 앱 역할이 있는 계정만(개발·테스트). **Advanced Access: 역할 없는 크리에이터를 연결하려면 필요 → 앱 심사 + Business Verification** | [S1] |
| 앱 심사 제출물 | 외부에서 테스트 가능한 앱, 권한별 사용 설명과 화면 녹화(영어 UI 권장, 아니면 자막), 앱 아이콘 1024×1024, 개인정보처리방침 URL, 앱 분류, 비즈니스 이메일, 심사자 로그인 절차. 일부 권한은 Advanced Access 신청 전에 **성공한 API 호출 1회 이상** 필요 | [S10] |
| 앱 유형 | 대시보드의 앱 유형이 **Business**여야 한다(아니면 새로 만들어야 함) | [S3] |
| 권한 이름 | Instagram Login: `instagram_business_basic`, `instagram_business_manage_insights` | [S5][S11] |

- **주의 — 문서끼리 어긋남**: 인사이트 문서는 Instagram Login 권한으로 `instagram_business_manage_insights`를 요구하는데 [S5][S11], **앱 심사 문서와 개요 문서의 "Instagram Login에서 Advanced Access를 신청할 수 있는 권한" 목록에는 이 권한이 없다**(basic·content_publishing·manage_comments·manage_messages·Human Agent만) [S1][S10]. 대시보드에서 이 권한이 심사 대상으로 보이는지 소유자가 확인해야 한다 [확인 못 함].
- **Business Discovery를 안 쓰는 이유**: Facebook Login/Unified Login 전용이고 [S12], `view_count`는 유료+유기 합산이며 2026-04-22부터 페이스북 크로스포스트 조회까지 더한다 [S4][S15]. Cora의 "유기 조회수" 정의와 다르고, 연결하지 않은 남의 계정을 읽는 것이라 동의 구조도 다르다.

---

## 3. 네이버

### 3.1 블로그 조회수·통계 API — 여전히 없다

| 확인한 곳 (2026-12-03) | 결과 | 출처 |
|---|---|---|
| 개발자센터 "네이버 오픈 API 목록" | 검색, 네이버 로그인, 회원 프로필, 데이터랩(검색어 트렌드·쇼핑인사이트), 캡차(이미지), 캘린더, 카페(가입·글쓰기), 공유하기. **블로그 통계·조회수 API 없음** | [S20] |
| 개발자센터 "오픈API 종류" | 로그인 방식: 네이버 로그인·카페·캘린더. 비로그인 방식: 데이터랩·검색·캡차·공유하기·오픈메인. **블로그 통계 없음** | [S21] |
| NAVER API HUB 개요(2026-11-24 갱신)와 문서 색인 | 검색 10종(뉴스·백과·블로그·성인 판별·오타 변환·웹문서·이미지·지식iN·지역·카페글), 검색어 트렌드, 쇼핑 인사이트 8종. **블로그 통계 없음** | [S23][S28] |
| 네이버 로그인 API 명세·개발 가이드 | 프로필 조회·토큰 검증뿐. 블로그 scope 없음(3.3) | [S26][S27] |

설계 문서(2026-11-23)의 결론과 같다. 설계 뒤에 **API HUB 문서가 2026-11-24에 갱신**됐지만 목록에 블로그 통계가 더해지지는 않았다 [S23].

### 3.2 블로그 검색 API

#### 3.2.1 개발자센터판 (`openapi.naver.com`)

- **용도**: 네이버 검색의 블로그 결과. 글 링크·블로그 주소·작성일을 얻는다.
- **요청**: `GET https://openapi.naver.com/v1/search/blog.json` (XML은 `blog.xml`) [S22]

| 헤더 | 값 |
|---|---|
| `X-Naver-Client-Id` | 개발자센터 애플리케이션의 Client ID |
| `X-Naver-Client-Secret` | Client Secret |

| 파라미터 | 필수 | 값 |
|---|---|---|
| `query` | 예 | 검색어(UTF-8 인코딩) |
| `display` | 아니오 | 1~100, 기본 10 |
| `start` | 아니오 | 1~1000, 기본 1 |
| `sort` | 아니오 | `sim`(정확도, 기본) / `date`(날짜 내림차순) |

- **응답 예시** [공식 예시 — XML] [S22]

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
    <channel>
        <title>Naver Open API - blog ::'리뷰'</title>
        <link>http://search.naver.com</link>
        <description>Naver Search Result</description>
        <lastBuildDate>Mon, 26 Sep 2016 10:39:37 +0900</lastBuildDate>
        <total>8714891</total>
        <start>1</start><display>10</display>
        <item>
            <title>명예훼손 없이 <b>리뷰</b>쓰기</title>
            <link>http://openapi.naver.com/l?AAABWLyw6CMBREv+ayNJe2UrrogvJwg8aYKGvACiSUalNR/t6azGLO5Mzrrd0moVSQJZDl/6I4KIxGpx9y9P4JNANShXSzHXZLu2q3660Jw2bt0k1+aF1rgFYXfZ+c7j3QorYDkCT4JxuIEEyRUYGcxpGXMeMs3VPBOUEWGXntynUW03k7ohBYfG+mOdRqbPL6E84/apnqgaEAAAA=</link>
            <description>명예훼손 없이 <b>리뷰</b>쓰기 우리 블로그하시는 분들께는 꽤 중요한 내용일 수도 있습니다 그것도 주로 <b>리뷰</b> 위주로 블로그를 진행하신 분이라면 더욱 더 말이죠
                오늘 포스팅은, 어떻게 하면 객관적이고 좋은 <b>리뷰</b>를... </description>
            <bloggername>건짱의 Best Drawing World2</bloggername>
            <bloggerlink>http://blog.naver.com/yoonbitgaram</bloggerlink>
            <postdate>20161208</postdate>
        </item>
        ...
    </channel>
</rss>
```

- **응답 예시** [필드 목록으로 구성 — JSON] (개발자센터 문서는 XML 예시만 싣고 "JSON에서는 `items` 배열"이라고만 적는다 [S22])

```json
{
  "lastBuildDate": "Wed, 03 Dec 2026 10:00:00 +0900",
  "total": 1520,
  "start": 1,
  "display": 10,
  "items": [
    {
      "title": "성수동 <b>○○카페</b> 신메뉴 후기",
      "link": "https://blog.naver.com/{blogId}/{logNo}",
      "description": "주말에 다녀온 <b>○○카페</b> ... ",
      "bloggername": "{블로그 이름}",
      "bloggerlink": "blog.naver.com/{blogId}",
      "postdate": "20261201"
    }
  ]
}
```

- **오류** [S22]: `SE01` 잘못된 쿼리(400), `SE02` display 범위(400), `SE03` start 범위(400), `SE04` sort 값(400), `SE06` 인코딩(400), `SE05` 없는 API(404), `SE99` 시스템 오류(500). API 권한을 켜지 않았으면 403.

#### 3.2.2 NAVER API HUB판 (`naverapihub.apigw.ntruss.com`) — 설계 뒤 달라진 점

- **요청**: `GET https://naverapihub.apigw.ntruss.com/search/v1/blog?query=…&display=…&start=…&sort=…&format=json` [S24]

| 헤더 | 값 |
|---|---|
| `X-NCP-APIGW-API-KEY-ID` | 네이버 클라우드 플랫폼 콘솔에서 발급한 Client ID |
| `X-NCP-APIGW-API-KEY` | Client Secret |

파라미터는 개발자센터판과 같고 `format`(`json` 기본 / `xml`)이 더해졌다 [S24].

- **응답 예시** [공식 예시] [S24]

```json
{
    "lastBuildDate": "Thu, 11 Jun 2026 19:14:42 +0900",
    "total": 56692992,
    "start": 1,
    "display": 2,
    "items": [
        {
            "title": "<b>커피</b> 원두 고르는 법과 홈카페 입문 팁",
            "link": "https://blog.naver.com/{blogId}/{logNo}",
            "description": "오늘은 <b>커피</b> 원두를 고르는 기준을 정리해 봤습니다. 산미와 바디감에 따라 ... ",
            "bloggername": "{블로그 이름}",
            "bloggerlink": "blog.naver.com/{blogId}",
            "postdate": "20260611"
        },
        {
            "title": "동네 <b>커피</b> 맛집 탐방 후기",
            "link": "https://blog.naver.com/{blogId}/{logNo}",
            "description": "주말에 다녀온 <b>커피</b> 전문점 후기입니다. 핸드드립과 라떼 모두 ... ",
            "bloggername": "{블로그 이름}",
            "bloggerlink": "blog.naver.com/{blogId}",
            "postdate": "20260611"
        }
    ]
}
```

- **오류 모양** [공식 예시] [S23] — 계층마다 모양이 다르다:

```json
{ "error": { "errorCode": "200", "message": "Authentication Failed", "details": "Authentication information are missing." } }
```

```json
{ "errorCode": "SE02", "errorMessage": "Invalid display value (부적절한 display 값입니다.)" }
```

상태 코드: 401 인증 실패, 403 HTTP 호출 등, **429 호출 한도 초과**(1초 뒤 재시도 가능), 500 서버 오류 [S23][S25].

- **주의**
  - **개발자센터 검색 API가 API HUB로 이관 중이다.** 공식 이관 가이드는 도메인(`openapi.naver.com` → `naverapihub.apigw.ntruss.com`), 경로(예: `/v1/search/news.json` → `/search/v1/news`), 인증 헤더가 바뀌고 **기존 Client ID/Secret은 쓸 수 없어 새로 발급**해야 한다고 적는다. 일정은 가이드에 없다 [S30].
  - 일정·약관은 3자 보도뿐이다 [3자]: 2026-07-31부터 검색 API 일부 신규 신청 차단, 2026-09-07 이관·검색 API 특약 개정 시행, **기존 개발자센터 키는 2027-06-30까지** [S31]. 개정 특약은 검색 API를 "애플리케이션에서 네이버 검색 결과를 보여주는 목적"으로 제한하고 자동 수집 등을 금지한다고 보도됐다 [S31]. **원문 공지와 약관 조문은 확인하지 못했다** (developers.naver.com 공지 페이지는 이 도구로 열리지 않았고, 약관 PDF는 텍스트를 뽑지 못했다).
  - API HUB 한도: 검색 카테고리 합산 **월 최대 775,000건**(일 단위 아님), 키당 50 RPS, 월 한도 도달 시 자동 차단, 50·80·100%에 메일 알림. **현재 한시 무료, 종량제로 전환 예정(사전 공지)** [S25].
  - 응답에 **조회수·공감·댓글 수가 없다.** `postdate`는 날짜(`YYYYMMDD`)만이다 [S22][S24].
  - 검색 결과는 검색어에 걸린 글만 나오고(최대 `start` 1000 + `display` 100), 노출 순위에 따라 특정 글이 안 나올 수 있다 → "검색에 안 나오면 글이 없다"고 판정할 수 없다 [추론].

### 3.3 네이버 로그인 — 블로그 권한은 없다

#### 3.3.1 인가

- **요청**(기존 OAuth 2.0): `GET https://nid.naver.com/oauth2.0/authorize?response_type=code&client_id=…&redirect_uri=…&state=…` — `state` 필수 [S27]
- **요청**(OIDC, 개발 가이드 3.5): `GET https://nid.naver.com/oauth2/authorize?response_type=code&client_id=…&redirect_uri=…&scope=openid&state=…&code_challenge=…&code_challenge_method=S256&nonce=…` — `scope`는 **`openid`만** 필수로 적혀 있고, PKCE(`S256`)를 모바일 앱에 권장한다 [S27]
- **콜백** [공식 예시] [S27]

```text
성공: http://콜백URL/redirect?code={code값}&state={state값}
실패: http://콜백URL/redirect?state={state값}&error={에러코드값}&error_description={에러메시지}
```

#### 3.3.2 토큰 발급·갱신

- **요청**: `GET/POST https://nid.naver.com/oauth2.0/token?grant_type=authorization_code&client_id=…&client_secret=…&code=…&state=…` (OIDC는 `POST https://nid.naver.com/oauth2/token` + `redirect_uri`, `code_verifier`) [S27]
- **갱신**: `https://nid.naver.com/oauth2.0/token?grant_type=refresh_token&client_id=…&client_secret=…&refresh_token=…` [S27]
- **응답 예시** [공식 예시] [S27]

```json
{
  "access_token": "접근토큰(Access Token)",
  "refresh_token": "갱신토큰(Refresh Token)",
  "token_type": "접근토큰 타입(bearer)",
  "expires_in": "유효시간(초)"
}
```

OIDC 흐름이면 `id_token`(RS256 JWT, `iss`·`sub`·`aud`·`exp`·`iat`·`jti`·`azp`·`nonce`)이 더해진다. **id_token에는 이름·이메일 같은 프로필이 없다** [S27].

- **주의**: 접근 토큰 기본 **3600초(1시간)** [S27]. 실패 시 `error`·`error_description`이 온다.

#### 3.3.3 회원 프로필 — `GET https://openapi.naver.com/v1/nid/me`

- **요청 헤더**: `Authorization: Bearer {접근 토큰}` [S26]
- **응답 예시** [공식 예시] [S26]

```json
{
  "resultcode": "00",
  "message": "success",
  "response": {
    "email": "openapi@naver.com",
    "nickname": "OpenAPI",
    "profile_image": "https://ssl.pstatic.net/static/pwe/address/nodata_33x33.gif",
    "age": "40-49",
    "gender": "F",
    "id": "32742776",
    "name": "오픈 API",
    "birthday": "10-01",
    "birthyear": "1900",
    "mobile": "010-0000-0000"
  }
}
```

- **오류** [S26]: 401/`024` 인증 실패, 401/`028` 인증 헤더 없음, 403 호출 권한 없음, 404, 500.
- **주의**
  - `response.id`는 **애플리케이션마다 다른 일련번호**이고 **네이버 아이디는 주지 않는다**고 문서가 명시한다 [S26]. 블로그 주소 `blog.naver.com/{blogId}`의 `blogId`와 비교할 값이 없다.
  - `email` 기본값이 `네이버ID@naver.com`이라 블로그 ID를 짐작할 수는 있지만, 사용자가 다른 메일로 바꾸면 달라진다고 문서가 적는다 [S26] → **소유 증명으로 쓰면 안 된다** [추론].
  - 로그인으로 호출할 수 있는 다른 API는 카페(가입·글쓰기)·캘린더뿐이다 [S20][S21]. **블로그 scope·블로그 API는 없다.**

### 3.4 블로그 RSS — `https://rss.blog.naver.com/{blogId}.xml`

- **용도**: 공개 글 목록(최근 약 50건)의 제목·링크·본문·태그·발행일. 글이 실제로 그 블로그에 있는지, 언제 올렸는지 확인할 수 있다.
- **item 필드**(2026-11-23 조사에서 공식 블로그 RSS 한 건으로 직접 확인. 이번에는 다시 받지 않았다) [S29]: `author`, `category`, `title`, `link`, `guid`, `description`, `tag`, `pubDate`, `activity:verb`, `activity:object-type`. **조회수·공감·댓글 수 필드 없음.**
- **응답 예시** [필드 목록으로 구성 — RSS 2.0 형식, 값은 지어낸 것]

```xml
<rss version="2.0">
  <channel>
    <title>{블로그 이름}</title>
    <link>https://blog.naver.com/{blogId}</link>
    <item>
      <author>{blogId}</author>
      <category>맛집</category>
      <title><![CDATA[성수동 ○○카페 신메뉴 후기]]></title>
      <link>https://blog.naver.com/{blogId}/{logNo}?fromRss=true&amp;trackingCode=rss</link>
      <guid>https://blog.naver.com/{blogId}/{logNo}</guid>
      <description><![CDATA[본문 일부 ...]]></description>
      <tag><![CDATA[성수카페,협찬]]></tag>
      <pubDate>Mon, 01 Dec 2026 18:30:00 +0900</pubDate>
      <activity:verb>post</activity:verb>
      <activity:object-type>blog</activity:object-type>
    </item>
  </channel>
</rss>
```

- **주의**
  - `link`의 쿼리스트링 모양, `activity:*` 값은 위 예시처럼 온다는 보장이 없다 [확인 못 함 — 실제 RSS 한 건을 받아 맞춰 본다].
  - 2025-12-04부터 RSS 서버가 HTTP/1.0을 받지 않는다(HTTP/1.1 이상, HTTPS 권장) [S29].
  - 네이버 검색결과 수집 정책은 "사용자가 RSS 공개를 허용한 콘텐츠"는 robots.txt와 무관하게 RSS로 수집할 수 있다고 적는다(블로그 본문 페이지 크롤링과 다르다) [S32]. 비공개·이웃공개 글, RSS를 끈 블로그는 나오지 않는다 [추론].

### 3.5 그 밖의 네이버 지표 (클립·인플루언서 홈·스마트플레이스)

| 대상 | 공식 API | 근거 |
|---|---|---|
| 네이버 클립(숏폼) 조회수 | **없음** — 개발자센터·API HUB 목록 어디에도 없다 | [S20][S21][S23][S28] |
| 인플루언서 홈·인플루언서 검색 | **없음** | 같음 |
| 스마트플레이스(플레이스) 리뷰 수·방문자 리뷰 | **없음**. 지역 검색 API는 업체 `title`·`link`·`category`·`description`·`address`·`roadAddress`·`mapx`·`mapy`만 주고, `sort=comment`로 "카페·블로그 리뷰 개수 순" 정렬만 된다(개수 자체는 응답에 없다). 한 번에 최대 5건 | [S33] |
| 데이터랩(검색어 트렌드) | 있음 — 키워드 검색 추이(상대값). 크리에이터 개인 지표가 아니다 | [S20][S23] |

### 3.6 Cora에 주는 뜻(네이버)

- 블로그 조회수는 **크리에이터가 본인 통계 화면을 캡처해 제출**하는 것 말고 공식 경로가 없다(설계 2.4와 같음).
- API로 할 수 있는 것은 "글이 있다·그 블로그 것이다·언제 올렸다"까지다.
  - **RSS**: 제출 링크의 `{blogId}/{logNo}`가 그 블로그 RSS에 있는지, `pubDate`가 협업 기간 안인지. 로그인·키가 필요 없다.
  - **블로그 검색 API**: `bloggerlink`·`postdate`로 같은 확인을 할 수 있지만 검색 노출에 기대고, 개정 특약이 "검색 결과를 보여주는 목적"으로 제한한다는 보도가 있어 **검증 용도로 쓰는 것이 약관에 맞는지 확인 전에는 쓰지 않는 편이 안전하다** [3자][추론].
- 블로그 **소유 증명**은 API로 할 수 없다(네이버 로그인이 블로그 ID를 주지 않음). 필요하면 "Cora가 준 확인 문구를 글이나 블로그 소개에 넣고 RSS로 확인"하는 방식이 남는다 [추론 — 설계 대상, 소유자 결정 필요].

---

## 4. Cora에 주는 뜻

- **인스타그램 조회수는 `GET /{ig-media-id}/insights?metric=views`의 `data[].values[0].value` 하나다.** 유기 재생만 세고, "개발 중" 지표이며, 최대 48시간 늦다. 정산의 "마지막 날 값"은 게시 후 2일 이상 지난 값이어야 의미가 있다 [S5].
- **미디어 종류마다 지표 묶음을 나눠 요청한다.** 릴스: `views,reach,likes,comments,saved,shares,total_interactions`. 피드·캐러셀(상위 id): 같은 묶음. 스토리: `views,reach,shares,total_interactions`(24시간 안에만). `crossposted_views`·`facebook_views`는 페이스북에 공유된 경우에만 성공하므로 기본 묶음에 넣지 않는다 [S5].
- **`media_product_type`이 Instagram Login에서 안 올 수 있다**(문서상 Facebook Login 전용). 링크 경로(`/reel/`·`/p/`)와 `media_type`으로 종류를 정하고, 개발 모드에서 실제 응답을 한 번 확인한다 [S15].
- **링크 → media id는 `/media` 목록에서 `shortcode` 비교**로 찾는다. `since`로 협업 시작 이후만 받으면 호출이 적다. 같은 응답의 `owner`/연결 계정 일치로 소유도 확인된다 [S14][S15].
- **토큰은 60일 수명, 24시간 뒤부터 갱신 가능, 60일 방치하면 재연결.** 매일 측정 잡이 만료 임박 토큰을 갱신하고, `190` 오류는 "재연결 요청" 알림으로 바꾼다 [S2][S6][S16].
- **권한 심사에서 막힐 수 있는 곳이 하나 있다.** `instagram_business_manage_insights`가 앱 심사 문서의 Instagram Login 권한 목록에 없다. 대시보드에서 소유자가 직접 확인해야 한다 [S10][S5].
- **네이버 블로그는 계속 캡처 증빙.** RSS로 "글 존재·작성일"만 자동 확인하고, 숫자는 운영자가 확정한다(공통 모델 21장 흐름 유지).
- **네이버 검색 API를 쓰려면 개발자센터가 아니라 NAVER API HUB 키로 시작한다.** 기존 키는 2027-06-30까지라는 보도가 있고 [3자], API HUB는 지금 무료지만 종량제로 바뀐다 [S25][S30][S31].

---

## 5. 확인 못 한 것

- 인스타그램
  - code→토큰 교환과 `/me`의 실제 응답이 `data` 배열로 감싸지는지(공식 예시는 감쌈) — 개발 모드에서 한 번 호출해 확정.
  - Instagram Login에서 `media_product_type`·`caption`이 실제로 오는지(필드 표는 "Facebook Login 전용").
  - `instagram_business_manage_insights`가 Instagram Login 앱 심사에서 신청 가능한 권한인지(심사·개요 문서 목록에 없음).
  - 미디어 종류에 안 맞는 지표를 요청했을 때의 오류 코드·문구, 그리고 그 경우 요청 전체가 실패하는지.
  - `views`의 다시보기 포함 여부, 이미지 게시물에서 무엇을 세는지(설계 10장과 같음).
  - `/media`의 `limit` 최대값(문서에 없음).
  - 2026-11-23 이후 Instagram changelog 항목: **없음**(가장 최근 항목이 2026-07-30). 다만 설계에 빠져 있던 2026년 항목(04-22 `total_*`·BD `view_count` 크로스포스트 포함, 05-15 oEmbed 토큰 불필요, 06-22 `link_clicks`, 07-30 `media_url` 생략)을 이 문서에 반영했다.
- 네이버
  - 검색 API 이관 일정(2026-07-31 신규 차단, 2026-09-07 이관·특약 시행, 2027-06-30 기존 키 종료)과 개정 특약 조문 — 3자 보도만 읽었다. developers.naver.com 공지 페이지는 이 도구로 열리지 않았고, 약관 PDF는 텍스트를 뽑지 못했다.
  - 블로그 검색 API를 "글 존재·작성자 검증"에 쓰는 것이 개정 특약에 맞는지.
  - API HUB 유료 전환 시점과 단가.
  - 블로그 RSS의 `link` 쿼리스트링·`activity:*` 실제 값(이번엔 RSS를 다시 받지 않음), 블로그 고객센터 RSS 안내 원문(help.naver.com이 이 도구로 열리지 않아 2026-11-23 조사 기록을 인용).
  - 네이버 로그인 OIDC/PKCE(`oauth2/*`) 경로가 언제 생겼는지(가이드에 날짜 없음).

---

## 6. 출처 (모두 2026-12-03 확인)

인스타그램·Meta (공식)

- [S1] Instagram Platform overview — https://developers.facebook.com/documentation/instagram-platform/overview.md
- [S2] Business Login for Instagram — https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login.md
- [S3] Get started with Instagram API with Instagram Login — https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started.md
- [S4] Changelog for Instagram Platform (최신 항목 2026-07-30) — https://developers.facebook.com/documentation/instagram-platform/changelog.md
- [S5] Instagram Media Insights — https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights.md
- [S6] Refresh Access Token — https://developers.facebook.com/documentation/instagram-platform/reference/refresh_access_token.md
- [S7] Access Token — https://developers.facebook.com/documentation/instagram-platform/reference/access_token.md
- [S8] Me — https://developers.facebook.com/documentation/instagram-platform/reference/me.md
- [S9] Graph API Rate Limiting — https://developers.facebook.com/docs/graph-api/overview/rate-limiting
- [S10] App Review for Instagram API — https://developers.facebook.com/documentation/instagram-platform/app-review.md
- [S11] Instagram Platform insights — https://developers.facebook.com/documentation/instagram-platform/insights.md
- [S12] Business Discovery — https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/business-discovery.md
- [S13] Eligibility and troubleshooting (Unified Login) — https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/eligibility-and-troubleshooting.md
- [S14] IG User Media — https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media.md
- [S15] IG Media — https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media.md
- [S16] Graph API Error Handling — https://developers.facebook.com/docs/graph-api/guides/error-handling
- [S17] Embed an Instagram Post (oEmbed) — https://developers.facebook.com/documentation/instagram-platform/oembed.md

네이버 (공식)

- [S20] 네이버 오픈 API 목록 — https://developers.naver.com/products/intro/plan/plan.md
- [S21] 네이버 오픈API 종류 — https://developers.naver.com/docs/common/openapiguide/apilist.md
- [S22] 검색 > 블로그 (개발자센터) — https://developers.naver.com/docs/serviceapi/search/blog/blog.md
- [S23] NAVER API HUB 개요 (2026-11-24 갱신) — https://api.ncloud-docs.com/docs/naver-api-hub-overview.md
- [S24] NAVER API HUB 블로그 검색 결과 조회 (2026-11-24 갱신) — https://api.ncloud-docs.com/docs/naver-api-hub-search-blog.md
- [S25] NAVER API HUB 사용 가이드 개요 (한도·한시 무료, 2026-11-24 갱신) — https://guide.ncloud-docs.com/docs/apihub-overview
- [S26] 네이버 회원 프로필 조회 API 명세 — https://developers.naver.com/docs/login/profile/profile.md
- [S27] 네이버 로그인 개발가이드 (토큰·OIDC·PKCE) — https://developers.naver.com/docs/login/devguide/devguide.md , API 명세 https://developers.naver.com/docs/login/api/api.md
- [S28] NAVER API 문서 색인 — https://api.ncloud-docs.com/llms.txt
- [S29] 네이버 블로그 RSS 안내 — https://help.naver.com/service/5593/contents/24722 (이번엔 열리지 않음. 내용은 2026-11-23 조사 기록 `.superpowers/sdd/2026-11-23-sns-metrics-tracking/research/research-naver-blog.md` 19행)
- [S30] NAVER API HUB 이관 가이드 — https://guide.ncloud-docs.com/docs/apihub-migration
- [S32] 네이버 검색결과 수집 정책 — https://policy.naver.com/policy/search_policy.html (설계 2.4 인용, 이번엔 다시 열지 않음)
- [S33] NAVER API HUB 지역 검색 결과 조회 — https://api.ncloud-docs.com/docs/naver-api-hub-search-local.md

3자

- [S31] [3자] "네이버가 검색 API 문을 걸어 잠갔다" (브런치) — https://brunch.co.kr/@ainote/123 — 이관(9/7)·신규 신청 차단(7/31)·기존 키 유예(2027-06-30)·특약의 목적 제한
