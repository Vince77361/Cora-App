import 'dart:convert';

import 'package:cora/features/consent/data/api_consent_repository.dart';
import 'package:cora/features/consent/domain/consent_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../support/fake_http_client.dart';

ApiConsentRepository _repo(FakeHttpClient http) => ApiConsentRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = http,
);

Map<String, dynamic> _json(http.BaseRequest request) =>
    jsonDecode((request as http.Request).body) as Map<String, dynamic>;

Future<void> _record(
  ApiConsentRepository repo, {
  bool age = true,
  ConsentVia via = ConsentVia.signInNotice,
}) => repo.record(
  termsVersion: 'terms-1',
  privacyVersion: 'privacy-1',
  ageOver14: age,
  via: via,
);

void main() {
  test('posts the versions, the age confirmation and the channel', () async {
    final fake = FakeHttpClient()
      ..statusCode = 204
      ..body = '';

    await _record(_repo(fake));

    final request = fake.requests.single;
    expect(request.method, 'POST');
    expect(request.url.path, '/me/consents');
    expect(_json(request), {
      'termsVersion': 'terms-1',
      'privacyVersion': 'privacy-1',
      'ageOver14': true,
      'via': 'SIGN_IN_NOTICE',
    });
  });

  test('sends no age confirmation when it was not given', () async {
    final fake = FakeHttpClient()
      ..statusCode = 204
      ..body = '';

    await _record(_repo(fake), age: false, via: ConsentVia.consentScreen);

    final body = _json(fake.requests.single);
    // 생성된 클라이언트는 비운 값을 null로 보낸다. 서버는 null도 "확인 없음"으로 읽는다.
    expect(body['ageOver14'], isNull);
    expect(body['via'], 'CONSENT_SCREEN');
  });

  test('reads a 409 as a version mismatch', () async {
    final fake = FakeHttpClient()
      ..statusCode = 409
      ..body =
          '{"error":{"code":"CONFLICT","message":"x","details":{"reason":"CONSENT_VERSION_MISMATCH"}}}';

    await expectLater(
      _record(_repo(fake)),
      throwsA(isA<ConsentVersionMismatch>()),
    );
  });

  test('turns any other failure into ConsentFailure', () async {
    for (final status in [400, 401, 403, 500]) {
      final fake = FakeHttpClient()
        ..statusCode = status
        ..body = '{"error":{"code":"X","message":"비밀 문구","details":null}}';

      await expectLater(
        _record(_repo(fake)),
        throwsA(
          isA<ConsentFailure>().having(
            (e) => e.toString(),
            'message',
            isNot(contains('비밀')),
          ),
        ),
        reason: '$status',
      );
    }
  });
}
