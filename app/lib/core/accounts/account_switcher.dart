import 'package:flutter/foundation.dart';

import '../../features/onboarding/domain/user_role.dart';
import '../phone/phone_format.dart';
import '../time/clock.dart';
import 'saved_accounts_repository.dart';
import 'session_transfer.dart';

/// 계정 전환의 결과. 화면이 안내 문구와 이동을 고르는 데 쓴다.
enum SwitchResult {
  /// 고른 계정으로 바뀌었다.
  switched,

  /// 이미 그 계정이다.
  alreadyCurrent,

  /// 다른 전환이 진행 중이라 무시했다.
  busy,

  /// 고른 계정의 세션이 끝났다(만료·폐기). 그 계정은 목록에서 지웠고, 지금 계정은 그대로다.
  reloginNeeded,

  /// 네트워크 등으로 못 바꿨다. 목록은 그대로고 지금 계정도 그대로다. 잠시 뒤 다시 하면 된다.
  failed,
}

/// 이 기기의 저장 계정을 관리하고, 로그아웃 없이 계정을 바꾸는 순서를 맡는다.
///
/// 바깥 세계(세션, 푸시, 내 정보)는 모두 함수로 받는다. Riverpod과 SDK를 몰라서 손으로 쓴 가짜로 시험한다.
class AccountSwitcher {
  AccountSwitcher({
    required this._accounts,
    required this._transfer,
    required this._clock,
    required this._currentUserId,
    required this._currentPhone,
    required this._currentRole,
    required this._unregisterPush,
    required this._syncPush,
    this._onChanged,
  });

  final SavedAccountsRepository _accounts;
  final SessionTransfer _transfer;
  final Clock _clock;
  final String? Function() _currentUserId;
  final String? Function() _currentPhone;

  /// 지금 계정의 역할. 내 정보가 지금 계정의 것일 때만 값을 준다(옛 계정의 역할을 새 계정 줄에 적지 않게).
  final UserRole? Function() _currentRole;

  /// 떠나는 계정의 기기 푸시 토큰 등록을 푼다. 세션이 아직 그 계정일 때 불러야 한다.
  final Future<void> Function() _unregisterPush;

  /// 지금 계정으로 푸시 토큰을 다시 올린다.
  final Future<void> Function() _syncPush;
  final VoidCallback? _onChanged;

  /// 전환이 진행 중인 동안 true. 이때는 세션 변화에 따른 자동 저장을 건너뛴다(전환이 스스로 저장한다).
  bool _switching = false;

  /// 지금 세션을 목록에 저장한다(로그인, 토큰 갱신, 역할 변경 때). 로그아웃 상태면 아무것도 하지 않는다.
  /// 실패해도 던지지 않는다: 목록을 못 쓰는 것이 로그인을 막으면 안 된다.
  Future<void> saveCurrent() async {
    if (_switching) return;
    await _saveCurrent();
  }

  /// 저장했으면 true. 저장할 세션이 없어도 true(할 일이 없다).
  Future<bool> _saveCurrent() async {
    final exported = _transfer.exportCurrent();
    if (exported == null) return true;
    final phone = _currentPhone();
    try {
      await _accounts.upsert(
        userId: exported.userId,
        session: exported.serialized,
        now: _clock.now(),
        maskedPhone: phone == null || phone.isEmpty ? null : maskPhone(phone),
        role: _currentRole(),
      );
      _onChanged?.call();
      return true;
    } catch (error) {
      _log('계정 저장 실패', error);
      return false;
    }
  }

  /// [userId] 계정만 목록에서 지운다(로그아웃·탈퇴·401·정지). null이면 아무것도 하지 않는다.
  /// 실패해도 던지지 않는다: 로그아웃이 목록 정리 때문에 막히면 안 된다.
  Future<void> forget(String? userId) async {
    if (userId == null) return;
    try {
      await _accounts.remove(userId);
      _onChanged?.call();
    } catch (error) {
      _log('계정 삭제 실패', error);
    }
  }

  /// 모든 저장 계정을 지운다.
  Future<void> forgetAll() async {
    try {
      await _accounts.clear();
      _onChanged?.call();
    } catch (error) {
      _log('계정 전체 삭제 실패', error);
    }
  }

  /// 로그아웃 없이 [userId] 계정으로 바꾼다.
  ///
  /// 순서가 중요하다.
  /// 1. 지금 세션을 목록에 저장한다. 바꾸고 나면 SDK가 지금 세션을 잊기 때문이다.
  /// 2. 가려는 계정의 세션을 **지금 세션을 건드리지 않고** 쓸 수 있게 만든다. 여기서 실패하면 지금 계정에 그대로
  ///    머문다(SDK가 직접 복원하다 실패하면 지금 세션까지 지우므로 따로 확인한다).
  /// 3. 갱신된 세션을 바로 목록에 둔다. 리프레시 토큰이 돌았으면 옛 값은 서버에서 못 쓴다.
  /// 4. 떠나는 계정의 푸시 등록을 풀고(세션이 아직 그 계정일 때만 풀 수 있다), 세션을 바꾼다.
  /// 들어온 계정의 푸시 등록은 내 정보가 읽히면 푸시 생애 주기가 알아서 다시 한다.
  Future<SwitchResult> switchTo(String userId) async {
    if (_switching) return SwitchResult.busy;
    _switching = true;
    try {
      final leaving = _currentUserId();
      if (leaving == userId) return SwitchResult.alreadyCurrent;

      final stored = await _accounts.sessionOf(userId);
      if (stored == null) {
        _onChanged?.call();
        return SwitchResult.reloginNeeded;
      }

      // 지금 세션을 저장하지 못하면 바꾸지 않는다: 바꾼 뒤에는 이 세션으로 돌아올 길이 없다.
      if (leaving != null && !await _saveCurrent()) return SwitchResult.failed;

      final String prepared;
      try {
        prepared = await _transfer.prepare(stored);
      } on SessionRestoreException catch (error) {
        if (!error.permanent) return SwitchResult.failed;
        await forget(userId);
        return SwitchResult.reloginNeeded;
      }

      try {
        await _accounts.upsert(
          userId: userId,
          session: prepared,
          now: _clock.now(),
        );
      } catch (error) {
        // 저장하지 못해도 바꾸는 쪽으로 간다. 바뀌면 SDK가 이 세션을 보안 저장소에 두고, 바뀐 뒤의 자동
        // 저장이 목록에도 다시 쓴다.
        _log('갱신된 세션 저장 실패', error);
      }

      if (leaving != null) {
        try {
          await _unregisterPush();
        } catch (error) {
          _log('푸시 등록 해제 실패', error);
        }
      }

      try {
        await _transfer.activate(prepared);
      } on SessionRestoreException {
        // 방금 쓸 수 있게 만든 세션이라 거의 일어나지 않는다. 지금 계정은 그대로이므로 푸시만 되돌린다.
        await forget(userId);
        try {
          await _syncPush();
        } catch (error) {
          _log('푸시 등록 복구 실패', error);
        }
        return SwitchResult.reloginNeeded;
      }

      // 바뀐 계정을 최신 값(전화번호, 갱신된 토큰)으로 저장한다. 역할은 내 정보를 읽은 뒤의 자동 저장이 채운다.
      await _saveCurrent();
      return SwitchResult.switched;
    } finally {
      _switching = false;
    }
  }

  // 토큰이나 서버 메시지가 섞이지 않게 오류의 종류만 남긴다.
  static void _log(String what, Object error) {
    if (kDebugMode) debugPrint('[accounts] $what: ${error.runtimeType}');
  }
}
