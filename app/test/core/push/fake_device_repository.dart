import 'package:cora/core/push/device_repository.dart';
import 'package:cora/core/push/push_messaging.dart';

/// 손으로 쓴 가짜 기기 저장소. 서버에 올라간 토큰을 기억하고 호출 순서를 남긴다.
class FakeDeviceRepository implements DeviceRepository {
  /// 서버가 지금 가진 토큰.
  final registered = <String>{};

  /// 호출 순서: `register:<토큰>`, `unregister:<토큰>`.
  final calls = <String>[];
  PushPlatform? lastPlatform;

  bool failRegister = false;
  bool failUnregister = false;

  /// 설정하면 [unregister]가 이 Future가 끝날 때까지 기다린다(느린 연결 흉내).
  Future<void>? holdUnregister;

  @override
  Future<void> register(String token, PushPlatform platform) async {
    calls.add('register:$token');
    if (failRegister) throw const DeviceFailure();
    lastPlatform = platform;
    registered.add(token);
  }

  @override
  Future<void> unregister(String token) async {
    calls.add('unregister:$token');
    final hold = holdUnregister;
    if (hold != null) await hold;
    if (failUnregister) throw const DeviceFailure();
    registered.remove(token);
  }
}
