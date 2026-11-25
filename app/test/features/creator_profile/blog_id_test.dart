import 'package:cora/features/creator_profile/domain/blog_id.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('extracts the blog id from pasted naver urls', () {
    expect(blogIdFrom('https://blog.naver.com/abc'), 'abc');
    expect(blogIdFrom('http://blog.naver.com/abc/'), 'abc');
    expect(blogIdFrom('blog.naver.com/abc'), 'abc');
    expect(blogIdFrom('m.blog.naver.com/abc/223456789'), 'abc');
    expect(blogIdFrom('https://m.blog.naver.com/abc?tab=1'), 'abc');
    expect(blogIdFrom('  https://blog.naver.com/my_blog-1  '), 'my_blog-1');
    expect(
      blogIdFrom('https://blog.naver.com/PostView.naver?blogId=abc'),
      'abc',
    );
  });

  test('keeps a plain id as it is', () {
    expect(blogIdFrom('abc'), 'abc');
    expect(blogIdFrom('  abc  '), 'abc');
    expect(blogIdFrom(''), '');
    expect(blogIdFrom('   '), '');
  });

  test('leaves other hosts for the server to refuse', () {
    expect(
      blogIdFrom('https://evil.example.com/abc'),
      'https://evil.example.com/abc',
    );
    expect(
      blogIdFrom('https://blog.naver.com.evil.com/abc'),
      'https://blog.naver.com.evil.com/abc',
    );
    expect(blogIdFrom('https://blog.naver.com/'), 'https://blog.naver.com/');
  });
}
