import 'dart:convert';

import 'package:cora/features/account_deletion/data/api_account_deletion_repository.dart';
import 'package:cora/features/account_deletion/domain/account_deletion_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

ApiAccountDeletionRepository _repo(FakeHttpClient fake) =>
    ApiAccountDeletionRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
    );

void main() {
  test('request sends DELETE /me and accepts 202', () async {
    final fake = FakeHttpClient()
      ..statusCode = 202
      ..body = jsonEncode({'status': 'REQUESTED'});

    await _repo(fake).request();

    expect(fake.requests.single.method, 'DELETE');
    expect(fake.requests.single.url.path, '/me');
  });

  test('request passes the server reason of a 409 through unchanged', () async {
    final fake = FakeHttpClient()
      ..statusCode = 409
      ..body = jsonEncode({
        'error': {
          'code': 'CONFLICT',
          'message': '11월 18일 지급이 끝나면 탈퇴할 수 있어요.',
          'details': {
            'blockers': ['PAYOUT_PENDING'],
          },
        },
      });

    await expectLater(
      _repo(fake).request(),
      throwsA(
        isA<AccountDeletionRefused>().having(
          (e) => e.message,
          'message',
          '11월 18일 지급이 끝나면 탈퇴할 수 있어요.',
        ),
      ),
    );
  });

  test('request turns any other failure into a general failure', () async {
    final fake = FakeHttpClient()
      ..statusCode = 500
      ..body = jsonEncode({
        'error': {'code': 'INTERNAL', 'message': '서버 오류', 'details': null},
      });

    await expectLater(
      _repo(fake).request(),
      throwsA(isA<AccountDeletionFailure>()),
    );
  });
}
