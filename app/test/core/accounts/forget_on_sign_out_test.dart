import 'package:cora/core/accounts/account_providers.dart';
import 'package:cora/core/accounts/forget_on_sign_out.dart';
import 'package:cora/core/accounts/saved_accounts_repository.dart';
import 'package:cora/core/config/app_config.dart';
import 'package:cora/core/config/app_config_provider.dart';
import 'package:cora/core/network/api_client_provider.dart';
import 'package:cora/features/auth/domain/auth_repository_provider.dart';
import 'package:cora/features/auth/domain/auth_session.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/onboarding/domain/me_repository_provider.dart';
import 'package:cora_api/api.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../features/auth/fake_auth_repository.dart';
import '../../features/onboarding/fake_me_repository.dart';
import '../../support/fake_http_client.dart';
import 'fake_session_transfer.dart';

void main() {
  late FakeAuthRepository auth;
  late FakeHttpClient http;
  late InMemorySavedAccountsRepository accounts;
  late ProviderContainer container;

  setUp(() async {
    auth = FakeAuthRepository(session: FakeAuthRepository.signedInSession);
    http = FakeHttpClient();
    accounts = InMemorySavedAccountsRepository();
    final transfer = FakeSessionTransfer(auth);
    container = ProviderContainer.test(
      overrides: [
        // main.dart와 같은 조립: 로그아웃한 계정을 목록에서 지우는 감싼 인증 저장소.
        authRepositoryProvider.overrideWith(
          (ref) => accountAwareAuthRepository(ref, auth),
        ),
        savedAccountsRepositoryProvider.overrideWithValue(accounts),
        sessionTransferProvider.overrideWithValue(transfer),
        appConfigProvider.overrideWithValue(
          const AppConfig(
            env: CoraEnv.dev,
            supabaseUrl: 'https://example.supabase.co',
            supabaseAnonKey: 'anon',
            apiBaseUrl: 'http://127.0.0.1:3000',
            authAdapter: AuthAdapter.fake,
          ),
        ),
        httpClientProvider.overrideWithValue(http),
        meRepositoryProvider.overrideWithValue(FakeMeRepository()),
      ],
    );
    container.listen(authSessionProvider, (_, _) {});
    await container.read(authSessionProvider.future);
    // 저장 계정 두 개: 지금 계정(user-1)과 다른 계정.
    await container.read(accountSwitcherProvider).saveCurrent();
    await accounts.upsert(
      userId: 'other',
      session: FakeSessionTransfer.sessionOf('other'),
      now: DateTime.utc(2026, 12, 1),
    );
  });

  test(
    'a 401 on the current session signs out and removes only that account',
    () async {
      http
        ..statusCode = 401
        ..body = unauthenticatedBody;

      await expectLater(
        UsersApi(container.read(apiClientProvider)).getMe(),
        throwsA(anything),
      );
      await pumpEventQueue();

      expect(auth.signOutCalls, 1);
      expect([for (final a in await accounts.list()) a.userId], ['other']);
    },
  );

  test(
    'a 401 for an old token after switching accounts removes nothing',
    () async {
      // 요청을 보내는 사이 다른 계정으로 바뀌었다.
      http
        ..statusCode = 401
        ..body = unauthenticatedBody
        ..beforeRespond = () => auth.setSession(
          const AuthSession(userId: 'other', accessToken: 'token-other'),
        );

      await expectLater(
        UsersApi(container.read(apiClientProvider)).getMe(),
        throwsA(anything),
      );
      await pumpEventQueue();

      expect(auth.signOutCalls, 0);
      expect(await accounts.list(), hasLength(2));
    },
  );

  test('signing out when already signed out removes nothing', () async {
    auth.setSession(null);

    await container.read(authRepositoryProvider).signOut();

    expect(await accounts.list(), hasLength(2));
  });

  test('a failing list does not stop the sign out', () async {
    final broken = _BrokenRemove();
    final c = ProviderContainer.test(
      overrides: [
        authRepositoryProvider.overrideWith(
          (ref) => accountAwareAuthRepository(ref, auth),
        ),
        savedAccountsRepositoryProvider.overrideWithValue(broken),
      ],
    );

    await c.read(authRepositoryProvider).signOut();

    expect(auth.signOutCalls, 1);
    expect(c.read(currentUserIdProvider), isNull);
  });
}

class _BrokenRemove extends InMemorySavedAccountsRepository {
  @override
  Future<void> remove(String userId) async => throw StateError('locked');
}
