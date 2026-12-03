import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'settings_summary.dart';

/// 설정 화면이 읽는 요약을 서버에서 가져오는 포트.
abstract class SettingsRepository {
  /// 내 설정 요약. 서버에 닿지 못했거나 역할이 아직 없으면 [SettingsFailure].
  Future<SettingsSummary> fetch();
}

/// 설정 요약을 가져오지 못했다. 화면은 일반 문구를 쓴다.
class SettingsFailure implements Exception {
  const SettingsFailure();

  @override
  String toString() => 'SettingsFailure';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final settingsRepositoryProvider = Provider<SettingsRepository>(
  (ref) =>
      throw UnimplementedError('settingsRepositoryProvider must be overridden'),
);
