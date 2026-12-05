# SNS 성과 트래킹 2단계 설계 — 연결 관리(연결·해제·갱신·콜백·게이트·새 형식)

- 작성일: 2026-12-05
- 상태: **확정(2026-12-05).** 1장 Q1~Q6은 모두 추천안 (가)로 정했다 — **소유자 1분 무응답 기본 승인(12/5)**, 조율 세션이 전함. 소유자가 나중에 다르게 답하면 해당 Q와 Ruling만 고친다.
- 상위 문서: `2026-11-23-sns-metrics-tracking-design.md`(이하 "상위 설계", 9장 2단계 줄과 5.4·5.7), `2026-11-23-sns-metrics-tracking-step1-design.md`(이하 "1단계 설계", Ruling 1·4·5와 11장 E3~E6). 1단계 최종 검토가 넘긴 목록은 `.superpowers/sdd/2026-11-23-sns-metrics-tracking/final-review-step1.md`의 "2단계로 넘길 것". 공통 모델(`2026-11-11-collaboration-common-model.md`)이 우선한다.
- 범위: **서버만.** 앱 화면(4단계), 실제 어댑터(3단계), 네이버 캡처(5단계)는 하지 않는다. 외부 연동은 지금처럼 가짜(`FakeSnsConnectAdapter`·`FakePlatformMetricsAdapter`)이고, 해제·삭제 콜백의 서명 검증도 포트 뒤에 두고 가짜로 시작한다.
- API 조사(2026-12-03): `docs/integrations/sns-metrics-apis.md`(인스타그램 Instagram Login·네이버). 2단계에 닿는 것은 10장에 모았다.
- 코드 위치(1단계 뒤 도메인 묶기 반영): 모듈 `api/src/matching/sns-metrics/`, 포트·가짜 `api/src/core/integrations/platform-metrics/`, 제출·정산 `api/src/money/settlements/`, 오퍼 `api/src/collab/offers/`, 보상 `api/src/accounts/stores/reward-terms.ts`.

표기: **[Ruling]** 이 설계가 정함(조율 세션·소유자가 달리 정하면 그 줄만 고친다) · **[Q]** 소유자 답을 기다림(1장) · **[확인 필요]** 3단계에서 실제 문서·계정으로 확인

---

## 0. 결론 먼저

1. 2단계가 끝나면 **틱톡·스레드가 서버에서 처음부터 끝까지 돈다**: 사장님이 형식 `TIKTOK_VIDEO`·`THREADS_POST`로 오퍼를 보내고 → 크리에이터가 계정을 연결해 수락하고 → 틱톡·스레드 링크를 제출하면 연결 계정으로 소유를 확인하고 → 하루 1회 지표를 읽어 정산한다. 토큰은 만료 전에 갱신하고, 갱신이 안 되면 `NEEDS_RECONNECT`로 바꿔 읽기를 멈추고(기존 3일 캡처 규칙), 플랫폼에서 연결을 끊거나 데이터 삭제를 요청하면 토큰을 지우고 `REVOKED`로 둔다. 모두 가짜 어댑터로 시험한다.
2. **인스타그램은 2단계에서도 옛 길 그대로다**(`/instagram/*` 엔드포인트, `instagram_connections`, `VIA_LEGACY_VIEW_COUNT`). 새 연결 API는 틱톡·스레드만 받는다. 인스타그램을 `sns_connections`로 옮기는 것은 3단계(1단계 설계 Ruling 2).
3. **`SNS_PLATFORMS_ENABLED`에 없는 플랫폼은 연결·조회수 수당이 막힌다**(상위 설계 5.7). 개발 기본값은 빈 목록이라, 개발·e2e에서 틱톡·스레드를 쓰려면 값을 적어야 한다.
4. **공개 API가 바뀐다**(1단계와 다름): `ContentFormat`에 값 2개, 연결 API 4개, 오퍼 응답에 필드 1개, 오류 코드 `UNAVAILABLE`(503). 모두 더하기만이고, `gen-api` 뒤 앱의 `flutter analyze`·`flutter test`로 깨지지 않음을 확인한다. 앱 화면은 바꾸지 않는다.
5. **마이그레이션 1개**(개발 DB 적용은 조율 세션): `content_format`에 값 2개 추가, `sns_connections`의 계정 유일 인덱스를 "해제·삭제되지 않은 행만"으로 바꾸기, `collaborations`에 게시물 재사용 금지 부분 유일 인덱스.

---

## 1. 소유자가 정할 것 (조율 세션에 한 번에 보낸다)

**결정: Q1~Q6 모두 (가) — 소유자 1분 무응답 기본 승인(12/5).** 아래 "추천" 칸이 그대로 결정이다. 조율 세션에 함께 알린 판단(인스타그램은 옛 길 그대로, 일시 오류 503 `UNAVAILABLE`, 토큰 갱신은 조건부 저장, 새 문구는 서버 메시지로만)도 같은 승인으로 그대로 간다. 최종 보고서의 소유자 확인 목록에 넣는다.

| # | 무엇 | 선택지 | 추천 |
|---|---|---|---|
| Q1 (D3) | 틱톡·스레드를 오퍼 "형식"에 넣을지 | (가) `ContentFormat`에 `TIKTOK_VIDEO`·`THREADS_POST`를 지금 더함(공개 API 더하기, 앱은 4단계에서 고르기 화면을 만든다) (나) 형식은 4단계로 미루고 2단계는 연결·해제·갱신만 | **(가).** 상위 설계 Ruling 6의 이름 그대로. 형식이 없으면 연결이 있어도 링크 제출·정산 경로를 e2e로 끝까지 시험할 수 없다. 앱의 형식 변환은 모르는 값을 기본값으로 받는 `switch`라 컴파일이 깨지지 않는다(분석·시험으로 확인) |
| Q2 (E4) | 같은 게시물을 다른 협업에 다시 내는 것을 막는 범위 | (가) 틱톡·스레드만 지금 막고, 인스타그램은 3단계(e2e 주소를 `reel/views-N/`로 옮길 때)에 넓힘 (나) 인스타그램까지 지금 막음 | **(가).** 인스타그램 e2e가 같은 주소 상수(`REELS_URL`)를 5개 파일에서 86번 쓴다. (나)는 다른 세션과 겹치는 e2e를 대량으로 고쳐야 하고, 개발 DB에 이미 같은 인스타그램 게시물을 쓴 협업이 있으면 DB 유일 인덱스를 못 걸어 서비스 검사만 남는다. (가)는 기존 행이 없어 DB 인덱스로 동시 제출까지 막는다. 문구는 "이미 다른 협업에 쓰인 게시물이에요."(1단계 설계 E4 추천, 새 문구) |
| Q3 | 틱톡·스레드 오퍼를 수락할 때 연결이 필요한 경우 | (가) 플랫폼이 켜져 있으면 그 형식의 모든 오퍼(제출 때 연결 계정으로 소유를 확인하므로) (나) 인스타그램처럼 조회수 수당이 있을 때만 | **(가).** (나)면 고정 현금만 받는 크리에이터가 돈이 묶인 뒤 제출에서 막힌다(연결 없이는 소유 확인이 늘 실패). 인스타그램은 지금 규칙 그대로 둔다 |
| Q4 | 한 번 연결됐다 해제·삭제된 계정을 다른 크리에이터가 연결할 수 있나 | (가) 있다: `(platform, external_account_id)` 유일을 "해제·삭제되지 않은 행만"으로 바꿈 (나) 없다: 지금 인덱스 그대로(해제된 행도 셈) | **(가).** 계정을 팔거나 넘긴 경우, 크리에이터가 Cora 계정을 새로 만든 경우 영원히 막힌다. 같은 순간에 두 사람이 연결 중인 것은 부분 인덱스가 계속 막는다 |
| Q5 | 갱신이 실패해 `NEEDS_RECONNECT`가 될 때 크리에이터에게 푸시를 보낼지 | (가) 4단계로 미룸(상태는 연결 목록 API로 보이고, 읽기는 3일 캡처 규칙을 탄다) (나) 지금 보냄: "연결이 풀렸어요. 다시 연결해 주세요." | **(가).** 상위 설계 5.4가 이 문구를 "캔버스 후"라 했고, 누르면 열 연결 화면이 4단계에 생긴다. 알림 종류를 지금 만들면 앱 알림 목록에 낯선 종류가 먼저 보인다 |
| Q6 (D8) | 플랫폼이 데이터 삭제를 요청할 때 남길 것 | (가) 토큰·권한 목록을 지우고 연결 행을 `REVOKED` + 삭제 표시, 협업의 `post_key`와 스냅샷 조회수 숫자는 정산 증빙으로 남김 (나) 연결 행의 handle까지 지움 | **(가)**, 법무 확인 전 가정(상위 설계 D8). handle은 이미 지난 정산의 사장님 화면이 쓰지 않으므로 (나)로 바꿔도 비용이 작다 — 법무 답이 오면 한 줄 바꾼다 |

