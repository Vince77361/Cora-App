import 'package:flutter/foundation.dart' show immutable;

/// 지금 로그인 세션을 문자열로 꺼낸 것. 토큰이 들어 있으므로 로그에 남기지 않는다.
@immutable
class ExportedSession {
  const ExportedSession({required this.userId, required this.serialized});

  final String userId;

  /// 나중에 [SessionTransfer.prepare]에 그대로 넘길 수 있는 문자열.
  final String serialized;

  @override
  String toString() => 'ExportedSession(userId: $userId)';
}

/// 저장된 세션을 쓸 수 없다. [permanent]이면 리프레시 토큰이 만료·폐기되어 다시 로그인해야 한다.
/// 아니면(네트워크 등) 잠시 뒤 다시 시도하면 될 수 있다. 토큰이나 서버 메시지는 담지 않는다.
class SessionRestoreException implements Exception {
  const SessionRestoreException({required this.permanent});

  final bool permanent;

  @override
  String toString() => 'SessionRestoreException(permanent: $permanent)';
}

/// 로그인 세션을 꺼내고 다른 세션으로 갈아 끼우는 포트. 실제 구현은 Supabase SDK를 아는
/// `features/auth/data`에 있다.
///
/// 계정 전환은 로그아웃하지 않는다(로그아웃은 서버에서 세션을 끊는다). 그래서 지금 세션은
/// [exportCurrent]로 꺼내 두고, 가려는 계정의 세션은 [prepare]로 쓸 수 있게 만든 뒤 [activate]로 바꾼다.
abstract class SessionTransfer {
  /// 지금 세션. 로그인하지 않았으면 null.
  ExportedSession? exportCurrent();

  /// 지금 세션의 액세스 토큰이 곧 끝나면(몇 분 안) 미리 갱신해 두고, 갱신이 끝날 때까지 기다린다.
  /// 전환 도중에 지금 세션의 갱신이 겹쳐 돌면 새 리프레시 토큰을 놓칠 수 있어서, 전환이 시작하기 전에 갱신을 끝내 둔다.
  ///
  /// 돌려주는 값: 전환을 이어가도 되면 true. 갱신이 실패했는데(시간 초과 등) 지금 세션이 여전히 끝이 가까우면
  /// false다(전환 중에 그 갱신이 늦게 끝나면 새 토큰을 놓친다). 세션이 없거나(로그아웃되었거나 갱신으로 끊겼다)
  /// 넉넉하면 true. 던지지 않는다.
  Future<bool> refreshCurrentIfNeeded();

  /// 저장된 세션 [stored]를 쓸 수 있는 상태로 만들어 돌려준다(액세스 토큰이 만료됐으면 갱신한다).
  /// **지금 세션은 건드리지 않는다.** 갱신이 실패해도 지금 계정은 그대로여야 하기 때문이다.
  /// 돌려준 문자열이 새 값이다: 갱신으로 리프레시 토큰이 바뀌었으면 옛 값은 서버에서 못 쓴다.
  Future<String> prepare(String stored);

  /// [prepare]가 돌려준 세션으로 지금 세션을 바꾼다. 서버에는 아무것도 하지 않는다(로그아웃 아님).
  Future<void> activate(String prepared);
}

/// 세션을 옮길 수 없는 기본 구현(테스트와, 실제 구현을 끼우지 않은 곳). main.dart가 바꿔 끼운다.
class NoSessionTransfer implements SessionTransfer {
  const NoSessionTransfer();

  @override
  ExportedSession? exportCurrent() => null;

  @override
  Future<bool> refreshCurrentIfNeeded() async => true;

  @override
  Future<String> prepare(String stored) async =>
      throw const SessionRestoreException(permanent: true);

  @override
  Future<void> activate(String prepared) async =>
      throw const SessionRestoreException(permanent: true);
}
