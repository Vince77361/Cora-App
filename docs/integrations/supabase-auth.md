# Supabase 휴대폰 인증 — Send SMS Hook와 앱 로그인

- 확인한 날짜: 2026-12-06 (공식 문서와 공식 레포 소스를 읽어 확인했다. 키를 쓰거나 실제 Supabase·문자 업체로 나가는 호출은 하지 않았다)
- 범위: Task 11(휴대폰 OTP + 문자 발송). 카카오·네이버 로그인은 Task 12·13이 이 문서에 이어 쓴다.
- 앱 잠금 버전(`app/pubspec.lock`): supabase_flutter 2.18.3, gotrue 2.27.3. Dart 소스는 태그 `gotrue-v2.27.3`, `supabase_flutter-v2.18.3`에서 읽었다(레포 `main`은 3.0.0-dev라 다르다). 서버 쪽 사실은 github.com/supabase/auth `master` 소스(자체 호스팅과 같은 코드)다. **호스티드 프로젝트의 게이트웨이 동작은 소스로 알 수 없다.**
- 표기: **확인** = 공식 문서나 공식 소스에서 직접 봄. **[확인 필요]** = 못 찾았거나 모호함(스테이징에서 한 번 관찰해야 한다).
- 서비스 이름과 SDK는 이 문서, 실제 어댑터 파일, 환경변수 이름에만 나온다. 문자 업체는 아직 정하지 않았다(소유자 준비 대기).

## 1. 흐름

```
앱 signInWithOtp(phone) ──▶ Supabase Auth ──(Send SMS Hook, HTTP POST)──▶ 우리 서버 ──SmsPort──▶ 문자 업체 ──▶ 사용자
앱 verifyOTP(phone, token) ──▶ Supabase Auth ──▶ 세션
```

- Supabase가 인증번호를 만들고 저장하고 확인한다. 우리 서버는 "Supabase가 정해 준 번호와 인증번호를 문자로 보내기"만 한다. 문서 소개문: "The Send SMS Hook replaces Supabase's built-in SMS sending." 확인
- 서버 쪽: `POST /auth-hooks/send-sms` (`api/src/core/auth-hooks/`), 포트 `SmsPort`(`api/src/core/integrations/sms/`).

## 2. 계정·키 이름

| 환경변수 | 어디에 | 뜻 |
|---|---|---|
| `SMS_ADAPTER` | `api/.env`, 호스팅 비밀 저장소 | `fake` \| `real`. 개발에서 비우면 `fake`. 운영에서 `fake`면 서버가 시작을 거부한다(`assertNoFakesInProduction`). `real` 어댑터(문자 업체)는 아직 없어 `real`을 고르면 서버가 시작을 거부한다. |
| `SEND_SMS_HOOK_SECRET` | 같음 | 훅 서명 비밀값. 형식 `v1,whsec_<base64>`. `SMS_ADAPTER=real`이면 필수. 비어 있으면 훅은 모든 요청을 거절한다. |

- 값은 이 문서에 적지 않는다. 키 이름은 `api/.env.example`에 있다.
- 문자 업체 계정, (국내 업체면) 발신번호 사전 등록, 업체 키 이름은 업체를 정한 뒤 이 문서에 추가한다. **[확인 필요]**

## 3. 대시보드 설정 (스테이징·운영 각각)

