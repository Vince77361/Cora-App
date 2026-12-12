import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/time/clock.dart';
import '../../../auth/domain/current_user_provider.dart';
import '../../data/sns_callback_link.dart';

/// 딥링크로 받은 연결 결과를 연결 화면의 ViewModel에 건네는 우편함.
///
/// 앱이 꺼진 사이 브라우저가 링크로 앱을 다시 켜면 링크가 연결 화면보다 먼저 온다. 그래서 받은 값을
/// 잠시 맡아 두었다가 ViewModel이 만들어질 때 가져가게 한다.
final snsCallbackInboxProvider =
    NotifierProvider<SnsCallbackInbox, SnsCallback?>(SnsCallbackInbox.new);

/// 맡아 둔 연결 결과를 버리는 시간. 서버의 `state`가 이 안에 만료되므로 그 뒤에는 어차피 쓸 수 없고,
/// 오래된 값이 며칠 뒤 연결 화면을 열 때 느닷없이 실패 문구로 나타나지 않게 한다.
const snsCallbackTtl = Duration(minutes: 10);

class SnsCallbackInbox extends Notifier<SnsCallback?> {
  DateTime? _deliveredAt;
  SnsCallback? _lastTaken;

  /// 사용자가 바뀌면(로그아웃·다른 계정 로그인) 맡아 둔 것을 버린다. 앞 사용자의 승인 링크를 다음 사용자가 complete하면
  /// 서버가 state로 거절해 엉뚱한 실패 문구가 뜬다. 중복 판정에 쓰는 값도 그 사용자 것이라 함께 비운다.
  @override
  SnsCallback? build() {
    ref.watch(currentUserIdProvider);
    _deliveredAt = null;
    _lastTaken = null;
    return null;
  }

  /// 맡아 둔 결과를 버린다. 새 연결 시도가 시작되면 부른다: 이전 시도의 링크가 남아 새 시도에서 complete되지 않게.
  /// 방금 처리한 승인 결과([_lastTaken])는 남긴다. 같은 링크가 뒤늦게 다시 와도 계속 버려야 한다.
  void clear() {
    _deliveredAt = null;
    state = null;
  }

  /// 받은 결과를 맡긴다. 방금 처리한 것과 같은 승인 결과가 또 오면 버린다. 첫 링크와 링크 스트림이 같은 링크를 두 번
  /// 줄 수 있는데, `code`는 한 번만 쓸 수 있어서 두 번째 처리는 반드시 실패하기 때문이다.
  ///
  /// 거절 링크는 중복으로 보지 않는다. 거절에는 `code`·`state`가 없어 늘 같은 값이라, 중복으로 보면 두 번째 거절부터는
  /// 실패 문구가 조용히 사라진다. 거절은 두 번 처리해도 문구를 다시 보이는 것뿐이라 해롭지 않다.
  void deliver(SnsCallback callback) {
    if (!callback.denied && (callback == _lastTaken || callback == state)) {
      return;
    }
    _deliveredAt = ref.read(clockProvider).now();
    state = callback;
  }

  /// 맡아 둔 결과를 꺼낸다(꺼내면 비운다). 너무 오래됐으면 버리고 null이다.
  SnsCallback? take() {
    final callback = state;
    if (callback == null) return null;
    final at = _deliveredAt;
    state = null;
    _deliveredAt = null;
    _lastTaken = callback;
    if (at == null ||
        ref.read(clockProvider).now().difference(at) > snsCallbackTtl) {
      return null;
    }
    return callback;
  }
}

/// 딥링크를 받아 우편함에 건넨다. 앱 뿌리(`CoraApp`)가 지켜보는 동안 구독이 산다.
///
/// 로그인 전의 링크는 버린다: 연결은 로그인한 사용자의 것이라 받을 곳이 없다. 세션을 읽는 중일 때(앱을 링크로
/// 막 켠 경우)는 읽기를 기다린 뒤에 판단한다.
final snsCallbackListenerProvider = Provider<void>((ref) {
  // 세션 읽기를 기다리는 동안 구독이 끊기지 않게 붙들어 둔다. 값이 바뀌어도 이 provider를 다시 만들지는 않는다
  // (링크 흐름은 한 번만 구독할 수 있다).
  ref.listen(authSessionProvider, (_, _) {});
  final subscription = ref.watch(snsCallbackLinksProvider).listen((uri) async {
    final callback = parseSnsCallback(uri);
    if (callback == null) return;
    try {
      await ref.read(authSessionProvider.future);
    } catch (_) {
      return;
    }
    if (!ref.mounted || ref.read(currentUserIdProvider) == null) return;
    ref.read(snsCallbackInboxProvider.notifier).deliver(callback);
  });
  ref.onDispose(subscription.cancel);
});
