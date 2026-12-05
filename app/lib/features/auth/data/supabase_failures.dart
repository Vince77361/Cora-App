import 'dart:async';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart'
    show AuthException, AuthRetryableFetchException, AuthUnknownException;

import '../domain/auth_repository.dart';

/// SDK와 네트워크 오류를 도메인 [AuthFailure]로 바꾼다. 이 경계 밖으로는 SDK 타입이 나가지
/// 않는다. 오류 메시지에는 이메일·전화번호가 섞일 수 있으므로 담지 않고 코드만 남긴다.
AuthFailure toAuthFailure(Object error) {
  if (error is AuthFailure) return error;
  if (error is AuthRetryableFetchException) return const AuthFailure.network();
  if (error is AuthUnknownException &&
      _isConnectionProblem(error.originalError)) {
    return const AuthFailure.network();
  }
  if (_isConnectionProblem(error)) return const AuthFailure.network();
  if (error is AuthException) {
    // 문자·요청이 너무 잦다. 화면은 다른 실패와 같은 "잠시 후 다시 시도해 주세요."이고, 코드로만 구분한다.
    if (isRateLimited(error)) return const AuthFailure.unknown('rate_limited');
    return AuthFailure.unknown(error.code ?? error.statusCode ?? 'auth_error');
  }
  return AuthFailure.unknown('unexpected_${error.runtimeType}');
}

bool _isConnectionProblem(Object error) =>
    error is SocketException ||
    error is http.ClientException ||
    error is TimeoutException;

/// 요청이 너무 잦아 Supabase가 거절했는가. 같은 번호(`over_sms_send_rate_limit`), 같은 IP
/// (`over_request_rate_limit`), 이메일(`over_email_send_rate_limit`)의 코드와 상태 429를 모두 본다
/// (오류 코드는 https://supabase.com/docs/guides/auth/debugging/error-codes, 상태는 게이트웨이가 줄 수도 있어 같이 본다).
bool isRateLimited(AuthException error) =>
    error.code == 'over_sms_send_rate_limit' ||
    error.code == 'over_request_rate_limit' ||
    error.code == 'over_email_send_rate_limit' ||
    error.statusCode == '429';
