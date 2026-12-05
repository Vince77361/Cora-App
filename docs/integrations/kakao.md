# 카카오 로그인 — Supabase OAuth (1안)

- 확인한 날짜: 2026-12-06 (공식 문서와 공식 레포 소스를 읽어 확인했다. 카카오·Supabase로 나가는 실제 호출은 하지 않았다)
- 범위: Task 12(앱 쪽 코드). 카카오 디벨로퍼스 앱과 Supabase 제공자 설정은 소유자 준비 단계이고 아직 하지 않았다.
- 앱 잠금 버전(`app/pubspec.lock`): supabase_flutter 2.18.3, gotrue 2.27.3, app_links 7.2.2. Dart 소스는 태그 `gotrue-v2.27.3`, `supabase_flutter-v2.18.3`에서 읽었다.
- 표기: **확인** = 공식 문서나 공식 소스에서 직접 봄. **[확인 필요]** = 못 찾았거나 모호함(스테이징에서 한 번 관찰해야 한다).
- 서비스 이름과 SDK는 이 문서, 실제 어댑터 파일(`app/lib/features/auth/data/`), 환경변수 이름에만 나온다.
- 2안(카카오 네이티브 SDK로 카카오톡 앱 로그인 + `signInWithIdToken`)은 만들지 않았다. Supabase가 카카오 ID 토큰을 받는지는 확인하지 못했다 **[확인 필요]**. 카카오톡 앱 전환이 꼭 필요해지면 소유자와 정한다.

## 1. 흐름

```
앱 signInWithOAuth(kakao, redirectTo: cora://login-callback)
   └─ PKCE 검증값을 만들어 보안 저장소에 두고, 제공자 주소를 외부 브라우저로 연다
브라우저 ──▶ 카카오 로그인·동의 ──▶ https://<project-ref>.supabase.co/auth/v1/callback (Supabase)
Supabase ──▶ cora://login-callback?code=… ──▶ 앱 (supabase_flutter가 app_links로 받는다)
앱 exchangeCodeForSession(code) ──▶ 세션 ──▶ onAuthStateChange(signedIn)
```

