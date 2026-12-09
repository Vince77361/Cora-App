import 'dart:async';

import 'package:flutter/widgets.dart' show AppLifecycleState;
import 'package:supabase_flutter/supabase_flutter.dart'
    show
        AuthApiException,
        AuthChangeEvent,
        AuthException,
        GoTrueClient,
        OAuthProvider,
        OtpType,
        User;

import '../domain/auth_repository.dart';
import 'login_callback_link.dart';
import 'oauth_launcher.dart';
import 'sign_in_adapter.dart';
import 'supabase_failures.dart';
import 'supabase_phone_change.dart';

/// 실제 로그인 어댑터. 휴대폰 OTP는 Supabase Auth가 인증번호를 만들고 확인하며, 문자는
/// Supabase가 서버의 Send SMS Hook을 불러 보낸다. 앱은 번호와 인증번호만 Supabase에 넘긴다
/// (`docs/integrations/supabase-auth.md`).
///
/// 오류는 이 어댑터가 `AuthFailure`로 바꿔 던진다. 메시지(번호가 섞일 수 있다)는 담지 않고 코드만 남긴다.
/// 카카오는 Supabase OAuth(PKCE)로 한다. 네이버는 Task 13이 이 자리를 채운다. 그 전에는 설정되지 않은 것으로 돌려보낸다.
class SupabaseSignInAdapter implements SignInAdapter {
  SupabaseSignInAdapter(
    GoTrueClient auth, {
    OAuthLauncher? launcher,
    this._lifecycle = const WidgetsLifecycleSignal(),
    this._timer = Timer.new,
    this.cancelGrace = const Duration(seconds: 5),
    this.maxOAuthWait = const Duration(minutes: 5),
  }) : _auth = auth,
       _phoneChange = SupabasePhoneChange(auth),
       _launcher = launcher ?? SupabaseOAuthLauncher(auth);

  final GoTrueClient _auth;
  final SupabasePhoneChange _phoneChange;
  final OAuthLauncher _launcher;
  final AppLifecycleSignal _lifecycle;
  final OneShotTimer _timer;

  /// 앱이 브라우저에서 돌아온 뒤 세션이 생기기를 기다리는 시간. 돌아오는 순간 딥링크의 코드 교환(요청 한 번)이
  /// 막 시작된 참이라서, 바로 취소로 보지 않고 이만큼 기다린다. 짧게 잡은 이유는 취소한 사용자가 버튼이 다시
  /// 켜지기를 오래 기다리지 않게 하려는 것이다. 취소로 잘못 본 뒤에 세션이 생겨도 라우터가 세션을 보고 화면을
  /// 옮기므로 사용자는 로그인된다.
  final Duration cancelGrace;

  /// 아무 신호도 없을 때 로그인을 기다리는 최대 시간. 지나면 안내 없이 끝낸다(영원히 기다리지 않는다).
  final Duration maxOAuthWait;

  /// Supabase 대시보드의 Redirect URLs 허용 목록과 두 플랫폼의 URL 스킴 설정에 같은 값이 있어야 한다.
  /// 돌아오는 링크를 받는 술어(`isLoginCallbackLink`)도 같은 주소만 받는다.
  static const loginCallback = loginCallbackUri;

  // 앱이 받는 번호는 010 휴대폰뿐이다(E2가 010을 미리 채운다). 다른 모양이 SDK까지 가면 엉뚱한 번호로 문자가 나간다.
  static final _phonePattern = RegExp(r'^010\d{8}$');

  @override
  Future<void> requestPhoneCode(String phoneDigits) => _run(() async {
    _checkPhone(phoneDigits);
    await _auth.signInWithOtp(phone: toE164Kr(phoneDigits));
  });

  @override
  Future<void> verifyPhoneCode({
    required String phoneDigits,
    required String code,
  }) => _run(() async {
    _checkPhone(phoneDigits);
    await _auth.verifyOTP(
      type: OtpType.sms,
      phone: toE164Kr(phoneDigits),
      token: code,
    );
  }, verifyingCode: true);

