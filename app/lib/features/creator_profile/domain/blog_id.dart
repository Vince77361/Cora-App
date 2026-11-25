/// 크리에이터가 붙여 넣은 네이버 블로그 주소에서 아이디만 뗀다.
///
/// 서버는 주소가 아니라 아이디만 받는다(앱이 아무 사이트나 열지 못하게 하려는 것이다). 그래서 사람이
/// `https://blog.naver.com/abc`나 `m.blog.naver.com/abc/223…`를 그대로 붙여 넣어도 되게 앱이 먼저 푼다.
/// 네이버 블로그 주소가 아니면 입력을 그대로 돌려준다: 판단은 서버가 하고, 거절 문구가 칸 아래에 보인다.
String blogIdFrom(String input) {
  final text = input.trim();
  if (text.isEmpty) return '';
  // 아이디만 적은 경우(점과 빗금이 없다).
  if (!text.contains('/') && !text.contains('.')) return text;

  final uri = Uri.tryParse(text.contains('://') ? text : 'https://$text');
  if (uri == null || !_blogHosts.contains(uri.host.toLowerCase())) return text;

  // 옛 주소 `PostView.naver?blogId=abc`는 아이디가 질문 부분에 있다.
  final queryId = uri.queryParameters['blogId'];
  if (queryId != null && queryId.isNotEmpty) return queryId;

  final segments = uri.pathSegments.where((s) => s.isNotEmpty);
  if (segments.isEmpty) return text;
  final first = segments.first;
  // `PostView.naver`처럼 아이디가 아닌 쪽 주소는 풀지 않는다.
  return first.contains('.') ? text : first;
}

const _blogHosts = {'blog.naver.com', 'm.blog.naver.com'};
