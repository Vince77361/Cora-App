import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/negotiation/domain/negotiation_repository.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/proposals/domain/offer_version.dart';
import 'package:cora/features/proposals/domain/proposal.dart';
import 'package:cora/features/proposals/domain/proposal_repository.dart';
import 'package:cora/features/proposals/presentation/pages/proposals_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../proposals/fake_proposal_repository.dart';
import 'fake_negotiation_repository.dart';

/// F3를 [party]의 길에 올린다. 줄이 여는 곳은 위치만 적는 빈 화면이고 그 위치를 기록한다.
Future<List<String>> _pump(
  WidgetTester tester, {
  required ProposalParty party,
  FakeNegotiationRepository? negotiation,
  ProposalRepository? offers,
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
    opened.add(state.uri.path);
    return Scaffold(body: Text('opened ${state.uri.path}'));
  }

  final router = GoRouter(
    initialLocation: AppRoutes.creatorProposals,
    routes: [
      GoRoute(
        path: AppRoutes.creatorProposals,
        builder: (context, state) => ProposalsPage(party: party),
      ),
      GoRoute(
        path: AppRoutes.creatorProposalPattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.collaborationAgreementPattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.collaborationContractPattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.creatorCollaborationPattern,
        builder: (context, state) => stub(state),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        currentUserIdProvider.overrideWithValue('user-1'),
        negotiationRepositoryProvider.overrideWithValue(
          negotiation ?? FakeNegotiationRepository(),
        ),
        proposalRepositoryProvider.overrideWithValue(
          offers ?? FakeProposalRepository(),
        ),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: theme ?? coraLightTheme,
      ),
    ),
  );
  await tester.pumpAndSettle();
  return opened;
}

FakeNegotiationRepository _inbox() => FakeNegotiationRepository()
  ..inbox = [
    brandContractRow(collaborationId: 'c-turn', name: '모아 스튜디오'),
    brandContractRow(
      collaborationId: 'c-counter',
      name: '하루 한 잔',
      version: 2,
      counter: true,
    ),
    brandContractRow(
      collaborationId: 'c-wait',
      name: '오롯 베이커리',
      group: ProposalGroup.waiting,
      format: ContentFormat.cardNews,
      pieces: 2,
    ),
    brandContractRow(
      collaborationId: 'c-agreed',
      name: '단정 서점',
      group: ProposalGroup.ended,
      version: 3,
      endKind: ProposalEndKind.agreed,
    ),
    brandContractRow(
      collaborationId: 'c-mine-budget',
      name: '나무 공방',
      group: ProposalGroup.ended,
      endKind: ProposalEndKind.ended,
      myDropReason: DropReason.budget,
    ),
    brandContractRow(
      collaborationId: 'c-theirs',
      name: '봄날 꽃집',
      group: ProposalGroup.ended,
      endKind: ProposalEndKind.ended,
    ),
  ];

void main() {
  setUpAll(loadAppFonts);

  testWidgets('a creator sees store offers and brand contracts in one inbox', (
    tester,
  ) async {
    final offers = FakeProposalRepository(
      active: [
        proposalRow(offerId: 'o1', name: '하루 한 컵'),
        proposalRow(
          offerId: 'o2',
          name: '민의 옷장 기록',
          group: ProposalGroup.waiting,
          counter: false,
          version: 1,
          daysLeft: 2,
        ),
      ],
      ended: [
        proposalRow(
          offerId: 'oe',
          name: '서윤의 작은 취향',
          group: ProposalGroup.ended,
          endKind: ProposalEndKind.expired,
        ),
      ],
    );
    final opened = await _pump(
      tester,
      party: ProposalParty.creator,
      negotiation: _inbox(),
      offers: offers,
    );

    // 오퍼 둘 + 브랜드 셋, 종료는 오퍼 하나 + 브랜드 셋.
    expect(find.text('진행 중 5'), findsOneWidget);
    expect(find.text('종료 4'), findsOneWidget);
    expect(find.text('하루 한 컵'), findsOneWidget);
    expect(find.text('모아 스튜디오'), findsOneWidget);
    // 가게 오퍼의 기한 꼬리는 그대로고 브랜드 줄에는 없다(오퍼 하나에만 있다).
    expect(find.textContaining('안에 답이 와요'), findsOneWidget);

    await tester.tap(find.text('하루 한 컵'));
    await tester.pumpAndSettle();
    expect(opened.last, AppRoutes.creatorProposal('o1'));
    _router(tester).pop();
    await tester.pumpAndSettle();

    await tester.tap(find.text('모아 스튜디오'));
    await tester.pumpAndSettle();
    expect(opened.last, AppRoutes.collaborationAgreement('c-turn'));
  });

  testWidgets('a creator whose inbox call fails sees the failed state', (
    tester,
  ) async {
    final negotiation = _inbox()..failInbox = true;
    await _pump(tester, party: ProposalParty.creator, negotiation: negotiation);

    expect(find.text('제안함을 불러오지 못했어요.'), findsOneWidget);
  });
}

GoRouter _router(WidgetTester tester) => GoRouter.of(
  tester.element(find.byType(ProposalsPage, skipOffstage: false)),
);
