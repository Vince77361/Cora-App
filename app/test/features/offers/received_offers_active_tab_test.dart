import 'dart:async';

import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/ui/cora_list_row.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_clock.dart';
import '../../support/load_app_fonts.dart';
import '../collaboration/collaboration_harness.dart';
import '../collaboration/fake_collaboration_repository.dart';
import '../store_browse/creator_app_harness.dart';
import 'fake_received_offers_repository.dart';
import 'received_offers_tabs.dart';

Future<void> _openActiveTab(
  WidgetTester tester,
  FakeCollaborationRepository collaborations,
) async {
  await pumpCollaboration(
    tester,
    repo: collaborations,
    clock: FakeClock(),
    open: false,
  );
  await tester.tap(find.text('협업'));
  await tester.pumpAndSettle();
  await tapActiveTab(tester);
}

void main() {
  setUpAll(loadAppFonts);

  testWidgets('lists active collaborations on the in-progress tab', (
    tester,
  ) async {
    final collaborations = FakeCollaborationRepository(
      active: [
        collaboration(
          id: 'a1111111-0000-0000-0000-000000000001',
          storeName: '하루 한 컵',
          stage: CollaborationStage.awaitingPayment,
          now: StepKey.paid,
        ),
        collaboration(),
        collaboration(
          id: 'b2222222-0000-0000-0000-000000000002',
          storeName: '달빛 베이커리',
          stage: CollaborationStage.counting,
          now: StepKey.settle,
          earnedSoFar: 0,
          currentViews: 0,
          countingEndsAt: DateTime.utc(2026, 11, 18, 12),
        ),
      ],
    );
    await _openActiveTab(tester, collaborations);

    expect(find.text('하루 한 컵'), findsOneWidget);
    expect(find.text('결제를 기다리고 있어요'), findsOneWidget);
    expect(find.text('한그릇 라멘'), findsOneWidget);
    expect(find.text('방문하고 촬영해 주세요 · 11월 23일까지'), findsOneWidget);
    expect(find.text('달빛 베이커리'), findsOneWidget);
    expect(find.text('집계 중 · 7일 남음 · 조회수 0회'), findsOneWidget);
  });

  testWidgets(
    'in-progress tab hides brand contract collaborations from the server',
    (tester) async {
      // 서버는 통합 2 전까지 브랜드 협업을 계속 내려 준다. 앱은 읽는 쪽에서 가게 오퍼 줄만 남긴다.
      final collaborations = FakeCollaborationRepository(
        active: [
          collaboration(),
          collaboration(
            kind: CollaborationKind.other,
            id: 'b0b0b0b0-0000-0000-0000-000000000009',
            storeName: '느린결',
            stage: CollaborationStage.other,
          ),
        ],
      );
      await _openActiveTab(tester, collaborations);

      expect(find.byType(CoraListRow), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('방문하고 촬영해 주세요 · 11월 23일까지'), findsOneWidget);
      expect(find.text('느린결'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'in-progress tab shows the empty message when only brand collaborations '
    'arrive',
    (tester) async {
      final collaborations = FakeCollaborationRepository(
        active: [
          collaboration(
            kind: CollaborationKind.other,
            id: 'b0b0b0b0-0000-0000-0000-000000000009',
            storeName: '느린결',
            stage: CollaborationStage.other,
          ),
        ],
      );
      await _openActiveTab(tester, collaborations);

      expect(find.text('느린결'), findsNothing);
      expect(find.text('아직 진행 중인 협업이 없어요.'), findsOneWidget);
    },
  );

  testWidgets(
    'a brand collaboration id opened on A7 shows the error state, not a '
    'redirect',
    (tester) async {
      const id = 'b0b0b0b0-0000-0000-0000-000000000009';
      await pumpCollaboration(
        tester,
        repo: FakeCollaborationRepository(
          active: [
            collaboration(
              kind: CollaborationKind.other,
              id: id,
              storeName: '느린결',
              stage: CollaborationStage.other,
            ),
          ],
        ),
        id: id,
      );

      expect(topPath(tester), AppRoutes.creatorCollaboration(id));
      expect(find.text('협업을 불러오지 못했어요.'), findsOneWidget);
      expect(find.text('느린결 협업'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('opens the collaboration screen from a row', (tester) async {
    final collaborations = FakeCollaborationRepository(
      active: [collaboration()],
    );
    await _openActiveTab(tester, collaborations);

    await tester.tap(find.text('한그릇 라멘'));
    await tester.pumpAndSettle();

    expect(
      topPath(tester),
      AppRoutes.creatorCollaboration('c0ffee11-aaaa-bbbb-cccc-000000000001'),
    );
    expect(find.text('한그릇 라멘 협업'), findsOneWidget);
  });

  testWidgets('shows the empty message when nothing is in progress', (
    tester,
  ) async {
    await _openActiveTab(tester, FakeCollaborationRepository());

    expect(find.text('아직 진행 중인 협업이 없어요.'), findsOneWidget);
  });

  testWidgets('shows the collaboration after accepting an offer', (
    tester,
  ) async {
    final collaborations = FakeCollaborationRepository();
    final offers = FakeReceivedOffersRepository(
      newOffers: [receivedOffer(id: 'o1')],
    );
    await pumpCreatorApp(
      tester,
      offers: offers,
      collaborations: collaborations,
    );
    await tester.tap(find.text('협업'));
    await tester.pumpAndSettle();

    // 수락하면 서버가 협업을 만든다.
    collaborations.active = [
      collaboration(
        stage: CollaborationStage.awaitingPayment,
        now: StepKey.paid,
      ),
    ];
    await tester.tap(find.text('수락하기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('확인'));
    await tester.pumpAndSettle();

    expect(find.text('결제를 기다리고 있어요'), findsOneWidget);
  });

  testWidgets(
    'lists a settled collaboration that still needs a payout account on the '
    'in-progress tab',
    (tester) async {
      final collaborations = FakeCollaborationRepository(
        active: [collaboration()],
        done: [
          collaboration(
            id: 'd1111111-0000-0000-0000-000000000001',
            storeName: '달빛 베이커리',
            stage: CollaborationStage.settled,
            now: StepKey.settle,
            payoutStatus: PayoutStatus.needsAccount,
          ),
          collaboration(
            id: 'd2222222-0000-0000-0000-000000000002',
            storeName: '봄날 카페',
            stage: CollaborationStage.cancelled,
          ),
        ],
      );
      await _openActiveTab(tester, collaborations);

      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('달빛 베이커리'), findsOneWidget);
      expect(find.text('정산이 끝났어요'), findsOneWidget);
      // 정산이 아닌 끝난 협업은 진행 중에 올리지 않는다.
      expect(find.text('봄날 카페'), findsNothing);

      await tester.tap(find.text('달빛 베이커리'));
      await tester.pumpAndSettle();
      expect(find.text('지급받을 계좌 등록하기'), findsOneWidget);
    },
  );

  testWidgets('drops a settled collaboration once the payout is done', (
    tester,
  ) async {
    final collaborations = FakeCollaborationRepository(
      done: [
        for (final (i, status) in [
          PayoutStatus.pending,
          PayoutStatus.failed,
          PayoutStatus.done,
          PayoutStatus.none,
        ].indexed)
          collaboration(
            id: 'e000000$i-0000-0000-0000-000000000001',
            storeName: '가게 $i',
            stage: CollaborationStage.settled,
            now: StepKey.settle,
            payoutStatus: status,
          ),
      ],
    );
    await _openActiveTab(tester, collaborations);

    expect(find.text('가게 0'), findsOneWidget);
    expect(find.text('가게 1'), findsOneWidget);
    expect(find.text('가게 2'), findsNothing);
    expect(find.text('가게 3'), findsNothing);
  });

  group('summary box', () {
    testWidgets('counts only active collaborations as in progress', (
      tester,
    ) async {
      final collaborations = FakeCollaborationRepository(
        active: [
          collaboration(),
          collaboration(
            kind: CollaborationKind.other,
            id: 'b0b0b0b0-0000-0000-0000-000000000009',
            storeName: '느린결',
            stage: CollaborationStage.other,
          ),
        ],
        done: [
          collaboration(
            id: 'd1111111-0000-0000-0000-000000000001',
            storeName: '달빛 베이커리',
            stage: CollaborationStage.settled,
            now: StepKey.settle,
            payoutStatus: PayoutStatus.needsAccount,
          ),
        ],
      );
      await _openActiveTab(tester, collaborations);

      // 지급 대기 줄은 탭에 보이지만 일이 끝난 협업이라 진행 중 수에 없다(설계 F12).
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('달빛 베이커리'), findsOneWidget);
      expect(find.bySemanticsLabel('진행 중 1'), findsOneWidget);
    });

    testWidgets(
      'sums views over active and done collaborations and skips missing views',
      (tester) async {
        final collaborations = FakeCollaborationRepository(
          active: [
            collaboration(
              stage: CollaborationStage.counting,
              now: StepKey.settle,
              currentViews: 1000,
              countingEndsAt: DateTime.utc(2026, 11, 18, 12),
            ),
            collaboration(
              id: 'a1111111-0000-0000-0000-000000000001',
              storeName: '하루 한 컵',
            ),
            // 브랜드 협업은 탭에 없으니 합에도 없다.
            collaboration(
              kind: CollaborationKind.other,
              id: 'b0b0b0b0-0000-0000-0000-000000000009',
              storeName: '느린결',
              stage: CollaborationStage.other,
              currentViews: 5000,
            ),
          ],
          done: [
            collaboration(
              id: 'd1111111-0000-0000-0000-000000000001',
              storeName: '달빛 베이커리',
              stage: CollaborationStage.settled,
              now: StepKey.settle,
              payoutStatus: PayoutStatus.done,
              currentViews: 234,
            ),
            collaboration(
              id: 'd2222222-0000-0000-0000-000000000002',
              storeName: '봄날 카페',
              stage: CollaborationStage.cancelled,
            ),
          ],
        );
        await _openActiveTab(tester, collaborations);

        expect(find.bySemanticsLabel('올린 게시물 조회수 1,234'), findsOneWidget);
        expect(find.text('1,234'), findsOneWidget);
        expect(find.bySemanticsLabel('진행 중 2'), findsOneWidget);
      },
    );

    testWidgets('shows a dash for views when the done list fails', (
      tester,
    ) async {
      final collaborations = FakeCollaborationRepository(
        active: [
          collaboration(
            stage: CollaborationStage.counting,
            now: StepKey.settle,
            currentViews: 1000,
            countingEndsAt: DateTime.utc(2026, 11, 18, 12),
          ),
        ],
        done: [
          collaboration(
            id: 'd1111111-0000-0000-0000-000000000001',
            storeName: '달빛 베이커리',
            stage: CollaborationStage.settled,
            now: StepKey.settle,
            payoutStatus: PayoutStatus.done,
            currentViews: 234,
          ),
        ],
      )..failFetchDone = true;
      await _openActiveTab(tester, collaborations);

      // 진행 중 줄과 수는 그대로 보이고, 끝난 협업을 모르는 조회수 합만 `–`다(설계 4).
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.bySemanticsLabel('진행 중 1'), findsOneWidget);
      expect(find.bySemanticsLabel('올린 게시물 조회수 –'), findsOneWidget);
    });

    testWidgets('shows dashes while collaborations load and when they fail', (
      tester,
    ) async {
      final collaborations = FakeCollaborationRepository(
        active: [collaboration(currentViews: 1200)],
      );
      await pumpCreatorApp(tester, collaborations: collaborations);
      // 읽는 동안 기다리게 하고, 다 읽으면 실패하게 한다.
      final gate = collaborations.activeGate = Completer<void>();
      collaborations.failFetch = true;
      await tester.tap(find.text('협업'));
      await tester.pumpAndSettle();

      expect(find.bySemanticsLabel('받은 오퍼 0'), findsOneWidget);
      expect(find.bySemanticsLabel('진행 중 –'), findsOneWidget);
      expect(find.bySemanticsLabel('올린 게시물 조회수 –'), findsOneWidget);

      gate.complete();
      await tester.pumpAndSettle();
      await tapActiveTab(tester);
      expect(find.text('진행 중인 협업을 불러오지 못했어요.'), findsOneWidget);
      expect(find.bySemanticsLabel('진행 중 –'), findsOneWidget);
      expect(find.bySemanticsLabel('올린 게시물 조회수 –'), findsOneWidget);
    });
  });
}
