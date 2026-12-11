import 'dart:async';

import 'package:cora/core/time/clock.dart';
import 'package:cora/features/auth/domain/auth_repository_provider.dart';
import 'package:cora/features/auth/domain/auth_session.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/onboarding/domain/me_repository_provider.dart';
import 'package:cora/features/onboarding/presentation/viewmodels/me_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_clock.dart';
import '../auth/fake_auth_repository.dart';
import 'fake_me_repository.dart';

void main() {
  late FakeAuthRepository auth;
  late FakeMeRepository me;
  late FakeClock clock;
  late ProviderContainer container;
  late List<bool> loadingSeen;

  setUp(() async {
    auth = FakeAuthRepository(session: FakeAuthRepository.signedInSession);
    me = FakeMeRepository();
    clock = FakeClock();
    loadingSeen = [];
    container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(auth),
        meRepositoryProvider.overrideWithValue(me),
        clockProvider.overrideWithValue(clock),
      ],
    );
    addTearDown(container.dispose);
    // 라우터가 하듯 계속 구독한다. 상태가 로딩으로 바뀌면 라우터는 사용자를 빈 첫 화면으로 보낸다.
    container.listen(meViewModelProvider, (_, next) {
      loadingSeen.add(next.isLoading);
    });
    container.listen(authSessionProvider, (_, _) {});
    await container.read(authSessionProvider.future);
    await container.read(meViewModelProvider.future);
    expect(container.read(currentUserIdProvider), 'user-1');
    loadingSeen.clear();
  });

  MeViewModel notifier() => container.read(meViewModelProvider.notifier);

  /// 로그인한 사용자를 바꾸고 `build()`가 새 사용자의 `/me`를 읽어 끝날 때까지 기다린다.
  Future<void> switchUser(String? userId) async {
    if (userId == null) {
      auth.endSession();
    } else {
      me.userId = userId;
      auth.setSession(
        AuthSession(userId: userId, accessToken: 'token-$userId'),
      );
    }
    // 세션 스트림 이벤트가 전달되어 provider가 다시 만들어질 때까지 한 박자 기다린다.
    await Future<void>.delayed(Duration.zero);
    await container.read(meViewModelProvider.future);
  }

  group('reloadIfStale', () {
    test(
      'does not read /me again when the app was away only briefly',
      () async {
        clock.advance(meStaleAfter - const Duration(seconds: 1));

        await notifier().reloadIfStale();

        expect(me.fetchCalls, 1);
      },
    );

    test('reads /me again after the app was away for a while', () async {
      me.consentRequired = true;
      clock.advance(meStaleAfter);

      await notifier().reloadIfStale();

      expect(me.fetchCalls, 2);
      expect(container.read(meViewModelProvider).value?.consentRequired, true);
    });

    test('counts from the last read, not from the first one', () async {
      clock.advance(meStaleAfter);
      await notifier().reloadIfStale();
      expect(me.fetchCalls, 2);

      // 방금 읽었으니 곧바로 또 앞으로 와도 다시 읽지 않는다.
      clock.advance(const Duration(minutes: 1));
      await notifier().reloadIfStale();

      expect(me.fetchCalls, 2);
    });

    test('keeps the user on the current screen when nothing changed', () async {
      final before = container.read(meViewModelProvider).value;
      clock.advance(meStaleAfter);

      await notifier().reloadIfStale();

      expect(me.fetchCalls, 2);
      // 로딩으로 돌아가지 않고(라우터가 첫 화면으로 보내지 않게) 값도 그대로다.
      expect(loadingSeen, isEmpty);
      expect(container.read(meViewModelProvider).value, same(before));
    });

    test('ignores a failed read and tries again on the next resume', () async {
      me.failFetch = true;
      clock.advance(meStaleAfter);

      await notifier().reloadIfStale();

      expect(container.read(meViewModelProvider).hasError, isFalse);
      expect(loadingSeen, isEmpty);

      me.failFetch = false;
      await notifier().reloadIfStale();
      expect(me.fetchCalls, 3);
    });

    test('does nothing after the user signed out', () async {
      await switchUser(null);
      final callsAfterSignOut = me.fetchCalls;
      clock.advance(meStaleAfter * 2);

      await notifier().reloadIfStale();

      expect(me.fetchCalls, callsAfterSignOut);
      expect(container.read(meViewModelProvider).value, isNull);
    });
  });

  group('reloadAfterConsentRequired', () {
    test('reads /me once for 403s that come together', () async {
      me
        ..consentRequired = true
        ..holdFetch = Completer<void>();

      final calls = [
        notifier().reloadAfterConsentRequired(),
        notifier().reloadAfterConsentRequired(),
        notifier().reloadAfterConsentRequired(),
      ];
      me.holdFetch!.complete();
      await Future.wait(calls);

      expect(me.fetchCalls, 2);
      expect(container.read(meViewModelProvider).value?.consentRequired, true);
    });

    test('does not read again once the user is already on consent', () async {
      me.consentRequired = true;
      await notifier().reloadAfterConsentRequired();
      expect(me.fetchCalls, 2);

      // 쿨다운이 아니라 이미 동의 화면이라서 읽지 않는 것을 보려고 간격을 넘긴다.
      clock.advance(consentReloadCooldown);
      await notifier().reloadAfterConsentRequired();

      expect(me.fetchCalls, 2);
    });

    test(
      'skips a 403 that comes within the cooldown of the last read',
      () async {
        await notifier().reloadAfterConsentRequired();
        expect(me.fetchCalls, 2);

        // 그 사이 약관이 올랐더라도 방금 시도했으니 이 403은 건너뛴다.
        me.consentRequired = true;
        clock.advance(consentReloadCooldown - const Duration(seconds: 1));
        await notifier().reloadAfterConsentRequired();

        expect(me.fetchCalls, 2);
        expect(
          container.read(meViewModelProvider).value?.consentRequired,
          false,
        );
      },
    );

    test('reads again for a 403 after the cooldown has passed', () async {
      await notifier().reloadAfterConsentRequired();
      expect(me.fetchCalls, 2);

      me.consentRequired = true;
      clock.advance(consentReloadCooldown);
      await notifier().reloadAfterConsentRequired();

      expect(me.fetchCalls, 3);
      expect(container.read(meViewModelProvider).value?.consentRequired, true);
    });

    test('can read again after the previous read has finished', () async {
      me.holdFetch = Completer<void>();
      final first = notifier().reloadAfterConsentRequired();
      me.holdFetch!.complete();
      await first;
      me.holdFetch = null;
      expect(me.fetchCalls, 2);

      me.consentRequired = true;
      clock.advance(consentReloadCooldown);
      await notifier().reloadAfterConsentRequired();

      expect(me.fetchCalls, 3);
      expect(container.read(meViewModelProvider).value?.consentRequired, true);
    });

    test(
      'a new user 403 does not join the old user read and its result is dropped',
      () async {
        // 옛 사용자(user-1)의 읽기가 응답을 기다리는 중이다.
        me.holdFetch = Completer<void>();
        final oldRead = notifier().reloadAfterConsentRequired();
        final held = me.holdFetch!;
        expect(me.fetchCalls, 2);

        // 사용자가 user-2로 바뀌어 새로 읽는다. 새 읽기는 붙잡지 않는다.
        me.holdFetch = null;
        await switchUser('user-2');
        expect(container.read(meViewModelProvider).value?.id, 'user-2');
        expect(me.fetchCalls, 3);

        // user-2가 403을 받는다. 옛 읽기에 합류하지 않고 자기 읽기를 보낸다.
        me.consentRequired = true;
        await notifier().reloadAfterConsentRequired();
        expect(me.fetchCalls, 4);
        expect(
          container.read(meViewModelProvider).value?.consentRequired,
          true,
        );

        // 옛 읽기가 뒤늦게 끝나도 user-2의 상태를 덮어쓰지 않는다.
        me.consentRequired = false;
        held.complete();
        await oldRead;

        final now = container.read(meViewModelProvider).value;
        expect(now?.id, 'user-2');
        expect(now?.consentRequired, true);
      },
    );
  });
}