---

## 2. 결정(Ruling)

| # | 결정 | 이유 | 틀렸을 때의 비용 |
|---|---|---|---|
| 1 | **새 연결 API는 `TIKTOK`·`THREADS`만 받는다.** 인스타그램은 `/instagram/*`와 `instagram_connections` 그대로(1단계 Ruling 2) | 인스타그램 연결 화면·e2e·다른 세션 코드가 옛 표를 쓴다 | 3단계에서 인스타그램을 옮길 때 경로 파라미터 값 하나를 더한다 |
| 2 | **"새 길 플랫폼"은 `viaSnsMetrics`가 참인 플랫폼(지금 틱톡·스레드)이고, 게이트는 그중 `SNS_PLATFORMS_ENABLED`에 적힌 것만 연다.** 판정 함수 `isSnsPlatformOpen(platform, enabled)` 하나를 연결·수락·보상·제출·읽기가 같이 쓴다. 인스타그램은 게이트를 보지 않는다(옛 길이라 막으면 지금 동작이 바뀐다). `NAVER_BLOG`·`YOUTUBE`·`TISTORY`는 이름이 목록에 있어도 열리지 않는다(`canReadByApi`) | 최종 검토 Minor 1. 한 함수로 모아야 연결은 되는데 수당은 막히는 식의 어긋남이 없다 | 인스타그램을 게이트로 끄는 것은 3단계에서 인스타그램이 새 길로 올 때 저절로 된다 |
| 3 | **게이트가 닫힌 플랫폼:** 연결 시작·완료는 409 "아직 연결할 수 없는 플랫폼이에요."(새 문구), 그 형식에 조회수 수당이 있는 오퍼·판본은 400 "아직 조회수 수당을 쓸 수 없는 형식이에요."(새 문구), 제출은 소유 확인 없이 받는다(쇼츠와 같다), 정산 읽기는 "연결 없음"(`NO_CONNECTION` → 그날 null → 3일 캡처 규칙). 해제(`DELETE`)는 닫혀 있어도 된다 | 상위 설계 5.7 "막고 캡처 경로로만". 해제는 사용자가 데이터를 거둘 권리라 막지 않는다 | 고정 현금 오퍼의 틱톡 게시물을 소유 확인 없이 받는다 — 사장님 납품 확인이 남은 방어선 |
| 4 | **형식 → 플랫폼:** `TIKTOK_VIDEO`→`TIKTOK`, `THREADS_POST`→`THREADS`(순수 함수 `platformOfFormat`). 링크 형식 판정(`isAcceptedLink`)은 새 두 형식에 한해 **`parseSnsPostUrl`이 기준**: 해석되고 플랫폼이 형식과 같아야 받는다(상위 설계 11장 5번). 옛 네 형식은 지금 규칙 그대로(3단계 정리) | 새 형식에는 옛 규칙이 없어 처음부터 하나로 간다. 틱톡 단축 링크(`vm.tiktok.com`)는 parse가 받지 않으므로 거절된다(상위 설계 Ruling 6) | — |
| 5 | **새 형식의 나머지 자리:** 제작 초안 조각 `TIKTOK_VIDEO`→`VIDEO`, `THREADS_POST`→`BLOG`(글+사진 조각; 스레드 글은 글이 먼저다). 알림 문구의 형식 이름 "틱톡 영상"·"스레드 글"(상위 설계 5.8의 말). 보상 범위는 지금과 같은 범위(상위 설계 D4 초기값). 가게 평소 조회수 비교(`usualViews`)는 인스타그램 평균만 있으므로 틱톡·스레드 협업은 비교하지 않는다(null — 화면은 지금도 null이면 비교 상자를 숨김) | 최종 검토 Minor 8: 다른 플랫폼 값끼리 비교하지 않는다 | 스레드 초안을 `BLOG` 조각으로 받는 것이 어색하면 4단계에서 조각 종류를 더한다 |
| 6 | **수락 조건:** `needsInstagram`(API 필드)은 지금 뜻 그대로(인스타그램 형식만) 두고, 응답에 **`requiredConnection: 'INSTAGRAM' \| 'TIKTOK' \| 'THREADS' \| null`**(더하기)을 둔다. 서버의 수락·판본 막기는 `requiredConnection`이 있으면 409. 막는 문구: 인스타그램은 지금 문구, 틱톡·스레드는 "{틱톡/스레드} 계정을 연결하면 수락할 수 있어요."(새 문구, 상위 설계 5.8 "플랫폼별로"). 언제 필요한지는 Q3(가): 인스타그램은 지금 규칙(조회수 수당이 있을 때), 틱톡·스레드는 플랫폼이 켜져 있으면 그 형식의 모든 오퍼 | 필드 이름을 바꾸면 앱이 깨진다. 4단계가 `requiredConnection`으로 옮긴다 | 같은 뜻의 필드가 둘 — 4단계 뒤 `needsInstagram`을 걷어 낸다 |
| 7 | **같은 게시물 재사용 금지**(범위 Q2): 제출 때 서비스가 `(platform, post_key)`로 다른 협업을 찾아 409 "이미 다른 협업에 쓰인 게시물이에요."(새 문구). 동시 제출은 부분 유일 인덱스 `collaborations(platform, post_key) WHERE platform IN ('TIKTOK','THREADS') AND post_key IS NOT NULL AND deleted_at IS NULL`이 막고, 위반(P2002)도 같은 409로 바꾼다. 제출 취소(`undoSubmission`)는 두 열을 null로 되돌리므로 그 게시물을 다시 낼 수 있다. 끝나거나 취소된 협업에 쓴 게시물도 센다 | 1단계 Ruling 5를 닫는다. 한 게시물로 두 가게에서 조회수 수당을 받지 못하게 | 협업이 환불된 뒤 같은 게시물로 다른 협업에 내려는 정당한 경우가 막힌다 — 생기면 운영자가 행을 정리 |
| 8 | **옛 행(`platform` null)은 새 길로 가지 않는다.** `postRefOf`가 `platform`이 null인 행의 주소를 해석해 틱톡·스레드가 나와도 새 길이 아니라 옛 길로 둔다(돌려주는 값에 표시) | 최종 검토 Minor 7. 새 형식의 행은 제출 때 언제나 `platform`이 채워지므로 null 행은 옛 규칙으로 들어온 것뿐이다 | — |
| 9 | **`verifyOwned` 오류의 제출 API 매핑:** `no-connection` → 409 "{틱톡/스레드} 계정을 먼저 연결해 주세요."(새 문구), `not-owned` → 409 "내 계정의 게시물만 제출할 수 있어요."(지금 문구), `SnsReadFailedError`(속도 제한·알 수 없는 오류·토큰을 못 엶) → **503** "지금은 게시물을 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요."(새 문구). 오류 코드 `UNAVAILABLE`(503)을 `ErrorCode`에 더하고 앱의 `ApiError` 상수에도 이름만 더한다. `verifyOwned`의 로그는 모든 실패 가지에서 종류만 한 줄(최종 검토 Minor 5) | 1단계 T5 Minor 4. 일시 오류를 "내 게시물 아님"으로 보이면 크리에이터가 엉뚱한 것을 고친다 | — |
| 10 | **OAuth 흐름(엔드포인트):** 시작에서 `createOAuthState({creatorId, platform})`·틱톡이면 `pkceChallengeFor(state)`를 포트에 넘긴다. 완료 요청은 `{ code, state }`를 받고 `verifyOAuthState` → `payload.c === 로그인 사용자` → `payload.p === 경로 플랫폼` 순서로 본다(하나라도 틀리면 400 "연결을 다시 시작해 주세요." — 1단계 설계 5장 문구). 틱톡이면 `pkceVerifierFor(state)`를 `completeConnect`에 넘긴다. **nonce 일회용 기록은 하지 않는다**(1단계 Ruling 6: 사용자·플랫폼 묶음과 플랫폼 `code`의 일회성이 막는다) | 1단계 설계 5장, 최종 검토 Minor 6(사용자·플랫폼 비교 시험을 반드시 둔다) | 같은 state를 10분 안에 다시 쓸 수 있다(위험 낮음) |
| 11 | **연결 저장:** handle은 앞 `@`를 떼고 소문자. 같은 크리에이터가 **다른 계정**으로 바꾸거나 해제하는 것은 그 플랫폼의 조회수 수당 협업이 진행 중이면 409(인스타그램과 같은 조건·문구 모양: "조회수당 지급이 진행 중이라 지금은 다른 계정으로 바꿀 수 없어요." / "…지금은 연동을 해제할 수 없어요."). 다른 크리에이터의 활성 연결 계정이면 409 "이미 다른 크리에이터가 연결한 계정이에요."(인스타그램 문구에서 플랫폼 이름을 뺀 새 문구). `SNS_TOKEN_KEY`가 없으면 연결 완료가 500(설정 오류, error 로그) | 인스타그램 연결(`instagram.service.ts`)과 같은 규칙 | — |
| 12 | **해제(`DELETE`):** 포트 `revoke`를 먼저 부르되 실패해도(오류 종류만 로그) 우리 쪽 정리는 한다. 토큰 두 개·만료 시각을 null, `status = REVOKED`, `lastErrorCode = 'USER_DISCONNECTED'`. 행은 지우지 않는다(다시 연결하면 같은 행이 살아난다 — 1단계 `upsert`) | 사용자가 끊었는데 플랫폼 오류로 토큰이 남으면 안 된다 | 플랫폼 쪽 연결 목록에 Cora가 남을 수 있다(사용자가 플랫폼에서 직접 끊을 수 있음) |
| 13 | **토큰 갱신은 잠금 대신 조건부 저장.** `ensureFresh(connection)`: 남은 시간이 기준(틱톡 access 2시간, 인스타그램·스레드 7일)보다 짧으면 `SnsConnectPort.refresh`를 부르고, 저장은 `UPDATE … WHERE id = ? AND refresh_token_enc IS NOT DISTINCT FROM <읽은 값> AND access_token_enc IS NOT DISTINCT FROM <읽은 값>`(1행이면 성공). 0행이면 다른 작업이 먼저 갱신한 것이라 다시 읽어 그 토큰을 쓴다. **갱신이 `SnsTokenExpiredError`로 실패하면 다시 읽어 토큰이 바뀌었는지 보고**(틱톡은 옛 refresh token이 즉시 무효라 경쟁에서 진 쪽이 만료 오류를 받는다), 그대로면 `NEEDS_RECONNECT` + `lastErrorCode = 'TOKEN_EXPIRED'`. 속도 제한·그 밖 오류는 상태를 바꾸지 않고 `lastErrorCode`만 남긴다 | 상위 설계 5.4는 "행 잠금 아래에서"라 했으나 플랫폼 호출을 DB 트랜잭션 안에 두면 트랜잭션 시간 제한(Prisma 기본 5초)과 연결 풀을 잡는다. 조건부 저장으로도 "새 토큰을 저장하기 전에 옛 것을 버리지 않음"이 지켜진다 | 갱신에 성공한 직후 프로세스가 죽으면 새 토큰을 잃고 다음 날 `NEEDS_RECONNECT`가 된다(잠금으로도 못 막는다) |
| 14 | **갱신 시점:** (1) 매일 1회 작업 `sns-token-refresh`(한국 시간 04:00, 기존 `repeatDaily`)가 `ACTIVE`이면서 기준 안에 만료되는 연결을 갱신한다. 한 연결의 실패가 나머지를 막지 않는다. (2) 읽기(`readViews`)·소유 확인(`verifyOwned`)이 쓰기 직전에 `ensureFresh`를 부른다 — 틱톡 access는 24시간이라 하루 1회 작업만으로는 스냅샷 때 만료돼 있을 수 있다. (3) 읽기 중 플랫폼이 `SnsTokenExpiredError`를 주면 한 번 갱신해 다시 읽고, 그래도 만료면 `NEEDS_RECONNECT` | 상위 설계 Ruling 9 | — |
| 15 | **읽기 기록:** 정상 읽기 뒤 `lastReadAt = now`, `lastErrorCode = null`(저장소 `markRead` 확장). 못 읽은 날은 `lastErrorCode`에 종류만(`NOT_OWNED`·`NO_VALUE`·`RATE_LIMITED` 등). 기록 실패는 삼킨다(정산을 막지 않는다, warn 로그) | 1단계 13장 "하지 않은 것" | — |
| 16 | **해제·삭제 콜백은 포트 뒤.** `SnsCallbackPort.verify(platform, request) → { kind: 'DEAUTHORIZE' \| 'DATA_DELETION', externalAccountId } \| null`. 가짜는 시험이 만든 서명(아래 6장)만 받는다. Meta `signed_request`(`base64url(sig).base64url(payload)`, 앱 시크릿 HMAC-SHA256, payload `user_id`)는 문서로 확인된 형식이라 **순수 함수 `parseMetaSignedRequest(raw, secret, now)`를 지금 만들고 시험한다**(3단계 실제 어댑터가 쓴다). 틱톡의 해제 통지 형식은 조사에 없다 **[확인 필요]** — 포트 자리만 두고 실제는 3단계 | 서명 검증을 가짜로만 두면 가장 위험한 부분이 3단계까지 시험되지 않는다 | — |
| 17 | **콜백 처리:** 해당 `(platform, external_account_id)`의 해제되지 않은 연결을 찾아 토큰 null + `REVOKED`(+ 삭제 요청이면 삭제 표시, Q6). 연결이 없어도 200(이미 해제됐을 수 있고, 계정 유무를 알려 주지 않는다). 삭제 요청은 `sns_data_deletion_requests`에 행을 만들고(`confirmation_code` = 임의 32자, 처리를 같은 요청에서 끝내므로 `completed_at = now`) `{ url, confirmation_code }`를 돌려준다. `url`은 `GET /sns/data-deletion/{code}`(로그인 없음, `{ status: 'COMPLETED' \| 'PENDING' }`). 콜백 경로는 로그인 없음 + 서명 필수 + 앱 API 문서 제외(`@ApiExcludeController`, 결제 웹훅과 같은 방식) | 상위 설계 5.4 | 상태 조회 주소가 JSON이라 사람이 열면 투박하다(출시 준비에서 화면이 필요하면 바꾼다) |
| 18 | **`findByAccount`는 토큰 없는 열만 고른다**(id·creatorId·status). 콜백·연결 완료가 쓴다 | 최종 검토 T3 Minor 2 | — |
| 19 | **`SNS_TOKEN_KEY`와 `PAYOUT_ACCOUNT_KEY`가 같으면 운영에서 시작을 거부한다**(개발은 경고 없이 허용) | 1단계 질문 1. 키 분리의 뜻을 지키는 한 줄 | — |
| 20 | **모듈 경계:** `sns-metrics/index.ts` barrel을 두고 `settlements`·`offers`는 그 파일로만 가져온다(최종 검토 Minor 3) | CLAUDE.md "다른 모듈의 내부 파일을 import하지 않는다" | — |

