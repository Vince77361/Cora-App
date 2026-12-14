import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/domain/auth_repository.dart';
import '../../features/auth/domain/auth_session.dart';
import 'push_token_registrar.dart';

/// [inner]를 감싸 로그아웃 직전에 이 기기의 푸시 토큰 등록을 풀게 한다. `authRepositoryProvider.overrideWith`에서 부른다.
/// 등록기는 로그아웃 때에야 읽어서(값을 미리 잡지 않는다) 인증 저장소와 등록기가 서로를 물고 만들어지지 않는다.
AuthRepository pushAwareAuthRepository(Ref ref, AuthRepository inner) =>
    UnregisterOnSignOutAuthRepository(
      inner,
      beforeSignOut: () => ref.read(pushTokenRegistrarProvider).unregister(),
    );

/// 로그아웃하기 직전에 [beforeSignOut]을 부르는 인증 저장소. 나머지는 감싼 저장소에 그대로 넘긴다.
///
/// 기기 토큰 등록 해제는 로그인이 살아 있을 때만 되므로 로그아웃보다 먼저 해야 한다. 로그아웃을 부르는 곳이 여럿이라
/// (프로필 메뉴, 설정, 동의 화면 등) 한 곳에서 감싸 빠짐없이 부른다. [beforeSignOut]이 던져도 로그아웃은 이어진다.
class UnregisterOnSignOutAuthRepository implements AuthRepository {
  UnregisterOnSignOutAuthRepository(
    this._inner, {
    required this._beforeSignOut,
  });

  final AuthRepository _inner;
  final Future<void> Function() _beforeSignOut;

  @override
  Future<void> signOut() async {
    // 로그아웃을 시작한 계정. 푸시 해제를 기다리는 사이 계정이 바뀌었으면(계정 전환) 새 계정을 끊으면 안 된다.
    final startedFor = _inner.currentSession?.userId;
    try {
      await _beforeSignOut();
    } catch (_) {
      // 푸시 정리가 로그아웃을 막지 않는다.
    }
    if (startedFor != null && _inner.currentSession?.userId != startedFor) {
      return;
    }
    await _inner.signOut();
  }

  @override
  Stream<AuthSession?> watchSession() => _inner.watchSession();

  @override
  AuthSession? get currentSession => _inner.currentSession;

  @override
  Future<String?> validAccessToken() => _inner.validAccessToken();

  @override
  Future<void> requestPhoneCode(String phoneDigits) =>
      _inner.requestPhoneCode(phoneDigits);

  @override
  Future<void> verifyPhoneCode({
    required String phoneDigits,
    required String code,
  }) => _inner.verifyPhoneCode(phoneDigits: phoneDigits, code: code);

  @override
  Future<void> signInWithKakao() => _inner.signInWithKakao();

  @override
  Future<void> signInWithNaver() => _inner.signInWithNaver();

  @override
  String? get currentPhone => _inner.currentPhone;

  @override
  Future<void> requestPhoneChange(String phoneDigits) =>
      _inner.requestPhoneChange(phoneDigits);

  @override
  Future<void> confirmPhoneChange({
    required String phoneDigits,
    required String code,
  }) => _inner.confirmPhoneChange(phoneDigits: phoneDigits, code: code);
}
