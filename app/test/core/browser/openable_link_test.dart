import 'package:cora/core/browser/openable_link.dart';
import 'package:cora/features/collaboration/presentation/link_launcher.dart'
    as collaboration;
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('accepts http and https links and rejects other schemes', () {
    expect(openableLink('https://example.com/a')?.host, 'example.com');
    expect(openableLink('http://example.com/a')?.scheme, 'http');
    expect(openableLink('  https://example.com/a  ')?.host, 'example.com');
    expect(openableLink('javascript:alert(1)'), isNull);
    expect(openableLink('file:///etc/passwd'), isNull);
    expect(openableLink('mailto:a@example.com'), isNull);
    expect(openableLink('//example.com/a'), isNull);
    expect(openableLink('example.com/a'), isNull);
    expect(openableLink(''), isNull);
    expect(openableLink(null), isNull);
  });

  test('still lets the collaboration link launcher export openableLink', () {
    // 협업 화면 셋이 이 import로 openableLink를 쓰므로 export가 끊기면 안 된다.
    expect(collaboration.openableLink('https://example.com/a'), isNotNull);
    expect(collaboration.openableLink('javascript:alert(1)'), isNull);
  });

  group('allowedBlogUrl', () {
    test(
      'accepts only the https mobile naver blog address with one segment',
      () {
        expect(
          allowedBlogUrl('https://m.blog.naver.com/naver').toString(),
          'https://m.blog.naver.com/naver',
        );
        expect(
          allowedBlogUrl(' https://m.blog.naver.com/my_blog-1 ')?.path,
          '/my_blog-1',
        );
      },
    );

    test(
      'rejects a blog url that passes openableLink but is not m.blog.naver.com',
      () {
        const rejected = [
          'http://m.blog.naver.com/naver',
          'https://blog.naver.com/naver',
          'https://m.blog.naver.com.evil.com/naver',
          'https://evil.com/m.blog.naver.com/naver',
          'https://evil.com/naver?u=https://m.blog.naver.com/naver',
          'https://m.blog.naver.com@evil.com/naver',
          'https://evil@m.blog.naver.com/naver',
          'https://m.blog.naver.com:8443/naver',
          'https://m.blog.naver.com/',
          'https://m.blog.naver.com',
          'https://m.blog.naver.com/naver/223',
          'https://m.blog.naver.com/naver/',
          'https://m.blog.naver.com/..',
          'https://m.blog.naver.com/naver?x=1',
          'https://m.blog.naver.com/naver#top',
          'javascript:alert(1)',
          '',
        ];
        for (final raw in rejected) {
          expect(allowedBlogUrl(raw), isNull, reason: raw);
        }
        expect(allowedBlogUrl(null), isNull);
        // 이 값들 가운데 일부는 openableLink는 통과한다. 그래서 두 번째 검사가 필요하다.
        expect(openableLink('https://blog.naver.com/naver'), isNotNull);
      },
    );
  });
}