---

## 3. 데이터 모델 (마이그레이션 1개 — 조율 세션이 개발 DB에 적용)

마이그레이션 이름(예): `20261205090000_sns_connection_management`. 규칙: 직접 SQL에 `public.` 없음, `migrate reset` 금지, Prisma 밖 부분 인덱스(applications·offers의 것)를 DROP하는 줄이 생기면 지운다.

```sql
-- 1) 형식 두 개(Q1). 값 추가만이라 옛 행은 그대로다. 같은 마이그레이션 안에서 새 값을 쓰지 않는다.
ALTER TYPE "content_format" ADD VALUE IF NOT EXISTS 'TIKTOK_VIDEO';
ALTER TYPE "content_format" ADD VALUE IF NOT EXISTS 'THREADS_POST';

-- 2) 계정 유일을 해제·삭제되지 않은 행으로 좁힌다(Q4). Prisma 스키마의 @@unique는 지우고, 부분 인덱스는 Prisma 밖에 둔다.
DROP INDEX IF EXISTS "sns_connections_platform_external_account_id_key";
CREATE UNIQUE INDEX "sns_connections_live_account_key"
  ON "sns_connections" ("platform", "external_account_id")
  WHERE "status" <> 'REVOKED' AND "deleted_at" IS NULL;

-- 3) 같은 게시물 재사용 금지(Q2 (가)). 틱톡·스레드에 기존 행이 없어 위반 없이 만들어진다.
CREATE UNIQUE INDEX "collaborations_sns_post_key"
  ON "collaborations" ("platform", "post_key")
  WHERE "platform" IN ('TIKTOK', 'THREADS') AND "post_key" IS NOT NULL AND "deleted_at" IS NULL;
```

