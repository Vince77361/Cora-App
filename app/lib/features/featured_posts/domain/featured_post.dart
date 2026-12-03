import 'dart:typed_data';

/// 대표 게시물이 어디서 왔는지(서버 `FeaturedPostSource`). [naverBlog]는 본인 확인된 네이버 블로그 글의 사진이다(설계 5-2.4).
enum FeaturedPostSource { instagram, gallery, naverBlog }

/// 사진인지 영상인지. 영상 게시물은 첫 화면 그림([FeaturedPost.photoUrl])과 길이([FeaturedPost.durationSec])로 보인다.
enum FeaturedPostKind { photo, video }

/// 크리에이터의 대표 게시물 한 개(최대 [FeaturedPostLimits.maxPosts]개, 순서가 곧 목록의 차례).
///
/// 서버에 저장된 것은 [id]가 있고, 아직 저장하지 않은 것(인스타에서 가져온 초안, 사진첩에서 올린 사진)은
/// [id]가 null이며 저장할 때 [mediaPath] 등으로 서버에 보낸다. 순서는 목록의 차례라서 따로 들고 있지 않는다
/// (끌어 바꿀 때 번호가 어긋나지 않게).
class FeaturedPost {
  const FeaturedPost({
    this.id,
    required this.source,
    required this.kind,
    required this.photoUrl,
    required this.caption,
    this.instagramMediaId,
    this.mediaPath,
    this.thumbnailPath,
    this.previewBytes,
    this.sourceUrl,
    this.hidden = false,
    this.videoPath,
    this.durationSec,
    this.underReview = false,
  });

  /// 서버 행의 ID. 아직 저장하지 않은 초안이면 null.
  final String? id;
  final FeaturedPostSource source;
  final FeaturedPostKind kind;

  /// 카드에 보이는 그림의 주소. 사진첩에서 막 올린 초안은 주소가 없어 [previewBytes]가 대신 그려진다.
  final String? photoUrl;

  /// 한 줄 설명(1~40자). 서버가 옛 데이터를 비워 둘 수 있어 null일 수 있다.
  final String? caption;

  /// 원본 인스타그램 게시물 ID. 인스타그램 출처에만 있다.
  final String? instagramMediaId;

  /// 초안의 저장 필드: 서버가 가져와 올려 둔 파일 경로(`featured-posts/…`). 서버에 저장된 행은 null.
  final String? mediaPath;
  final String? thumbnailPath;

  /// 사진첩에서 올린 초안의 미리보기 바이트(서버 주소가 없을 때만).
  final Uint8List? previewBytes;

  /// 블로그에서 가져왔으면 원본 글 주소. 서버가 블로그 초안을 저장할 때 본인 확인한 블로그의 글인지 이 값으로 검사하므로
  /// 저장할 때 그대로 보낸다. 다른 출처는 null.
  final String? sourceUrl;

  /// 서버가 내려 준 "한도를 넘어 남에게 보이지 않는 줄"(순서 > 한도). 한도가 4였을 때 4개를 골라 둔 크리에이터의 4번째가
  /// 그렇다. 화면은 끌어 순서를 바꾸면 달라지는 자리(번호)로 흐림을 정하므로([FeaturedPostLimits.maxPosts]), 이 값은
  /// 서버가 저장한 그대로의 표시다.
  final bool hidden;

  /// 영상 초안의 저장 필드: 서버가 올려 둔(인스타에서 복사했거나 앱이 올린) 영상 파일 경로(`featured-videos/…`). 서버에 저장된
  /// 행은 null. 인스타 초안은 이 값을 저장할 때 그대로 보내야 영상이 남는다(안 보내면 첫 화면 그림만 저장된다).
  final String? videoPath;

  /// 영상 길이(초). 영상이 아니면 null. 인스타 초안은 가져온 목록이 알려 준 값, 사진첩 영상은 다시 인코딩한 결과의 길이다.
  final int? durationSec;

  /// 다른 사람의 신고로 숨겨져 본인에게만 보이는 게시물(남에게는 어디에도 나오지 않는다). 흐리게 보이고 `확인 중인 콘텐츠예요.`가 붙는다.
  final bool underReview;

  bool get isDraft => id == null;

  bool get isVideo => kind == FeaturedPostKind.video;
}

/// 인스타그램 게시물 목록의 한 칸(고르기 화면). 서버 `InstagramPostModel`.
class InstagramPost {
  const InstagramPost({
    required this.id,
    required this.kind,
    required this.thumbnailUrl,
    this.caption,
    this.durationSec,
    this.sizeBytes,
  });

  final String id;
  final FeaturedPostKind kind;
  final String thumbnailUrl;
  final String? caption;
  final int? durationSec;
  final int? sizeBytes;

  /// 영상 한도(60초, 100MB)를 넘으면 가져올 수 없다. 길이·크기를 모르면(null) 서버가 막지 않는다.
  bool get importable =>
      kind != FeaturedPostKind.video ||
      ((durationSec ?? 0) <= maxVideoSeconds &&
          (sizeBytes ?? 0) <= maxVideoBytes);

  static const maxVideoSeconds = 60;
  static const maxVideoBytes = 100 * 1024 * 1024;
}

/// 대표 게시물의 한도. 서버 `featured-post-rules.ts`와 같은 값이다.
abstract final class FeaturedPostLimits {
  static const maxPosts = 3;
  static const maxCaptionLength = 40;

  /// 사진첩에서 올리는 사진은 서버 사진 한도(5MB)를 넘지 않게 올리기 전에 긴 변 2048, 품질 85로 줄인다(설계 7.3).
  static const photoMaxSide = 2048;
  static const photoQuality = 85;
}
