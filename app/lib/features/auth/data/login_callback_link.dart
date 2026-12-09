/// 소셜 로그인을 마친 브라우저가 앱을 여는 주소다(Supabase 대시보드의 Redirect URLs 허용 목록과 두
/// 플랫폼의 URL 스킴 설정에도 같은 값이 있다).
const loginCallbackUri = 'cora://login-callback';

const _sessionTokenKeys = ['access_token', 'refresh_token'];
const _errorKeys = ['error', 'error_code', 'error_description'];

/// supabase_flutter가 받은 딥링크를 세션 처리(`getSessionFromUrl`)에 넘겨도 되는가.
/// `FlutterAuthClientOptions.detectSessionInUriPredicate`에 넣는다.
///
/// 왜 좁히는가: 기본 판단은 쿼리나 조각에 `access_token`·`code`·`error`가 하나라도 있으면 참이다. 그러면
/// 공격자가 자기 계정의 토큰을 담은 `cora://…#access_token=…&refresh_token=…` 링크를 퍼뜨려, 누른 사람의
/// 앱 세션을 공격자 계정으로 바꿔 넣을 수 있다(PKCE 모드여도 gotrue는 `access_token`이 있으면 암묵 흐름으로
/// 받아 저장한다). 우리 로그인은 PKCE 코드 흐름만 쓰므로 세션 토큰이 실린 링크는 정상 경로에 없다.
///
/// 참인 링크는 둘이다. 모두 스킴이 `cora`이고 호스트가 `login-callback`이어야 한다.
/// - 쿼리에 `code`: 정상 콜백. 코드 교환은 이 기기가 로그인을 시작할 때 저장한 PKCE 검증값이 있어야
///   성공하므로, 남이 만든 코드로는 세션이 생기지 않는다.
/// - 쿼리에 `error`류: 사용자가 제공자 화면에서 거절했거나 가입이 막힌 경우. 어댑터가 이것으로 취소와
///   실패를 가른다. 세션을 만들지 않고 오류만 알리므로 받아도 해롭지 않다.
///
/// 쿼리든 조각이든 `access_token`·`refresh_token`이 있으면 항상 거짓이다(`code`가 같이 있어도 그렇다).
/// 이 함수는 세션 감지에만 쓰이고, 푸시 탭이나 화면 이동은 go_router가 따로 다룬다.
bool isLoginCallbackLink(Uri uri) {
  if (uri.scheme != 'cora' || uri.host != 'login-callback') return false;

  final Map<String, String> fragment;
  try {
    // 조각이 쿼리 모양이 아니면(예: 잘못된 퍼센트 부호) 읽을 수 없는 링크라 받지 않는다.
    fragment = uri.fragment.isEmpty
        ? const {}
        : Uri.splitQueryString(uri.fragment);
  } on FormatException {
    return false;
  }

  final query = uri.queryParameters;
  for (final key in _sessionTokenKeys) {
    if (query.containsKey(key) || fragment.containsKey(key)) return false;
  }
  return query.containsKey('code') || _errorKeys.any(query.containsKey);
}
