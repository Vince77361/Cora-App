import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 서버의 돌아오는 주소(`/sns/oauth/instagram/callback`)가 302로 앱을 여는 딥링크를 읽은 값이다.
/// 승인이 끝나 `code`와 `state`가 실려 왔거나, 사용자가 거절·취소해 [denied]이거나 둘 중 하나다.
class SnsCallback {
  const SnsCallback.granted({
    required String this.code,
    required String this.state,
  }) : denied = false;

  const SnsCallback.denied() : code = null, state = null, denied = true;

  final String? code;
  final String? state;

  /// 승인 화면에서 거절했거나 오류가 났다. 이유는 앱이 구분하지 않고 실패 문구 하나로 보인다.
  final bool denied;

  @override
  bool operator ==(Object other) =>
      other is SnsCallback &&
      other.code == code &&
      other.state == state &&
      other.denied == denied;

  @override
  int get hashCode => Object.hash(code, state, denied);
}

/// `cora://sns-callback?platform=instagram&code=…&state=…`(또는 `&error=denied`)를 읽는다.
/// 스킴·호스트·플랫폼이 다르거나 필요한 값이 없으면 null이다.
///
/// 이 값은 신뢰하지 않는다. 남이 만든 링크일 수 있어서, `state`가 이 사용자에게 낸 것인지는 서버가
/// 연결을 마칠 때 본다. 여기서는 모양만 거른다.
SnsCallback? parseSnsCallback(Uri uri) {
  if (uri.scheme != 'cora' || uri.host != 'sns-callback') return null;
  final query = uri.queryParameters;
  if (query['platform'] != 'instagram') return null;
  if (query.containsKey('error')) return const SnsCallback.denied();
  final code = query['code'];
  final state = query['state'];
  if (code == null || code.isEmpty || state == null || state.isEmpty) {
    return null;
  }
  return SnsCallback.granted(code: code, state: state);
}

/// 앱이 받은 딥링크의 흐름. main.dart가 `app_links`(첫 링크 포함)로 바꿔 끼우고, 기본은 아무것도 주지 않는다.
final snsCallbackLinksProvider = Provider<Stream<Uri>>(
  (ref) => const Stream.empty(),
);
