import 'dart:async';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/cora_state_view.dart';
import 'package:cora/features/discovery/domain/discovery_repository.dart';
import 'package:cora/features/interests/domain/interest_card.dart';
import 'package:cora/features/interests/domain/interests_repository.dart';
import 'package:cora/features/negotiation/domain/negotiation_repository.dart';
import 'package:cora/features/interests/presentation/pages/interests_page.dart';
import 'package:cora/features/interests/presentation/viewmodels/interests_view_model.dart'
    show InterestTab;
import 'package:cora/features/received_proposals/domain/received_proposals_repository.dart';
import 'package:cora/features/received_proposals/presentation/pages/received_proposal_page.dart'
    show ReceivedProposalResult;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../discovery/fake_discovery_repository.dart';
import '../negotiation/fake_negotiation_repository.dart';
import '../received_proposals/fake_received_proposals_repository.dart';
import 'fake_interests_repository.dart';

/// 03을 크리에이터의 `/creator/interests`에 올린다. 03이 여는 경로는 위치 글자만 보이는 빈 화면이고 위치를
/// 기록한다. 발견 `/creator`는 시트를 닫고 돌아가는 곳이다.
Future<({List<String> opened, FakeInterestsRepository repo})> _pump(
  WidgetTester tester,
  FakeInterestsRepository repo, {
  FakeDiscoveryRepository? discovery,
  FakeReceivedProposalsRepository? received,
  String? query,
  ThemeData? theme,
  bool underHome = true,
}) async {
  // 카드 세 장과 아래 상자가 한 화면에 다 들어오게 세로로 긴 화면을 쓴다(스크롤은 따로 시험하지 않는다).
  tester.view.physicalSize = const Size(1170, 3600);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final opened = <String>[];
  Widget stub(GoRouterState state) {
    opened.add(state.uri.toString());
    return Scaffold(body: Text('opened ${state.uri}'));
  }

  const path = AppRoutes.creatorInterests;
  final router = GoRouter(
    initialLocation: underHome
        ? AppRoutes.creator
        : '$path${query == null ? '' : '?$query'}',
    routes: [
      GoRoute(
        path: AppRoutes.creator,
        builder: (context, state) => Scaffold(
          body: Center(
            child: TextButton(
              onPressed: () =>
                  context.push('$path${query == null ? '' : '?$query'}'),
              child: const Text('go interests'),
            ),
          ),
        ),
      ),
      GoRoute(
        path: path,
        builder: (context, state) => InterestsPage(
          initialTab: InterestTab.fromQuery(state.uri.queryParameters['tab']),
          matchId: state.uri.queryParameters['match'],
        ),
      ),
      // 10: 서로 관심이 닿았다고 03에 돌려주고 닫는다.
      GoRoute(
        path: AppRoutes.creatorReceivedProposalPattern,
        builder: (context, state) => Scaffold(
          body: TextButton(
            onPressed: () => context.pop(
              const ReceivedProposalResult(matchCollaborationId: 'collab-k1'),
            ),
            child: const Text('finish match'),
          ),
        ),
      ),
      GoRoute(
        path: '/collaborations/:id/terms',
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.collaborationAgreementPattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: '/creator/campaigns/:id',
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
      overrides: [
        interestsRepositoryProvider.overrideWithValue(repo),
        negotiationRepositoryProvider.overrideWithValue(
          FakeNegotiationRepository(),
        ),
        if (received != null)
          receivedProposalsRepositoryProvider.overrideWithValue(received),
        discoveryRepositoryProvider.overrideWithValue(
          discovery ?? FakeDiscoveryRepository(),
        ),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  if (underHome) {
    await tester.tap(find.text('go interests'));
    await tester.pumpAndSettle();
  }
  return (opened: opened, repo: repo);
}

Finder _picked() => find.bySemanticsLabel('비교에 선택됨');
Finder _notPicked() => find.bySemanticsLabel('비교에 고르기');

void main() {
  setUpAll(loadAppFonts);

  testWidgets('creator tabs are 저장 and 보낸 관심', (tester) async {
    await _pump(
      tester,
      FakeInterestsRepository(
        cards: [
          campaignCard('k1', name: '모아 스튜디오', state: InterestState.mutual),
          campaignCard('k2', name: '느린 시계', state: InterestState.held),
        ],
      ),
    );

    expect(find.text('저장 1'), findsOneWidget);
    expect(find.text('보낸 관심 1'), findsOneWidget);
    expect(find.textContaining('보낸 제안'), findsNothing);
    expect(find.text('느린 시계'), findsOneWidget);
    expect(find.text('모아 스튜디오'), findsNothing);

    await tester.tap(find.text('보낸 관심 1'));
    await tester.pumpAndSettle();
    expect(find.text('모아 스튜디오'), findsOneWidget);
    expect(find.text('느린 시계'), findsNothing);
  });

  testWidgets('the creator side has no comparison controls', (tester) async {
    await _pump(
      tester,
      FakeInterestsRepository(
        cards: [
          campaignCard('k1', name: '모아 스튜디오', state: InterestState.mutual),
          campaignCard('k2', name: '느린 시계', state: InterestState.held),
        ],
      ),
    );

    expect(_picked(), findsNothing);
    expect(_notPicked(), findsNothing);
    expect(find.textContaining('비교'), findsNothing);
    expect(find.text('저장은 나만 보고, 하트는 상대에게 전해져요.'), findsOneWidget);
  });

  testWidgets('the creator side opens the campaign for a sent-heart card', (
    tester,
  ) async {
    final env = await _pump(
      tester,
      FakeInterestsRepository(cards: [campaignCard('k1', name: '모아 스튜디오')]),
      query: 'tab=sent',
    );

    await tester.tap(find.text('모아 스튜디오'));
    await tester.pumpAndSettle();

    expect(env.opened, ['/creator/campaigns/k1']);
  });

  group('the match query', () {
    testWidgets('the creator side opens the same sheet', (tester) async {
      final repo = FakeInterestsRepository(
        cards: [campaignCard('k1', name: '모아 스튜디오')],
        match: matchInfo(isBrand: false),
      );
      await _pump(tester, repo, query: 'match=collab-k1');

      expect(find.text('서로를 골랐어요.'), findsOneWidget);
    });
  });

  group('opening 05 from a received proposal', () {
    Future<({List<String> opened, FakeInterestsRepository repo})> pumpTen(
      WidgetTester tester,
      FakeInterestsRepository repo,
    ) async {
      final env = await _pump(
        tester,
        repo,
        received: FakeReceivedProposalsRepository(
          proposals: [receivedProposal(brandName: '봄날 베이커리')],
        ),
      );
      await tester.tap(find.text('봄날 베이커리'));
      await tester.pumpAndSettle();
      return env;
    }

    FakeInterestsRepository creatorRepo() => FakeInterestsRepository(
      cards: [campaignCard('k1', name: '모아 스튜디오', state: InterestState.held)],
      match: matchInfo(isBrand: false),
    );

    testWidgets('does not wait for the list refresh before the sheet opens', (
      tester,
    ) async {
      final repo = creatorRepo();
      await pumpTen(tester, repo);
      // 목록을 다시 읽는 일이 끝나지 않아도 05의 내용은 바로 읽어 시트가 뜬다.
      repo.holdSaved = Completer<void>();

      await tester.tap(find.text('finish match'));
      await tester.pumpAndSettle();

      expect(repo.matchesFetched, ['collab-k1']);
      expect(find.text('서로를 골랐어요.'), findsOneWidget);
      repo.holdSaved!.complete();
      await tester.pumpAndSettle();
    });

    testWidgets('blocks the screen with the shared loading state while 05 '
        'loads', (tester) async {
      final repo = creatorRepo();
      final env = await pumpTen(tester, repo);
      repo.holdMatch = Completer<void>();

      await tester.tap(find.text('finish match'));
      await tester.pump(const Duration(milliseconds: 300));

      expect(find.byType(CoraStateView), findsOneWidget);
      expect(find.text('불러오는 중'), findsOneWidget);
      // 막힌 동안 아래 카드를 눌러도 다른 화면으로 가지 않는다.
      await tester.tap(find.text('모아 스튜디오'), warnIfMissed: false);
      await tester.pump(const Duration(milliseconds: 300));
      expect(env.opened, isEmpty);

      repo.holdMatch!.complete();
      await tester.pumpAndSettle();

      expect(find.text('서로를 골랐어요.'), findsOneWidget);
      expect(find.byType(CoraStateView), findsNothing);
    });

    testWidgets('does not open the sheet over another screen reached while '
        'it loaded', (tester) async {
      final repo = creatorRepo();
      final env = await pumpTen(tester, repo);
      repo.holdMatch = Completer<void>();

      await tester.tap(find.text('finish match'));
      await tester.pump(const Duration(milliseconds: 300));
      // 읽는 사이 다른 화면이 03 위로 올라왔다.
      GoRouter.of(
        tester.element(find.byType(InterestsPage)),
      ).push('/collaborations/x/terms');
      await tester.pumpAndSettle();
      expect(env.opened, ['/collaborations/x/terms']);

      repo.holdMatch!.complete();
      await tester.pumpAndSettle();

      expect(find.text('서로를 골랐어요.'), findsNothing);
      expect(find.text('opened /collaborations/x/terms'), findsOneWidget);
    });

    testWidgets('lifts the blocking state and says so when 05 cannot be read', (
      tester,
    ) async {
      final repo = creatorRepo()..failMatch = true;
      await pumpTen(tester, repo);

      await tester.tap(find.text('finish match'));
      await tester.pumpAndSettle();

      expect(find.byType(CoraStateView), findsNothing);
      expect(find.text('잠시 뒤 다시 시도해 주세요.'), findsOneWidget);
    });
  });
}
