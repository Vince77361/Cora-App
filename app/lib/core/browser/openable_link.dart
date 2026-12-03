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

/// 약관 문서로 열어도 되는 주소만 통과시킨다: 앱 설정의 `LEGAL_URL`과 `https` 스킴·호스트·포트가 같은 주소다.
/// 경로와 `#terms`·`#privacy` 같은 조각은 달라도 된다(같은 문서의 부분이거나 같은 곳의 다른 문서).
/// [legalUrl]이 비었거나 `https`가 아니면 아무것도 열지 않는다. 계정 정보가 든 주소는 거절한다.
Uri? allowedLegalUrl(String? raw, String legalUrl) {
  final legal = Uri.tryParse(legalUrl.trim());
  if (legal == null || !legal.hasAuthority || legal.scheme != 'https') {
    return null;
  }
  final uri = openableLink(raw);
  if (uri == null) return null;
  if (uri.scheme != 'https' || uri.host != legal.host) return null;
  if (uri.userInfo.isNotEmpty || uri.port != legal.port) return null;
  return uri;
}
