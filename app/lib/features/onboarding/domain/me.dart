import 'user_role.dart';

/// 동의가 필요한 까닭(서버 `consentReason`). 앱은 [first]를 화면 없이 기록하고(A안), [versionChanged]만 동의 화면을 띄운다.
enum ConsentReason {
  /// 동의 기록이 하나도 없는 첫 로그인.
  first,

  /// 예전에 동의했지만 약관·방침의 현재 버전은 아직이다(또는 나중에 켠 만 14세 확인이 남았다).
  versionChanged,
}

/// 로그인한 사용자 자신의 정보. 불변 값이다.
class Me {
  const Me({
    required this.id,
    required this.role,
    this.consentRequired = false,
    this.consentReason,
    this.ageConfirmationRequired = false,
  });

  final String id;

  /// 아직 역할을 고르지 않은 사용자는 null이다.
  final UserRole? role;

  /// 현재 버전의 약관·방침(과 만 14세 확인)에 동의하지 않았다. true인 동안 서버는 기능 요청을 403으로 막으므로
  /// 라우터가 동의 화면 밖으로 보내지 않는다.
  final bool consentRequired;

  /// [consentRequired]일 때의 까닭. 알 수 없는 값이면 화면을 띄우는 쪽([ConsentReason.versionChanged])으로 읽는다.
  final ConsentReason? consentReason;

  /// 만 14세 이상 확인을 지금 받아야 한다(서버가 `REQUIRE_AGE_14`와 기록 여부로 정한다).
  final bool ageConfirmationRequired;

  @override
  bool operator ==(Object other) =>
      other is Me &&
      other.id == id &&
      other.role == role &&
      other.consentRequired == consentRequired &&
      other.consentReason == consentReason &&
      other.ageConfirmationRequired == ageConfirmationRequired;

  @override
  int get hashCode => Object.hash(
    id,
    role,
    consentRequired,
    consentReason,
    ageConfirmationRequired,
  );

  @override
  String toString() =>
      'Me(id: $id, role: $role, consentRequired: $consentRequired, '
      'consentReason: $consentReason, ageConfirmationRequired: $ageConfirmationRequired)';
}
