import 'dart:async';

import 'package:cora/core/time/clock.dart';
import 'package:cora/features/auth/data/oauth_launcher.dart';
import 'package:cora/features/instagram_connect/data/connect_url_launcher.dart';
import 'package:cora/features/instagram_connect/data/sns_callback_link.dart';
import 'package:cora/features/instagram_connect/domain/instagram_repository.dart';
import 'package:cora/features/instagram_connect/presentation/viewmodels/instagram_connect_view_model.dart';
import 'package:cora/features/instagram_connect/presentation/viewmodels/sns_callback_inbox.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_instagram_repository.dart';

class _FakeLauncher implements ConnectUrlLauncher {
  final opened = <String>[];
  Object? error;

  @override
  Future<void> open(String url) async {
    final e = error;
    if (e != null) throw e;
    opened.add(url);
  }
}

class _FakeLifecycle implements AppLifecycleSignal {
  final controller = StreamController<AppLifecycleState>.broadcast();

  @override
  Stream<AppLifecycleState> get changes => controller.stream;

  Future<void> emit(AppLifecycleState state) async {
    controller.add(state);
    await Future<void>.delayed(Duration.zero);
  }
}

/// 흐르지 않는 시간. 만든 타이머를 모아 두었다가 시험이 직접 울린다.
class _FakeTimers {
  final timers = <_FakeTimer>[];

  Timer make(Duration duration, void Function() callback) {
    final t = _FakeTimer(duration, callback);
    timers.add(t);
    return t;
  }

  /// 취소되지 않은 타이머 중 [duration]인 것을 울린다.
  void fire(Duration duration) {
    for (final t in timers.where((t) => t.duration == duration)) {
      t.fire();
    }
  }
}

class _FakeTimer implements Timer {
  _FakeTimer(this.duration, this._callback);

  final Duration duration;
  final void Function() _callback;
  bool _active = true;

  void fire() {
    if (!_active) return;
    _active = false;
    _callback();
  }

  @override
  void cancel() => _active = false;

  @override
  bool get isActive => _active;

  @override
  int get tick => 0;
}

/// 비운 횟수를 세는 우편함.
class _SpyInbox extends SnsCallbackInbox {
  int clears = 0;

  @override
  void clear() {
    clears++;
    super.clear();
  }
}

class _FixedClock implements Clock {
  DateTime current = DateTime.utc(2026, 12, 12, 9);

  @override
  DateTime now() => current;
}

class _Harness {
  _Harness({FakeInstagramRepository? repo})
    : repo = repo ?? FakeInstagramRepository() {
    container = ProviderContainer(
      overrides: [
        snsCallbackInboxProvider.overrideWith(() => inbox),
        currentUserIdProvider.overrideWithValue('user-1'),
        instagramRepositoryProvider.overrideWithValue(this.repo),
        connectUrlLauncherProvider.overrideWithValue(launcher),
        appLifecycleSignalProvider.overrideWithValue(lifecycle),
        oneShotTimerProvider.overrideWithValue(timers.make),
        clockProvider.overrideWithValue(clock),
      ],
    );
    addTearDown(container.dispose);
    addTearDown(lifecycle.controller.close);
  }

  final FakeInstagramRepository repo;
  final launcher = _FakeLauncher();
  final lifecycle = _FakeLifecycle();
  final timers = _FakeTimers();
  final clock = _FixedClock();
  final inbox = _SpyInbox();
  late final ProviderContainer container;

  InstagramConnectViewModel get vm =>
      container.read(instagramConnectViewModelProvider.notifier);
  InstagramConnectState get state =>
      container.read(instagramConnectViewModelProvider).requireValue;

  /// 화면이 열려 있는 것처럼 구독을 붙이고 첫 읽기를 기다린다.
  Future<void> open() async {
    container.listen(instagramConnectViewModelProvider, (_, _) {});
    await container.read(instagramConnectViewModelProvider.future);
  }
}

const _grace = Duration(seconds: 2);

