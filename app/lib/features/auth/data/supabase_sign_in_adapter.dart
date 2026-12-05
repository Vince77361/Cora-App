import 'package:supabase_flutter/supabase_flutter.dart'
    show AuthApiException, GoTrueClient, OtpType, User;

import '../domain/auth_repository.dart';
import 'sign_in_adapter.dart';
import 'supabase_failures.dart';
import 'supabase_phone_change.dart';

/// 실제 로그인 어댑터. 휴대폰 OTP는 Supabase Auth가 인증번호를 만들고 확인하며, 문자는
/// Supabase가 서버의 Send SMS Hook을 불러 보낸다. 앱은 번호와 인증번호만 Supabase에 넘긴다
/// (`docs/integrations/supabase-auth.md`).
///
/// 오류는 이 어댑터가 `AuthFailure`로 바꿔 던진다. 메시지(번호가 섞일 수 있다)는 담지 않고 코드만 남긴다.
/// 카카오·네이버는 Task 12·13이 이 자리를 채운다. 그 전에는 설정되지 않은 것으로 돌려보낸다.
class SupabaseSignInAdapter implements SignInAdapter {
  SupabaseSignInAdapter(GoTrueClient auth)
    : _auth = auth,
      _phoneChange = SupabasePhoneChange(auth);

  final GoTrueClient _auth;
  final SupabasePhoneChange _phoneChange;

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
      Future.error(const AuthFailure.unknown('not_configured'));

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
  /// 확인 요청의 403을 모두 틀린 번호로 본다. 스테이징에서 실제 `code`를 관찰해 좁힌다.
  /// 속도 제한(429)은 여기서 가려내지 않고 `toAuthFailure`가 따로 다룬다.
  bool _isBadCode(Object error) {
    if (error is! AuthApiException) return false;
    if (isRateLimited(error)) return false;
    return error.code == 'otp_expired' ||
        error.code == 'invalid_credentials' ||
        error.statusCode == '403';
  }
}
