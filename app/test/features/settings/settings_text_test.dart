import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/settings/domain/settings_summary.dart';
import 'package:cora/features/settings/presentation/settings_text.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_settings_repository.dart';

List<(SettingsRowId, String, String?)> _flat(List<SettingsSection> sections) =>
    [
      for (final s in sections)
        for (final r in s.rows) (r.id, r.title, r.value),
    ];

void main() {
  test('builds the creator rows in canvas order', () {
    final sections = rowsFor(creatorSummary, phoneDigits: '01000000003');

    expect(sections.map((s) => s.title), ['계정', '협업', '도움']);
    expect(_flat(sections), [
      (SettingsRowId.role, '역할 전환', '크리에이터'),
      (SettingsRowId.instagram, '연결된 계정', '인스타그램'),
      (SettingsRowId.phone, '휴대폰 번호', '010-****-0003'),
      (SettingsRowId.notifications, '알림', '4개 켜짐'),
      (SettingsRowId.wallet, '정산 계좌와 내역', '국민 ****12'),
      (SettingsRowId.keep, '다시 만나고 싶은 광고주', '3'),
      (SettingsRowId.help, '고객센터', null),
      (SettingsRowId.legal, '약관과 개인정보', null),
    ]);
  });

  test('drops instagram and payout rows for advertisers', () {
    final sections = rowsFor(storeSummary, phoneDigits: '01000000003');

    expect(_flat(sections).map((r) => r.$1), [
      SettingsRowId.role,
      SettingsRowId.phone,
      SettingsRowId.notifications,
      SettingsRowId.keep,
      SettingsRowId.help,
      SettingsRowId.legal,
    ]);
    // 보관함 줄의 이름은 서버가 역할에 맞춰 보낸 그대로다.
    expect(
      _flat(sections).firstWhere((r) => r.$1 == SettingsRowId.keep).$2,
      '다시 만나고 싶은 크리에이터',
    );
    expect(
      _flat(sections).firstWhere((r) => r.$1 == SettingsRowId.role).$3,
      '광고주',
    );
  });

  test('shows register when phone or account is missing', () {
    const summary = SettingsSummary(
      role: UserRole.creator,
      roleLabel: '크리에이터',
      card: SettingsCard(name: '서윤', subtitle: '크리에이터'),
      notificationsOn: 0,
      keepCount: 0,
      keepLabel: '다시 만나고 싶은 광고주',
    );

    final rows = _flat(rowsFor(summary, phoneDigits: null));

    String? valueOf(SettingsRowId id) => rows.firstWhere((r) => r.$1 == id).$3;
    expect(valueOf(SettingsRowId.phone), '등록하기');
    expect(valueOf(SettingsRowId.wallet), '등록하기');
    expect(valueOf(SettingsRowId.instagram), '연결하기');
    expect(valueOf(SettingsRowId.notifications), '0개 켜짐');
  });

  test('shows the last two digits of the account', () {
    const summary = SettingsSummary(
      role: UserRole.creator,
      roleLabel: '크리에이터',
      card: SettingsCard(name: '서윤', subtitle: '크리에이터'),
      notificationsOn: 1,
      payoutAccount: SettingsPayout(bankName: '신한', accountLast4: '9876'),
      keepCount: 0,
      keepLabel: '다시 만나고 싶은 광고주',
    );

    final rows = _flat(rowsFor(summary, phoneDigits: '01000000003'));

    expect(
      rows.firstWhere((r) => r.$1 == SettingsRowId.wallet).$3,
      '신한 ****76',
    );
  });
}
