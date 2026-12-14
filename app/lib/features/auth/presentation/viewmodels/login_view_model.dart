import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/accounts/account_providers.dart';
import '../../domain/auth_repository.dart';
import '../../domain/auth_repository_provider.dart';
import '../auth_messages.dart';

/// 로그인 화면을 떠나면 실패 상태도 함께 버리도록 autoDispose로 둔다.
final loginViewModelProvider =
    AsyncNotifierProvider.autoDispose<LoginViewModel, void>(LoginViewModel.new);

/// E1의 카카오·네이버 로그인 상태. 진행 중이면 로딩, 실패하면 [AsyncError]로 남는다.
/// 휴대폰 번호 로그인은 E2에서 하므로 여기에 없다.
///
/// 성공하면 세션이 바뀌고 라우터가 화면을 옮기므로 여기서 이동하지 않는다.
class LoginViewModel extends AsyncNotifier<void> {
  Timer? _failureTimer;

  @override
  FutureOr<void> build() {
    ref.onDispose(() => _failureTimer?.cancel());
  }

  /// 실패 안내를 치운다. E2로 넘어갈 때 부른다(돌아왔을 때 옛 실패가 남지 않게).
  void clearFailure() {
    _failureTimer?.cancel();
    _failureTimer = null;
    if (state.hasError) state = const AsyncData(null);
  }

  /// 로그인에 성공했으면 true. 화면이 이동하지 않으므로(라우터가 옮긴다) 결과가 필요한 곳만 읽는다.
  Future<bool> signInWithKakao() => _submit((repo) => repo.signInWithKakao());

  Future<bool> signInWithNaver() => _submit((repo) => repo.signInWithNaver());

  Future<bool> _submit(
    Future<void> Function(AuthRepository repo) action,
  ) async {
    // 버튼을 두 번 눌러도 요청은 하나만 간다.
    if (state.isLoading) return false;
    _failureTimer?.cancel();
    final repo = ref.read(authRepositoryProvider);
    state = const AsyncLoading();
    try {
      await action(repo);
      // 성공하면 라우터가 이 화면을 치워 이 ViewModel이 먼저 사라질 수 있다.
      if (ref.mounted) {
        // 로그인한 채로 연 `다른 계정으로 로그인`이었다면 끝낸다. 다른 계정이면 사용자가 바뀌어 스스로 꺼지지만,
        // 같은 계정으로 다시 로그인했다면 사용자가 그대로라 여기서 꺼야 라우터가 화면을 옮긴다.
        ref.read(addingAccountProvider.notifier).finish();
        state = const AsyncData(null);
      }
      return true;
    } catch (error, stackTrace) {
      // 실패의 종류는 저장소가 디버그 로그로 남긴다. 화면에는 정해진 문구를 보여 준다.
      if (!ref.mounted) return false;
      state = AsyncError(error, stackTrace);
      // 약관 줄을 자리에서 오래 치워 두지 않도록 잠깐만 보여 준다(E2의 안내와 같은 규칙).
      _failureTimer = Timer(AuthMessages.noticeDuration, clearFailure);
      return false;
    }
  }
}
