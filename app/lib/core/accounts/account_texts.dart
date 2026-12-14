import '../../features/onboarding/domain/user_role.dart';

/// 계정 전환의 문구. 설계·시안이 없는 화면이라 소유자 요청(2026-12-14)의 문구를 그대로 쓴다.
abstract final class AccountTexts {
  /// 설정과 프로필 메뉴의 줄, 그리고 시트 제목.
  static const switchTitle = '계정 전환';

  /// 시트의 마지막 줄.
  static const addAccount = '다른 계정으로 로그인';

  /// 로그인 첫 화면의 작은 제목.
  static const continueAs = '저장된 계정으로 계속하기';

  /// 저장된 계정의 세션이 끝나 못 바꿨을 때(토스트).
  static const reloginNeeded = '다시 로그인해 주세요.';

  /// 네트워크 등으로 못 바꿨을 때(토스트). 계정은 목록에 그대로 있다.
  static const tryLater = '잠시 후 다시 시도해 주세요.';

  static const roleStore = '광고주';
  static const roleCreator = '크리에이터';
  static const roleUnknown = '역할 미정';

  /// 번호로 로그인하지 않은 계정은 가릴 번호가 없다.
  static const noPhone = '번호 없는 계정';

  static const currentAccount = '지금 계정';

  static String roleLabel(UserRole? role) => switch (role) {
    UserRole.store => roleStore,
    UserRole.creator => roleCreator,
    null => roleUnknown,
  };
}
