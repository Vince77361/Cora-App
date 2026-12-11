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
  test('recheck tells lifted, still suspended and unreachable apart', () async {
    await signedIn();
    final notifier = container.read(accountSuspendedProvider.notifier)
      ..markSuspended();

    // 서버에 닿지 못함: 403이 다시 오지 않았으니 풀렸는지 모른다.
    me.failFetch = true;
    expect(await notifier.recheck(), SuspensionRecheck.unreachable);
    expect(container.read(accountSuspendedProvider), isTrue);

    // 읽는 사이 같은 403이 다시 와서 표시가 다시 켜졌다: 아직 정지다.
    me.onFetch = notifier.markSuspended;
    expect(await notifier.recheck(), SuspensionRecheck.stillSuspended);
    expect(container.read(accountSuspendedProvider), isTrue);

    // 읽을 수 있다: 풀렸다. 표시는 부르는 쪽이 clear로 끈다.
    me
      ..onFetch = null
      ..failFetch = false;
    expect(await notifier.recheck(), SuspensionRecheck.lifted);
    expect(container.read(accountSuspendedProvider), isTrue);
    notifier.clear();
    expect(container.read(accountSuspendedProvider), isFalse);
    expect(me.fetchCalls, 3);
  });
}
