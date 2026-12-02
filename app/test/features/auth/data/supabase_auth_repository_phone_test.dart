import 'package:cora/features/auth/data/fake_sign_in_adapter.dart';
import 'package:cora/features/auth/data/secure_session_storage.dart'
    show SecureGotrueAsyncStorage;
import 'package:cora/features/auth/data/supabase_auth_repository.dart';
import 'package:cora/features/auth/domain/auth_repository.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show GoTrueClient;

import '../../../support/fake_http_client.dart';
import '../fake_secure_key_value_store.dart';

const _body =
    '{"access_token":"a.b.c","token_type":"bearer","expires_in":3600,'
    '"refresh_token":"refresh-1","user":{"id":"user-1","aud":"authenticated",'
    '"email":"phone-01000000003@example.com",'
    '"app_metadata":{},"user_metadata":{},"created_at":"2026-01-01T00:00:00Z"}}';

({SupabaseAuthRepository repository, GoTrueClient auth}) _setUp() {
  final http = FakeHttpClient()..body = _body;
  final auth = GoTrueClient(
    url: 'https://example.supabase.co/auth/v1',
    httpClient: http,
    asyncStorage: SecureGotrueAsyncStorage(store: FakeSecureKeyValueStore()),
    autoRefreshToken: false,
  );
  return (
    repository: SupabaseAuthRepository(
      auth,
      signInAdapter: FakeSignInAdapter.supabase(auth),
    ),
    auth: auth,
  );
}

void main() {
  test('currentPhone is null while signed out', () {
    expect(_setUp().repository.currentPhone, isNull);
  });

  test('currentPhone and the phone change use the signed-in user', () async {
    final s = _setUp();
    await s.repository.verifyPhoneCode(
      phoneDigits: '01000000003',
      code: FakeSignInAdapter.devCode,
    );

    expect(s.repository.currentPhone, '01000000003');

    await s.repository.requestPhoneChange('01000000013');
    await expectLater(
      s.repository.confirmPhoneChange(
        phoneDigits: '01000000013',
        code: '123456',
      ),
      throwsA(
        isA<AuthFailure>().having(
          (e) => e.kind,
          'kind',
          AuthFailureKind.invalidCode,
        ),
      ),
    );
    expect(s.repository.currentPhone, '01000000003');

    await s.repository.confirmPhoneChange(
      phoneDigits: '01000000013',
      code: FakeSignInAdapter.devCode,
    );
    expect(s.repository.currentPhone, '01000000013');
  });

  test('a phone change without a session fails as an AuthFailure', () async {
    final s = _setUp();

    await expectLater(
      s.repository.requestPhoneChange('01000000013'),
      throwsA(
        isA<AuthFailure>().having((e) => e.code, 'code', 'not_signed_in'),
      ),
    );
  });
}
