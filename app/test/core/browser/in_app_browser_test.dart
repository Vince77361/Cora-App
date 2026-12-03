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

  test('opens urls on the legal host only when LEGAL_URL is https', () async {
    final launched = <Uri>[];
    final browser = UrlLauncherInAppBrowser(
      legalUrl: 'https://cora.example/legal',
      launch: (url) async {
        launched.add(url);
        return true;
      },
    );

    expect(
      await browser.open(Uri.parse('https://cora.example/legal#terms')),
      isTrue,
    );
    expect(
      await browser.open(Uri.parse('https://cora.example/legal#privacy')),
      isTrue,
    );
    // 블로그 규칙은 그대로다.
    expect(
      await browser.open(Uri.parse('https://m.blog.naver.com/naver')),
      isTrue,
    );
    expect(launched, hasLength(3));

    for (final raw in [
      'http://cora.example/legal',
      'https://evil.com/legal',
      'https://cora.example.evil.com/legal',
      'https://user@cora.example/legal',
      'https://cora.example:8443/legal',
      'https://blog.naver.com/naver',
      'javascript:alert(1)',
    ]) {
      expect(await browser.open(Uri.parse(raw)), isFalse, reason: raw);
    }
    expect(launched, hasLength(3));
  });

  test('opens no legal url when LEGAL_URL is empty or not https', () async {
    for (final legalUrl in ['', 'http://cora.example/legal']) {
      final launched = <Uri>[];
      final browser = UrlLauncherInAppBrowser(
        legalUrl: legalUrl,
        launch: (url) async {
          launched.add(url);
          return true;
        },
      );
      expect(
        await browser.open(Uri.parse('https://cora.example/legal')),
        isFalse,
      );
      expect(
        await browser.open(Uri.parse('http://cora.example/legal')),
        isFalse,
      );
      expect(launched, isEmpty, reason: legalUrl);
    }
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
