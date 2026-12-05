import 'dart:async';

import 'package:cora/features/auth/domain/auth_repository_provider.dart';
import 'package:cora/features/auth/presentation/viewmodels/auth_view_model.dart';
import 'package:cora/features/consent/domain/consent_repository.dart';
import 'package:cora/features/consent/presentation/viewmodels/consent_view_model.dart';
import 'package:cora/features/onboarding/domain/me.dart';
import 'package:cora/features/onboarding/domain/me_repository_provider.dart';
import 'package:cora/features/onboarding/presentation/viewmodels/me_view_model.dart';
import 'package:cora/features/server_config/domain/server_config.dart';
import 'package:cora/features/server_config/domain/server_config_repository.dart';
import 'package:cora/features/server_config/presentation/viewmodels/server_config_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../auth/fake_auth_repository.dart';
import '../onboarding/fake_me_repository.dart';
import '../server_config/fake_server_config_repository.dart';
import 'fake_consent_repository.dart';

/// 서버가 `FIRST`라고 하는 로그인한 사용자의 컨테이너. 라우터가 하듯 내 정보를 계속 구독해 둔다.
Future<
  ({
    ProviderContainer container,
    FakeMeRepository me,
    FakeConsentRepository consents,
    FakeServerConfigRepository config,
  })
>
_firstLogin({bool ageConfirmationRequired = false}) async {
  final me = FakeMeRepository(
    consentRequired: true,
    consentReason: ConsentReason.first,
    ageConfirmationRequired: ageConfirmationRequired,
  );
  final consents = FakeConsentRepository(me: me);
  final config = FakeServerConfigRepository();
  final container = ProviderContainer(
    overrides: [
      authRepositoryProvider.overrideWithValue(
        FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      ),
      meRepositoryProvider.overrideWithValue(me),
      consentRepositoryProvider.overrideWithValue(consents),
      serverConfigRepositoryProvider.overrideWithValue(config),
    ],
  );
  addTearDown(container.dispose);
  container.listen(authViewModelProvider, (_, _) {});
  container.listen(meViewModelProvider, (_, _) {});
  await container.read(authViewModelProvider.future);
  return (container: container, me: me, consents: consents, config: config);
}

void main() {
  test(
    'records the sign-in notice as consent without a screen under option A',
    () async {
      final t = await _firstLogin();
      expect(
        (await t.container.read(meViewModelProvider.future))?.consentReason,
        ConsentReason.first,
      );

      final ok = await t.container
          .read(consentViewModelProvider.notifier)
          .submit(via: ConsentVia.signInNotice, ageOver14: false);

      expect(ok, isTrue);
      // 서버 설정의 현재 버전으로, 로그인 안내 경로로, 만 14세 확인 없이 한 번 보냈다.
      final sent = t.consents.recorded.single;
      expect(sent.termsVersion, 'terms-1');
      expect(sent.privacyVersion, 'privacy-1');
      expect(sent.via, ConsentVia.signInNotice);
      expect(sent.ageOver14, isFalse);
      // 내 정보를 다시 읽어 동의 요구가 사라졌다.
      final me = await t.container.read(meViewModelProvider.future);
      expect(me?.consentRequired, isFalse);
    },
  );

  test('sends the age confirmation along with the first consent', () async {
    final t = await _firstLogin(ageConfirmationRequired: true);

    await t.container
        .read(consentViewModelProvider.notifier)
        .submit(via: ConsentVia.signInNotice, ageOver14: true);

    expect(t.consents.recorded.single.ageOver14, isTrue);
  });

  test('reads the config again and retries once on a 409', () async {
    final t = await _firstLogin();
    t.consents.failures.add(const ConsentVersionMismatch());
    t.config.config = ServerConfig(
      reward: sampleServerConfig.reward,
      feeRates: sampleServerConfig.feeRates,
      termsVersion: 'terms-1',
      privacyVersion: 'privacy-1',
    );
    // 서버가 약관을 바꿨다: 첫 설정은 옛 버전이고, 다시 읽으면 새 버전이다.
    await t.container.read(serverConfigViewModelProvider.future);
    t.config.config = ServerConfig(
      reward: sampleServerConfig.reward,
      feeRates: sampleServerConfig.feeRates,
      termsVersion: 'terms-2',
      privacyVersion: 'privacy-1',
    );

    final ok = await t.container
        .read(consentViewModelProvider.notifier)
        .submit(via: ConsentVia.consentScreen, ageOver14: false);

    expect(ok, isTrue);
    expect(t.config.fetchCalls, 2);
    expect(t.consents.calls, 2);
    expect(t.consents.recorded.single.termsVersion, 'terms-2');
  });

  test('gives up after a second 409 and keeps the error', () async {
    final t = await _firstLogin();
    t.consents.failures.addAll([
      const ConsentVersionMismatch(),
      const ConsentVersionMismatch(),
    ]);

    final ok = await t.container
        .read(consentViewModelProvider.notifier)
        .submit(via: ConsentVia.signInNotice, ageOver14: false);

    expect(ok, isFalse);
    expect(t.consents.calls, 2);
    expect(t.container.read(consentViewModelProvider).hasError, isTrue);
    expect(t.consents.recorded, isEmpty);
  });

  test('keeps the error and lets the user try again after a failure', () async {
    final t = await _firstLogin();
    t.consents.failures.add(const ConsentFailure());
    final vm = t.container.read(consentViewModelProvider.notifier);

    expect(
      await vm.submit(via: ConsentVia.signInNotice, ageOver14: false),
      isFalse,
    );
    expect(t.container.read(consentViewModelProvider).hasError, isTrue);

    expect(
      await vm.submit(via: ConsentVia.signInNotice, ageOver14: false),
      isTrue,
    );
    expect(t.consents.recorded, hasLength(1));
  });

  test('tries the config read again when it failed last time', () async {
    final t = await _firstLogin();
    t.config.fail = true;
    final vm = t.container.read(consentViewModelProvider.notifier);
    expect(
      await vm.submit(via: ConsentVia.signInNotice, ageOver14: false),
      isFalse,
    );

    t.config.fail = false;
    expect(
      await vm.submit(via: ConsentVia.signInNotice, ageOver14: false),
      isTrue,
    );
  });

  test(
    'forgets the last user\'s record count when another account signs in',
    () async {
      final t = await _firstLogin();
      final vm = t.container.read(consentViewModelProvider.notifier);
      await vm.submit(via: ConsentVia.signInNotice, ageOver14: false);
      expect(vm.successCount, 1);

      await t.container.read(authRepositoryProvider).signOut();
      await Future<void>.delayed(Duration.zero);

      expect(
        t.container.read(consentViewModelProvider.notifier).successCount,
        0,
      );
    },
  );

  test('does not send a second request while one is in flight', () async {
    final t = await _firstLogin();
    final hold = t.consents.hold = Completer<void>();
    final vm = t.container.read(consentViewModelProvider.notifier);

    final first = vm.submit(via: ConsentVia.signInNotice, ageOver14: false);
    await Future<void>.delayed(Duration.zero);
    final second = await vm.submit(
      via: ConsentVia.signInNotice,
      ageOver14: false,
    );
    hold.complete();

    expect(second, isFalse);
    expect(await first, isTrue);
    expect(t.consents.recorded, hasLength(1));
  });
}
