import 'dart:async';

import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/collaboration/domain/collaboration_repository.dart';
import 'package:cora/features/collaboration/presentation/viewmodels/collaboration_view_model.dart';
import 'package:cora/features/keep/domain/keep_entry.dart';
import 'package:cora/features/keep/domain/keep_repository.dart';
import 'package:cora/features/keep/presentation/viewmodels/keep_list_view_model.dart';
import 'package:cora/features/retrospective/domain/retro_chip.dart';
import 'package:cora/features/retrospective/domain/retrospective.dart';
import 'package:cora/features/retrospective/domain/retrospective_repository.dart';
import 'package:cora/features/retrospective/presentation/viewmodels/retrospective_view_model.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../collaboration/fake_collaboration_repository.dart';
import '../keep/fake_keep_repository.dart';
import 'fake_retrospective_repository.dart';
import 'retro_harness.dart';

class _SlowRepository extends FakeRetrospectiveRepository {
  final release = Completer<void>();

  @override
  Future<Retrospective> save(
    String collaborationId,
    RetrospectiveInput input,
  ) async {
    await release.future;
    return super.save(collaborationId, input);
  }
}

Future<(ProviderContainer, FakeRetrospectiveRepository)> _open({
  FakeRetrospectiveRepository? repo,
  Collaboration? collab,
}) async {
  final fake = repo ?? FakeRetrospectiveRepository();
  final container = ProviderContainer(
    overrides: [
      retrospectiveRepositoryProvider.overrideWithValue(fake),
      collaborationRepositoryProvider.overrideWithValue(
        FakeCollaborationRepository(done: [collab ?? settledCollaboration()]),
      ),
    ],
  );
  addTearDown(container.dispose);
  container.listen(retrospectiveViewModelProvider(retroCollabId), (_, _) {});
  await container.read(retrospectiveViewModelProvider(retroCollabId).future);
  return (container, fake);
}

RetrospectiveViewModel _vm(ProviderContainer c) =>
    c.read(retrospectiveViewModelProvider(retroCollabId).notifier);

RetrospectiveState _state(ProviderContainer c) =>
    c.read(retrospectiveViewModelProvider(retroCollabId)).requireValue;

