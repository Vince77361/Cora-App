import 'dart:convert';

import 'package:cora/features/instagram_connect/data/api_instagram_repository.dart';
import 'package:cora/features/instagram_connect/domain/instagram_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

ApiInstagramRepository _repo(FakeHttpClient fake) => ApiInstagramRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

void main() {
  test('flags a personal account rejection', () async {
    final fake = FakeHttpClient()
      ..statusCode = 409
      ..body = jsonEncode({
        'error': {
          'code': 'CONFLICT',
          'message': '개인 계정은 연동할 수 없어요. 인스타그램 앱에서 프로페셔널 계정으로 바꾼 뒤 다시 연동해 주세요.',
          'details': null,
        },
      });
    await expectLater(
      _repo(fake).complete(code: 'personal_x', state: 's'),
      throwsA(
        isA<InstagramFailure>()
            .having((e) => e.personalAccount, 'personalAccount', isTrue)
            .having((e) => e.message, 'message', contains('개인 계정은')),
      ),
    );

    // 같은 409라도 다른 문구면 개인 계정이 아니다.
    final taken = FakeHttpClient()
      ..statusCode = 409
      ..body = jsonEncode({
        'error': {
          'code': 'CONFLICT',
          'message': '이미 다른 계정에 연결된 인스타그램 아이디예요.',
          'details': null,
        },
      });
    await expectLater(
      _repo(taken).complete(code: 'taken', state: 's'),
      throwsA(
        isA<InstagramFailure>().having(
          (e) => e.personalAccount,
          'personalAccount',
          isFalse,
        ),
      ),
    );
  });

  test('fetch maps the connection and returns null on 404', () async {
    final ok = FakeHttpClient()
      ..body = jsonEncode({'handle': 'haru_cup', 'followers': 1200});
    final connection = await _repo(ok).fetch();
    expect(ok.requests.single.url.path, '/instagram/connection');
    expect((connection!.handle, connection.followers), ('haru_cup', 1200));

    final none = FakeHttpClient()
      ..statusCode = 404
      ..body = jsonEncode({
        'error': {
          'code': 'NOT_FOUND',
          'message': '연결된 인스타그램 계정이 없어요.',
          'details': null,
        },
      });
    expect(await _repo(none).fetch(), isNull);
  });

  test(
    'begin posts to the sns connect route and reads state from the url',
    () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'connectUrl':
              'https://www.instagram.com/oauth/authorize?client_id=1&state=sig.nature&scope=a%2Cb',
        });

      final start = await _repo(fake).begin();

      expect(
        start.connectUrl,
        'https://www.instagram.com/oauth/authorize?client_id=1&state=sig.nature&scope=a%2Cb',
      );
      expect(start.state, 'sig.nature');
      final request = fake.requests.single;
      expect(request.method, 'POST');
      expect(request.url.path, '/sns/connections/instagram/connect');
    },
  );

  test('begin fails when the connect url carries no state', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode({'connectUrl': 'https://www.instagram.com/oauth'});

    await expectLater(_repo(fake).begin(), throwsA(isA<InstagramFailure>()));
  });

  test('complete sends the code and state to the sns connect route', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode({
        'platform': 'INSTAGRAM',
        'status': 'ACTIVE',
        'handle': 'haru_cup',
        'connectedAt': '2026-12-12T00:00:00.000Z',
      });

    final connection = await _repo(
      fake,
    ).complete(code: 'haru_cup', state: 'sig.nature');

    final request = fake.requests.single as dynamic;
    expect(request.method, 'POST');
    expect(request.url.path, '/sns/connections/instagram/connect/complete');
    expect(jsonDecode(request.body as String), {
      'code': 'haru_cup',
      'state': 'sig.nature',
    });
    expect(connection.handle, 'haru_cup');
    expect(connection.followers, isNull);
  });

  test('keeps the message of a 4xx but not of a 5xx', () async {
    final rejected = FakeHttpClient()
      ..statusCode = 409
      ..body = jsonEncode({
        'error': {
          'code': 'CONFLICT',
          'message': '이미 다른 계정에 연결된 인스타그램 아이디예요.',
          'details': null,
        },
      });
    await expectLater(
      _repo(rejected).complete(code: 'taken', state: 's'),
      throwsA(
        isA<InstagramFailure>().having(
          (e) => e.message,
          'message',
          '이미 다른 계정에 연결된 인스타그램 아이디예요.',
        ),
      ),
    );

    final broken = FakeHttpClient()
      ..statusCode = 500
      ..body = jsonEncode({
        'error': {'code': 'INTERNAL', 'message': 'boom', 'details': null},
      });
    await expectLater(
      _repo(broken).complete(code: 'x', state: 's'),
      throwsA(
        isA<InstagramFailure>().having((e) => e.message, 'message', isNull),
      ),
    );
  });
}
