import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/retrospective/domain/retrospective_repository.dart';
import 'package:cora/features/retrospective/presentation/pages/retrospective_page.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../collaboration/collaboration_harness.dart';
import '../collaboration/fake_collaboration_repository.dart';
import '../collaboration/store_collaboration_harness.dart';
import '../store_browse/creator_app_harness.dart' show topPath;
import 'fake_retrospective_repository.dart';

const _creatorId = 'c0ffee11-aaaa-bbbb-cccc-000000000001';

List<CollaborationStep> _done() => [
  for (final key in StepKey.values)
    CollaborationStep(key: key, state: StepState.done),
];

Collaboration _settled({
  String id = _creatorId,
  CollaborationRole role = CollaborationRole.creator,
  bool canWrite = true,
  bool hasMine = false,
}) => collaboration(
  id: id,
  role: role,
  stage: CollaborationStage.settled,
  steps: _done(),
  submittedUrl: 'https://www.instagram.com/reel/abc',
  settlement: const CollaborationSettlement(
    finalViews: 4320,
    payoutAmount: 43200,
    refundAmount: 56800,
  ),
  canWriteRetrospective: canWrite,
  hasMyRetrospective: hasMine,
);

void main() {
  setUpAll(loadAppFonts);

  group('A7, the creator collaboration', () {
    testWidgets('settled collaborations offer to leave a retrospective', (
      tester,
    ) async {
      final retro = FakeRetrospectiveRepository();
      await pumpCollaboration(
        tester,
        repo: FakeCollaborationRepository(done: [_settled()]),
        overrides: [retrospectiveRepositoryProvider.overrideWithValue(retro)],
      );

      expect(find.text('회고 남기기'), findsOneWidget);
      expect(find.text('회고 고치기'), findsNothing);

      await tester.tap(find.text('회고 남기기'));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.collaborationRetrospective(_creatorId));
      expect(find.byType(RetrospectivePage), findsOneWidget);
      expect(find.text('상대에게 보이지 않는 회고'), findsOneWidget);
    });

    testWidgets('says 회고 고치기 once a retrospective was left', (tester) async {
      await pumpCollaboration(
        tester,
        repo: FakeCollaborationRepository(done: [_settled(hasMine: true)]),
        overrides: [
          retrospectiveRepositoryProvider.overrideWithValue(
            FakeRetrospectiveRepository(),
          ),
        ],
      );

      expect(find.text('회고 고치기'), findsOneWidget);
      expect(find.text('회고 남기기'), findsNothing);
    });

    testWidgets('has no retrospective button before settlement or when the '
        'server says no', (tester) async {
      await pumpCollaboration(
        tester,
        repo: FakeCollaborationRepository(
          active: [
            collaboration(
              stage: CollaborationStage.counting,
              now: StepKey.settle,
              submittedUrl: 'https://www.instagram.com/reel/abc',
              canWriteRetrospective: false,
            ),
          ],
        ),
      );
      expect(find.text('회고 남기기'), findsNothing);

      await pumpCollaboration(
        tester,
        repo: FakeCollaborationRepository(done: [_settled(canWrite: false)]),
      );
      expect(find.text('회고 남기기'), findsNothing);
      expect(find.text('회고 고치기'), findsNothing);
    });
  });

  group('the store owner collaboration', () {
    const storeId = storeCollaborationId;

    Collaboration owned({bool hasMine = false, bool canWrite = true}) =>
        collaboration(
          id: storeId,
          storeName: '하루 한 컵',
          role: CollaborationRole.commissioner,
          stage: CollaborationStage.settled,
          steps: _done(),
          submittedUrl: 'https://www.instagram.com/reel/abc',
          settlement: const CollaborationSettlement(
            finalViews: 4320,
            payoutAmount: 43200,
            refundAmount: 56800,
          ),
          canWriteRetrospective: canWrite,
          hasMyRetrospective: hasMine,
        );

    testWidgets('settled collaborations offer to leave a retrospective', (
      tester,
    ) async {
      await pumpStoreCollaboration(
        tester,
        repo: FakeCollaborationRepository(done: [owned()]),
        overrides: [
          retrospectiveRepositoryProvider.overrideWithValue(
            FakeRetrospectiveRepository(),
          ),
        ],
      );

      expect(find.text('회고 남기기'), findsOneWidget);
      await tester.tap(find.text('회고 남기기'));
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.collaborationRetrospective(storeId));
      expect(find.text('가게 이해'), findsOneWidget);
    });

    testWidgets('says 회고 고치기 once a retrospective was left', (tester) async {
      await pumpStoreCollaboration(
        tester,
        repo: FakeCollaborationRepository(done: [owned(hasMine: true)]),
      );

      expect(find.text('회고 고치기'), findsOneWidget);
    });

    testWidgets('has no retrospective button when the server says no', (
      tester,
    ) async {
      await pumpStoreCollaboration(
        tester,
        repo: FakeCollaborationRepository(done: [owned(canWrite: false)]),
      );

      expect(find.text('회고 남기기'), findsNothing);
      expect(find.text('회고 고치기'), findsNothing);
    });
  });
}
