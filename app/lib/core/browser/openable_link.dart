/// 서버가 돌려준 링크를 열기 전에 `http`·`https`인지 확인한다. 크리에이터가 낸 주소라 다른 스킴
/// (`javascript:`, `file:` 등)이 섞여 있어도 앱이 열지 않게 한다. 열 수 없는 주소면 null.
Uri? openableLink(String? raw) {
  final uri = Uri.tryParse((raw ?? '').trim());
  if (uri == null || !uri.hasAuthority) return null;
  return (uri.scheme == 'https' || uri.scheme == 'http') ? uri : null;
}

/// 크리에이터 블로그로 열어도 되는 주소만 통과시킨다: `https://m.blog.naver.com/{아이디}` 한 모양뿐이다.
///
/// 서버가 아이디로 이 주소를 만들어 내려 주지만, 앱이 서버의 값을 그대로 믿지 않고 한 번 더 좁힌다
/// (피싱 통로 방어). [openableLink]를 먼저 통과시킨 뒤 `https`, 호스트 정확히 `m.blog.naver.com`, 경로 한
/// 마디만 받는다. 서버가 만들지 않는 모양(계정 정보·포트·질의·조각·뒤 빗금)은 모두 거절한다.
Uri? allowedBlogUrl(String? raw) {
  final uri = openableLink(raw);
  if (uri == null) return null;
  if (uri.scheme != 'https' || uri.host != _blogHost) return null;
  if (uri.userInfo.isNotEmpty || uri.hasQuery || uri.hasFragment) return null;
  if (uri.hasPort && uri.port != 443) return null;
  final segments = uri.pathSegments;
  if (segments.length != 1 || !_blogIdPattern.hasMatch(segments.single)) {
    return null;
  }
  return uri;
}

const _blogHost = 'm.blog.naver.com';

/// 점이 없어 `.`·`..` 같은 경로 조각도 걸러진다.
final _blogIdPattern = RegExp(r'^[A-Za-z0-9_-]+$');
