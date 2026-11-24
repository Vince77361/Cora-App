import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/domain/production_repository.dart';
import 'package:cora/features/production/presentation/viewmodels/draft_review_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import 'draft_fixtures.dart';
import 'fake_production_repository.dart';
import 'review_harness.dart';

const _otherCollab = 'b0b0b0b0-aaaa-bbbb-cccc-0000000000ff';

/// 알림은 판본 id만 안다(`/drafts/:draftId`). 판본이 알려 주는 협업 id로 현황을 읽어 07에서 온 것과 같은 일을 한다.
void main() {
  setUpAll(loadAppFonts);

  testWidgets('a creator can pick another version', (tester) async {
    final rig = ReviewRig();
    rig.repo.versions['draft-1'] = draftVersion(
      id: 'draft-1',
      version: 1,
      isLatest: false,
      pieces: [videoPiece(code: 'A07')],
    );
    await pumpReview(tester, rig: rig, path: '/drafts/draft-2');

    await tester.tap(find.bySemanticsLabel('판본 고르기'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('v1'));
    await tester.pumpAndSettle();

    expect(rig.repo.fetchedVersionIds.last, 'draft-1');
    expect(find.text('영상 v1 · 파일 #A07 검토'), findsOneWidget);
  });

  testWidgets('a creator can add a new version', (tester) async {
    await pumpReview(tester, path: '/drafts/draft-2');

    await tester.ensureVisible(find.text('새 버전 올리기'));
    await tester.tap(find.text('새 버전 올리기'));
    await tester.pumpAndSettle();

    expect(find.text('upload-page'), findsOneWidget);
  });

  testWidgets('reads the status of the collaboration the version names', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.versions['draft-2'] = draftVersion(collaborationId: _otherCollab);
    await pumpReview(tester, rig: rig, path: '/drafts/draft-2');

    expect(rig.repo.fetchedOverviewIds, [_otherCollab]);
  });

  testWidgets('a brand can allow one more revision with the version alone', (
    tester,
  ) async {
    final rig = ReviewRig();
    rig.repo.overview = draftOverview(
      exhausted: true,
      canUpload: false,
      canAllowExtra: true,
    );
    await pumpReview(
      tester,
      rig: rig,
      role: CollaborationRole.commissioner,
      path: '/drafts/draft-2',
    );

    await tester.tap(find.text('수정 한 번 더 허용'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('허용하기'));
    await tester.pumpAndSettle();

    expect(rig.repo.allowExtraIds, [draftCollabId]);
    expect(find.text('수정 한 번 더 허용'), findsNothing);
  });

  testWidgets('the version still shows when the status cannot be read', (
    tester,
  ) async {
    final rig = ReviewRig()..repo.failOverview = true;
    await pumpReview(tester, rig: rig, path: '/drafts/draft-2');

    expect(find.text('영상 v2 · 파일 #A12 검토'), findsOneWidget);
    expect(find.bySemanticsLabel('판본 고르기'), findsNothing);
    expect(find.text('새 버전 올리기'), findsNothing);
  });

  test(
    'the state carries the collaboration id from the args or the version',
    () async {
      final repo = FakeProductionRepository();
      final container = ProviderContainer(
        overrides: [
          productionRepositoryProvider.overrideWithValue(repo),
          draftViewerRoleProvider.overrideWithValue(CollaborationRole.creator),
        ],
      );
      addTearDown(container.dispose);

      const fromCollab = DraftReviewArgs(collaborationId: draftCollabId);
      const fromDraft = DraftReviewArgs(draftId: 'draft-2');
      for (final args in [fromCollab, fromDraft]) {
        container.listen(draftReviewViewModelProvider(args), (_, _) {});
        final state = await container.read(
          draftReviewViewModelProvider(args).future,
        );
        expect(state.collaborationId, draftCollabId, reason: '$args');
      }
    },
  );
}
