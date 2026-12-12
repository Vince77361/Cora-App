import 'package:cora/core/config/app_config_provider.dart';
import 'package:cora/core/config/app_config.dart';
import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/time/clock.dart';
import '../../support/fake_clock.dart';
import 'package:cora/core/navigation/cora_transitions.dart';
import 'package:cora/core/navigation/role_entry.dart';
import 'package:cora/core/ui/cora_coming_soon_page.dart';
import 'package:cora/features/account_deletion/presentation/pages/account_deletion_page.dart';
import 'package:cora/features/auth/domain/auth_session.dart';
import 'package:cora/features/auth/domain/account_suspended_provider.dart';
import 'package:cora/core/browser/mail_launcher.dart';
import 'package:cora/features/help/presentation/help_text.dart';
import '../../features/collaboration/collaboration_harness.dart'
    show FakeMailLauncher;
import '../../features/help/help_harness.dart'
    show helpConfig, testOperatorEmail;
import 'package:cora/features/auth/presentation/pages/account_suspended_page.dart';
import 'package:cora/features/settings/presentation/pages/settings_page.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_links_page.dart';
import 'package:cora/features/store_onboarding/presentation/pages/store_naver_search_page.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:cora/features/auth/presentation/pages/login_page.dart';
import 'package:cora/features/auth/presentation/pages/phone_verify_page.dart';
import 'package:cora/core/ui/cora_logo.dart';
import 'package:cora/features/dev/presentation/pages/motion_gallery_page.dart';
import 'package:cora/features/creator_profile/domain/creator_profile.dart';
import 'package:cora/features/creator_profile/domain/creator_profile_repository.dart';
import 'package:cora/features/store_browse/domain/store_browse_repository.dart';
import 'package:cora/features/discovery/presentation/pages/creator_discovery_page.dart';
import 'package:cora/features/onboarding/data/api_me_repository.dart';
import 'package:cora/features/onboarding/domain/me_repository_provider.dart';
import 'package:cora/features/onboarding/domain/me.dart' as domain;
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/onboarding/presentation/viewmodels/me_view_model.dart';
import 'package:cora/features/onboarding/presentation/pages/role_select_page.dart';
import 'package:cora/core/network/api_client_provider.dart';
import 'package:cora_api/api.dart' hide UserRole;
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/fake_auth_repository.dart';
import '../../features/store_browse/creator_app_harness.dart' show topPath;
import '../../features/creator_profile/fake_creator_profile_repository.dart';
import '../../features/store_browse/fake_store_browse_repository.dart';
import '../../features/onboarding/fake_me_repository.dart';
import '../../support/fake_http_client.dart';
import '../../support/pump_cora_app.dart';

List<String> _paths(List<RouteBase> routes) => [
  for (final route in routes) ...[
    if (route is GoRoute) route.path,
    ..._paths(route.routes),
  ],
];

/// 앱을 뒤로 보냈다가 앞으로 가져온다. 실제 기기처럼 inactive, hidden을 거친다.
Future<void> _backgroundAndBack(WidgetTester tester) async {
  const away = [
    AppLifecycleState.inactive,
    AppLifecycleState.hidden,
    AppLifecycleState.paused,
  ];
  const back = [
    AppLifecycleState.hidden,
    AppLifecycleState.inactive,
    AppLifecycleState.resumed,
  ];
  for (final state in [...away, ...back]) {
    tester.binding.handleAppLifecycleStateChanged(state);
  }
  await tester.pumpAndSettle();
}

Future<void> _openGallery(WidgetTester tester) async {
  // 개발 빌드에서 E1의 로고를 길게 누르면 열린다(E1 모양은 바뀌지 않는다).
  await tester.longPress(find.byType(CoraLogo));
  await tester.pumpAndSettle();
  expect(find.byType(MotionGalleryPage), findsOneWidget);
}

Future<void> _openDemo(WidgetTester tester, String label) async {
  final row = find.text(label);
  await tester.ensureVisible(row);
  await tester.pumpAndSettle();
  await tester.tap(row);
  await tester.pumpAndSettle();
  expect(find.text('닫기'), findsOneWidget, reason: label);
}

/// 프로필이 이미 있는 크리에이터(진입 경로가 `/creator`).
Override _creatorWithProfile() =>
    creatorProfileRepositoryProvider.overrideWithValue(
      FakeCreatorProfileRepository(
        profile: const CreatorProfile(displayName: '서윤', regionSido: '서울특별시'),
      ),
    );

/// 크리에이터 홈이 읽는 공개된 가게 목록.
Override _publishedStores() => storeBrowseRepositoryProvider.overrideWithValue(
  FakeStoreBrowseRepository(),
);

