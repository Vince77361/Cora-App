import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'push_messaging.dart';

/// 푸시를 받을 기기를 서버에 등록하고 푸는 포트.
abstract class DeviceRepository {
  /// 이 기기의 [token]을 지금 로그인한 사용자 것으로 등록한다. 같은 토큰이 다른 사용자에게 있으면 서버가 옮긴다.
  Future<void> register(String token, PushPlatform platform);

  /// 이 기기의 [token] 등록을 푼다. 서버에 없어도 같은 결과다.
  Future<void> unregister(String token);
}

/// 서버에 닿지 못했거나 서버가 거절했다. 서버 문구와 토큰은 담지 않는다.
class DeviceFailure implements Exception {
  const DeviceFailure();

  @override
  String toString() => 'DeviceFailure()';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final deviceRepositoryProvider = Provider<DeviceRepository>(
  (ref) =>
      throw UnimplementedError('deviceRepositoryProvider must be overridden'),
);
