import 'dart:async';
import 'dart:convert';

import 'package:cora/core/accounts/session_transfer.dart';
import 'package:cora/features/auth/data/supabase_session_transfer.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:supabase_flutter/supabase_flutter.dart'
    show AuthChangeEvent, GoTrueClient;

import '../../../support/fake_http_client.dart';

String _b64(Map<String, Object?> json) =>
    base64Url.encode(utf8.encode(jsonEncode(json))).replaceAll('=', '');

/// `exp`가 들어 있는 가짜 JWT. SDK는 만료 시각을 이 `exp`에서 읽는다.
String _jwt(String userId, DateTime exp) =>
    '${_b64({'alg': 'none'})}.${_b64({'sub': userId, 'exp': exp.millisecondsSinceEpoch ~/ 1000})}.sig';

Map<String, Object?> _sessionJson(
  String userId, {
  required DateTime exp,
  String refresh = 'refresh-1',
}) => {
  'access_token': _jwt(userId, exp),
  'token_type': 'bearer',
  'expires_in': 3600,
  'expires_at': exp.millisecondsSinceEpoch ~/ 1000,
  'refresh_token': refresh,
  'user': {
    'id': userId,
    'aud': 'authenticated',
    'app_metadata': {},
    'user_metadata': {},
    'created_at': '2026-01-01T00:00:00Z',
  },
};

GoTrueClient _client(FakeHttpClient http) => GoTrueClient(
  url: 'https://example.supabase.co/auth/v1',
  httpClient: http,
  autoRefreshToken: false,
);

const _revoked =
    '{"code":400,"error_code":"refresh_token_not_found","msg":"Invalid Refresh Token: Refresh Token Not Found"}';

