import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/theme/cora_colors.dart';
import 'package:cora/core/theme/cora_theme.dart';
import 'package:cora/core/ui/cora_state_view.dart';
import 'package:cora/features/auth/domain/current_user_provider.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/collaboration/domain/collaboration_repository.dart';
import 'package:cora/features/creator_profile/domain/creator_profile.dart';
import 'package:cora/features/creator_profile/domain/creator_profile_repository.dart';
import 'package:cora/features/negotiation/domain/negotiation_repository.dart';
import 'package:cora/features/negotiation/presentation/pages/brand_progress_page.dart';
import 'package:cora/features/proposals/domain/offer_version.dart';
import 'package:cora/features/proposals/presentation/pages/proposals_page.dart';
import 'package:cora/features/view_report/domain/view_report.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../collaboration/fake_collaboration_repository.dart';
import '../creator_profile/fake_creator_profile_repository.dart';
import 'brand_collaboration_harness.dart';
import 'fake_negotiation_repository.dart';

/// 07을 `/collaborations/:id/progress`에 올린다. 07이 여는 경로는 위치 글자만 보이는 빈 화면이고 위치를 기록한다
/// (`extra`도 함께 적는다). 제안함은 실제 화면이다.
Future<List<String>> _pump(
  WidgetTester tester,
  Collaboration collaboration, {
  ThemeData? theme,
  bool smallPhoneLargeText = false,
  FakeCreatorProfileRepository? profile,
  FakeCollaborationRepository? repo,
}) async {
  if (smallPhoneLargeText) {
    useSmallPhoneWithLargeText(tester);
  } else {
    useCanvasPhone(tester);
  }
  final opened = <String>[];
  Widget stub(GoRouterState state) {
    opened.add('${state.uri}|${state.extra}');
    return Scaffold(body: Text('opened ${state.uri}'));
  }

  final router = GoRouter(
    initialLocation: AppRoutes.collaborationProgress(collaboration.id),
    routes: [
      GoRoute(
        path: AppRoutes.collaborationProgressPattern,
        builder: (context, state) =>
            BrandProgressPage(collaborationId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: AppRoutes.collaborationTermsPattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.collaborationContractPattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: '/brand/coming-soon/:title',
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: '/creator/coming-soon/:title',
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.brandProposals,
        builder: (context, state) =>
            const ProposalsPage(party: ProposalParty.brand),
      ),
      GoRoute(
        path: AppRoutes.brandCollaborations,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.collaborationGuidePattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.collaborationDraftsPattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.collaborationRetrospectivePattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: '${AppRoutes.creatorCollaborationPattern}/submit',
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: '${AppRoutes.creatorCollaborationPattern}/report',
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.brandViewReportPattern,
        builder: (context, state) => stub(state),
      ),
      GoRoute(
        path: AppRoutes.storeCollaborationPattern,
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
        // 제안함(F3)은 실제 화면이고 브랜드 계약의 줄이 없는 계정이다.
        negotiationRepositoryProvider.overrideWithValue(
          FakeNegotiationRepository(),
        ),
        collaborationRepositoryProvider.overrideWithValue(
          repo ?? FakeCollaborationRepository(active: [collaboration]),
        ),
        creatorProfileRepositoryProvider.overrideWithValue(
          profile ??
              FakeCreatorProfileRepository(
                profile: const CreatorProfile(
                  displayName: '서윤의 작은 취향',
                  regionSido: '서울특별시',
                ),
              ),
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

void main() {
  setUpAll(loadAppFonts);

  testWidgets('progress shows two of six done after one side confirms', (
    tester,
  ) async {
    await _pump(tester, brandCollab());

    expect(find.text('진행 단계'), findsOneWidget);
    expect(find.text('2 / 6 완료'), findsOneWidget);
    for (final name in [
      '서로 관심 확인',
      '조건 검토 의사 표시',
      '양쪽 조건 확정·계약',
      '기획안 검토·제작',
      '광고 표시·초안 검토',
      '게시·성과 확인',
    ]) {
      expect(find.text(name), findsOneWidget);
    }
    expect(find.text('콘텐츠 방향을 함께 잡아요.'), findsOneWidget);
    expect(find.text('서윤의 작은 취향과 모아 스튜디오'), findsOneWidget);
    expect(find.text('상대의 동의를 기다리고 있어요'), findsOneWidget);
    // 끝난 단계 둘은 번호 대신 체크, 지금 단계와 남은 단계는 번호다.
    for (final n in ['3', '4', '5', '6']) {
      expect(find.text(n), findsOneWidget);
    }
    expect(find.text('1'), findsNothing);
    expect(find.text('2'), findsNothing);
  });

  testWidgets('the progress bar fills done steps over six', (tester) async {
    await _pump(tester, brandCollab(doneCount: 3, current: 4, note: null));

    final bar = tester.widget<FractionallySizedBox>(
      find.byType(FractionallySizedBox),
    );
    expect(bar.widthFactor, closeTo(0.5, 0.0001));
    expect(find.text('3 / 6 완료'), findsOneWidget);
  });

  testWidgets('the current step note follows the progress note and hides when '
      'the next action is to respond to the terms', (tester) async {
    // 상대의 동의를 기다린다: 지금 할 일이 없을 때만 보인다.
    await _pump(tester, brandCollab());
    expect(find.text('상대의 동의를 기다리고 있어요'), findsOneWidget);

    // 내가 응답할 차례면 "상대의 동의를 기다린다"는 글이 틀리므로 숨긴다.
    await _pump(
      tester,
      brandCollab(nextAction: CollaborationNextAction.respondTerms),
    );
    expect(find.text('상대의 동의를 기다리고 있어요'), findsNothing);
    expect(find.text('받은 제안 확인하고 응답하기'), findsOneWidget);

    await _pump(
      tester,
      brandCollab(
        note: BrandProgressNote.waitingContract,
        nextAction: CollaborationNextAction.signContract,
      ),
    );
    expect(find.text('계약을 진행해 주세요'), findsOneWidget);

    await _pump(tester, brandCollab(note: null));
    expect(find.text('상대의 동의를 기다리고 있어요'), findsNothing);
    expect(find.text('계약을 진행해 주세요'), findsNothing);
  });

  testWidgets('progress shows what to do now and opens the terms or the '
      'contract', (tester) async {
    var opened = await _pump(
      tester,
      brandCollab(nextAction: CollaborationNextAction.respondTerms),
    );
    expect(find.text('지금 할 일'), findsOneWidget);

    await tester.tap(find.text('받은 제안 확인하고 응답하기'));
    await tester.pumpAndSettle();
    // 07에서 연 06이라 `extra`로 알린다(수락하면 07로 돌아온다).
    expect(
      opened.last,
      '${AppRoutes.collaborationTerms(brandCollabId)}|fromProgress',
    );

    opened = await _pump(
      tester,
      brandCollab(nextAction: CollaborationNextAction.signContract),
    );
    expect(find.text('계약서 확인하고 동의하기'), findsOneWidget);
    await tester.tap(find.text('계약서 확인하고 동의하기'));
    await tester.pumpAndSettle();
    expect(
      opened.last,
      startsWith(AppRoutes.collaborationContract(brandCollabId)),
    );
  });

  testWidgets('a creator opens the same contract route', (tester) async {
    final opened = await _pump(
      tester,
      brandCollab(
        role: CollaborationRole.creator,
        counterpart: '모아 스튜디오',
        nextAction: CollaborationNextAction.signContract,
      ),
    );

    await tester.tap(find.text('계약서 확인하고 동의하기'));
    await tester.pumpAndSettle();

    expect(
      opened.last,
      startsWith(AppRoutes.collaborationContract(brandCollabId)),
    );
  });

  testWidgets('without a next action the box is hidden', (tester) async {
    await _pump(tester, brandCollab());

    expect(find.text('지금 할 일'), findsNothing);
  });

  testWidgets('progress shows the secured amount and the budget left for a '
      'brand', (tester) async {
    await _pump(tester, brandCollab());

    expect(find.text('이번 협업 확보액'), findsOneWidget);
    expect(find.text('350,000원'), findsOneWidget);
    expect(find.text('남은 캠페인 예산'), findsOneWidget);
    expect(find.text('150,000원'), findsOneWidget);
  });

  testWidgets('progress hides the campaign budget from a creator', (
    tester,
  ) async {
    await _pump(
      tester,
      brandCollab(role: CollaborationRole.creator, counterpart: '모아 스튜디오'),
    );

    expect(find.text('이번 협업 확보액'), findsOneWidget);
    expect(find.text('350,000원'), findsOneWidget);
    expect(find.text('남은 캠페인 예산'), findsNothing);
    expect(find.text('150,000원'), findsNothing);
    // 확보액 한 칸이 가로로 길게 놓인다.
    final cell = tester.getSize(
      find
          .ancestor(
            of: find.text('이번 협업 확보액'),
            matching: find.byType(DecoratedBox),
          )
          .first,
    );
    expect(cell.width, closeTo(390 - 40, 0.5));
  });

  testWidgets('progress shows the overrun when the budget is exceeded', (
    tester,
  ) async {
    await _pump(
      tester,
      brandCollab(budget: const CampaignBudgetLeft(left: 0, over: 50000)),
    );

    expect(find.text('0원'), findsOneWidget);
    expect(find.text('예산을 50,000원 넘었어요.'), findsOneWidget);
  });

  testWidgets('without an overrun there is no overrun line', (tester) async {
    await _pump(tester, brandCollab());

    expect(find.textContaining('넘었어요'), findsNothing);
  });

  testWidgets('progress no longer shows the content box or the closing note', (
    tester,
  ) async {
    await _pump(tester, brandCollab());

    expect(find.text('함께 만들 콘텐츠'), findsNothing);
    expect(find.text('상대의 동의와 최종 계약을 확인한 뒤 제작을 시작해요.'), findsNothing);
  });

  testWidgets('tapping the secured amount opens the terms', (tester) async {
    final opened = await _pump(tester, brandCollab());

    await tester.tap(find.text('이번 협업 확보액'));
    await tester.pumpAndSettle();

    expect(
      opened.last,
      '${AppRoutes.collaborationTerms(brandCollabId)}|fromProgress',
    );
  });

  testWidgets('tapping the budget left opens the brand proposals inbox (empty '
      'here)', (tester) async {
    await _pump(tester, brandCollab());

    await tester.tap(find.text('남은 캠페인 예산'));
    await tester.pumpAndSettle();

    expect(find.byType(ProposalsPage), findsOneWidget);
    expect(find.byType(CoraStateView), findsOneWidget);
    expect(find.text('제안함'), findsOneWidget);
    expect(find.text('아직 받은 제안이 없어요'), findsOneWidget);
  });

  testWidgets('a brand sees the brand pill and the brand nav, a creator the '
      'creator ones', (tester) async {
    await _pump(tester, brandCollab());
    expect(find.text('브랜드 관점'), findsOneWidget);
    expect(find.text('협업'), findsOneWidget);

    await _pump(
      tester,
      brandCollab(role: CollaborationRole.creator, counterpart: '모아 스튜디오'),
    );
    expect(find.text('크리에이터 관점'), findsOneWidget);
    expect(find.text('브랜드 관점'), findsNothing);
  });

  testWidgets('the creator name pair reads my own name for a creator', (
    tester,
  ) async {
    await _pump(
      tester,
      brandCollab(role: CollaborationRole.creator, counterpart: '모아 스튜디오'),
    );

    expect(find.text('서윤의 작은 취향과 모아 스튜디오'), findsOneWidget);
  });

  testWidgets('the pair falls back to me when my profile cannot be read', (
    tester,
  ) async {
    await _pump(
      tester,
      brandCollab(role: CollaborationRole.creator, counterpart: '모아 스튜디오'),
      profile: FakeCreatorProfileRepository(profile: null)..failFetch = true,
    );

    expect(find.text('나와 모아 스튜디오'), findsOneWidget);
  });

  testWidgets('a collaboration outside the progress table shows no steps', (
    tester,
  ) async {
    await _pump(tester, brandCollab(withProgress: false));

    expect(find.text('진행 단계'), findsNothing);
    expect(find.text('이번 협업 확보액'), findsOneWidget);
  });

  testWidgets('a store offer id is sent to its own screen instead', (
    tester,
  ) async {
    final storeOffer = collaboration(
      id: 'store-offer-1',
      role: CollaborationRole.creator,
    );
    final opened = await _pump(tester, storeOffer);

    expect(opened.last, startsWith('/creator/collaborations/store-offer-1'));
  });

  testWidgets('a load failure shows the shared failure state and retries', (
    tester,
  ) async {
    final repo = FakeCollaborationRepository(active: [brandCollab()])
      ..failFetch = true;
    await _pump(tester, brandCollab(), repo: repo);

    expect(find.byType(CoraStateView), findsOneWidget);
    expect(find.text('협업을 불러오지 못했어요.'), findsOneWidget);

    repo.failFetch = false;
    await tester.tap(find.text('다시 시도'));
    await tester.pumpAndSettle();

    expect(find.text('2 / 6 완료'), findsOneWidget);
  });

  testWidgets('the dark theme uses the dark canvas colors', (tester) async {
    await _pump(tester, brandCollab(), theme: coraDarkTheme);

    final colors = CoraColors.dark;
    expect(colors.progressRing, const Color(0xFFC6FF3D));
    final ring = tester.widgetList<Container>(find.byType(Container)).where((
      c,
    ) {
      final d = c.decoration;
      return d is BoxDecoration &&
          d.shape == BoxShape.circle &&
          d.border != null;
    });
    expect(ring, hasLength(1));
    expect(
      ((ring.single.decoration! as BoxDecoration).border! as Border).top.color,
      colors.progressRing,
    );
    final cell = tester.widget<DecoratedBox>(
      find
          .ancestor(
            of: find.text('이번 협업 확보액'),
            matching: find.byType(DecoratedBox),
          )
          .first,
    );
    expect((cell.decoration as BoxDecoration).color, const Color(0xFF1C1E22));
  });

  testWidgets('the photo is 52 inside a 2px ring, 56 across', (tester) async {
    await _pump(tester, brandCollab());

    final ring = tester.widgetList<Container>(find.byType(Container)).where((
      c,
    ) {
      final d = c.decoration;
      return d is BoxDecoration &&
          d.shape == BoxShape.circle &&
          d.border != null;
    });
    final size = tester.getSize(find.byWidget(ring.single));
    expect(size, const Size(56, 56));
  });

  testWidgets('a pushed progress screen has a back button, a standalone one '
      'does not', (tester) async {
    await _pump(tester, brandCollab());
    expect(find.bySemanticsLabel('뒤로'), findsNothing);

    useCanvasPhone(tester);
    final router = GoRouter(
      initialLocation: '/start',
      routes: [
        GoRoute(
          path: '/start',
          builder: (context, state) => Scaffold(
            body: TextButton(
              onPressed: () =>
                  context.push(AppRoutes.collaborationProgress(brandCollabId)),
              child: const Text('open progress'),
            ),
          ),
        ),
        GoRoute(
          path: AppRoutes.collaborationProgressPattern,
          builder: (context, state) =>
              BrandProgressPage(collaborationId: state.pathParameters['id']!),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        key: UniqueKey(),
        overrides: [
          currentUserIdProvider.overrideWithValue('user-1'),
          collaborationRepositoryProvider.overrideWithValue(
            FakeCollaborationRepository(active: [brandCollab()]),
          ),
          creatorProfileRepositoryProvider.overrideWithValue(
            FakeCreatorProfileRepository(),
          ),
        ],
        child: MaterialApp.router(routerConfig: router, theme: coraLightTheme),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('open progress'));
    await tester.pumpAndSettle();

    expect(find.bySemanticsLabel('뒤로'), findsOneWidget);
    await tester.tap(find.bySemanticsLabel('뒤로'));
    await tester.pumpAndSettle();
    expect(find.text('open progress'), findsOneWidget);
  });

  testWidgets('tapping the current collaboration tab goes to its root', (
    tester,
  ) async {
    final opened = await _pump(tester, brandCollab());

    await tester.tap(find.text('협업'));
    await tester.pumpAndSettle();

    expect(opened.last, startsWith(AppRoutes.brandCollaborations));
  });

  testWidgets('the light ring is the progress green', (tester) async {
    await _pump(tester, brandCollab());

    final ring = tester.widgetList<Container>(find.byType(Container)).where((
      c,
    ) {
      final d = c.decoration;
      return d is BoxDecoration &&
          d.shape == BoxShape.circle &&
          d.border != null;
    });
    expect(
      ((ring.single.decoration! as BoxDecoration).border! as Border).top.color,
      const Color(0xFF5C7A00),
    );
  });

  testWidgets('does not overflow at 1.3x text scale', (tester) async {
    await _pump(
      tester,
      brandCollab(
        nextAction: CollaborationNextAction.respondTerms,
        budget: const CampaignBudgetLeft(left: 0, over: 1250000),
      ),
      smallPhoneLargeText: true,
    );

    expect(tester.takeException(), isNull);
    expect(find.text('받은 제안 확인하고 응답하기'), findsOneWidget);
  });

  group('after the contract', () {
    Collaboration at(
      CollaborationStage stage, {
      CollaborationRole role = CollaborationRole.creator,
      ViewReportStatus? report,
    }) {
      final (done, current) = switch (stage) {
        CollaborationStage.contracted || CollaborationStage.guided => (3, 4),
        CollaborationStage.reviewing => (4, 5),
        CollaborationStage.approved || CollaborationStage.published => (5, 6),
        _ => (6, null),
      };
      return brandCollab(
        role: role,
        counterpart: role == CollaborationRole.creator
            ? '모아 스튜디오'
            : '서윤의 작은 취향',
        stage: stage,
        doneCount: done,
        current: current,
        note: null,
        viewReportStatus: report,
      );
    }

    testWidgets('the box shows the action for the stage and role and opens '
        'its screen', (tester) async {
      final cases = <(CollaborationStage, CollaborationRole, String, String)>[
        (
          CollaborationStage.contracted,
          CollaborationRole.creator,
          '기획 방향 정하기',
          AppRoutes.collaborationGuide(brandCollabId),
        ),
        (
          CollaborationStage.contracted,
          CollaborationRole.commissioner,
          '기획 가이드 보기',
          AppRoutes.collaborationGuide(brandCollabId),
        ),
        (
          CollaborationStage.guided,
          CollaborationRole.creator,
          '초안 올리기',
          AppRoutes.collaborationDrafts(brandCollabId),
        ),
        (
          CollaborationStage.guided,
          CollaborationRole.commissioner,
          '기획 가이드 보기',
          AppRoutes.collaborationGuide(brandCollabId),
        ),
        (
          CollaborationStage.reviewing,
          CollaborationRole.creator,
          '초안 검토하기',
          AppRoutes.collaborationDrafts(brandCollabId),
        ),
        (
          CollaborationStage.reviewing,
          CollaborationRole.commissioner,
          '초안 검토하기',
          AppRoutes.collaborationDrafts(brandCollabId),
        ),
        (
          CollaborationStage.approved,
          CollaborationRole.creator,
          '게시 링크 제출하기',
          AppRoutes.creatorCollaborationSubmit(brandCollabId),
        ),
        (
          CollaborationStage.approved,
          CollaborationRole.commissioner,
          '게시 승인한 판본 보기',
          AppRoutes.collaborationDrafts(brandCollabId),
        ),
      ];
      for (final (stage, role, label, route) in cases) {
        final opened = await _pump(tester, at(stage, role: role));
        expect(find.text('지금 할 일'), findsOneWidget, reason: label);
        await tester.tap(find.text(label));
        await tester.pumpAndSettle();
        expect(opened.last, startsWith(route), reason: label);
      }
    });

    testWidgets('a published contract with a view bonus and a calculation '
        'opens the view evidence', (tester) async {
      var opened = await _pump(
        tester,
        at(CollaborationStage.published, report: ViewReportStatus.unconfirmed),
      );
      await tester.tap(find.text('조회 자료 확인하기'));
      await tester.pumpAndSettle();
      expect(
        opened.last,
        startsWith(AppRoutes.creatorViewReport(brandCollabId)),
      );

      opened = await _pump(
        tester,
        at(
          CollaborationStage.published,
          role: CollaborationRole.commissioner,
          report: ViewReportStatus.disputed,
        ),
      );
      await tester.tap(find.text('조회 자료 확인하기'));
      await tester.pumpAndSettle();
      expect(opened.last, startsWith(AppRoutes.brandViewReport(brandCollabId)));
    });

    testWidgets('the box is hidden when it is nobody\'s turn', (tester) async {
      // 성과 추가가 꺼져 있다.
      await _pump(tester, at(CollaborationStage.published));
      expect(find.text('지금 할 일'), findsNothing);
      // 켜져 있어도 계산이 아직 없다.
      await _pump(
        tester,
        at(CollaborationStage.published, report: ViewReportStatus.counting),
      );
      expect(find.text('지금 할 일'), findsNothing);
      // 정산이 끝나도 서버가 내가 회고를 쓸 수 있다고 알리기 전에는 숨긴다.
      await _pump(tester, at(CollaborationStage.settled));
      expect(find.text('지금 할 일'), findsNothing);
    });

    testWidgets('a settled contract offers to leave a retrospective and opens '
        '15', (tester) async {
      for (final role in CollaborationRole.values) {
        final opened = await _pump(
          tester,
          brandCollab(
            role: role,
            stage: CollaborationStage.settled,
            doneCount: 6,
            current: null,
            note: null,
            canWriteRetrospective: true,
          ),
        );
        expect(find.text('지금 할 일'), findsOneWidget);
        expect(find.text('회고 남기기'), findsOneWidget);
        expect(find.text('회고 고치기'), findsNothing);

        await tester.tap(find.text('회고 남기기'));
        await tester.pumpAndSettle();
        expect(
          opened.last,
          startsWith(AppRoutes.collaborationRetrospective(brandCollabId)),
        );
      }
    });

    testWidgets('a settled contract with my retrospective says to edit it', (
      tester,
    ) async {
      await _pump(
        tester,
        brandCollab(
          stage: CollaborationStage.settled,
          doneCount: 6,
          current: null,
          note: null,
          canWriteRetrospective: true,
          hasMyRetrospective: true,
        ),
      );

      expect(find.text('회고 고치기'), findsOneWidget);
      expect(find.text('회고 남기기'), findsNothing);
    });

    testWidgets('the server\'s next action wins before the contract', (
      tester,
    ) async {
      await _pump(
        tester,
        brandCollab(nextAction: CollaborationNextAction.signContract),
      );

      expect(find.text('계약서 확인하고 동의하기'), findsOneWidget);
    });

    testWidgets('progress steps 4 to 6 open the guide, drafts and link '
        'submission', (tester) async {
      var opened = await _pump(tester, at(CollaborationStage.contracted));
      await tester.tap(find.text('기획안 검토·제작'));
      await tester.pumpAndSettle();
      expect(
        opened.last,
        startsWith(AppRoutes.collaborationGuide(brandCollabId)),
      );

      opened = await _pump(tester, at(CollaborationStage.reviewing));
      await tester.tap(find.text('광고 표시·초안 검토'));
      await tester.pumpAndSettle();
      expect(
        opened.last,
        startsWith(AppRoutes.collaborationDrafts(brandCollabId)),
      );

      opened = await _pump(tester, at(CollaborationStage.approved));
      await tester.tap(find.text('게시·성과 확인'));
      await tester.pumpAndSettle();
      expect(
        opened.last,
        startsWith(AppRoutes.creatorCollaborationSubmit(brandCollabId)),
      );
    });

    testWidgets('steps that have no screen yet do nothing', (tester) async {
      // 계약 전에는 4단계 줄도 열리지 않는다.
      var opened = await _pump(tester, brandCollab());
      final before = opened.length;
      await tester.tap(find.text('기획안 검토·제작'));
      await tester.pumpAndSettle();
      expect(opened.length, before);

      // 기획 가이드를 보내기 전에는 5단계 줄이 열리지 않는다.
      opened = await _pump(tester, at(CollaborationStage.contracted));
      final count = opened.length;
      await tester.tap(find.text('광고 표시·초안 검토'));
      await tester.pumpAndSettle();
      expect(opened.length, count);

      // 6단계 줄은 크리에이터가 승인 뒤에만 연다. 브랜드는 열 곳이 없다.
      opened = await _pump(
        tester,
        at(CollaborationStage.approved, role: CollaborationRole.commissioner),
      );
      final brandCount = opened.length;
      await tester.tap(find.text('게시·성과 확인'));
      await tester.pumpAndSettle();
      expect(opened.length, brandCount);
    });

    testWidgets('shows the contract link once the contract is concluded', (
      tester,
    ) async {
      var opened = await _pump(tester, at(CollaborationStage.guided));
      expect(find.text('계약서 보기'), findsOneWidget);
      await tester.tap(find.text('계약서 보기'));
      await tester.pumpAndSettle();
      expect(
        opened.last,
        startsWith(AppRoutes.collaborationContract(brandCollabId)),
      );

      await _pump(tester, brandCollab());
      expect(find.text('계약서 보기'), findsNothing);
    });

    testWidgets('step 6 shows the view evidence row and opens F4 when the '
        'view bonus is on', (tester) async {
      var opened = await _pump(
        tester,
        at(CollaborationStage.published, report: ViewReportStatus.unconfirmed),
      );

      expect(find.text('조회 자료와 보상 계산 확인'), findsOneWidget);
      expect(find.text('미확인'), findsOneWidget);
      // 6단계 줄 아래에 놓인다.
      expect(
        tester.getTopLeft(find.text('조회 자료와 보상 계산 확인')).dy,
        greaterThan(tester.getTopLeft(find.text('게시·성과 확인')).dy),
      );
      await tester.tap(find.text('조회 자료와 보상 계산 확인'));
      await tester.pumpAndSettle();
      expect(
        opened.last,
        startsWith(AppRoutes.creatorViewReport(brandCollabId)),
      );

      opened = await _pump(
        tester,
        at(
          CollaborationStage.published,
          role: CollaborationRole.commissioner,
          report: ViewReportStatus.counting,
        ),
      );
      expect(find.text('집계 중'), findsOneWidget);
      await tester.tap(find.text('조회 자료와 보상 계산 확인'));
      await tester.pumpAndSettle();
      expect(opened.last, startsWith(AppRoutes.brandViewReport(brandCollabId)));
    });

    testWidgets('does not overflow at 1.3x text scale after the contract', (
      tester,
    ) async {
      await _pump(
        tester,
        at(CollaborationStage.published, report: ViewReportStatus.unconfirmed),
        smallPhoneLargeText: true,
      );

      expect(tester.takeException(), isNull);
      expect(find.text('조회 자료 확인하기'), findsOneWidget);
      expect(find.text('계약서 보기'), findsOneWidget);
    });

    testWidgets('step 6 has no view evidence row when the view bonus is off', (
      tester,
    ) async {
      await _pump(tester, at(CollaborationStage.published));

      expect(find.text('조회 자료와 보상 계산 확인'), findsNothing);
    });
  });
}
