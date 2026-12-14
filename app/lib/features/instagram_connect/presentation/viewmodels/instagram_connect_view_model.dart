import 'dart:async';

import 'package:flutter/widgets.dart' show AppLifecycleState;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/data/oauth_launcher.dart';
import '../../../auth/domain/current_user_provider.dart';
import '../../data/connect_url_launcher.dart';
import '../../data/sns_callback_link.dart';
import '../../domain/instagram_connection.dart';
import '../../domain/instagram_repository.dart';
import 'sns_callback_inbox.dart';

/// 서버가 문구를 보내지 않았을 때의 일반 실패 문구.
const connectFailedMessage = '연동하지 못했어요. 다시 시도해 주세요.';

/// 앱이 브라우저에서 돌아온 뒤 딥링크를 기다리는 시간. 돌아오는 순간에 링크가 곧 오므로 바로 취소로 보지 않는다.
/// 짧게 잡은 이유는 창을 닫고 돌아온 사용자가 버튼이 다시 켜지기를 오래 기다리지 않게 하려는 것이다.
const connectCancelGrace = Duration(seconds: 2);

/// 아무 신호도 없을 때 승인을 기다리는 최대 시간. 지나면 바쁨만 푼다(늦게 온 링크는 그래도 처리한다).
const connectMaxWait = Duration(minutes: 5);

/// 앱이 앞으로 나오고 뒤로 가는 것을 알리는 신호. 소셜 로그인과 같은 것을 쓰고, 테스트가 가짜로 바꾼다.
final appLifecycleSignalProvider = Provider<AppLifecycleSignal>(
  (ref) => const WidgetsLifecycleSignal(),
);

/// 한 번 울리는 타이머 만들기. 테스트는 시간이 흐르지 않는 가짜로 바꾼다.
final oneShotTimerProvider = Provider<OneShotTimer>((ref) => Timer.new);

/// 이번 로그인에서 개인 계정이라 인스타그램 연동이 거절된 적이 있는지. 대표 게시물 화면이 개인 계정 안내(설계 7.4)를
/// 이 값으로 보인다. 사용자가 바뀌면 지운다.
final instagramPersonalAccountProvider =
    NotifierProvider<InstagramPersonalAccountNotifier, bool>(
      InstagramPersonalAccountNotifier.new,
    );

class InstagramPersonalAccountNotifier extends Notifier<bool> {
  @override
  bool build() {
    ref.watch(currentUserIdProvider);
    return false;
  }

  void mark() => state = true;
  void clear() => state = false;
}

class InstagramConnectState {
  const InstagramConnectState({
    required this.connection,
    this.busy = false,
    this.error,
  });

  /// 연동된 계정. 없으면 null이라 `인스타그램 연동하기`를 보인다.
  final InstagramConnection? connection;
  final bool busy;
  final String? error;

  InstagramConnectState copyWith({
    InstagramConnection? connection,
    bool? busy,
    String? error,
    bool clearError = false,
  }) => InstagramConnectState(
    connection: connection ?? this.connection,
    busy: busy ?? this.busy,
    error: clearError ? null : (error ?? this.error),
  );
}

/// 인스타그램 연동 화면과 개발용 가짜 연결 화면이 함께 쓴다. Riverpod의 자동 재시도는 끈다.
final instagramConnectViewModelProvider =
    AsyncNotifierProvider.autoDispose<
      InstagramConnectViewModel,
      InstagramConnectState
    >(InstagramConnectViewModel.new, retry: (_, _) => null);

class InstagramConnectViewModel extends AsyncNotifier<InstagramConnectState> {
  InstagramRepository get _repo => ref.read(instagramRepositoryProvider);

  /// 브라우저에서 돌아오기를 기다리는 중인가. 딥링크가 오면 꺼진다.
  bool _awaitingCallback = false;
  StreamSubscription<AppLifecycleState>? _lifecycleSubscription;
  Timer? _graceTimer;
  Timer? _maxTimer;

  @override
  Future<InstagramConnectState> build() async {
    ref.watch(currentUserIdProvider);
    ref.onDispose(_stopWaiting);
    // 딥링크로 받은 연결 결과를 처리한다.
    ref.listen(snsCallbackInboxProvider, (_, next) {
      if (next != null) unawaited(_takePending());
    });
    // 화면보다 먼저 와서 맡겨 둔 것도 열자마자 가져간다. 만드는 중에는 다른 provider를 바꿀 수 없어서 한 박자 뒤에 한다.
    if (ref.read(snsCallbackInboxProvider) != null) {
      scheduleMicrotask(() {
        if (ref.mounted) unawaited(_takePending());
      });
    }
    return InstagramConnectState(connection: await _repo.fetch());
  }

  Future<void> _takePending() async {
    final callback = ref.read(snsCallbackInboxProvider.notifier).take();
    if (callback == null) return;
    try {
      // 첫 읽기가 끝나기 전에 온 결과는 읽기를 기다렸다가 처리한다.
      await future;
    } catch (_) {
      return;
    }
    if (!ref.mounted) return;
    await onCallback(callback);
  }

