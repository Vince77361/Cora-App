import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:cora/features/auth/data/oauth_launcher.dart';
import 'package:cora/features/auth/data/secure_session_storage.dart'
    show SecureGotrueAsyncStorage;
import 'package:cora/features/auth/data/supabase_sign_in_adapter.dart';
import 'package:cora/features/auth/domain/auth_repository.dart';
import 'package:flutter/widgets.dart' show AppLifecycleState;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart'
    show AuthException, GoTrueClient, OAuthProvider, OtpType, User;

import '../../../support/fake_http_client.dart';
import '../fake_secure_key_value_store.dart';

// 실제 gotrue SDK에 손으로 쓴 가짜 HTTP를 붙인다. SDK가 오류 본문에서 code와 statusCode를 읽는 과정까지 같이 본다.
const _sessionBody =
    '{"access_token":"a.b.c","token_type":"bearer","expires_in":3600,'
    '"refresh_token":"refresh-1","user":{"id":"user-1","aud":"authenticated",'
    '"phone":"821000000003","app_metadata":{},"user_metadata":{},'
    '"created_at":"2026-01-01T00:00:00Z"}}';

typedef _Setup = ({
  SupabaseSignInAdapter adapter,
  FakeHttpClient http,
  GoTrueClient auth,
  _FakeLauncher launcher,
  StreamController<AppLifecycleState> lifecycle,
  List<_FakeTimer> timers,
});

_Setup _setUp() {
  final fake = FakeHttpClient()..body = '{}';
  final auth = GoTrueClient(
    url: 'https://example.supabase.co/auth/v1',
    httpClient: fake,
    asyncStorage: SecureGotrueAsyncStorage(store: FakeSecureKeyValueStore()),
    autoRefreshToken: false,
  );
  final launcher = _FakeLauncher();
  final lifecycle = StreamController<AppLifecycleState>.broadcast(sync: true);
  final timers = <_FakeTimer>[];
  addTearDown(lifecycle.close);
  return (
    adapter: SupabaseSignInAdapter(
      auth,
      launcher: launcher,
      lifecycle: _FakeLifecycle(lifecycle.stream),
      timer: (duration, callback) {
        final timer = _FakeTimer(duration, callback);
        timers.add(timer);
        return timer;
      },
    ),
    http: fake,
    auth: auth,
    launcher: launcher,
    lifecycle: lifecycle,
    timers: timers,
  );
}

/// 휴대폰 OTP 확인을 흉내 내 SDK가 `signedIn`을 보내게 한다(OAuth 코드 교환이 끝난 것과 같은 사건).
Future<void> _completeSignIn(_Setup s) async {
  s.http.body = _sessionBody;
  await s.auth.verifyOTP(
    type: OtpType.sms,
    phone: '+821000000003',
    token: '123456',
  );
}

/// 브라우저로 나갔다가 앱으로 돌아온다.
Future<void> _leaveAndReturn(_Setup s) async {
  s.lifecycle
    ..add(AppLifecycleState.inactive)
    ..add(AppLifecycleState.hidden)
    ..add(AppLifecycleState.paused)
    ..add(AppLifecycleState.hidden)
    ..add(AppLifecycleState.inactive)
    ..add(AppLifecycleState.resumed);
  await pumpEventQueue();
}

/// 이 어댑터가 건 타이머 중 아직 살아 있고 [after] 뒤에 울리는 것.
_FakeTimer _timerOf(_Setup s, Duration after) =>
    s.timers.singleWhere((t) => t.isActive && t.duration == after);

/// 보낸 요청 하나의 JSON 본문.
Map<String, dynamic> _bodyOf(http.BaseRequest request) =>
    jsonDecode((request as http.Request).body) as Map<String, dynamic>;

/// GoTrue가 주는 오류 본문 모양(`error_code`, `msg`).
String _error(int status, String code) =>
    '{"code":$status,"error_code":"$code","msg":"someone@example.com 01000000003"}';

Matcher _failure(AuthFailureKind kind, [String? code]) => isA<AuthFailure>()
    .having((e) => e.kind, 'kind', kind)
    .having((e) => e.code, 'code', code);

User _user() => User.fromJson(
  jsonDecode(
        '{"id":"user-1","aud":"authenticated","phone":"821000000003",'
        '"app_metadata":{},"user_metadata":{},"created_at":"2026-01-01T00:00:00Z"}',
      )
      as Map<String, dynamic>,
)!;

