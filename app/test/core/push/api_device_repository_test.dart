import 'dart:convert';

import 'package:cora/core/push/api_device_repository.dart';
import 'package:cora/core/push/device_repository.dart';
import 'package:cora/core/push/push_messaging.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../support/fake_http_client.dart';

ApiDeviceRepository _repo(FakeHttpClient fake) => ApiDeviceRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

void main() {
  test('register sends PUT /devices with the token and platform', () async {
    final fake = FakeHttpClient()
      ..statusCode = 204
      ..body = '';

    await _repo(fake).register('fcm:token-1', PushPlatform.android);

    final request = fake.requests.single as http.Request;
    expect(request.method, 'PUT');
    expect(request.url.path, '/devices');
    expect(jsonDecode(request.body), {
      'token': 'fcm:token-1',
      'platform': 'ANDROID',
    });
  });

  test('unregister encodes the token in the path', () async {
    final fake = FakeHttpClient()
      ..statusCode = 204
      ..body = '';

    await _repo(fake).unregister('a/b c:d');

    expect(fake.requests.single.method, 'DELETE');
    // 슬래시가 경로를 가르지 않고 하나의 구간으로 간다.
    expect(fake.requests.single.url.path, '/devices/a%2Fb%20c%3Ad');
  });

  test(
    'a rejected request becomes a DeviceFailure without the token',
    () async {
      final fake = FakeHttpClient()
        ..statusCode = 403
        ..body = jsonEncode({
          'error': {'code': 'FORBIDDEN', 'message': '약관에 동의해 주세요.'},
        });

      await expectLater(
        _repo(fake).register('secret-token', PushPlatform.ios),
        throwsA(
          isA<DeviceFailure>().having(
            (e) => e.toString(),
            'text',
            isNot(contains('secret-token')),
          ),
        ),
      );
      await expectLater(
        _repo(fake).unregister('secret-token'),
        throwsA(isA<DeviceFailure>()),
      );
    },
  );
}