- 훅: 대시보드의 "Authentication > Hooks"에서 유형(SQL 또는 HTTP)을 고른다. HTTP 훅의 엔드포인트는 `https://<서버 주소>/auth-hooks/send-sms`. 시크릿은 `v1,whsec_<base64>` 형식. 확인 (https://supabase.com/docs/guides/auth/auth-hooks)
  - "Add hook" 단추, 엔드포인트 입력란, 시크릿 생성 단추의 정확한 화면 문구는 문서에 없다. **[확인 필요]**
  - 로컬/CLI 설정 키(참고): `auth.hook.send_sms.enabled`, `.uri`, `.secrets`. 확인 (https://supabase.com/docs/guides/local-development/cli/config). 이 프로젝트는 로컬 Supabase를 쓰지 않는다.
- 휴대폰 로그인: "Authentication > Sign In / Providers > Phone"을 켠다.
- 테스트 번호와 고정 인증번호: 같은 Phone 설정의 "Test Phone Numbers and OTPs"에 `<번호>=<OTP>`를 쉼표로 구분해 넣는다. 만료일 "Test OTPs Valid Until"은 호스티드에서 필수. 확인 (https://supabase.com/docs/guides/auth/testing-auth-flows)
  - 고정 코드는 횟수 제한 없이 쓸 수 있고, 가입·로그인·번호 변경에 되며 휴대폰 MFA에는 안 된다. 테스트 번호는 시간당 SMS 한도에 포함되지 않고, 같은 번호 재요청 간격은 기본 5초. **런칭 전에 제거하거나 만료일을 앞으로 당기라고 문서가 경고한다.** 확인
  - 우리 테스트 번호는 `010-0000-XXXX`(E.164 `+82100000XXXX`)만 쓴다.

## 4. Send SMS Hook 요청

출처: https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook, https://github.com/supabase/auth/blob/master/internal/hooks/hookshttp/hookshttp.go

- 메서드·본문: `POST`, `Content-Type: application/json`, 본문은 서버가 `json.Marshal`한 것. 확인
- 본문 키: 최상위 `user`, `sms` 둘 다 필수. 확인
  - `sms.otp`: 6자리 숫자 문자열(`^[0-9]{6}$`)
  - `user.phone`: 문서는 E.164(예: `+1…`)라고 적는다. **그러나 Supabase가 번호를 `+` 없이 저장한다는 점 때문에 훅 본문에 `+`가 붙는지는 확실하지 않다.** 서버는 `+`가 있든 없든 받아 `+`를 붙인다. **[확인 필요]** (스테이징에서 한 번 관찰)
  - 그 밖에 `user.id`, `aud`, `role`, `email`, `phone_confirmed_at`, `app_metadata.provider="phone"`, `identities[]`, `is_anonymous` 등. 우리는 읽지 않는다.
- 헤더(Standard Webhooks): 확인 (hookshttp.go, https://supabase.com/docs/guides/auth/auth-hooks)
  - `webhook-id`: UUID. **재시도마다 새로 만든다**(규격은 재시도해도 같다고 하지만 Supabase 소스는 시도마다 `uuid.NewV4()`를 쓴다). 그래서 이 id로 중복을 걸러낼 수 없다.
  - `webhook-timestamp`: 정수 초(`currentTime.Unix()`)
  - `webhook-signature`: 서명 목록을 `", "`로 이어 붙임. 각 항목은 `v1,<base64>`

## 5. 서명 검증

출처: Standard Webhooks 규격 https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md, hookshttp.go `generateSignatures`. 확인

- 시크릿: `v1,whsec_<base64>`. 앞의 `v1,whsec_`를 떼고 base64를 디코드한 바이트가 HMAC 키. (Supabase 소스는 `v1,` 접두어가 없으면 `invalid signature format`.)
- 서명 대상: `${webhook-id}.${webhook-timestamp}.${원문 본문}` (마침표로 연결, 본문은 서명한 그대로의 바이트)
- 알고리즘: HMAC-SHA256, 출력은 base64, 앞에 `v1,`. 서명 목록은 항목 중 **하나라도** 맞으면 통과하고, 비교는 상수 시간으로 한다.
- 허용 시각 오차: 규격은 수치를 정하지 않는다(확인). **우리가 앞뒤 5분으로 정했다**(`HOOK_TOLERANCE_SECONDS`).
- 우리 구현: `api/src/core/auth-hooks/hook-signature.ts`. 서명 목록은 공백으로 나누고 항목 끝의 쉼표를 뗀다(규격 문서는 공백, Supabase 소스는 `", "`라서 둘 다 받는다). 비밀값이 없거나 형식이 틀리면 거절한다. 규격의 공개 예시 값으로 계산이 맞는지 시험한다.
- 본문은 파싱한 JSON이 아니라 받은 바이트 그대로 검증한다. 그래서 `/auth-hooks/send-sms`는 `app.setup.ts`의 `RAW_BODY_PATHS`에 있고, e2e가 공백·키 순서가 다른 원문으로 이를 확인한다.
- 거절하면 401 + 오류 코드 `WEBHOOK_REJECTED` + 보안 로그(사건 `WEBHOOK_REJECTED`, 요청 IP). 번호·인증번호·서명은 로그에 남기지 않는다.
  - 참고: Supabase 소스는 훅의 401을 500 "Hook requires authorization token"으로 바꾼다. 확인 (hookshttp.go) 즉 서명이 틀리면 사용자에게는 서버 오류로 보인다.

## 6. 응답, 오류, 시간

- 성공: 200과 `Content-Type: application/json`, 본문 `{}`. 문서: "An empty response with a status code of 200 is taken as a successful response." 확인. 소스: 200·202는 `application/json`과 유효한 JSON 본문이 필요하고 없으면 Auth가 500을 낸다. 확인
- 오류: 400 이상은 실패. **문서: 400과 403은 500으로 바뀌어 사용자(앱)에게 전달된다.** 확인 (auth-hooks 페이지). 소스 매핑: 400 → 500 "Invalid payload sent to hook", 401 → 500 "Hook requires authorization token", 429·503 + 비어 있지 않은 `retry-after` → 재시도, 그 밖 → 500 "Unexpected status code returned from hook". 확인
  - 우리 서버는 서명이 맞은데 본문이 기대와 다르면 400, 한국 010 번호가 아니면 400(해외 문자 요금을 노린 호출 방어), 문자 업체 오류는 500이다. 앱 사용자에게는 모두 "잠시 후 다시 시도해 주세요."로 보인다.
  - 업체 발송 실패를 클라이언트가 어떤 코드로 보는지는 문서에 없다. **[확인 필요]** (스테이징에서 관찰)
- **시간: Supabase 훅의 전체 예산은 5초다.** "HTTP Hooks should complete in 5 seconds." 재시도를 포함한 전체 호출 시간이다. 소스: `defaultHTTPHookTimeout = 5s`, `defaultHTTPHookRetries = 3`(429·503 + `retry-after`일 때 최대 3번, 2초 간격), 훅 응답 크기 제한 200KB. 확인. 오류 코드 `hook_timeout`, `hook_payload_over_size_limit`, `hook_payload_invalid_content_type`. 확인 (https://supabase.com/docs/guides/auth/debugging/error-codes)
  - **문자 업체 어댑터를 만들 때 `HttpFetch`의 `timeoutMs`를 5초보다 한참 짧게 준다(제안 `4_000`).** 기본 10초를 그대로 쓰면 업체가 느릴 때 Supabase가 먼저 포기하고 우리는 문자를 보낸 뒤라서 사용자는 실패로 보는데 문자는 도착한다. 가짜 어댑터는 즉시 끝난다.
  - 업체 호출을 큐에 넣고 바로 200을 돌려주는 설계도 문서가 든다(SQL 큐 예제). 우리는 인증번호가 곧 도착해야 하므로 동기 호출을 기본으로 하고, 업체가 느리면 이 설계를 다시 본다. **[확인 필요]**

## 7. 앱 호출과 오류 코드

시그니처는 gotrue 2.27.3 소스에서 확인했다. 확인 (https://github.com/supabase/supabase-flutter/blob/gotrue-v2.27.3/packages/gotrue/lib/src/gotrue_client.dart)

```dart
Future<void> signInWithOtp({String? email, String? phone, ..., bool? shouldCreateUser, ..., OtpChannel channel = OtpChannel.sms})
Future<AuthResponse> verifyOTP({String? email, String? phone, String? token, required OtpType type, ...})
```

- 휴대폰 로그인은 `POST /otp`에 `phone`, `create_user`(기본 true), `channel`을 보낸다. `verifyOTP`는 `email`과 `phone` 중 하나만, `token`이 필요하고 번호는 국제 접두어를 포함한다. 공식 예: `verifyOTP(type: OtpType.sms, token: '111111', phone: '+13334445555')`. 확인 (https://supabase.com/docs/reference/dart/auth-verifyotp)
- 우리 호출: `signInWithOtp(phone: '+8210…')`, `verifyOTP(type: OtpType.sms, phone: '+8210…', token: …)`. 번호 변환은 기존 `toE164Kr`(`01000000001` → `+821000000001`).
- 예외: `AuthException`(`message`, `statusCode`는 **문자열**, `code`). HTTP 오류는 `AuthApiException`, 네트워크·재시도 가능은 `AuthRetryableFetchException`. 확인 (auth_exception.dart)

| 상황 | Supabase가 주는 것 | 앱이 보여 주는 것 |
|---|---|---|
| 인증번호 만료 | `code: otp_expired` 확인 | `AuthFailure.invalidCode` → "인증번호가 맞지 않아요."(만료는 시간으로 앱이 먼저 안내) |
| **틀린 인증번호** | **전용 코드가 문서에 없다.** 가까운 것은 `mfa_verification_failed`(MFA 전용)뿐. **[확인 필요]** | 우선 `otp_expired`, `invalid_credentials`, verify의 상태 `403`을 `invalidCode`로 본다. 스테이징에서 실제 코드를 관찰해 고친다. |
| 요청이 너무 잦음 | `over_sms_send_rate_limit`(같은 번호), `over_request_rate_limit`(같은 IP), 상태 `429` 확인 | `AuthFailure.unknown('rate_limited')` → "잠시 후 다시 시도해 주세요." |
| 업체 발송 실패 | `sms_send_failed`(업체 설정 확인), 훅 실패는 500 확인 | `unknown`(코드 그대로) → "잠시 후 다시 시도해 주세요." |
| 연결 실패 | `AuthRetryableFetchException`, 소켓 오류 | `AuthFailure.network()` |

- 코드별 HTTP 상태는 오류 코드 페이지에 없다. **[확인 필요]** (https://supabase.com/docs/guides/auth/debugging/error-codes)
- Dart `ErrorCode` enum에 `otpExpired`, `overRequestRateLimit`, `overSmsSendRateLimit` 등이 있다. 확인 (error_code.dart)

## 8. 한도와 요금

출처: https://supabase.com/docs/guides/auth/rate-limits, https://supabase.com/docs/guides/auth/phone-login. 확인

- SMS 전체: 프로젝트당 시간당 30건(설정 가능). 테스트 번호는 포함되지 않는다.
- `/auth/v1/otp`: 같은 사용자는 60초에 1번(설정 가능). IP 기준 가입·로그인 묶음은 5분에 30회.
- `/auth/v1/verify`: IP당 5분에 30회.
- 인증번호 만료: 문서는 기본 1시간("expire after 1 hour")이라 하면서 같은 페이지에 "60초 안에 확인"이라는 문장도 있다. **[확인 필요]** 앱 화면은 3분 타이머로 안내하고, 서버 쪽 실제 만료는 스테이징에서 시험한다. 휴대폰 OTP 만료의 설정 키와 범위는 문서에서 못 찾았다. **[확인 필요]**
- 문서가 SMS 비용 통제를 위해 CAPTCHA를 권장한다. 이 앱은 아직 쓰지 않는다. 대신 이 서버가 한국 010 번호가 아니면 보내지 않는다. 소유자 판단이 필요하면 별도로 묻는다.
- 문자 업체 건당 요금과 무료 구간: 업체를 정한 뒤 적는다. 요금이 드는 호출은 소유자 확인 없이 하지 않는다.

## 9. 문자 문구

- 제안: `[Cora] 인증번호 {code}` (2026-11-11 소유자 결정 19. **소유자 확인 전**이라 `send-sms-payload.ts`의 `verificationText` 한 곳에 있다.)
- 국내 업체는 발신번호 사전 등록과 문구 형식을 요구할 수 있다. 업체를 정한 뒤 확인한다. **[확인 필요]**

## 10. 개인정보 국외 이전

- Supabase에 로그인 번호가 저장된다(서버 위치는 프로젝트 지역). 문자 업체로는 번호와 인증번호가 나간다. 업체가 국내인지 해외인지에 따라 개인정보처리방침의 국외 이전 항목이 달라진다. 업체를 정한 뒤 적는다. **[확인 필요]**
- 이 서버는 번호와 인증번호를 저장하지 않고 로그에 남기지 않는다(보안 로그에도 넣지 않는다).

## 11. 스테이징 확인 목록 (소유자 준비 후)

1. 문자 업체 어댑터를 만들고(`SMS_ADAPTER=real`) 훅 시크릿을 `SEND_SMS_HOOK_SECRET`에 넣는다.
2. 소유자 휴대폰으로 E1 → E2 문자 수신 → 로그인 → A1.
3. 3분이 지나면 `확인`이 꺼지고 `다시 보내기`가 된다. 틀린 인증번호의 실제 `code`/`message`를 관찰해 앱의 매핑을 고친다.
4. 훅 본문의 `user.phone`에 `+`가 붙는지, 업체 실패가 앱에 어떤 코드로 오는지 관찰한다.
5. 테스트 번호로 `smoke`의 `GET /me`가 통과하는지 본다. 런칭 전에 테스트 번호를 제거하거나 만료일을 당긴다.

## 12. 인증 계정 삭제 (회원 탈퇴)

회원 탈퇴의 마지막 단계다. 정리 작업(`account-deletion`)이 모든 참여자의 정리를 마친 뒤 `AuthAdminPort.deleteUser`로 Supabase의 인증 계정을 지운다. 어댑터는 `api/src/core/integrations/auth-admin/`에 있고 `AUTH_ADMIN_ADAPTER=fake|real`로 고른다. 운영에서 fake면 서버가 시작을 거부한다(`assertNoFakesInProduction`).

- 요청: `DELETE {SUPABASE_URL}/auth/v1/admin/users/{user_id}`. 헤더는 `apikey`와 `Authorization: Bearer`에 모두 서비스 역할 키(`SUPABASE_SERVICE_ROLE_KEY`)를 넣는다. 본문은 없다. 확인한 날짜: 2026-12-06(Supabase Auth 관리자 API 문서의 `deleteUser`).
- 응답: 성공이면 200이다. 어댑터는 응답 본문을 읽지도 남기지도 않는다. 이미 없는 계정은 지운 것으로 본다: 정리 작업이 다시 돌아도 같은 결과여야 해서다. 단 404여도 본문의 오류 코드(`error_code` 또는 `code`)가 `user_not_found`일 때만 그렇게 본다. 주소·프로젝트가 틀린 404까지 성공으로 보면 인증 계정(전화번호)이 남은 채 탈퇴가 끝나기 때문이다. 그 밖의 404는 `REJECTED`다(이때만 오류 본문을 읽고, 크기는 4096자까지, 어디에도 남기지 않는다). 429와 5xx는 `UNAVAILABLE`(다시 시도), 나머지 4xx는 `REJECTED`로 던지고, 정리 작업이 늘어나는 간격으로 다시 시도한다(최대 5번).
- **[확인 필요]** 공식 오류 코드 문서(https://supabase.com/docs/guides/auth/debugging/error-codes, 확인 2026-12-06)는 `user_not_found`를 "User to which the API request relates no longer exists."로 설명하고 클라이언트 라이브러리의 `error.code`로 식별하라고 적었다. 원시 응답 본문의 필드 이름(`error_code`인지 `code`인지)과 HTTP 상태(404)는 문서에 없어서 둘 다 받아들인다. 스테이징에서 이미 지운 계정을 한 번 더 지워 실제 응답을 보고 하나로 좁힌 뒤 이 표시를 지운다.
- 서비스 역할 키는 모든 RLS를 우회한다. 이 어댑터만 쓰고 로그·오류·운영자 알림에 넣지 않는다. 사용자 id가 UUID 형식이 아니면 주소를 만들기 전에 거절한다(경로 삽입 방지).
- 사용자 id는 Supabase Auth의 사용자 id와 같다(`users.id`). 같은 번호로 다시 가입하면 Supabase가 새 id를 주고 서버에는 새 `users` 행이 생긴다. 옛 행은 `deleted_at`이 찍힌 채 남는다(장부·계약·메시지·동의 기록이 가리킨다).
- 한계: 탈퇴를 요청한 순간부터 인증 계정을 지울 때까지 같은 토큰으로 서버에 들어올 수 없다(401). 이 사이에 다시 로그인해도 마찬가지다. 정리가 끝나면 계정이 사라진다.
- 스테이징 확인(소유자 준비 후, 한 번): 스테이징의 테스트 번호 계정으로 `DELETE /me` → `account_deletions.status=DONE`, Supabase 대시보드에서 계정이 사라졌는지, 같은 번호로 다시 가입되는지 본다. 실제 키를 쓰는 호출이라 소유자 확인 없이 하지 않는다.

## 13. 공개 인증 설정 확인 (`yarn check:auth-settings`)

배포 직후 스테이징·운영 프로젝트의 로그인 제공자와 토큰 서명 방식이 기대와 같은지 확인한다(절차: `docs/launch/supabase-projects.md`). 비밀값이 필요 없다.

- 확인한 날짜: 2026-12-06. 실제 Supabase 프로젝트로는 호출하지 않았고 공식 소스·문서만 읽었다. 그래서 아래 필드 이름은 소스 기준이고, 실제 응답을 받아 맞는지 보기 전까지 **[확인 필요]**다. 실제 응답을 한 번 받으면(개발 프로젝트 점검 때) 이 표시를 지운다.

### 13.1 `GET <SUPABASE_URL>/auth/v1/settings`

출처: https://github.com/supabase/auth/blob/master/internal/api/settings.go (`Settings`, `ProviderSettings` 구조체의 JSON 태그), https://supabase.com/docs/reference/self-hosting-auth/get-server-settings (응답 예). **[확인 필요]**

- 최상위: `external`(객체), `disable_signup`, `mailer_autoconfirm`, `phone_autoconfirm`(불리언), `sms_provider`(문자열), `saml_enabled`, `saml_private_key_next_configured`, `passkeys_enabled`.
- `external`의 불리언: `email`, `phone`, `kakao`, `anonymous_users`, 그 밖에 `google`, `apple`, `github` 등 제공자 이름.
- 우리가 보는 값: `external.email`, `external.phone`, `external.kakao`, `external.anonymous_users`.
  - `anonymous_users`는 응답에 있을 때만 본다(꺼져 있어야 한다). 없으면 넘어간다.
  - `email`, `phone`, `kakao`가 불리언으로 없으면 문제로 본다.
- 인증: 소스에서 이 경로에 로그인 확인 미들웨어는 없다(호스트 확인만). 호스티드 프로젝트의 게이트웨이가 `apikey` 헤더를 요구하는지는 소스로 알 수 없어서 공개 키를 `apikey` 헤더로 보낸다(`Authorization`에는 넣지 않는다: 공개 키는 JWT가 아니다). **[확인 필요]**

### 13.2 `GET <SUPABASE_URL>/auth/v1/.well-known/jwks.json`

출처: https://github.com/supabase/auth/blob/master/internal/api/jwks.go (`JwksResponse`, `WellKnownJwks`), https://supabase.com/docs/guides/auth/jwts (예시 응답). **[확인 필요]**

- 응답: `{ "keys": [ ... ] }`. 대칭(HS256) 키는 일부러 빼고 공개 키만 내놓는다. 비대칭 키를 쓰지 않는 프로젝트는 `keys`가 비어 있다.
- 키 하나의 필드: 문서 예시는 `kid`, `alg`, `kty`, `key_ops`(`["verify"]`). 소스는 공개 키에 `use: "sig"`와 `key_ops: ["verify"]`를 넣는다. ES256 키는 `kty: "EC"`, `crv: "P-256"`이 붙는다(JWK 표준 이름. 이 부분은 소스에서 직접 보지 못했다).
- **공개 키에 `alg`가 실제로 들어오는지는 소스로 확정하지 못했다**(소스는 공개 키를 만들 때 `alg`를 따로 넣지 않고, 개인 키에서 물려받는지는 확인하지 못했다). 문서 예시는 `alg`를 보여 준다. 그래서 규칙은: `alg`가 있으면 `ES256`이어야 하고, 없으면 `kty: "EC"`이고 `crv: "P-256"`인 키를 ES256으로 본다. 실제 응답을 보고 이 완화가 필요 없으면 `alg`만 보도록 조인다. **[확인 필요]**
- 인증: 문서 예시에 헤더가 없다. 스크립트는 같은 `apikey` 헤더를 함께 보낸다(있어도 해가 없다).

### 13.3 스크립트

- 코드: `api/scripts/auth-settings-rules.ts`(순수 함수 `evaluateAuthSettings`, `parseCheckEnv`), `api/scripts/check-auth-settings.ts`(전역 `fetch`, 10초 제한, dotenv 없음), 시험 `api/scripts/auth-settings-rules.spec.ts`.
- 환경변수(값은 명령에서 넘긴다): `CHECK_SUPABASE_URL`(`https://<ref>.supabase.co`), `CHECK_SUPABASE_PUBLISHABLE_KEY`(공개 키), `CHECK_EXPECT`(`dev` | `staging` | `prod`).
- 기대값: `dev`는 이메일 켬·휴대폰 끔·카카오 끔, `staging`·`prod`는 이메일 끔·휴대폰 켬·카카오 켬(출시 상태). 제공자를 하나씩 켜는 동안에는 선택 환경변수 `CHECK_EXPECT_PHONE`, `CHECK_EXPECT_KAKAO`(`true` | `false`)로 덮어쓴다. 익명 로그인은 항상 꺼져 있어야 하고 ES256 키가 하나 이상 있어야 한다.
- 출력은 문제 목록뿐이고(통과하면 한 줄), 문제가 있거나 가져오지 못하면 종료 코드 1이다. 키와 응답 본문은 출력하지 않는다.