void main() {
  testWidgets('redirects to /login when there is no session', (tester) async {
    await pumpCoraApp(tester, auth: FakeAuthRepository());

    expect(find.byType(LoginPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.login);
  });

  testWidgets('redirects any location to /login without a session', (
    tester,
  ) async {
    await pumpCoraApp(tester, auth: FakeAuthRepository());

    routerOf(tester).go(AppRoutes.role);
    await tester.pumpAndSettle();

    expect(find.byType(RoleSelectPage), findsNothing);
    expect(find.byType(LoginPage), findsOneWidget);
  });

  testWidgets('redirects from /login to /role once signed in', (tester) async {
    final auth = FakeAuthRepository();
    await pumpCoraApp(tester, auth: auth);

    await tester.tap(find.text('카카오로 계속하기'));
    await tester.pumpAndSettle();

    expect(auth.kakaoCalls, 1);
    expect(find.byType(LoginPage), findsNothing);
    expect(find.byType(RoleSelectPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.role);
  });

  testWidgets('sends a signed-in user away from /login', (tester) async {
    await pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
    );

    routerOf(tester).go(AppRoutes.login);
    await tester.pumpAndSettle();

    expect(find.byType(LoginPage), findsNothing);
    expect(currentPath(tester), AppRoutes.role);
  });

  testWidgets(
    'lets a user without a role open the withdrawal screen and nothing else of settings',
    (tester) async {
      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      );
      expect(currentPath(tester), AppRoutes.role);

      // 역할 고르기의 `회원 탈퇴`가 여는 길.
      unawaited(routerOf(tester).push(AppRoutes.accountDeletion));
      await tester.pumpAndSettle();
      expect(topPath(tester), AppRoutes.accountDeletion);
      expect(find.byType(AccountDeletionPage), findsOneWidget);

      for (final path in [
        AppRoutes.settings,
        AppRoutes.settingsPhone,
        AppRoutes.help,
        AppRoutes.store,
        AppRoutes.creator,
        '${AppRoutes.accountDeletion}/other',
      ]) {
        routerOf(tester).go(path);
        await tester.pumpAndSettle();
        expect(currentPath(tester), AppRoutes.role, reason: path);
      }
    },
  );

  testWidgets('returns to /login when the API answers 401', (tester) async {
    final fakeHttp = FakeHttpClient()
      ..statusCode = 401
      ..body = unauthenticatedBody;
    final fake = FakeAuthRepository(
      session: FakeAuthRepository.signedInSession,
    );
    await pumpCoraApp(
      tester,
      auth: fake,
      overrides: [httpClientProvider.overrideWithValue(fakeHttp)],
    );
    expect(find.byType(RoleSelectPage), findsOneWidget);

    // 서버가 지금 세션의 토큰을 거부한다. 요청한 쪽은 오류를 받고, 앱은 로그인 화면으로 간다.
    await expectLater(
      UsersApi(containerOf(tester).read(apiClientProvider)).getMe(),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 401)),
    );
    await tester.pumpAndSettle();

    expect(fake.signOutCalls, 1);
    expect(find.byType(LoginPage), findsOneWidget);
    expect(find.byType(RoleSelectPage), findsNothing);
  });

  testWidgets('returns to /login when the session ends', (tester) async {
    final fake = FakeAuthRepository(
      session: FakeAuthRepository.signedInSession,
    );
    await pumpCoraApp(tester, auth: fake);
    expect(find.byType(RoleSelectPage), findsOneWidget);

    fake.endSession();
    await tester.pumpAndSettle();

    expect(find.byType(LoginPage), findsOneWidget);
    expect(find.byType(RoleSelectPage), findsNothing);
  });

  testWidgets('logging out from a home returns to /login', (tester) async {
    final fake = FakeAuthRepository(
      session: FakeAuthRepository.signedInSession,
    );
    await pumpCoraApp(
      tester,
      auth: fake,
      me: FakeMeRepository(role: UserRole.creator),
      overrides: [_creatorWithProfile(), _publishedStores()],
    );
    await openProfileMenu(tester);

    await tester.tap(find.text('로그아웃'));
    await tester.pumpAndSettle();

    expect(fake.signOutCalls, 1);
    expect(find.byType(LoginPage), findsOneWidget);
  });

  testWidgets('sends a signed-in user with a role from /login to their home', (
    tester,
  ) async {
    final auth = FakeAuthRepository();
    await pumpCoraApp(
      tester,
      auth: auth,
      me: FakeMeRepository(role: UserRole.creator),
      overrides: [_creatorWithProfile(), _publishedStores()],
    );

    await tester.tap(find.text('카카오로 계속하기'));
    await tester.pumpAndSettle();

    // 프로필이 있는 크리에이터의 홈은 발견(08)이다.
    expect(find.byType(CreatorDiscoveryPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.creator);
  });

  testWidgets('keeps /role reachable when a role exists', (tester) async {
    await pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      me: FakeMeRepository(role: UserRole.creator),
      overrides: [_creatorWithProfile(), _publishedStores()],
    );
    expect(currentPath(tester), AppRoutes.creator);

    routerOf(tester).go(AppRoutes.role);
    await tester.pumpAndSettle();

    expect(find.byType(RoleSelectPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.role);
  });

  testWidgets('keeps a user on the home of their own role only', (
    tester,
  ) async {
    await pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      me: FakeMeRepository(role: UserRole.store),
    );

    routerOf(tester).go(AppRoutes.creatorOffers);
    await tester.pumpAndSettle();

    // 가게가 없는 사장님의 진입은 네이버에서 내 가게 찾기(N1)다.
    expect(currentPath(tester), AppRoutes.storeOnboardingSearch);
    expect(find.byType(StoreNaverSearchPage), findsOneWidget);
  });

  testWidgets('sends a user without a role from a home to /role', (
    tester,
  ) async {
    await pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
    );

    routerOf(tester).go(AppRoutes.store);
    await tester.pumpAndSettle();

    expect(find.byType(RoleSelectPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.role);
  });

  testWidgets(
    'sends a signed-in user whose server role is BRAND to role select',
    (tester) async {
      // 통합 2 마이그레이션 전에는 서버가 옛 브랜드 계정에 BRAND를 준다. 앱은 역할 없음으로 읽는다.
      final http = FakeHttpClient()..body = '{"id":"user-1","role":"BRAND"}';
      await tester.pumpWidget(
        coraAppWith(
          FakeAuthRepository(session: FakeAuthRepository.signedInSession),
          overrides: [httpClientProvider.overrideWithValue(http)],
          meRepositoryOverride: meRepositoryProvider.overrideWith(
            (ref) => ApiMeRepository(ref.watch(apiClientProvider)),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(currentPath(tester), AppRoutes.role);
      expect(find.byType(RoleSelectPage), findsOneWidget);
    },
  );

  testWidgets(
    'sends a user who opens a removed brand path to their own entry',
    (tester) async {
      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
        me: FakeMeRepository(role: UserRole.store),
      );

      // 브랜드 화면의 경로는 어느 역할의 것도 아니다. 경로 이름은 상수가 지워져도 남도록 글자로 쓴다.
      for (final path in ['/brand', '/brand/interests']) {
        routerOf(tester).go(path);
        await tester.pumpAndSettle();

        // 가게가 없는 사장님의 진입은 네이버에서 내 가게 찾기(N1)다.
        expect(
          currentPath(tester),
          AppRoutes.storeOnboardingSearch,
          reason: path,
        );
        expect(find.byType(StoreNaverSearchPage), findsOneWidget, reason: path);
      }
    },
  );

  testWidgets('has no route under /brand', (tester) async {
    await pumpCoraApp(tester, auth: FakeAuthRepository());
    final paths = _paths(routerOf(tester).configuration.routes);
    expect(
      paths.where((p) => p == '/brand' || p.startsWith('/brand/')),
      isEmpty,
    );
  });

  testWidgets(
    'has no collaboration terms, agreement, contract or progress route',
    (tester) async {
      await pumpCoraApp(tester, auth: FakeAuthRepository());
      final paths = _paths(routerOf(tester).configuration.routes);
      // 조건 협의(06)·조건 합의(12)·조건 수정 제안(05)·계약(D4)·브랜드 진행(07)은 광고주 통합으로 지웠다.
      final removed = RegExp(
        r'^/collaborations/:id/(terms|agreement|contract|progress)(/|$)',
      );
      expect(paths.where(removed.hasMatch), isEmpty);
    },
  );

  testWidgets(
    'opening a removed collaboration negotiation path lands on the role entry',
    (tester) async {
      usePhone(tester);
      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
        me: FakeMeRepository(role: UserRole.creator),
        overrides: [
          roleEntryResolverProvider.overrideWithValue(
            (ref, role) async => AppRoutes.creatorProfileSetup,
          ),
        ],
      );

      // 옛 알림이나 앱을 다시 켰을 때 남은 위치. 경로는 상수가 지워져도 남도록 글자로 쓴다.
      for (final path in [
        '/collaborations/c1/terms',
        '/collaborations/c1/terms/propose',
        '/collaborations/c1/agreement',
        '/collaborations/c1/contract',
        '/collaborations/c1/progress',
      ]) {
        routerOf(tester).go(path);
        await tester.pumpAndSettle();

        expect(
          currentPath(tester),
          AppRoutes.creatorProfileSetup,
          reason: path,
        );
        expect(tester.takeException(), isNull, reason: path);
      }
    },
  );

  testWidgets('has no guide or draft route', (tester) async {
    await pumpCoraApp(tester, auth: FakeAuthRepository());
    final paths = _paths(routerOf(tester).configuration.routes);
    // 기획 가이드(13)·초안 검토(14)는 광고주 통합으로 휴면이 되어 닿는 길이 없다(설계 6.2.4).
    final removed = RegExp(
      r'^(/collaborations/:id/(guide|drafts)(/|$)|/drafts(/|$))',
    );
    expect(paths.where(removed.hasMatch), isEmpty);
  });

  testWidgets('opening a removed guide or draft path lands on the role entry', (
    tester,
  ) async {
    usePhone(tester);
    await pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      me: FakeMeRepository(role: UserRole.creator),
      overrides: [
        roleEntryResolverProvider.overrideWithValue(
          (ref, role) async => AppRoutes.creatorProfileSetup,
        ),
      ],
    );

    // 옛 알림이나 앱을 다시 켰을 때 남은 위치. 경로는 상수가 지워져도 남도록 글자로 쓴다.
    for (final path in [
      '/collaborations/c1/guide',
      '/collaborations/c1/drafts',
      '/collaborations/c1/drafts/upload',
      '/collaborations/c1/drafts/d1',
      '/drafts/d1',
    ]) {
      routerOf(tester).go(path);
      await tester.pumpAndSettle();

      expect(currentPath(tester), AppRoutes.creatorProfileSetup, reason: path);
      expect(tester.takeException(), isNull, reason: path);
    }
  });

  testWidgets(
    'opening /brand/interests lands on the role entry instead of a dead screen',
    (tester) async {
      usePhone(tester);
      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
        me: FakeMeRepository(role: UserRole.creator),
        overrides: [
          roleEntryResolverProvider.overrideWithValue(
            (ref, role) async => AppRoutes.creatorProfileSetup,
          ),
        ],
      );

      // 옛 알림이나 앱을 다시 켰을 때 남은 위치. 경로는 상수가 없어도 남도록 글자로 쓴다.
      routerOf(tester).go('/brand/interests');
      await tester.pumpAndSettle();

      expect(currentPath(tester), AppRoutes.creatorProfileSetup);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('sends any location to /login when the session ends at a home', (
    tester,
  ) async {
    final fake = FakeAuthRepository(
      session: FakeAuthRepository.signedInSession,
    );
    await pumpCoraApp(
      tester,
      auth: fake,
      me: FakeMeRepository(role: UserRole.creator),
      overrides: [_creatorWithProfile(), _publishedStores()],
    );

    fake.endSession();
    await tester.pumpAndSettle();

    expect(find.byType(LoginPage), findsOneWidget);
  });

  testWidgets('a cold start with a stored session never shows /login', (
    tester,
  ) async {
    await tester.pumpWidget(
      coraAppWith(
        FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      ),
    );
    for (var frame = 0; frame < 30; frame++) {
      expect(find.byType(LoginPage), findsNothing, reason: 'frame $frame');
      await tester.pump(const Duration(milliseconds: 16));
    }
    await tester.pumpAndSettle();

    expect(find.byType(RoleSelectPage), findsOneWidget);
  });

  testWidgets('keeps one router across auth changes', (tester) async {
    final fake = FakeAuthRepository();
    await pumpCoraApp(tester, auth: fake);
    final before = routerOf(tester);

    fake.setSession(FakeAuthRepository.signedInSession);
    await tester.pumpAndSettle();
    fake.endSession();
    await tester.pumpAndSettle();

    expect(identical(routerOf(tester), before), isTrue);
  });

  testWidgets('prod build still shows E1 without the dev entry point', (
    tester,
  ) async {
    await pumpCoraApp(tester, auth: FakeAuthRepository(), env: CoraEnv.prod);

    expect(find.byType(LoginPage), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
    expect(find.textContaining('모션'), findsNothing);
  });

  testWidgets('/login/verify is open without a session', (tester) async {
    usePhone(tester);
    await pumpCoraApp(tester, auth: FakeAuthRepository());

    routerOf(tester).go(AppRoutes.loginVerify);
    await tester.pumpAndSettle();

    expect(find.byType(PhoneVerifyPage), findsOneWidget);
    expect(currentPath(tester), AppRoutes.loginVerify);
  });

  testWidgets('does not route cora://login-callback to a not-found page', (
    tester,
  ) async {
    usePhone(tester);
    await pumpCoraApp(tester, auth: FakeAuthRepository());
    routerOf(tester).go(AppRoutes.loginVerify);
    await tester.pumpAndSettle();

    // 브라우저에서 돌아오는 링크. 코드 교환은 supabase_flutter가 하므로 라우터는 있던 자리에 그대로 둔다.
    for (final link in [
      'cora://login-callback?code=abc',
      'cora://login-callback/?error=access_denied&error_description=x',
      'cora://login-callback#access_token=a',
    ]) {
      routerOf(tester).go(link);
      await tester.pumpAndSettle();

      expect(find.byType(PhoneVerifyPage), findsOneWidget, reason: link);
      expect(currentPath(tester), AppRoutes.loginVerify, reason: link);
      expect(tester.takeException(), isNull, reason: link);
    }
  });

  testWidgets(
    'keeps a signed-in user where they are on cora://login-callback',
    (tester) async {
      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
        me: FakeMeRepository(role: UserRole.creator),
        overrides: [_creatorWithProfile(), _publishedStores()],
      );
      String top() => routerOf(
        tester,
      ).routerDelegate.currentConfiguration.last.matchedLocation;
      routerOf(tester).push(AppRoutes.settings);
      await tester.pumpAndSettle();
      expect(top(), AppRoutes.settings);

      routerOf(tester).go('cora://login-callback?code=abc');
      await tester.pumpAndSettle();

      // 늦게 도착한 링크가 쌓인 화면을 첫 화면으로 되돌리지 않는다.
      expect(top(), AppRoutes.settings);
      expect(find.byType(SettingsPage), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'a cold start from cora://login-callback lands on the start route',
    (tester) async {
      // 앱이 꺼진 사이 브라우저가 링크로 앱을 깨웠다. 엔진은 이 링크를 첫 위치로 준다.
      tester.platformDispatcher.defaultRouteNameTestValue =
          'cora://login-callback?code=abc';
      addTearDown(tester.platformDispatcher.clearDefaultRouteNameTestValue);

      await pumpCoraApp(tester, auth: FakeAuthRepository());

      // 빈 화면이나 오류 화면에 멈추지 않고 보통의 시작 경로(세션 없음 → 로그인)로 간다.
      expect(find.byType(LoginPage), findsOneWidget);
      expect(currentPath(tester), AppRoutes.login);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'a cold start from cora://login-callback keeps a stored session',
    (tester) async {
      tester.platformDispatcher.defaultRouteNameTestValue =
          'cora://login-callback?code=abc';
      addTearDown(tester.platformDispatcher.clearDefaultRouteNameTestValue);

      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
        me: FakeMeRepository(role: UserRole.creator),
        overrides: [_creatorWithProfile(), _publishedStores()],
      );

      expect(currentPath(tester), AppRoutes.creator);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('sns-callback link is blocked in place, not routed', (
    tester,
  ) async {
    await pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      me: FakeMeRepository(role: UserRole.creator),
      overrides: [_creatorWithProfile(), _publishedStores()],
    );
    String top() => routerOf(
      tester,
    ).routerDelegate.currentConfiguration.last.matchedLocation;
    routerOf(tester).push(AppRoutes.settings);
    await tester.pumpAndSettle();

    // 인스타그램 승인을 마친 브라우저가 앱을 여는 링크. 값은 딥링크 구독이 따로 받으므로 라우터는 그 자리에 둔다.
    for (final link in [
      'cora://sns-callback?platform=instagram&code=abc&state=s.t',
      'cora://sns-callback?platform=instagram&error=denied',
    ]) {
      routerOf(tester).go(link);
      await tester.pumpAndSettle();

      expect(top(), AppRoutes.settings, reason: link);
      expect(find.byType(SettingsPage), findsOneWidget, reason: link);
      expect(tester.takeException(), isNull, reason: link);
    }
  });

  testWidgets(
    'a cold start from cora://sns-callback lands on the start route',
    (tester) async {
      tester.platformDispatcher.defaultRouteNameTestValue =
          'cora://sns-callback?platform=instagram&code=abc&state=s.t';
      addTearDown(tester.platformDispatcher.clearDefaultRouteNameTestValue);

      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
        me: FakeMeRepository(role: UserRole.creator),
        overrides: [_creatorWithProfile(), _publishedStores()],
      );

      expect(currentPath(tester), AppRoutes.creator);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('sends a signed-in user away from /login/verify', (tester) async {
    await pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
    );

    routerOf(tester).go(AppRoutes.loginVerify);
    await tester.pumpAndSettle();

    expect(find.byType(PhoneVerifyPage), findsNothing);
    expect(currentPath(tester), AppRoutes.role);
  });

  testWidgets('prod build does not register /dev/motion', (tester) async {
    await pumpCoraApp(
      tester,
      auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      env: CoraEnv.prod,
    );
    final router = routerOf(tester);
    expect(_paths(router.configuration.routes), isNot(contains('/dev/motion')));

    router.go(AppRoutes.devMotion);
    await tester.pumpAndSettle();

    expect(find.byType(MotionGalleryPage), findsNothing);
    expect(find.byType(RoleSelectPage), findsOneWidget);
  });

  testWidgets('dev build registers /dev/motion', (tester) async {
    await pumpCoraApp(tester, auth: FakeAuthRepository());

    expect(
      _paths(routerOf(tester).configuration.routes),
      contains('/dev/motion'),
    );
  });

  testWidgets('E1 logo long press opens the motion gallery without a session', (
    tester,
  ) async {
    usePhone(tester);
    await pumpCoraApp(tester, auth: FakeAuthRepository());

    await _openGallery(tester);
  });

  // iOS 가장자리 밀기는 테마의 플랫폼을 바꿔야 해서 motion_gallery_page_test.dart에서 본다.
  testWidgets('system back closes a gallery demo before leaving the gallery', (
    tester,
  ) async {
    usePhone(tester);
    await pumpCoraApp(tester, auth: FakeAuthRepository());
    await _openGallery(tester);
    await _openDemo(tester, 'push 전환');

    await systemBack(tester);

    expect(find.text('닫기'), findsNothing);
    expect(find.byType(MotionGalleryPage), findsOneWidget);

    await systemBack(tester);

    expect(find.byType(MotionGalleryPage), findsNothing);
    expect(find.byType(LoginPage), findsOneWidget);
  });

  group('role entry', () {
    FakeAuthRepository signedIn() =>
        FakeAuthRepository(session: FakeAuthRepository.signedInSession);

    Override resolver(RoleEntryResolver fn) =>
        roleEntryResolverProvider.overrideWithValue(fn);

    Duration pushedDuration(WidgetTester tester, Type page) {
      final route = ModalRoute.of(tester.element(find.byType(page)))!;
      return route.transitionDuration;
    }

    testWidgets(
      'the default resolver sends a store without a saved store to the naver search step',
      (tester) async {
        final container = ProviderContainer();
        addTearDown(container.dispose);
        final ref = container.read(Provider((ref) => ref));
        expect(
          await defaultRoleEntryResolver(ref, UserRole.store),
          AppRoutes.storeOnboardingSearch,
        );
      },
    );

    testWidgets(
      'the default resolver sends a creator by whether a profile exists',
      (tester) async {
        Future<String> resolve(FakeCreatorProfileRepository repo) async {
          final container = ProviderContainer(
            overrides: [
              creatorProfileRepositoryProvider.overrideWithValue(repo),
            ],
          );
          addTearDown(container.dispose);
          final ref = container.read(Provider((ref) => ref));
          return defaultRoleEntryResolver(ref, UserRole.creator);
        }

        expect(
          await resolve(FakeCreatorProfileRepository()),
          AppRoutes.creatorProfileSetup,
        );
        expect(
          await resolve(
            FakeCreatorProfileRepository(
              profile: const CreatorProfile(
                displayName: '서윤',
                regionSido: '서울특별시',
              ),
            ),
          ),
          AppRoutes.creator,
        );
      },
    );

    testWidgets(
      'a creator whose profile lookup fails goes to the role screen',
      (tester) async {
        usePhone(tester);
        await pumpCoraApp(
          tester,
          auth: signedIn(),
          me: FakeMeRepository(role: UserRole.creator),
          overrides: [
            creatorProfileRepositoryProvider.overrideWithValue(
              FakeCreatorProfileRepository()..failFetch = true,
            ),
          ],
        );

        expect(currentPath(tester), AppRoutes.role);
      },
    );

    testWidgets('a Korean title survives the path encoding', (tester) async {
      usePhone(tester);
      await pumpCoraApp(
        tester,
        auth: signedIn(),
        me: FakeMeRepository(role: UserRole.store),
      );

      routerOf(tester).go(AppRoutes.storeComingSoon('사장님 홈 & 소개'));
      await tester.pumpAndSettle();

      expect(find.text('사장님 홈 & 소개'), findsOneWidget);
      expect(find.text('준비 중이에요.'), findsOneWidget);
    });

    testWidgets('the store resolver decides where /login and a cold start go', (
      tester,
    ) async {
      usePhone(tester);
      final calls = <UserRole>[];
      await pumpCoraApp(
        tester,
        auth: signedIn(),
        me: FakeMeRepository(role: UserRole.store),
        overrides: [
          resolver((ref, role) async {
            calls.add(role);
            return AppRoutes.storeOnboardingLinks;
          }),
        ],
      );

      // 시작 화면이 서버 설정을 기다리다 끝나는 순간에도 리다이렉트가 한 번 더 돌 수 있어, 부른 횟수가 아니라 부른 역할을 본다.
      expect(calls, isNotEmpty);
      expect(calls, everyElement(UserRole.store));
      expect(currentPath(tester), AppRoutes.storeOnboardingLinks);
      expect(find.byType(StoreLinksPage), findsOneWidget);
    });

    testWidgets(
      'opening /store follows the resolver and stays when it says /store',
      (tester) async {
        usePhone(tester);
        var target = AppRoutes.storeOnboardingTerms;
        await pumpCoraApp(
          tester,
          auth: signedIn(),
          me: FakeMeRepository(role: UserRole.store),
          overrides: [resolver((ref, role) async => target)],
        );
        expect(currentPath(tester), AppRoutes.storeOnboardingTerms);

        target = AppRoutes.store;
        routerOf(tester).go(AppRoutes.store);
        await tester.pumpAndSettle();
        expect(currentPath(tester), AppRoutes.store);
      },
    );

    testWidgets('a creator without a profile lands on the setup route', (
      tester,
    ) async {
      usePhone(tester);
      await pumpCoraApp(
        tester,
        auth: signedIn(),
        me: FakeMeRepository(role: UserRole.creator),
        overrides: [
          resolver((ref, role) async => AppRoutes.creatorProfileSetup),
        ],
      );
      expect(currentPath(tester), AppRoutes.creatorProfileSetup);
    });

    testWidgets('inner role screens are left alone', (tester) async {
      usePhone(tester);
      var calls = 0;
      await pumpCoraApp(
        tester,
        auth: signedIn(),
        me: FakeMeRepository(role: UserRole.store),
        overrides: [
          resolver((ref, role) async {
            calls++;
            return AppRoutes.store;
          }),
        ],
      );
      final before = calls;

      routerOf(tester).go(AppRoutes.storePage);
      await tester.pumpAndSettle();

      expect(currentPath(tester), AppRoutes.storePage);
      expect(calls, before);
    });

    testWidgets('another role screen is sent to the own entry', (tester) async {
      usePhone(tester);
      await pumpCoraApp(
        tester,
        auth: signedIn(),
        me: FakeMeRepository(role: UserRole.creator),
        overrides: [resolver((ref, role) async => AppRoutes.creator)],
      );

      routerOf(tester).go(AppRoutes.storePage);
      await tester.pumpAndSettle();

      expect(currentPath(tester), AppRoutes.creator);
    });

    testWidgets(
      'a failing resolver falls back to /role instead of a blank screen',
      (tester) async {
        usePhone(tester);
        await pumpCoraApp(
          tester,
          auth: signedIn(),
          me: FakeMeRepository(role: UserRole.store),
          overrides: [
            resolver((ref, role) async => throw StateError('network down')),
          ],
        );

        expect(currentPath(tester), AppRoutes.role);
        expect(find.byType(RoleSelectPage), findsOneWidget);
      },
    );

    testWidgets('picking a role in A1 pushes the entry screen in', (
      tester,
    ) async {
      usePhone(tester);
      await pumpCoraApp(tester, auth: signedIn());

      await tester.tap(find.text('내 가게를 알리고 싶어요'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('가게 링크로 시작하기'));
      await tester.pumpAndSettle();

      expect(find.byType(StoreNaverSearchPage), findsOneWidget);
      expect(
        pushedDuration(tester, StoreNaverSearchPage),
        CoraMotion.pushDuration,
      );
    });

    testWidgets('a cold start shows the entry screen with a fade', (
      tester,
    ) async {
      usePhone(tester);
      await pumpCoraApp(
        tester,
        auth: signedIn(),
        me: FakeMeRepository(role: UserRole.store),
      );

      expect(find.byType(StoreNaverSearchPage), findsOneWidget);
      expect(
        pushedDuration(tester, StoreNaverSearchPage),
        CoraMotion.fadeDuration,
      );
    });

    testWidgets('signing in shows the entry screen with a fade', (
      tester,
    ) async {
      usePhone(tester);
      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(),
        me: FakeMeRepository(role: UserRole.creator),
        overrides: [_creatorWithProfile(), _publishedStores()],
      );

      await tester.tap(find.text('카카오로 계속하기'));
      await tester.pumpAndSettle();

      expect(
        pushedDuration(tester, CreatorDiscoveryPage),
        CoraMotion.fadeDuration,
      );
    });

    testWidgets('pushing an entry route with stacked slides it in', (
      tester,
    ) async {
      usePhone(tester);
      await pumpCoraApp(
        tester,
        auth: signedIn(),
        me: FakeMeRepository(role: UserRole.store),
      );

      unawaited(
        routerOf(
          tester,
        ).push(AppRoutes.storeComingSoon('오퍼'), extra: AppRoutes.stacked),
      );
      await tester.pumpAndSettle();

      expect(find.text('오퍼'), findsOneWidget);
      expect(
        pushedDuration(tester, CoraComingSoonPage),
        CoraMotion.pushDuration,
      );
    });

    testWidgets('every route of the store and creator flows is registered', (
      tester,
    ) async {
      await pumpCoraApp(tester, auth: FakeAuthRepository());
      final paths = _paths(routerOf(tester).configuration.routes);
      expect(
        paths,
        containsAll([
          '/browse',
          '/store/onboarding/links',
          '/store/onboarding/page',
          '/store/onboarding/edit',
          '/store/onboarding/terms',
          '/store',
          '/store/page',
          '/store/offers/new/:creatorId',
          '/store/coming-soon/:title',
          '/creator/profile/setup',
          '/creator/principles',
          '/creator',
          '/creator/stores/:id',
          '/creator/offers',
          '/profile',
          '/keep',
          '/collaborations/:id/retrospective',
          '/creator/interests',
        ]),
      );
    });

    testWidgets('does not register the removed AI draft routes', (
      tester,
    ) async {
      await pumpCoraApp(tester, auth: FakeAuthRepository());
      final paths = _paths(routerOf(tester).configuration.routes);
      // AI 제작 폐기(2026-12-03)로 광고주 AI 초안 화면과 진입 경로를 내렸다.
      expect(paths, isNot(contains('/store/onboarding/drafts')));
      expect(paths, isNot(contains('/store/drafts')));
    });
  });
  group('account suspended', () {
    testWidgets(
      'sends a running app to the suspension screen when the API answers 403 ACCOUNT_SUSPENDED',
      (tester) async {
        final fakeHttp = FakeHttpClient();
        await pumpCoraApp(
          tester,
          auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
          me: FakeMeRepository(role: UserRole.store),
          overrides: [httpClientProvider.overrideWithValue(fakeHttp)],
        );
        expect(currentPath(tester), isNot(AppRoutes.accountSuspended));

        // 켜 둔 사이 운영자가 이용을 정지했다.
        fakeHttp
          ..statusCode = 403
          ..body = accountSuspendedBody;
        await expectLater(
          UsersApi(containerOf(tester).read(apiClientProvider)).getMe(),
          throwsA(isA<ApiException>().having((e) => e.code, 'code', 403)),
        );
        await tester.pumpAndSettle();

        expect(currentPath(tester), AppRoutes.accountSuspended);
        expect(find.byType(AccountSuspendedPage), findsOneWidget);
        expect(find.text(AccountSuspendedPage.title), findsOneWidget);
        expect(find.text(AccountSuspendedPage.description), findsOneWidget);
        expect(find.text(AccountSuspendedPage.signOutLabel), findsOneWidget);
      },
    );

    testWidgets('keeps a suspended user on the suspension screen', (
      tester,
    ) async {
      final fakeHttp = FakeHttpClient();
      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
        me: FakeMeRepository(role: UserRole.store),
        overrides: [httpClientProvider.overrideWithValue(fakeHttp)],
      );
      fakeHttp
        ..statusCode = 403
        ..body = accountSuspendedBody;
      await expectLater(
        UsersApi(containerOf(tester).read(apiClientProvider)).getMe(),
        throwsA(isA<ApiException>()),
      );
      await tester.pumpAndSettle();

      for (final path in [
        AppRoutes.store,
        AppRoutes.creator,
        AppRoutes.settings,
        AppRoutes.role,
        AppRoutes.consent,
        AppRoutes.accountDeletion,
      ]) {
        routerOf(tester).go(path);
        await tester.pumpAndSettle();
        expect(currentPath(tester), AppRoutes.accountSuspended, reason: path);
      }
    });

    testWidgets(
      'signs out from the suspension screen and lets another account in',
      (tester) async {
        final fakeHttp = FakeHttpClient();
        final auth = FakeAuthRepository(
          session: FakeAuthRepository.signedInSession,
        );
        await pumpCoraApp(
          tester,
          auth: auth,
          me: FakeMeRepository(role: UserRole.store),
          overrides: [httpClientProvider.overrideWithValue(fakeHttp)],
        );
        fakeHttp
          ..statusCode = 403
          ..body = accountSuspendedBody;
        await expectLater(
          UsersApi(containerOf(tester).read(apiClientProvider)).getMe(),
          throwsA(isA<ApiException>()),
        );
        await tester.pumpAndSettle();
        expect(currentPath(tester), AppRoutes.accountSuspended);

        await tester.tap(find.text(AccountSuspendedPage.signOutLabel));
        await tester.pumpAndSettle();

        expect(auth.signOutCalls, 1);
        expect(currentPath(tester), AppRoutes.login);
        expect(find.byType(LoginPage), findsOneWidget);

        // 정지는 계정에 붙은 것이라 다른 계정으로 들어오면 안내 화면에 갇히지 않는다.
        fakeHttp.statusCode = 200;
        auth.setSession(
          const AuthSession(userId: 'user-2', accessToken: 'token-2'),
        );
        await tester.pumpAndSettle();
        expect(currentPath(tester), isNot(AppRoutes.accountSuspended));
        expect(currentPath(tester), isNot(AppRoutes.login));
      },
    );

    // 정지된 상태로 안내 화면까지 간 앱을 만든다.
    Future<FakeHttpClient> pumpSuspended(
      WidgetTester tester, {
      FakeMeRepository? me,
      FakeMailLauncher? mail,
    }) async {
      final fakeHttp = FakeHttpClient();
      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
        me: me ?? FakeMeRepository(role: UserRole.store),
        overrides: [
          httpClientProvider.overrideWithValue(fakeHttp),
          appConfigProvider.overrideWithValue(helpConfig()),
          mailLauncherProvider.overrideWithValue(mail ?? FakeMailLauncher()),
        ],
      );
      fakeHttp
        ..statusCode = 403
        ..body = accountSuspendedBody;
      await expectLater(
        UsersApi(containerOf(tester).read(apiClientProvider)).getMe(),
        throwsA(isA<ApiException>()),
      );
      await tester.pumpAndSettle();
      expect(currentPath(tester), AppRoutes.accountSuspended);
      return fakeHttp;
    }

    testWidgets('opens the mail composer from the suspension screen', (
      tester,
    ) async {
      final mail = FakeMailLauncher();
      await pumpSuspended(tester, mail: mail);

      await tester.tap(find.text(HelpTexts.inquire));
      await tester.pumpAndSettle();

      expect(mail.composed.single.to, testOperatorEmail);
      expect(mail.composed.single.subject, HelpTexts.inquirySubject);
      expect(currentPath(tester), AppRoutes.accountSuspended);
    });

    testWidgets(
      'stays on the suspension screen and says so when it is still suspended',
      (tester) async {
        final me = FakeMeRepository(role: UserRole.store);
        await pumpSuspended(tester, me: me);
        // 확인 요청도 같은 403을 받는다: 앱의 요청 감시가 정지 표시를 다시 켠다.
        me
          ..failFetch = true
          ..onFetch = containerOf(
            tester,
          ).read(accountSuspendedProvider.notifier).markSuspended;

        await tester.tap(find.text(AccountSuspendedPage.recheckLabel));
        await tester.pumpAndSettle();

        expect(currentPath(tester), AppRoutes.accountSuspended);
        expect(find.text(AccountSuspendedPage.stillSuspended), findsOneWidget);
      },
    );

    testWidgets(
      'says the server could not be reached, not that it is still suspended, when the check fails to connect',
      (tester) async {
        final me = FakeMeRepository(role: UserRole.store);
        await pumpSuspended(tester, me: me);
        me.failFetch = true;

        await tester.tap(find.text(AccountSuspendedPage.recheckLabel));
        await tester.pumpAndSettle();

        expect(currentPath(tester), AppRoutes.accountSuspended);
        expect(find.text(AccountSuspendedPage.unreachable), findsOneWidget);
        expect(find.text(AccountSuspendedPage.stillSuspended), findsNothing);
      },
    );

    testWidgets('leaves the suspension screen when the suspension is lifted', (
      tester,
    ) async {
      final me = FakeMeRepository(role: UserRole.store);
      final fakeHttp = await pumpSuspended(tester, me: me);
      fakeHttp.statusCode = 200;

      await tester.tap(find.text(AccountSuspendedPage.recheckLabel));
      await tester.pumpAndSettle();

      expect(currentPath(tester), isNot(AppRoutes.accountSuspended));
      expect(find.byType(AccountSuspendedPage), findsNothing);
    });

    testWidgets(
      'never opens the suspension screen for a user who is not suspended',
      (tester) async {
        await pumpCoraApp(
          tester,
          auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
          me: FakeMeRepository(role: UserRole.store),
        );

        routerOf(tester).go(AppRoutes.accountSuspended);
        await tester.pumpAndSettle();

        expect(currentPath(tester), isNot(AppRoutes.accountSuspended));
      },
    );
  });

  group('consent', () {
    testWidgets(
      'sends a user who has not consented to /consent before role selection',
      (tester) async {
        await pumpCoraApp(
          tester,
          auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
          me: FakeMeRepository(
            consentRequired: true,
            consentReason: domain.ConsentReason.versionChanged,
          ),
        );

        expect(currentPath(tester), AppRoutes.consent);
        expect(find.byType(RoleSelectPage), findsNothing);

        // 다른 곳으로 가려 해도 동의 화면에 머문다.
        for (final path in [
          AppRoutes.role,
          AppRoutes.creator,
          AppRoutes.store,
        ]) {
          routerOf(tester).go(path);
          await tester.pumpAndSettle();
          expect(currentPath(tester), AppRoutes.consent, reason: path);
        }
      },
    );

    testWidgets(
      'sends a running app to /consent when the API answers 403 CONSENT_REQUIRED',
      (tester) async {
        final fakeHttp = FakeHttpClient();
        final me = FakeMeRepository(role: UserRole.store);
        await pumpCoraApp(
          tester,
          auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
          me: me,
          overrides: [httpClientProvider.overrideWithValue(fakeHttp)],
        );
        expect(currentPath(tester), isNot(AppRoutes.consent));

        // 켜 둔 사이 약관 버전이 올라가 서버가 기능 요청을 막는다.
        me
          ..consentRequired = true
          ..consentReason = domain.ConsentReason.versionChanged;
        fakeHttp
          ..statusCode = 403
          ..body = consentRequiredBody;
        await expectLater(
          UsersApi(containerOf(tester).read(apiClientProvider)).getMe(),
          throwsA(isA<ApiException>().having((e) => e.code, 'code', 403)),
        );
        await tester.pumpAndSettle();

        expect(currentPath(tester), AppRoutes.consent);
      },
    );

    testWidgets(
      'sends a running app to /consent when it comes back after a long time away',
      (tester) async {
        final clock = FakeClock();
        final me = FakeMeRepository(role: UserRole.store);
        await pumpCoraApp(
          tester,
          auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
          me: me,
          overrides: [clockProvider.overrideWithValue(clock)],
        );
        final screen = currentPath(tester);
        expect(screen, isNot(AppRoutes.consent));
        expect(me.fetchCalls, 1);

        // 잠깐 나갔다 오면 다시 읽지 않는다.
        me.consentRequired = true;
        clock.advance(meStaleAfter - const Duration(seconds: 1));
        await _backgroundAndBack(tester);
        expect(me.fetchCalls, 1);
        expect(currentPath(tester), screen);

        // 오래 나갔다 오면 다시 읽고, 그 사이 약관이 바뀌었으면 동의 화면이다.
        clock.advance(const Duration(seconds: 1));
        await _backgroundAndBack(tester);

        expect(me.fetchCalls, 2);
        expect(currentPath(tester), AppRoutes.consent);
      },
    );

    testWidgets(
      'lets a user who has not consented open only the withdrawal screen besides /consent',
      (tester) async {
        await pumpCoraApp(
          tester,
          auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
          me: FakeMeRepository(
            consentRequired: true,
            consentReason: domain.ConsentReason.versionChanged,
          ),
        );
        expect(currentPath(tester), AppRoutes.consent);

        // 동의 화면의 `회원 탈퇴`가 여는 길: 동의 화면 위에 탈퇴 확인이 올라온다.
        unawaited(routerOf(tester).push(AppRoutes.accountDeletion));
        await tester.pumpAndSettle();
        expect(topPath(tester), AppRoutes.accountDeletion);
        expect(find.byType(AccountDeletionPage), findsOneWidget);

        // 탈퇴 확인을 열었다고 다른 길이 열리지는 않는다.
        for (final path in [
          AppRoutes.settings,
          AppRoutes.settingsPhone,
          AppRoutes.help,
          AppRoutes.role,
          AppRoutes.browse,
          AppRoutes.store,
          AppRoutes.creator,
          // 탈퇴 경로를 앞에 둔 다른 주소(접두사로 우회하려는 경우)도 막힌다.
          '${AppRoutes.accountDeletion}/other',
        ]) {
          routerOf(tester).go(path);
          await tester.pumpAndSettle();
          expect(currentPath(tester), AppRoutes.consent, reason: path);
        }
      },
    );

    testWidgets(
      'lets a user who has not consented but has a role open the withdrawal screen',
      (tester) async {
        await pumpCoraApp(
          tester,
          auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
          me: FakeMeRepository(
            role: UserRole.creator,
            consentRequired: true,
            consentReason: domain.ConsentReason.versionChanged,
          ),
        );
        expect(currentPath(tester), AppRoutes.consent);

        routerOf(tester).go(AppRoutes.accountDeletion);
        await tester.pumpAndSettle();
        expect(currentPath(tester), AppRoutes.accountDeletion);

        routerOf(tester).go(AppRoutes.settings);
        await tester.pumpAndSettle();
        expect(currentPath(tester), AppRoutes.consent);
      },
    );

    testWidgets('does not keep /consent open once consent is done', (
      tester,
    ) async {
      await pumpCoraApp(
        tester,
        auth: FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      );

      routerOf(tester).go(AppRoutes.consent);
      await tester.pumpAndSettle();

      expect(currentPath(tester), AppRoutes.role);
    });
  });
}
