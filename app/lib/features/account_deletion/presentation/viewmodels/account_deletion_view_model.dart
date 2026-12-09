import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/domain/auth_repository_provider.dart';
import '../../domain/account_deletion_repository.dart';
import '../account_deletion_text.dart';

class AccountDeletionState {
  const AccountDeletionState({this.busy = false, this.error});

  /// 요청을 보내는 중. 두 번 누르지 못하게 버튼을 끈다.
  final bool busy;

  /// 거절·실패 문구. 거절이면 서버가 보낸 문구 그대로다.
  final String? error;
}

/// 회원 탈퇴 확인 화면. 요청이 받아들여지면(202) 로그아웃하고, 그 뒤 로그인 화면(E1)으로 보내는 일은 라우터가
/// 세션이 끝난 것을 보고 한다. 거절(409)이면 서버 문구를 그대로 보여 준다.
///
/// 자동 재시도는 끈다(요청은 사용자가 누를 때만 보낸다).
final accountDeletionViewModelProvider =
    AsyncNotifierProvider.autoDispose<
      AccountDeletionViewModel,
      AccountDeletionState
    >(AccountDeletionViewModel.new, retry: (_, _) => null);

class AccountDeletionViewModel extends AsyncNotifier<AccountDeletionState> {
  @override
  Future<AccountDeletionState> build() async => const AccountDeletionState();

  /// 탈퇴를 요청한다. 받아들여져 로그아웃까지 마치면 true.
  Future<bool> submit() async {
    final current = state.value ?? const AccountDeletionState();
    if (current.busy) return false;
    state = const AsyncData(AccountDeletionState(busy: true));
    try {
      await ref.read(accountDeletionRepositoryProvider).request();
    } on AccountDeletionRefused catch (e) {
      if (ref.mounted) {
        state = AsyncData(AccountDeletionState(error: e.message));
      }
      return false;
    } on AccountDeletionFailure {
      if (ref.mounted) {
        state = const AsyncData(
          AccountDeletionState(error: AccountDeletionText.failed),
        );
      }
      return false;
    }
    // 요청은 이미 받아들여졌다. 로그아웃이 실패해도 서버가 토큰을 거절하므로 화면은 일반 실패로 두지 않고 계속 진행 중으로 둔다.
    try {
      await ref.read(authRepositoryProvider).signOut();
    } catch (_) {
      // 세션이 이미 거절되는 상태라 다음 요청에서 로그인 화면으로 간다.
    }
    return true;
  }
}
