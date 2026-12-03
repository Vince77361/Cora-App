import 'dart:convert';

import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/settings/data/api_settings_repository.dart';
import 'package:cora/features/settings/domain/settings_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

ApiSettingsRepository _repo(FakeHttpClient fake) => ApiSettingsRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

void main() {
  test('fetch maps the summary of a creator', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode({
        'role': 'CREATOR',
        'roleLabel': '크리에이터',
        'card': {'name': '서윤', 'subtitle': '크리에이터 · @seoyun', 'photoUrl': null},
        'instagramHandle': 'seoyun',
        'notificationsOn': 4,
        'payoutAccount': {'bankName': '국민', 'accountLast4': '0112'},
        'keepCount': 3,
        'keepLabel': '다시 만나고 싶은 광고주',
      });

    final summary = await _repo(fake).fetch();

    expect(fake.requests.single.method, 'GET');
    expect(fake.requests.single.url.path, '/me/settings');
    expect(summary.role, UserRole.creator);
    expect(summary.card.name, '서윤');
    expect(summary.card.photoUrl, isNull);
    expect(summary.instagramHandle, 'seoyun');
    expect(summary.payoutAccount?.accountLast4, '0112');
    expect(summary.keepCount, 3);
  });

  test('fetch maps an advertiser without payout and instagram', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode({
        'role': 'STORE',
        'roleLabel': '광고주',
        'card': {'name': '한그릇 라멘', 'subtitle': '광고주', 'photoUrl': null},
        'instagramHandle': null,
        'notificationsOn': 5,
        'payoutAccount': null,
        'keepCount': 0,
        'keepLabel': '다시 만나고 싶은 크리에이터',
      });

    final summary = await _repo(fake).fetch();

    expect(summary.role, UserRole.store);
    expect(summary.instagramHandle, isNull);
    expect(summary.payoutAccount, isNull);
  });

  test('fetch fails with SettingsFailure when the server refuses', () async {
    final fake = FakeHttpClient()
      ..statusCode = 409
      ..body = jsonEncode({'message': 'no role'});

    expect(_repo(fake).fetch(), throwsA(isA<SettingsFailure>()));
  });
}
