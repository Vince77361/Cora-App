import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:supabase_flutter/supabase_flutter.dart'
    show AuthException, AuthRetryableFetchException, GoTrueClient, Session;

import '../../../core/accounts/session_transfer.dart';

/// Supabase SDK로 로그인 세션을 꺼내고 갈아 끼운다. 계정 전환이 쓴다.
///
/// 세션 문자열은 SDK가 보안 저장소에 두는 것과 같은 JSON(`Session.toJson`)이다.
///
/// 저장된 세션을 바로 `recoverSession`으로 복원하지 않고, 만료됐으면 **따로 만든 임시 클라이언트**로 먼저
/// 갱신한다. SDK의 복원은 갱신이 실패하면(리프레시 토큰 만료·폐기) 지금 로그인 세션까지 지우고 `signedOut`을
/// 내보내서, 전환에 실패하면 지금 계정이 로그아웃되어 버린다. 임시 클라이언트는 지금 세션과 저장소를 공유하지
/// 않으므로 실패해도 지금 계정이 그대로다. 성공해서 갱신된 세션은 네트워크 없이 복원된다.
class SupabaseSessionTransfer implements SessionTransfer {
  SupabaseSessionTransfer(
    this._auth, {
    required this._probeFactory,
    this.refreshTimeout = const Duration(seconds: 15),
  });

  final GoTrueClient _auth;

  /// 갱신 전용 임시 클라이언트를 만든다. 세션 저장소를 붙이지 않고 자동 갱신을 끈 것이어야 한다.
  final GoTrueClient Function() _probeFactory;

  /// 갱신이 이보다 오래 걸리면 네트워크 문제로 보고 포기한다(SDK는 서버 오류를 길게 재시도한다).
  final Duration refreshTimeout;

  @override
  ExportedSession? exportCurrent() {
    final session = _auth.currentSession;
    if (session == null) return null;
    return ExportedSession(
      userId: session.user.id,
      serialized: jsonEncode(session.toJson()),
    );
  }

  @override
  Future<String> prepare(String stored) async {
    final Session? session;
    try {
      session = Session.fromJson(jsonDecode(stored) as Map<String, dynamic>);
    } catch (_) {
      throw const SessionRestoreException(permanent: true);
    }
    if (session == null) throw const SessionRestoreException(permanent: true);
    // 액세스 토큰이 아직 유효하면 서버에 가지 않는다. 폐기된 세션은 다음 API 요청의 401이 로그아웃으로 알린다.
    if (!session.isExpired) return stored;

    final refreshToken = session.refreshToken;
    if (refreshToken == null) {
      throw const SessionRestoreException(permanent: true);
    }
    final probe = _probeFactory();
    try {
      final response = await probe
          .refreshSession(refreshToken)
          .timeout(refreshTimeout);
      final fresh = response.session;
      if (fresh == null) throw const SessionRestoreException(permanent: true);
      return jsonEncode(fresh.toJson());
    } on SessionRestoreException {
      rethrow;
    } on AuthRetryableFetchException catch (error) {
      _log('저장된 세션 갱신 실패(재시도 가능)', error);
      throw const SessionRestoreException(permanent: false);
    } on AuthException catch (error) {
      // 리프레시 토큰이 없거나 이미 썼거나 폐기됐다. 다시 로그인해야 한다.
      _log('저장된 세션 갱신 거절', error);
      throw const SessionRestoreException(permanent: true);
    } catch (error) {
      // 시간 초과, 연결 끊김 등. 세션이 끝났다는 뜻이 아니다.
      _log('저장된 세션 갱신 실패', error);
      throw const SessionRestoreException(permanent: false);
    } finally {
      probe.dispose();
    }
  }

  @override
  Future<void> activate(String prepared) async {
    try {
      await _auth.recoverSession(prepared);
    } on AuthException catch (error) {
      _log('세션 복원 실패', error);
      throw const SessionRestoreException(permanent: true);
    } on FormatException catch (error) {
      // 세션 문자열이 깨졌다. 다시 해도 같다.
      _log('세션 복원 실패', error);
      throw const SessionRestoreException(permanent: true);
    } catch (error) {
      _log('세션 복원 실패', error);
      throw const SessionRestoreException(permanent: false);
    }
  }

  // 토큰이나 서버 메시지가 섞이지 않게 오류의 코드·종류만 남긴다.
  static void _log(String what, Object error) {
    if (!kDebugMode) return;
    final code = error is AuthException
        ? (error.code ?? error.statusCode)
        : error.runtimeType;
    debugPrint('[accounts] $what: $code');
  }
}
