import 'dart:async';
import 'dart:convert';

import 'package:cora_api/api.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../../features/auth/domain/auth_repository.dart';
import '../../features/auth/domain/account_suspended_provider.dart';
import '../../features/auth/domain/auth_repository_provider.dart';
import '../../features/onboarding/presentation/viewmodels/me_view_model.dart';
import '../config/app_config_provider.dart';
import 'api_error.dart';
import 'timeout_http_client.dart';

/// 실제로 요청을 보내는 HTTP 클라이언트. 테스트가 가짜로 바꿔 끼운다.
final httpClientProvider = Provider<http.Client>((ref) {
  final client = http.Client();
  ref.onDispose(client.close);
  return client;
});

/// NestJS API 클라이언트(OpenAPI에서 생성).
///
/// - 요청마다 그 순간의 유효한 토큰을 `Authorization: Bearer`로 붙인다. 토큰을 한 번 읽어
///   넣어 두면 갱신된 뒤에도 옛 토큰을 보내게 되고, 만료된 토큰은 먼저 갱신한다.
/// - 서버가 지금 세션의 토큰에 401로 답하면 로그아웃한다. 세션이 끝나면 라우터가 로그인
///   화면으로 보낸다.
/// - 서버가 403 CONSENT_REQUIRED로 답하면(앱을 켠 채로 약관 버전이 올랐다) 내 정보를 다시 읽는다.
///   라우터가 `consentRequired`를 보고 동의 화면으로 보낸다.
/// - 서버가 403 ACCOUNT_SUSPENDED로 답하면(운영자가 이용을 정지했다) 정지 표시를 켠다.
///   라우터가 정지 안내 화면으로 보낸다(로그아웃 말고는 할 수 있는 것이 없다).
final apiClientProvider = Provider<ApiClient>((ref) {
  final config = ref.watch(appConfigProvider);
  final auth = ref.watch(authRepositoryProvider);
  return ApiClient(
      basePath: config.apiBaseUrl,
      authentication: _SessionBearerAuth(auth),
    )
    ..client = _SessionGuardClient(
      // 응답이 없는 연결에서 요청이 끝나지 않고 첫 화면이 빈 채로 남지 않게 시간을 제한한다.
      TimeoutHttpClient(ref.watch(httpClientProvider)),
      auth,
      // 내 정보 provider를 만들 때가 아니라 403을 받은 때에만 읽는다(저장소가 이 클라이언트를 쓰므로
      // 만들 때 읽으면 서로를 기다린다). 클라이언트가 버려진 뒤에 온 응답은 무시한다.
      onConsentRequired: () {
        if (!ref.mounted) return;
        unawaited(
          ref.read(meViewModelProvider.notifier).reloadAfterConsentRequired(),
        );
      },
      onAccountSuspended: () {
        if (!ref.mounted) return;
        ref.read(accountSuspendedProvider.notifier).markSuspended();
      },
    );
});

/// 요청을 보낼 때마다 유효한 토큰을 받아 붙인다.
class _SessionBearerAuth implements Authentication {
  _SessionBearerAuth(this._auth);

  final AuthRepository _auth;

  @override
  Future<void> applyToParams(
    List<QueryParam> queryParams,
    Map<String, String> headerParams,
  ) async {
    // 만료된 토큰이면 갱신이 끝난 뒤의 토큰을 받는다. 만료 토큰을 보내 401을 받고 멀쩡한
    // 세션을 로그아웃하는 일을 막는다. 갱신 요청이 멈추면 제한 시간 뒤에 토큰 없이 보낸다.
    // 그 요청이 401을 받아도 지금 세션의 토큰으로 보낸 것이 아니라서 로그아웃하지 않고,
    // 호출한 쪽은 오류 화면과 "다시 시도"를 보게 된다.
    final token = await _auth.validAccessToken().timeout(
      apiRequestTimeout,
      onTimeout: () => null,
    );
    if (token != null && token.isNotEmpty) {
      headerParams['Authorization'] = 'Bearer $token';
    }
  }
}

/// 응답을 보고 세션을 지키는 HTTP 클라이언트 감싸개: 401이면 로그아웃하고, 403 CONSENT_REQUIRED면
/// [onConsentRequired]를, 403 ACCOUNT_SUSPENDED면 [onAccountSuspended]를 부른다.
class _SessionGuardClient extends http.BaseClient {
  _SessionGuardClient(
    this._inner,
    this._auth, {
    required this.onConsentRequired,
    required this.onAccountSuspended,
  });

  final http.Client _inner;
  final AuthRepository _auth;
  final void Function() onConsentRequired;
  final void Function() onAccountSuspended;

  /// 진행 중인 로그아웃. 동시에 온 401이 로그아웃을 여러 번 부르지 않게 한다.
  Future<void>? _signingOut;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final response = await _inner.send(request);
    if (response.statusCode == 401) {
      // 기기의 세션은 signOut이 부르는 즉시 지워지고(SDK가 서버 요청보다 먼저 지운다) 라우터가
      // 로그인 화면으로 보낸다. 서버 쪽 무효화 왕복은 기다리지 않는다. 호출한 쪽이 401을
      // 다루는 동안 세션은 이미 정리되어 있고, 느린 네트워크가 오류 표시를 붙잡지도 않는다.
      _signOutIfCurrent(request.headers['Authorization']);
    }
    if (response.statusCode == 403) return _inspectForbidden(response);
    return response;
  }

  /// 403의 본문이 약관 동의 요구나 이용 정지인지 본다. 본문은 한 번만 읽히는 스트림이라 읽은 뒤 같은 내용으로
  /// 다시 감싸 호출한 쪽(생성된 클라이언트의 오류 처리)이 그대로 받게 한다. 403 본문은 작다.
  /// 중복 호출은 내 정보 쪽이 막는다(진행 중인 읽기가 있으면 합친다).
  Future<http.StreamedResponse> _inspectForbidden(
    http.StreamedResponse response,
  ) async {
    final bytes = await response.stream.toBytes();
    final body = utf8.decode(bytes, allowMalformed: true);
    final error = ApiError.fromResponse(response.statusCode, body);
    if (error.isConsentRequired) {
      onConsentRequired();
    } else if (error.isAccountSuspended) {
      onAccountSuspended();
    }
    return http.StreamedResponse(
      Stream.value(bytes),
      response.statusCode,
      contentLength: bytes.length,
      request: response.request,
      headers: response.headers,
      isRedirect: response.isRedirect,
      persistentConnection: response.persistentConnection,
      reasonPhrase: response.reasonPhrase,
    );
  }

  void _signOutIfCurrent(String? sentAuthorization) {
    // 진행 중인 로그아웃이 있으면 동시에 온 401이 또 부르지 않는다.
    if (_signingOut != null) return;
    final token = _auth.currentSession?.accessToken;
    // 요청을 보낸 뒤 세션이 바뀌었으면(토큰 갱신, 로그아웃, 다른 계정으로 로그인) 이 401은
    // 지난 토큰에 대한 답이다. 지금 세션은 멀쩡하므로 끊지 않는다.
    if (token == null || sentAuthorization != 'Bearer $token') return;
    _signingOut = _signOut().whenComplete(() => _signingOut = null);
  }

  Future<void> _signOut() async {
    try {
      await _auth.signOut();
    } catch (error) {
      // 로그아웃이 실패해도 원래의 401 응답은 그대로 호출한 쪽에 돌려준다.
      if (kDebugMode) debugPrint('[auth] 401 뒤 로그아웃 실패: ${error.runtimeType}');
    }
  }
}
