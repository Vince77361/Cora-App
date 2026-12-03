import 'dart:convert';

import 'package:cora/features/blog_import/data/api_blog_import_repository.dart';
import 'package:cora/features/blog_import/domain/blog_import_repository.dart';
import 'package:cora/features/blog_import/domain/blog_photo_import.dart';
import 'package:cora/features/featured_posts/domain/featured_post.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../support/fake_http_client.dart';

ApiBlogImportRepository _repo(FakeHttpClient fake) => ApiBlogImportRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

String _model({bool verified = false}) => jsonEncode({
  'blogId': 'min_daily',
  'code': 'CORA-AB12CD',
  'verified': verified,
  'verifiedAt': verified ? '2026-11-26T01:00:00.000Z' : null,
});

String _error(String code, String message) => jsonEncode({
  'error': {'code': code, 'message': message, 'details': null},
});

Future<BlogImportFailure> _failureOf(Future<Object?> call) async {
  try {
    await call;
  } on BlogImportFailure catch (failure) {
    return failure;
  }
  fail('expected a BlogImportFailure');
}

void main() {
  test('startVerification posts and reads the code and state', () async {
    final fake = FakeHttpClient()
      ..statusCode = 201
      ..body = _model();

    final v = await _repo(fake).startVerification();

    expect(fake.requests.single.method, 'POST');
    expect(fake.requests.single.url.path, '/creators/me/blog/verification');
    expect(v.blogId, 'min_daily');
    expect(v.code, 'CORA-AB12CD');
    expect(v.verified, isFalse);
  });

  test('checkVerification posts to the check path', () async {
    final fake = FakeHttpClient()
      ..statusCode = 201
      ..body = _model(verified: true);

    final v = await _repo(fake).checkVerification();

    expect(fake.requests.single.method, 'POST');
    expect(
      fake.requests.single.url.path,
      '/creators/me/blog/verification/check',
    );
    expect(v.verified, isTrue);
  });

  test('tells a missing blog id apart from a missing blog', () async {
    final fake = FakeHttpClient()
      ..statusCode = 409
      ..body = _error('CONFLICT', '먼저 프로필에서 네이버 블로그 아이디를 적어 주세요.');
    final noId = await _failureOf(_repo(fake).startVerification());
    expect(noId.kind, BlogImportFailureKind.noBlogId);

    fake.body = _error('CONFLICT', '블로그를 찾지 못했어요. 아이디를 확인해 주세요.');
    final notFound = await _failureOf(_repo(fake).checkVerification());
    expect(notFound.kind, BlogImportFailureKind.blogNotFound);
    expect(notFound.message, '블로그를 찾지 못했어요. 아이디를 확인해 주세요.');
  });

  test('maps rate limits, server errors and network failures', () async {
    final fake = FakeHttpClient()
      ..statusCode = 429
      ..body = _error('RATE_LIMITED', '잠시 뒤에 다시 불러와 주세요.');
    final limited = await _failureOf(_repo(fake).checkVerification());
    expect(limited.kind, BlogImportFailureKind.rateLimited);
    expect(limited.message, '잠시 뒤에 다시 불러와 주세요.');

    // 5xx 본문은 화면에 보이지 않는다(화면이 고정 문구를 쓴다).
    fake
      ..statusCode = 500
      ..body = _error('INTERNAL', '네이버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    final server = await _failureOf(_repo(fake).checkVerification());
    expect(server.kind, BlogImportFailureKind.server);
    expect(server.message, isNull);
  });

  test('listPosts reads the post candidates', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode([
        {
          'title': '견본 글 둘',
          'link': 'https://blog.naver.com/min_daily/102',
          'publishedAt': '2026-11-18T01:00:00.000Z',
          'imageUrls': ['https://postfiles.pstatic.net/a/1.jpg'],
        },
        {
          'title': '견본 글 하나',
          'link': 'https://blog.naver.com/min_daily/101',
          'publishedAt': null,
          'imageUrls': <String>[],
        },
      ]);

    final posts = await _repo(fake).listPosts();

    expect(fake.requests.single.method, 'GET');
    expect(fake.requests.single.url.path, '/creators/me/blog/posts');
    expect(posts, hasLength(2));
    expect(posts.first.title, '견본 글 둘');
    expect(posts.first.link, 'https://blog.naver.com/min_daily/102');
    expect(posts.first.publishedAt, DateTime.utc(2026, 11, 18, 1));
    expect(posts.first.imageUrls, ['https://postfiles.pstatic.net/a/1.jpg']);
    expect(posts.last.publishedAt, isNull);
    expect(posts.last.imageUrls, isEmpty);
  });

  test('listPosts keeps the not verified message', () async {
    final fake = FakeHttpClient()
      ..statusCode = 403
      ..body = _error('FORBIDDEN', '블로그 본인 확인을 먼저 해 주세요.');

    final failure = await _failureOf(_repo(fake).listPosts());

    expect(failure.kind, BlogImportFailureKind.other);
    expect(failure.message, '블로그 본인 확인을 먼저 해 주세요.');
  });

  test('importPhotos sends the picks and maps drafts and failures', () async {
    final fake = FakeHttpClient()
      ..statusCode = 201
      ..body = jsonEncode({
        'drafts': [
          {
            'source': 'NAVER_BLOG',
            'kind': 'PHOTO',
            'mediaPath': 'featured-posts/user-1/a.png',
            'thumbnailPath': null,
            'caption': '견본 글 둘',
            'instagramMediaId': null,
            'sourceUrl': 'https://blog.naver.com/min_daily/102',
            'photoUrl': 'https://photos.test/featured-posts/user-1/a.png',
            // 초안 모델은 영상 칸을 늘 담는다(블로그는 사진이라 null).
            'videoPath': null,
            'durationSec': null,
          },
        ],
        'failed': [
          {'imageUrl': 'https://postfiles.pstatic.net/a/2.jpg'},
        ],
      });

    final result = await _repo(fake).importPhotos(const [
      BlogPhotoPick(
        postLink: 'https://blog.naver.com/min_daily/102',
        imageUrl: 'https://postfiles.pstatic.net/a/1.jpg',
      ),
      BlogPhotoPick(
        postLink: 'https://blog.naver.com/min_daily/102',
        imageUrl: 'https://postfiles.pstatic.net/a/2.jpg',
      ),
    ], rightsConfirmed: true);

    final request = fake.requests.single;
    expect(request.method, 'POST');
    expect(request.url.path, '/creators/me/blog/posts/import');
    final sent =
        jsonDecode((request as http.Request).body) as Map<String, dynamic>;
    expect(sent['rightsConfirmed'], isTrue);
    expect(sent['items'], [
      {
        'imageUrl': 'https://postfiles.pstatic.net/a/1.jpg',
        'postLink': 'https://blog.naver.com/min_daily/102',
      },
      {
        'imageUrl': 'https://postfiles.pstatic.net/a/2.jpg',
        'postLink': 'https://blog.naver.com/min_daily/102',
      },
    ]);
    expect(result.failedCount, 1);
    final draft = result.drafts.single;
    expect(draft.isDraft, isTrue);
    expect(draft.source, FeaturedPostSource.naverBlog);
    expect(draft.kind, FeaturedPostKind.photo);
    expect(draft.caption, '견본 글 둘');
    expect(draft.mediaPath, 'featured-posts/user-1/a.png');
    expect(draft.sourceUrl, 'https://blog.naver.com/min_daily/102');
    expect(draft.photoUrl, 'https://photos.test/featured-posts/user-1/a.png');
  });
}