- 실제 인덱스 이름은 계획 작업이 `\d`로 확인한 뒤 적는다(1단계 마이그레이션 SQL에 있는 이름을 쓴다).
- `sns_connections`의 `(creator_id, platform)` 유일은 그대로(크리에이터·플랫폼마다 한 행, `upsert`가 쓴다).
- 부분 인덱스 두 개는 Prisma 스키마 밖이라, 다음 `migrate dev`가 DROP 줄을 만들면 지운다는 주석을 `schema.prisma`의 해당 모델 위에 적는다(applications·offers와 같은 방식).
- `ALTER TYPE … ADD VALUE`는 Postgres 12 이상에서 트랜잭션 안에서 돌 수 있다(새 값을 같은 트랜잭션에서 쓰지 않으면). 개발 DB 버전은 계획 작업이 `SHOW server_version`으로 확인한다.
- **공유 Prisma 클라이언트 주의(1단계 사고):** `prisma generate`는 조율 세션에 먼저 알리고, 다른 세션이 `cora_test`에서 e2e를 돌리는 동안 하지 않는다. 이번 변경은 enum 값 추가와 인덱스뿐이라 옛 스키마의 DB에서도 새 클라이언트가 기존 쿼리를 깨지 않지만, 규칙은 그대로 지킨다.

---

## 4. 서버 구조

```
matching/sns-metrics/
  index.ts                         // barrel(Ruling 20): SnsMetricsModule, SnsMetricsService, SnsConnectionsService(외부가 쓰는 것만), 순수 함수들
  sns-connections.repository.ts    // + listMine, findLiveByAccount(토큰 없음), revokeTokens, saveRefreshed(조건부), findDueForRefresh, recordRead, recordError
  sns-connections.service.ts       // 새: begin/complete/listMine/disconnect, ensureFresh, refreshDue(작업), handleCallback, deletionStatus
  sns-connections.controller.ts    // 새: 로그인 사용자 API 4개
  sns-callbacks.controller.ts      // 새: 로그인 없는 콜백 2개 + 삭제 상태 조회(앱 API 문서 제외)
  sns-platform-gate.ts             // 새: isSnsPlatformOpen(platform, enabled) 순수 함수 + 게이트 제공자(ConfigService에서 목록을 읽음)
  meta-signed-request.ts           // 새: parseMetaSignedRequest 순수 함수
  sns-metrics.service.ts           // 고침: 읽기·소유 확인 전에 ensureFresh, 읽기 기록, 만료 시 한 번 갱신
  dto/                              // 새: 응답·요청 모델
core/integrations/platform-metrics/
  sns-callback.port.ts, fake-sns-callback.adapter.ts   // 새(Ruling 16). integrations.module에 SNS_CONNECT_ADAPTER 값으로 등록
```

