import 'dart:async';

import 'package:cora/core/time/clock.dart';
import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/domain/production_repository.dart';
import 'package:cora/features/production/presentation/viewmodels/draft_review_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fake_clock.dart';
import 'draft_fixtures.dart';
import 'fake_production_repository.dart';

void main() {
  test(
    'a slow refresh of an old version does not undo a version switch',
    () async {
      final repo = FakeProductionRepository();
      repo.versions['draft-1'] = draftVersion(
        id: 'draft-1',
        version: 1,
        isLatest: false,
        pieces: [videoPiece(code: 'A07')],
      );
      final container = ProviderContainer(
        overrides: [
          productionRepositoryProvider.overrideWithValue(repo),
          clockProvider.overrideWithValue(FakeClock()),
          draftViewerRoleProvider.overrideWithValue(CollaborationRole.creator),
        ],
      );
      addTearDown(container.dispose);
      const args = DraftReviewArgs(collaborationId: draftCollabId);
      container.listen(draftReviewViewModelProvider(args), (_, _) {});
      await container.read(draftReviewViewModelProvider(args).future);
      final vm = container.read(draftReviewViewModelProvider(args).notifier);

      // v2의 주소 새로 받기가 느린 사이 사용자가 v1로 옮긴다.
      repo.versionGates['draft-2'] = Completer<void>();
      final refreshing = vm.refreshUrls();
      await Future<void>.delayed(Duration.zero);
      await vm.selectVersion('draft-1');
      repo.versionGates['draft-2']!.complete();
      await refreshing;

      final state = container
          .read(draftReviewViewModelProvider(args))
          .requireValue;
      expect(state.version!.id, 'draft-1');
    },
  );
}
