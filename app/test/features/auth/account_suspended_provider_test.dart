import 'package:cora/features/auth/domain/account_suspended_provider.dart';
import 'package:cora/features/auth/domain/auth_repository_provider.dart';
import 'package:cora/features/auth/domain/auth_session.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/onboarding/domain/me_repository_provider.dart';
import '../onboarding/fake_me_repository.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_auth_repository.dart';

void main() {
  late FakeAuthRepository auth;
  late FakeMeRepository me;
  late ProviderContainer container;

  setUp(() {
    auth = FakeAuthRepository(session: FakeAuthRepository.signedInSession);
    me = FakeMeRepository();
    container = ProviderContainer.test(
      overrides: [
        authRepositoryProvider.overrideWithValue(auth),
        meRepositoryProvider.overrideWithValue(me),
      ],
    );
  });

  /// 세션 값이 들어오고 provider가 사용자를 알 때까지 기다린다.
  Future<void> signedIn() async {
    container.listen(accountSuspendedProvider, (_, _) {});
    container.listen(currentUserIdProvider, (_, _) {});
    await container.read(authSessionProvider.future);
  }

  test('starts as not suspended', () async {
    await signedIn();

    expect(container.read(accountSuspendedProvider), isFalse);
  });

  test('turns on when the server says the account is suspended', () async {
    await signedIn();

    container.read(accountSuspendedProvider.notifier).markSuspended();

    expect(container.read(accountSuspendedProvider), isTrue);
  });

  test('stays off while signed out', () async {
    auth.setSession(null);
    await signedIn();

    container.read(accountSuspendedProvider.notifier).markSuspended();

    expect(container.read(accountSuspendedProvider), isFalse);
  });

  test('goes back to off after sign-out and for another account', () async {
    await signedIn();
    container.read(accountSuspendedProvider.notifier).markSuspended();
    expect(container.read(accountSuspendedProvider), isTrue);

    auth.setSession(null);
    await pumpEventQueue();
    expect(container.read(accountSuspendedProvider), isFalse);

    auth.setSession(
      const AuthSession(userId: 'user-2', accessToken: 'token-2'),
    );
    await pumpEventQueue();
    expect(container.read(accountSuspendedProvider), isFalse);
  });
  test('recheck turns the flag off only when /me can be read again', () async {
    await signedIn();
    final notifier = container.read(accountSuspendedProvider.notifier)
      ..markSuspended();

    me.failFetch = true;
    expect(await notifier.recheck(), isFalse);
    expect(container.read(accountSuspendedProvider), isTrue);

    me.failFetch = false;
    expect(await notifier.recheck(), isTrue);
    expect(container.read(accountSuspendedProvider), isFalse);
    expect(me.fetchCalls, 2);
  });
}
