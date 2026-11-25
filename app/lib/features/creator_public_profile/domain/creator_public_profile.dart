/// 사장님이 보는 크리에이터 프로필의 대표 게시물 한 장. 사진과 한 줄만 있다.
class ProfilePost {
  const ProfilePost({this.photoUrl, this.caption});

  final String? photoUrl;

  /// 한 줄 설명. 서버가 옛 데이터를 비워 둘 수 있어 null일 수 있다.
  final String? caption;
}

/// 사장님이 보는 크리에이터의 공개 프로필(B5). 크리에이터가 공개한 정보만 있고 협업 성과(완료 수·조회수·정산·
/// 좋아요)는 일부러 없다 — 성과는 협업 당사자만 보는 규칙이다.
class CreatorPublicProfile {
  const CreatorPublicProfile({
    required this.creatorId,
    required this.displayName,
    this.photoUrl,
    this.instagramHandle,
    this.followers,
    this.contentFocus,
    this.nationwide = false,
    this.regionSido,
    this.regionSigungu,
    this.tags = const [],
    this.bio,
    this.blogUrl,
    this.posts = const [],
  });

  final String creatorId;

  /// 활동 이름. 화면에는 실명이 아니라 이것을 보인다.
  final String displayName;
  final String? photoUrl;
  final String? instagramHandle;
  final int? followers;
  final String? contentFocus;

  /// 지역 상관없음. true이면 [regionSido]·[regionSigungu]는 null이다.
  final bool nationwide;
  final String? regionSido;
  final String? regionSigungu;
  final List<String> tags;
  final String? bio;

  /// 서버가 블로그 아이디로 만든 `https://m.blog.naver.com/{아이디}`. 없으면 null. 열기 전에 앱이 한 번 더 검사한다.
  final String? blogUrl;

  /// 대표 게시물(0~3개, 차례대로).
  final List<ProfilePost> posts;
}