- `SnsConnectionsService`는 `SnsMetricsService`와 같은 모듈에 둔다(같은 저장소·같은 상자). 순환을 피하려고 `SnsMetricsService`가 `SnsConnectionsService.ensureFresh`를 부르고 반대는 없다.
- 조회수 수당 진행 중 검사(Ruling 11)는 협업 저장소가 필요하다. 인스타그램 서비스처럼 `CollaborationsRepository`를 직접 쓰지 않고, `settlements`나 `collaborations` 쪽에 읽기 함수(`hasPerViewInProgress(creatorId, platform)`)를 하나 열어 그 공개 지점으로 가져온다 — **[계획에서 확정]** 지금 `collaborations` 모듈이 이런 조회를 export하는지 보고 정한다(순환이 생기면 `sns-metrics`가 쓰는 읽기 포트를 두고 `collaborations`가 구현).
- 게이트 목록은 `ConfigService.get('SNS_PLATFORMS_ENABLED')`(이미 `string[]`로 검증됨)에서 읽는다. 시험은 모듈 생성 전 값으로 바꾼다.

---

## 5. 공개 API (더하기만)

| 메서드·경로 | 요청 | 응답 | 오류 |
|---|---|---|---|
| `GET /sns/connections` | — | `SnsConnectionModel[]` = `{ platform: 'TIKTOK'\|'THREADS', handle, status: 'ACTIVE'\|'NEEDS_RECONNECT', connectedAt }` (해제된 행은 빼고, 토큰·만료·오류 코드는 싣지 않는다) | 크리에이터가 아니면 403 |
| `POST /sns/connections/{platform}/connect` | — | `{ connectUrl }` | 403, 게이트 닫힘 409, 알 수 없는 플랫폼 404 |
| `POST /sns/connections/{platform}/connect/complete` | `{ code, state }` | `SnsConnectionModel` | state 400, 게이트 409, 계정 주인 다름 409, 진행 중 교체 409 |
| `DELETE /sns/connections/{platform}` | — | 204 | 진행 중 409, 연결 없음 404 |
| `POST /sns/callbacks/{platform}/deauthorize` | 플랫폼 형식(Meta는 form `signed_request`) | 200 | 서명 틀림 401 |
| `POST /sns/callbacks/{platform}/data-deletion` | 같음 | `{ url, confirmation_code }` | 401 |
| `GET /sns/data-deletion/{code}` | — | `{ status }` | 없으면 404 |

- `{platform}`은 소문자 `tiktok`·`threads`. **콜백도 2단계에서는 `instagram`을 받지 않는다(404)** — 인스타그램 토큰은 아직 `instagram_connections`에 있어, 받으면 지우지 않은 데이터를 `COMPLETED`라 답하게 된다(11장 B4). 3단계에서 인스타그램을 옮길 때 연다.
- operationId: `listSnsConnections`, `beginSnsConnect`, `completeSnsConnect`, `disconnectSns`. 콜백 3개는 문서에서 뺀다.
- 오퍼 응답 3곳(`ReceivedOfferModel`, `ProposalDetailModel`, 판본 목록 중 `needsInstagram`이 있는 곳)에 `requiredConnection`(nullable enum `SnsConnectPlatform`).
- `ContentFormat` enum에 값 2개. 앱은 `gen-api` 뒤 생성 클라이언트에 값이 생기고, 앱 자체 enum(`offer_terms.dart`)은 바꾸지 않는다(4단계). 앱의 변환 `switch`가 모르는 값을 기본 가지로 받는지 계획 작업이 `flutter analyze`로 확인하고, 깨지는 곳만 기본 가지를 더한다(화면 문구는 건드리지 않는다).
- 오류 코드 `UNAVAILABLE` → 503. `app/lib/core/network/api_error.dart`에 상수 이름 하나를 더한다(분기 없음).

---

## 6. 시험

| 종류 | 무엇 | DB |
|---|---|---|
| 단위(순수) | `isSnsPlatformOpen`(켜짐·꺼짐·인스타그램 무관·블로그 이름 무시), `platformOfFormat`, 새 형식의 `isAcceptedLink`(틱톡 정식·단축 거절·플랫폼 불일치), 보상 막기, `requiredConnection`, `postRefOf` null 행, `parseMetaSignedRequest`(정상·서명 변조·payload 변조·알고리즘 다름·잘린 값·4096자 초과), 갱신 기준 시각 | 없음 |
| 서비스(가짜 저장소·가짜 포트) | 연결 시작(state·PKCE는 틱톡만), 완료(사용자 다름·플랫폼 다름·만료 state 400, 계정 주인 다름, 진행 중 교체, handle 정리, 토큰은 봉해서 저장), 해제(revoke 실패해도 토큰 null), `ensureFresh`(기준 밖이면 안 부름, 성공 저장, 조건부 저장 0행 → 다시 읽기, 만료 오류 + 경쟁 → 새 토큰 사용, 만료 오류 + 그대로 → `NEEDS_RECONNECT`, 속도 제한 → 상태 유지), 읽기 기록, 콜백(없는 계정 200, 삭제 요청 행), 토큰이 반환값·로그·오류에 안 실림 | 없음 |
| DB(`yarn test:db`) | 부분 유일 인덱스 두 개(해제된 행은 다른 크리에이터가 다시 연결 가능, 활성 행끼리 충돌, 틱톡 게시물 중복 협업 P2002, 인스타그램은 중복 허용), 조건부 저장 0행·1행, `content_format` 새 값 저장 | **필요** |
| e2e(`yarn test:e2e`, `SNS_PLATFORMS_ENABLED=TIKTOK,THREADS`) | 연결 API 4개 흐름, 콜백(가짜 서명) → `REVOKED`와 토큰 null, 삭제 상태 조회, 게이트 닫힘(목록을 비운 앱으로 409), **틱톡 형식 끝까지**: 오퍼(조회수 수당) → 연결 없으면 수락 409 → 연결 → 수락 → 결제(기존 가짜) → 제출(남의 게시물 409, 같은 게시물 두 협업 409, 일시 오류 503) → 스냅샷 작업이 가짜 지표로 `views`·`metrics` 저장 → 갱신 작업이 `NEEDS_RECONNECT`로 바꾸면 다음 날 null. 기존 인스타그램 e2e는 한 줄도 바꾸지 않는다 | **필요** |
| 앱 | `gen-api` 뒤 `flutter analyze`, `flutter test` | 없음 |

가짜 콜백 서명: `FakeSnsCallbackAdapter`는 본문 JSON `{ "kind", "externalAccountId" }`와 헤더 `x-fake-sns-signature: fake-signed`가 있을 때만 받는다(시험용 고정 값이고 운영에서는 가짜가 시작을 거부한다).

---

## 7. 작업 분할 (계획에 옮긴다)

