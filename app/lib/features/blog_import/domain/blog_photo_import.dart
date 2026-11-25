import '../../featured_posts/domain/featured_post.dart';

/// 가져오기 화면에서 고른 사진 한 장. 서버는 목록이 준 글 주소와 사진 주소 짝이 RSS에 그대로 있을 때만 받는다.
class BlogPhotoPick {
  const BlogPhotoPick({required this.postLink, required this.imageUrl});

  final String postLink;
  final String imageUrl;

  @override
  bool operator ==(Object other) =>
      other is BlogPhotoPick &&
      other.postLink == postLink &&
      other.imageUrl == imageUrl;

  @override
  int get hashCode => Object.hash(postLink, imageUrl);

  // 주소에 블로그 아이디가 들어 있어 로그에 남기지 않는다.
  @override
  String toString() => 'BlogPhotoPick()';
}

/// 가져오기 결과. 가져오기 화면이 이 값으로 닫히고(본인 확인 화면을 거쳐도 그대로) 대표 게시물 화면이 받는다.
/// [drafts]는 고른 차례대로의 저장 전 초안이고, [failedCount]는 서버가 받지 못한 사진 수다(나머지는 가져온다).
class BlogPhotoImport {
  const BlogPhotoImport({required this.drafts, required this.failedCount});

  final List<FeaturedPost> drafts;
  final int failedCount;
}
