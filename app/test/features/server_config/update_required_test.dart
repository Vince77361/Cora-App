import 'dart:async';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/auth/presentation/pages/login_page.dart';
import 'package:cora/features/collaboration/presentation/link_launcher.dart';
import 'package:cora/features/onboarding/domain/me.dart' as domain;
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/server_config/domain/app_version_reader.dart';
import 'package:cora/features/server_config/domain/server_config.dart';
import 'package:cora/features/server_config/domain/server_config_repository.dart';
import 'package:cora/features/server_config/presentation/pages/update_required_page.dart';
import 'package:cora/features/server_config/presentation/viewmodels/server_config_view_model.dart';
import 'package:cora/features/server_config/presentation/viewmodels/update_required_view_model.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart' show AppLifecycleState;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/pump_cora_app.dart';
import '../auth/fake_auth_repository.dart';
import '../onboarding/fake_me_repository.dart';
import 'fake_app_version_reader.dart';
import 'fake_server_config_repository.dart';

final _iosStore = Uri.parse('https://apps.apple.com/kr/app/cora/id0000000000');
final _androidStore = Uri.parse(
  'https://play.google.com/store/apps/details?id=kr.cora',
);

ServerConfig _config({String? min, StoreUrls storeUrls = const StoreUrls()}) =>
    ServerConfig(
      reward: sampleServerConfig.reward,
      feeRates: sampleServerConfig.feeRates,
      collaborationDisclaimer: sampleDisclaimer,
      termsVersion: 'terms-1',
      privacyVersion: 'privacy-1',
      minAppVersion: min,
      storeUrls: storeUrls,
    );

class _FakeLinks implements ExternalLinkLauncher {
  final opened = <Uri>[];

  @override
  Future<bool> open(Uri url) async {
    opened.add(url);
    return true;
  }
}

