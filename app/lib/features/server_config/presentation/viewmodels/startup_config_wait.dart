import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'server_config_view_model.dart';

/// 앱을 켠 직후 서버 설정이 도착하기를 시작 화면에서 기다리는 최대 시간. 지나면 설정 없이 지나간다.
/// 길게 잡으면 오프라인에서 앱이 빈 화면에 오래 머물고, 너무 짧으면 낡은 앱이 로그인 화면을 먼저 본다.
final startupConfigWaitProvider = Provider<Duration>(
  (ref) => const Duration(seconds: 3),
);

/// 시작 때 설정을 기다리는 일이 끝났는가(도착했거나 실패했거나 시간이 지났다). 한 번 true가 되면 다시 false가 되지 않는다.
/// 이 뒤의 설정 다시 읽기(실패 뒤 재시도 등)는 화면을 붙잡지 않는다.
final startupConfigWaitOverProvider =
    NotifierProvider<StartupConfigWaitOver, bool>(StartupConfigWaitOver.new);

class StartupConfigWaitOver extends Notifier<bool> {
  Timer? _timer;

  @override
  bool build() {
    _timer = Timer(ref.read(startupConfigWaitProvider), _finish);
    ref.onDispose(() => _timer?.cancel());
    // 도착하거나 실패하면 시간을 다 채우지 않고 바로 끝낸다.
    ref.listen(serverConfigViewModelProvider, (_, next) {
      if (!next.isLoading) _finish();
    });
    return false;
  }

  void _finish() {
    _timer?.cancel();
    _timer = null;
    if (!state) state = true;
  }
}

/// 시작 화면(`/`)이 설정이 오기를 기다려야 하는가. 첫 읽기가 진행 중이고 기다리는 시간이 남았을 때만 true다.
/// 라우터가 이 값이 true인 동안 시작 화면(배경만)에 머물게 해서, 낡은 앱이 로그인 화면을 보였다 업데이트
/// 화면으로 바뀌는 깜빡임을 줄인다. 오프라인에서도 시간이 지나면 지금처럼 지나간다.
final startupConfigPendingProvider = Provider<bool>((ref) {
  final config = ref.watch(serverConfigViewModelProvider);
  final over = ref.watch(startupConfigWaitOverProvider);
  return config.isLoading && !config.hasValue && !over;
});
