# SNS 성과 트래킹 3단계(인스타그램) 설계 — 실제 Instagram Login 연동

- 작성일: 2026-12-12
- 상태: **승인(2026-12-12, 소유자)**
- 상위 문서:
  - `2026-11-23-sns-metrics-tracking-design.md`(이하 "상위 설계"): 9장 3단계 줄, 5.4·5.7, Ruling 1·15
  - `2026-12-05-sns-metrics-tracking-step2-design.md`(이하 "2단계 설계"): Ruling 1·2·7·13·16, 8장 "3단계로"
  - 공통 모델(`2026-11-11-collaboration-common-model.md`)이 우선한다.
- 조사:
  - `docs/integrations/sns-metrics-apis.md` 2장
  - `docs/integrations/sns-precall-checks-2026-12-12.md`(Business Discovery·인사이트 권한·테스터)
- 마감: 개발 2026-12-14
- 표기:
  - **[결정]** 소유자가 정했다.
  - **[Ruling]** 이 설계가 정했다(소유자가 달리 정하면 그 줄만 고친다).
  - **[확인 필요]** 실제 키·테스터 계정으로 한 번 호출해 확정한다.

---

## 0. 결론 먼저

1. 이 단계가 끝나면 인스타그램 연결이 **실제 Meta API(Instagram Login)로** 돈다. 흐름은 이렇다.
   1. 크리에이터가 앱에서 "연결"을 누르면 브라우저에서 인스타그램 동의 화면이 열린다.
   2. 동의하면 서버의 https 주소를 거쳐 `cora://`로 앱에 돌아온다.
   3. 앱이 `code`·`state`를 서버에 넘기고, 서버가 긴 토큰(60일)을 받아 암호화해 저장한다.
   4. 링크를 제출하면 연결 계정의 게시물 목록에서 소유를 확인한다.
   5. 하루 한 번 인사이트 `views`(유기 조회수)를 읽어 정산한다.
2. 인스타그램은 **새 길**(`sns_connections`, `SnsConnectPort`, `PlatformMetricsPort`)로 옮긴다.
   - `VIA_LEGACY_VIEW_COUNT`를 비운다.
   - 게이트(`SNS_PLATFORMS_ENABLED`), 같은 게시물 재사용 금지, 해제·삭제 콜백이 인스타그램에도 걸린다.
3. **`instagram_connections`는 남긴다**(프로필 아이디·팔로워 수, 입찰 후보, 포트폴리오 가져오기가 읽는다). `sns_connections`의 인스타그램 행과 **같은 트랜잭션에서 함께 바뀌는 거울 표**가 된다. 토큰은 `sns_connections`에만 둔다. [결정 12/12 (가)]
4. 심사 전에는 **앱 역할(테스터)이 있는 인스타그램 계정만** 연결된다(Standard Access). 테스터 계정 하나로 연결 → 소유 확인 → 조회수 읽기를 스테이징에서 한 번 돌리는 것이 완료 기준이다. 키와 계정이 없으면 그 단계는 "소유자 준비 대기"로 남긴다.

## 1. 왜 지금, 무엇을 위해

- Meta 앱 심사에는 권한마다 "실제로 쓰는 화면 녹화"와 **성공한 API 호출 1회 이상**이 필요하다. 녹화할 흐름은 연결 → 지표 읽기 → 사장님에게 표시다. 가짜 연결로는 녹화도 호출 실적도 만들 수 없다. [결정 12/12: 심사 녹화에서 연결이 실제로 돌아야 한다]
- 소유자 지시(12/12): "가짜 연결로 돼 있는 인스타 연결 코드를 실제 Meta API에 붙여서, 테스터 계정 하나로 조회수 읽는 것부터 성공시켜 줘." 시범 동네 크리에이터를 테스터로 넣으면 심사 전에도 실제 조회수로 보상을 계산해 볼 수 있다. 사업자 인증 전 50명, 인증 뒤 500명까지 넣을 수 있다.
- 조회수 성과 보상은 Cora 사업 모델의 핵심이라 빼지 않는다(소유자 12/12). 연결 승인을 하지 않으면 조회수 보상도 없다. 이 규칙은 약관에 넣는다(약관은 이 설계 범위 밖).

## 2. 목표·비목표·실패 기준

**목표**
- 실제 어댑터로 인스타그램의 다섯 가지가 돈다:
  - 연결(OAuth `state` 서명·사용자 묶음)
  - 긴 토큰 저장과 갱신(60일, 7일 전부터 갱신)
  - 게시물 소유 확인
  - 조회수(`views`)와 보조 지표 읽기
  - 해제·삭제 콜백의 서명 검증
- 옛 `InstagramPort` 연결 부분, 옛 연결 API, `VIA_LEGACY_VIEW_COUNT`를 새 길로 합친다. 옛 연결 행은 마이그레이션으로 옮긴다.
- `INSTAGRAM_ADAPTER`·`SNS_CONNECT_ADAPTER`·`PLATFORM_METRICS_ADAPTER`에서 real을 고를 수 있다. 운영에서 키가 비면 시작을 거부한다.
- 앱의 인스타그램 연결 화면이 실제 OAuth로 돈다(iPhone 15 Pro 시뮬레이터 EA28D105에서 확인).

