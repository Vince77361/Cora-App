import 'package:supabase_flutter/supabase_flutter.dart'
    show GoTrueClient, OtpType, UserAttributes;

/// 국내 번호 `01000000003`을 Supabase가 받는 국제 형식 `+821000000003`으로 바꾼다.
/// 앞의 0은 국가번호 뒤에서 빠진다.
String toE164Kr(String phoneDigits) => '+82${phoneDigits.substring(1)}';

/// Supabase가 저장한 번호(`821000000003`, 앞의 `+`는 저장하지 않는다. `+821000000003`도 받는다)를
/// 앱이 다루는 `01000000003`으로 되돌린다. 한국 번호 모양이 아니면 null.
String? fromE164Kr(String? stored) {
  if (stored == null) return null;
  final digits = stored.startsWith('+') ? stored.substring(1) : stored;
  if (!digits.startsWith('82') || digits.length != 12) return null;
  return '0${digits.substring(2)}';
}

/// 로그인한 사용자의 휴대폰 번호를 Supabase Auth로 바꾸는 코드.
///
/// `SupabaseSignInAdapter`가 이 클래스로 번호 바꾸기를 한다. 개발의 가짜 로그인 어댑터는
/// 이 클래스 대신 가짜 번호 바꾸기를 쓴다. 실제 문자 확인은 스테이징에서 소유자 휴대폰으로 한다.
class SupabasePhoneChange {
  SupabasePhoneChange(this._auth);

  final GoTrueClient _auth;

  /// 새 번호로 인증번호 문자를 보낸다. 번호는 확인이 끝나야 바뀐다.
  Future<void> request(String phoneDigits) async {
    await _auth.updateUser(UserAttributes(phone: toE164Kr(phoneDigits)));
  }

  /// 문자로 받은 인증번호로 번호 바꾸기를 마친다. 틀리면 SDK의 `AuthException`이 올라가고,
  /// 저장소가 `AuthFailure`로 바꾼다.
  Future<void> confirm(String phoneDigits, String code) async {
    await _auth.verifyOTP(
      type: OtpType.phoneChange,
      phone: toE164Kr(phoneDigits),
      token: code,
    );
  }
}
