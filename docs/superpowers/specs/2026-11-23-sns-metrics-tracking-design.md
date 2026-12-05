# SNS 성과 트래킹 — 인스타그램·네이버 블로그·틱톡·스레드 설계

- 작성일: 2026-11-23
- 상태: **소유자 확인 전.** 팀원 요청(2026-11-23 소유자가 전달): "타겟 고객인 소상공인(음식점, 미용실 등) 중에는 인스타그램뿐 아니라 네이버 블로그, 틱톡, 스레드에도 인플루언서 광고를 하고 싶은 사람이 있다. 성과 기반으로 돈을 지급하려면 적어도 그 4개에 인플루언서가 올린 콘텐츠의 성과(조회수, 좋아요 등)를 가져와야 한다." 이 문서는 조사와 설계까지다. 구현은 조율 세션이 허락한 뒤에 한다.
- 우선순위: 공통 모델(`2026-11-11-collaboration-common-model.md`)을 따른다. 11/17 회의의 "인스타만"(메모 4장 16번)은 이번 요청이 4개 플랫폼으로 넓힌 것으로 본다(충돌이 아니라 소유자의 새 요청). 이 문서가 공통 모델의 어느 줄을 바꾸는지는 6장에 모았다.
- 근거: 2026-11-23 당일 공식 문서를 읽은 조사 5건(`.superpowers/sdd/2026-11-23-sns-metrics-tracking/research/` 아래 `research-*.md`). 조사 에이전트가 페이지를 읽고 요약한 것이라, **수치와 날짜는 소유자·팀원에게 가져가기 전에 아래 출처 링크로 원문 대조를 권한다.**

표기: **[공식]** 공식 문서를 읽고 확인 · **[추론]** 공식 문서의 구조에서 이끌어낸 판단 · **[3자]** 언론·업계 글 · **[확인 못 함]** 문서에서 찾지 못함(없다는 뜻이 아니다) · **[Ruling]** 이 설계가 정함(소유자 확인 대상) · **[결정 필요]** 소유자만 정할 수 있음

---

## 0. 결론 먼저

1. **4개 중 3개(인스타그램·스레드·틱톡)는 공식 API로 자동 추적할 수 있다. 단 전제는 하나다: 인플루언서가 자기 계정을 Cora에 직접 연결(OAuth)하고 동의해야 한다.** 세 플랫폼 모두 공식 API로 **남의 게시물의 조회수를 읽는 길은 없다**(인스타그램의 Business Discovery만 예외인데 쓰지 않는다. 3.1).
2. **네이버 블로그는 조회수를 가져오는 공식 API가 없다.** 개발자센터 오픈 API 목록, NAVER API HUB 목록, 블로그 도움말 179개 문서에서 찾지 못했다. 크롤링은 약관·robots.txt가 막고 네이버가 법적 대응을 예고하므로 하지 않는다. 블로그는 **캡처 증빙(지금의 `ViewEvidence` 방식)이 유일한 길**이고, 자동 추적이라고 말할 수 없다.
3. **심사가 일정을 정한다.** 인스타그램·스레드는 Meta 앱 심사(Advanced Access)와 Business Verification이 필요하고, 틱톡은 앱 심사(며칠~2주)에 **앱스토어·구글 플레이에 앱이 출시돼 있어야** 한다. 즉 실제 연동은 앱 출시 준비(계획 12번)와 묶인다. 월요일까지 되는 것은 **포트·가짜 구현·정규화·링크 해석·시험**까지다(9장).
4. **"조회수"는 플랫폼마다 뜻이 다르다.** 보상 계산식(`min(조회수 × 단가 ÷ 1,000, 상한)`)은 그대로 쓰되, 입력인 "조회수"를 플랫폼별 대표 지표 하나로 정하고 **단가 범위를 플랫폼별 서버 설정으로** 둔다(3·5장). 좋아요·댓글 등은 **보상에 쓰지 않고 정보로만** 보인다(Ruling 3).
5. **광고 표시는 Cora가 막을 수는 없지만 알릴 의무가 있다고 보는 게 안전하다.** 식사권·현금·조회수 수당은 모두 공정위 지침의 "경제적 대가"다. 이 지침이 요구하는 표시(제목·첫 부분, "#광고" "#협찬" 등)를 협업 안내에 넣는다(4.3).

### 플랫폼별 가능성 요약

| 플랫폼 | 분류 | 가져올 수 있는 지표 | 전제 | 가장 큰 걸림돌 |
|---|---|---|---|---|
| 인스타그램 | **크리에이터 연결 필요(자동)** | 조회수(`views`), 도달, 좋아요, 댓글, 저장, 공유 | 프로페셔널(비즈니스·크리에이터) 계정. Meta 앱 심사 + Business Verification + Advanced Access | 개인 계정은 연결 불가. `views`는 "개발 중" 표시. 지표가 최대 48시간 늦을 수 있음 |
| 스레드 | **크리에이터 연결 필요(자동)** | 조회수(`views`), 좋아요, 답글, 리포스트, 인용, 공유 | 계정 연결. Meta 앱 심사 + Business Verification. `threads_basic` + `threads_manage_insights` | 문서가 "작성한 본인에게만 보여주는" 용도로 적어 사장님에게 지표를 보이는 것이 허용되는지 불명확. `views`도 "개발 중" |
| 틱톡 | **크리에이터 연결 필요(자동)** | 조회수(`view_count`), 좋아요, 댓글, 공유 | Login Kit + Display API. 앱 심사(며칠~최대 2주), 앱스토어·플레이 출시 선행 | 약관 III.3(c)의 "상업적 사용은 서면 동의" 조항이 Cora의 정산 용도에 걸리는지 TikTok에 문의 필요. `view_count`의 정의가 문서에 없음 |
| 네이버 블로그 | **캡처 증빙 필수(자동 불가)** | (공식 API 없음) 크리에이터가 본인 통계 화면을 캡처해 제출 | 없음(계정 연결 불가) | 조회수를 외부에서 검증할 공식 수단이 없고, 업계 스스로 방문자 수 조작이 만연하다고 진단 |

---

## 1. 지금 코드는 무엇을 하나 (이번 설계가 확장하는 곳)

- `ViewCountPort`(`api/src/integrations/view-count/`): 인스타그램 릴스 전용. `isOwnedBy(url, {instagramHandle})`, `read({url, submittedAt})`, `readAccountAverage(handle)`. 구현은 `FakeViewCountAdapter` 하나(환경 키 `VIEW_COUNT_ADAPTER`; 운영에서 `fake`면 서버가 시작을 거부한다 — `assert-no-fakes.ts`).
- `InstagramPort`(`api/src/integrations/instagram/`): 연결(`beginConnect`·`completeConnect`)과 게시물 목록·파일(포트폴리오용). `InstagramConnection`은 크리에이터당 하나(`creatorId` 유일)이고 토큰은 `SecretBox`(AES-256-GCM)로 암호화해 `tokenEnc`에 둔다.
- 링크 형식: `settlements/link-rules.ts`의 `isAcceptedLink(format, url)`. `ContentFormat`(SHORTS=유튜브 쇼츠, REELS, CARD_NEWS, BLOG=네이버 블로그·티스토리)별로 호스트와 경로만 본다.
- 조회수 읽기: 링크 제출 때 `submissions.service.ts`가 `isOwnedBy`로 소유를 확인하고 측정 8번(0~7일째, 하루 간격)의 `ViewSnapshot`을 올린다. 정산은 마지막 날 값(`pickFinalViews`)으로 계산한다. 3일 연속 못 읽으면 크리에이터에게 캡처를 요청(`ViewEvidence`)하고, 캡처 값은 운영자가 확정해야 한다(공통 모델 21장).
- 연동 게이트: `needsInstagram(terms, connected)` — 릴스·카드뉴스에 조회수 수당이 있으면 인스타그램 연결 없이는 수락할 수 없다(공통 모델 2장). 블로그는 조회수 수당을 켤 수 없다.
- 보상 계산: `settleReward` — 계산식은 플랫폼과 무관하다. 바꾸지 않는다.

즉 **정산·확인·이의·캡처 흐름은 이미 플랫폼에 중립적이고, 인스타그램에 묶인 곳은 (가) 포트의 이름과 시그니처, (나) 링크 형식, (다) 연동 게이트, (라) 연결 저장소**다.

---

## 2. 플랫폼별 조사 결과

### 2.1 인스타그램 — 크리에이터 연결 필요(자동)