**비목표(12/14 범위 밖)**
- 틱톡·스레드 실제 어댑터: 게이트로 닫아 둔다.
- 네이버 블로그.
- Business Discovery(연결하지 않은 크리에이터의 공개 `view_count`): 다음 경로로만 적는다(9장).
- 틱톡 운영자 수동 기록, 블로그 RSS 게시 확인·추적 링크·쿠폰, 캡처 보류·환수 약관: 소유자 답을 기다린다. 이 설계는 구현하지 않는다.
- `instagram_connections` 완전 제거: (나)안. 하지 않기로 했다.
- 앱 연결 화면의 문구·모양 변경: 지금 화면과 문구를 그대로 쓴다.

**실패 기준(돌아가도 실패)**
- 토큰·`code`·앱 시크릿·응답 본문이 로그, 오류 응답, 작업 데이터(Redis)에 남는다.
- 남의 인스타그램 계정이 내 Cora 계정에 붙을 수 있다(로그인 CSRF).
- 기존 테스트(단위·db·e2e·앱)가 하나라도 깨진 채 커밋된다.
- 개발 환경(가짜)에서 지금 되는 인스타그램 연결 → 수락 → 제출 → 정산 흐름이 막힌다.

## 3. 제약

- 마감 12/14. 작업마다 구현 1명 + 검토 1명. 커밋은 작업마다, 이 작업 파일만.
- `main`을 다른 세션과 같이 쓴다. 브랜치를 바꾸지 않고 stash·reset을 하지 않는다.
- 개발 DB 마이그레이션과 push는 소유자에게 직접 답을 받는다. 마이그레이션은 먼저 `cora_test`에만 적용한다.
- 비밀값 파일(`api/.env`, `app/config/dev.json`)은 읽지 않는다. 키 이름은 `api/.env.example`에만 적는다.
- 외부 HTTP는 주입한 `HTTP_FETCH`(`forService`·`readJson`)로만 한다. 시험은 손으로 쓴 Fake만 쓴다.
- Instagram Login의 돌아올 주소는 **https만** 된다(커스텀 스킴 불가). 앱 심사 문서도 Instagram Login을 웹·모바일 웹으로 설명한다.

## 4. 접근(Approaches)

| 안 | 내용 | 득실 | 결과 |
|---|---|---|---|
| **(가) 두 표 함께** | 연결·토큰·소유 확인·읽기·콜백은 `sns_connections`(새 길). `instagram_connections`는 프로필·입찰·포트폴리오용 거울 표로 남기고 같은 트랜잭션에서 함께 바꾼다 | 프로필·입찰·오퍼·포트폴리오 코드가 거의 그대로라 12/14에 맞는다. 표가 둘이라 어긋날 위험은 저장소 한 곳에서 막는다 | **소유자 선택(12/12)** |
| (나) 옛 표 제거 | 프로필·입찰·오퍼·포트폴리오·탈퇴를 모두 `sns_connections`로 | 깔끔하지만 일이 약 두 배이고 다른 영역 파일을 많이 건드린다. 12/14 불가 | 버림 |
| (다) Business Discovery 먼저 | 회사 계정 하나로 공개 릴스 `view_count`를 읽는다. 크리에이터는 연결하지 않는다 | Facebook Login·페이스북 페이지 준비가 따로 필요하다. 릴스뿐이고 광고 조회가 섞인다. 아이디 주인 증명이 따로 필요하고 접근 수준이 불명이다 | 버림(9장에 다음 경로로) |

**앱 복귀 방식**
- 이렇게 한다: 서버 https 돌아오는 주소 → `cora://sns-callback` → 앱이 로그인한 채로 `{code, state}`를 서버에 낸다.
- 버린 안: 서버가 돌아오는 주소에서 바로 연결을 끝내는 방식. 공격자가 자기 Cora 계정으로 만든 연결 주소를 피해자가 누르면 **피해자의 인스타그램이 공격자의 Cora 계정에 붙는다**. 지금 방식은 서버가 `state`의 사용자와 로그인한 사용자를 비교해서 이 공격을 막는다(2단계 Ruling 10).

## 5. 설계

### 5.1 실제 어댑터 — `core/integrations/instagram-login/`

| 파일 | 하는 일 |
|---|---|
| `instagram-login.client.ts` | Instagram Login HTTP만 한다(아래 표). `forService('instagram', http)`·`readJson`·타입 가드. 응답이 `data` 배열로 감싸져 오든 평면 객체로 오든 받는다(조사 2.1.2·2.2) |
| `instagram-errors.ts` | 그래프 API 오류 본문을 포트 오류로 바꾼다. `190` → `SnsTokenExpiredError`. `4`·`17`·`613`·`80002` → `SnsRateLimitedError`(헤더 `X-Business-Use-Case-Usage`의 `estimated_time_to_regain_access`분을 초로; 모르면 null). `10` + "not business or creator" → `SnsPersonalAccountError`. 그 밖은 `ExternalServiceError`. **메시지에 응답 본문·주소·토큰을 싣지 않는다** |
| `instagram-connect.adapter.ts` | `SnsConnectPort`의 인스타그램 구현 |
| `instagram-metrics.adapter.ts` | `PlatformMetricsPort`의 인스타그램 구현 |
| `instagram-callback.adapter.ts` | `SnsCallbackPort`의 인스타그램 구현. 2단계에서 만든 `parseMetaSignedRequest(raw, secret, now)`를 앱 시크릿으로 부른다 |
| `routing-*.adapter.ts` | `*_ADAPTER=real`일 때 등록하는 플랫폼별 라우터. 인스타그램은 위 실제 구현으로 보내고, 틱톡·스레드는 `SnsPlatformNotSupportedError`를 던진다(게이트가 닫혀 있어 닿지 않는다. 5.5 참고) |