void main() {
  late FakeHttpClient mainHttp;
  late FakeHttpClient probeHttp;
  late GoTrueClient main;
  late SupabaseSessionTransfer transfer;
  late List<AuthChangeEvent> events;
  final future = DateTime.now().add(const Duration(hours: 1));
  final past = DateTime.now().subtract(const Duration(hours: 1));

  setUp(() async {
    mainHttp = FakeHttpClient();
    probeHttp = FakeHttpClient();
    main = _client(mainHttp);
    transfer = SupabaseSessionTransfer(
      main,
      probeFactory: () => _client(probeHttp),
      refreshTimeout: const Duration(milliseconds: 200),
    );
    // 지금 계정 a로 로그인해 둔다.
    mainHttp.body = jsonEncode(_sessionJson('a', exp: future));
    await main.signInWithPassword(email: 'a@example.com', password: 'secret1');
    mainHttp.requests.clear();
    events = [];
    main.onAuthStateChange.listen(
      (state) => events.add(state.event),
      // 복원이 실패하면 SDK가 오류도 스트림에 싣는다(앱의 세션 감시는 이를 로그만 남기고 넘긴다).
      onError: (Object _) {},
    );
    await Future<void>.delayed(Duration.zero);
    events.clear();
  });

  group('exportCurrent', () {
    test('returns the current session with its user id', () {
      final exported = transfer.exportCurrent()!;

      expect(exported.userId, 'a');
      final json = jsonDecode(exported.serialized) as Map<String, dynamic>;
      expect(json['refresh_token'], 'refresh-1');
    });

    test('is null without a session', () async {
      await main.signOut();

      expect(transfer.exportCurrent(), isNull);
    });

    test('never shows the tokens in its string form', () {
      final exported = transfer.exportCurrent()!;

      expect(exported.toString(), isNot(contains('refresh-1')));
      expect(exported.toString(), isNot(contains(exported.serialized)));
    });
  });

  group('prepare', () {
    test('returns a still valid session as it is, without a request', () async {
      final stored = jsonEncode(_sessionJson('b', exp: future));

      expect(await transfer.prepare(stored), stored);
      expect(probeHttp.requests, isEmpty);
      expect(mainHttp.requests, isEmpty);
    });

    test(
      'refreshes ahead when the access token ends within two minutes',
      () async {
        final soon = DateTime.now().add(const Duration(seconds: 90));
        final stored = jsonEncode(_sessionJson('b', exp: soon));
        probeHttp.body = jsonEncode(
          _sessionJson('b', exp: future, refresh: 'refresh-2'),
        );

        final prepared = await transfer.prepare(stored);

        // activate가 네트워크를 타지 않도록 미리 갱신한다.
        expect(
          (jsonDecode(prepared) as Map<String, dynamic>)['refresh_token'],
          'refresh-2',
        );
        expect(probeHttp.requests, hasLength(1));
      },
    );

    test('keeps a session with ten minutes left as it is', () async {
      final stored = jsonEncode(
        _sessionJson('b', exp: DateTime.now().add(const Duration(minutes: 10))),
      );

      expect(await transfer.prepare(stored), stored);
      expect(probeHttp.requests, isEmpty);
    });

    test('refreshes an expired session with a separate client', () async {
      final stored = jsonEncode(_sessionJson('b', exp: past));
      probeHttp.body = jsonEncode(
        _sessionJson('b', exp: future, refresh: 'refresh-2'),
      );

      final prepared = await transfer.prepare(stored);

      final json = jsonDecode(prepared) as Map<String, dynamic>;
      expect(json['refresh_token'], 'refresh-2');
      // 새 값만 쓴다(옛 리프레시 토큰은 서버에서 한 번 쓰면 못 쓴다).
      expect(prepared, isNot(stored));
      expect(probeHttp.requests.single.url.path, endsWith('/token'));
      // 지금 세션의 클라이언트에는 아무 요청도 가지 않았고 지금 세션도 그대로다.
      expect(mainHttp.requests, isEmpty);
      expect(main.currentSession?.user.id, 'a');
      expect(events, isEmpty);
    });

    test(
      'a revoked refresh token is permanent and leaves the current session alone',
      () async {
        final stored = jsonEncode(_sessionJson('b', exp: past));
        probeHttp
          ..statusCode = 400
          ..body = _revoked;

        await expectLater(
          transfer.prepare(stored),
          throwsA(
            isA<SessionRestoreException>().having(
              (e) => e.permanent,
              'permanent',
              isTrue,
            ),
          ),
        );

        // SDK가 직접 복원하다 실패하면 지금 세션까지 지우고 signedOut을 보낸다. 여기서는 그러지 않는다.
        expect(main.currentSession?.user.id, 'a');
        expect(events, isEmpty);
        expect(mainHttp.requests, isEmpty);
      },
    );

    test(
      'a request that does not answer is transient, not an ended session',
      () async {
        final stored = jsonEncode(_sessionJson('b', exp: past));
        probeHttp.gate = Completer<void>();

        await expectLater(
          transfer.prepare(stored),
          throwsA(
            isA<SessionRestoreException>().having(
              (e) => e.permanent,
              'permanent',
              isFalse,
            ),
          ),
        );

        expect(main.currentSession?.user.id, 'a');
      },
    );

    test('a broken string is permanent', () async {
      await expectLater(
        transfer.prepare('{not json'),
        throwsA(isA<SessionRestoreException>()),
      );
      await expectLater(
        transfer.prepare('{"foo":1}'),
        throwsA(isA<SessionRestoreException>()),
      );
    });

    test('an expired session without a refresh token is permanent', () async {
      final json = _sessionJson('b', exp: past)..remove('refresh_token');

      await expectLater(
        transfer.prepare(jsonEncode(json)),
        throwsA(
          isA<SessionRestoreException>().having(
            (e) => e.permanent,
            'permanent',
            isTrue,
          ),
        ),
      );
    });

    test('never prints a token when it fails', () async {
      final printed = <String>[];
      final original = debugPrint;
      debugPrint = (message, {wrapWidth}) => printed.add(message ?? '');
      addTearDown(() => debugPrint = original);
      final stored = jsonEncode(_sessionJson('b', exp: past));
      probeHttp
        ..statusCode = 400
        ..body = _revoked;

      await expectLater(
        transfer.prepare(stored),
        throwsA(isA<SessionRestoreException>()),
      );

      expect(printed.join('\n'), isNot(contains('refresh-1')));
      expect(printed.join('\n'), isNot(contains('example.com')));
    });
  });

  group('refreshCurrentIfNeeded', () {
    test('refreshes the current session when it ends soon', () async {
      mainHttp.body = jsonEncode(
        _sessionJson('a', exp: DateTime.now().add(const Duration(seconds: 60))),
      );
      await main.signInWithPassword(
        email: 'a@example.com',
        password: 'secret1',
      );
      mainHttp.requests.clear();
      mainHttp.body = jsonEncode(
        _sessionJson('a', exp: future, refresh: 'refresh-9'),
      );

      final ok = await transfer.refreshCurrentIfNeeded();

      expect(ok, isTrue);
      expect(mainHttp.requests, hasLength(1));
      expect(main.currentSession?.refreshToken, 'refresh-9');
    });

    test('does nothing while the token has plenty of time left', () async {
      await transfer.refreshCurrentIfNeeded();

      expect(mainHttp.requests, isEmpty);
    });

    test('does nothing without a session', () async {
      await main.signOut();
      mainHttp.requests.clear();

      await transfer.refreshCurrentIfNeeded();

      expect(mainHttp.requests, isEmpty);
    });

    test('says to stop when the refresh fails and the session is still close to ending', () async {
      mainHttp.body = jsonEncode(
        _sessionJson('a', exp: DateTime.now().add(const Duration(seconds: 60))),
      );
      await main.signInWithPassword(email: 'a@example.com', password: 'secret1');
      // 서버가 응답하지 않는다(시간 초과).
      mainHttp.gate = Completer<void>();

      final ok = await transfer.refreshCurrentIfNeeded();

      expect(ok, isFalse);
      expect(main.currentSession?.user.id, 'a');
    });

    test('lets the switch go on when a dead refresh token signed the session out', () async {
      mainHttp.body = jsonEncode(
        _sessionJson('a', exp: DateTime.now().add(const Duration(seconds: 60))),
      );
      await main.signInWithPassword(email: 'a@example.com', password: 'secret1');
      mainHttp
        ..statusCode = 400
        ..body = _revoked;

      final ok = await transfer.refreshCurrentIfNeeded();

      // SDK가 세션을 지웠다. 떠날 계정이 없으니 이어가도 된다.
      expect(ok, isTrue);
      expect(main.currentSession, isNull);
    });

    test('never throws when the refresh fails', () async {
      mainHttp.body = jsonEncode(
        _sessionJson('a', exp: DateTime.now().add(const Duration(seconds: 60))),
      );
      await main.signInWithPassword(
        email: 'a@example.com',
        password: 'secret1',
      );
      mainHttp
        ..statusCode = 400
        ..body = _revoked;

      await transfer.refreshCurrentIfNeeded();
    });
  });

  group('activate', () {
    test(
      'switches the session without signing out or calling the server',
      () async {
        final prepared = jsonEncode(_sessionJson('b', exp: future));

        await transfer.activate(prepared);
        await Future<void>.delayed(Duration.zero);

        expect(main.currentSession?.user.id, 'b');
        expect(mainHttp.requests, isEmpty);
        expect(events, isNot(contains(AuthChangeEvent.signedOut)));
      },
    );

    test('a broken string is permanent', () async {
      await expectLater(
        transfer.activate('{not json'),
        throwsA(
          isA<SessionRestoreException>().having(
            (e) => e.permanent,
            'permanent',
            isTrue,
          ),
        ),
      );
      expect(main.currentSession?.user.id, 'a');
    });
  });

  // 임시 클라이언트로 먼저 갱신하는 까닭: SDK가 직접 복원하다 실패하면 지금 세션이 날아간다.
  test(
    'the SDK itself drops the current session when a direct recovery fails',
    () async {
      mainHttp
        ..statusCode = 400
        ..body = _revoked;

      await expectLater(
        main.recoverSession(jsonEncode(_sessionJson('b', exp: past))),
        throwsA(anything),
      );
      await Future<void>.delayed(Duration.zero);

      expect(main.currentSession, isNull);
      expect(events, contains(AuthChangeEvent.signedOut));
    },
  );
}
