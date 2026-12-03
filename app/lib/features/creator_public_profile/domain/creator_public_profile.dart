/// 사장님이 보는 크리에이터 프로필의 대표 게시물 한 장. 사진(영상이면 첫 화면 그림)과 한 줄, 영상이면 영상 주소와
/// 길이가 있다. 신고로 숨겨진 게시물은 남에게 내려오지 않는다.
class ProfilePost {
  const ProfilePost({
    required this.id,
    this.photoUrl,
    this.caption,
    this.videoUrl,
    this.durationSec,
  });

  /// 대표 게시물 id. 신고에 그대로 보낸다.
  final String id;
  final String? photoUrl;

  /// 한 줄 설명. 서버가 옛 데이터를 비워 둘 수 있어 null일 수 있다.
  final String? caption;

  /// 영상 파일 주소. 사진이거나 영상 파일이 없는 옛 인스타그램 영상이면 null이다(그림 한 장으로 다룬다).
  final String? videoUrl;

  /// 영상 길이(초). 영상일 때만 있다.
  final int? durationSec;

  bool get isVideo => (videoUrl ?? '').isNotEmpty;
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

extension CreatorPublicProfilePosts on CreatorPublicProfile {
  /// 대표 게시물 [postId]를 뺀 프로필. 신고한 게시물을 화면에서 바로 뺄 때 쓴다.
  CreatorPublicProfile withoutPost(String postId) => CreatorPublicProfile(
    creatorId: creatorId,
    displayName: displayName,
    photoUrl: photoUrl,
    instagramHandle: instagramHandle,
    followers: followers,
    contentFocus: contentFocus,
    nationwide: nationwide,
    regionSido: regionSido,
    regionSigungu: regionSigungu,
    tags: tags,
    bio: bio,
    blogUrl: blogUrl,
    posts: [
      for (final post in posts)
        if (post.id != postId) post,
    ],
  );
}