**HTTP 호출(모두 `graph.instagram.com`은 `v27.0` 고정, 상수 한 곳)**

| 용도 | 요청 | 메모 |
|---|---|---|
| 인가 주소 | `https://www.instagram.com/oauth/authorize?client_id&redirect_uri&response_type=code&scope=instagram_business_basic,instagram_business_manage_insights&state&force_reauth=true` | scope는 이 둘만(상위 Ruling 8). 모바일이라 `force_reauth=true`(조사 2.1.1) |
| code → 짧은 토큰 | `POST https://api.instagram.com/oauth/access_token`(form) | 이 엔드포인트만 오류 모양이 `{error_type, code, error_message}`다. 실패하면 서비스가 400 "연결을 다시 시작해 주세요."로 바꾼다(지금 동작) |
| 짧은 → 긴 토큰 | `GET https://graph.instagram.com/access_token?grant_type=ig_exchange_token` | `expires_in`(초)으로 `accessExpiresAt`을 계산한다(시각은 `Clock`) |
| 갱신 | `GET https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token` | 발급 24시간 뒤부터 된다. 7일 기준(2단계 Ruling 13)이면 늘 만족한다 |
| 프로필 | `GET /me?fields=user_id,username,account_type,followers_count` | `user_id`를 `externalAccountId`로 쓴다(미디어 조회의 `{ig-user-id}`). `account_type`이 `Business`·`Media_Creator`가 아니면 개인 계정 오류 |
| 미디어 목록 | `GET /{user_id}/media?fields=id,shortcode,permalink,media_type,timestamp&limit=50` + `paging.next`(없으면 `cursors.after`) | 소유 확인·media id 찾기 |
| 인사이트 | `GET /{media_id}/insights?metric=views,reach,likes,comments,saved,shares` | `data[].values[0].value`. 빈 `data`나 `views` 없음 → `views: null`(그날 null). `viewsMetricName='views'` |
| 해제 | 없음 | Instagram Login에는 토큰 폐기 엔드포인트가 문서에 없다. `revoke`는 아무것도 하지 않고 우리 쪽 토큰만 지운다(2단계 Ruling 12 그대로) |

- **토큰은 쿼리가 아니라 `Authorization: Bearer` 헤더로** 보낸다(그래프 API가 받는 방식). 주소가 로그에 찍혀도 토큰이 새지 않는다. 짧은→긴 교환과 갱신은 문서가 쿼리 `access_token`만 적고 있어서, 헤더로 되는지 실제 호출로 확인하고 안 되면 쿼리로 보낸다. [확인 필요]
- **소유 확인**(`verifyOwnership`):
  1. `/media`를 최신순으로 넘기며 `shortcode === ref.postKey`(또는 `permalink` 경로의 shortcode)를 찾는다.
  2. **최대 10쪽(약 500건)** 까지만 본다. 못 찾으면 거짓이다.
  3. 협업 게시물은 수락 뒤에 올린 최근 글이라 10쪽 안에 있다. 범위는 상수로 두고 숫자는 구현이 정해도 된다.
- **지표 읽기**(`readMetrics`): media id를 같은 방법으로 찾은 뒤 인사이트를 읽는다. 못 찾으면 `SnsPostNotOwnedError`(1단계 E3 처리 그대로: 그날 "못 읽음"). media id를 표에 저장하는 캐시는 하지 않는다(하루 1회·협업당 1~2회 호출이라 한도에 여유가 있다). [Ruling]
- **카드뉴스**: 캐러셀은 상위 id로 읽는다(조사 2.5). 링크는 `/p/{shortcode}/`이고 같은 흐름으로 처리한다.

### 5.2 연결 흐름(서버) — 인스타그램을 새 연결 API에 넣는다

- `CONNECT_PLATFORMS`에 `INSTAGRAM`을 더하고 `VIA_LEGACY_VIEW_COUNT`를 비운다(두 목록이 같아야 한다는 시험이 이미 있다). 경로 파라미터 `instagram`을 받는다.
- 앱은 **`/sns/connections/instagram/connect`·`/connect/complete`·`DELETE /sns/connections/instagram`** 을 쓴다.
- 옛 엔드포인트는 이렇게 정리한다.

  | 옛 엔드포인트 | 처리 |
  |---|---|
  | `POST /instagram/connect`, `POST /instagram/connect/complete`, `DELETE /instagram/connection` | 걷어 낸다(기존 `openapi-retired` e2e 방식으로 사라졌음을 시험) |
  | `GET /instagram/connection`(아이디·팔로워), `GET /instagram/posts`, `POST /instagram/posts/import` | 남긴다 |