void main() {
  test('formats 010 numbers as +82 for supabase', () async {
    final s = _setUp();

    await s.adapter.requestPhoneCode('01000000001');

    final request = s.http.requests.single;
    expect(request.url.path, endsWith('/otp'));
    // 010 앞의 0은 국가번호 뒤에서 빠진다. 하이픈이나 공백은 없다.
    expect(_bodyOf(request)['phone'], '+821000000001');

    s.http
      ..body = _sessionBody
      ..requests.clear();
    await s.adapter.verifyPhoneCode(phoneDigits: '01000000003', code: '123456');
    final verify = _bodyOf(s.http.requests.single);
    expect(s.http.requests.single.url.path, endsWith('/verify'));
    expect(verify['phone'], '+821000000003');
    expect(verify['token'], '123456');
    expect(verify['type'], 'sms');
    expect(s.auth.currentSession, isNotNull);
  });

  test('maps an expired or wrong code to invalidCode', () async {
    final s = _setUp();
    // 문서가 정한 만료 코드.
    s.http
      ..statusCode = 403
      ..body = _error(403, 'otp_expired');
    await expectLater(
      s.adapter.verifyPhoneCode(phoneDigits: '01000000003', code: '123456'),
      throwsA(_failure(AuthFailureKind.invalidCode)),
    );

    // 틀린 인증번호의 전용 코드는 문서에 없다 [확인 필요: 스테이징에서 실제 code 관찰].
    // 알려진 후보 두 코드와 verify의 403을 모두 틀린 번호로 본다.
    for (final (status, code) in [
      (400, 'invalid_credentials'),
      (403, 'unexpected_failure'),
    ]) {
      s.http
        ..statusCode = status
        ..body = _error(status, code);
      await expectLater(
        s.adapter.verifyPhoneCode(phoneDigits: '01000000003', code: '000000'),
        throwsA(_failure(AuthFailureKind.invalidCode)),
        reason: '$status $code',
      );
    }

    // 번호 바꾸기의 인증번호 확인도 같다(세션이 있는 사용자).
    s.http
      ..statusCode = 403
      ..body = _error(403, 'otp_expired');
    await expectLater(
      s.adapter.confirmPhoneChange(
        _user(),
        phoneDigits: '01000000013',
        code: '123456',
      ),
      throwsA(_failure(AuthFailureKind.invalidCode)),
    );
  });

  test('maps too many requests to the try later notice', () async {
    final s = _setUp();
    for (final (status, code) in [
      (429, 'over_sms_send_rate_limit'),
      (429, 'over_request_rate_limit'),
    ]) {
      s.http
        ..statusCode = status
        ..body = _error(status, code);
      await expectLater(
        s.adapter.requestPhoneCode('01000000001'),
        throwsA(_failure(AuthFailureKind.unknown, 'rate_limited')),
        reason: code,
      );
      await expectLater(
        s.adapter.verifyPhoneCode(phoneDigits: '01000000001', code: '123456'),
        throwsA(_failure(AuthFailureKind.unknown, 'rate_limited')),
        reason: code,
      );
    }

    // 코드 없이 상태만 429여도 같다.
    s.http
      ..statusCode = 429
      ..body = '{"msg":"slow down"}';
    await expectLater(
      s.adapter.requestPhoneCode('01000000001'),
      throwsA(_failure(AuthFailureKind.unknown, 'rate_limited')),
    );
  });

  test('maps connection problems to network and keeps other codes', () async {
    final s = _setUp();
    // 훅이 실패하면 Supabase가 500을 돌려준다(재시도 가능한 서버 오류).
    s.http
      ..statusCode = 500
      ..body = '{"msg":"hook failed"}';
    await expectLater(
      s.adapter.requestPhoneCode('01000000001'),
      throwsA(_failure(AuthFailureKind.network)),
    );

    final offline = SupabaseSignInAdapter(
      GoTrueClient(
        url: 'https://example.supabase.co/auth/v1',
        httpClient: _OfflineClient(),
        asyncStorage: SecureGotrueAsyncStorage(
          store: FakeSecureKeyValueStore(),
        ),
        autoRefreshToken: false,
      ),
    );
    await expectLater(
      offline.requestPhoneCode('01000000001'),
      throwsA(_failure(AuthFailureKind.network)),
    );

    // 그 밖의 코드는 코드만 남겨 올린다(메시지의 번호·이메일은 버린다).
    s.http
      ..statusCode = 422
      ..body = _error(422, 'sms_send_failed');
    await expectLater(
      s.adapter.requestPhoneCode('01000000001'),
      throwsA(
        isA<AuthFailure>()
            .having((e) => e.code, 'code', 'sms_send_failed')
            .having((e) => e.toString(), 'text', isNot(contains('someone'))),
      ),
    );
  });

  test('requests and confirms a phone change with the +82 number', () async {
    final s = _setUp();
    s.http.body = _sessionBody;
    await s.auth.verifyOTP(
      type: OtpType.sms,
      phone: '+821000000003',
      token: '123456',
    );
    s.http.requests.clear();

    await s.adapter.requestPhoneChange(s.auth.currentUser!, '01000000013');
    expect(s.http.requests.single.method, 'PUT');
    expect(_bodyOf(s.http.requests.single)['phone'], '+821000000013');

    s.http.requests.clear();
    await s.adapter.confirmPhoneChange(
      s.auth.currentUser!,
      phoneDigits: '01000000013',
      code: '654321',
    );
    final verify = _bodyOf(s.http.requests.single);
    expect(verify['type'], 'phone_change');
    expect(verify['phone'], '+821000000013');
    expect(verify['token'], '654321');
  });

  test('refuses a phone change to the number already in use', () async {
    final s = _setUp();
    await expectLater(
      s.adapter.requestPhoneChange(_user(), '01000000003'),
      throwsA(_failure(AuthFailureKind.unknown, 'same_phone')),
    );
    expect(s.http.requests, isEmpty);
  });

  test('reads the phone number back from the signed-in user', () {
    final s = _setUp();
    expect(s.adapter.phoneOf(_user()), '01000000003');
  });

  test('naver is not configured yet', () async {
    final s = _setUp();
    await expectLater(
      s.adapter.signInWithNaver(),
      throwsA(_failure(AuthFailureKind.unknown, 'not_configured')),
    );
    expect(s.http.requests, isEmpty);
    expect(s.launcher.calls, isEmpty);
  });

  test('does not treat a banned user as a wrong code', () async {
    final s = _setUp();
    // 정지된 사용자는 인증번호가 틀린 것이 아니다. 같은 403이어도 "인증번호가 맞지 않아요"로 보이면 안 된다.
    s.http
      ..statusCode = 403
      ..body = _error(403, 'user_banned');
    await expectLater(
      s.adapter.verifyPhoneCode(phoneDigits: '01000000003', code: '123456'),
      throwsA(_failure(AuthFailureKind.unknown, 'user_banned')),
    );
    await expectLater(
      s.adapter.confirmPhoneChange(
        _user(),
        phoneDigits: '01000000013',
        code: '123456',
      ),
      throwsA(_failure(AuthFailureKind.unknown, 'user_banned')),
    );
  });

  group('kakao', () {
    test('starts kakao oauth with the cora login callback', () async {
      final s = _setUp();

      var done = false;
      final result = s.adapter.signInWithKakao().whenComplete(
        () => done = true,
      );
      await pumpEventQueue();

      expect(s.launcher.calls, [
        (OAuthProvider.kakao, 'cora://login-callback'),
      ]);
      // 브라우저에서 돌아와 세션이 생기기 전에는 끝나지 않는다.
      expect(done, isFalse);

      await _completeSignIn(s);
      await result;

      expect(s.auth.currentSession, isNotNull);
      // 끝나면 걸어 둔 타이머를 모두 치운다(남은 타이머가 뒤늦게 울리지 않는다).
      expect(s.timers.where((t) => t.isActive), isEmpty);
      expect(s.lifecycle.hasListener, isFalse);
    });

    test(
      'returns to the login screen without a notice when the user cancels',
      () async {
        final s = _setUp();

        var done = false;
        final result = s.adapter.signInWithKakao().whenComplete(
          () => done = true,
        );
        await pumpEventQueue();

        // 브라우저를 닫고 앱으로 돌아왔다. 코드 교환이 끝날 시간을 주는 동안은 기다린다.
        await _leaveAndReturn(s);
        expect(done, isFalse);
        _timerOf(s, const Duration(seconds: 5)).fire();

        // 오류 없이 끝나서 버튼이 다시 켜진다. 세션은 없다.
        await result;
        expect(s.auth.currentSession, isNull);
        expect(s.timers.where((t) => t.isActive), isEmpty);
        expect(s.lifecycle.hasListener, isFalse);
      },
    );

    test(
      'a session that arrives while the app is resuming wins over the cancel guess',
      () async {
        final s = _setUp();
        final result = s.adapter.signInWithKakao();
        await pumpEventQueue();

        await _leaveAndReturn(s);
        // 앱이 돌아온 직후 딥링크의 코드 교환이 끝났다.
        await _completeSignIn(s);
        await result;

        expect(s.auth.currentSession, isNotNull);
        expect(s.timers.where((t) => t.isActive), isEmpty);
      },
    );

    test('going back to the browser stops the cancel countdown', () async {
      final s = _setUp();
      var done = false;
      final result = s.adapter.signInWithKakao().whenComplete(
        () => done = true,
      );
      await pumpEventQueue();

      await _leaveAndReturn(s);
      final countdown = _timerOf(s, const Duration(seconds: 5));
      // 다시 브라우저로 나갔다(로그인 창이 아직 열려 있다).
      s.lifecycle
        ..add(AppLifecycleState.inactive)
        ..add(AppLifecycleState.hidden)
        ..add(AppLifecycleState.paused);
      await pumpEventQueue();
      expect(countdown.isActive, isFalse);
      expect(done, isFalse);

      await _completeSignIn(s);
      await result;
    });

    test(
      'ends without a notice when nothing happens for the whole wait',
      () async {
        final s = _setUp();
        final result = s.adapter.signInWithKakao();
        await pumpEventQueue();

        // 앱을 떠났다는 신호도 돌아왔다는 신호도 없다. 영원히 기다리지 않는다.
        _timerOf(s, const Duration(minutes: 5)).fire();

        await result;
        expect(s.auth.currentSession, isNull);
        expect(s.timers.where((t) => t.isActive), isEmpty);
      },
    );

    test(
      'ignores the last event of an earlier attempt that the SDK replays',
      () async {
        final s = _setUp();
        // 앞선 시도의 오류가 SDK의 마지막 사건으로 남아 있다(새로 구독하면 다시 흘러온다).
        await _deepLinkError(
          s,
          'cora://login-callback?error=server_error&error_code=unexpected_failure',
        );

        var done = false;
        final result = s.adapter.signInWithKakao().whenComplete(
          () => done = true,
        );
        await pumpEventQueue();
        expect(
          done,
          isFalse,
          reason: 'a replayed error must not fail this attempt',
        );

        _timerOf(s, const Duration(minutes: 5)).fire();
        await result;
      },
    );

    test('maps an oauth error from the deep link to a failure', () async {
      final s = _setUp();
      final result = s.adapter.signInWithKakao();
      final expectation = expectLater(
        result,
        throwsA(
          isA<AuthFailure>()
              .having((e) => e.kind, 'kind', AuthFailureKind.unknown)
              .having((e) => e.code, 'code', 'unexpected_failure')
              // 오류 설명에 섞여 올 수 있는 이메일은 담지 않는다.
              .having((e) => e.toString(), 'text', isNot(contains('someone'))),
        ),
      );
      await pumpEventQueue();

      // supabase_flutter가 딥링크의 error를 이 방식으로 스트림에 싣는다.
      await _deepLinkError(
        s,
        'cora://login-callback?error=server_error&error_code=unexpected_failure'
        '&error_description=someone%40example.com+failed',
      );

      await expectation;
      expect(s.timers.where((t) => t.isActive), isEmpty);
      expect(s.lifecycle.hasListener, isFalse);
    });

    test('treats the user declining on the provider page as a cancel', () async {
      final s = _setUp();
      final result = s.adapter.signInWithKakao();
      await pumpEventQueue();

      // 제공자 화면에서 취소하면 error_code 없이 access_denied만 온다 [확인 필요: 스테이징에서 실제 링크 관찰].
      await _deepLinkError(
        s,
        'cora://login-callback?error=access_denied&error_description=denied',
      );

      await result;
    });

    test(
      'keeps a denied sign-in with a specific reason as a failure',
      () async {
        final s = _setUp();
        final result = s.adapter.signInWithKakao();
        final expectation = expectLater(
          result,
          throwsA(_failure(AuthFailureKind.unknown, 'signup_disabled')),
        );
        await pumpEventQueue();

        await _deepLinkError(
          s,
          'cora://login-callback?error=access_denied&error_code=signup_disabled'
          '&error_description=no',
        );

        await expectation;
      },
    );

    test(
      'handles a deep link error that arrives before the launcher returns',
      () async {
        final s = _setUp();
        s.launcher.gate = Completer<void>();
        final result = s.adapter.signInWithKakao();
        // 실패는 아래에서 기다리기 전에 일어난다. 그 사이 처리되지 않은 오류로 보고되면 테스트가 실패한다.
        final expectation = expectLater(
          result,
          throwsA(_failure(AuthFailureKind.unknown, 'unexpected_failure')),
        );
        await pumpEventQueue();
        expect(s.launcher.calls, hasLength(1));

        // 창이 아직 열리는 중(launch가 안 돌아옴)에 오류 링크가 먼저 도착했다.
        await _deepLinkError(
          s,
          'cora://login-callback?error=server_error&error_code=unexpected_failure',
        );
        await pumpEventQueue();
        s.launcher.gate!.complete();

        await expectation;
        expect(s.timers.where((t) => t.isActive), isEmpty);
        expect(s.lifecycle.hasListener, isFalse);
      },
    );

    test(
      'a resume without a prior leave does not start the countdown',
      () async {
        final s = _setUp();
        var done = false;
        final result = s.adapter.signInWithKakao().whenComplete(
          () => done = true,
        );
        await pumpEventQueue();

        // 앱을 떠난 적이 없는데 resumed가 온다(알림창을 내렸다 올린 inactive→resumed 같은 것).
        s.lifecycle
          ..add(AppLifecycleState.inactive)
          ..add(AppLifecycleState.resumed);
        await pumpEventQueue();

        expect(
          s.timers.where((t) => t.duration == const Duration(seconds: 5)),
          isEmpty,
        );
        expect(done, isFalse);

        _timerOf(s, const Duration(minutes: 5)).fire();
        await result;
      },
    );

    test('maps a launcher failure and cleans up', () async {
      final s = _setUp();
      s.launcher.error = const AuthFailure.unknown('oauth_not_launched');

      await expectLater(
        s.adapter.signInWithKakao(),
        throwsA(_failure(AuthFailureKind.unknown, 'oauth_not_launched')),
      );
      expect(s.timers.where((t) => t.isActive), isEmpty);
      expect(s.lifecycle.hasListener, isFalse);
    });

    test('maps a launcher connection problem to network', () async {
      final s = _setUp();
      s.launcher.error = const SocketException('offline');

      await expectLater(
        s.adapter.signInWithKakao(),
        throwsA(_failure(AuthFailureKind.network)),
      );
    });
  });
}

