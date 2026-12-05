import 'package:supabase_flutter/supabase_flutter.dart' show User;

/// "어떻게 로그인하는가"만 맡는 어댑터. 세션을 지키고 갱신하고 지우는 일은
/// `SupabaseAuthRepository`가 하고, 이 어댑터는 로그인 한 번이 성공하면 Supabase에
/// 세션이 생기게 하는 데까지만 책임진다.
///
/// 가짜 구현(`FakeSignInAdapter`)과 실제 구현(`SupabaseSignInAdapter`: 휴대폰 OTP, 카카오·네이버는 이어서)이
/// 같은 자리에 들어간다. 화면과 저장소는 어느 쪽인지 모른다.
///
/// 실패는 `AuthFailure`로 던져도 되고, SDK 오류를 그대로 던져도 저장소가 `AuthFailure`로
/// 바꾼다.
abstract class SignInAdapter {
  Future<void> requestPhoneCode(String phoneDigits);

  Future<void> verifyPhoneCode({
    required String phoneDigits,
    required String code,
  });

  Future<void> signInWithKakao();

  Future<void> signInWithNaver();

  /// [user]의 휴대폰 번호(하이픈 없는 11자리). 휴대폰으로 로그인한 계정이 아니면 null.
  String? phoneOf(User user);

  /// [user]의 번호를 [phoneDigits]로 바꾸려고 인증번호를 보낸다. 지금 번호와 같으면
  /// `AuthFailure.unknown('same_phone')`, 받을 수 없는 번호면 `invalid_phone`.
  Future<void> requestPhoneChange(User user, String phoneDigits);

  /// 인증번호를 확인하고 [user]의 번호를 [phoneDigits]로 바꾼다. 틀리면 `AuthFailure.invalidCode`.
  Future<void> confirmPhoneChange(
    User user, {
    required String phoneDigits,
    required String code,
  });
}
