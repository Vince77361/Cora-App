import 'dart:async';

import 'package:cora/core/time/clock.dart';
import 'package:cora/features/auth/domain/auth_repository_provider.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/onboarding/domain/me_repository_provider.dart';
import 'package:cora/features/onboarding/presentation/viewmodels/me_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_clock.dart';
import '../auth/fake_auth_repository.dart';
import 'fake_me_repository.dart';

void main() {
  late FakeMeRepository me;
  late FakeClock clock;
  late ProviderContainer container;
  late List<bool> loadingSeen;

  setUp(() async {
    me = FakeMeRepository();
    clock = FakeClock();
    loadingSeen = [];
    container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(
          FakeAuthRepository(session: FakeAuthRepository.signedInSession),
        ),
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

      await notifier().reloadAfterConsentRequired();

      expect(me.fetchCalls, 2);
    });
  });
}
