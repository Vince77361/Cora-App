import 'package:cora_api/api.dart' as api;

import '../../onboarding/domain/user_role.dart';
import '../domain/settings_repository.dart';
import '../domain/settings_summary.dart';

/// 생성된 API 클라이언트(`cora_api`)로 설정 요약을 읽는다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiSettingsRepository implements SettingsRepository {
  ApiSettingsRepository(api.ApiClient client) : _api = api.SettingsApi(client);

  final api.SettingsApi _api;

  @override
  Future<SettingsSummary> fetch() async {
    try {
      final m = await _api.getSettingsSummary();
      if (m == null) throw const SettingsFailure();
      return _fromModel(m);
    } on SettingsFailure {
      rethrow;
    } catch (_) {
      // 역할이 없을 때의 409를 포함해 모든 실패는 같은 "불러오지 못했어요"로 보인다.
      throw const SettingsFailure();
    }
  }

  static SettingsSummary _fromModel(api.SettingsSummaryModel m) {
    final payout = m.payoutAccount;
    return SettingsSummary(
      role: switch (m.role) {
        api.SettingsSummaryModelRoleEnum.STORE => UserRole.store,
        api.SettingsSummaryModelRoleEnum.CREATOR => UserRole.creator,
      },
      roleLabel: m.roleLabel,
      card: SettingsCard(
        name: m.card.name,
        subtitle: m.card.subtitle,
        photoUrl: m.card.photoUrl,
      ),
      instagramHandle: m.instagramHandle,
      notificationsOn: m.notificationsOn,
      payoutAccount: payout == null
          ? null
          : SettingsPayout(
              bankName: payout.bankName,
              accountLast4: payout.accountLast4,
            ),
      keepCount: m.keepCount,
      keepLabel: m.keepLabel,
    );
  }
}
