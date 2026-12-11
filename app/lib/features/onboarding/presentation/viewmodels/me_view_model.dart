import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/time/clock.dart';
import '../../../auth/domain/current_user_provider.dart';
import '../../domain/me.dart';
import '../../domain/me_repository_provider.dart';

/// 로그인한 사용자의 내 정보. 앱 전체에서 하나만 두고 라우터와 역할 선택 화면이 함께 쓴다.
///
/// 첫 `GET /me`는 서버가 사용자 행을 처음 만드는 호출이라, 두 곳이 동시에 부르면 서로
/// 부딪칠 수 있다. 그래서 요청은 이 provider 하나만 보내고 나머지는 같은 결과를 기다린다.
///
/// Riverpod의 자동 재시도는 끈다. 실패하면 재시도가 끝날 때까지 로딩으로 남아 오류 화면이
/// 한참 뒤에 뜨고, 다시 시도는 사용자가 "다시 시도"로 정한다.
/// 앱이 다시 앞으로 올 때 `/me`를 다시 읽는 기준. 마지막으로 읽은 지 이만큼 지났으면 읽는다.
///
/// 약관 개정은 드물고, 개정 뒤 기능 요청이 403(CONSENT_REQUIRED)을 받으면 그때 바로 다시 읽으므로
/// 이 확인은 요청을 보내기 전에 미리 알아채는 보조다. 메신저를 잠깐 다녀온 것마다 읽으면 낭비라
/// 짧은 이탈은 건너뛰고, 사용자가 한 화면에서 오래 머물다 돌아왔을 만한 10분으로 둔다.
const meStaleAfter = Duration(minutes: 10);

/// 403(CONSENT_REQUIRED)으로 `/me`를 다시 읽는 최소 간격. 마지막 시도에서 이 안이면 건너뛴다.
///
/// 서버가 계속 403을 돌려줘도(동의 화면으로 가기 전의 연달은 요청, 서버 오작동) 읽기가 요청마다
/// 한 번씩 되풀이되어 서버를 두드리지 않게 하는 값싼 안전장치다. 첫 403 하나면 라우터가 동의
/// 화면으로 보내기에 충분하므로 몇 초면 된다.
const consentReloadCooldown = Duration(seconds: 5);

final meViewModelProvider = AsyncNotifierProvider<MeViewModel, Me?>(
  MeViewModel.new,
  retry: (_, _) => null,
);

class MeViewModel extends AsyncNotifier<Me?> {
  /// 마지막으로 `/me`를 성공적으로 읽은 시각. 읽는 중이거나 아직 못 읽었으면 null.
  DateTime? _loadedAt;

  /// 진행 중인 조용한 다시 읽기. 연달아 오는 403이나 resume이 겹쳐도 요청은 하나만 나간다.
  Future<void>? _reloading;

  /// 조용한 다시 읽기를 마지막으로 시작한 시각. 403 재읽기의 최소 간격 판단에 쓴다.
  DateTime? _lastReloadAt;

  /// 로그아웃 상태면 null. 로그인한 사용자가 바뀌면(로그인·로그아웃·다른 계정) 다시 불러온다.
  /// 같은 사용자의 토큰 갱신은 사용자 ID가 그대로라 다시 부르지 않는다.
  @override
  Future<Me?> build() async {
    _loadedAt = null;
    // 사용자가 바뀌어 다시 만들어질 때 옛 사용자의 진행 중 읽기에 새 사용자의 403이 합류하거나
    // 옛 시도 때문에 새 사용자의 첫 403이 건너뛰어지지 않게 끊는다. 옛 읽기는 끝나도 id가 달라
    // 결과를 버린다(`_doReload`).
    _reloading = null;
    _lastReloadAt = null;
    final userId = ref.watch(currentUserIdProvider);
    if (userId == null) return null;
    final me = await ref.watch(meRepositoryProvider).fetchMe();
    _loadedAt = ref.read(clockProvider).now();
    return me;
  }

  /// 역할을 저장한 뒤 서버가 돌려준 내 정보로 바꾼다. 다시 불러오지 않는다.
  void replace(Me me) {
    _loadedAt = ref.read(clockProvider).now();
    state = AsyncData(me);
  }

  /// 서버가 기능 요청을 403 CONSENT_REQUIRED로 막았을 때 부른다. 앱을 켠 채로 약관 버전이 올라간
  /// 경우라서, `/me`를 다시 읽어 `consentRequired`가 true면 라우터가 동의 화면으로 보낸다.
  /// 마지막 시도에서 [consentReloadCooldown] 안이면 읽지 않는다.
  Future<void> reloadAfterConsentRequired() async {
    final lastReloadAt = _lastReloadAt;
    if (lastReloadAt != null &&
        ref.read(clockProvider).now().difference(lastReloadAt) <
            consentReloadCooldown) {
      return;
    }
    await _reload();
  }

  /// 앱이 다시 앞으로 왔을 때 부른다. 마지막으로 읽은 지 [meStaleAfter]가 지났을 때만 다시 읽는다.
  Future<void> reloadIfStale() async {
    final loadedAt = _loadedAt;
    if (loadedAt == null) return;
    if (ref.read(clockProvider).now().difference(loadedAt) < meStaleAfter) {
      return;
    }
    await _reload();
  }

  /// `invalidate`로 처음부터 다시 만들지 않고 값만 갈아 끼운다. 다시 만들면 상태가 로딩이 되어
  /// 라우터가 사용자를 빈 첫 화면으로 보내고, 읽기가 한 번 실패하면 역할 화면의 오류로 보낸다.
  /// 약관이 그대로인 resume에서는 쓰던 화면에 머물러야 하므로, 바뀐 값이 있을 때만 상태를 바꾼다.
  Future<void> _reload() {
    final running = _reloading;
    if (running != null) return running;
    _lastReloadAt = ref.read(clockProvider).now();
    late final Future<void> reading;
    // 사용자가 바뀐 뒤 옛 읽기가 끝날 때, 그 사이 시작된 새 읽기의 표시를 지우지 않도록 같은 것일 때만 비운다.
    reading = _doReload().whenComplete(() {
      if (identical(_reloading, reading)) _reloading = null;
    });
    return _reloading = reading;
  }

  Future<void> _doReload() async {
    final before = state;
    final current = before.value;
    // 읽는 중이거나 실패한 상태(또는 로그아웃)는 이미 첫 읽기를 다시 해야 하는 쪽이다.
    if (before.isLoading || before.hasError || current == null) return;
    // 이미 동의 화면에 있으면 더 읽을 것이 없다. 동의가 끝나면 그 화면이 값을 바꾼다.
    if (current.consentRequired) return;
    final Me fresh;
    try {
      fresh = await ref.read(meRepositoryProvider).fetchMe();
    } catch (_) {
      // 조용히 실패한다. 다음 403이나 다음 resume이 다시 시도한다.
      return;
    }
    if (!ref.mounted) return;
    final after = state;
    // 읽는 사이 로그아웃·다른 계정·다른 읽기가 있었으면 이 값은 옛 것이다.
    if (after.isLoading || after.hasError || after.value?.id != fresh.id) {
      return;
    }
    _loadedAt = ref.read(clockProvider).now();
    if (after.value != fresh) state = AsyncData(fresh);
  }
}
