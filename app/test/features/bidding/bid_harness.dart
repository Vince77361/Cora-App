import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/time/clock.dart';
import 'package:cora/features/bidding/domain/bid_repository.dart';
import 'package:cora/features/bidding/presentation/pages/bid_budget_page.dart';
import 'package:cora/features/bidding/presentation/pages/bid_deck_page.dart';
import 'package:cora/features/bidding/presentation/pages/bid_results_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/fake_clock.dart';
import '../../support/pump_cora_app.dart';
import 'fake_bid_repository.dart';

/// 입찰 화면 둘(B4·예산)만 올린 라우터로 띄운다. 그 밖의 경로는 위치 글자만 보이는 빈 화면이고, 연 경로를
/// 돌려준다.
Future<List<String>> pumpBids(
  WidgetTester tester,
  FakeBidRepository repo, {
  String initial = AppRoutes.storeBids,
  ThemeData? theme,
  bool smallPhoneLargeText = false,
}) async {
  if (smallPhoneLargeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final opened = <String>[];
  Widget stub(GoRouterState state) {
    opened.add(state.uri.toString());
    return Scaffold(body: Text('opened ${state.uri}'));
  }

  final router = GoRouter(
    initialLocation: initial,
    routes: [
      GoRoute(
        path: AppRoutes.storeProposals,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.storeBids,
        builder: (context, state) => BidDeckPage(
          first: state.uri.queryParameters[AppRoutes.bidFirstParam],
        ),
      ),
      GoRoute(
        path: AppRoutes.storeBidBudget,
        builder: (context, state) => const BidBudgetPage(),
      ),
      GoRoute(
        path: AppRoutes.storeBidResults,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: '/store/coming-soon/:title',
        builder: (context, state) => stub(state),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [bidRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  return opened;
}

/// B7 지금 시각(한국 시간 12월 1일 정오).
final bidResultsNow = DateTime.utc(2026, 12, 1, 3);

/// 입찰 결과(B7)만 진짜로 올린 라우터로 띄운다. B4·결제·협업 진행·제안함은 위치 글자만 보이는 빈 화면이고,
/// 연 경로를 [BidResultsHarness.opened]에 모은다. [initial]이 결과가 아니면 거기서 시작한다(위에 결과를
/// 밀어 넣는 테스트용).
Future<BidResultsHarness> pumpBidResults(
  WidgetTester tester,
  FakeBidRepository repo, {
  String initial = AppRoutes.storeBidResults,
  ThemeData? theme,
  bool smallPhoneLargeText = false,
}) async {
  if (smallPhoneLargeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final opened = <String>[];
  Widget stub(GoRouterState state) {
    opened.add(state.uri.toString());
    return Scaffold(body: Text('opened ${state.uri}'));
  }

  final router = GoRouter(
    initialLocation: initial,
    routes: [
      for (final path in [
        AppRoutes.storeProposals,
        AppRoutes.storeBids,
        AppRoutes.storePayPattern,
        AppRoutes.storeCollaborationPattern,
      ])
        GoRoute(path: path, builder: (context, state) => stub(state)),
      GoRoute(
        path: AppRoutes.storeBidResults,
        builder: (context, state) => const BidResultsPage(),
      ),
    ],
  );
  addTearDown(router.dispose);
  final clock = FakeClock()..current = bidResultsNow;
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        bidRepositoryProvider.overrideWithValue(repo),
        clockProvider.overrideWithValue(clock),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  return BidResultsHarness(router, opened);
}

class BidResultsHarness {
  BidResultsHarness(this.router, this.opened);

  final GoRouter router;
  final List<String> opened;
}
