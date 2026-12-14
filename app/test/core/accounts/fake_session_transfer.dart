import 'dart:async';

import 'package:cora/core/accounts/session_transfer.dart';
import 'package:cora/features/auth/domain/auth_session.dart';

import '../../features/auth/fake_auth_repository.dart';

/// 손으로 쓴 가짜 세션 이동기. 세션 문자열은 `tok:<사용자>:<액세스 토큰>` 모양이다(토큰이 로그와 문구에 새는지
/// 시험이 `tok:`로 찾는다). 실제 인증 저장소 대신 [FakeAuthRepository]의 세션을 바꾼다.
class FakeSessionTransfer implements SessionTransfer {
  FakeSessionTransfer(this.auth, {this.phones = const {}});

  final FakeAuthRepository auth;

  /// 사용자별 휴대폰 번호. 계정이 바뀌면 [FakeAuthRepository.currentPhone]이 이 값으로 바뀐다.
  final Map<String, String> phones;

  /// 계정별로 [prepare]가 던질 오류(그 계정의 세션이 끝난 상황 등).
  final prepareErrors = <String, SessionRestoreException>{};

  /// 설정하면 [activate]가 이 오류를 던진다.
  SessionRestoreException? activateError;

  /// 불린 순서. `prepare:<사용자>`, `activate:<사용자>`.
  final calls = <String>[];

  /// 설정하면 [refreshCurrentIfNeeded]가 지금 세션의 토큰을 이 값으로 갈아 끼운다(전환 전에 갱신이 끝난 것처럼).
  String? refreshCurrentTo;

  /// 설정하면 [prepare]가 이 Completer가 끝날 때까지 기다린다(전환이 오래 걸리는 상황).
  Completer<void>? prepareGate;

  var _fresh = 0;

  /// [userId] 계정의 저장된 세션 문자열을 만든다(시험이 저장소를 채울 때).
  static String sessionOf(String userId, [String token = 'old']) =>
      'tok:$userId:$token';

  static String _userOf(String serialized) => serialized.split(':')[1];

  @override
  ExportedSession? exportCurrent() {
    final session = auth.currentSession;
    if (session == null) return null;
    return ExportedSession(
      userId: session.userId,
      serialized: sessionOf(session.userId, session.accessToken),
    );
  }

  /// true이면 [refreshCurrentIfNeeded]가 갱신에 실패하고 세션이 여전히 끝이 가까운 것처럼 false를 돌려준다.
  bool refreshCurrentFails = false;

  @override
  Future<bool> refreshCurrentIfNeeded() async {
    calls.add('refreshCurrent');
    if (refreshCurrentFails) return false;
    final token = refreshCurrentTo;
    final session = auth.currentSession;
    if (token == null || session == null) return true;
    auth.setSession(AuthSession(userId: session.userId, accessToken: token));
    return true;
  }

  @override
  Future<String> prepare(String stored) async {
    final userId = _userOf(stored);
    calls.add('prepare:$userId');
    await prepareGate?.future;
    final error = prepareErrors[userId];
    if (error != null) throw error;
    return sessionOf(userId, 'fresh${++_fresh}');
  }

  @override
  Future<void> activate(String prepared) async {
    final userId = _userOf(prepared);
    calls.add('activate:$userId');
    final error = activateError;
    if (error != null) throw error;
    auth.currentPhone = phones[userId];
    auth.setSession(
      AuthSession(userId: userId, accessToken: prepared.split(':')[2]),
    );
  }
}
