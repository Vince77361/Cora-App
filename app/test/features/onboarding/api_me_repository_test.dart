import 'package:cora/features/onboarding/data/api_me_repository.dart';
import 'package:cora/features/onboarding/domain/me.dart';
import 'package:cora/features/onboarding/domain/me_repository.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../support/fake_http_client.dart';

ApiMeRepository _repo(FakeHttpClient http) => ApiMeRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = http,
);

String _body(http.BaseRequest request) => (request as http.Request).body;

void main() {
  test('fetchMe maps a user without a role to a null role', () async {
    final fake = FakeHttpClient()..body = '{"id":"user-1","role":null}';

    final me = await _repo(fake).fetchMe();

    expect(me, const Me(id: 'user-1', role: null));
    expect(fake.requests.single.method, 'GET');
    expect(fake.requests.single.url.path, '/me');
  });

  test('fetchMe maps every server role to the domain role', () async {
    for (final (wire, role) in [
      ('STORE', UserRole.store),
      ('CREATOR', UserRole.creator),
    ]) {
      final fake = FakeHttpClient()..body = '{"id":"user-1","role":"$wire"}';
      expect(await _repo(fake).fetchMe(), Me(id: 'user-1', role: role));
    }
  });

  test('reads the consent state the server sends', () async {
    final fake = FakeHttpClient()
      ..body =
          '{"id":"user-1","role":null,"consentRequired":true,'
          '"consentReason":"FIRST","ageConfirmationRequired":true}';

    final me = await _repo(fake).fetchMe();

    expect(me.consentRequired, isTrue);
    expect(me.consentReason, ConsentReason.first);
    expect(me.ageConfirmationRequired, isTrue);
  });

  test('reads a version change as the reason to show the screen', () async {
    final fake = FakeHttpClient()
      ..body =
          '{"id":"user-1","role":"CREATOR","consentRequired":true,'
          '"consentReason":"VERSION_CHANGED","ageConfirmationRequired":false}';

    final me = await _repo(fake).fetchMe();

    expect(me.consentReason, ConsentReason.versionChanged);
    expect(me.ageConfirmationRequired, isFalse);
  });

  test(
    'never reads an unknown consent reason as a silent first consent',
    () async {
      final fake = FakeHttpClient()
        ..body =
            '{"id":"user-1","role":null,"consentRequired":true,"consentReason":"NEW_REASON"}';

      expect(
        (await _repo(fake).fetchMe()).consentReason,
        ConsentReason.versionChanged,
      );
    },
  );

  test(
    'treats a response without consent fields as already consented',
    () async {
      final fake = FakeHttpClient()..body = '{"id":"user-1","role":null}';

      final me = await _repo(fake).fetchMe();

      expect(me.consentRequired, isFalse);
      expect(me.consentReason, isNull);
      expect(me.ageConfirmationRequired, isFalse);
    },
  );

  test('reads a BRAND role from the server as no role', () async {
    final fake = FakeHttpClient()..body = '{"id":"user-1","role":"BRAND"}';

    final me = await _repo(fake).fetchMe();

    expect(me, const Me(id: 'user-1', role: null));
  });

  test(
    'updateRole sends the role the server expects and maps the answer',
    () async {
      final fake = FakeHttpClient()..body = '{"id":"user-1","role":"CREATOR"}';

      final me = await _repo(fake).updateRole(UserRole.creator);

      expect(me, const Me(id: 'user-1', role: UserRole.creator));
      final request = fake.requests.single;
      expect(request.method, 'PATCH');
      expect(request.url.path, '/me/role');
      expect(_body(request), contains('"role":"CREATOR"'));
    },
  );

  test(
    'a server error becomes a MeFailure without the server message',
    () async {
      final fake = FakeHttpClient()
        ..statusCode = 500
        ..body = '{"error":{"code":"INTERNAL","message":"secret detail"}}';

      await expectLater(
        _repo(fake).fetchMe(),
        throwsA(
          isA<MeFailure>().having(
            (e) => e.toString(),
            'toString',
            isNot(contains('secret detail')),
          ),
        ),
      );
      await expectLater(
        _repo(fake).updateRole(UserRole.store),
        throwsA(isA<MeFailure>()),
      );
    },
  );

  test(
    'a failure logs only its kind, status and code, never the response body',
    () async {
      final logs = <String>[];
      final original = debugPrint;
      debugPrint = (message, {wrapWidth}) => logs.add(message ?? '');
      addTearDown(() => debugPrint = original);
      final fake = FakeHttpClient()
        ..statusCode = 500
        ..body =
            '{"error":{"code":"INTERNAL","message":"secret detail","details":null}}';

      await expectLater(_repo(fake).fetchMe(), throwsA(isA<MeFailure>()));

      final line = logs.singleWhere((l) => l.startsWith('[me]'));
      expect(line, contains('ApiException'));
      expect(line, contains('상태=500'));
      expect(line, contains('코드=INTERNAL'));
      expect(line, isNot(contains('secret detail')));
    },
  );

  test(
    'an empty answer is treated as a failure, not as a missing user',
    () async {
      final fake = FakeHttpClient()
        ..statusCode = 204
        ..body = '';

      await expectLater(_repo(fake).fetchMe(), throwsA(isA<MeFailure>()));
      await expectLater(
        _repo(fake).updateRole(UserRole.creator),
        throwsA(isA<MeFailure>()),
      );
    },
  );

  test(
    'treats an unknown server role as a failure instead of asking for a role',
    () async {
      // 생성된 enum은 모르는 값을 null로 바꿔 "역할 없음"과 구분되지 않는다. 그대로 두면
      // 앱이 역할 선택 화면으로 보내 서버의 역할을 덮어쓰게 되므로 실패로 다룬다.
      final fake = FakeHttpClient()..body = '{"id":"user-1","role":"ADMIN"}';

      await expectLater(_repo(fake).fetchMe(), throwsA(isA<MeFailure>()));
      await expectLater(
        _repo(fake).updateRole(UserRole.store),
        throwsA(isA<MeFailure>()),
      );
    },
  );

  test('still throws MeFailure for an unknown role value', () async {
    final fake = FakeHttpClient()..body = '{"id":"user-1","role":"ADMIN"}';

    await expectLater(_repo(fake).fetchMe(), throwsA(isA<MeFailure>()));
  });

  test('a connection error becomes a MeFailure', () async {
    final fake = FakeHttpClient()..respond = (_) => throw const _Unreachable();

    await expectLater(_repo(fake).fetchMe(), throwsA(isA<MeFailure>()));
  });
}

class _Unreachable implements Exception {
  const _Unreachable();
}