| 작업 | 내용 | DB | 겹칠 수 있는 파일 |
|---|---|---|---|
| T1 | 순수 규칙: 게이트 함수, `platformOfFormat`, 새 형식 링크 판정, `requiredConnection` 판정, `postRefOf` 옛 행, `parseMetaSignedRequest`, `ErrorCode UNAVAILABLE`, 같은 키 거부(Ruling 19), barrel | 없음(단, 새 형식 값이 Prisma 타입에 필요하므로 T2 뒤) | `config/env.ts`, `app-error.ts` |
| T2 | `schema.prisma` + 마이그레이션 SQL + `prisma generate`(조율 세션에 알림) + tsc가 잡는 형식 `switch`(`pieceKindFor`, 알림 형식 이름) + db-spec. 개발 DB 적용은 검토 통과 뒤 조율 세션 | **있음** | `schema.prisma`, `production-rules.ts`, `notification-catalog.ts` |
| T3 | 저장소 확장 + `SnsConnectionsService`(연결·해제·갱신·콜백 처리) + `SnsCallbackPort`·가짜 + 서비스 시험 | 없음(가짜 저장소) | `integrations.module.ts` |
| T4 | 컨트롤러 2개·DTO + 갱신 작업 등록(`sns-token-refresh`) + `SnsMetricsService` 읽기 고침(ensureFresh·기록·만료 시 갱신) + e2e(연결·콜백·갱신) + `gen-api` | **있음** | `job-names.ts`, `openapi.json` |
| T5 | 정산·오퍼 연결: 보상 막기, 수락·판본 `requiredConnection`, 제출 매핑(409/503)·재사용 금지·게이트, 평소 조회수 비교 제외 + 틱톡 끝까지 e2e + `gen-api` + 앱 analyze·test | **있음** | `offers.service.ts`, `submissions.service.ts`, `reward-terms.ts`, `settlement-finish.service.ts`, 오퍼 DTO, 앱 `api_error.dart` |
| T6 | 문서: 상위 설계 9·11장, 1단계 설계 E3~E6 닫기, 이 설계의 "구현 결과", 최종 보고서 | 없음 | — |

순서: T2(SQL·generate까지 먼저, 적용은 허락 뒤) → T1 → T3 → (개발 DB 적용 뒤) T4 → T5 → 전체 시험 → 최종 검토(opus) → T6. DB가 필요한 작업은 조율 세션에서 `cora_test` 배정을 받은 뒤 한다.

---

## 8. 하지 않는 것

- 앱 화면(연결 화면 일반화, 형식 고르기, 재연결 안내, 수락 막힘 문구의 플랫폼별 화면) — 4단계.
- 실제 Meta·TikTok 어댑터, 틱톡 해제 통지 형식 확인, PKCE가 필요한 플랫폼 확인 — 3단계.
- 인스타그램의 `sns_connections` 이전·게이트 적용·재사용 금지 확대(Q2 (가)일 때) — 3단계.
- 재연결 푸시(Q5 (가)일 때) — 4단계.
- 네이버 블로그 캡처 확정(D1) — 5단계.
- OAuth state nonce 일회용 기록(Ruling 10).

---

## 9. 1단계에서 넘어온 것의 처리 표

| 넘어온 것 | 처리 |
|---|---|
| `SNS_PLATFORMS_ENABLED` 게이트(최종 검토 Minor 1, T4 Minor 3) | Ruling 2·3 |
| `verifyOwned` 오류 409/503, 로그 정리(T5 Minor 4, Minor 5) | Ruling 9 |
| `REVOKED` 때 토큰 null, 계정 유일 인덱스, `findByAccount` 열(T3 Minor 1·2) | Ruling 12·17·18, Q4 |
| 같은 키 거부(질문 1, T4 Minor 4) | Ruling 19 |
| OAuth 사용자·플랫폼 비교 시험, nonce(Minor 6) | Ruling 10 |
| `lastReadAt`·`lastErrorCode`(13장) | Ruling 15 |
| 옛 행 `postRefOf`(Minor 7), 평소 조회수 비교(Minor 8), barrel(Minor 3) | Ruling 8·5·20 |
| 시험 보강: Logger 밖 출력·Error가 아닌 값(Minor 4 c·d) | T3 서비스 시험에 넣는다(비`Error` 값을 던지는 가짜 포트, `console` spy) |
| db-spec 정리(T3 Minor 3·5) | T2 db-spec에서 함께 |
| E3(제출 뒤 소유 변경) | 그대로 "못 읽음"(이제 `lastErrorCode = NOT_OWNED`로 남는다). 알림 없음 — 열린 채 |
| E4(재사용 금지) | Q2, Ruling 7 |
| E6(D3) | Q1 |
| 3단계로: `VIA_LEGACY_VIEW_COUNT` 비우기, 인스타그램 e2e 주소 | 그대로 3단계 |

---

## 10. API 조사(`docs/integrations/sns-metrics-apis.md`)가 2단계에 주는 뜻

2단계는 인스타그램을 옛 길에 두므로 조사 내용 대부분은 3단계 실제 어댑터의 입력이다. 2단계 설계와 맞닿는 곳만 적는다.

- **갱신 기준(Ruling 13)과 맞다.** 인스타그램 긴 토큰은 60일이고, 발급 후 24시간이 지나고 만료 전일 때만 갱신된다. 60일을 넘기면 갱신할 수 없어 재연결이다(조사 2.1.4). 2단계의 "남은 시간이 7일보다 짧으면 갱신"은 발급 24시간 뒤라는 조건을 늘 만족한다. 스레드도 같은 기준을 쓴다(**[확인 필요]** 3단계에서 스레드 문서로 확인).
- **만료 오류의 실제 모양.** 인스타그램은 오류 코드 `190`(하위 코드 463 만료, 467 무효, 460 비밀번호 변경, 458 앱 제거)이 토큰 문제다(조사 2.5). 3단계 어댑터가 이것을 `SnsTokenExpiredError`로 바꾸면 2단계의 갱신 → `NEEDS_RECONNECT` 흐름(Ruling 13·14)을 그대로 탄다. 속도 제한은 `80002`(`SnsRateLimitedError`).
- **PKCE.** Instagram Login 인가 URL 파라미터에 PKCE가 없다(`state`만 선택 항목, 조사 2.1.1). 그래서 2단계는 PKCE 챌린지를 틱톡에만 넘긴다(Ruling 10). 스레드는 **[확인 필요]**.
- **앱 자격.** 인가의 `client_id`는 Meta App ID가 아니라 **Instagram App ID**다(조사 2.1.1). 지금 `.env.example`의 `META_APP_ID`·`META_APP_SECRET`은 3단계에서 인스타그램용 이름을 다시 정한다 — 2단계는 이 키들을 읽지 않는다. Meta 해제·삭제 콜백의 `signed_request` 검증 시크릿도 이때 정해진 앱 시크릿이다(Ruling 16의 순수 함수는 시크릿을 인자로 받는다).
- **소유 확인.** 인스타그램은 shortcode로 media id를 바로 찾는 공식 엔드포인트가 없고 연결 계정의 `/media` 목록에서 `shortcode`를 비교한다(조사 2.6). 2단계의 소유 확인 매핑(Ruling 9)은 포트 결과만 보므로 바뀌지 않는다.
- **네이버 블로그는 그대로 캡처.** 조회수 API가 없다(조사 3.1). 2단계는 네이버를 건드리지 않는다(5단계).

---

## 11. 설계 점검(빌더 점검) 뒤 정한 것 — 이 설계의 판단