| 항목 | 내용 | 출처 |
|---|---|---|
| 남의 게시물 | **읽을 수 없다.** 계정 주인이 앱에 연결해야 한다 [추론: Advanced Access의 정의와 인사이트가 사용자 토큰 기반인 구조]. 예외로 Business Discovery는 동의 없이 다른 프로페셔널 계정의 공개 지표(`view_count` 등)를 주지만, Facebook Login 계열이고 값이 **유료 조회 포함**이며 개별 인사이트(도달 등)는 못 읽어 쓰지 않는다 | [개요](https://developers.facebook.com/documentation/instagram-platform/overview.md), [Business Discovery](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/business-discovery.md) |
| 로그인 방식 | Instagram Login(Instagram 계정만, 페이지·포트폴리오 불필요), Facebook Login, Unified Login(신규 연동에 권장, 새 기능은 여기에만). **Ruling: Instagram Login**(크리에이터에게 페이지를 요구하지 않아 가장 단순. 이 판단은 요건 비교에서 나온 것이고 공식 문서가 직접 권하지는 않는다) | [Unified Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login.md) |
| 권한(scope) | `instagram_business_basic` + `instagram_business_manage_insights` | [Media Insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights.md) |
| 계정 유형 | **프로페셔널(비즈니스·크리에이터)만.** 개인 계정은 `(#10) … account type is not business or creator`로 거부된다. Basic Display API는 2024-12-04 종료 | [문제 해결](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/eligibility-and-troubleshooting.md), [종료 공지](https://developers.facebook.com/blog/post/2024/09/04/update-on-instagram-basic-display-api) |
| 심사·승인 | 역할 없는 사용자(= 일반 크리에이터)를 연결하려면 **Advanced Access가 필요 → App Review + Business Verification**. 제출물: 권한별 사용 설명과 화면 녹화, 앱 아이콘 1024×1024, 개인정보처리방침 URL, 외부에서 테스트 가능한 앱. 소요: "제출 후 일주일 내 결정"(공식 문구), Business Verification 기간은 **[확인 못 함]**. 개발 모드에서는 앱 역할이 있는 계정만 가능 | [앱 심사](https://developers.facebook.com/documentation/instagram-platform/app-review.md), [제출 가이드](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide) |
| 한도·비용 | 호출 한도: 앱·사용자 쌍별 24시간 롤링 `4800 × 그 계정의 노출 수`, 초과 시 오류 80002. 비용: 문서에 호출 요금 언급이 없다(**무료라고 단정하지 않는다**) | [Rate limiting](https://developers.facebook.com/docs/graph-api/overview/rate-limiting) |
| 지표 | `views`(FEED·REELS·STORY, "Instagram에서 미디어가 재생된 총 횟수", **"개발 중"**), `reach`, `likes`, `comments`, `saved`, `shares`, `total_interactions`, `reposts`(2025-12-03 추가). 폐지: `plays`·`clips_replays_count`(대체: `views`), `video_views`(2025-01-08), `impressions`(2024-07-02 이후 게시물) | [Media Insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights.md), [changelog](https://developers.facebook.com/documentation/instagram-platform/changelog.md) |
| "조회수"의 뜻 | `views` = 인스타그램 재생 총 횟수. 리플레이 포함 여부 **[확인 못 함]**, 이미지 게시물(카드뉴스)에서 무엇이 세지는지 **[확인 못 함]**. 페이스북 크로스포스트 릴스: `views`는 인스타그램 재생만, 합산은 `crossposted_views`(2025-12-03). 지표는 **광고·부스트 참여를 제외한 유기적 수치** | 위와 같음 |
| 지연·소급 | **최대 48시간 지연 가능.** 없는 데이터는 0이 아니라 빈 값. 미디어 지표는 최대 2년 보관. 연결 전에 올린 게시물·프로페셔널 전환 이전 게시물의 인사이트 가능 여부 **[확인 못 함]** | 위와 같음 |
| URL로 식별 | `shortcode`·`permalink` 필드가 있어 연결 계정의 `/{ig-user-id}/media`(최근 1만 건)에서 비교해 media id를 찾는다. oEmbed는 id를 주지 않고 분석 용도 저장이 금지. shortcode→id의 공식 변환은 **[확인 못 함]** | [IG Media](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media.md), [oEmbed](https://developers.facebook.com/documentation/instagram-platform/oembed.md) |
| 토큰 | 단기 1시간, 장기 **60일**. 갱신은 발급 24시간 후·만료 전·`instagram_business_basic` 부여 상태에서 가능(갱신하면 60일 연장). 60일 방치하면 만료돼 재연결 필요. 연결 해제·데이터 삭제 요청 콜백 URL 입력 항목이 있고 Live 게시에는 데이터 삭제 URL이 필요(Instagram Login에서의 필수 여부는 **[확인 못 함]**) | [Business Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login.md), [갱신](https://developers.facebook.com/documentation/instagram-platform/reference/refresh_access_token.md), [데이터 삭제 콜백](https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback) |

**11/17 메모 6장과 달라진 점:** (1) 메모는 `impressions`·`views`만 언급했는데 현재는 `reposts` 등이 더해졌고 `plays`류는 모두 폐지됐다. (2) 메모의 "개인 계정도 된다는 반대 주장 하나"는 이번 조사에서도 공식 문서로 확인되지 않았다 — 개인 계정은 안 된다고 본다. (3) 메모가 [확인 필요]로 둔 "릴스 조회수의 이름"은 `views`로 확인됐다(다만 "개발 중").

### 2.2 스레드 — 크리에이터 연결 필요(자동)

| 항목 | 내용 | 출처 |
|---|---|---|
| 남의 게시물 | **지표는 못 읽는다.** 공식 API로 타인 게시물에서 받는 값은 글·permalink·시각·작성자 정도이고 조회수·좋아요 수 필드가 없다. 게시물 인사이트는 해당 프로필이 올린 게시물에 대해 본인 토큰으로만 문서화돼 있다. `oEmbed` 결과를 분석 목적으로 추출·저장하는 것은 금지 | [인사이트](https://developers.facebook.com/documentation/threads/insights.md), [oEmbed](https://developers.facebook.com/documentation/threads/reference/oembed.md) |
| 권한 | 최소 `threads_basic` + `threads_manage_insights`. 이 둘은 **"business app" 용도이고 consumer 앱에서는 금지**라고 적혀 있다(Cora가 어느 쪽으로 분류되는지는 심사에서 정해진다 — **[확인 못 함]**) | [권한](https://developers.facebook.com/docs/permissions) |
| 계정 유형 | 개인/프로페셔널 구분 요구는 문서에 없다. 2025-09-23부터 인스타그램 계정이 연결되지 않은 Threads 프로필도 API 사용 가능 | [changelog](https://developers.facebook.com/documentation/threads/changelog.md) |
| 심사·승인 | 역할 없는 일반 사용자는 권한별 App Review + 앱 게시 + Advanced Access(→ Business Verification 필요). 기간 수치는 문서에 없다 [레거시 Access Verification만 "약 5일"이었고 폐지됨]. 게시에 앱 아이콘·개인정보처리방침 URL·데이터 삭제 URL 필요 | [시작하기](https://developers.facebook.com/documentation/threads/get-started), [Business Verification](https://developers.facebook.com/documentation/development/release/business-verification) |
| 한도·비용 | 24시간 롤링 `4800 × 노출 수`(최소 10). 인사이트 엔드포인트 전용 한도와 요금은 문서에 없다 | [개요](https://developers.facebook.com/documentation/threads/overview.md) |
| 지표 | 게시물: `views`("재생되거나 표시된 횟수", **"개발 중"**), `likes`, `replies`, `reposts`, `quotes`, `shares`(개발 중). 응답은 `lifetime` 누적값 하나(일별 시계열 아님). **계정 단위 `views`는 "프로필이 조회된 횟수"로 뜻이 다르다** | [인사이트](https://developers.facebook.com/documentation/threads/insights.md) |
| 지연·소급 | 지연·반영 시간·조회 가능 기간은 문서에 없다. 게시물 인사이트의 날짜 하한도 문서에 없다(계정 인사이트만 2024-04-13 하한) | 위와 같음 |
| URL로 식별 | shortcode→id 공식 변환은 **없다.** 연결 계정의 `GET /me/threads?fields=id,permalink,shortcode,…`로 permalink·shortcode를 비교한다. 형식은 `threads.com/@{user}/post/{shortcode}` | [게시물 조회](https://developers.facebook.com/documentation/threads/retrieve-and-discover-posts/retrieve-posts.md) |
| 토큰 | 단기 1시간, 장기 **60일**(갱신: 24시간 후·만료 전, 갱신하면 60일). 권한 부여 자체는 **90일**이고 공개 프로필은 갱신으로 연장, 비공개 프로필은 재승인이 필요 | [장기 토큰](https://developers.facebook.com/documentation/threads/get-started/long-lived-tokens.md) |
| 정책 위험 | API 개요가 용도를 "게시물을 작성한 본인에게만 보여주는 것"으로 적는다. 크리에이터의 지표를 가게 사장님에게 보이는 것이 충돌할 수 있다 — Meta가 이 용도를 허용하는지 직접 답한 문서는 못 찾았다. Platform Terms §3.c.ii.3은 **사용자가 명시적으로 동의·지시한 경우** 제3자 제공을 허용한다 | [Platform Terms](https://developers.facebook.com/terms) |

### 2.3 틱톡 — 크리에이터 연결 필요(자동)

| 항목 | 내용 | 출처 |
|---|---|---|
| 경로 | **Login Kit + Display API**가 Cora에 맞는 경로(`user.info.basic`, `video.list`; `video.query`도 scope는 `video.list`). 계정 유형 제한 문서 없음. Content Posting API는 올리기용이라 지표 없음. Research API는 연구자 전용(상업용 불가). Marketing/Business(Organic) API는 광고·비즈니스 계정용이고 공식 페이지 본문을 못 읽어 접근 조건은 **[확인 못 함]**(Accounts API는 2026-03-20부터 별도 신청서가 필요하다는 3자 글이 있음) | [Display API 개요](https://developers.tiktok.com/doc/display-api-overview), [scope](https://developers.tiktok.com/doc/tiktok-api-scopes), [Research FAQ](https://developers.tiktok.com/doc/research-api-faq) |
| 남의 영상 | **못 읽는다.** `video.list`·`video.query`는 토큰의 주인의 영상만 다룬다(`video.query`는 "영상이 해당 사용자 소유인지 확인하고 상세를 돌려준다") | [video.query](https://developers.tiktok.com/doc/tiktok-api-v2-video-query) |
| 지표 | video object: `view_count`(int64), `like_count`, `comment_count`, `share_count` 등 16개 필드. 저장·도달·평균 시청 시간은 Display API에 없다. `view_count`의 정의(몇 초 이상인가, 중복 제거 여부)는 **[확인 못 함]**. 협찬 공개 여부를 읽는 필드도 없다 | [video object](https://developers.tiktok.com/doc/tiktok-api-v2-video-object) |
| 심사 | 앱 등록 → 제품·scope 추가 → URL(이용약관·개인정보처리방침·웹) 도메인 인증 → 시연 영상 1~5개 → 심사 제출. **iOS는 App Store 출시와 번들 ID, Android는 Google Play 출시가 필요**하고 개발·테스트 중인 앱은 거절 사유. 소요 "며칠에서 최대 2주". Sandbox: 앱당 5개·계정 10개(본인 소유 계정만) | [앱 만들기](https://developers.tiktok.com/doc/getting-started-create-an-app), [심사 가이드라인](https://developers.tiktok.com/doc/app-review-guidelines), [FAQ](https://developers.tiktok.com/doc/getting-started-faq) |
| 한도·비용 | 엔드포인트별 1분 슬라이딩 윈도우 **600회**(초과 429). 현재 무료, 나중에 부과할 수 있고 사전 공지한다고 적혀 있다 | [Rate limit](https://developers.tiktok.com/doc/tiktok-api-v2-rate-limit), [개발자 약관](https://www.tiktok.com/legal/page/global/tik-tok-developer-terms-of-service/en) |
| 지연·소급 | 갱신 지연은 Display API에 대해 **[확인 못 함]**(가이드는 12시간 주기 조회를 권장). 연결 전 영상: `video.list`가 공개 영상을 최신순으로 주고 cursor로 이전 영상을 가져올 수 있어 가능성이 있으나 몇 개까지인지 **[확인 못 함]**(sandbox 시험 필요) | [video.list](https://developers.tiktok.com/doc/tiktok-api-v2-video-list) |
| URL로 식별 | `tiktok.com/@user/video/ID`의 숫자가 video id로 보인다(파싱 자체를 설명한 문서는 없다). `vm.tiktok.com` 단축 링크의 처리는 **[확인 못 함]** → **정식 URL만 받는다** | [Embed](https://developers.tiktok.com/doc/embed-videos) |
| 토큰 | 문서끼리 **상충**: 한 페이지는 access 2시간·refresh 180일, 다른 페이지 예시는 access 24시간·refresh 365일. **실제 응답의 `expires_in`·`refresh_expires_in`을 읽어 저장한다.** 갱신 때마다 새 refresh token이 오고 **이전 것은 즉시 무효** → 저장은 원자적이어야 한다. 연결 해제는 `/v2/oauth/revoke/` | [토큰 관리](https://developers.tiktok.com/doc/oauth-user-access-token-management), [갱신](https://developers.tiktok.com/doc/oauth-refresh-a-user-access-token), [해제](https://developers.tiktok.com/doc/oauth-revoke-a-user-access-token) |
| 약관 위험 | 개발자 약관 II.1: TikTok 정보는 앱을 개발·유지·지원하는 목적으로만. **III.3(c): 상업적 사용에는 서면 동의 필요.** III.3(a): 서비스·파생물의 배포·판매 금지. III.3(h): 개인·기기 프로필 DB 구축 금지(좁은 예외). III.3(k): 스크래퍼 금지. Cora의 "성과 정산" 용도가 허용되는지 문서에 명시가 없다 → **TikTok에 서면 문의 권장** | [개발자 약관](https://www.tiktok.com/legal/page/global/tik-tok-developer-terms-of-service/en) |
| 한국 | 문서에 지역 제한 규정은 없다. "가능하다"고 적은 문서도 없다 **[확인 못 함]** | [지역 요건](https://developers.tiktok.com/doc/regional-launch-requirements) |

### 2.4 네이버 블로그 — 캡처 증빙 필수(자동 불가)

**공식 조회수 API: 없다.** 확인한 곳과 결과:

| 확인한 곳 | 결과 | 출처 |
|---|---|---|
| 개발자센터 오픈 API 목록 | 검색·네이버 로그인·회원 프로필·데이터랩·캡차·캘린더·카페·공유하기·오픈메인. **블로그 통계·조회수·공감·댓글·글쓰기 API는 없다** | [API 목록](https://developers.naver.com/products/intro/plan/plan.md), [오픈API 종류](https://developers.naver.com/docs/common/openapiguide/apilist.md) |
| 블로그 검색 API | 응답 필드는 `title`, `link`, `description`, `bloggername`, `bloggerlink`, `postdate`가 전부(조회수·공감·댓글 수 없음) | [블로그 검색](https://developers.naver.com/docs/serviceapi/search/blog/blog.md) |
| NAVER API HUB | 검색·트렌드·쇼핑 인사이트만. 블로그 관련은 검색 하나 | [API HUB 개요](https://api.ncloud-docs.com/docs/naver-api-hub-overview.md) |
| 네이버 로그인 | 회원 프로필(id·이름·별명·이메일 등)만. 블로그 데이터 scope 없음 | [프로필 조회](https://developers.naver.com/docs/login/profile/profile.md) |
| 블로그 글쓰기 API | 2020-05-06 종료(광고성 글 대량 발행 방지). 조회수를 주던 API는 아니었음 [3자: 뉴시스·뉴스핌 보도] | [뉴시스](https://www.newsis.com/view/NISX20200413_0000992012) |
| 블로그 RSS | 최근 글 약 50건의 제목·링크·본문·태그·발행일. **조회수·공감·댓글 수 없음** | [RSS 안내](https://help.naver.com/service/5593/contents/24722) |
| 블로그 고객센터 179개 문서 | 통계 내보내기(CSV/엑셀)·통계 API 안내를 찾지 못했다 — 통계 화면 안의 버튼은 직접 로그인해 보지 못해 **"없다"고 단정하지 않는다** | [통계](https://help.naver.com/service/5593/contents/15311) |

**블로거 본인 통계는 있다.** 글별 누적·일간 조회수, 유입 경로 등을 본인 화면에서 볼 수 있다(일간 통계는 최근 3개월). 이것이 크리에이터가 캡처로 증빙할 화면이다 — [게시글 통계](https://help.naver.com/service/5593/contents/15314), [통계 제공 기간](https://help.naver.com/service/5593/contents/10576).

**"조회수"의 뜻:** 기간 동안 내 블로그의 페이지를 열람한 횟수(페이지뷰). 순방문자·방문 횟수(30분 내 재방문은 가산 안 함)와 다르다. 목록 보기에서는 첫 글만 조회수로 잡힌다. 본인 조회 제외 여부와 이상 트래픽 필터링 기준은 공식 문서에 없다. 통계는 다음 날 0시 이후 새벽에 갱신(갱신 전에는 0으로 보일 수 있음) — [조회수 정의](https://help.naver.com/service/5593/contents/15323), [비정상 접속](https://help.naver.com/service/5593/contents/847).

**크롤링은 하지 않는다 — 근거:**
- 네이버 이용약관(시행 2026-10-01): 사전 허락 없이 자동화된 수단(스크래퍼 등)으로 **게시물 등을 수집**하는 것을 금지한다 — [이용약관](https://policy.naver.com/rules/service.html). 조항 번호 없이 서술형이라 문단으로만 인용할 수 있다.
- 검색결과 수집 정책: robots.txt를 저작권 보호 장치로 보고, 무시한 수집에 법적 책임을 묻겠다고 한다(RSS로 공개 허용된 콘텐츠는 예외) — [검색 정책](https://policy.naver.com/policy/search_policy.html). `blog.naver.com/robots.txt`는 AI 봇 다수를 전체 차단하고 일반 봇에도 여러 경로를 막는다(개별 글 URL을 막는지는 **[확인 못 함]**).
- 판례는 갈린다 **[3자: 판결문 원문 미확인]**: 대법원 2022. 5. 12. 선고 2021도1533은 공개 정보 크롤링에 형사 무죄(상대는 네이버 아님), 반면 네이버·네이버파이낸셜 v. 다윈프로퍼티(특허법원, 2025-12-24 선고로 보도)는 네이버 부동산 DB 무단 수집에 DB 제작자 권리를 인정해 손해배상. **네이버 블로그 글 크롤링 자체를 다룬 판결은 찾지 못했다.** 법적 평가는 변호사 확인 사항이고, 회의 결정("크롤링 안 함")대로 가면 이 위험을 피한다.
- 소유자에게 줄 말: "해도 되는지 애매한 것"이 아니라 **약관이 명시적으로 금지하고 해당 기업이 법적 대응을 예고한 방식**이다.

**업계(체험단)는 어떻게 하나:** 확인된 것은 태그바이(검색 순위 최대 30일 추적 + 1~10위일 때 화면 캡처 증빙, 댓글·공감 수 집계)와 체험단 업체의 "방문자 수 조작 프로그램" 적발 시스템 특허 출원(회사 주장 — 업계 대부분이 방문자 수로 선별해 조작이 만연하다고 진단)이다. 레뷰·리뷰노트의 증빙 방식은 **[확인 못 함]**. 결론: **블로그 조회수는 외부에서 검증할 공식 수단이 없고 조작 가능성을 업계 스스로 인정한다.**

(2026-11-25 개정) RSS는 대표 게시물 사진 후보에 씀 — (나) 설계 5-2, 조회수와 무관.

---

## 3. 지표 정의 차이와 정규화

### 3.1 "조회수"는 같은 말이 아니다

| 플랫폼 | 보상에 쓸 대표 지표 | 뜻 | 정의의 약한 곳 |
|---|---|---|---|
| 인스타그램 릴스·피드 | `views`(인스타그램만. `crossposted_views`·`total_views`는 쓰지 않음) | 인스타그램에서 미디어가 재생된 총 횟수. 유기적 수치(광고·부스트 제외) | "개발 중". 리플레이 포함 여부 불명. 이미지·카드뉴스에서 무엇이 세지는지 불명 → **카드뉴스의 조회수 수당은 실제 계정으로 시험해 보기 전까지 켜지 않는다** |
| 스레드 | 게시물 `views` | "재생되거나 표시된 횟수" — **글에는 재생이 없으니 노출(impression)에 가깝다** | "개발 중". 같은 이름의 계정 `views`(프로필 조회)와 뜻이 다름. **인스타 릴스 조회수와 같은 단가를 쓰면 안 된다** |
| 틱톡 | `view_count` | 문서에 "영상의 조회수"뿐 | 몇 초 이상인지, 중복 제거 여부 불명. 광고 조회 포함 여부는 Display API에서 불명 |
| 네이버 블로그 | 글별 누적 조회수(캡처의 값) | 페이지 열람 횟수(페이지뷰) | 검증 수단 없음, 본인 조회 제외 불명, 조작 가능 |

**Ruling 3: 보상은 플랫폼별 "대표 조회수" 하나(`primaryViews`)만 쓴다.** 좋아요·댓글·공유·저장·도달은 보상 계산에 쓰지 않고 정보로만 둔다. 이유:
(가) 공통 모델의 보상 계산식과 정산·확인·이의 흐름이 조회수 하나를 전제로 이미 만들어져 있다.
(나) 참여 지표는 플랫폼마다 있는 것·없는 것이 다르다(틱톡 Display API에는 저장·도달이 없다).
(다) Meta 개발자 정책은 좋아요·공유·팔로워·댓글의 구매·판매·교환을 홍보하거나 가능하게 하는 것을 금지한다(Developer Policy §2.7). 조회수 연동 보수가 여기에 걸리는지는 문서만으로 판단할 수 없고(**[확인 못 함]**), 참여 지표를 보상 입력으로 늘리는 것은 그 위험을 키운다.
선택지: (A) 조회수만(추천) (B) 조회수 + 참여 가중치 (C) 플랫폼별로 다른 지표. (B)와 (C)는 공통 모델 2장의 "세 요소" 구조를 바꾸는 큰 변경이라 이번에는 하지 않는다.

**단가는 플랫폼별 서버 설정으로 둔다(Ruling 4).** 같은 "1,000회당 N원"이 플랫폼마다 값어치가 다르다(특히 스레드의 노출 단위 조회수). 한 협업은 플랫폼 하나의 게시물 하나이므로 플랫폼 간 비교·환산은 필요 없다. 범위(`REWARD_POLICY.viewRate`)를 플랫폼별로 갈라 서버가 앱에 내려 준다. **초기값은 모두 현행(1,000~5,000원, 기본 2,000원)에서 시작하고, 스레드·틱톡·블로그의 실제 값은 소유자·교수·PM이 정한다**(소유자 확인 목록 D4).

### 3.2 보조 지표와 이상치 표시

- 스냅샷에 가져올 수 있는 보조 지표를 **그대로 저장**한다(`view_snapshots.metrics` JSON: likes, comments, shares, saves, reach … 플랫폼이 주는 것만, 정의 이름과 함께). 보상에는 쓰지 않는다.
- F4(조회 자료 화면)에 좋아요·댓글을 보일지는 앱 화면 변경이라 소유자 확인 후다(D5). 서버는 값을 내려 줄 수 있게만 둔다.
- **이상치 판정(정보로만, 자동 차단 없음):** 평소 조회수 대비 배수(이미 G1이 `readAccountAverage`로 계산), 조회수 대비 좋아요 비율이 비정상적으로 낮음, 하루 사이 급증. 걸리면 운영자 화면 알림에만 쓴다. 조회수를 부풀릴 유인이 이 모델의 본질적 위험이므로 **상한(`perViewCap`)이 1차 방어**이고 이상치 표시는 보조다.

### 3.3 갱신 주기

모든 플랫폼의 지표가 늦는다(인스타그램 최대 48시간, 네이버 블로그 다음 날 새벽, 틱톡·스레드는 문서에 없음). 11/17 메모의 Q4와 같은 이유로 **하루 1회 읽기를 유지한다(Ruling 5)**. 사장님에게 보이는 "현재 금액"은 근사치라고 안내한다. 인스타그램 한도(`4800 × 노출 수`)·틱톡 한도(분당 600)는 하루 1회 × 게시물 몇 개로는 문제없다.

---

## 4. 약관·개인정보·광고 표시 위험 (정직하게)

### 4.1 못 하는 것

- **남의 게시물을 연결 없이 읽는 것**은 4개 플랫폼 모두 공식으로 안 된다. 우회(스크래핑·비공식 API)는 틱톡 약관(III.3(k))·네이버 약관·Meta 정책이 금지한다 — 하지 않는다.
- **개인 계정 인스타그램**은 연결 불가(프로페셔널 전환 필요).
- **네이버 블로그 조회수를 자동으로 가져오는 것**은 불가.
- 협업 중간에 크리에이터가 연결을 끊으면(토큰 철회, 60일 방치) 그 게시물은 자동 읽기가 멈추고 캡처 경로로 간다(5.4).

### 4.2 플랫폼 정책 위험 (심사에서 부딪힐 곳)

| 플랫폼 | 위험 | 대응 |
|---|---|---|
| 스레드 | API가 지표를 "작성한 본인에게만" 보여주는 용도로 적혀 있음 | 연결 화면에서 "이 협업의 게시물 지표를 사장님에게 보여 줘요"에 **명시적 동의**를 받고(Platform Terms §3.c.ii.3의 근거), 앱 심사 때 이 용도를 설명해 확인받는다. 확인되기 전에는 스레드를 켜지 않는다 |
| 틱톡 | 약관 III.3(c) 상업적 사용 서면 동의, III.3(a) 이전·판매 금지, III.3(h) 프로필 DB 금지 | 심사 신청 전에 TikTok 개발자 지원에 Cora의 용도를 설명해 서면 확인을 받는다(소유자 몫). 확인 전에는 틱톡을 켜지 않는다 |
| 인스타그램·스레드 | Platform Terms §3.a.viii(허용 목적 외 처리 금지)에 "지급 정산"이 들어가는지 공식 문구 없음. Developer Policy §2.7(참여 구매·판매) 해석 | 같은 방식으로 심사 설명에서 용도를 밝힌다. **허용 여부를 문서만으로 단정하지 않는다** |
| 전 플랫폼 | 데이터 삭제 요청을 받으면 지체 없이 삭제(집계·비식별 데이터는 예외이나 Platform Data 정의에는 포함) | 5.5. 정산 증빙으로 남겨야 하는 숫자와 토큰을 나눠 다룬다. 법무 확인 항목 |

### 4.3 광고 표시 (공정위 지침) — Cora가 할 일

- 현행 지침: 「추천·보증 등에 관한 표시·광고 심사지침」 예규 제499호(2026-06-01 시행). 경제적 이해관계(현금, 상품권, 무료 제품, 수수료 등)가 있으면 **광고주 또는 추천·보증인이 매 건 공개**해야 한다. 식사권·고정 현금·**조회수 수당**은 모두 해당한다고 보는 것이 안전하다(조회수 연동 대가를 직접 다룬 문서는 **[확인 못 함]**).
- 표시의 모양: 추천 내용과 근접한 위치, 눈에 띄게, 명확하게, 같은 언어. 명확한 예: "대가성 광고", "#광고", "#협찬", "무료 상품", "금전적 지원". 명확하지 않은 예: "체험단", "체험 후기", "선물", "#브랜드명"만, "컬래버레이션", "파트너십", "Ambassador".
- 위치: 블로그는 제목 또는 첫 부분, 인스타그램은 사진 안 또는 본문 첫 줄·첫 해시태그, 릴스·틱톡은 제목 또는 영상 안(시작·끝·중간 반복). "더보기"를 눌러야 보이는 곳은 부적절할 수 있다.
- 책임: 지침은 광고주 또는 추천·보증인이고, 법(표시광고법 제3조)은 "다른 사업자로 하여금 하게 하여서는" 안 된다고 적는다. 중개 플랫폼·에이전시를 별도로 규율하는 조항은 지침 본문에서 찾지 못했다(**[확인 못 함]**). 2024-07 공정위가 광고대행사 2곳에 시정명령·과징금(합계 100만 원)을 부과한 사례가 보도됐다 [3자].
- 플랫폼 도구: 인스타그램 유료 파트너십 라벨(API 게시는 2026-04-22부터 `is_paid_partnership`, **Facebook Login에서만**), 틱톡 Content Disclosure("Paid partnership"/"Commercial content"), 스레드 유료 파트너십 도구. **공정위 지침은 "파트너십(Partnership)"을 같은 언어로 보지 않는 예로 든다** — 라벨만으로 충족되는지에 대한 공식 입장은 **[확인 못 함]**이므로 라벨과 별개로 본문에 한국어 표시를 넣게 안내한다.
- **API로 표시 여부를 읽는 길은 없다**(인스타그램 읽기 필드 목록에 없음, 틱톡 video object에 없음, 스레드 필드 목록에 없음, 네이버 블로그는 협찬 표시 전용 기능 자체를 확인 못 함). 그래서 **Cora는 검증하지 않고 안내와 자기 확인만 한다(Ruling 11)**: 링크 제출 화면에 광고 표시 안내와 "광고 표시를 했어요" 확인을 둔다(앱 문구는 캔버스 반영 후 — D6).
- 법률 자문이 아니다. 서비스 약관·가이드 확정 전에 변호사 확인(출시 준비 설계 7장 "법률 확인 의뢰"에 한 줄 추가).

### 4.4 개인정보

- 토큰은 암호화 보관(`SecretBox`), 로그에 남기지 않는다(CLAUDE.md의 로깅 기준과 같다). 수집은 최소화한다: 아래 scope 이상은 요청하지 않는다(쓰지 않는 권한은 Meta·TikTok 심사에서 반려 사유).
  - 인스타그램: `instagram_business_basic`, `instagram_business_manage_insights`
  - 스레드: `threads_basic`, `threads_manage_insights`
  - 틱톡: `user.info.basic`, `video.list`(팔로워 수가 필요하면 `user.info.stats`)
- 동의: 연결 화면에서 수집 항목(계정 식별자, 이 협업의 게시물 지표), 목적(성과 정산, 사장님에게 표시), 보유 기간, 거부 시 불이익(조회수 수당을 받을 수 없음)을 구분해 받는다(개인정보 보호법 제15조제2항·제22조제1항).
- 국외: Meta·TikTok이 자사 서버에서 처리하는 부분은 각사가 직접 수집한 것이라 Cora의 국외 이전과 구분해야 한다. Cora가 해외 리전 DB 등에 토큰·지표를 두는 경우의 제28조의8 적용은 **[확인 못 함]**(법무 확인).

---

## 5. 권장 구조

### 5.1 큰 그림 — 지금 정산 코드를 거의 안 바꾼다

```
링크 제출 ──► SnsPostUrl.parse(url)  ─► {platform, postKey}        (순수 함수, link-rules 확장)
                │
                ▼
          ViewCountPort(기존 시그니처 유지, 얇은 래퍼)
                │  platform으로 고른다
                ▼
        PlatformMetricsPort ─ Instagram / Threads / TikTok / (NaverBlog = 읽기 없음, 캡처)
                │  readMetrics(connection, postRef) → PostMetrics
                ▼
        primaryViewsOf(platform, metrics) ─► 기존 ViewSnapshot.views  (정산은 그대로)
        metrics(JSON) ─► ViewSnapshot.metrics  (정보용)
```

- **Ruling 14:** 정산 쪽(`SettlementsService`, `SubmissionsService`, `ViewReportService`)은 계속 `ViewCountPort`만 부른다. 1단계에서는 `ViewCountPort`를 지우지 않고, 구현을 `PlatformViewCountAdapter`로 바꿔 내부에서 플랫폼별 어댑터를 부른다. 그래야 6번 계획(제작·검토)·협업 쪽 다른 세션의 코드와 겹치지 않는다. `isOwnedBy`가 `instagramHandle`만 받는 것은 2단계(DB 허락 뒤)에서 `connections`를 받도록 넓힌다.

### 5.2 포트 형태

```ts
export type SnsPlatform =
  'INSTAGRAM' | 'NAVER_BLOG' | 'TIKTOK' | 'THREADS' | 'YOUTUBE' | 'TISTORY';
// 지표를 가져올 수 있는 쪽: INSTAGRAM, THREADS, TIKTOK. NAVER_BLOG은 캡처. YOUTUBE·TISTORY는 지금 그대로.

export interface PostRef {
  platform: SnsPlatform;
  postKey: string;   // 인스타 shortcode, 틱톡 video id, 스레드 shortcode, 네이버 `${blogId}/${logNo}`
  url: string;       // 정규화한 주소
}

export interface PostMetrics {
  views: number | null;                   // 대표 조회수. 읽지 못했으면 null
  viewsMetricName: string;                // 'views' | 'view_count' … 정의가 바뀌면 추적하려는 값
  likes?: number; comments?: number; shares?: number; saves?: number;
  reach?: number; replies?: number; reposts?: number; quotes?: number;
  observedAt: Date;
}

// 플랫폼별 읽기. 오류는 아래 종류로 나눠 던진다.
export abstract class PlatformMetricsPort {
  abstract readonly platform: SnsPlatform;
  abstract verifyOwnership(connection: SnsConnectionToken, ref: PostRef): Promise<boolean>;
  abstract readMetrics(connection: SnsConnectionToken, ref: PostRef): Promise<PostMetrics>;
}

// 계정 연결(OAuth). InstagramPort의 연결 부분을 일반화한다.
export abstract class SnsConnectPort {
  // 1단계에서 OAuth state·PKCE 인자를 더했다(1단계 설계 5장): state는 서버가 서명한 값, codeChallenge는 PKCE가 필요한 플랫폼만.
  abstract beginConnect(platform: SnsPlatform, creatorId: string, params: { state: string; codeChallenge?: string }): Promise<{ connectUrl: string }>;
  abstract completeConnect(platform: SnsPlatform, creatorId: string, params: { code: string; codeVerifier?: string }):
    Promise<{ externalAccountId: string; handle: string; token: SnsTokenSet; scopes: string[] }>;
  abstract refresh(platform: SnsPlatform, token: SnsTokenSet): Promise<SnsTokenSet>;
  abstract revoke(platform: SnsPlatform, token: SnsTokenSet): Promise<void>;
}
```

- **오류 종류(처리가 갈린다):** `PersonalAccountError`(인스타 개인 계정 → 안내 409), `TokenExpiredError`(→ 재연결 요청, 읽기 중단하고 캡처 경로), `RateLimitedError`(→ 작업 큐가 재시도), `MetricUnavailableError`(지금의 `ViewCountUnavailableError`, 지표가 아직 없음 → 그날 스냅샷은 null), `NotOwnedError`(소유 확인 실패).
- **한도·재시도:** BullMQ 작업 큐가 이미 재시도하고 같은 날 줄은 한 번만 남는다(`@@unique([collaborationId, dayIndex])`). 429·80002 때는 헤더(`estimated_time_to_regain_access`)가 있으면 그만큼 뒤로 미룬다. 호출 수는 하루 1회라 한도는 문제가 되지 않는다(3.3).
- **가짜 구현:** `FakePlatformMetricsAdapter`는 기존 `FakeViewCountAdapter`의 시나리오 방식을 따른다(`notmine`, `unavailable`, `views-<숫자>`, 그 밖에는 하루 600회씩). 정규화한 `postKey`에는 `=`·`?`가 들어갈 수 없어(쿼리는 버려진다) 기존의 `?views=N` 대신 `views-N`을 `postKey`나 연결 `handle`에 넣는다(틱톡 id는 숫자뿐이라 시나리오를 핸들로 낸다). 플랫폼별 정의 차이를 시험하려고 `likes-<숫자>`, `expired`(토큰 만료), `ratelimited`, `personal`(개인 계정) 시나리오를 더한다. 운영에서 가짜가 선택되면 서버가 시작을 거부하는 기존 규칙(`*_ADAPTER` 키)을 그대로 쓴다.

### 5.3 링크 해석 — `link-rules.ts` 확장

받는 형식(정식 URL만. 그 밖은 "링크 형식을 확인해 주세요."):

| 플랫폼 | 받는 주소 | postKey |
|---|---|---|
| 인스타그램 | `instagram.com/reel/{code}`, `/p/{code}` (지금과 같음) | shortcode |
| 틱톡 | `tiktok.com/@{user}/video/{숫자}` (**`vm.tiktok.com`·`vt.tiktok.com` 단축 링크는 받지 않는다** — 처리 방법이 문서에 없음) | video id(숫자) |
| 스레드 | `threads.com/@{user}/post/{code}`, `threads.net/@{user}/post/{code}`(받아서 `threads.com`으로 정규화) | shortcode |
| 네이버 블로그 | `blog.naver.com/{blogId}/{logNo}`, `blog.naver.com/PostView.naver?blogId=…&logNo=…`, 모바일 `m.blog.naver.com/…` | `${blogId}/${logNo}` |

- 지금 `isAcceptedLink(format, url)`은 형식(`ContentFormat`)으로 호스트를 고른다. 틱톡·스레드는 **새 형식이 필요하다(Ruling 6, D3)**: `ContentFormat`에 `TIKTOK_VIDEO`, `THREADS_POST`를 더하는 것이 가장 작은 변경이다(A5 "형식 고르기"의 선택지가 늘어나므로 캔버스 문구가 먼저 필요).
- `parseSnsPostUrl(url): PostRef | null`은 호스트·경로만 보는 순수 함수라 서버·앱이 같은 규칙을 쓸 수 있다. 경로 속임수(`instagram.com@…`, 포트, http)는 지금 규칙(https만, 사용자·비밀번호·포트 거부)을 그대로 쓴다.

### 5.4 계정 연결·토큰·소유 확인

- **소유 확인(Ruling 7):** 연결 계정의 토큰으로 그 계정의 게시물 목록·단건에서 `postKey`를 찾는다 — 인스타 `/{ig-user-id}/media`의 `shortcode`·`permalink`, 스레드 `/me/threads`의 `shortcode`·`permalink`, 틱톡 `video.query`의 `video_ids`(문서가 소유 확인을 명시. 남의 영상 id를 넣었을 때의 응답은 **[확인 못 함]**이라 오류와 빈 목록을 모두 "내 게시물 아님"으로 처리한다). 못 찾으면 409 "내 계정의 게시물만 제출할 수 있어요."(지금 문구 그대로). 인스타 목록은 최근 1만 건까지이므로 너무 오래된 게시물은 못 찾는다(협업의 게시물은 방금 올린 것이므로 문제없다).
- **연결 저장소 `sns_connections`(5.6):** 암호화한 access/refresh token, 만료 시각, scope 목록, 상태(`ACTIVE`·`NEEDS_RECONNECT`·`REVOKED`)를 둔다. 암호화 키는 **새 이름 `SNS_TOKEN_KEY`(32바이트 base64, 값은 소유자가 생성)**로 `PAYOUT_ACCOUNT_KEY`와 분리한다(키 하나가 새면 둘 다 새지 않게. 형식은 기존 `SecretBox`가 그대로 읽는다).
- **갱신 작업(Ruling 9):** 인스타·스레드는 만료 전(예: 발급 후 7일마다 시도하되 24시간 이상 지난 것만) 갱신, 틱톡은 갱신 때마다 새 refresh token이 오고 옛 것이 즉시 무효가 되므로 **행 잠금 아래에서 새 토큰을 저장하기 전까지 옛 것을 버리지 않는다.** *(2단계 결과: "행 잠금"은 조건부 저장으로 바꿨다 — 2단계 설계 Ruling 13. 저장은 읽은 access·refresh 토큰이 그대로일 때만 되고, 0행이면 다른 요청이 먼저 갱신한 것이라 다시 읽어 그 토큰을 쓴다.)* 갱신 실패 → 상태 `NEEDS_RECONNECT` → 크리에이터에게 푸시("연결이 풀렸어요. 다시 연결해 주세요"는 새 문구 → 캔버스 후) → 읽기가 3일 연속 실패하면 **기존 규칙대로 캡처를 요청**(공통 모델 21장, 새 규칙 없음).
- **해제·삭제 콜백:** Meta의 Deauthorize·Data Deletion Request 콜백(HTTPS, `signed_request`를 앱 시크릿으로 HMAC-SHA256 검증, 응답 `{url, confirmation_code}`)과 틱톡 `revoke`를 처리한다. 삭제 요청이 오면 토큰을 즉시 지우고 연결 상태를 `REVOKED`로 한다. **이미 만들어진 정산의 조회수 숫자는 회계 증빙이라 남기되 플랫폼 식별 정보는 최소화하는 방침을 법무와 확인**(D8).

### 5.5 `ViewSnapshot`·`ViewEvidence`·정산과의 연결

| 경로 | 자료 출처(`EvidenceSource`) | 확인 |
|---|---|---|
| 인스타·스레드·틱톡 연결 계정에서 읽음 | `CONNECTED_ACCOUNT`(변경 없음) | 사장님 확인 또는 48시간 후 자동(지금과 같음) |
| 연결 계정에서 못 읽을 때(토큰 만료, 지표 없음, 개인 계정 등) | `CAPTURE`(변경 없음) | 운영자가 확정(지금과 같음) |
| 네이버 블로그 | `CAPTURE`(Ruling 2) | **[결정 필요 D1]** 지금 규칙이면 모든 블로그 정산을 운영자가 확정한다. 추천은 아래 |

- `ViewSnapshot`: `views`는 대표 조회수 그대로. 보조 지표와 지표 이름은 `metrics`(JSON)에 더한다. 정산은 `pickFinalViews`를 그대로 쓴다.
- `ViewEvidence`: 지금 협업당 한 번, `statedViews`와 파일 경로. 블로그가 정상 경로가 되면 캡처의 **요건**을 정한다 — 글별 통계 화면(제목·누적 조회수·날짜가 보이게), 측정 기간이 끝난 뒤 3일 안에 찍은 것(지금의 `evidenceWaitDays`). 누적 조회수라 측정 기간(7일) 이후 며칠치가 섞여 들어가는 것은 **허용 오차로 받아들인다(D1에 포함)**.

### 5.6 데이터 모델 변경안 (1단계에서 적용함)

**1단계 결과(2026-11-23 적용, 마이그레이션 `20261123140000_sns_connections`):** 아래 모델을 그대로 만들었고 실제와 다른 곳은 이 장 끝의 "1단계에서 달라진 점"에 모았다. 개발 DB의 `public`과 시험용 `cora_test`에 적용했고 모두 additive(열·표·enum·인덱스 추가만, DROP 없음, `content_format` 변경 없음)다. 새 표 둘에 RLS를 켰고 정책은 없다.

CLAUDE.md 규칙: 새 테이블은 RLS를 켜고 정책을 만들지 않는다(앱은 NestJS API로만 읽고 쓴다). 마이그레이션의 직접 SQL에 `public.`을 쓰지 않는다. JSON 키 camelCase, DB snake_case. 모든 테이블에 `id`·`created_at`·`updated_at`·`deleted_at`(기존 패턴).

```prisma
enum SnsPlatform {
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

// 크리에이터의 플랫폼 계정 연결. 인스타그램은 처음에는 instagram_connections를 그대로 쓰고(2단계 이후에 여기로 합친다),
// 스레드·틱톡이 먼저 이 표를 쓴다.
model SnsConnection {
  id                String              @id @default(uuid()) @db.Uuid
  creatorId         String              @map("creator_id") @db.Uuid
  platform          SnsPlatform
  externalAccountId String              @map("external_account_id")
  handle            String
  scopes            String[]            @default([])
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

// Meta 데이터 삭제 요청 콜백이 돌려주는 confirmation_code로 처리 상태를 조회하게 한다.
model SnsDataDeletionRequest {
  id                String   @id @default(uuid()) @db.Uuid
  platform          SnsPlatform
  externalAccountId String   @map("external_account_id")
  confirmationCode  String   @unique @map("confirmation_code")
  completedAt       DateTime? @map("completed_at") @db.Timestamptz(3)
  createdAt         DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt         DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)
  deletedAt         DateTime? @map("deleted_at") @db.Timestamptz(3)
  @@map("sns_data_deletion_requests")
}
```

- 기존 표 변경(모두 null 허용·기본값이 있어 옛 행이 그대로 유효):
  - `collaborations`: `platform SnsPlatform?`, `post_key String?`, 인덱스 `(platform, post_key)`(**유일 제약 아님**) — 링크 제출 때 채운다. 옛 협업은 null이고, 코드는 null이면 `submittedUrl`을 그때그때 해석한다(`postRefOf`; 인스타로 간주하지 않는다. 해석이 안 되면 `null`이라 옛 길 그대로 읽는다).
  - `view_snapshots`: `metrics Json?`(보조 지표와 `viewsMetricName`, 이상치 플래그. 모양은 `SnapshotMetrics` v1). 새 길(공식 API)로 읽은 날만 채우고 캡처·옛 길로 읽은 날은 null이다.
  - `content_format` enum: **1단계에서 바꾸지 않았다.** `TIKTOK_VIDEO`, `THREADS_POST` 추가(D3)는 공개 API·앱이 같이 바뀌는 2·4단계로 미뤘다(1단계 설계 Ruling 1).
- `instagram_connections`는 1·2단계에서 건드리지 않는다(다른 세션의 앱 `instagram_connect`와 협업 쪽 코드가 쓴다). 합치는 것은 인스타그램 실제 연동을 만드는 단계에서 하고, 합칠 때 옛 표의 행을 마이그레이션으로 옮긴다.

**1단계에서 달라진 점(실제 코드·마이그레이션 기준):**
- `SnsConnection.scopes`에 `@default([])`를 달았다(기존 `String[]` 열과 같은 규칙, 저장소 밖에서 만든 행이 null 배열이 되지 않게). `User.snsConnections` 역관계와 `creator` FK(`ON DELETE RESTRICT`)가 있다.
- `(platform, external_account_id)` 유일 인덱스는 부분 인덱스가 아니라 해제(`REVOKED`)·`deleted_at`이 있는 행도 센다. 그래서 한 계정을 한 번 연결한 뒤에는 다른 크리에이터가 같은 계정을 연결할 수 없다. 2단계가 해제·재연결 규칙을 정할 때 다시 본다.
- 저장소 `SnsConnectionsRepository.markStatus('REVOKED')`는 토큰을 지우지 않는다. "삭제 요청이면 토큰을 즉시 지운다"(5.4)는 2단계 서비스가 토큰을 null로 쓰는 메서드를 더해야 한다.
- `findByAccount`는 봉한 토큰 두 개를 포함한 행 전체를 돌려준다(호출처 없음). 2단계가 쓸 때 필요한 열만 고른다.
- 1단계는 `instagram_connections`를 건드리지 않았다. 인스타그램의 조회수는 아직 옛 `ViewCountPort` 길로 읽는다(`VIA_LEGACY_VIEW_COUNT = ['INSTAGRAM']`, 3단계에서 비움).

### 5.7 환경 키 이름 (값은 소유자만, `.env.example`에 이름만)

```
# 플랫폼 지표 읽기·계정 연결 어댑터(fake | real). 비우면 개발에서는 fake. 운영에서 fake면 서버가 시작을 거부한다(기존 *_ADAPTER 규칙).
PLATFORM_METRICS_ADAPTER=
SNS_CONNECT_ADAPTER=
# 켜 둘 플랫폼(쉼표 구분, 예: INSTAGRAM,THREADS,TIKTOK). 심사·약관 확인이 끝난 것만 적는다. 안 적은 플랫폼은 연결·조회수 수당을 막고 캡처 경로로만 간다.
SNS_PLATFORMS_ENABLED=
# 토큰 암호화 키(32바이트 base64). 만드는 법: openssl rand -base64 32. PAYOUT_ACCOUNT_KEY와 다른 값.
SNS_TOKEN_KEY=
# Meta 앱(인스타그램·스레드). 앱을 따로 만들면 두 쌍.
META_APP_ID=
META_APP_SECRET=
THREADS_APP_ID=
THREADS_APP_SECRET=
# 틱톡
TIKTOK_CLIENT_KEY=
TIKTOK_CLIENT_SECRET=
# OAuth 돌아올 주소(운영·스테이징 각각)
SNS_OAUTH_REDIRECT_BASE_URL=
```

기존 `VIEW_COUNT_ADAPTER`, `INSTAGRAM_ADAPTER`는 1단계에서 그대로 두고 3단계에서 위 키와 합친다.

### 5.8 앱 변경 (캔버스 문구가 먼저 — 이번 단계에서 하지 않음)

`CLAUDE.md`: 화면 문구는 설계 문서와 기획 캔버스의 것을 그대로 쓴다. 아래는 **새 문구가 필요한 화면**이라 소유자가 캔버스를 고친 뒤에 구현한다.
- 연결 화면(지금 `instagram_connect`): 플랫폼 4개로 일반화, 동의 문구(수집 항목·사장님에게 표시), "개인 계정은 연결할 수 없어요" 안내(인스타), 재연결 안내.
- A5 형식 고르기: 틱톡 영상·스레드 글 추가. 수락 막힘 문구 "인스타그램을 연동하면 수락할 수 있어요."를 플랫폼별로.
- F4 조회 자료 화면: 자료 출처 문구(연결 계정/캡처 제출 — 지금 문구 재사용), 보조 지표 표시 여부(D5), 블로그의 캡처 안내(D1).
- 링크 제출: 광고 표시 안내와 확인(D6).

---

## 6. 공통 모델에서 바뀌는 곳

| 공통 모델 | 지금 | 바뀜 |
|---|---|---|
| 2장 "보상은 세 요소" 값 범위 | 단가 1,000~5,000원, 상한 10,000~300,000원 | **플랫폼별 단가 범위.** 계산식 `min(내림(조회수 × 단가 ÷ 1,000), 상한)`, 환불액, 최대 현금 부담은 그대로 |
| 2장 "조회수당 지급을 받을 수 있는 조건" | 릴스·카드뉴스만 인스타 연동, 블로그는 불가, 쇼츠는 연동 없음 | 릴스·(카드뉴스는 시험 후)·틱톡 영상·스레드 글은 **그 플랫폼 연동**, 블로그는 D1, 쇼츠는 그대로 |
| 2장 "인스타그램 계정 연결은 3번 계획" | 인스타 전용 | 플랫폼별 계정 연결(`SnsConnectPort`), 인스타는 기존 포트 유지 |
| 2장 `ViewCountPort`의 소유 확인 | "이 게시물이 연동된 계정의 것인지" | 그 플랫폼 연동 계정의 것인지(5.4) |
| 16장 인스타그램에서 가져오기 | 포트폴리오용 | 변경 없음(`InstagramPort`는 포트폴리오 가져오기용으로 남는다) |
| 21장 자료 출처 | 연결 계정 / 캡처 제출. 캡처는 운영자만 확정 | 블로그에 한해 확정 주체를 D1에서 정한다. 3일 연속 못 읽으면 캡처 요청하는 규칙은 틱톡·스레드에도 그대로 |
| 3번 설계 링크 제출 주소 | 유튜브 쇼츠, 인스타, 네이버 블로그·티스토리 | 틱톡·스레드 추가(5.3) |
| 11/17 메모 Q11("인스타만") | (소유자 결정 전) | 이번 요청이 범위를 4개로 넓힘 — Q11은 닫힌 것으로 본다 |

---

## 7. Ruling 목록 (소유자가 달리 정하면 해당 줄만 고친다)

1. **자동 추적은 크리에이터 본인 계정 연결(OAuth)뿐이다.** 스크래핑·연결 없는 공개 지표 읽기·비공식 API는 하지 않는다(인스타 Business Discovery도 쓰지 않는다: 동의 없이 읽는 방식이고 유료 조회가 섞이며 Facebook Login이 필요).
2. **네이버 블로그는 자동 추적이라고 하지 않는다.** 캡처 증빙이 유일한 길이고, 조회수 수당을 켤지는 D1.
3. **보상 입력은 플랫폼별 대표 조회수 하나.** 좋아요 등은 정보로만(`metrics`).
4. **단가 범위는 플랫폼별 서버 설정.** 초기값은 현행과 같고 실제 값은 D4.
5. **측정은 하루 1회 유지**(지표 지연 때문). "현재 금액"은 근사치.
6. **링크는 정식 URL만 받고 호스트·경로로 플랫폼을 정한다.** 틱톡 단축 링크는 받지 않는다. 새 형식 `TIKTOK_VIDEO`·`THREADS_POST`(D3).
7. **소유 확인은 연결 계정의 게시물 목록·단건에서 `postKey`를 찾는 것**이다(틱톡은 `video.query`).
8. **토큰은 `SecretBox`로 암호화, 새 키 `SNS_TOKEN_KEY`.** scope는 5.4의 최소 목록 이상 요청하지 않는다.
9. **연결 상태 `ACTIVE`/`NEEDS_RECONNECT`/`REVOKED`와 갱신 작업.** 읽기가 3일 연속 실패하면 기존 캡처 규칙을 그대로 쓴다.
10. **`SNS_PLATFORMS_ENABLED`로 플랫폼을 하나씩 켠다.** 심사·약관 확인 전 플랫폼은 코드가 있어도 꺼 둔다.
11. **광고 표시는 안내와 자기 확인만 한다.** API로 검증하지 않는다(읽는 필드가 없음).
12. **이상치는 표시만, 자동 차단 없음.** 상한이 1차 방어.
13. **어댑터 환경 키 `PLATFORM_METRICS_ADAPTER`, `SNS_CONNECT_ADAPTER`.** 운영에서 fake면 시작을 거부(기존 규칙).
14. **`ViewCountPort`는 유지하고 구현을 플랫폼 라우터로 바꾼다.** 정산·협업 쪽 서비스 변경을 최소화한다. *(1단계에서 달라짐: 래퍼 어댑터를 만들지 않고, `SettlementsService.readViews`·`SubmissionsService`가 `viaSnsMetrics(platform)`으로 새 길(`SnsMetricsService`)과 옛 길(`ViewCountPort`)을 가른다. 인스타그램·네이버 블로그·`platform` null은 옛 길 그대로. 3단계에서 인스타그램을 새 길로 옮길 때 옛 길을 걷어 낸다.)*
15. **인스타그램 로그인 방식은 Instagram Login.** (Facebook Login은 크리에이터에게 페이지를 요구하고, 파트너십 라벨 게시처럼 Facebook Login에서만 되는 기능은 Cora가 쓰지 않는다.)

---

## 8. 소유자가 준비해야 할 것

| 항목 | 누가 | 비고 |
|---|---|---|
| **Meta 개발자 계정 + 비즈니스 포트폴리오 + Business Verification** | 소유자 | Advanced Access에 필요. **사업자 정보(법인·개인사업자 서류)가 필요한지와 기간은 문서에서 확인 못 함** — Cora의 사업자 등록 상태에 따라 달라진다. 가장 먼저 시작할 일 |
| Meta 앱 1개(Business 유형)에 인스타그램·스레드 사용 사례 추가 | 소유자 | 한 앱에 둘 다 가능한지는 **[확인 못 함]** — 안 되면 앱 2개(`META_APP_*`, `THREADS_APP_*`) |
| 개인정보처리방침 URL, 데이터 삭제 URL(또는 콜백), 앱 아이콘 1024×1024, 사업자 이메일, 이용약관 URL | 소유자 | Meta·TikTok 공통으로 요구. 처리방침 문서는 출시 준비 계획이 만든다 |
| 심사용 화면 녹화(연결 → 지표 읽기 → 사장님에게 표시) | 소유자 | 가짜 구현으로 흐름이 완성된 뒤 찍는다(출시 준비 설계 7장과 같음). 권한별 사용 설명 필요 |
| **TikTok for Developers 계정, 앱 등록, URL 3개(이용약관·개인정보처리방침·웹) 도메인 인증** | 소유자 | 심사에 **앱스토어·구글 플레이 출시가 필요** → 앱 출시 일정에 맞춘다 |
| **TikTok에 Cora의 정산 용도를 설명하고 서면 확인(약관 III.3(c))** | 소유자 | 틱톡 활성화 전 |
| Meta 심사 때 스레드의 "본인에게만 보여주는 용도" 문구와 Cora 용도(사장님에게 표시)를 설명해 확인 | 소유자 | 스레드 활성화 전 |
| 법률 확인 목록에 추가: 광고 표시(중개 책임), 플랫폼 데이터 삭제와 정산 증빙 보존, 국외 이전, 네이버 블로그 캡처 증빙 운영 | 소유자 | 출시 준비 설계 7장 "법률 확인 의뢰"에 한 줄씩 |
| `.env.example`에 더할 키 이름 | 구현 단계에서 서버 세션 | 5.7의 이름만(값 없이). 값은 소유자가 `api/.env`에 넣는다 |
| 실제 크리에이터 시험 계정(프로페셔널 인스타, 스레드, 틱톡) | 소유자 | 심사 전에 개발 모드·sandbox로 `views` 정의·연결 전 게시물 소급·카드뉴스 조회수를 확인하는 데 필요 |

---

## 9. 단계별 구현 순서와 규모

| 단계 | 내용 | 규모 | 선행 조건 |
|---|---|---|---|
| **0 (월요일 목표)** | 서버 순수 코드 + 시험(DB 불필요): `SnsPlatform`·`PostRef`·`PostMetrics` 타입, `parseSnsPostUrl`(4개 플랫폼 정식 URL) + `link-rules` 확장 시험, `PlatformMetricsPort`·`SnsConnectPort` 추상 클래스와 오류 종류, `FakePlatformMetricsAdapter`·`FakeSnsConnectAdapter`(시나리오 문법), 지표 정규화(`primaryViewsOf`, 플랫폼별 정의 상수, 이상치 판정 함수), `.env.example`에 키 이름 | S~M, 약 하루(조율 세션 허락 뒤) | 허락. DB·앱 영역은 건드리지 않음 |
| **1 (완료 2026-11-23~25)** | **실제로 한 것(서버만, 공개 API·앱 불변):** DB 마이그레이션(5.6)과 `SnsConnectionsRepository`, OAuth `state`·PKCE(포트 시그니처 + `oauth-state.ts`), `SnsMetricsModule`·`SnsMetricsService`(`verifyOwned`·`readViews`, 토큰은 `SNS_TOKEN_KEY` 전용 `SecretBox`), 오류 매핑·스냅샷 `metrics`·길 선택 순수 함수, 제출 때 `collaborations.platform`·`post_key` 기록, 틱톡·스레드의 읽기 경로를 정산 `readViews`에 연결하고 스냅샷에 `metrics`(보조 지표·이상치) 저장, 환경 키 4개와 어댑터 등록. **하지 않은 것(뒤 단계로):** `ViewCountPort` 래퍼(대신 `viaSnsMetrics` 분기, Ruling 14 참고), `needsInstagram` → `needsConnection` 일반화(`offers/offer-rules.ts` 그대로), 형식 `TIKTOK_VIDEO`·`THREADS_POST`(2·4단계), 같은 게시물 재사용 금지(2단계), 인스타그램의 새 길 전환(3단계) | M | `cora_test` DB 사용 허락(조율 세션). 허락과 마이그레이션 적용은 2026-11-23, 전체 e2e 확인은 11-25 |
| 2 (완료 2026-12-05) | **실제로 한 것(서버만, 앱 화면 불변):** 연결·해제 API 4개(`GET /sns/connections`, `POST /sns/connections/{platform}/connect`·`connect/complete`, `DELETE /sns/connections/{platform}`, 틱톡·스레드만)와 Meta·TikTok 해제·삭제 콜백(서명 검증은 포트 뒤 `SnsCallbackPort`, 가짜로 시작), 토큰 갱신(`ensureFresh`, 조건부 저장)과 하루 1회 갱신 작업 `sns-token-refresh`(한국 시간 04:00), `NEEDS_RECONNECT` 전이·`lastReadAt`·`lastErrorCode` 기록, `REVOKED` 때 토큰 null, `SNS_PLATFORMS_ENABLED` 게이트(연결·수락·조회수 수당·읽기), `ContentFormat` `TIKTOK_VIDEO`·`THREADS_POST`와 링크 규칙(`parseSnsPostUrl` 기준), 오퍼 응답 `requiredConnection`, 제출의 `verifyOwned` 결과 409/503 매핑(오류 코드 `UNAVAILABLE`), 틱톡·스레드 같은 게시물 재사용 금지(부분 유일 인덱스 + 서비스 검사), 틱톡·스레드의 평소 조회수 비교 제외, 마이그레이션 1개(`20261205090000_sns_connection_management`). **하지 않은 것(뒤 단계로):** 인스타그램의 새 길 전환·재사용 금지 확대·콜백(3단계), 실제 어댑터(3단계), 앱 화면과 재연결 푸시(4단계), 네이버 블로그 캡처(5단계). 자세한 내용과 계획과 달라진 점은 2단계 설계 12장 | M, 2~3일 | 1단계 |
| 3 | 실제 어댑터: 인스타(Instagram Login), 스레드, 틱톡. 하나씩 켠다(`SNS_PLATFORMS_ENABLED`). 인스타그램은 이때 `instagram_connections`를 `sns_connections`로 옮기고 `VIA_LEGACY_VIEW_COUNT`를 비우며 e2e 주소를 `reel/views-N/` 모양으로 옮긴다 | 각 M, 코드 약 2일씩 + **심사 대기**(Meta 공식 "일주일 내", Business Verification 기간 불명, 틱톡 며칠~2주) | 소유자의 8장 준비물, 틱톡은 **앱 출시 후** |
| 4 | 앱 화면(연결 일반화, 형식 고르기, 링크 제출 안내, F4 문구, 재연결) | L, 캔버스 선행 | 소유자의 캔버스 문구 |
| 5 | 네이버 블로그 캡처 흐름(D1에 따른 확정 주체, 캡처 요건 안내 문구, 운영 명령 또는 사장님 확인) | S~M | D1 결정, 캔버스 문구 |

**1단계 시험 결과(2026-11-25 확인):** 단위 `yarn jest`(api/) 147 suites 2106 통과, `yarn test:db` 22 suites 236 통과(새 `sns-metrics.db-spec.ts` 포함), `yarn test:e2e` 52 suites 전부 통과(suite 하나씩 순차 실행, 새 `sns-metrics.e2e-spec.ts` 7). `git diff --stat -- api/openapi.json`은 비어 있다. 운영 배포는 3단계 실제 어댑터 전까지 못 한다(운영에서 두 `*_ADAPTER` 키는 `fake`면 가드가, `real`이면 DI 팩토리가 시작을 거부한다).

**월요일(오늘)까지 현실적으로 끝낼 수 있는 것:** 이 설계 문서와 소유자 결정 목록. 구현은 0단계까지(허락 뒤 약 하루).
**끝낼 수 없는 것:** 실제 API 호출(Meta·TikTok 심사 전에는 일반 크리에이터 연결 불가, 개발 모드는 역할 있는 계정만), DB 변경(허락과 DB 상태 대기), 앱 화면(캔버스 문구 대기), 틱톡(앱스토어 출시 선행), 모든 법률 확인.

---

## 10. 확인 못 함 (추측으로 채우지 않음)

- 인스타그램: 프로페셔널 전환 이전·연결 이전 게시물의 인사이트 소급, `views`의 리플레이 포함 여부와 이미지 게시물 의미, 게시 후 24시간 이내 지표의 안정 시점, Business Verification 소요 기간, Instagram Login 앱에서의 삭제 URL 필수 여부, API 호출 요금.
- 스레드: 인사이트 반영 지연·조회 가능 기간, 앱 심사·BV 소요 기간, "business app" 분류에 Cora가 해당하는지, 한국에서의 API 사용 제한 문서.
- 틱톡: `view_count` 정의와 갱신 지연, 연결 이전 영상의 `video.list` 범위, 남의 영상 id를 `video.query`에 넣었을 때 응답, 단축 링크 처리, Display API의 unaudited 제한, 한국 개발자 등록·사용 제한, Business(Organic) API의 접근 조건, 토큰 수명(문서 상충).
- 네이버 블로그: 통계 화면의 내보내기 버튼 유무(직접 로그인해 못 봄), 공개 화면에 글 조회수가 노출되는지, 본인 조회 제외 여부, 2025~2026년 통계 정책 변경, 블로그 글 크롤링을 직접 다룬 판결, 레뷰·리뷰노트의 증빙 방식.
- 광고 표시: 중개 플랫폼 책임 조항 유무(2025-12 안내서 원문 미확인), 인플루언서 개인에 대한 제재 수치, 플랫폼 협찬 표시 도구의 한국 제공 여부, 조회수 연동 보수를 직접 다룬 공식 문서.
- 상충하는 출처: 틱톡 토큰 수명(2시간/180일 vs 24시간/365일), Business Discovery의 로그인 방식(Facebook Login 전용 vs Unified도 가능), 인스타 `impressions` 폐지 기준일(2024-07-01 vs 07-02).

---

## 11. 0단계 구현 뒤 1단계 계획에 반드시 넣을 것 (2026-11-23 최종 검토)

*(1단계 결과: 아래 9개 중 1~4·7·9는 1단계에서 처리했고, 5·6·8은 일부만 처리했다. 처리 범위는 각 항목에 적었다. 상세와 새로 생긴 과제는 1단계 설계 11장과 `.superpowers/sdd/2026-11-23-sns-metrics-tracking/owner-decisions.md`.)*

0단계(포트·가짜 구현·URL 해석·정규화·시험 — 계획 `docs/superpowers/plans/2026-11-23-sns-metrics-tracking.md`)는 Critical·Important 없이 검토를 통과했다. 아래는 **0단계에서 고치지 않았지만 1단계(DB·정산 연결) 계획에 적어야 할 것**이다(검토 원문: `.superpowers/sdd/2026-11-23-sns-metrics-tracking/final-review.md`).

1. **[막힘] 기존 e2e 시나리오.** 지금 e2e는 `?views=4320`, `?views=unavailable`처럼 주소 쿼리로 시나리오를 싣는데(20곳 이상), `parseSnsPostUrl`은 쿼리를 버린다. 인스타그램을 1단계 동안 기존 `FakeViewCountAdapter`로 보내거나, e2e 주소를 `reel/views-4320/` 모양으로 옮긴다(`test/*.e2e-spec.ts`는 다른 세션과 겹치는지 확인). `submittedUrl`에 원문을 둘지 정규화 url을 둘지도 함께 정한다. **(1단계에서 처리: 인스타그램은 옛 `FakeViewCountAdapter` 길을 유지하고 기존 e2e를 한 줄도 바꾸지 않음. `submittedUrl`은 trim한 원문 그대로.)**
2. **[막힘] `ViewCountPort` 인자로는 `SnsConnection`을 못 만든다.** `isOwnedBy(url, {instagramHandle})`에는 토큰·`externalAccountId`가 없고 `instagram_connections`에 ig-user-id 열이 없다. 포트 인자를 connections로 넓히거나(Ruling 14의 2단계 일을 당김), 인스타그램은 옛 경로를 유지한다. 가게 평소 조회수 `readAccountAverage`는 새 포트에 대응이 없어 래퍼가 옛 어댑터로 넘긴다. **(1단계에서 처리: 인스타그램은 옛 경로 유지. `readAccountAverage`도 옛 어댑터 그대로.)**
3. **[막힘·보안] OAuth `state`(CSRF)와 PKCE.** `SnsConnectPort`에 서버가 만든 `state`를 돌려받아 대조할 길과 틱톡 `code_verifier`를 넘길 자리가 없다. 연결 엔드포인트 전에 `beginConnect(platform, creatorId, state, codeChallenge?)`·`completeConnect(platform, creatorId, code, codeVerifier?)`로 고친다(기존 `InstagramPort`도 같은 모양이라 함께 점검). **(1단계에서 처리: `SnsConnectPort` 시그니처에 `{ state, codeChallenge? }`·`{ code, codeVerifier? }`를 더했고 서명된 `state`·PKCE는 `api/src/sns-metrics/oauth-state.ts`. 기존 `InstagramPort`는 고치지 않았다 — 3단계에서 합친다.)**
4. **[막힘] 오류 → 기존 정산 처리 표.** `SnsMetricUnavailableError`·`views === null`·`primaryViewsOf` null → `ViewCountUnavailableError`(그날 null). `SnsTokenExpiredError` → 같은 오류로 바꿔 3일 캡처 규칙을 태운다(연결 상태 `NEEDS_RECONNECT`는 2단계). `SnsRateLimitedError` → 다시 던져 BullMQ가 재시도(`retryAfterSeconds`는 현 스케줄러가 못 쓴다 — 하루 1회라 무시하되 그렇다고 적는다). 제출 뒤 `SnsPostNotOwnedError`(게시물 삭제·소유 변경)는 설계에 처리가 없다 — 우선 "못 읽음"으로 보내고 소유자 질문으로 남긴다. **(1단계에서 처리: `view-read-errors.ts`와 `SnsMetricsService`. `SnsPostNotOwnedError`는 "못 읽음"으로 보내고 알림은 만들지 않았다 — 소유자 확인거리 E3.)**
5. **`isAcceptedLink`와 `parseSnsPostUrl`의 불일치:** `m.blog.naver.com`은 parse만 받고, `reel/abc/extra`·블로그 홈은 link-rules만 받는다. 형식이 인스타·틱톡·스레드·네이버일 때는 parse가 기준(null이면 "링크 형식을 확인해 주세요."), 티스토리·쇼츠는 옛 규칙. 호출 쪽이 `trim()`한 뒤 넘긴다. **(1단계에서 일부 처리: 제출은 `isAcceptedLink`가 먼저이고 `parseSnsPostUrl`은 `platform`·`post_key`를 얻는 데만 쓴다. parse가 null이어도 제출을 막지 않고 두 열을 null로 둔다. parse를 기준으로 바꾸는 것은 새 형식과 함께 2단계, 정리는 3단계.)**
6. **`collaborations.post_key`:** 유일성은 `(platform, post_key)`(url은 표시용 — 같은 게시물도 표기가 남는다). 같은 게시물을 다른 협업에 재사용하는 것을 막을지는 소유자 질문. 틱톡 id는 19자리 이상이라 문자열 열. 사장님 화면에 보일 틱톡 url의 `@user`는 사용자가 붙인 값이라 연결 계정 handle로 다시 만든다. **(1단계에서 일부 처리: 열과 `(platform, post_key)` 평범한 인덱스만 만들었다. 유일 제약·재사용 금지와 틱톡 url의 handle 재구성은 하지 않았다 — 2단계.)**
7. **`ViewSnapshot.metrics`(JSON) 모양:** `observedAt`은 JSON에서 문자열이 되므로 빼거나 ISO로 명시, `views`는 열이 있으니 중복하지 않는다. 읽기·쓰기 함수와 시험. `primaryViewsOf`는 int4 범위(2,147,483,647)를 넘는 값을 null로 본다(0단계 수정 반영). **(1단계에서 처리: `snapshot-metrics.ts`의 `buildSnapshotMetrics`·`parseSnapshotMetrics`. `observedAt`·`views`는 넣지 않는다.)**
8. **모듈 등록·환경 검증:** `PLATFORM_METRICS_ADAPTER`·`SNS_CONNECT_ADAPTER`를 `config/env.ts`와 `assert-no-fakes`에 더하고 `.env.example` 주석을 풀지 정한다. `SNS_PLATFORMS_ENABLED`로 막는 곳은 서비스(parse는 네 플랫폼을 다 받는다). 네이버 블로그는 연결이 없으니 `canReadByApi`로 먼저 가르고 `verifyOwnership`을 부르지 않는다. 다른 모듈이 `integrations/platform-metrics/*`를 직접 import하지 않도록 공개 지점(barrel 또는 `common/`)과 Prisma enum `SnsPlatform`과의 이름 충돌 규칙을 정한다. 3단계의 실제 구현은 플랫폼별 어댑터를 묶는 라우터가 `PlatformMetricsPort`를 구현한다. **(1단계에서 일부 처리: 두 `*_ADAPTER`·`SNS_PLATFORMS_ENABLED`·`SNS_TOKEN_KEY`를 `config/env.ts`에, 어댑터를 `integrations.module.ts`에 등록했고 barrel `index.ts`와 `PrismaSnsPlatform` 별칭 규칙을 정했다. `.env.example`의 키는 주석 상태 그대로(개발 기본값은 코드가 채움). `SNS_PLATFORMS_ENABLED`는 시작 때 검증만 하고 서비스가 아직 읽어 막지 않는다 — 2단계 게이트. 인스타그램·블로그의 `canReadByApi` 가르기는 `viaSnsMetrics`.)**
9. **토큰·로그:** 복호화한 `accessToken`을 BullMQ 작업 데이터(Redis)에 넣지 않는다(작업에는 `collaborationId`만). 스케줄러가 `e.message`를 그대로 로그에 남기므로 실제 어댑터 오류 메시지에 응답 본문·URL 쿼리(`access_token=`)·토큰을 싣지 않는 규칙과 시험을 둔다. Instagram Login의 앱 자격(Instagram app ID/secret)이 Meta 앱 ID와 다를 수 있다는 점은 3단계에서 문서로 확인해 `.env.example` 주석에 적는다. 이상치 함수(`detectViewAnomalies`)는 소수 `usualViews`에 `Error`를 던지므로 호출부가 반올림하고 정산을 막지 않게 try/catch로 감싼다. 가짜 틱톡 refresh가 access token을 바꾸지 않는 점(원자적 저장 시험 때 보강), `readMetrics`의 `notmine` 처리, 시나리오 정규식의 단어 경계는 필요해질 때 고친다. **(1단계에서 처리: 토큰은 `SnsMetricsService` 함수 안에서만 복호화하고 작업 데이터에는 `collaborationId`만, 오류는 종류 이름만 싣는 `SnsReadFailedError`, 이상치는 try/catch로 감싸 정산을 막지 않음. 가짜 틱톡 refresh의 access 변경·`notmine`·시나리오 단어 경계도 반영. `usualViews`는 스냅샷 시점에 넣지 않아 반올림 문제는 3단계 `SPIKE_VS_USUAL`로 넘어감.)**
