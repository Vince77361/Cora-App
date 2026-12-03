import 'dart:async';

import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/settings/domain/settings_repository.dart';
import 'package:cora/features/settings/domain/settings_summary.dart';

/// 캔버스 NSettings의 크리에이터 값(이름·번호는 시험용 가짜).
const creatorSummary = SettingsSummary(
  role: UserRole.creator,
  roleLabel: '크리에이터',
  card: SettingsCard(name: '서윤', subtitle: '크리에이터 · @seoyun'),
  instagramHandle: 'seoyun',
  notificationsOn: 4,
  payoutAccount: SettingsPayout(bankName: '국민', accountLast4: '0112'),
  keepCount: 3,
  keepLabel: '다시 만나고 싶은 광고주',
);

/// 광고주는 인스타그램 연결과 정산 계좌가 없다.
const storeSummary = SettingsSummary(
  role: UserRole.store,
  roleLabel: '광고주',
  card: SettingsCard(name: '한그릇 라멘', subtitle: '광고주'),
  notificationsOn: 5,
  keepCount: 0,
  keepLabel: '다시 만나고 싶은 크리에이터',
);

/// 손으로 쓴 가짜 설정 저장소.
class FakeSettingsRepository implements SettingsRepository {
  FakeSettingsRepository({SettingsSummary? summary})
    : summary = summary ?? creatorSummary;

  SettingsSummary summary;
  bool failFetch = false;
  int fetchCalls = 0;

  /// 설정하면 [fetch]가 이 Completer가 끝날 때까지 기다린다(불러오는 중 화면을 본다).
  Completer<void>? holdFetch;

  @override
  Future<SettingsSummary> fetch() async {
    fetchCalls++;
    final hold = holdFetch;
    if (hold != null) await hold.future;
    if (failFetch) throw const SettingsFailure();
    return summary;
  }
}
