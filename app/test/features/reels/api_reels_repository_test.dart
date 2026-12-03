import 'dart:convert';

import 'package:cora/features/reels/data/api_reels_repository.dart';
import 'package:cora/features/reels/domain/reel_item.dart';
import 'package:cora/features/reels/domain/reels_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

ApiReelsRepository _repo(FakeHttpClient fake) => ApiReelsRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

Map<String, Object?> _video() => {
  'postId': 'p1',
  'kind': 'VIDEO',
  'videoUrl': 'https://x/v1.mp4',
  'posterUrl': 'https://x/poster1.jpg',
  'durationSec': 30,
  'caption': '성수동 카페 릴스',
  'creator': {
    'creatorId': 'c1',
    'displayName': '서윤의 작은 취향',
    'photoUrl': 'https://x/c1.jpg',
    'followers': 2100,
  },
};

Map<String, Object?> _photo() => {
  'postId': 'p2',
  'kind': 'PHOTO',
  'videoUrl': null,
  'posterUrl': 'https://x/photo2.jpg',
  'durationSec': null,
  'caption': null,
  'creator': {
    'creatorId': 'c2',
    'displayName': '민의 옷장 기록',
    'photoUrl': null,
    'followers': null,
  },
};

void main() {
  test(
    'fetch reads the reels endpoint with the cursor and maps the items',
    () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'items': [_video(), _photo()],
          'nextCursor': 'abc',
        });

      final page = await _repo(fake).fetch(cursor: 'abc');

      final request = fake.requests.single;
      expect(request.url.path, '/feed/reels');
      expect(request.url.queryParameters['cursor'], 'abc');
      expect(page.nextCursor, 'abc');
      final video = page.items[0];
      expect(video.postId, 'p1');
      expect(video.kind, ReelKind.video);
      expect(video.isVideo, isTrue);
      expect(video.videoUrl, 'https://x/v1.mp4');
      expect(video.posterUrl, 'https://x/poster1.jpg');
      expect(video.durationSec, 30);
      expect(video.caption, '성수동 카페 릴스');
      expect(video.creator.creatorId, 'c1');
      expect(video.creator.displayName, '서윤의 작은 취향');
      expect(video.creator.followers, 2100);
      final photo = page.items[1];
      expect(photo.kind, ReelKind.photo);
      expect(photo.isVideo, isFalse);
      expect(photo.videoUrl, isNull);
      expect(photo.creator.photoUrl, isNull);
      expect(photo.creator.followers, isNull);
    },
  );

  test(
    'fetch without a cursor sends none and keeps a null next cursor',
    () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'items': [_photo()],
          'nextCursor': null,
        });

      final page = await _repo(fake).fetch();

      expect(
        fake.requests.single.url.queryParameters.containsKey('cursor'),
        isFalse,
      );
      expect(page.nextCursor, isNull);
    },
  );

  test('fetch turns every failure into ReelsFailure', () async {
    final fake = FakeHttpClient()
      ..statusCode = 500
      ..body = '{"error":{"code":"INTERNAL","message":"서버 문구","details":null}}';

    await expectLater(_repo(fake).fetch(), throwsA(isA<ReelsFailure>()));
  });

  test('recordView posts the post id', () async {
    final fake = FakeHttpClient()
      ..statusCode = 204
      ..body = '';

    await _repo(fake).recordView('p1');

    final request = fake.requests.single;
    expect(request.method, 'POST');
    expect(request.url.path, '/feed/reels/views');
    expect(jsonDecode((request as dynamic).body as String), {'postId': 'p1'});
  });

  test('recordView turns a failure into ReelsFailure', () async {
    final fake = FakeHttpClient()
      ..statusCode = 404
      ..body =
          '{"error":{"code":"NOT_FOUND","message":"대상을 찾을 수 없어요.","details":null}}';

    await expectLater(
      _repo(fake).recordView('p1'),
      throwsA(isA<ReelsFailure>()),
    );
  });
}