- 갱신 기준: 인스타그램 7일(`REFRESH_WINDOW_MS`). 하루 1회 작업 `sns-token-refresh`가 인스타그램도 갱신한다.
- 개인 계정: 포트의 `SnsPersonalAccountError` → 409와 지금 문구 "개인 계정은 연동할 수 없어요. 인스타그램 앱에서 프로페셔널 계정으로 바꾼 뒤 다시 연동해 주세요."(앱이 이 앞부분으로 개인 계정 안내를 가른다)
- `completeConnect` 결과에 `followers: number | null`을 더한다(인스타그램만 값이 있다). 거울 표의 팔로워 수에 쓴다.
- 오퍼 수락 조건: `offers.service`의 `connected.instagram`은 지금 `instagram_connections`에 행이 있는지를 본다. 이것을 **`activePlatforms`에 `INSTAGRAM`이 있는지**로 바꾼다. 재연결이 필요한 연결은 연결 없음으로 본다(2단계 B3과 같다). `needsInstagram` 필드의 뜻은 그대로다.
- 진행 중 검사(해제·계정 바꾸기): 인스타그램도 2단계 `assertNoInProgress`(형식 기준)를 쓴다. 옛 `InstagramService.assertNoPerViewInProgress`는 연결 코드와 함께 걷어 낸다(2단계 B2에서 미룬 것).
- **인스타그램은 "조회수 수당이 있을 때만 연결 필요"를 지킨다(틱톡·스레드와 다르다).** [Ruling, 빌더 점검 1]
  - 지금 `submissions.service`의 `assertOwnPost`는 게이트가 열린 플랫폼이면 연결이 없을 때 제출을 409로 막는다. 이대로면 고정 현금·혜택만 있는 릴스 협업이 수락은 되고 제출에서 막힌다. 심사 전에는 테스터가 아닌 크리에이터가 인스타그램 협업을 하나도 낼 수 없게 된다.
  - 그래서 인스타그램은 이렇게 둔다:
    - 조회수 수당이 있으면 연결이 필요하고, 소유를 확인한다.
    - 조회수 수당이 없는데 연결이 있으면 소유를 확인한다.
    - 조회수 수당도 연결도 없으면 소유 확인 없이 받는다. 쇼츠와 게이트가 닫힌 플랫폼(2단계 Ruling 3)과 같고, 사장님 납품 확인이 방어선이다.
  - `requiredConnection`은 인스타그램이면 지금 `needsInstagram`과 같은 조건이다.
  - e2e에서 연결 없이 인스타그램 링크를 내는 제출(약 80곳)은 대부분 조회수 수당 협업이다. 이 제출에는 연결 도우미를 앞에 붙인다.

### 5.3 거울 표 `instagram_connections` [결정 (가)]

- **`SnsConnectionsRepository`가 인스타그램 행을 쓸 때 같은 트랜잭션에서 거울도 쓴다.** 연결·해제·콜백·탈퇴·마이그레이션 어느 길로 바뀌어도 두 표가 어긋나지 않게, 쓰는 곳을 한 곳으로 모은다. 서비스끼리 서로 부르는 순환 의존도 생기지 않는다. [Ruling]

  | 저장소 동작 | 거울 표에 하는 일 |
  |---|---|
  | `upsert`(인스타그램) | 거울 upsert(`handle`, `followers`, `refreshed_at = now`, `token_enc = null`) + `creator_profiles.instagram_handle` 덮어쓰기(지금 `overwriteInstagramHandle`과 같은 일) |
  | `revoke`·`revokeAllForCreator`·콜백 해제(인스타그램) | 거울 행을 지운다(지금 `remove`처럼 실제 삭제) |
  | 상태가 `NEEDS_RECONNECT`로 바뀔 때 | 거울은 그대로 둔다. 프로필에 아이디가 보이고, 수락 조건은 5.2대로 `ACTIVE`만 본다 |

- 거울의 `handle @unique`: 다른 크리에이터가 거울에 같은 아이디를 갖고 있으면(옛 행) 저장이 P2002로 실패한다. 이 경우 연결 전체를 409 "이미 다른 크리에이터가 연결한 계정이에요."로 돌린다(지금 문구).
- 토큰: 거울의 `token_enc`는 더 쓰지 않는다(null). 포트폴리오 가져오기와 팔로워 갱신이 쓰는 토큰은 `sns-metrics` barrel의 새 함수 `openInstagramAccessToken(creatorId)`로 받는다. 이 함수는 `ensureFresh` 뒤 복호화하고, 연결이 없거나 `ACTIVE`가 아니면 null을 돌려준다. `InstagramService.requireToken`·`refreshStaleFollowers`가 이것을 쓴다.
- `InstagramDeletionParticipant`(탈퇴)는 거울만 지우는 지금 동작을 둔다. `sns_connections` 쪽은 `SnsConnectionsDeletionParticipant`가 이미 맡는다. 순서가 바뀌어도 결과가 같다.

### 5.4 앱 복귀 — 서버의 https 돌아오는 주소와 앱 딥링크

**서버: `GET /sns/oauth/instagram/callback`**
- 로그인이 필요 없고, 앱 API 문서에서 뺀다(`@ApiExcludeController`).
- 받는 값은 `code`·`state` 또는 `error`·`error_reason`이다.
- **DB를 건드리지 않고 `state` 서명도 여기서 보지 않는다.** 검증은 complete가 한다.
- 길이·문자만 검사하고 302로 앱을 연다.
  - 정상: `cora://sns-callback?platform=instagram&code=…&state=…`
  - 거절: `cora://sns-callback?platform=instagram&error=denied`
- 응답에 `Cache-Control: no-store`와 `Referrer-Policy: no-referrer`를 단다. 이 경로의 쿼리는 요청 로그에 남기지 않는다(`code`가 1회용·1시간이어도 로그에 두지 않는다).
- `redirect_uri` = `${SNS_OAUTH_REDIRECT_BASE_URL}/sns/oauth/instagram/callback`. Meta 대시보드에 이 값을 글자 그대로 등록한다(끝 `/` 주의).

