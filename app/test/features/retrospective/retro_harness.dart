import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/time/clock.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/collaboration/domain/collaboration_repository.dart';
import 'package:cora/features/keep/presentation/proposal_launcher.dart';
import 'package:cora/features/retrospective/domain/retrospective_repository.dart';
import 'package:cora/features/retrospective/presentation/pages/retrospective_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/fake_clock.dart';
import '../../support/pump_cora_app.dart';
import '../collaboration/fake_collaboration_repository.dart';
import '../keep/fake_keep_repository.dart';
import 'fake_retrospective_repository.dart';

const retroCollabId = 'c0ffee11-aaaa-bbbb-cccc-000000000015';

/// 정산이 끝난 협업. 기본은 크리에이터가 가게 `모아 스튜디오`와 한 가게 협업이다.
Collaboration settledCollaboration({
  CollaborationRole role = CollaborationRole.creator,
  CollaborationKind kind = CollaborationKind.storeOffer,
  String name = '모아 스튜디오',
  String? photoUrl,
  bool hasMine = false,
}) => collaboration(
  id: retroCollabId,
  kind: kind,
  role: role,
  stage: CollaborationStage.settled,
  storeName: name,
  counterpartPhotoUrl: photoUrl,
  canWriteRetrospective: true,
  hasMyRetrospective: hasMine,
);

class RetroEnv {
  RetroEnv(this.router, this.repo, this.launcher);

  final GoRouter router;
  final FakeRetrospectiveRepository repo;
  final FakeProposalLauncher launcher;

  String get path =>
      router.routerDelegate.currentConfiguration.last.matchedLocation;
}

/// 회고 화면을 `/` 위에 쌓아 띄운다. 닫으면 `/`로 돌아오고, 보관함 이동은 `/keep` 자리 화면으로 보인다.
Future<RetroEnv> pumpRetro(
  WidgetTester tester, {
  Collaboration? collab,
  FakeRetrospectiveRepository? repo,
  FakeProposalLauncher? launcher,
  ThemeData? theme,
  bool smallPhoneLargeText = false,
  bool settle = true,
}) async {
  if (smallPhoneLargeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final fakeRepo = repo ?? FakeRetrospectiveRepository();
  final fakeLauncher = launcher ?? FakeProposalLauncher();
  final router = GoRouter(
    initialLocation: '/',
    routes: [
      GoRoute(
        path: '/',
        builder: (context, state) => const Scaffold(body: Text('home')),
      ),
      GoRoute(
        path: AppRoutes.collaborationRetrospectivePattern,
        builder: (context, state) =>
            RetrospectivePage(collaborationId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: AppRoutes.keep,
        builder: (context, state) => const Scaffold(body: Text('keep list')),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        retrospectiveRepositoryProvider.overrideWithValue(fakeRepo),
        collaborationRepositoryProvider.overrideWithValue(
          FakeCollaborationRepository(done: [collab ?? settledCollaboration()]),
        ),
        proposalLauncherProvider.overrideWithValue(fakeLauncher),
        clockProvider.overrideWithValue(FakeClock()),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  router.push(AppRoutes.collaborationRetrospective(retroCollabId));
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
  }
  return RetroEnv(router, fakeRepo, fakeLauncher);
}
