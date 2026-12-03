import 'dart:convert';

import 'package:cora/features/creator_public_profile/data/api_creator_public_profile_repository.dart';
import 'package:cora/features/creator_public_profile/domain/creator_public_profile_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_http_client.dart';

ApiCreatorPublicProfileRepository _repo(FakeHttpClient fake) =>
    ApiCreatorPublicProfileRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
    );

Map<String, Object?> _post(int position) => {
  'id': 'p$position',
  'source': 'GALLERY',
  'kind': 'PHOTO',
  'mediaUrl': 'https://x/m$position.jpg',
  'photoUrl': 'https://x/p$position.jpg',
  'caption': '게시물 $position',
  'instagramMediaId': null,
  'position': position,
  'hidden': false,
  // 영상 게시물 칸(P2): 사진 게시물은 영상 주소·길이가 null이고 신고로 숨겨지지 않았다.
  'videoUrl': null,
  'durationSec': null,
  'underReview': false,
};

Map<String, Object?> _body({bool nationwide = false}) => {
  'creatorId': 'c1',
  'displayName': '서윤의 작은 취향',
  'photoUrl': 'https://x/me.jpg',
  'instagramHandle': 'seoyun_table',
  'followers': 3100,
  'contentFocus': '일상형 릴스',
  'nationwide': nationwide,
  'regionSido': nationwide ? null : '서울특별시',
  'regionSigungu': nationwide ? null : '성동구',
  'tags': ['주말 방문'],
  'bio': '성수동에서 찍어요.',
  'blogUrl': 'https://m.blog.naver.com/seoyun',
  'posts': [_post(1), _post(2)],
};

void main() {
  test('fetch reads the profile endpoint and maps the fields', () async {
    final fake = FakeHttpClient()..body = jsonEncode(_body());

    final profile = await _repo(fake).fetch('c1');

    expect(fake.requests.single.url.path, '/creators/c1/profile');
    expect(profile.creatorId, 'c1');
    expect(profile.displayName, '서윤의 작은 취향');
    expect(profile.photoUrl, 'https://x/me.jpg');
    expect(profile.instagramHandle, 'seoyun_table');
    expect(profile.followers, 3100);
    expect(profile.contentFocus, '일상형 릴스');
    expect(profile.nationwide, isFalse);
    expect(profile.regionSido, '서울특별시');
    expect(profile.regionSigungu, '성동구');
    expect(profile.tags, ['주말 방문']);
    expect(profile.bio, '성수동에서 찍어요.');
    expect(profile.blogUrl, 'https://m.blog.naver.com/seoyun');
    expect(profile.posts.map((p) => p.photoUrl), [
      'https://x/p1.jpg',
      'https://x/p2.jpg',
    ]);
    expect(profile.posts.map((p) => p.caption), ['게시물 1', '게시물 2']);
  });

  test('maps the video post fields and the post id', () async {
    final video = {
      ..._post(1),
      'kind': 'VIDEO',
      'mediaUrl': 'https://x/v1.mp4',
      'videoUrl': 'https://x/v1.mp4',
      'durationSec': 42,
    };
    final fake = FakeHttpClient()
      ..body = jsonEncode({
        ..._body(),
        'posts': [video, _post(2)],
      });

    final profile = await _repo(fake).fetch('c1');

    final first = profile.posts.first;
    expect(first.id, 'p1');
    expect(first.isVideo, isTrue);
    expect(first.videoUrl, 'https://x/v1.mp4');
    expect(first.durationSec, 42);
    final second = profile.posts.last;
    expect(second.id, 'p2');
    expect(second.isVideo, isFalse);
    expect(second.videoUrl, isNull);
    expect(second.durationSec, isNull);
  });

  test('a nationwide creator has no region', () async {
    final fake = FakeHttpClient()..body = jsonEncode(_body(nationwide: true));

    final profile = await _repo(fake).fetch('c1');

    expect(profile.nationwide, isTrue);
    expect(profile.regionSido, isNull);
    expect(profile.regionSigungu, isNull);
  });

  test('a 404 becomes CreatorPublicProfileNotFound', () async {
    final fake = FakeHttpClient()
      ..statusCode = 404
      ..body =
          '{"error":{"code":"NOT_FOUND","message":"크리에이터를 찾을 수 없어요.","details":null}}';

    await expectLater(
      _repo(fake).fetch('c1'),
      throwsA(isA<CreatorPublicProfileNotFound>()),
    );
  });

  test('any other failure becomes CreatorPublicProfileFailure', () async {
    final fake = FakeHttpClient()..statusCode = 500;

    await expectLater(
      _repo(fake).fetch('c1'),
      throwsA(isA<CreatorPublicProfileFailure>()),
    );
  });
}