  @override
  Future<void> signInWithKakao() =>
      _run(() => _signInWithOAuth(OAuthProvider.kakao));

  @override
  Future<void> signInWithNaver() =>
      Future.error(const AuthFailure.unknown('not_configured'));

  @override
  String? phoneOf(User user) => fromE164Kr(user.phone);

  @override
  Future<void> requestPhoneChange(User user, String phoneDigits) =>
      _run(() async {
        _checkNewPhone(user, phoneDigits);
        await _phoneChange.request(phoneDigits);
      });

  @override
  Future<void> confirmPhoneChange(
    User user, {
    required String phoneDigits,
    required String code,
  }) => _run(() async {
    _checkNewPhone(user, phoneDigits);
    await _phoneChange.confirm(phoneDigits, code);
  }, verifyingCode: true);

  /// 로그인 창을 열고 세션이 생길 때까지 기다린다. 끝나는 경우는 넷이다.
  ///
  /// 1. `signedIn` 사건: 딥링크로 돌아와 SDK가 코드를 교환했다. 성공이라 그냥 돌아간다(라우터가 화면을 옮긴다).
  /// 2. 스트림 오류: 딥링크에 `error`가 실려 왔다. 사용자가 제공자 화면에서 거절한 경우(`access_denied`,
  ///    `error_code` 없음)는 취소로, 나머지는 [AuthFailure]로 던진다.
  /// 3. 취소 짐작: 앱이 브라우저로 나갔다 돌아온 뒤 [cancelGrace] 동안 세션이 없다. SDK는 사용자가 창을
  ///    닫은 것을 알리지 않아서(반환값은 "열었는가"뿐) 앱의 복귀로 짐작한다. 오류 없이 끝나 버튼이 다시 켜진다.
  /// 4. 상한: 아무 신호가 없어도 [maxOAuthWait] 뒤에는 취소처럼 끝낸다.
  Future<void> _signInWithOAuth(OAuthProvider provider) async {
    final outcome = Completer<void>();
    // 창을 여는 동안(launch가 돌아오기 전) 딥링크 오류가 먼저 오면 아직 아무도 이 Future를 기다리지 않는다.
    // 그때 처리되지 않은 오류로 보고되지 않게 미리 처리된 것으로 표시한다. 아래 `await`는 오류를 그대로 던진다.
    final waiting = outcome.future..ignore();
    void finish([Object? error, StackTrace? stackTrace]) {
      if (outcome.isCompleted) return;
      if (error == null) {
        outcome.complete();
      } else {
        outcome.completeError(error, stackTrace);
      }
    }

    // onAuthStateChange는 구독하는 순간 마지막 사건(값이나 오류)을 다시 흘려보낸다(ReplaySubject). 앞선 시도의
    // 오류가 이번 시도의 실패로 읽히지 않게, 다시 흘려보내기가 끝날 때까지(아래 한 번의 이벤트 루프) 오는 것은 버린다.
    var replaying = true;
    final authSubscription = _auth.onAuthStateChange.listen(
      (state) {
        if (replaying) return;
        if (state.event == AuthChangeEvent.signedIn && state.session != null) {
          finish();
        }
      },
      onError: (Object error, StackTrace stackTrace) {
        if (replaying) return;
        if (_isUserDeclined(error)) return finish();
        finish(_oauthFailure(error), stackTrace);
      },
    );

    // 앱이 브라우저로 나갔다가 돌아오는 것을 본다. 창을 여는 동안 이미 나갈 수 있어서 열기 전에 구독한다.
    var leftApp = false;
    Timer? graceTimer;
    final lifecycleSubscription = _lifecycle.changes.listen((state) {
      if (state == AppLifecycleState.hidden ||
          state == AppLifecycleState.paused) {
        // 다시 브라우저로 나갔다면 아직 로그인 중이다. 마지막 복귀부터 다시 센다.
        leftApp = true;
        graceTimer?.cancel();
      } else if (state == AppLifecycleState.resumed && leftApp) {
        graceTimer?.cancel();
        graceTimer = _timer(cancelGrace, finish);
      }
    });

    Timer? maxTimer;
    try {
      await Future<void>.delayed(Duration.zero);
      replaying = false;
      await _launcher.launch(provider, redirectTo: loginCallback);
      maxTimer = _timer(maxOAuthWait, finish);
      await waiting;
    } finally {
      graceTimer?.cancel();
      maxTimer?.cancel();
      await lifecycleSubscription.cancel();
      await authSubscription.cancel();
    }
  }

