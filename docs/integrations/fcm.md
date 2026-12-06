# 푸시 알림 — FCM HTTP v1 (서버 발송)

- 확인한 날짜: 2026-12-06 (공식 문서를 읽어 확인했다. 키를 쓰거나 실제 서비스로 나가는 호출은 하지 않았다)
- 범위: Task 15의 서버 쪽(`FcmPushAdapter`, 기기 토큰 등록). 앱 쪽 FCM SDK(`firebase_messaging`)와 iOS APNs 설정은 소유자의 Firebase 프로젝트가 준비된 뒤 붙인다(아래 4장).
- 표기: **확인** = 공식 문서에서 직접 봄. **[확인 필요]** = 문서에 없거나 모호함(스테이징 실기기에서 한 번 관찰).
- 서비스 이름과 SDK는 이 문서, 실제 어댑터 파일, 환경변수 이름에만 나온다. 서버는 SDK 없이 HTTP v1 API를 직접 부른다(새 의존성 없음).

## 1. 계정·키 이름

| 환경변수 | 어디에 | 뜻 |
|---|---|---|
| `PUSH_ADAPTER` | `api/.env`, 호스팅 비밀 저장소 | `fake` \| `real`. 운영에서 `fake`면 서버가 시작을 거부한다(`assertNoFakesInProduction`). |
| `FCM_SERVICE_ACCOUNT_JSON` | 같음 | 서비스 계정 키 파일(JSON)의 내용. `PUSH_ADAPTER=real`이면 필수라 비면 시작을 거부하고, 내용이 JSON이 아니거나 `project_id`·`client_email`·`private_key`가 없거나 키가 RSA가 아니면 어댑터를 만들 때 시작을 거부한다. |

- 값은 이 문서에 적지 않는다. 키 이름은 `api/.env.example`에 있다.
- 소유자 준비물: Firebase 프로젝트(스테이징·운영 따로 권장), Android·iOS 앱 등록, APNs 인증 키(.p8)를 Firebase에 올림, 서버용 서비스 계정 키, iOS Push Notifications 기능.

## 2. 쓰는 API

### 액세스 토큰 (서비스 계정 JWT)

출처: https://developers.google.com/identity/protocols/oauth2/service-account (확인 2026-12-06)

- JWT 헤더: `alg`=`RS256`, `typ`=`JWT` (`kid`는 선택). 확인
- 클레임: `iss`=서비스 계정 이메일, `scope`=공백으로 구분한 권한, `aud`=`https://oauth2.googleapis.com/token`, `exp`=`iat`+최대 1시간, `iat`. 확인
- 서명: 서비스 계정 개인 키로 RS256(SHA256withRSA). 확인
- 요청: `POST https://oauth2.googleapis.com/token`, `Content-Type: application/x-www-form-urlencoded`, 본문 `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer`, `assertion=<서명한 JWT>`. 확인
- 응답: `access_token`, `scope`, `token_type`(`Bearer`), `expires_in`(예시 3600). `expires_in`이 지나기 전까지 재사용할 수 있다. 확인
- 쓰는 `scope`: `https://www.googleapis.com/auth/firebase.messaging` (발송 문서가 이것 또는 `cloud-platform`을 요구). 확인
- 서버는 토큰을 캐시하고 만료 5분 전에 새로 받는다. 기기마다 동시에 부르는 요청은 토큰 요청 하나로 합친다.

### 발송

출처: https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages/send, https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages, https://firebase.google.com/docs/cloud-messaging/send/v1-api (확인 2026-12-06)

- `POST https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`, 헤더 `Authorization: Bearer <access_token>`, `Content-Type: application/json`. 확인
- 본문: `{ "message": { "token", "notification": { "title", "body" }, "data": { "<문자열>": "<문자열>" }, "android": { "priority": "HIGH" } } }`. 확인
  - `data`는 문자열 대 문자열 맵이다. 예약어(`from`, `message_type`, `google.`·`gcm.notification.`로 시작하는 키)는 못 쓴다. 우리 키는 `notificationId`, `targetKind`, `targetId`, `role`이라 걸리지 않는다. 확인
  - 값이 null인 키(알림함에 안 남는 종류의 `notificationId`, 대상 없는 알림의 `targetId`)는 보내지 않는다. 앱은 없는 키를 null로 읽는다.
  - `notification.token`이 아니라 `message.token`이다. 공식 레퍼런스는 `token`을 "Deprecated, `fid`를 쓰라"고 적는다. **[확인 필요]** `fid`로 옮길 시점과 앱 SDK의 FID 노출 여부. 지금은 등록 토큰을 쓴다.
- 성공 응답: `{ "name": "projects/<id>/messages/<id>" }`. 서버는 본문을 읽지 않는다. 확인

## 3. 오류와 재시도

출처: https://firebase.google.com/docs/reference/fcm/rest/v1/ErrorCode, https://firebase.google.com/docs/cloud-messaging/error-codes, https://firebase.google.com/docs/cloud-messaging/manage-tokens (확인 2026-12-06)

