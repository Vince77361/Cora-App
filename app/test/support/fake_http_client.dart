import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

/// 서버의 401 응답 본문(공통 오류 형식).
const unauthenticatedBody =
    '{"error":{"code":"UNAUTHENTICATED","message":"로그인이 필요해요.","details":null}}';

/// 서버 ConsentGuard가 약관 미동의 사용자에게 보내는 403 본문(`api/src/accounts/consents/consent.guard.ts`).
const consentRequiredBody =
    '{"error":{"code":"FORBIDDEN","message":"약관에 동의해 주세요.","details":{"reason":"CONSENT_REQUIRED"}}}';

/// 서버 AuthGuard가 이용이 정지된 사용자에게 보내는 403 본문(`api/src/core/auth/auth.guard.ts`).
const accountSuspendedBody =
    '{"error":{"code":"FORBIDDEN","message":"이용이 정지된 계정이에요.","details":{"reason":"ACCOUNT_SUSPENDED"}}}';

/// 약관과 상관없는 403 본문(권한이 없는 요청).
const forbiddenBody =
    '{"error":{"code":"FORBIDDEN","message":"권한이 없어요.","details":null}}';

/// 손으로 쓴 가짜 HTTP 클라이언트. 받은 요청을 모으고 정해 둔 상태 코드로 답한다.
class FakeHttpClient extends http.BaseClient {
  int statusCode = 200;
  String body =
      '{"id":"user-1","role":null,"consentRequired":false,"consentReason":null,"ageConfirmationRequired":false}';

  /// 설정하면 요청마다 이 함수가 돌려주는 상태 코드로 답한다([statusCode]보다 우선).
  int Function(http.BaseRequest request)? respond;

  /// 설정하면 답하기 전에 이 Completer가 끝날 때까지 기다린다(동시 요청 흉내).
  Completer<void>? gate;

  /// 답하기 직전에 부른다(요청이 날아가는 사이 세션이 바뀌는 상황 흉내).
  void Function()? beforeRespond;

  final requests = <http.BaseRequest>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    requests.add(request);
    final wait = gate;
    if (wait != null) await wait.future;
    beforeRespond?.call();
    return http.StreamedResponse(
      Stream.value(utf8.encode(body)),
      respond?.call(request) ?? statusCode,
      headers: {'content-type': 'application/json'},
      request: request,
    );
  }
}
