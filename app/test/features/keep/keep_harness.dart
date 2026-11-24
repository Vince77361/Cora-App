import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/time/clock.dart';
import 'package:cora/features/chat/domain/chat_repository.dart';
import 'package:cora/features/chat/domain/realtime_connection.dart';
import 'package:cora/features/chat/presentation/pages/chat_thread_page.dart';
import 'package:cora/features/discovery/domain/discovery_repository.dart';
import 'package:cora/features/keep/domain/keep_repository.dart';
import 'package:cora/features/keep/presentation/pages/keep_list_page.dart';
import 'package:cora/features/keep/presentation/proposal_launcher.dart';
import 'package:cora/features/keep/presentation/viewmodels/keep_list_view_model.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:cora/features/store_browse/domain/store_browse_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/fake_clock.dart';
import '../../support/pump_cora_app.dart';
import '../chat/chat_fixtures.dart';
import '../discovery/fake_discovery_repository.dart';
import '../store_browse/fake_store_browse_repository.dart';
import 'fake_keep_repository.dart';

class KeepEnv {
  KeepEnv({
    required this.router,
    required this.repo,
    required this.launcher,
    required this.chat,
    required this.discovery,
    required this.browse,
  });

  final GoRouter router;
  final FakeKeepRepository repo;
  final FakeProposalLauncher launcher;
  final FakeChatRepository chat;
  final FakeDiscoveryRepository discovery;
  final FakeStoreBrowseRepository browse;

  String get path =>
      router.routerDelegate.currentConfiguration.last.matchedLocation;
}

/// 보관함을 `/` 위에 쌓아 띄운다. 대화방은 실제 화면이고(입력란에 들어간 글을 본다), 계약은 자리 화면이다.
Future<KeepEnv> pumpKeep(
  WidgetTester tester, {
  FakeKeepRepository? repo,
  UserRole role = UserRole.creator,

  /// 내 정보를 아직 읽는 중이라 역할을 모른다.
  bool roleLoading = false,
  FakeProposalLauncher? launcher,
  FakeChatRepository? chat,
  ThemeData? theme,
  bool smallPhoneLargeText = false,
  bool settle = true,
}) async {
  if (smallPhoneLargeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final fakeRepo = repo ?? FakeKeepRepository();
  final fakeLauncher = launcher ?? FakeProposalLauncher();
  final fakeChat =
      chat ??
      FakeChatRepository(
        details: {
          for (final id in ['conv-1', 'conv-2', 'conv-3'])
            id: roomDetail(id: id),
        },
        messages: {
          for (final id in ['conv-1', 'conv-2', 'conv-3'])
            id: [message(seq: 1, text: '지난 협업 고마웠어요')],
        },
      );
  final fakeDiscovery = FakeDiscoveryRepository();
  final fakeBrowse = FakeStoreBrowseRepository();
  final router = GoRouter(
    initialLocation: '/',
    routes: [
      GoRoute(
        path: '/',
        builder: (context, state) => const Scaffold(body: Text('home')),
      ),
      GoRoute(
        path: AppRoutes.keep,
        builder: (context, state) => const KeepListPage(),
      ),
      GoRoute(
        path: AppRoutes.chatPattern,
        builder: (context, state) => ChatThreadPage(
          conversationId: state.pathParameters['id']!,
          prefill: state.extra is String ? state.extra! as String : null,
        ),
      ),
      GoRoute(
        path: AppRoutes.collaborationContractPattern,
        builder: (context, state) =>
            Scaffold(body: Text('contract ${state.pathParameters['id']}')),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        keepRepositoryProvider.overrideWithValue(fakeRepo),
        keepViewerRoleProvider.overrideWithValue(roleLoading ? null : role),
        proposalLauncherProvider.overrideWithValue(fakeLauncher),
        chatRepositoryProvider.overrideWithValue(fakeChat),
        realtimeConnectionProvider.overrideWithValue(FakeRealtimeConnection()),
        discoveryRepositoryProvider.overrideWithValue(fakeDiscovery),
        storeBrowseRepositoryProvider.overrideWithValue(fakeBrowse),
        clockProvider.overrideWithValue(FakeClock()),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  router.push(AppRoutes.keep);
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
  }
  return KeepEnv(
    router: router,
    repo: fakeRepo,
    launcher: fakeLauncher,
    chat: fakeChat,
    discovery: fakeDiscovery,
    browse: fakeBrowse,
  );
}
