import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/time/clock.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/domain/production_repository.dart';
import 'package:cora/features/production/presentation/draft_arrival.dart';
import 'package:cora/features/production/presentation/pages/draft_review_page.dart';
import 'package:cora/features/production/presentation/viewmodels/draft_review_view_model.dart';
import 'package:cora/features/production/presentation/widgets/draft_playback.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/fake_clock.dart';
import '../../support/pump_cora_app.dart';
import 'draft_fixtures.dart';
import 'fake_playback.dart';
import 'fake_production_repository.dart';

/// 14 화면 시험의 공통 준비: 가짜 저장소·재생기·시계와 라우터.
class ReviewRig {
  ReviewRig() {
    clock.current = DateTime.utc(2026, 11, 23, 0);
  }

  final repo = FakeProductionRepository();
  final playback = PlaybackLog();
  final clock = FakeClock();
  String? location;
}

Future<ReviewRig> pumpReview(
  WidgetTester tester, {
  ReviewRig? rig,
  String path = '/collaborations/$draftCollabId/drafts',
  CollaborationRole role = CollaborationRole.creator,
  bool largeText = false,
  ThemeData? theme,
  Object? extra,
  bool settle = true,
}) async {
  if (largeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final r = rig ?? ReviewRig();
  r.repo.viewerIsBrand = role == CollaborationRole.commissioner;
  final router = GoRouter(
    initialLocation: path,
    initialExtra: extra,
    routes: [
      GoRoute(
        path: '/collaborations/:id/drafts/upload',
        builder: (context, state) => const Scaffold(body: Text('upload-page')),
      ),
      GoRoute(
        path: '/collaborations/:id/drafts',
        builder: (context, state) => DraftReviewPage(
          collaborationId: state.pathParameters['id']!,
          arrival: state.extra is DraftArrival
              ? state.extra! as DraftArrival
              : null,
        ),
      ),
      GoRoute(
        path: '/collaborations/:id/drafts/:draftId',
        builder: (context, state) {
          r.location = state.uri.path;
          return DraftReviewPage(
            collaborationId: state.pathParameters['id']!,
            draftId: state.pathParameters['draftId']!,
          );
        },
      ),
      GoRoute(
        path: '/drafts/:draftId',
        builder: (context, state) =>
            DraftReviewPage(draftId: state.pathParameters['draftId']!),
      ),
      GoRoute(
        path: '/collaborations/:id/progress',
        builder: (context, state) =>
            const Scaffold(body: Text('progress-page')),
      ),
      GoRoute(
        path: '/creator/collaborations/:id/submit',
        builder: (context, state) => const Scaffold(body: Text('submit-page')),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        productionRepositoryProvider.overrideWithValue(r.repo),
        draftPlaybackFactoryProvider.overrideWithValue(r.playback.create),
        clockProvider.overrideWithValue(r.clock),
        draftViewerRoleProvider.overrideWithValue(role),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  if (settle) await tester.pumpAndSettle();
  return r;
}
