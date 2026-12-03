import 'dart:async';

import 'package:cora/features/featured_posts/domain/featured_post.dart';
import 'package:cora/features/featured_posts/domain/featured_posts_repository.dart';

/// 손으로 쓴 가짜 대표 게시물 저장소. 서버가 가진 목록과 인스타그램 게시물을 흉내 낸다.
class FakeFeaturedPostsRepository implements FeaturedPostsRepository {
  FakeFeaturedPostsRepository({
    List<FeaturedPost> posts = const [],
    this.instagramPosts = const [],
  }) : posts = [...posts];

  /// 서버에 저장된 목록(번호 순서).
  List<FeaturedPost> posts;

  /// 연동한 계정의 게시물 목록.
  List<InstagramPost> instagramPosts;

  bool failFetch = false;
  bool failSave = false;
  bool failImport = false;
  bool failListInstagram = false;

  /// 설정하면 [replaceMine]이 이 Completer가 끝날 때까지 기다린다(저장 중 상태 확인용).
  Completer<void>? holdSave;

  int fetchCalls = 0;

  /// [replaceMine]에 넘어온 목록들(부른 차례대로).
  final saved = <List<FeaturedPost>>[];

  /// [importInstagram]에 넘어온 ID 목록들.
  final imported = <List<String>>[];

  int _nextId = 1;

  @override
  Future<List<FeaturedPost>> fetchMine() async {
    fetchCalls++;
    if (failFetch) throw const FeaturedPostsFailure();
    return [...posts];
  }

  @override
  Future<List<FeaturedPost>> replaceMine(List<FeaturedPost> next) async {
    saved.add([...next]);
    final hold = holdSave;
    if (hold != null) await hold.future;
    if (failSave) throw const FeaturedPostsFailure();
    // 서버는 한도를 넘는 목록을 400으로 막는다.
    if (next.length > FeaturedPostLimits.maxPosts) {
      throw const FeaturedPostsFailure(
        message: '대표 게시물은 최대 ${FeaturedPostLimits.maxPosts}개예요.',
      );
    }
    // 서버처럼 초안에는 새 ID를 주고, 이미 있는 것은 그대로 둔다.
    posts = [
      for (final p in next)
        p.id != null
            ? p
            : FeaturedPost(
                id: 'saved-${_nextId++}',
                source: p.source,
                kind: p.kind,
                photoUrl:
                    p.photoUrl ??
                    'https://photos.test/${p.mediaPath ?? p.thumbnailPath}',
                caption: p.caption,
                instagramMediaId: p.instagramMediaId,
                durationSec: p.durationSec,
              ),
    ];
    return [...posts];
  }

  @override
  Future<List<InstagramPost>> listInstagramPosts() async {
    if (failListInstagram) throw const FeaturedPostsFailure();
    return [...instagramPosts];
  }

  @override
  Future<List<FeaturedPost>> importInstagram(List<String> postIds) async {
    imported.add([...postIds]);
    if (failImport) throw const FeaturedPostsFailure();
    return [
      for (final id in postIds)
        // 서버는 인스타 영상의 파일을 보관해 두고 초안에 그 경로와 길이를 싣는다(7번 계획 P2).
        if (instagramPosts.any(
          (p) => p.id == id && p.kind == FeaturedPostKind.video,
        ))
          FeaturedPost(
            source: FeaturedPostSource.instagram,
            kind: FeaturedPostKind.video,
            photoUrl: 'https://picsum.test/$id.jpg',
            caption: '견본 게시물 $id',
            instagramMediaId: id,
            mediaPath: 'featured-posts/user-1/$id.jpg',
            thumbnailPath: 'featured-posts/user-1/$id.jpg',
            videoPath: 'featured-videos/user-1/$id.mp4',
            durationSec: instagramPosts
                .firstWhere((p) => p.id == id)
                .durationSec,
          )
        else
          FeaturedPost(
            source: FeaturedPostSource.instagram,
            kind: FeaturedPostKind.photo,
            photoUrl: 'https://picsum.test/$id.jpg',
            caption: '견본 게시물 $id',
            instagramMediaId: id,
            mediaPath: 'featured-posts/user-1/$id.jpg',
          ),
    ];
  }
}

/// 서버에 저장된 대표 게시물 하나.
FeaturedPost savedPost(
  int n, {
  FeaturedPostSource source = FeaturedPostSource.instagram,
  String? caption,
  String? instagramMediaId,

  /// 서버가 순서 > 한도인 줄에 붙이는 표시(본인에게만 "이제 보이지 않아요").
  bool hidden = false,

  /// 영상 게시물이면 길이(초). 주면 영상이다.
  int? durationSec,

  /// 신고로 숨겨져 본인에게만 보이는 게시물.
  bool underReview = false,
}) => FeaturedPost(
  id: 'post-$n',
  source: source,
  kind: durationSec == null ? FeaturedPostKind.photo : FeaturedPostKind.video,
  durationSec: durationSec,
  underReview: underReview,
  photoUrl: 'https://photos.test/featured-posts/post-$n.jpg',
  caption: caption ?? '게시물 $n',
  instagramMediaId: source == FeaturedPostSource.instagram
      ? (instagramMediaId ?? 'ig-$n')
      : null,
  hidden: hidden,
);

/// 연동한 계정의 인스타그램 게시물 하나(고르기 격자의 칸).
InstagramPost igPost(
  String id, {
  FeaturedPostKind kind = FeaturedPostKind.photo,
  int? durationSec,
  int? sizeBytes,
}) => InstagramPost(
  id: id,
  kind: kind,
  thumbnailUrl: 'https://picsum.test/$id.jpg',
  caption: '인스타 $id',
  durationSec: durationSec,
  sizeBytes: sizeBytes,
);