| 응답 | 뜻 | 서버가 하는 일 |
|---|---|---|
| 404 `UNREGISTERED` (본문 `details[]`의 FcmError 코드 `UNREGISTERED`) | 앱을 지웠거나 토큰이 만료됐다 | 그 기기 행을 지운다. 오류로 올리지 않는다. `NOT_FOUND`는 구글 API 공통 상태라 그것만으로는 지우지 않는다(FcmError 세부가 함께 있고 코드를 말하지 않을 때만 인정). 본문이 이를 말하지 않는 404(프로젝트 ID 오설정 등)는 지우지 않고 `REJECTED 404`로 올린다. |
| 400 `INVALID_ARGUMENT` | 토큰이 잘못됐거나 페이로드가 잘못됐다 | **토큰 때문일 때만** 행을 지운다(아래). 아니면 `REJECTED`. 재시도하지 않는다. |
| 403 `SENDER_ID_MISMATCH`, `THIRD_PARTY_PERMISSION_DENIED` | 보낸이 불일치·권한 없음 | `REJECTED`. 재시도하지 않는다(행도 지우지 않는다). |
| 401 `THIRD_PARTY_AUTH_ERROR`, 또는 액세스 토큰 거절 | APNs 키 문제 또는 우리 액세스 토큰 만료 | 캐시한 액세스 토큰을 버리고 한 번 다시 시도한다. 그래도 401이면 `UNAVAILABLE 401`. |
| 429 `QUOTA_EXCEEDED` | 한도 초과 | 한 번 다시 시도한다. 문서는 최소 1분 간격의 백오프를 권하지만 알림 한 건을 1분 붙들 수 없어 두 번째 실패면 포기한다. |
| 500 `INTERNAL`, 503 `UNAVAILABLE` | 서비스 일시 오류 | 한 번 다시 시도한다(`Retry-After`는 읽지 않는다). |
| 시간 초과·네트워크 실패 | | `forService`가 `TIMEOUT`·`UNAVAILABLE`로 바꾸고 한 번 다시 시도한다. |

- 오류 본문의 모양(문서의 예시 두 건에서): `error.code`, `error.message`, `error.status`(예 `INVALID_ARGUMENT`), `error.details[]`. 페이로드 문제는 `details[0]["@type"]`=`type.googleapis.com/google.rpc.BadRequest`와 `fieldViolations[].field`(예 `message.data[0].value`). 토큰 문제는 `@type`=`type.googleapis.com/google.firebase.fcm.v1.FcmError`, `errorCode`=`INVALID_ARGUMENT`, 메시지 "The registration token is not a valid FCM registration token". 확인
- 토큰 때문인 `INVALID_ARGUMENT`로 보는 기준(우리가 정했다): `fieldViolations`가 있으면 모든 위반이 `message.token`일 때, 없으면 오류 메시지에 "registration token"이 있을 때. **[확인 필요]** 문서는 `message.token`이라는 위반 필드 이름을 보여 주지 않는다(추론). 스테이징에서 잘못된 토큰으로 한 번 관찰한다. `FcmError`의 필드 이름은 레퍼런스에 `error_code`(스네이크)로 적혀 있고 오류 예시는 `errorCode`(카멜)라서 둘 다 읽는다.
- 공식 문서의 권고: `UNREGISTERED`는 토큰을 지우고 다시 보내지 않는다. 한 달 넘게 연결이 없는 등록은 오래된 것으로 보고, Android는 270일이 지나면 거절된다. iOS는 만료가 없어 서버가 정리해야 한다. **지금은 마지막 사용 시각(`last_used_at`)만 기록하고 오래된 행을 지우는 작업은 만들지 않았다.** 기기당 사용자별 10개 상한과 `UNREGISTERED` 정리로 행 증가를 막는다.
- 로그: `deviceId`(DB 행 ID), 오류 종류와 상태 코드만 남긴다. 기기 토큰, 알림 제목·본문, 응답 본문은 남기지 않는다.

## 4. 앱 쪽 (Task 15 범위 밖: 소유자 준비 뒤)

- 앱은 `PushMessaging`(`app/lib/core/push/`) 뒤에 가짜(`FakePushMessaging`)만 연결돼 있다. 실제 구현은 `firebase_core`·`firebase_messaging`을 추가하고 포트를 구현해 `main.dart`에서 바꿔 끼우면 된다.
- iOS: Push Notifications 기능과 Background Modes(Remote notifications), Firebase에 APNs 인증 키(.p8) 업로드. 서명 설정에 의존해 아직 넣지 않았다.
- Android 13+: `POST_NOTIFICATIONS` 권한 선언은 매니페스트에 넣었다. 기기 권한 창은 앱이 첫 의미 있는 순간(가게 공개 직후, 크리에이터 첫 지원 직후)에 한 번만 띄운다.

## 5. 한도와 요금, 개인정보

- FCM 발송은 무료다 **[확인 필요]**(이번 확인 범위에서 요금 페이지를 읽지 않았다). 한도는 프로젝트·기기·토픽별 속도 제한이 있고 초과하면 429 `QUOTA_EXCEEDED`.
- 구글로 나가는 것: 기기 토큰, 알림 제목·본문, `data` 값(알림 ID·대상 종류·대상 ID·역할). 알림 본문에 개인정보가 들 수 있으니(상대 이름 등) 개인정보처리방침의 국외 이전·위탁 항목에 푸시 발송을 적어야 한다 **[확인 필요: 소유자·법률 확인]**.