ProviderContainer _container(
  FakeServerConfigRepository repo,
  FakeAppVersionReader version,
) {
  final container = ProviderContainer(
    overrides: [
      serverConfigRepositoryProvider.overrideWithValue(repo),
      appVersionReaderProvider.overrideWithValue(version),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

Future<void> _settle(ProviderContainer container) async {
  await container
      .read(serverConfigViewModelProvider.future)
      .catchError((_) => sampleServerConfig);
  await container.read(currentAppVersionProvider.future);
}

/// 앱을 뒤로 보냈다가 앞으로 가져온다(실제 기기처럼 inactive, hidden을 거친다).
Future<void> _backgroundAndBack(WidgetTester tester) async {
  for (final state in [
    AppLifecycleState.inactive,
    AppLifecycleState.hidden,
    AppLifecycleState.paused,
    AppLifecycleState.hidden,
    AppLifecycleState.inactive,
    AppLifecycleState.resumed,
  ]) {
    tester.binding.handleAppLifecycleStateChanged(state);
  }
  await tester.pumpAndSettle();
}

void main() {
  group('updateRequirementProvider', () {
    test('requires an update when the app is below the minimum', () async {
      final container = _container(
        FakeServerConfigRepository(config: _config(min: '1.1.0')),
        FakeAppVersionReader('1.0.9'),
      );
      container.listen(updateRequirementProvider, (_, _) {});
      await _settle(container);

      expect(container.read(updateRequirementProvider), isNotNull);
    });

    test('lets an app at or above the minimum through', () async {
      for (final version in ['1.1.0', '1.1.1', '2.0.0']) {
        final container = _container(
          FakeServerConfigRepository(config: _config(min: '1.1.0')),
          FakeAppVersionReader(version),
        );
        container.listen(updateRequirementProvider, (_, _) {});
        await _settle(container);

        expect(
          container.read(updateRequirementProvider),
          isNull,
          reason: version,
        );
      }
    });

    test('requires nothing when the server has no minimum', () async {
      final container = _container(
        FakeServerConfigRepository(config: _config()),
        FakeAppVersionReader('0.0.1'),
      );
      container.listen(updateRequirementProvider, (_, _) {});
      await _settle(container);

      expect(container.read(updateRequirementProvider), isNull);
    });

    test(
      'reports no requirement while the config is loading (the router waits for it instead)',
      () async {
        final repo = FakeServerConfigRepository(config: _config(min: '9.0.0'));
        final hold = repo.hold = Completer<void>();
        final container = _container(repo, FakeAppVersionReader('1.0.0'));
        container.listen(updateRequirementProvider, (_, _) {});
        await container.read(currentAppVersionProvider.future);

        expect(container.read(updateRequirementProvider), isNull);

        hold.complete();
        await _settle(container);
        expect(container.read(updateRequirementProvider), isNotNull);
      },
    );

    test('requires nothing when the config cannot be read', () async {
      final container = _container(
        FakeServerConfigRepository(config: _config(min: '9.0.0'))..fail = true,
        FakeAppVersionReader('1.0.0'),
      );
      container.listen(updateRequirementProvider, (_, _) {});
      await _settle(container);

      expect(container.read(updateRequirementProvider), isNull);
    });

    test('requires nothing when the app version cannot be read', () async {
      final container = _container(
        FakeServerConfigRepository(config: _config(min: '9.0.0')),
        FakeAppVersionReader()..fail = true,
      );
      container.listen(updateRequirementProvider, (_, _) {});
      await _settle(container);

      expect(container.read(updateRequirementProvider), isNull);
    });

    test('picks the store url of the running platform', () async {
      final config = _config(
        min: '9.0.0',
        storeUrls: StoreUrls(ios: _iosStore, android: _androidStore),
      );
      try {
        for (final (platform, expected) in [
          (TargetPlatform.iOS, _iosStore),
          (TargetPlatform.android, _androidStore),
          (TargetPlatform.macOS, null),
        ]) {
          debugDefaultTargetPlatformOverride = platform;
          final container = _container(
            FakeServerConfigRepository(config: config),
            FakeAppVersionReader(),
          );
          container.listen(updateRequirementProvider, (_, _) {});
          await _settle(container);

          expect(
            container.read(updateRequirementProvider)?.storeUrl,
            expected,
            reason: '$platform',
          );
        }
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    });
  });

  group('app routing', () {
    final signedIn = FakeAuthRepository.signedInSession;

    Future<void> pump(
      WidgetTester tester, {
      FakeServerConfigRepository? repo,
      String version = '1.0.0',
      bool signedInUser = false,
      FakeMeRepository? me,
      _FakeLinks? links,
    }) => pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: signedInUser ? signedIn : null),
      me: me,
      overrides: [
        if (repo != null)
          serverConfigRepositoryProvider.overrideWithValue(repo),
        appVersionReaderProvider.overrideWithValue(
          FakeAppVersionReader(version),
        ),
        if (links != null)
          externalLinkLauncherProvider.overrideWithValue(links),
      ],
    );

    testWidgets('shows only the update screen before login when too old', (
      tester,
    ) async {
      await pump(
        tester,
        repo: FakeServerConfigRepository(config: _config(min: '1.1.0')),
      );

      expect(currentPath(tester), AppRoutes.updateRequired);
      expect(find.text(UpdateRequiredPage.title), findsOneWidget);
      expect(find.text(UpdateRequiredPage.description), findsOneWidget);
      expect(find.byType(LoginPage), findsNothing);
    });

    testWidgets('keeps every other path on the update screen', (tester) async {
      await pump(
        tester,
        repo: FakeServerConfigRepository(config: _config(min: '1.1.0')),
        signedInUser: true,
        me: FakeMeRepository(role: UserRole.store),
      );
      expect(currentPath(tester), AppRoutes.updateRequired);

      for (final path in [
        AppRoutes.login,
        AppRoutes.store,
        AppRoutes.creator,
        AppRoutes.settings,
        AppRoutes.role,
        AppRoutes.consent,
        AppRoutes.accountDeletion,
        AppRoutes.devMotion,
      ]) {
        routerOf(tester).go(path);
        await tester.pumpAndSettle();
        expect(currentPath(tester), AppRoutes.updateRequired, reason: path);
      }
    });

    testWidgets('comes before the consent screen', (tester) async {
      await pump(
        tester,
        repo: FakeServerConfigRepository(config: _config(min: '1.1.0')),
        signedInUser: true,
        me: FakeMeRepository(
          consentRequired: true,
          consentReason: domain.ConsentReason.versionChanged,
        ),
      );

      expect(currentPath(tester), AppRoutes.updateRequired);
    });

    testWidgets('lets a supported app use the app as before', (tester) async {
      await pump(
        tester,
        repo: FakeServerConfigRepository(config: _config(min: '1.0.0')),
      );

      expect(currentPath(tester), AppRoutes.login);
      expect(find.text(UpdateRequiredPage.title), findsNothing);
    });

    testWidgets('lets the app run when the config cannot be read', (
      tester,
    ) async {
      await pump(
        tester,
        repo: FakeServerConfigRepository(config: _config(min: '9.0.0'))
          ..fail = true,
      );

      expect(currentPath(tester), AppRoutes.login);
    });

    testWidgets('leaves the update screen when the minimum is lowered', (
      tester,
    ) async {
      final repo = FakeServerConfigRepository(config: _config(min: '9.0.0'));
      await pump(tester, repo: repo);
      expect(currentPath(tester), AppRoutes.updateRequired);

      repo.config = _config();
      containerOf(tester).read(serverConfigViewModelProvider.notifier).reload();
      await tester.pumpAndSettle();

      expect(currentPath(tester), AppRoutes.login);
    });

    testWidgets('waits on the start screen while the config is loading', (
      tester,
    ) async {
      final repo = FakeServerConfigRepository(config: _config(min: '9.0.0'));
      repo.hold = Completer<void>();
      await pump(tester, repo: repo);

      expect(currentPath(tester), AppRoutes.splash);
      expect(find.byType(LoginPage), findsNothing);

      // 설정이 기다리는 시간 안에 오면 로그인 화면을 거치지 않고 바로 업데이트 화면이다.
      repo.hold!.complete();
      await tester.pumpAndSettle();
      expect(currentPath(tester), AppRoutes.updateRequired);
      expect(find.byType(LoginPage), findsNothing);
    });

    testWidgets(
      'goes on to the app when the config is supported and arrives in time',
      (tester) async {
        final repo = FakeServerConfigRepository(config: _config(min: '1.0.0'));
        repo.hold = Completer<void>();
        await pump(tester, repo: repo);
        expect(currentPath(tester), AppRoutes.splash);

        repo.hold!.complete();
        await tester.pumpAndSettle();

        expect(currentPath(tester), AppRoutes.login);
      },
    );

    testWidgets('stops waiting after 3 seconds and lets the app through', (
      tester,
    ) async {
      final repo = FakeServerConfigRepository(config: _config(min: '9.0.0'));
      repo.hold = Completer<void>();
      await pump(tester, repo: repo);
      expect(currentPath(tester), AppRoutes.splash);

      await tester.pump(const Duration(seconds: 2));
      await tester.pumpAndSettle();
      expect(currentPath(tester), AppRoutes.splash);

      await tester.pump(const Duration(seconds: 1));
      await tester.pumpAndSettle();
      expect(currentPath(tester), AppRoutes.login);

      // 늦게 도착해도 그때 판단이 적용된다.
      repo.hold!.complete();
      await tester.pumpAndSettle();
      expect(currentPath(tester), AppRoutes.updateRequired);
    });

    testWidgets('does not wait when the config fails right away', (
      tester,
    ) async {
      await pump(
        tester,
        repo: FakeServerConfigRepository(config: _config(min: '9.0.0'))
          ..fail = true,
      );

      expect(currentPath(tester), AppRoutes.login);
    });

    testWidgets(
      're-reads a failed config twice, 30 seconds apart, and then stops',
      (tester) async {
        final repo = FakeServerConfigRepository(config: _config(min: '9.0.0'))
          ..fail = true;
        await pump(tester, repo: repo);
        expect(currentPath(tester), AppRoutes.login);
        expect(repo.fetchCalls, 1);

        await tester.pump(const Duration(seconds: 29));
        expect(repo.fetchCalls, 1);
        await tester.pump(const Duration(seconds: 1));
        await tester.pumpAndSettle();
        expect(repo.fetchCalls, 2);

        await tester.pump(const Duration(seconds: 30));
        await tester.pumpAndSettle();
        expect(repo.fetchCalls, 3);
        expect(currentPath(tester), AppRoutes.login);

        // 두 번을 다 썼으니 더 읽지 않는다.
        await tester.pump(const Duration(minutes: 5));
        await tester.pumpAndSettle();
        expect(repo.fetchCalls, 3);
      },
    );

    testWidgets('applies the update check when a retry finally succeeds', (
      tester,
    ) async {
      final repo = FakeServerConfigRepository(config: _config(min: '9.0.0'))
        ..fail = true;
      await pump(tester, repo: repo);
      expect(currentPath(tester), AppRoutes.login);

      repo.fail = false;
      await tester.pump(const Duration(seconds: 30));
      await tester.pumpAndSettle();

      expect(repo.fetchCalls, 2);
      expect(currentPath(tester), AppRoutes.updateRequired);

      // 성공했으니 더 읽지 않는다.
      await tester.pump(const Duration(minutes: 5));
      expect(repo.fetchCalls, 2);
    });

    testWidgets(
      're-reads a failed config when the app comes back to the front',
      (tester) async {
        final repo = FakeServerConfigRepository(config: _config(min: '9.0.0'))
          ..fail = true;
        await pump(tester, repo: repo);
        // 자동 재시도 두 번을 다 쓴 뒤에도 앞으로 올 때는 다시 읽는다.
        await tester.pump(const Duration(seconds: 30));
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 30));
        await tester.pumpAndSettle();
        expect(repo.fetchCalls, 3);
        expect(currentPath(tester), AppRoutes.login);

        repo.fail = false;
        await _backgroundAndBack(tester);

        expect(repo.fetchCalls, 4);
        expect(currentPath(tester), AppRoutes.updateRequired);
      },
    );

    testWidgets(
      'does not re-read a config that loaded fine when the app comes back',
      (tester) async {
        final repo = FakeServerConfigRepository(config: _config(min: '1.0.0'));
        await pump(tester, repo: repo);
        expect(repo.fetchCalls, 1);

        await _backgroundAndBack(tester);

        expect(repo.fetchCalls, 1);
      },
    );

    testWidgets('opens the store of this platform from the button', (
      tester,
    ) async {
      final links = _FakeLinks();
      await pump(
        tester,
        repo: FakeServerConfigRepository(
          config: _config(
            min: '9.0.0',
            storeUrls: StoreUrls(ios: _iosStore, android: _androidStore),
          ),
        ),
        links: links,
      );

      // 시험 기본 플랫폼은 Android다.
      await tester.tap(find.text(UpdateRequiredPage.updateLabel));
      await tester.pumpAndSettle();

      expect(links.opened, [_androidStore]);
    });

    testWidgets('shows no button when the server has no store url', (
      tester,
    ) async {
      await pump(
        tester,
        repo: FakeServerConfigRepository(config: _config(min: '9.0.0')),
      );

      expect(find.text(UpdateRequiredPage.title), findsOneWidget);
      expect(find.text(UpdateRequiredPage.updateLabel), findsNothing);
    });

    testWidgets('does not overflow at 1.3x text on a small phone', (
      tester,
    ) async {
      useSmallPhoneWithLargeText(tester);
      await pump(
        tester,
        repo: FakeServerConfigRepository(
          config: _config(
            min: '9.0.0',
            storeUrls: StoreUrls(ios: _iosStore, android: _androidStore),
          ),
        ),
      );

      expect(find.text(UpdateRequiredPage.updateLabel), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
