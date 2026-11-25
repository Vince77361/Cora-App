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
      other.naverBlogId == naverBlogId;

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
  );
}
