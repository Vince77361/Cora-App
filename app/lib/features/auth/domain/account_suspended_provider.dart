import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'current_user_provider.dart';

/// 운영자가 이 계정의 이용을 정지했다고 서버가 알려 왔는가(403 `ACCOUNT_SUSPENDED`).
///
/// 정지는 서버가 요청마다 판단하므로 앱은 그 403을 받았을 때 켠다. 로그인한 사용자가 바뀌면(로그아웃·다른 계정)
/// 처음 값(false)으로 돌아간다: 정지된 계정에서 로그아웃해 다른 계정으로 들어가면 안내 화면에 갇히지 않는다.
/// 정지가 풀린 계정은 로그아웃했다가 다시 들어오면 된다(앱은 정지를 스스로 풀지 않는다).
final accountSuspendedProvider =
    NotifierProvider<AccountSuspendedNotifier, bool>(
      AccountSuspendedNotifier.new,
    );

class AccountSuspendedNotifier extends Notifier<bool> {
  @override
  bool build() {
    ref.watch(currentUserIdProvider);
    return false;
  }

  /// 로그아웃 상태에서는 켜지 않는다(로그인 화면이 정지 안내로 바뀌지 않게).
  void markSuspended() {
    if (ref.read(currentUserIdProvider) == null) return;
    state = true;
  }
}
