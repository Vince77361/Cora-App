import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/domain/current_user_provider.dart';
import '../../domain/settings_repository.dart';
import '../../domain/settings_summary.dart';

/// 설정(E4)이 보여 줄 요약. 사용자가 바뀌면 처음부터 다시 읽는다. 읽기 실패는 화면의 `다시 시도`가 다시 부르므로
/// Riverpod의 자동 재시도는 끈다.
final settingsViewModelProvider =
    AsyncNotifierProvider.autoDispose<SettingsViewModel, SettingsSummary>(
      SettingsViewModel.new,
      retry: (_, _) => null,
    );

class SettingsViewModel extends AsyncNotifier<SettingsSummary> {
  @override
  Future<SettingsSummary> build() {
    ref.watch(currentUserIdProvider);
    return ref.read(settingsRepositoryProvider).fetch();
  }

  /// 알림 설정·정산·인스타그램 같은 다른 화면에서 돌아왔을 때 값을 다시 읽는다. 화면을 로딩으로 바꾸지 않고, 못 읽으면
  /// 지금 보이는 값을 그대로 둔다.
  Future<void> refresh() async {
    try {
      final next = await ref.read(settingsRepositoryProvider).fetch();
      if (ref.mounted) state = AsyncData(next);
    } on SettingsFailure {
      // 지금 값 유지.
    }
  }
}