**앱**
- 연결 버튼은 이렇게 동작한다.
  - 운영·스테이징: `begin()`이 받은 주소를 `url_launcher`의 외부 브라우저(`externalApplication`)로 연다. 소셜 로그인(`oauth_launcher.dart`)과 같은 방식이다.
  - 개발 빌드: 지금처럼 가짜 연결 화면이다. 단, complete에 `state`가 필요하므로 가짜 화면도 `begin()`으로 `state`를 먼저 받는다.
- 딥링크 `cora://sns-callback`은 `app_links`(이미 `supabase_flutter`가 의존해 잠금 파일에 있음, 직접 의존성으로 올림)로 받는다.
  - `platform=instagram`이면 연결 ViewModel의 `complete(code, state)`를 부른다.
  - `error`면 지금 실패 문구("connectFailedMessage")를 보인다.
- 라우터의 `onEnter`는 이 링크를 로그인 콜백처럼 그 자리에서 멈춘다(없는 경로로 가서 첫 화면으로 튀지 않게).
- Supabase의 `detectSessionInUriPredicate`는 `login-callback`만 보므로 영향이 없다. Android 매니페스트에는 `android:host="sns-callback"`을 더한다.
- 사용자가 브라우저를 닫고 돌아오면(취소) 바쁨 표시를 푼다. 소셜 로그인의 `AppLifecycleSignal` 방식을 참고한다.
- `ApiInstagramRepository`는 생성 클라이언트의 `SnsConnectionsApi`(`beginSnsConnect`·`completeSnsConnect`·`disconnectSns`, platform `instagram`)를 쓴다. 조회(`fetch`)는 `GET /instagram/connection` 그대로다.
- `gen-api` 뒤 `flutter analyze`·`flutter test`가 통과해야 한다. 화면 문구는 바꾸지 않는다. "곧 지원" 안내(`connectSoonMessage`)는 실제 연결로 대체되어 쓰이지 않게 된다.

### 5.5 환경 키와 어댑터 선택

`.env.example`에 이름만 적는다(값은 소유자가 `api/.env`·스테이징에 넣는다).

```
# 인스타그램(Instagram API with Instagram Login). Meta App ID가 아니라 앱 관리 화면 "Instagram 로그인으로 API 설정"의 Instagram 앱 ID·시크릿이다.
# 해제·삭제 콜백(signed_request) 검증도 이 시크릿으로 한다.
INSTAGRAM_APP_ID=
INSTAGRAM_APP_SECRET=
# OAuth 돌아오는 주소의 바탕(https). redirect_uri = {이 값}/sns/oauth/instagram/callback
SNS_OAUTH_REDIRECT_BASE_URL=
```

- `META_APP_ID`·`META_APP_SECRET`(주석 상태)은 스레드용으로 남긴다. 주석에 "인스타그램은 INSTAGRAM_APP_*"라고 적는다.
- **real 선택 규칙** [Ruling]

  | 키 | real일 때 |
  |---|---|
  | `SNS_CONNECT_ADAPTER=real` | 라우터(인스타그램 실제). `SnsCallbackPort`도 같은 키로 real |
  | `PLATFORM_METRICS_ADAPTER=real` | 라우터(인스타그램 실제) |
  | `INSTAGRAM_ADAPTER=real` | 포트폴리오·팔로워용 실제 `InstagramPort`(5.7). 5.7을 못 하면 스테이징은 `ALLOW_FAKE_ADAPTERS=INSTAGRAM_ADAPTER`로 띄운다 |
  | `VIEW_COUNT_ADAPTER=real` | `LegacyViewCountAdapter`. 아래 설명 |

  `LegacyViewCountAdapter`가 필요한 이유: 인스타그램이 새 길로 오면 이 포트에 남는 쓰임은 두 가지다. 하나는 가게 인스타그램 "평소 조회수"(`readAccountAverage`)이고, 다른 하나는 `platform`이 null인 옛 협업이다. 이 어댑터는 `read`·`readAccountAverage`에서 늘 `ViewCountUnavailableError`를 던지고, **`isOwnedBy`는 참이다.** 제출의 `assertOwnPost`가 API로 읽지 못하는 링크(블로그·쇼츠·해석 안 되는 주소)를 모두 이 함수로 묻는다. 거짓이면 그런 제출이 전부 409가 된다. 확인할 수단이 없으니 막지 않는다. 지금 가짜도 `notmine`이 아니면 참이다. [Ruling, 빌더 점검 2] 가게 평균은 남의 계정을 연결 없이 읽는 것이라 합법적인 실제 API가 없다(Business Discovery를 쓰지 않음, 상위 Ruling 1). 그러면 7일 결과의 평소 비교 상자가 숨겨진다(지금도 null이면 숨김).
- 시작 검사(`config/env.ts`)
  - 운영에서 `SNS_CONNECT_ADAPTER` 또는 `PLATFORM_METRICS_ADAPTER`가 real이고 `SNS_PLATFORMS_ENABLED`에 `INSTAGRAM`이 있으면, `INSTAGRAM_APP_ID`·`INSTAGRAM_APP_SECRET`·`SNS_OAUTH_REDIRECT_BASE_URL`(https)·`SNS_TOKEN_KEY`·`API_PUBLIC_BASE_URL`이 모두 있어야 한다. 하나라도 비면 시작을 거부한다.
  - real인데 `SNS_PLATFORMS_ENABLED`에 `TIKTOK`·`THREADS`가 있으면 시작을 거부한다(실제 구현이 없다).