void main() {
  test(
    'begin opens the connect url in the external launcher and stays busy',
    () async {
      final h = _Harness();
      await h.open();

      final ok = await h.vm.begin();

      expect(ok, isTrue);
      expect(h.repo.beginCalls, 1);
      expect(h.launcher.opened, [
        'https://api.instagram.test/oauth/authorize?state=state-1',
      ]);
      // 브라우저에서 돌아올 때까지 버튼이 눌리지 않게 바쁨을 유지하고, "곧 열려요" 안내는 더 보이지 않는다.
      expect(h.state.busy, isTrue);
      expect(h.state.error, isNull);
    },
  );

  test('a callback with code and state completes the connection', () async {
    final h = _Harness();
    await h.open();
    await h.vm.begin();

    await h.vm.onCallback(
      const SnsCallback.granted(code: 'haru_cup', state: 'state-1'),
    );

    expect(h.repo.completed, ['haru_cup']);
    expect(h.repo.completedStates, ['state-1']);
    expect(h.state.busy, isFalse);
    expect(h.state.connection?.handle, 'haru_cup');
    expect(h.state.error, isNull);
  });

  test(
    'a callback whose state the server rejects shows the server message',
    () async {
      final h = _Harness();
      await h.open();
      await h.vm.begin();

      await h.vm.onCallback(
        const SnsCallback.granted(code: 'x', state: 'someone-elses-state'),
      );

      expect(h.state.busy, isFalse);
      expect(h.state.connection, isNull);
      expect(h.state.error, '연결을 다시 시작해 주세요.');
    },
  );

  test(
    'a denied callback shows connectFailedMessage and clears busy',
    () async {
      final h = _Harness();
      await h.open();
      await h.vm.begin();

      await h.vm.onCallback(const SnsCallback.denied());

      expect(h.state.busy, isFalse);
      expect(h.state.error, connectFailedMessage);
      expect(h.repo.completed, isEmpty);
    },
  );

  test('resuming the app without a callback clears busy', () async {
    final h = _Harness();
    await h.open();
    await h.vm.begin();

    await h.lifecycle.emit(AppLifecycleState.hidden);
    await h.lifecycle.emit(AppLifecycleState.paused);
    await h.lifecycle.emit(AppLifecycleState.resumed);
    // 돌아오는 순간 딥링크가 곧 올 수 있어서 잠깐 기다린 뒤에 푼다.
    expect(h.state.busy, isTrue);
    h.timers.fire(_grace);

    expect(h.state.busy, isFalse);
    // 사용자가 스스로 닫은 것이라 실패 문구는 없다.
    expect(h.state.error, isNull);
  });

  test(
    'a callback that arrives right after resuming wins over the cancel guess',
    () async {
      final h = _Harness();
      await h.open();
      await h.vm.begin();

      await h.lifecycle.emit(AppLifecycleState.paused);
      await h.lifecycle.emit(AppLifecycleState.resumed);
      final done = h.vm.onCallback(
        const SnsCallback.granted(code: 'haru_cup', state: 'state-1'),
      );
      // 이미 연결을 마치는 중이므로 늦게 울린 타이머가 바쁨을 풀지 못한다.
      h.timers.fire(_grace);
      expect(h.state.busy, isTrue);
      await done;

      expect(h.state.connection?.handle, 'haru_cup');
    },
  );

  test('resuming without having left the app does not clear busy', () async {
    final h = _Harness();
    await h.open();
    await h.vm.begin();

    await h.lifecycle.emit(AppLifecycleState.resumed);
    h.timers.fire(_grace);

    expect(h.state.busy, isTrue);
  });

  test(
    'a launcher failure shows connectFailedMessage and clears busy',
    () async {
      final h = _Harness();
      h.launcher.error = StateError('cannot open');
      await h.open();

      final ok = await h.vm.begin();

      expect(ok, isFalse);
      expect(h.state.busy, isFalse);
      expect(h.state.error, connectFailedMessage);
    },
  );

  test('a begin failure shows the server message', () async {
    final h = _Harness(
      repo: FakeInstagramRepository()
        ..failBegin = const InstagramFailure(message: '잠시 뒤에 다시 시도해 주세요.'),
    );
    await h.open();

    await h.vm.begin();

    expect(h.state.busy, isFalse);
    expect(h.state.error, '잠시 뒤에 다시 시도해 주세요.');
    expect(h.launcher.opened, isEmpty);
  });

  test(
    'completeDev begins first and completes with the state it received',
    () async {
      final h = _Harness();
      await h.open();

      final ok = await h.vm.completeDev('haru_cup');

      expect(ok, isTrue);
      expect(h.repo.beginCalls, 1);
      expect(h.repo.completedStates, ['state-1']);
      // 개발용 가짜 연결은 브라우저를 열지 않는다.
      expect(h.launcher.opened, isEmpty);
      expect(h.state.connection?.handle, 'haru_cup');
    },
  );

  group('callback inbox', () {
    test(
      'a callback delivered before the screen opens is handled when it opens',
      () async {
        final h = _Harness();
        // 앱이 꺼진 사이 링크로 다시 켜진 경우: 먼저 보관되고 연결 화면이 열릴 때 처리된다.
        await h.repo.begin();
        h.container
            .read(snsCallbackInboxProvider.notifier)
            .deliver(
              const SnsCallback.granted(code: 'haru_cup', state: 'state-1'),
            );

        await h.open();
        await Future<void>.delayed(Duration.zero);
        await Future<void>.delayed(Duration.zero);

        expect(h.repo.completed, ['haru_cup']);
        expect(h.state.connection?.handle, 'haru_cup');
        expect(h.container.read(snsCallbackInboxProvider), isNull);
      },
    );

    test('a callback delivered while the screen is open is handled', () async {
      final h = _Harness();
      await h.open();
      await h.vm.begin();

      h.container
          .read(snsCallbackInboxProvider.notifier)
          .deliver(
            const SnsCallback.granted(code: 'haru_cup', state: 'state-1'),
          );
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      expect(h.repo.completed, ['haru_cup']);
      expect(h.state.busy, isFalse);
    });

    test('drops a callback that has waited longer than ten minutes', () async {
      final h = _Harness();
      await h.repo.begin();
      h.container
          .read(snsCallbackInboxProvider.notifier)
          .deliver(
            const SnsCallback.granted(code: 'haru_cup', state: 'state-1'),
          );
      h.clock.current = h.clock.current.add(const Duration(minutes: 11));

      await h.open();
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      expect(h.repo.completed, isEmpty);
      expect(h.state.connection, isNull);
    });

    test(
      'shows connectFailedMessage for a denied link on every begin attempt',
      () async {
        final h = _Harness();
        await h.open();
        final inbox = h.container.read(snsCallbackInboxProvider.notifier);

        for (var attempt = 0; attempt < 2; attempt++) {
          await h.vm.begin();
          expect(h.state.busy, isTrue, reason: 'attempt $attempt');

          // 거절 링크는 값이 늘 같아서(code·state가 없다) 중복으로 오인해 버리면 두 번째 거절이 조용히 사라진다.
          inbox.deliver(const SnsCallback.denied());
          await Future<void>.delayed(Duration.zero);
          await Future<void>.delayed(Duration.zero);

          expect(h.state.busy, isFalse, reason: 'attempt $attempt');
          expect(
            h.state.error,
            connectFailedMessage,
            reason: 'attempt $attempt',
          );
        }
      },
    );

    test(
      'begin clears the inbox once the server starts a new attempt',
      () async {
        final h = _Harness();
        await h.open();

        await h.vm.begin();

        // 이전 시도의 링크가 남아 있다가 새 시도에서 complete되지 않게 한다.
        expect(h.inbox.clears, 1);
        expect(h.launcher.opened, hasLength(1));
      },
    );

    test('a failed begin leaves the inbox alone', () async {
      final h = _Harness(
        repo: FakeInstagramRepository()
          ..failBegin = const InstagramFailure(message: '잠시 뒤에 다시 시도해 주세요.'),
      );
      await h.open();

      await h.vm.begin();

      expect(h.inbox.clears, 0);
    });

    test('ignores the same callback delivered twice', () async {
      final h = _Harness();
      await h.open();
      await h.vm.begin();
      final inbox = h.container.read(snsCallbackInboxProvider.notifier);
      const callback = SnsCallback.granted(code: 'haru_cup', state: 'state-1');

      // 초기 링크와 스트림이 같은 링크를 두 번 줄 수 있다. 코드는 한 번만 쓸 수 있어서 두 번째는 실패가 된다.
      inbox.deliver(callback);
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);
      inbox.deliver(callback);
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      expect(h.repo.completed, ['haru_cup']);
      expect(h.state.error, isNull);
    });
  });
}
