import '../../principles/domain/principles.dart' show FeeBand;

/// 크리에이터의 최소 프로필(가게 사장님에게 보이는 이름·활동 지역·사진).
class CreatorProfile {
  const CreatorProfile({
    required this.displayName,
    this.nationwide = false,
    this.regionSido,
    this.regionSigungu,
    this.contentFocus,
    this.instagramHandle,
    this.photoUrl,
    this.cardHeadline,
    this.cardPhotoUrl,
    this.bio,
    this.naverBlogId,
    this.customTags = const [],
    this.principleTags = const [],
    this.availableFrom,
    this.feeBand,
  });

  final String displayName;

  /// 활동 지역을 가리지 않는다(전국). 켜져 있으면 [regionSido]와 [regionSigungu]는 null이다.
  final bool nationwide;
  final String? regionSido;
  final String? regionSigungu;
  final String? contentFocus;
  final String? instagramHandle;

  /// 사진을 볼 수 있는 주소. 사진이 없으면 null.
  final String? photoUrl;

  /// 브랜드가 보는 카드의 `대표 콘텐츠 한 줄`(최대 40자)과 `대표 사진`의 주소. 없으면 null.
  final String? cardHeadline;
  final String? cardPhotoUrl;

  /// 소개 글(100자까지)과 네이버 블로그 아이디. 없으면 null.
  final String? bio;
  final String? naverBlogId;

  /// 내가 단 자유 꼬리표(최대 3개, 앞의 `#` 없음)와 협업 원칙에서 저절로 생기는 꼬리표. 원칙이 없으면
  /// [principleTags]는 빈 목록이다.
  final List<String> customTags;
  final List<String> principleTags;

  /// 작업을 다시 받을 수 있는 날(날짜만). 없으면 null.
  final DateTime? availableFrom;

  /// 협업 원칙에서 온 희망 제작비 구간. 원칙을 아직 안 정했으면 null.
  final FeeBand? feeBand;

  @override
  bool operator ==(Object other) =>
      other is CreatorProfile &&
      other.displayName == displayName &&
      other.nationwide == nationwide &&
      other.regionSido == regionSido &&
      other.regionSigungu == regionSigungu &&
      other.contentFocus == contentFocus &&
      other.instagramHandle == instagramHandle &&
      other.photoUrl == photoUrl &&
      other.cardHeadline == cardHeadline &&
      other.cardPhotoUrl == cardPhotoUrl &&
      other.bio == bio &&
      other.naverBlogId == naverBlogId &&
      _sameList(other.customTags, customTags) &&
      _sameList(other.principleTags, principleTags) &&
      other.availableFrom == availableFrom &&
      other.feeBand == feeBand;

  static bool _sameList(List<String> a, List<String> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  @override
  int get hashCode => Object.hash(
    displayName,
    nationwide,
    regionSido,
    regionSigungu,
    contentFocus,
    instagramHandle,
    photoUrl,
    cardHeadline,
    cardPhotoUrl,
    bio,
    naverBlogId,
    Object.hashAll(customTags),
    Object.hashAll(principleTags),
    availableFrom,
    feeBand,
  );
}