- **개발 기본값**: `SNS_PLATFORMS_ENABLED`를 비워 두면 개발(`NODE_ENV`가 production이 아님)에서는 `INSTAGRAM`만 켠 것으로 본다. 지금 개발에서 인스타그램 연결 → 수락이 되는 동작을 지키려는 것이다. 운영·스테이징은 명시해야 한다. [Ruling]
- 개발의 `SNS_TOKEN_KEY`: 인스타그램이 새 길로 오면 개발에서도 토큰을 봉하는 키가 필요하다(없으면 연결 완료가 500 — 2단계 Ruling 11). 소유자가 `api/.env`에 한 줄 더한다(8장). e2e·db 시험은 시험용 키를 쓴다.

### 5.6 데이터 — 마이그레이션 1개

이름(예): `20261212090000_instagram_to_sns_connections`. 규칙은 2단계와 같다: 직접 SQL에 `public.` 없음, `migrate reset` 금지, Prisma 밖 부분 인덱스를 DROP하는 줄이 생기면 지운다.

```sql
-- 1) 옛 인스타그램 연결을 새 표로 옮긴다. 옛 행에는 계정 id(ig user id)와 쓸 수 있는 토큰이 없어(가짜 시절 토큰·PAYOUT 키로 봉함)
--    재연결 필요(NEEDS_RECONNECT)로 둔다. 계정 id 자리에는 겹치지 않는 표지 'legacy:{handle}'을 넣는다(handle은 옛 표에서 유일).
INSERT INTO "sns_connections" (id, creator_id, platform, external_account_id, handle, scopes,
  access_token_enc, refresh_token_enc, access_expires_at, refresh_expires_at,
  status, last_error_code, consented_at, created_at, updated_at)
SELECT gen_random_uuid(), ic.creator_id, 'INSTAGRAM', 'legacy:' || ic.handle, ic.handle, '{}',
  NULL, NULL, NULL, NULL, 'NEEDS_RECONNECT', 'LEGACY_MIGRATED', ic.created_at, now(), now()
FROM "instagram_connections" ic
WHERE ic.deleted_at IS NULL
ON CONFLICT DO NOTHING;
-- 거울 표의 옛 토큰은 쓰지 않는다.
UPDATE "instagram_connections" SET token_enc = NULL WHERE token_enc IS NOT NULL;

-- 2) 같은 게시물 재사용 금지를 인스타그램까지 넓힌다(2단계 Q2 (가)의 남은 절반). 아래 "넓히기 전 확인" 참고.
DROP INDEX IF EXISTS "collaborations_sns_post_key";
CREATE UNIQUE INDEX "collaborations_sns_post_key"
  ON "collaborations" ("platform", "post_key")
  WHERE "platform" IN ('INSTAGRAM', 'TIKTOK', 'THREADS') AND "post_key" IS NOT NULL AND "deleted_at" IS NULL;
```

- **넓히기 전 확인**: 개발 DB에 같은 인스타그램 `(platform, post_key)`를 쓴 협업이 둘 이상 있으면 2)가 실패한다. 계획 작업이 `cora_test`·개발 DB에서 중복을 세는 읽기 쿼리를 먼저 돌린다.
  - 중복이 있으면 2)는 빼고 서비스 검사만 넓힌다. 이것을 소유자에게 보고한다.
  - 서비스 검사(제출 때 409 "이미 다른 협업에 쓰인 게시물이에요.")는 어느 쪽이든 인스타그램에 적용한다.
- **전환 때 진행 중인 인스타그램 협업**: 옮긴 연결은 모두 `NEEDS_RECONNECT`다. 그래서 이미 조회수를 읽던 협업은 그날부터 "못 읽음"이 되고, 3일 뒤 캡처 요청으로 넘어간다. 서비스가 아직 출시 전이라 이런 협업은 개발·스테이징 시험 데이터뿐이다. 그래서 옛 길로 남기는 예외를 두지 않는다. [Ruling, 빌더 점검 4]
- 옮긴 행의 크리에이터에게 재연결 알림은 보내지 않는다. 앱 연결 화면이 `NEEDS_RECONNECT`를 "다시 연결" 상태로 보이는 것은 4단계 화면 일이다. 지금은 수락이 막혀 연결 화면으로 안내된다.
- 마이그레이션 SQL의 열 목록은 실제 `sns_connections` 정의(`\d`)에 맞춘다.

### 5.7 포트폴리오·팔로워용 실제 `InstagramPort` (마지막 작업, 시간이 모자라면 뺀다)

- `listPosts`: `/{user_id}/media?fields=id,media_type,caption,media_url,thumbnail_url,timestamp`, 최근 30건. `CAROUSEL_ALBUM`은 첫 장만(공통 모델 16장). `media_url`이 빠진 게시물(저작권 음원 영상, 2026-07-30 changelog)은 목록에서 뺀다.
- `fetchMedia`: `media_url`·`thumbnail_url`을 받는다.
  - **호스트 허용 목록**(`*.cdninstagram.com`, `*.fbcdn.net`)과 https만, 리다이렉트를 따르지 않는다.
  - 크기 상한 100MB, 응답 `content-type` 검사.
  - 블로그 RSS의 `safe-get.ts`·`public-address.ts`를 재사용할 수 있으면 쓴다.
