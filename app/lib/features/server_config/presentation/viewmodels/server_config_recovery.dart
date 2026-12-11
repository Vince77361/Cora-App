import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'server_config_view_model.dart';

/// 설정을 읽지 못했을 때 다시 읽기까지 기다리는 시간.
final serverConfigRetryIntervalProvider = Provider<Duration>(
  (ref) => const Duration(seconds: 30),
);

/// 실패 직후 자동으로 다시 읽는 최대 횟수.
const serverConfigAutoRetries = 2;

/// 서버 설정 읽기가 실패해도 영구히 비켜 가지 않게 다시 읽는다.
///
/// 설정을 못 읽으면 앱은 최소 버전을 모른 채 지나간다(서버가 잠깐 아플 때 모두를 막지 않으려는 선택). 그 상태가
/// 앱을 끌 때까지 이어지면 낡은 앱이 계속 쓰이므로, 실패 직후 30초 간격으로 두 번까지 자동으로 다시 읽고, 앱이
/// 다시 앞으로 올 때(resume) 실패 상태면 한 번 더 읽는다. 성공하면 라우터가 그 값으로 업데이트 판단을 한다.
final serverConfigRecoveryProvider = Provider<ServerConfigRecovery>((ref) {
  final recovery = ServerConfigRecovery(ref);
  ref.onDispose(recovery._dispose);
  return recovery;
});

class ServerConfigRecovery {
  ServerConfigRecovery(this._ref) {
    _ref.listen(
      serverConfigViewModelProvider,
      _onChanged,
      fireImmediately: true,
    );
  }

  final Ref _ref;
  Timer? _timer;
  int _autoRetriesUsed = 0;

  void _onChanged(AsyncValue<Object?>? _, AsyncValue<Object?> next) {
    if (next.isLoading) return;
    if (!next.hasError) {
      // 읽었다. 다음 실패에는 새로 두 번을 쓴다.
      _timer?.cancel();
      _timer = null;
      _autoRetriesUsed = 0;
      return;
    }
    if (_timer != null || _autoRetriesUsed >= serverConfigAutoRetries) return;
    _timer = Timer(_ref.read(serverConfigRetryIntervalProvider), () {
      _timer = null;
      if (!_failed) return;
      _autoRetriesUsed++;
      _reload();
    });
  }

  /// 앱이 다시 앞으로 왔다. 설정을 마지막에 읽지 못했다면 바로 다시 읽는다(기다리던 자동 재시도는 대신한다).
  void retryIfFailed() {
    if (!_failed) return;
    _timer?.cancel();
    _timer = null;
    _autoRetriesUsed = 0;
    _reload();
  }

  bool get _failed {
    final state = _ref.read(serverConfigViewModelProvider);
    return state.hasError && !state.isLoading;
  }

  void _reload() => _ref.read(serverConfigViewModelProvider.notifier).reload();

  void _dispose() => _timer?.cancel();
}
