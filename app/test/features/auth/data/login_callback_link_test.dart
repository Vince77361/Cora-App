import 'package:cora/features/auth/data/login_callback_link.dart';
import 'package:cora/features/auth/data/supabase_sign_in_adapter.dart';
import 'package:flutter_test/flutter_test.dart';

bool _accepts(String link) => isLoginCallbackLink(Uri.parse(link));

void main() {
  group('isLoginCallbackLink', () {
    test('accepts the PKCE code callback Supabase sends after Kakao login', () {
      expect(_accepts('cora://login-callback?code=3f2a-uuid'), isTrue);
      expect(_accepts('cora://login-callback/?code=abc'), isTrue);
    });

    test('accepts the redirect URI the sign-in adapter asks Supabase for', () {
      final redirect = Uri.parse(SupabaseSignInAdapter.loginCallback);
      expect(isLoginCallbackLink(redirect.replace(query: 'code=abc')), isTrue);
      expect(
        isLoginCallbackLink(
          redirect.replace(query: 'error=access_denied&error_code=x'),
        ),
        isTrue,
      );
    });

    test('accepts provider error callbacks so cancel and failure surface', () {
      expect(_accepts('cora://login-callback?error=access_denied'), isTrue);
      expect(
        _accepts(
          'cora://login-callback?error=server_error&error_code=unexpected_failure'
          '&error_description=x',
        ),
        isTrue,
      );
    });

    test('rejects tokens in the fragment', () {
      expect(
        _accepts(
          'cora://login-callback#access_token=a&refresh_token=r'
          '&expires_in=3600&token_type=bearer',
        ),
        isFalse,
      );
    });

    test('rejects tokens in the query', () {
      expect(
        _accepts(
          'cora://login-callback?access_token=a&refresh_token=r'
          '&expires_in=3600&token_type=bearer',
        ),
        isFalse,
      );
    });

    test('rejects a link that carries a code together with tokens', () {
      expect(
        _accepts('cora://login-callback?code=abc#access_token=a'),
        isFalse,
      );
      expect(
        _accepts('cora://login-callback?code=abc&refresh_token=r'),
        isFalse,
      );
      expect(
        _accepts('cora://login-callback?error=x#refresh_token=r'),
        isFalse,
      );
    });

    test('rejects other hosts and schemes', () {
      expect(_accepts('cora://other?code=abc'), isFalse);
      expect(_accepts('cora://?code=abc'), isFalse);
      expect(_accepts('cora:///login-callback?code=abc'), isFalse);
      expect(_accepts('https://login-callback?code=abc'), isFalse);
      expect(_accepts('https://example.com/login-callback?code=abc'), isFalse);
      expect(_accepts('cora2://login-callback?code=abc'), isFalse);
    });

    test('rejects a callback with neither code nor error', () {
      expect(_accepts('cora://login-callback'), isFalse);
      expect(_accepts('cora://login-callback?foo=bar'), isFalse);
      expect(_accepts('cora://login-callback#code=abc'), isFalse);
      expect(_accepts('cora://login-callback#error=x'), isFalse);
    });

    test('rejects a fragment that cannot be read', () {
      expect(_accepts('cora://login-callback?code=abc#%E0%A4%A'), isFalse);
    });
  });
}