- `fetchFollowers`: `/me?fields=followers_count`.
- 동영상 길이(`durationSec`)는 Instagram Login 필드에 없다. null로 두면 지금 규칙("모르는 값은 막지 않는다")대로 크기 검사만 한다.
- `beginConnect`·`completeConnect`는 포트에서 뺀다(연결은 `SnsConnectPort`로 옮겼다). 가짜와 계약 시험(`test/support/port-contracts/instagram.contract.ts`)을 함께 고친다.

## 6. 시험

| 층 | 범위 |
|---|---|
| 단위(손으로 쓴 `FakeHttpFetch`) | 인가 주소의 파라미터(scope 두 개, `state`, `force_reauth`). 토큰 교환 두 모양(`data[]`/평면). 짧은→긴 교환·갱신의 만료 시각. `/me` 개인 계정 거절. 미디어 페이지 넘김(`next`·`after`)과 10쪽 상한. shortcode 일치·불일치. 인사이트 정상·빈 `data`·`views` 없음. 오류 매핑(190·463 → 만료, 80002·4·17·613 → 한도와 재시도 초, 10 → 개인, 5xx → `ExternalServiceError`). **오류 메시지·로그에 토큰·code·시크릿·응답 본문이 없음**(토큰 문자열이 들어간 응답을 넣고 메시지에 그 문자열이 없는지 본다). 콜백 어댑터(정상 서명·변조·다른 시크릿). 라우터(틱톡·스레드 거절). env 검사(운영 real + 키 빠짐 거부, real + TIKTOK 켬 거부, 개발 기본값 INSTAGRAM). `LegacyViewCountAdapter`. 돌아오는 주소 컨트롤러(정상 302·거절·잘못된 값) |
| db(`yarn test:db`) | 저장소의 거울 동기화(upsert·revoke·탈퇴·콜백 해제가 두 표를 같은 트랜잭션에서 바꿈, 거울 handle 충돌 시 둘 다 롤백). 마이그레이션 뒤 옛 행 → `NEEDS_RECONNECT` 행. 넓힌 부분 유일 인덱스(인스타그램 중복 P2002) |
| e2e(`yarn test:e2e`, `SNS_PLATFORMS_ENABLED=INSTAGRAM,TIKTOK,THREADS`) | 인스타그램을 새 연결 API로 끝까지: 연결(state 다른 사용자·다른 플랫폼 400) → 수락 → 결제 → 제출(남의 게시물 409, 같은 게시물 두 협업 409) → 스냅샷 → 해제(진행 중 409). 콜백(`instagram` 열림, 가짜 서명) → `REVOKED`와 거울 삭제. 옛 연결 엔드포인트 사라짐. **기존 인스타그램 e2e의 주소를 `?views=N` → `reel/views-N/` 모양으로 옮긴다**(가짜 지표 어댑터의 시나리오 문법. 쓰는 곳 약 95곳, 대부분 `settlements`). 연결은 새 API 도우미 하나로 바꾼다 |
| 앱 | `flutter analyze`, `flutter test`(연결 ViewModel: begin → 외부 브라우저 열기 호출, 딥링크 → complete(code, state), 오류 딥링크 → 실패 문구, 가짜 경로 유지). 시뮬레이터 EA28D105에서 개발 빌드의 가짜 연결이 그대로 도는 것 |
| 실제(소유자 준비 뒤, 스테이징) | 테스터 계정으로 연결 → 릴스 링크 제출(소유 확인) → 스냅샷 작업 수동 실행 → `views` 저장 확인 → 사장님 조회 화면. 콜백은 인스타그램 설정에서 앱 제거 → `REVOKED` 확인(아래 [확인 필요] 2번) |

## 7. 작업 나누기(계획으로 옮긴다)

| # | 작업 | 기대는 것 | 크기 |
|---|---|---|---|
| T1 | `instagram-login.client` + 오류 매핑 + 연결·지표 어댑터 + 단위 시험 | 없음 | M |
| T2 | 콜백 어댑터 + 라우터 3개 + `LegacyViewCountAdapter` + env 키·검사 + DI 등록 + `.env.example` | T1 | S~M |
| T3 | 돌아오는 주소 컨트롤러(서버) | 없음(T1과 나란히) | S |
| T4 | 인스타그램을 새 길로: `CONNECT_PLATFORMS`·`VIA_LEGACY` 비우기·갱신 기준·거울 동기화 저장소·마이그레이션(`cora_test`만)·오퍼 수락 조건·옛 연결 엔드포인트 걷기·재사용 금지 확대·e2e 주소 옮기기 | T2 | L |
| T5 | 앱: 연결 저장소를 새 API로, 외부 브라우저 열기, `cora://sns-callback` 딥링크, Android 매니페스트, gen-api, 시험·시뮬레이터 | T3·T4(API 모양) | M |
| T6 | 포트폴리오·팔로워용 실제 `InstagramPort`(5.7) — 빠듯하면 뺀다 | T4 | M |
| T7 | **소유자 준비 확인** → 개발 DB 마이그레이션(소유자 답) → 스테이징 실제 연동 한 번 → 결과 기록 | 전부 + 8장 | — |

- T1·T3은 나란히 할 수 있다.
- T4가 가장 크고, 다른 세션과 겹칠 수 있는 e2e 파일을 고친다. 시작 전에 `git status`로 그 파일들이 다른 세션에서 고치는 중인지 확인한다.

## 8. 소유자가 준비할 것("소유자 준비 확인" 단계)

