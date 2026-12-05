import 'dart:convert';
import 'dart:io';

import 'package:cora/features/auth/data/secure_session_storage.dart'
    show SecureGotrueAsyncStorage;
import 'package:cora/features/auth/data/supabase_sign_in_adapter.dart';
import 'package:cora/features/auth/domain/auth_repository.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart'
    show GoTrueClient, OtpType, User;

import '../../../support/fake_http_client.dart';
import '../fake_secure_key_value_store.dart';

// 실제 gotrue SDK에 손으로 쓴 가짜 HTTP를 붙인다. SDK가 오류 본문에서 code와 statusCode를 읽는 과정까지 같이 본다.
const _sessionBody =
    '{"access_token":"a.b.c","token_type":"bearer","expires_in":3600,'
    '"refresh_token":"refresh-1","user":{"id":"user-1","aud":"authenticated",'
    '"phone":"821000000003","app_metadata":{},"user_metadata":{},'
    '"created_at":"2026-01-01T00:00:00Z"}}';

({SupabaseSignInAdapter adapter, FakeHttpClient http, GoTrueClient auth})
_setUp() {
  final fake = FakeHttpClient()..body = '{}';
  final auth = GoTrueClient(
    url: 'https://example.supabase.co/auth/v1',
    httpClient: fake,
    asyncStorage: SecureGotrueAsyncStorage(store: FakeSecureKeyValueStore()),
    autoRefreshToken: false,
  );
  return (adapter: SupabaseSignInAdapter(auth), http: fake, auth: auth);
}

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

  test('kakao and naver are not configured yet', () async {
    final s = _setUp();
    await expectLater(
      s.adapter.signInWithKakao(),
      throwsA(_failure(AuthFailureKind.unknown, 'not_configured')),
    );
    await expectLater(
      s.adapter.signInWithNaver(),
      throwsA(_failure(AuthFailureKind.unknown, 'not_configured')),
    );
    expect(s.http.requests, isEmpty);
  });
}

/// 연결이 안 되는 기기. 요청을 보내는 순간 소켓 오류를 던진다.
class _OfflineClient extends http.BaseClient {
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) =>
      Future.error(const SocketException('offline'));
}
