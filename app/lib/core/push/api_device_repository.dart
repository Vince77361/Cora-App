import 'package:cora_api/api.dart' as api;

import 'device_repository.dart';
import 'push_messaging.dart';

/// 생성된 API 클라이언트(`cora_api`)로 기기 토큰을 서버에 올리고 푼다. 생성된 타입은 이 파일 밖으로 내보내지 않는다.
class ApiDeviceRepository implements DeviceRepository {
  ApiDeviceRepository(api.ApiClient client) : _api = api.DevicesApi(client);

  final api.DevicesApi _api;

  @override
  Future<void> register(String token, PushPlatform platform) async {
    try {
      await _api.registerDevice(
        api.RegisterDeviceDto(
          token: token,
          platform: switch (platform) {
            PushPlatform.ios => api.DevicePlatform.IOS,
            PushPlatform.android => api.DevicePlatform.ANDROID,
          },
        ),
      );
    } catch (_) {
      // 서버 문구와 토큰은 담지 않는다.
      throw const DeviceFailure();
    }
  }

  @override
  Future<void> unregister(String token) async {
    try {
      // 생성 코드는 경로 변수를 그대로 끼워 넣는다. FCM 토큰에는 ':'가 있고 다른 기호도 올 수 있어 직접 인코딩한다.
      await _api.unregisterDevice(Uri.encodeComponent(token));
    } catch (_) {
      throw const DeviceFailure();
    }
  }
}
