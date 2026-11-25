/// 블로그 본인 확인 상태(서버 `BlogVerificationModel`). 크리에이터가 [code]를 블로그 소개글에 붙여 넣으면
/// 서버가 RSS 채널 설명에서 찾아 [verified]를 켠다(설계 5-2.3).
class BlogVerification {
  const BlogVerification({
    required this.blogId,
    required this.code,
    required this.verified,
  });

  /// 프로필에 적은 네이버 블로그 아이디.
  final String blogId;

  /// 소개글에 붙여 넣을 확인 코드(`CORA-` + 6자). 비밀값이 아니다(블로그에 공개로 적힌다).
  final String code;

  final bool verified;
}
