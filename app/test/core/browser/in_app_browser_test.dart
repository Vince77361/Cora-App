import 'package:cora/core/browser/in_app_browser.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('opens only https m.blog.naver.com urls', () async {
    final launched = <Uri>[];
    final browser = UrlLauncherInAppBrowser(
      launch: (url) async {
        launched.add(url);
        return true;
      },
    );

    expect(
      await browser.open(Uri.parse('https://m.blog.naver.com/naver')),
      isTrue,
    );
    expect(launched.map((u) => u.toString()), [
      'https://m.blog.naver.com/naver',
    ]);

    for (final raw in [
      'http://m.blog.naver.com/naver',
      'https://blog.naver.com/naver',
      'https://evil.com/naver',
      'https://m.blog.naver.com.evil.com/naver',
      'https://m.blog.naver.com/naver/223',
      'javascript:alert(1)',
    ]) {
      expect(await browser.open(Uri.parse(raw)), isFalse, reason: raw);
    }
    // 허용하지 않은 주소는 열려고 시도조차 하지 않는다.
    expect(launched, hasLength(1));
  });

  test('returns false when launching throws', () async {
    final browser = UrlLauncherInAppBrowser(
      launch: (url) async => throw Exception('no browser'),
    );

    expect(
      await browser.open(Uri.parse('https://m.blog.naver.com/naver')),
      isFalse,
    );
  });

  test('returns false when the launcher cannot open the page', () async {
    final browser = UrlLauncherInAppBrowser(launch: (url) async => false);

    expect(
      await browser.open(Uri.parse('https://m.blog.naver.com/naver')),
      isFalse,
    );
  });
}
