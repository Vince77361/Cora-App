/// 블로그 글 후보 하나(서버 `BlogPostCandidateModel`). 가져오기 화면이 글 머리와 사진 격자로 보인다.
class BlogPostCandidate {
  const BlogPostCandidate({
    required this.title,
    required this.link,
    required this.publishedAt,
    required this.imageUrls,
  });

  final String title;

  /// 글 주소(`https://blog.naver.com/{아이디}/{글 번호}`). 가져오기 요청에 그대로 보낸다.
  final String link;

  /// 발행 시각. RSS에 없거나 읽을 수 없으면 null.
  final DateTime? publishedAt;

  /// 본문 속 사진 주소(최대 10장). 사진이 없는 글이면 빈 목록.
  final List<String> imageUrls;

  /// 이 글의 사진을 가져와 저장할 수 있는지. 서버가 글 제목의 첫 줄을 한 줄 설명으로 넣고, 저장 규칙이 빈 설명을
  /// 막는다. 대표 게시물 화면에는 설명을 고치는 곳이 없어 제목이 빈 글의 사진은 저장까지 갈 수 없으므로 고르지 못하게 한다.
  bool get hasCaption => blogCaptionLine(title) != null;
}

/// 글 제목에서 서버가 만드는 한 줄 설명의 앞부분. 서버 `firstLine`(`api/src/accounts/creators/featured-post-rules.ts`)과
/// 같은 규칙으로 앞뒤 공백을 떼고 첫 줄만 남기며, 비면 null이다(40자 자르기는 서버가 한다).
String? blogCaptionLine(String title) {
  final line = title.trim().split(RegExp(r'\r?\n')).first.trim();
  return line.isEmpty ? null : line;
}