void main() {
  test(
    'works out the role, store owner and counterpart from the collaboration',
    () async {
      final (creatorToStore, _) = await _open();
      expect(_state(creatorToStore).role, RetroRole.creator);
      expect(_state(creatorToStore).counterpart, CounterpartKind.store);
      expect(_state(creatorToStore).storeOwner, isFalse);

      final (creatorToBrand, _) = await _open(
        collab: settledCollaboration(kind: CollaborationKind.brandContract),
      );
      expect(_state(creatorToBrand).counterpart, CounterpartKind.brand);

      final (owner, _) = await _open(
        collab: settledCollaboration(role: CollaborationRole.commissioner),
      );
      expect(_state(owner).role, RetroRole.commissioner);
      expect(_state(owner).storeOwner, isTrue);
      expect(_state(owner).counterpart, CounterpartKind.creator);

      final (brand, _) = await _open(
        collab: settledCollaboration(
          role: CollaborationRole.commissioner,
          kind: CollaborationKind.brandContract,
        ),
      );
      expect(_state(brand).storeOwner, isFalse);
    },
  );

  test('ignores a chip that belongs to the other role', () async {
    final (c, _) = await _open();

    _vm(c).toggleGood(RetroChip.quality);
    _vm(c).toggleChange(RetroChip.terms);
    _vm(c).toggleGood(RetroChip.freedom);

    expect(_state(c).good, {RetroChip.freedom});
    expect(_state(c).change, isEmpty);
  });

  test('sends the chosen chips in canvas order', () async {
    final (c, repo) = await _open();

    _vm(c).toggleGood(RetroChip.paymentPromise);
    _vm(c).toggleGood(RetroChip.freedom);
    _vm(c).toggleChange(RetroChip.creatorResponseSpeed);
    _vm(c).toggleChange(RetroChip.delivery);
    await _vm(c).justThisOnce();

    final input = repo.saves.single.input;
    expect(input.goodPoints, [RetroChip.freedom, RetroChip.paymentPromise]);
    expect(input.changePoints, [
      RetroChip.delivery,
      RetroChip.creatorResponseSpeed,
    ]);
    expect(input.wantAgain, isFalse);
  });

  test('the new proposal button saves with want-again true and returns the '
      'server target', () async {
    final (c, repo) = await _open();

    final saved = await _vm(c).makeNewProposal();

    expect(repo.saves.single.input.wantAgain, isTrue);
    expect(saved?.newProposal?.screen, NewProposalScreen.f1);
    expect(_state(c).editing, isTrue);
  });

  test('keeps an empty retrospective savable', () async {
    final (c, repo) = await _open();

    expect(await _vm(c).justThisOnce(), isTrue);

    expect(repo.saves.single.input.goodPoints, isEmpty);
    expect(repo.saves.single.input.changePoints, isEmpty);
    expect(repo.saves.single.input.nextAvailableFrom, isNull);
    expect(repo.saves.single.input.nextHopeFee, isNull);
  });

  test('clears the date and fee when asked', () async {
    final (c, repo) = await _open(
      repo: FakeRetrospectiveRepository(mine: savedRetrospective()),
    );
    expect(_state(c).hopeFee, 400000);

    _vm(c).setHopeFee(null);
    _vm(c).setAvailableFrom(null);
    await _vm(c).justThisOnce();

    expect(repo.saves.single.input.nextHopeFee, isNull);
    expect(repo.saves.single.input.nextAvailableFrom, isNull);
  });

  test('drops the time of a picked date', () async {
    final (c, _) = await _open();

    _vm(c).setAvailableFrom(DateTime(2026, 12, 1, 14, 30));

    expect(_state(c).availableFrom, DateTime(2026, 12, 1));
  });

  test('refuses a second save while one is going', () async {
    final slow = _SlowRepository();
    final (c, _) = await _open(repo: slow);

    final first = _vm(c).justThisOnce();
    expect(_state(c).busy, isTrue);
    expect(await _vm(c).justThisOnce(), isFalse);
    // 보내는 동안은 고르기도 막는다.
    _vm(c).toggleGood(RetroChip.freedom);
    expect(_state(c).good, isEmpty);

    slow.release.complete();
    expect(await first, isTrue);
    expect(slow.saves, hasLength(1));
    expect(_state(c).busy, isFalse);
  });

  test(
    'keeps what was chosen and shows a plain message when saving fails',
    () async {
      final repo = FakeRetrospectiveRepository()
        ..failSave = const RetrospectiveFailure();
      final (c, _) = await _open(repo: repo);
      _vm(c).toggleGood(RetroChip.freedom);

      expect(await _vm(c).justThisOnce(), isFalse);

      expect(_state(c).good, {RetroChip.freedom});
      expect(_state(c).notice, '처리하지 못했어요. 다시 시도해 주세요.');
      expect(_state(c).busy, isFalse);
      // 고르면 안내가 사라진다.
      _vm(c).toggleGood(RetroChip.fastFeedback);
      expect(_state(c).notice, isNull);
    },
  );

  test(
    'reads the collaboration again after saving so the entry points change',
    () async {
      final (c, _) = await _open();
      c.listen(
        collaborationViewModelProvider(retroCollabId),
        (_, _) {},
        fireImmediately: true,
      );
      await c.read(collaborationViewModelProvider(retroCollabId).future);
      final before = identityHashCode(
        c.read(collaborationViewModelProvider(retroCollabId)).requireValue,
      );

      await _vm(c).justThisOnce();
      await c.read(collaborationViewModelProvider(retroCollabId).future);

      final after = identityHashCode(
        c.read(collaborationViewModelProvider(retroCollabId)).requireValue,
      );
      expect(after, isNot(before));
    },
  );

  test('saving refreshes a keep list that stays open below', () async {
    final keep = FakeKeepRepository(
      entries: [keepEntry(hasRetrospective: false, wantAgain: null)],
    );
    final fake = FakeRetrospectiveRepository();
    final container = ProviderContainer(
      overrides: [
        retrospectiveRepositoryProvider.overrideWithValue(fake),
        keepRepositoryProvider.overrideWithValue(keep),
        collaborationRepositoryProvider.overrideWithValue(
          FakeCollaborationRepository(done: [settledCollaboration()]),
        ),
      ],
    );
    addTearDown(container.dispose);
    container.listen(keepListViewModelProvider(KeepTab.all), (_, _) {});
    container.listen(retrospectiveViewModelProvider(retroCollabId), (_, _) {});
    final before = await container.read(
      keepListViewModelProvider(KeepTab.all).future,
    );
    expect(before.entries.single.hasRetrospective, isFalse);
    await container.read(retrospectiveViewModelProvider(retroCollabId).future);

    // 서버는 회고를 저장하며 보관함 줄의 값을 덮어쓴다.
    keep.entries = [keepEntry(hasRetrospective: true, wantAgain: true)];
    await container
        .read(retrospectiveViewModelProvider(retroCollabId).notifier)
        .makeNewProposal();
    final after = await container.read(
      keepListViewModelProvider(KeepTab.all).future,
    );

    expect(keep.fetchedTabs, [KeepTab.all, KeepTab.all]);
    expect(after.entries.single.hasRetrospective, isTrue);
    expect(after.entries.single.wantAgain, isTrue);
  });
}
