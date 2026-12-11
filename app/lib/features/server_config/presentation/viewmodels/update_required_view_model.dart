import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/app_version.dart';
import '../../domain/app_version_reader.dart';
import 'server_config_view_model.dart';

/// 지금 앱의 버전. 한 번 읽는다. 읽지 못하면 null이고, 모르는 버전으로는 사용자를 막지 않는다.
final currentAppVersionProvider = FutureProvider<String?>((ref) async {
  try {
    return await ref.watch(appVersionReaderProvider).current();
  } catch (_) {
    return null;
  }
});

/// 업데이트 안내 화면이 보여 줄 것. 지금은 열어 줄 스토어 주소 하나다.
@immutable
class UpdateRequirement {
  const UpdateRequirement({this.storeUrl});

  /// 이 기기의 스토어 주소. 서버가 정하지 않았거나 이 플랫폼에 맞는 스토어가 없으면 null이다.
  final Uri? storeUrl;
}

/// 앱이 서버가 지원하는 최소 버전보다 낮으면 값이 있고, 아니면 null이다.
///
/// 서버 설정(`/config`)이나 앱 버전을 아직 읽는 중이거나 읽지 못했으면 null이다. 설정을 못 읽는다고 사용자를
/// 막으면 서버가 잠깐 아플 때 모든 앱이 쓸 수 없게 되므로, 모를 때는 지나가게 둔다. 라우터가 이 값을 들으므로
/// 읽기가 끝나는 순간 업데이트 화면으로 바뀐다.
final updateRequirementProvider = Provider<UpdateRequirement?>((ref) {
  final config = ref.watch(serverConfigViewModelProvider).value;
  final current = ref.watch(currentAppVersionProvider).value;
  if (config == null) return null;
  if (!isBelowMinimumVersion(current, config.minAppVersion)) return null;
  return UpdateRequirement(
    storeUrl: switch (defaultTargetPlatform) {
      TargetPlatform.iOS => config.storeUrls.ios,
      TargetPlatform.android => config.storeUrls.android,
      _ => null,
    },
  );
});
