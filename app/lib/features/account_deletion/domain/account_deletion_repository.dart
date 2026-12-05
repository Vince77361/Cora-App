import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 회원 탈퇴를 요청하는 포트. 요청이 받아들여지면 돌아오고(202), 그 뒤 정리는 서버가 한다.
abstract class AccountDeletionRepository {
  /// 탈퇴를 요청한다. 막는 사유가 있으면 [AccountDeletionRefused]를, 그 밖의 실패는 [AccountDeletionFailure]를 던진다.
  Future<void> request();
}

/// 서버가 탈퇴를 거절했다(409). [message]는 서버가 사용자에게 그대로 보여 주라고 보낸 문구다.
class AccountDeletionRefused implements Exception {
  const AccountDeletionRefused(this.message);

  final String message;

  // 문구는 사용자 정보가 섞일 수 있어 로그에 남지 않게 뺀다.
  @override
  String toString() => 'AccountDeletionRefused()';
}

/// 서버에 닿지 못했거나 알 수 없는 이유로 실패했다. 화면은 일반 문구를 쓴다.
class AccountDeletionFailure implements Exception {
  const AccountDeletionFailure();

  @override
  String toString() => 'AccountDeletionFailure()';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final accountDeletionRepositoryProvider = Provider<AccountDeletionRepository>(
  (ref) => throw UnimplementedError(
    'accountDeletionRepositoryProvider must be overridden',
  ),
);
