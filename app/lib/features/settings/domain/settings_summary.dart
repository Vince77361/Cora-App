import '../../onboarding/domain/user_role.dart';

/// 설정 맨 위 프로필 카드. 사진은 없을 수 있다.
class SettingsCard {
  const SettingsCard({
    required this.name,
    required this.subtitle,
    this.photoUrl,
  });

  final String name;

  /// 카드 이름 아래 한 줄(예: `크리에이터 · @min.closet`). 서버가 만들어 내려 준다.
  final String subtitle;
  final String? photoUrl;
}

/// 정산 계좌의 줄에 보일 만큼만. 계좌 전체 번호는 앱으로 내려오지 않는다.
class SettingsPayout {
  const SettingsPayout({required this.bankName, required this.accountLast4});

  final String bankName;
  final String accountLast4;
}

/// `GET /me/settings`가 주는 설정 화면의 값 모음(서버 모델과 같은 칸).
class SettingsSummary {
  const SettingsSummary({
    required this.role,
    required this.roleLabel,
    required this.card,
    required this.notificationsOn,
    required this.keepCount,
    required this.keepLabel,
    this.instagramHandle,
    this.payoutAccount,
  });

  final UserRole role;

  /// `역할 전환` 줄의 값(`크리에이터`, `광고주`).
  final String roleLabel;
  final SettingsCard card;

  /// 인스타그램 연결 여부만 쓴다. 광고주에게는 없다.
  final String? instagramHandle;

  /// 켜 둔 알림 갈래의 수.
  final int notificationsOn;

  /// 정산 계좌. 크리에이터만 있고, 등록하지 않았으면 null.
  final SettingsPayout? payoutAccount;
  final int keepCount;

  /// 보관함 줄의 이름. 역할에 따라 서버가 정한다(`다시 만나고 싶은 광고주` 등).
  final String keepLabel;
}
