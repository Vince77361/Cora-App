import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/domain/auth_repository_provider.dart';
import '../../features/auth/domain/current_user_provider.dart';
import '../../features/onboarding/domain/user_role.dart';
import '../../features/onboarding/presentation/viewmodels/me_view_model.dart';
import '../push/push_token_registrar.dart';
import '../time/clock.dart';
import 'account_switcher.dart';
import 'saved_account.dart';
import 'saved_accounts_repository.dart';
import 'session_transfer.dart';

/// 저장 계정 보관소. 기본은 메모리(시험용)이고, main.dart가 보안 저장소 구현을 끼운다.
final savedAccountsRepositoryProvider = Provider<SavedAccountsRepository>(
  (ref) => InMemorySavedAccountsRepository(),
);

/// 세션을 꺼내고 갈아 끼우는 포트. 기본은 아무것도 못 하는 구현이고, main.dart가 Supabase 구현을 끼운다.
final sessionTransferProvider = Provider<SessionTransfer>(
  (ref) => const NoSessionTransfer(),
);

/// 이 기기에 저장된 계정 목록(화면의 ViewModel). 저장·삭제가 일어나면 다시 읽는다.
final savedAccountsProvider =
    AsyncNotifierProvider<SavedAccountsViewModel, List<SavedAccount>>(
      SavedAccountsViewModel.new,
    );

class SavedAccountsViewModel extends AsyncNotifier<List<SavedAccount>> {
  @override
  Future<List<SavedAccount>> build() =>
      ref.watch(savedAccountsRepositoryProvider).list();
}

/// 계정 저장·전환을 맡는 서비스. 인증 저장소와 푸시 등록기는 쓰는 순간에 읽는다. 인증 저장소를 감싸는 쪽
/// (로그아웃 때 계정을 지운다)이 이 서비스를 쓰므로, 만들 때 읽으면 서로를 기다린다.
final accountSwitcherProvider = Provider<AccountSwitcher>((ref) {
  return AccountSwitcher(
    accounts: ref.watch(savedAccountsRepositoryProvider),
    transfer: ref.watch(sessionTransferProvider),
    clock: ref.watch(clockProvider),
    currentUserId: () =>
        ref.read(authRepositoryProvider).currentSession?.userId,
    currentPhone: () => ref.read(authRepositoryProvider).currentPhone,
    currentRole: () {
      // 사용자가 바뀐 직후의 내 정보는 옛 계정의 것일 수 있어서(읽는 동안 이전 값이 남는다) ID가 맞을 때만 쓴다.
      final me = ref.read(meViewModelProvider).value;
      final userId = ref.read(authRepositoryProvider).currentSession?.userId;
      return me != null && me.id == userId ? me.role : null;
    },
    unregisterPush: () => ref.read(pushTokenRegistrarProvider).unregister(),
    syncPush: () => ref.read(pushTokenRegistrarProvider).sync(),
    onChanged: () {
      if (ref.mounted) ref.invalidate(savedAccountsProvider);
    },
  );
});

/// 로그인한 채로 `다른 계정으로 로그인`을 하는 중인가.
///
/// 라우터는 로그인한 사용자를 로그인 화면 밖으로 보내는데, 이 값이 true인 동안에는 로그인 화면을 열어 둔다.
/// 사용자가 바뀌면(새 계정으로 로그인했거나 로그아웃됐다) 스스로 false로 돌아온다.
final addingAccountProvider = NotifierProvider<AddingAccountNotifier, bool>(
  AddingAccountNotifier.new,
);

class AddingAccountNotifier extends Notifier<bool> {
  /// 시작했을 때의 사용자. 접을 때 사용자가 그대로인지 보려고 둔다.
  String? _startedFor;

  @override
  bool build() {
    ref.watch(currentUserIdProvider);
    _startedFor = null;
    return false;
  }

  /// 로그인한 사용자만 시작할 수 있다.
  void begin() {
    final userId = ref.read(currentUserIdProvider);
    if (userId == null) return;
    _startedFor = userId;
    state = true;
  }

  /// 끝낸다(뒤로 갔거나, 같은 계정으로 다시 로그인해 사용자가 안 바뀐 경우). 시작할 때 푼 푸시 등록은 사용자가
  /// 그대로일 때만 되돌린다(다른 계정으로 로그인했으면 그 계정의 푸시 생애 주기가 올린다).
  void finish() {
    if (!state) return;
    state = false;
    final startedFor = _startedFor;
    _startedFor = null;
    unawaited(ref.read(accountSwitcherProvider).resumeAfterAdd(startedFor));
  }
}

/// 계정을 바꾸거나 `다른 계정으로 로그인`을 준비하는 중인가. 화면이 줄과 단추를 잠그고 진행 표시를 보인다.
final switchingAccountProvider =
    NotifierProvider<SwitchingAccountNotifier, bool>(
      SwitchingAccountNotifier.new,
    );

class SwitchingAccountNotifier extends Notifier<bool> {
  @override
  bool build() => false;

  // 화면이 사라진 뒤에도 부를 수 있으니(전환이 끝나기 전에 화면이 닫힌다) 값만 바꾼다.
  void set(bool value) {
    if (ref.mounted) state = value;
  }
}

/// 지금 세션을 목록에 최신으로 둔다. 로그인했을 때와 토큰이 갱신될 때(Supabase는 리프레시 토큰을 돌린다, 옛
/// 값을 나중에 쓰면 세션이 끊길 수 있다), 그리고 역할이 정해지거나 바뀔 때 저장한다.
/// 앱의 뿌리(`CoraApp`)가 지켜 본다.
final accountSyncProvider = Provider<void>((ref) {
  final switcher = ref.watch(accountSwitcherProvider);
  ref.listen(authSessionProvider, (_, next) {
    if (next.value != null) unawaited(switcher.saveCurrent());
  }, fireImmediately: true);
  ref.listen<(String, UserRole?)?>(
    meViewModelProvider.select((me) {
      final value = me.value;
      return value == null ? null : (value.id, value.role);
    }),
    (_, next) {
      if (next != null) unawaited(switcher.saveCurrent());
    },
  );
});
