import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/bidding/domain/bid_repository.dart';
import 'package:cora/features/bidding/presentation/pages/bid_budget_page.dart';
import 'package:cora/features/bidding/presentation/pages/bid_deck_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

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