- `signInWithOAuth`의 반환값은 "브라우저를 열었는가"뿐이다. 결과는 `onAuthStateChange`로 온다. 소스 주석: "The return value of this method is not the auth result … should be observed by setting a listener on [auth.onAuthStateChanged]." 확인 (supabase_flutter 2.18.3 `supabase_auth.dart`)
- 딥링크 처리: supabase_flutter가 내부에서 `app_links`의 `uriLinkStream`을 구독하고, 링크에 `access_token`, `code`, `error`, `error_code`, `error_description` 중 하나가 있으면 `getSessionFromUrl(uri)`를 부른다. 확인 (같은 파일 `_handleDeeplink`; README "supabase_flutter uses app_link internally to handle deep links." https://pub.dev/packages/supabase_flutter)
- 제공자가 거절하면 링크에 `error`(`code` 필드로), `error_code`(`statusCode` 필드로), `error_description`이 오고, SDK가 `AuthException`을 `onAuthStateChange`의 오류로 보낸다. **필드 뜻이 HTTP 오류와 반대다.** 확인 (gotrue 2.27.3 `getSessionFromUrl`)
- PKCE가 기본이다(`GoTrueClient.flowType` 기본값 `AuthFlowType.pkce`). 코드 검증값은 이 앱이 보안 저장소(Keychain/Keystore)에 둔다(Task 1). 확인
- 계정 연결은 없다: 휴대폰으로 가입한 사람이 카카오로 들어오면 다른 계정이 된다(소유자 결정 4).

## 2. 계정·키 이름

앱과 우리 서버에는 카카오 비밀값이 들어가지 않는다. 값은 소유자가 카카오 디벨로퍼스와 Supabase 대시보드(스테이징·운영 각각)에만 넣는다. 그래서 새 환경변수와 `api/.env.example` 항목은 없다.

| 어디서 | 무엇 | Supabase 입력란 |
|---|---|---|
| 카카오 디벨로퍼스 | 앱의 **REST API 키** | Kakao Client ID |
| 카카오 디벨로퍼스 | 카카오 로그인 **Client Secret 코드** | Kakao Client Secret |

- 비즈 앱 전환: `account_email` 동의항목은 비즈 앱만 가능하다고 문서에 있다. 이메일 없이 가면 전환은 필요 없다 **[확인 필요: 앱 심사·공개 요건은 카카오 문서로 따로 확인]**.
- 카카오 디벨로퍼스 앱, 비즈 앱 전환 여부, 동의항목, 키를 Supabase에 입력하는 일은 모두 소유자가 한다(Step 0).

## 3. 소유자가 할 설정 (스테이징·운영 각각)

출처: https://supabase.com/docs/guides/auth/social-login/auth-kakao 확인

1. **카카오 디벨로퍼스**
   - 카카오 로그인 사용 설정 State를 ON.
   - "App Settings > App > Platform Key"의 **Kakao Login Redirect URI**에 Supabase 콜백 주소 `https://<project-ref>.supabase.co/auth/v1/callback`을 넣는다(주소는 Supabase 대시보드 Authentication > Sign In / Providers > Kakao에서 복사).
   - 같은 Platform Key 설정에서 **Kakao Login Client Secret을 활성화**하고 코드를 발급한다.
   - 동의항목: `profile_nickname`, `profile_image`, `account_email`(선택).
2. **Supabase 대시보드**
   - Authentication > Sign In / Providers > Kakao를 켜고 Client ID(REST API 키)와 Client Secret(Client Secret 코드)을 넣는다.
   - **"Allow users without an email"을 켠다.** `account_email`은 비즈 앱 전용이라 이메일 없이 가는 것이 기본 가정이다. 이 설정이 꺼져 있으면 이메일 없는 카카오 사용자의 로그인이 실패한다. 확인
   - Authentication > URL Configuration > **Redirect URLs 허용 목록에 `cora://login-callback`을 넣는다.** 허용 목록에 없는 `redirectTo`를 Supabase가 어떻게 다루는지(기본 Site URL로 돌려보내는지)는 이번 조사에서 직접 확인하지 못했다. 목록에 넣어 두는 것이 안전하다 **[확인 필요]**.
3. 배포 직후 확인: `GET /auth/v1/settings`의 `external.kakao`가 `true`인지(Task 6의 `yarn check:auth-settings`가 본다). 확인
4. Supabase가 필수로 요구하는 최소 동의항목은 문서에 명시가 없다 **[확인 필요]**. 스테이징에서 `profile_nickname`만으로 로그인이 되는지 본다.

## 4. 앱에서 쓰는 것

| 무엇 | 값·동작 |
|---|---|
| 호출 | `GoTrueClient.signInWithOAuth(OAuthProvider.kakao, redirectTo: 'cora://login-callback', authScreenLaunchMode: LaunchMode.externalApplication)` |
| 돌려받는 주소 | `cora://login-callback?code=…` (PKCE) |
| 창 열기 방식 | 외부 브라우저. 앱 안의 브라우저 창은 커스텀 스킴 복귀 뒤에도 창이 앱 위에 남고, 사용자가 닫아도 앱이 알 방법이 없다. 외부 브라우저는 앱이 백그라운드로 갔다 돌아올 때 생명주기 사건이 나와서 취소를 알아챌 수 있다. |
| iOS | `app/ios/Runner/Info.plist`의 `CFBundleURLTypes`에 스킴 `cora` |
| Android | `app/android/app/src/main/AndroidManifest.xml`의 `MainActivity`에 `VIEW` + `BROWSABLE` 인텐트 필터, `scheme=cora`, `host=login-callback` |
| 라우터 | go_router의 `onEnter`가 `cora://login-callback…`를 막아 이동하지 않는다(없는 경로로 보면 `onException`이 첫 화면으로 되돌려 쌓인 화면이 사라진다) |

- 플랫폼 설정의 정확한 스니펫은 supabase_flutter 문서가 app_links 안내로 넘기고, 문서 문장으로는 확인하지 못했다. 커스텀 스킴이 두 플랫폼에서 된다는 것만 app_links 문서로 확인했다(https://pub.dev/packages/app_links). 실기기에서 한 번 확인한다 **[확인 필요]**.
- iOS는 이 프로젝트가 UIScene(`SceneDelegate`)을 쓴다. app_links 7.2.2가 이 구성에서 `cora://` 링크를 받는지 실기기에서 확인한다 **[확인 필요]**.

## 5. 오류와 취소

SDK는 사용자가 로그인 창을 닫은 것을 알려 주지 않는다(코드에 취소 경로가 없다 — 소스에서 도출한 해석이다). 어댑터(`SupabaseSignInAdapter`)는 다음 넷 중 먼저 오는 것으로 끝낸다.

| 상황 | 결과 |
|---|---|
| `signedIn` 사건 | 정상 종료. 라우터가 세션을 보고 화면을 옮긴다. |
| 딥링크 오류 중 `error=access_denied`이고 `error_code`가 없음 | 취소로 본다. 안내 없이 끝나 버튼이 다시 켜진다. **[확인 필요: 제공자 화면에서 취소했을 때 실제 링크를 스테이징에서 관찰]** |
| 그 밖의 딥링크 오류 | `AuthFailure.unknown(<error_code 또는 error>)`. 설명(`error_description`)은 이메일이 섞일 수 있어 버린다. 화면은 "잠시 후 다시 시도해 주세요." |
| 앱이 백그라운드로 갔다 돌아온 뒤 5초 동안 세션이 없음 | 취소로 본다(안내 없음). 5초는 돌아오는 순간 시작되는 코드 교환 요청이 끝날 시간이다. 취소로 잘못 보고 끝낸 뒤에 세션이 생겨도 라우터가 세션을 보고 화면을 옮기므로 사용자는 로그인된다. |
| 어느 신호도 없음 | 열고 5분 뒤 안내 없이 끝낸다(영원히 기다리지 않는다). |
| 창을 열지 못함(`launchUrl`이 `false`) | `AuthFailure.unknown('oauth_not_launched')` |

- 다시 시도해도 되는 것: 모두. 카카오 로그인은 멱등 키가 필요한 요청이 아니다(코드 교환은 PKCE 검증값으로 한 번만 쓰인다).
- 정지된 사용자(`user_banned`)는 휴대폰 인증번호 확인에서도 403으로 오지만 인증번호가 틀린 것이 아니다. 어댑터가 별도 코드로 올려 보낸다(Task 11 검토 반영).

## 6. 한도와 요금

- 카카오 로그인 자체의 요금은 문서에서 확인하지 못했다 **[확인 필요]**. 호출 한도(일일 쿼터)도 마찬가지다.
- Supabase 쪽 소셜 로그인 한도는 이 문서 범위 밖이다(`supabase-auth.md`의 요청 제한 참고).

## 7. 개인정보 국외 이전 여부

- 카카오에서 Supabase로 가는 항목: 카카오 회원번호(식별자), 닉네임(`profile_nickname`), 프로필 사진(`profile_image`), 동의했다면 이메일(`account_email`). 어떤 필드가 Supabase 사용자 메타데이터에 저장되는지는 문서에 목록이 없다 **[확인 필요]**.
- Supabase 프로젝트의 서버 위치(리전)는 소유자가 정한 뒤 개인정보처리방침에 적는다. 카카오는 국내 사업자다.
- 앱과 우리 서버는 카카오 토큰을 쓰지 않는다(API는 Supabase 세션 토큰만 본다). SDK가 세션에 제공자 토큰(`provider_token`)을 실어 줄 수 있는지는 확인하지 못했다 **[확인 필요]**. 로그에 남기지 않는 것: 로그인 주소의 `code`, 토큰.

## 8. 스테이징 확인 목록 (소유자 준비 후)

테스트 환경은 스테이징 Supabase와 카카오 디벨로퍼스 앱이다. 카카오는 공개된 테스트 계정이 없어서 소유자가 쓰는 카카오 계정(테스트용으로 따로 만든 계정을 권한다)으로 확인한다. 그 계정의 이메일·닉네임은 어디에도 적지 않는다.

1. 소유자 준비(3장)를 마친다: 카카오 앱의 Redirect URI와 Client Secret, 동의항목, Supabase의 Kakao 제공자·"Allow users without an email"·Redirect URLs 허용 목록.
2. `GET /auth/v1/settings`의 `external.kakao`가 `true`인지 본다(`yarn check:auth-settings`).
3. 실기기 두 대(iOS와 Android 각 한 대)에서 E1의 카카오 버튼 → 카카오 로그인·동의 → 앱 복귀 → A1.
4. 앱을 완전히 종료했다 다시 켜도 세션이 유지되어 로그인 화면을 거치지 않는다.
5. 로그아웃하면 E1로 돌아가고, 다시 카카오로 들어오면 같은 계정이다(휴대폰 계정과는 별개의 계정이다 — 소유자 결정 4).
6. 취소: 카카오 화면에서 창을 닫고 돌아오면 안내 없이 버튼이 다시 켜진다. 제공자 화면에서 "취소"를 눌렀을 때 앱으로 오는 실제 링크(`error`, `error_code` 유무)를 관찰해 `_isUserDeclined`를 좁힌다. `error_code`가 붙어 오면 취소가 "잠시 후 다시 시도해 주세요."로 보이므로 어댑터를 고쳐야 한다.
7. iOS: Safari에서 `cora://`로 돌아올 때의 "Cora에서 열겠습니까?" 확인창이 나오는지, UIScene 구성에서 링크가 앱에 닿는지 본다. Android: Chrome이 서버 리다이렉트로 가는 커스텀 스킴 이동을 막지 않는지 본다(Android 14 이후).
8. 앱이 꺼진 상태에서 브라우저가 `cora://login-callback?code=…`로 앱을 깨울 때(콜드 스타트) 빈 화면 없이 로그인 화면 또는 홈으로 가는지 본다. (라우터 테스트로는 확인했고 실기기로 한 번 더 본다.)
9. 허용 목록에서 `cora://login-callback`을 빼면 어떻게 되는지 한 번 시험해 3장의 [확인 필요]를 닫는다.
