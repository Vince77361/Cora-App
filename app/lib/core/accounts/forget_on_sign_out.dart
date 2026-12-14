import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/domain/auth_repository.dart';
import '../../features/auth/domain/auth_session.dart';
import 'account_providers.dart';

/// [inner]를 감싸 로그아웃한 계정을 저장 목록에서 지우게 한다. `authRepositoryProvider.overrideWith`에서
/// 푸시 정리를 감싼 저장소를 다시 한 번 감싸 쓴다.
///
/// 로그아웃은 설정, 프로필 메뉴, 동의·역할·정지 화면, 회원 탈퇴, 401 자동 로그아웃이 모두 이 저장소의 `signOut`을
/// 부른다. 한 곳에서 감싸야 어느 길로 나가든 그 계정이 목록에 남지 않는다.
AuthRepository accountAwareAuthRepository(Ref ref, AuthRepository inner) =>
    ForgetOnSignOutAuthRepository(
      inner,
      forget: (userId) => ref.read(accountSwitcherProvider).forget(userId),
    );

/// 로그아웃이 끝난 뒤 그 계정([forget])을 지우는 인증 저장소. 나머지는 감싼 저장소에 그대로 넘긴다.
///
/// 로그아웃 **뒤에** 지운다: 로그아웃이 끝난 세션은 더 저장되지 않으므로(세션 변화에 따른 자동 저장은 세션이
/// 있을 때만 한다) 지운 계정이 되살아나지 않는다. [forget]이 던져도 로그아웃 결과는 그대로다.
class ForgetOnSignOutAuthRepository implements AuthRepository {
  ForgetOnSignOutAuthRepository(this._inner, {required this._forget});

  final AuthRepository _inner;
  final Future<void> Function(String? userId) _forget;

  @override
  Future<void> signOut() async {
    // 로그아웃하면 세션이 사라지므로 누구였는지는 미리 읽어 둔다.
    final userId = _inner.currentSession?.userId;
    try {
      await _inner.signOut();
    } finally {
      // 로그아웃이 기다리는 사이 다른 계정으로 바뀌었으면 로그아웃은 일어나지 않았다(안쪽 저장소가 건너뛴다).
      // 이때 그 계정은 아직 살아 있으므로 목록에서 지우지 않는다.
      final now = _inner.currentSession?.userId;
      try {
        if (now == null || now == userId) await _forget(userId);
      } catch (_) {
        // 목록 정리가 로그아웃을 막지 않는다.
      }
    }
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
