import 'package:cora/features/blog_import/domain/blog_post_candidate.dart';
import 'package:cora/features/blog_import/domain/naver_image_hosts.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('allows only https naver image hosts for previews', () {
    for (final host in [
      'blogthumb.pstatic.net',
      'postfiles.pstatic.net',
      'blogfiles.pstatic.net',
      'mblogthumb-phinf.pstatic.net',
      'blogpfthumb-phinf.pstatic.net',
    ]) {
      expect(isAllowedNaverImageUrl('https://$host/a/b.jpg?type=w773'), isTrue);
      expect(isAllowedNaverImageUrl('http://$host/a/b.jpg'), isFalse);
    }
    expect(naverImageHosts, hasLength(5));
  });

  test('rejects lookalike hosts', () {
    for (final url in [
      'https://postfiles.pstatic.net.evil.example/a.jpg',
      'https://evilpostfiles.pstatic.net/a.jpg',
      'https://pstatic.net/a.jpg',
      'https://x.postfiles.pstatic.net/a.jpg',
      'https://user@postfiles.pstatic.net/a.jpg',
      'https://postfiles.pstatic.net:8443/a.jpg',
      'ftp://postfiles.pstatic.net/a.jpg',
      '//postfiles.pstatic.net/a.jpg',
      'postfiles.pstatic.net/a.jpg',
      'https://[::1]/a.jpg',
      '',
      'not a url',
    ]) {
      expect(isAllowedNaverImageUrl(url), isFalse, reason: url);
    }
  });

  test('keeps a caption only for a title with a non blank first line', () {
    // 서버 firstLine(api/src/accounts/creators/featured-post-rules.ts)과 같은 규칙.
    expect(blogCaptionLine('  오늘의 산책  \n둘째 줄'), '오늘의 산책');
    expect(blogCaptionLine('   '), isNull);
    // 서버처럼 먼저 전체를 다듬으므로 빈 첫 줄은 건너뛴다.
    expect(blogCaptionLine(' \n 둘째 줄'), '둘째 줄');
    expect(blogCaptionLine(' \r\n  '), isNull);
    expect(blogCaptionLine(''), isNull);
  });
}
