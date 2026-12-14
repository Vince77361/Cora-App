import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:supabase_flutter/supabase_flutter.dart'
    show AuthException, AuthRetryableFetchException, GoTrueClient, Session;

import '../../../core/accounts/session_transfer.dart';
import '../../../core/time/clock.dart';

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
    this.refreshMargin = const Duration(minutes: 2),
    this._clock = const SystemClock(),
  });

  final Clock _clock;

  /// 액세스 토큰이 이만큼 안에 끝나면 미리 갱신한다. SDK는 끝나기 30초 안에서 `recoverSession`이 직접 갱신하는데,
  /// 그 갱신은 실패하면 지금 세션까지 지우므로 [activate]가 네트워크를 타지 않도록 넉넉히 잡는다.
  final Duration refreshMargin;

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

  // 액세스 토큰이 [refreshMargin] 안에 끝나는가(만료 시각을 모르면 끝난 것으로 본다).
  bool _nearExpiry(Session session) {
    final expiresAt = session.expiresAt;
    if (expiresAt == null) return true;
    final expires = DateTime.fromMillisecondsSinceEpoch(expiresAt * 1000);
    return expires.difference(_clock.now()) <= refreshMargin;
  }

  @override
  Future<bool> refreshCurrentIfNeeded() async {
    final session = _auth.currentSession;
    if (session == null || !_nearExpiry(session)) return true;
    try {
      await _auth.refreshSession().timeout(refreshTimeout);
    } catch (error) {
      _log('지금 세션 갱신 실패', error);
    }
    // 갱신이 영구 실패했으면 SDK가 로그아웃으로 알렸으므로 세션이 없다(이어가도 된다: 떠날 계정이 없다).
    // 세션이 남아 있는데 여전히 끝이 가까우면 갱신이 늦게 끝날 수 있어 전환을 멈춰야 한다.
    final after = _auth.currentSession;
    return after == null || !_nearExpiry(after);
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
    // 액세스 토큰이 넉넉히 남았으면 서버에 가지 않는다. 폐기된 세션은 다음 API 요청의 401이 로그아웃으로 알린다.
    // 끝이 가까우면 지금 갱신해 두어, 이어지는 activate가 네트워크를 타다 실패하는 일이 없게 한다.
    if (!_nearExpiry(session)) return stored;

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
    } on AuthRetryableFetchException catch (error) {
      // AuthException의 하위형이라 아래보다 먼저 잡아야 한다. 연결 문제는 세션이 끝났다는 뜻이 아니다.
      _log('세션 복원 실패(재시도 가능)', error);
      throw const SessionRestoreException(permanent: false);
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