점검 원문: `.superpowers/sdd/2026-11-23-sns-metrics-tracking/step2-builder-check.md`. 모두 이미 정한 원칙 안에서 정할 수 있어 소유자에게 다시 묻지 않았다. 앞 장과 다르면 이 장이 우선한다.

| # | 점검이 짚은 것 | 정한 것 |
|---|---|---|
| B1 | Q3(가)인데 Ruling 11은 "조회수 수당 진행 중"일 때만 해제·교체를 막아, 고정 현금 틱톡 협업이 돈이 묶인 채 연결을 끊을 수 있다 | **틱톡·스레드의 해제·다른 계정 교체는 그 플랫폼 형식(`terms.format` → `platformOfFormat`)의 협업이 결제 대기(`AWAITING_PAYMENT`)이거나 돈이 묶인 단계(`isMoneyHeld`)면 409**다(조회수 수당 유무와 무관 — Q3(가)와 같은 이유). 문구는 "진행 중인 협업이 있어 지금은 연동을 해제할 수 없어요." / "진행 중인 협업이 있어 지금은 다른 계정으로 바꿀 수 없어요."(새 문구). 같은 계정 재연결(토큰 새로 받기)은 언제든 된다 |
| B2 | 진행 중 협업을 플랫폼으로 어떻게 고르나, 인스타그램 검사는? | `collaborations.platform`은 제출 때만 채워지므로 **`terms.format`으로 고른다.** 인스타그램의 옛 검사(`InstagramService.assertNoPerViewInProgress`)는 **한 줄도 바꾸지 않는다**: 그 검사는 형식을 가리지 않아 틱톡 조회수 협업이 인스타그램 해제를 막는 부작용이 생긴다. 알고 둔다(3단계에서 인스타그램을 옮길 때 형식 기준으로 합친다). 조회는 협업 쪽 저장소에 읽기 함수를 하나 더하고, `sns-metrics`는 그 모듈의 공개 지점으로만 쓴다(순환이 생기면 읽기 포트) |
| B3 | `NEEDS_RECONNECT`는 연결됨인가 | **수락 조건에서는 연결 없음**(`requiredConnection`이 채워져 수락·판본이 막힌다 — 읽을 수 없는 연결로 돈을 묶지 않는다). 제출에서는 문구를 나눈다: `verifyOwned`가 `'needs-reconnect'`를 따로 돌려주고 409 "{틱톡/스레드} 계정을 다시 연결해 주세요."(새 문구). 이를 위해 저장소에 상태를 포함해 읽는 함수(`findLive`: `REVOKED`·삭제 아닌 행)를 더하고, 읽기 경로의 `findActive`는 그대로 둔다 |
| B4 | 인스타그램 삭제 콜백이 `instagram_connections`를 안 지우는데 `COMPLETED`로 답한다 | **2단계는 `instagram` 콜백을 받지 않는다(404).** 5장 고침. 인스타그램 앱은 3단계 전에 운영되지 않으므로 콜백이 올 일이 없다 |
| B5 | 부분 유일 인덱스(raw SQL)의 P2002는 `meta.target`에 열 이름 대신 인덱스 이름이 올 수 있어 `isAccountTaken`이 놓친다 | `isAccountTaken`은 **열 이름(`external_account_id`) 또는 새 인덱스 이름(`sns_connections_live_account_key`)** 어느 쪽이든 알아본다. 재사용 금지 인덱스(`collaborations_sns_post_key`)도 같은 방식. 실제 `meta` 모양은 db-spec이 단정으로 고정한다 |
| B6 | 게이트를 닫으면 이미 `COUNTING`인 조회수 협업의 남은 날이 모두 null이 된다 | **의도한 동작으로 둔다.** 게이트는 심사·약관 문제로 플랫폼을 거둘 때 쓰는 것이라 읽기도 멈춰야 한다. 크리에이터의 수당은 없어지지 않고 기존 3일 캡처 규칙(공통 모델 21장)으로 넘어가 캡처 증빙으로 정산된다. `.env.example` 주석과 최종 보고서의 출시 전 확인에 "켠 플랫폼을 끌 때는 진행 중 협업이 캡처로 넘어간다"를 적는다 |
| B7 | 새 형식 링크 판정에서 `link-rules`가 `parseSnsPostUrl`을 부르나 | 부른다. `link-rules.ts`가 `platform-metrics` barrel에서 `parseSnsPostUrl`을 가져온다(순수 함수끼리, 0단계 설계가 "서버·앱이 같은 규칙"으로 만든 함수) |
| B8 | 하루 1회 갱신 작업은 24시간짜리 틱톡 access를 못 잡는다 | 역할을 나눈다: **틱톡 access는 읽기·소유 확인 직전의 `ensureFresh`가 갱신**하고, 하루 작업은 인스타그램·스레드의 7일 기준과 **틱톡 refresh token이 30일 안에 만료되는 연결**(갱신하면 refresh token도 새로 온다)을 갱신한다 |
| B9 | 갱신 토큰이 없는 플랫폼(스레드·인스타그램)의 조건부 저장 | `refresh_token_enc IS NOT DISTINCT FROM NULL`은 늘 참이라 access 비교만으로 판정된다. 시험에 이 경우를 따로 둔다 |

---

## 12. 구현 결과 (2026-12-05 기록)

**커밋(`main`, 시간순):** 1fa4da6(T1: 마이그레이션 `20261205090000_sns_connection_management`, 새 형식 두 값, 부분 유일 인덱스 두 개, `pieceKindFor`·알림 형식 이름), cba7fe4(T2: 게이트 함수·`platformOfFormat`·새 형식 링크 판정·`parseMetaSignedRequest`·`UNAVAILABLE`·같은 키 거부·barrel), 29e8645(T3: 저장소 확장·`SnsConnectionsService`·`SnsCallbackPort`와 가짜), 87ce677(T4: 읽기 전 `ensureFresh`·읽기 기록·게이트·하루 갱신 작업), 4ff2403(T4 검토 수정: 토큰 거절이 이어지면 `NEEDS_RECONNECT`), dca6da5(T5: 연결·해제 API, 해제·삭제 콜백, 생성 클라이언트), 071504e(T6: 오퍼·제출·정산 연결, 틱톡 끝까지 e2e), cb62fd9(T6 판단 반영: 평소 조회수 제외를 틱톡·스레드로 좁힘). 작업 6개가 이 설계 7장의 T1~T6을 따랐고, 마지막 문서 작업(이 장)이 계획의 T7이다. T6 검토는 수정 없이 끝났고, 최종 검토가 갱신 경쟁(I1)을 고치는 수정 커밋 하나를 더했다(아래 달라진 점의 마지막 항목).

**시험(커밋 시점 확인):** 단위 `yarn jest`(api/) 2750 통과(T6 수정 뒤). db-spec `sns-metrics` 29 통과(`cora_test`). e2e: `sns-connections` 14, `sns-tiktok-flow` 9(새), `sns-metrics` 7, `offers` 190, `proposals` 39, `settlements` 90, `bids` 36, `stores` 75, 인스타그램·`hardening`·`openapi-retired` 통과. 앱 `flutter analyze` 이상 없음, `flutter test` 전부 통과. 공개 API는 더하기만(`ContentFormat` 값 2개, 연결 API 4개, `requiredConnection`, `UNAVAILABLE`).

