import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../onboarding/domain/me_repository_provider.dart';
import 'current_user_provider.dart';

/// 운영자가 이 계정의 이용을 정지했다고 서버가 알려 왔는가(403 `ACCOUNT_SUSPENDED`).
///
/// 정지는 서버가 요청마다 판단하므로 앱은 그 403을 받았을 때 켠다. 로그인한 사용자가 바뀌면(로그아웃·다른 계정)
/// 처음 값(false)으로 돌아간다: 정지된 계정에서 로그아웃해 다른 계정으로 들어가면 안내 화면에 갇히지 않는다.
/// 정지가 풀렸는지는 안내 화면의 "다시 확인"이 내 정보를 다시 읽어 알아본다(recheck).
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

  /// 정지가 풀렸는지 서버에 다시 묻는다(안내 화면의 "다시 확인"). 내 정보를 읽는 데 성공하면 풀린 것이라 표시를 끄고 true,
  /// 같은 403이든 연결 문제든 읽지 못하면 표시를 그대로 두고 false다(아직 정지 중이면 요청이 403을 받아 표시가 다시 켜진다).
  Future<bool> recheck() async {
    try {
      await ref.read(meRepositoryProvider).fetchMe();
    } catch (_) {
      return false;
    }
    if (!ref.mounted) return false;
    state = false;
    return true;
  }
}
