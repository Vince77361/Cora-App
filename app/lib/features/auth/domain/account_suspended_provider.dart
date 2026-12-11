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

/// "다시 확인"의 결과. 정지가 풀렸는지, 아직 정지인지, 서버에 닿지 못해 모르는지를 나눈다.
enum SuspensionRecheck { lifted, stillSuspended, unreachable }

class AccountSuspendedNotifier extends Notifier<bool> {
  /// [markSuspended]가 불린 횟수. 확인하는 동안 403 ACCOUNT_SUSPENDED가 다시 와서 늘었는지로 "아직 정지"를 알아본다.
  int _marks = 0;

  @override
  bool build() {
    ref.watch(currentUserIdProvider);
    return false;
  }

  /// 로그아웃 상태에서는 켜지 않는다(로그인 화면이 정지 안내로 바뀌지 않게).
  void markSuspended() {
    if (ref.read(currentUserIdProvider) == null) return;
    _marks++;
    state = true;
  }

  /// 정지 표시를 끈다. 정지가 풀린 것을 확인한 뒤 부른다.
  void clear() {
    state = false;
  }

  /// 정지가 풀렸는지 서버에 다시 묻는다(안내 화면의 "다시 확인"). 표시는 건드리지 않는다.
  /// 내 정보를 읽으면 풀린 것이다. 읽지 못했을 때는 그 사이 같은 403(ACCOUNT_SUSPENDED)이 다시 와 표시가 다시 켜졌다면
  /// 아직 정지이고, 아니면 서버에 닿지 못한 것이다(정지가 풀렸는지 모른다). `/me` 실패는 원인을 한 가지로 모아
  /// 돌려주므로(MeFailure) 403은 이 횟수로 알아본다.
  Future<SuspensionRecheck> recheck() async {
    final before = _marks;
    try {
      await ref.read(meRepositoryProvider).fetchMe();
    } catch (_) {
      return _marks > before
          ? SuspensionRecheck.stillSuspended
          : SuspensionRecheck.unreachable;
    }
    return SuspensionRecheck.lifted;
  }
}