/// supabase_flutter가 딥링크의 `error`를 처리하는 방식 그대로: 링크를 해석해 던져진 오류를 스트림에 싣는다.
Future<void> _deepLinkError(_Setup s, String link) async {
  try {
    await s.auth.getSessionFromUrl(Uri.parse(link));
    fail('the link carries an error');
  } on AuthException catch (error, stackTrace) {
    // ignore: invalid_use_of_internal_member
    s.auth.notifyException(error, stackTrace);
  }
  await pumpEventQueue();
}

/// 손으로 쓴 가짜 실행기. 부른 값을 모으고, [error]가 있으면 던진다.
class _FakeLauncher implements OAuthLauncher {
  final calls = <(OAuthProvider, String)>[];
  Object? error;

  /// 설정하면 [launch]가 이것이 끝날 때까지 돌아오지 않는다(창을 여는 사이 일이 벌어지는 순서 흉내).
  Completer<void>? gate;

  @override
  Future<void> launch(
    OAuthProvider provider, {
    required String redirectTo,
  }) async {
    calls.add((provider, redirectTo));
    final wait = gate;
    if (wait != null) await wait.future;
    final failure = error;
    if (failure != null) throw failure;
  }
}

class _FakeLifecycle implements AppLifecycleSignal {
  _FakeLifecycle(this.changes);

  @override
  final Stream<AppLifecycleState> changes;
}

/// 시간이 흐르지 않는 타이머. 테스트가 `fire`로 울린다.
class _FakeTimer implements Timer {
  _FakeTimer(this.duration, this._callback);

  final Duration duration;
  final void Function() _callback;
  bool _active = true;

  void fire() {
    expect(_active, isTrue, reason: 'fired a cancelled timer');
    _active = false;
    _callback();
  }

  @override
  void cancel() => _active = false;

  @override
  bool get isActive => _active;

  @override
  int get tick => 0;
}

/// 연결이 안 되는 기기. 요청을 보내는 순간 소켓 오류를 던진다.
class _OfflineClient extends http.BaseClient {
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) =>
      Future.error(const SocketException('offline'));
}