  /// 사용자가 제공자 화면에서 로그인을 거절했는가. 딥링크의 `error=access_denied`만 있고 이유(`error_code`)가
  /// 없을 때다. 이유가 있으면(가입 불가·정지 등) 실패로 알린다.
  /// [확인 필요] 제공자 화면 취소 때 Supabase가 붙이는 실제 쿼리를 스테이징에서 관찰해 좁힌다.
  bool _isUserDeclined(Object error) =>
      error.runtimeType == AuthException &&
      (error as AuthException).code == 'access_denied' &&
      error.statusCode == null;

  /// 딥링크 오류는 `AuthException(statusCode: error_code, code: error)`로 온다. HTTP 오류와 두 필드의 뜻이
  /// 다르다. 더 구체적인 `error_code`를 코드로 남기고, 설명(이메일 등이 섞일 수 있다)은 버린다.
  AuthFailure _oauthFailure(Object error) {
    if (error.runtimeType == AuthException) {
      final exception = error as AuthException;
      return AuthFailure.unknown(
        exception.statusCode ?? exception.code ?? 'oauth_error',
      );
    }
    return toAuthFailure(error);
  }

  void _checkPhone(String phoneDigits) {
    if (!_phonePattern.hasMatch(phoneDigits)) {
      throw const AuthFailure.unknown('invalid_phone');
    }
  }

  void _checkNewPhone(User user, String phoneDigits) {
    _checkPhone(phoneDigits);
    if (phoneDigits == phoneOf(user)) {
      throw const AuthFailure.unknown('same_phone');
    }
  }

  Future<void> _run(
    Future<void> Function() action, {
    bool verifyingCode = false,
  }) async {
    try {
      await action();
    } catch (error, stackTrace) {
      final failure = verifyingCode && _isBadCode(error)
          ? const AuthFailure.invalidCode()
          : toAuthFailure(error);
      Error.throwWithStackTrace(failure, stackTrace);
    }
  }

  /// 인증번호 확인이 "만료됐거나 틀렸다"는 뜻으로 거절됐는가.
  ///
  /// 만료는 문서가 정한 코드 `otp_expired`다. **틀린 번호의 전용 코드는 문서에 없다 [확인 필요]**
  /// (`mfa_verification_failed`는 MFA 전용). 그래서 알려진 후보(`otp_expired`, `invalid_credentials`)와
  /// 확인 요청의 403(`user_banned` 제외)을 모두 틀린 번호로 본다. 스테이징에서 실제 `code`를 관찰해 좁힌다.
  /// 속도 제한(429)은 여기서 가려내지 않고 `toAuthFailure`가 따로 다룬다.
  bool _isBadCode(Object error) {
    if (error is! AuthApiException) return false;
    if (isRateLimited(error)) return false;
    // 정지된 사용자도 403이지만 인증번호가 틀린 것이 아니다. 자기 코드로 올려 보낸다.
    if (error.code == 'user_banned') return false;
    return error.code == 'otp_expired' ||
        error.code == 'invalid_credentials' ||
        error.statusCode == '403';
  }
}
