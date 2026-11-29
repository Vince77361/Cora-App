import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/cora_bottom_nav.dart';
import 'package:cora/core/ui/cora_state_view.dart';
import 'package:cora/features/interests/domain/creator_interests_repository.dart';
import 'package:cora/features/interests/presentation/pages/interests_page.dart';
import 'package:cora/features/interests/presentation/viewmodels/interests_view_model.dart'
    show InterestTab;
import 'package:cora/features/proposals/domain/proposal.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../proposals/fake_proposal_repository.dart' show proposalRow;
import 'fake_creator_interests_repository.dart';

/// 03을 크리에이터의 `/creator/interests`에 올린다. 03이 여는 경로는 위치 글자만 보이는 빈 화면이고 위치를
/// 기록한다. 아래에 발견 `/creator`를 깔아 두어 03이 밀려 들어온 화면이 되게 한다.
Future<List<String>> _pump(
  WidgetTester tester,
  FakeCreatorInterestsRepository repo, {
  String? query,
  ThemeData? theme,
}) async {
  tester.view.physicalSize = const Size(1170, 2532);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final opened = <String>[];
  Widget stub(GoRouterState state) {
    opened.add(state.uri.toString());
    return Scaffold(body: Text('opened ${state.uri}'));
  }

  const path = AppRoutes.creatorInterests;
  final location = '$path${query == null ? '' : '?$query'}';
  final router = GoRouter(
    initialLocation: AppRoutes.creator,
    routes: [
      GoRoute(
        path: AppRoutes.creator,
        builder: (context, state) => Scaffold(
          body: Center(
            child: TextButton(
              onPressed: () => context.push(location),
              child: const Text('go interests'),
            ),
          ),
        ),
      ),
      GoRoute(
        path: path,
        builder: (context, state) => InterestsPage(
          initialTab: InterestTab.fromQuery(state.uri.queryParameters['tab']),
        ),
      ),
      GoRoute(
        path: '/creator/stores/:id',
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.creatorProposalPattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: '/creator/coming-soon/:title',
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.profile,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.creatorOffers,
        builder: (context, state) => stub(state),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [creatorInterestsRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text('go interests'));
  await tester.pumpAndSettle();
  return opened;
}

FakeCreatorInterestsRepository _filled() => FakeCreatorInterestsRepository(
  applied: [appliedStore('s1', name: '봄날 베이커리')],
  proposals: [
    proposalRow(offerId: 'p1', name: '하루 한 컵'),
    proposalRow(
      offerId: 'p2',
      name: '느린 국수',
      group: ProposalGroup.waiting,
      counter: false,
      version: 1,
      daysLeft: 2,
    ),
  ],
);

void main() {
  setUpAll(loadAppFonts);

  testWidgets('creator interests keeps the three canvas tabs', (tester) async {
    await _pump(tester, _filled());

    expect(find.text('저장 0'), findsOneWidget);
    expect(find.text('보낸 관심 1'), findsOneWidget);
    expect(find.text('보낸 제안 2'), findsOneWidget);
    expect(find.text('저장함'), findsOneWidget);
    expect(find.text('저장은 나만 보고, 하트는 상대에게 전해져요.'), findsOneWidget);
    expect(find.textContaining('비교'), findsNothing);
  });

  testWidgets('the saved tab is always empty for a creator', (tester) async {
    await _pump(tester, _filled(), query: 'tab=saved');

    expect(find.byType(CoraStateView), findsOneWidget);
    expect(find.text('아직 저장한 가게가 없어요.'), findsOneWidget);
    expect(find.text('가게 카드는 지원하거나 넘길 수 있어요.'), findsOneWidget);
    expect(find.text('봄날 베이커리'), findsNothing);
    expect(find.text('하루 한 컵'), findsNothing);
  });

  testWidgets('each empty tab shows its own sentence and keeps the tabs', (
    tester,
  ) async {
    await _pump(tester, FakeCreatorInterestsRepository());

    expect(find.text('저장 0'), findsOneWidget);
    expect(find.text('아직 저장한 가게가 없어요.'), findsOneWidget);
    // 둘러보기로 가는 버튼은 사장님의 저장함에만 있다.
    expect(find.text('전체 둘러보기'), findsNothing);

    await tester.tap(find.text('보낸 관심 0'));
    await tester.pumpAndSettle();
    expect(find.text('아직 지원한 가게가 없어요.'), findsOneWidget);
    expect(find.text('마음에 드는 가게에 지원해 보세요.'), findsOneWidget);

    await tester.tap(find.text('보낸 제안 0'));
    await tester.pumpAndSettle();
    expect(find.text('아직 보낸 제안이 없어요.'), findsOneWidget);
    expect(find.text('내 방식으로 가게에 제안해 보세요.'), findsOneWidget);
  });

  testWidgets('the tab query opens that tab', (tester) async {
    await _pump(tester, _filled(), query: 'tab=sent');
    expect(find.text('봄날 베이커리'), findsOneWidget);
    expect(find.text('하루 한 컵'), findsNothing);
  });

  testWidgets('the proposals query opens the sent proposals tab', (
    tester,
  ) async {
    await _pump(tester, _filled(), query: 'tab=proposals');
    expect(find.text('하루 한 컵'), findsOneWidget);
    expect(find.text('느린 국수'), findsOneWidget);
    expect(find.text('봄날 베이커리'), findsNothing);
    // 내 차례 줄은 `응답하기`, 상대를 기다리는 줄은 `대기`다(제안함 F3과 같은 글자).
    expect(find.text('응답하기'), findsOneWidget);
    expect(find.text('대기'), findsOneWidget);
  });

  testWidgets('an applied store row opens the store detail', (tester) async {
    final opened = await _pump(tester, _filled());

    await tester.tap(find.text('보낸 관심 1'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('봄날 베이커리'));
    await tester.pumpAndSettle();

    expect(opened, ['/creator/stores/s1']);
  });

  testWidgets('a sent proposal row opens the creator proposal detail', (
    tester,
  ) async {
    final opened = await _pump(tester, _filled());

    await tester.tap(find.text('보낸 제안 2'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('하루 한 컵'));
    await tester.pumpAndSettle();

    expect(opened, ['/creator/proposals/p1']);
  });

  testWidgets('returning from a row reloads the lists', (tester) async {
    final repo = _filled();
    await _pump(tester, repo, query: 'tab=sent');
    final before = repo.fetchCalls;

    await tester.tap(find.text('봄날 베이커리'));
    await tester.pumpAndSettle();
    // 가게 상세에서 다른 가게에 지원했을 수 있다.
    repo.applied = [...repo.applied, appliedStore('s2', name: '작은 화분')];
    GoRouter.of(tester.element(find.textContaining('opened'))).pop();
    await tester.pumpAndSettle();

    expect(repo.fetchCalls, greaterThan(before));
    expect(find.text('보낸 관심 2'), findsOneWidget);
    expect(find.text('작은 화분'), findsOneWidget);
  });

  testWidgets('shows a retry state when the interests port fails', (
    tester,
  ) async {
    final repo = _filled()..failFetch = true;
    await _pump(tester, repo, query: 'tab=sent');

    expect(find.text('관심 목록을 불러오지 못했어요'), findsOneWidget);
    expect(find.text('보낸 관심 1'), findsNothing);

    repo.failFetch = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();

    expect(find.text('관심 목록을 불러오지 못했어요'), findsNothing);
    expect(find.text('보낸 관심 1'), findsOneWidget);
    expect(find.text('봄날 베이커리'), findsOneWidget);
  });

  testWidgets('the menu marks the interests tab', (tester) async {
    await _pump(tester, _filled());

    final nav = tester.widget<CoraBottomNav>(find.byType(CoraBottomNav));
    expect(nav.currentIndex, CoraCreatorNavItems.likes);
  });

  testWidgets('the dark theme paints the selected tab with the quiet surface', (
    tester,
  ) async {
    await _pump(tester, _filled(), theme: coraDarkTheme);

    BoxDecoration tabBox(String label) =>
        tester
                .widget<DecoratedBox>(
                  find
                      .ancestor(
                        of: find.text(label),
                        matching: find.byType(DecoratedBox),
                      )
                      .first,
                )
                .decoration
            as BoxDecoration;

    expect(tabBox('저장 0').color, CoraColors.dark.quietSelected);
    expect(CoraColors.dark.quietSelected, const Color(0xFF2A2D33));
    expect(tabBox('보낸 관심 1').color, CoraColors.dark.surface);
    expect(tabBox('보낸 제안 2').color, CoraColors.dark.surface);
  });

  testWidgets('the tabs have screen reader names', (tester) async {
    final semantics = tester.ensureSemantics();
    await _pump(tester, _filled(), query: 'tab=sent');

    expect(find.bySemanticsLabel('후보 분류'), findsOneWidget);
    for (final label in ['저장 0', '보낸 관심 1', '보낸 제안 2']) {
      expect(find.bySemanticsLabel(label), findsOneWidget, reason: label);
    }
    expect(
      tester.getSemantics(find.bySemanticsLabel('보낸 관심 1')),
      matchesSemantics(
        label: '보낸 관심 1',
        isButton: true,
        isSelected: true,
        hasSelectedState: true,
        hasTapAction: true,
      ),
    );
    semantics.dispose();
  });
}
