import 'package:cora/features/auth/data/login_callback_link.dart';
import 'package:cora/features/instagram_connect/data/sns_callback_link.dart';
import 'package:flutter_test/flutter_test.dart';

SnsCallback? _parse(String link) => parseSnsCallback(Uri.parse(link));

void main() {
  group('parseSnsCallback', () {
    test(
      'accepts cora://sns-callback?platform=instagram&code&state, rejects other hosts, schemes and login-callback',
      () {
        final ok = _parse(
          'cora://sns-callback?platform=instagram&code=abc123&state=s.t',
        );
        expect(ok, isNotNull);
        expect(ok!.denied, isFalse);
        expect(ok.code, 'abc123');
        expect(ok.state, 's.t');

        // 호스트·스킴·플랫폼이 하나라도 다르면 받지 않는다.
        expect(
          _parse('cora://other?platform=instagram&code=a&state=b'),
          isNull,
        );
        expect(
          _parse('https://sns-callback?platform=instagram&code=a&state=b'),
          isNull,
        );
        expect(
          _parse('cora://login-callback?platform=instagram&code=a&state=b'),
          isNull,
        );
        expect(
          _parse('cora://sns-callback?platform=tiktok&code=a&state=b'),
          isNull,
        );
        expect(_parse('cora://sns-callback?code=a&state=b'), isNull);
      },
    );

    test('reads an error link as denied', () {
      final denied = _parse(
        'cora://sns-callback?platform=instagram&error=denied',
      );
      expect(denied, isNotNull);
      expect(denied!.denied, isTrue);
      expect(denied.code, isNull);
      expect(denied.state, isNull);
    });

    test('ignores a link that has neither a code and state nor an error', () {
      expect(_parse('cora://sns-callback?platform=instagram'), isNull);
      expect(_parse('cora://sns-callback?platform=instagram&code=a'), isNull);
      expect(
        _parse('cora://sns-callback?platform=instagram&code=&state=b'),
        isNull,
      );
    });

    test('is not taken for a Supabase session link', () {
      // supabase_flutter가 이 링크를 로그인 콜백으로 읽어 세션을 바꿔 넣지 않아야 한다.
      expect(
        isLoginCallbackLink(
          Uri.parse('cora://sns-callback?platform=instagram&code=a&state=b'),
        ),
        isFalse,
      );
    });
  });
}
