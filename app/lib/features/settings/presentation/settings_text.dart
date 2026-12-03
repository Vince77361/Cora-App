import '../../../core/phone/phone_format.dart';
import '../../onboarding/domain/user_role.dart';
import '../domain/settings_summary.dart';

/// 설정(E4)의 문구. 캔버스 `NSettings` 그대로다. 캔버스에 없는 것은 `[제안]`으로 표시했다.
abstract final class SettingsText {
  static const title = '설정';
  static const editProfile = '프로필 수정';

  static const sectionAccount = '계정';
  static const sectionCollab = '협업';
  static const sectionHelp = '도움';

  static const rowRole = '역할 전환';
  static const rowInstagram = '연결된 계정';
  static const rowPhone = '휴대폰 번호';
  static const rowNotifications = '알림';
  static const rowWallet = '정산 계좌와 내역';
  static const rowHelp = '고객센터';
  static const rowLegal = '약관과 개인정보';

  static const instagramValue = '인스타그램';
  static const signOut = '로그아웃';
  static const withdraw = '회원 탈퇴';
  static const divider = '|';

  /// [제안] 연결하지 않은 인스타그램, 등록하지 않은 번호·정산 계좌의 값. 캔버스는 등록된 모습만 그린다.
  static const instagramEmpty = '연결하기';
  static const register = '등록하기';

  /// [제안] 휴대폰 번호를 바꾸고 돌아왔을 때의 3초 안내.
  static const phoneChanged = '휴대폰 번호를 바꿨어요.';

  /// 기존 불러오기 실패 화면의 문구 모양을 따른다.
  static const loadFailed = '설정을 불러오지 못했어요';
}

/// 줄이 가는 곳을 가리키는 이름. 화면이 이 이름으로 길을 고른다.
enum SettingsRowId {
  role,
  instagram,
  phone,
  notifications,
  wallet,
  keep,
  help,
  legal,
}

/// 설정 목록의 한 줄. [value]가 없으면 제목과 화살표만 보인다.
class SettingsRow {
  const SettingsRow(this.id, this.title, [this.value]);

  final SettingsRowId id;
  final String title;
  final String? value;
}

class SettingsSection {
  const SettingsSection(this.title, this.rows);

  final String title;
  final List<SettingsRow> rows;
}

/// 설정 화면의 묶음과 줄(캔버스 순서). 인스타그램 연결과 정산 계좌는 크리에이터에게만 있다.
/// [phoneDigits]는 로그인한 번호(하이픈 없는 11자리)이고, 없으면 `등록하기`가 보인다.
List<SettingsSection> rowsFor(
  SettingsSummary s, {
  required String? phoneDigits,
}) {
  final creator = s.role == UserRole.creator;
  final payout = s.payoutAccount;
  final phone = phoneDigits == null || phoneDigits.isEmpty
      ? null
      : maskPhone(phoneDigits);
  return [
    SettingsSection(SettingsText.sectionAccount, [
      SettingsRow(SettingsRowId.role, SettingsText.rowRole, s.roleLabel),
      if (creator)
        SettingsRow(
          SettingsRowId.instagram,
          SettingsText.rowInstagram,
          s.instagramHandle == null
              ? SettingsText.instagramEmpty
              : SettingsText.instagramValue,
        ),
      SettingsRow(
        SettingsRowId.phone,
        SettingsText.rowPhone,
        phone ?? SettingsText.register,
      ),
    ]),
    SettingsSection(SettingsText.sectionCollab, [
      SettingsRow(
        SettingsRowId.notifications,
        SettingsText.rowNotifications,
        '${s.notificationsOn}개 켜짐',
      ),
      if (creator)
        SettingsRow(
          SettingsRowId.wallet,
          SettingsText.rowWallet,
          payout == null
              ? SettingsText.register
              : '${payout.bankName} ****${_last2(payout.accountLast4)}',
        ),
      SettingsRow(SettingsRowId.keep, s.keepLabel, '${s.keepCount}'),
    ]),
    const SettingsSection(SettingsText.sectionHelp, [
      SettingsRow(SettingsRowId.help, SettingsText.rowHelp),
      SettingsRow(SettingsRowId.legal, SettingsText.rowLegal),
    ]),
  ];
}

/// 계좌 뒤 네 자리 중 마지막 두 자리. 네 자리가 안 되면 있는 만큼 보인다.
String _last2(String last4) =>
    last4.length <= 2 ? last4 : last4.substring(last4.length - 2);