  /// 실제 연동: 승인 주소를 받아 외부 브라우저로 연다. 결과는 서버가 돌아오는 주소로 받아 딥링크로 앱을 다시
  /// 열어 알리므로([onCallback]) 그때까지 바쁨을 유지한다. 주소를 열었으면 true.
  Future<bool> begin() async {
    final current = state.value;
    if (current == null || current.busy) return false;
    state = AsyncData(current.copyWith(busy: true, clearError: true));
    try {
      final start = await _repo.begin();
      if (!ref.mounted) return false;
      // 새 시도가 시작됐으니 이전 시도의 결과가 남아 있으면 버린다(새 state와 맞지 않아 실패 문구만 띄운다).
      ref.read(snsCallbackInboxProvider.notifier).clear();
      // 열기 전에 지켜보기 시작한다. 주소를 여는 사이에 앱이 이미 뒤로 갈 수 있다.
      _watchForCancel();
      await ref.read(connectUrlLauncherProvider).open(start.connectUrl);
      return ref.mounted;
    } catch (error) {
      _stopWaiting();
      return _fail(current, error);
    }
  }

  /// 딥링크로 돌아온 연결 결과를 처리한다. 승인이면 연결을 마치고, 거절·취소면 실패 문구를 보인다.
  Future<bool> onCallback(SnsCallback callback) async {
    final current = state.value;
    if (current == null) return false;
    // 링크가 왔으니 취소로 짐작할 필요가 없다.
    _stopWaiting();
    if (callback.denied) {
      state = AsyncData(
        current.copyWith(busy: false, error: connectFailedMessage),
      );
      return false;
    }
    state = AsyncData(current.copyWith(busy: true, clearError: true));
    return _finish(
      current,
      () => _repo.complete(code: callback.code!, state: callback.state!),
    );
  }

  /// 개발용 가짜 연결: 브라우저 없이 [code](연결할 계정 아이디)를 곧바로 서버의 가짜 어댑터에 건넨다.
  /// 서버가 `state`를 요구하므로 연결 시작을 먼저 불러 받는다. 성공하면 true.
  Future<bool> completeDev(String code) async {
    final current = state.value;
    if (current == null || current.busy) return false;
    state = AsyncData(current.copyWith(busy: true, clearError: true));
    return _finish(current, () async {
      final start = await _repo.begin();
      return _repo.complete(code: code.trim(), state: start.state);
    });
  }

  Future<bool> _finish(
    InstagramConnectState before,
    Future<InstagramConnection> Function() connect,
  ) async {
    try {
      final connection = await connect();
      if (!ref.mounted) return true;
      ref.read(instagramPersonalAccountProvider.notifier).clear();
      // before는 시작하기 전 상태라 지난 실패 문구가 남아 있을 수 있다. 성공했는데 그 문구가 다시 뜨지 않게 비운다.
      state = AsyncData(
        before.copyWith(connection: connection, busy: false, clearError: true),
      );
      return true;
    } catch (error) {
      return _fail(before, error);
    }
  }

  /// 브라우저로 나갔다 돌아왔는데 딥링크가 없으면(사용자가 창을 닫았다) 바쁨을 푼다. SDK나 브라우저는 닫은 것을
  /// 알리지 않아서 앱의 복귀로 짐작한다(소셜 로그인의 [AppLifecycleSignal] 방식과 같다).
  void _watchForCancel() {
    _stopWaiting();
    _awaitingCallback = true;
    final timer = ref.read(oneShotTimerProvider);
    var leftApp = false;
    _lifecycleSubscription = ref
        .read(appLifecycleSignalProvider)
        .changes
        .listen((lifecycle) {
          if (lifecycle == AppLifecycleState.hidden ||
              lifecycle == AppLifecycleState.paused) {
            // 다시 브라우저로 나갔다면 아직 승인 중이다. 마지막 복귀부터 다시 센다.
            leftApp = true;
            _graceTimer?.cancel();
          } else if (lifecycle == AppLifecycleState.resumed && leftApp) {
            _graceTimer?.cancel();
            _graceTimer = timer(connectCancelGrace, _giveUpWaiting);
          }
        });
    _maxTimer = timer(connectMaxWait, _giveUpWaiting);
  }

  void _giveUpWaiting() {
    if (!_awaitingCallback || !ref.mounted) return;
    _stopWaiting();
    final current = state.value;
    if (current == null) return;
    // 사용자가 스스로 닫은 것이라 실패 문구 없이 버튼만 다시 켠다.
    state = AsyncData(current.copyWith(busy: false));
  }

  void _stopWaiting() {
    _awaitingCallback = false;
    _graceTimer?.cancel();
    _maxTimer?.cancel();
    _graceTimer = null;
    _maxTimer = null;
    unawaited(_lifecycleSubscription?.cancel());
    _lifecycleSubscription = null;
  }

  bool _fail(InstagramConnectState before, Object error) {
    if (!ref.mounted) return false;
    final message = error is InstagramFailure ? error.message : null;
    if (error is InstagramFailure && error.personalAccount) {
      ref.read(instagramPersonalAccountProvider.notifier).mark();
    }
    final latest = state.value ?? before;
    state = AsyncData(
      latest.copyWith(
        busy: false,
        error: (message == null || message.trim().isEmpty)
            ? connectFailedMessage
            : message,
      ),
    );
    return false;
  }
}