| 항목 | 메모 |
|---|---|
| Meta 앱(비즈니스 유형, 교수님 계정)에 Instagram 사용 사례 → "Instagram 로그인으로 API 설정" | 그 화면의 **Instagram 앱 ID·시크릿** → `INSTAGRAM_APP_ID`·`INSTAGRAM_APP_SECRET` |
| OAuth redirect URI 등록 | `{스테이징 https 주소}/sns/oauth/instagram/callback`(글자 그대로) |
| 해제·삭제 콜백 주소 등록 | `{API_PUBLIC_BASE_URL}/sns/callbacks/instagram/deauthorize`, `…/data-deletion` |
| 인스타그램 테스터 계정 | 공개 + 프로페셔널(비즈니스·크리에이터). 앱 역할 "Instagram Tester"로 초대하고, 인스타그램 웹 → 설정 → 앱 및 웹사이트 → 테스터 초대에서 수락. 릴스 하나 이상 게시 |
| 스테이징 환경 값 | `SNS_CONNECT_ADAPTER=real`, `PLATFORM_METRICS_ADAPTER=real`, `SNS_PLATFORMS_ENABLED=INSTAGRAM`, `SNS_TOKEN_KEY`(새로 생성, `PAYOUT_ACCOUNT_KEY`와 다른 값), `SNS_OAUTH_REDIRECT_BASE_URL`, `API_PUBLIC_BASE_URL`, `VIEW_COUNT_ADAPTER=real`. 5.7을 못 했으면 `ALLOW_FAKE_ADAPTERS`에 `INSTAGRAM_ADAPTER` |
| 개발 `api/.env` | `SNS_TOKEN_KEY` 한 줄(`openssl rand -base64 32`). 없으면 개발에서 인스타그램 연결 완료가 500 |
| 앱 관리 화면에서 `instagram_business_manage_insights`가 신청 목록에 뜨는지 | 확인 문서 2장 |
| **운영에서 심사 전에 `SNS_PLATFORMS_ENABLED`에 `INSTAGRAM`을 넣을지**(배포 때 정함, 코드는 둘 다 지원) | **추천: 넣는다.** 넣으면 테스터(시범 크리에이터)는 조회수 수당을 받고, 테스터가 아닌 사람은 인스타그램 동의 화면에서 막혀 조회수 수당 오퍼를 수락할 수 없다. 고정 현금 협업은 연결 없이 그대로 된다(5.2). 빼면 인스타그램 조회수 수당 오퍼를 아예 만들 수 없다(2단계 Ruling 3). 심사 전에는 어느 쪽이든 테스터가 아니면 조회수 수당을 못 받는다. [빌더 점검 3] |

## 9. 다음 경로(이번에 하지 않음) — Business Discovery

연결하지 않는 크리에이터를 위해, 회사 인스타그램 계정 하나로 공개 릴스 `view_count`를 읽는 길이다. 시작하려면 아래가 필요하다(확인 문서 1장).

- Meta 앱에 Facebook Login 사용 사례를 더하고, 회사 계정을 페이스북 페이지에 연결한다. 권한은 `instagram_basic`·`instagram_manage_insights`·`pages_read_engagement`.
- 개발 모드에서 한 번 호출해, Standard Access로 남의 계정이 읽히는지 확인한다.
- 아이디 주인 증명: Cora가 준 문구를 프로필 소개에 넣게 하고 `biography`로 확인하는 식이다.
- 한계를 정책으로 받아들일지 정한다: 릴스뿐, 광고 조회 포함, 조회수를 숨기면 필드 없음(→ 보류).

이 경로는 포트 뒤 새 어댑터(`PlatformMetricsPort` 구현)로 붙일 수 있게 둔다. 이번 설계가 막는 것은 없다.

## 10. 확인 필요(실제 키·테스터로 한 번 호출해 확정)

1. code→토큰, `/me` 응답이 `data[]`로 감싸지는지(두 모양 다 받게 만든다).
2. 해제·삭제 콜백 `signed_request`의 `user_id`가 `/me`의 `user_id`(우리가 `externalAccountId`로 저장)와 같은 값인지. 다르면 콜백이 연결을 못 찾고 200만 돌려준다. 스테이징에서 테스터가 앱을 제거해 보고, 다르면 저장할 id를 바꾼다.
3. 토큰 교환·갱신이 `Authorization` 헤더로 되는지(5.1).
4. Instagram Login에서 `/media`의 `shortcode` 필드가 오는지. 안 오면 `permalink` 경로에서 뽑는다(둘 다 구현한다).
5. 미디어 종류에 맞지 않는 지표가 섞이면 요청 전체가 실패하는지. 릴스·피드 묶음은 같은 목록이라 우선 하나로 둔다.
6. `instagram_business_manage_insights`의 Advanced Access 신청 가능 여부(소유자, 확인 문서 2장).

## 11. 빌더에게 맡기는 것

- 파일 안의 함수 나누기, 상수 이름, 페이지 크기·쪽 수 상한의 정확한 숫자.
- 라우터를 연결·지표·콜백마다 따로 둘지 하나로 묶을지.
- e2e 주소 옮기기의 방식(상수 함수 `reelUrl(views)` 등).
- 앱 딥링크를 받는 위치(전역 리스너 + 공급자, 또는 연결 화면에서 구독). 조건이 셋 있다:
  - 로그인 콜백과 섞이지 않을 것
  - 앱이 꺼져 있다가 링크로 켜지는 경우(초기 링크)도 받을 것
  - 로그인하지 않은 상태로 받은 링크는 버릴 것
