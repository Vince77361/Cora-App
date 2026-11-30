/// 미리 보기를 열어도 되는 네이버 블로그 이미지 호스트. 서버 `api/src/core/integrations/blog-feed/naver-hosts.ts`의
/// `NAVER_BLOG_IMAGE_HOSTS`와 같은 목록이다(둘을 함께 고친다). 서버가 이미 거른 주소지만 앱도 한 번 더 거른다 —
/// 서버를 믿지 않는 이중 검사(설계 5-2.5, Ruling 25).
const naverImageHosts = <String>{
  'blogthumb.pstatic.net',
  'postfiles.pstatic.net',
  'blogfiles.pstatic.net',
  'mblogthumb-phinf.pstatic.net',
  'blogpfthumb-phinf.pstatic.net',
};

/// 앱이 이 주소를 직접 열어도 되는지. `https`·기본 포트·사용자 정보 없음·호스트가 목록과 정확히 같을 때만이다
/// (서버 `parseAllowedImageUrl`과 같은 규칙). 접미사로 비교하면 `postfiles.pstatic.net.evil.example`이 끼어든다.
bool isAllowedNaverImageUrl(String value) {
  final uri = Uri.tryParse(value);
  if (uri == null) return false;
  return uri.scheme == 'https' &&
      !uri.hasPort &&
      uri.userInfo.isEmpty &&
      naverImageHosts.contains(uri.host);
}