**계획과 달라진 점(하나씩):**
- `verifyOwned`는 토큰 거절이 오면 강제 갱신 1회 + 재확인 1회를 하고, 그래도 거절이면 연결을 `NEEDS_RECONNECT`로 표시하고 `needs-reconnect`를 돌려준다(T4 검토 수정). 처음 구현은 `no-connection`이었고 B3(재연결 안내)와 맞지 않았다. 그 대가로 제출 때 플랫폼 호출이 한 번 더 간다.
- 데이터 삭제 콜백(`DATA_DELETION`)은 같은 `(platform, externalAccountId)`의 미삭제 행을 이미 `REVOKED`인 것까지 모두 soft-delete한다(T3 → T5 이월). `DEAUTHORIZE` 콜백은 `REVOKED` 행을 지우지 않는다.
- 평소 조회수 비교 제외는 계획 문구(`!== INSTAGRAM`)가 아니라 `viaSnsMetrics`(틱톡·스레드)로 좁혔다(T6, 조율 세션 판단). 쇼츠는 지금처럼 가게 인스타그램 평균과 비교한다. 쇼츠를 빼는 것이 맞는지는 소유자 확인거리다.
- `complete`는 포트(`completeConnect`)가 던진 모든 오류를 400 "연결을 다시 시작해 주세요."로 바꾼다(코드가 1회용이라 재시작 안내가 맞고, 일시 오류 503 분리는 3단계 실제 어댑터에서). 로그에는 오류 종류만 남는다.
- `begin`은 포트(`beginConnect`) 오류를 `INTERNAL` "SNS 연결 설정이 아직 끝나지 않았어요."로 감싼다(로그는 `platform`·`kind`만).
- 플랫폼 쪽 해제로 `REVOKED`가 된 뒤에는 다른 계정으로 바꿔 연결하는 것을 허용한다(진행 중 협업이 있어도). 이미 연결이 끊겨 어느 계정이든 다시 연결해야 제출할 수 있고, 막으면 돈이 묶인 크리에이터가 제출을 못 한다. 대가: 교체 우회 경로가 남는다. 소유자 확인거리.
- 콜백의 속도 제한 면제(`@SkipRateLimit`)는 서명이 막는 `POST` 두 곳에만 붙였다. 로그인 없는 `GET /sns/data-deletion/{code}`는 IP 제한을 그대로 두고, 확인 코드가 32자 hex가 아니면 DB를 보지 않고 404를 준다(결제 웹훅은 클래스 전체에 붙이는 것과 다르다).
- 콜백 경로 `{platform}`은 새 파일 `sns-platform-path.pipe.ts`가 받는다: 소문자 `tiktok`·`threads`만 통과하고 `instagram`을 포함한 그 밖은 404(B4). 계획의 파일 목록에는 없었다.
- `platformOfTerms`가 읽을 수 없는 조건 사본을 "그 플랫폼 협업 아님"으로 보면서 `kind=TERMS_UNREADABLE` warn 한 줄을 남긴다(T3 Minor M5).
- `refreshDue`는 `findDueForRefresh`가 고른 연결을 `force: true`로 갱신한다(틱톡 refresh token 만료 임박 건은 access가 멀쩡해 기준을 다시 보면 건너뛰기 때문). 그래서 하루 작업이 틱톡 access가 2시간 안에 만료되는 연결도 함께 갱신한다.
- 토큰 갱신이 실패한 상태에서 `recordError` 기록까지 실패해도 본래 판정은 유지한다. 읽기에서 `ensureFresh`가 던진 `SnsReadFailedError`가 마지막 시도가 아니면 던져 BullMQ 재시도를 태우고, 이때 구체적 오류 코드를 `NO_VALUE`로 덮지 않으려고 `recordError`를 하지 않는다.
- 게이트 환경값은 앱을 만들기 전에 설정해야 한다. `ConfigModule.forRoot({ validate: loadEnv })`가 `AppModule`을 불러오는 순간 값을 굳혀서, e2e는 `create-test-app`을 불러오기 전에 `SNS_PLATFORMS_ENABLED`를 설정한다. 이 머신에서는 새 e2e 파일을 찾지 못하는 watchman 문제로 `--no-watchman`이 필요했다.
- 게이트가 닫힌 플랫폼의 제출은 e2e로 시험하지 못했다(앱을 하나 더 띄우면 `FakeClock` 클래스가 달라 시간을 맞출 수 없다). 단위 시험 `skips the ownership check while the platform is closed`가 덮는다. `ratelimited` 503 e2e는 가짜 지표 어댑터의 `verifyOwnership`이 그 시나리오를 읽지 않아 `PlatformMetricsPort`를 spy해서 만들었다.
- 사장님이 크리에이터 제안을 수락할 때 틱톡·스레드 연결이 없으면 크리에이터용 문구("틱톡 계정을 연결하면 수락할 수 있어요.")가 그대로 나간다(인스타그램만 쪽별 문구). 쪽별 문구는 4단계 캔버스에서 정한다.
- 토큰 갱신 경쟁(최종 검토 I1): 틱톡은 갱신하면 옛 refresh token이 즉시 무효라, 진 쪽이 이긴 쪽의 저장 전에 `NEEDS_RECONNECT`를 찍으면 새 토큰을 가진 멀쩡한 연결이 그 상태에 갇힐 수 있었다. 그래서 `saveRefreshed`가 상태를 `ACTIVE`로 되돌리고, 재연결 표시(`markNeedsReconnectIfUnchanged`)는 읽어 둔 토큰이 그대로인 `ACTIVE` 행에만 한다. 읽기의 `markNeedsReconnect`는 호출한 쪽이 읽은 봉한 토큰을 함께 넘긴다.
- 앱: `lib/`는 `api_error.dart`에 상수 한 줄(`unavailable`)만 바꿨다. `gen-api`로 필수 필드가 된 `requiredConnection`을 넘기도록 앱 시험 4개 파일을 한 줄씩 고쳤다.

**하지 않은 것(설계 8장 그대로):** 앱 화면, 실제 어댑터, 인스타그램의 새 길 전환·재사용 금지 확대·콜백, 재연결 푸시, OAuth state nonce 일회용 기록, 네이버 블로그 캡처.

**3단계·최종 보고서로 넘기는 것:** 인스타그램을 `sns_connections`로 옮길 때 콜백·재사용 금지·게이트를 함께 켠다. 운영에서는 `API_PUBLIC_BASE_URL`이 있어야 데이터 삭제 콜백의 상태 조회 주소가 Meta가 쓸 수 있는 절대 주소가 된다(없으면 `/sns/data-deletion/{code}` 상대 경로). 콜백이 중복 헤더의 첫 값만 쓰는 것, Meta form 본문(`signed_request`)을 e2e가 시험하지 않는 것은 3단계 실제 어댑터가 확인한다. 켠 플랫폼을 `SNS_PLATFORMS_ENABLED`에서 끄면 진행 중 협업이 3일 캡처 규칙으로 넘어간다는 점(B6)은 출시 전 확인 항목이다.
