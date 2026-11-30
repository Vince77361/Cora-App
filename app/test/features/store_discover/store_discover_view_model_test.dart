import 'package:cora/core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import 'package:cora/features/discovery/domain/discovery_toast.dart';
import 'package:cora/features/discovery/presentation/discovery_text.dart';
import 'package:cora/features/store_discover/domain/store_discover_repository.dart';
import 'package:cora/features/store_discover/presentation/viewmodels/store_discover_view_model.dart';
import 'package:cora/features/store_interests/domain/store_interest.dart';
import 'package:cora/features/store_interests/presentation/viewmodels/store_interests_view_model.dart'
    show storeSavedPeopleProvider;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_store_discover_repository.dart';

/// 둘러보기 뷰모델을 열고 첫 목록까지 기다린다. 저장 목록을 몇 번 읽었는지 [savedReads]에 센다.
class _Open {
  _Open(this.container, this.subscription);

  final ProviderContainer container;
  final ProviderSubscription<AsyncValue<StoreDiscoverState>> subscription;
  int savedReads = 0;

  StoreDiscoverViewModel get vm =>
      container.read(storeDiscoverViewModelProvider.notifier);
  StoreDiscoverState get state =>
      container.read(storeDiscoverViewModelProvider).requireValue;
  List<String> get remaining => [for (final c in state.remaining) c.creatorId];
}

Future<_Open> _open(FakeStoreDiscoverRepository repo) async {
  late final _Open open;
  final container = ProviderContainer(
    overrides: [
      storeDiscoverRepositoryProvider.overrideWithValue(repo),
      storeSavedPeopleProvider.overrideWith((ref) async {
        open.savedReads++;
        return const <StoreInterest>[];
      }),
    ],
  );
  addTearDown(container.dispose);
  final sub = container.listen(storeDiscoverViewModelProvider, (_, _) {});
  open = _Open(container, sub);
  // 머리 북마크처럼 저장 목록을 계속 보고 있어야 무효화 뒤 다시 읽는다.
  container.listen(storeSavedPeopleProvider, (_, _) {});
  await container.read(storeDiscoverViewModelProvider.future);
  await pumpEventQueue();
  return open;
}

FakeStoreDiscoverRepository _three() => FakeStoreDiscoverRepository(
  cards: [storeCard('c1'), storeCard('c2'), storeCard('c3')],
)..holdDecides = true;

void main() {
  test('removes the card from the deck before the server answers', () async {
    final repo = _three();
    final o = await _open(repo);

    o.vm.decide(o.state.remaining.first, SwipeOutcome.like);

    expect(o.remaining, ['c2', 'c3']);
    expect(o.state.toast?.kind, DiscoveryToastKind.like);
    await pumpEventQueue();
    expect(repo.heldDecides, hasLength(1));
    expect(repo.decisions, isEmpty);

    repo.heldDecides.single.complete();
    await pumpEventQueue();
    expect(repo.decisions.single.creatorId, 'c1');
    expect(o.remaining, ['c2', 'c3']);
  });

  test('puts the card back at the front and shows the retry notice when saving '
      'fails', () async {
    final repo = _three();
    final o = await _open(repo);
    final cards = o.state.remaining;

    o.vm.decide(cards[0], SwipeOutcome.pass);
    o.vm.decide(cards[1], SwipeOutcome.hold);
    expect(o.remaining, ['c3']);
    await pumpEventQueue();
    // 순서 큐라 두 번째 저장은 첫 저장이 끝나기 전에는 서버에 가지 않는다.
    expect(repo.heldDecides, hasLength(1));

    repo.heldDecides[0].completeError(const StoreDiscoverFailure());
    await pumpEventQueue();
    expect(o.remaining, ['c1', 'c3']);
    expect(o.state.toast?.kind, DiscoveryToastKind.notice);
    expect(o.state.toast?.message, DiscoveryTexts.retryLater);

    // 앞의 일이 실패해도 다음 저장은 돈다. 실패한 카드는 덱 맨 앞으로 온다.
    expect(repo.heldDecides, hasLength(2));
    repo.heldDecides[1].completeError(const StoreDiscoverFailure());
    await pumpEventQueue();
    expect(o.remaining, ['c2', 'c1', 'c3']);
    expect(repo.decisions, isEmpty);
  });

  test(
    'gives a returned card a new round so the deck shows it again',
    () async {
      final repo = _three();
      final o = await _open(repo);

      o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
      await pumpEventQueue();
      repo.heldDecides.single.completeError(const StoreDiscoverFailure());
      await pumpEventQueue();

      expect(o.state.deckItems.first.card.creatorId, 'c1');
      expect(o.state.deckItems.first.round, 1);
      expect(o.state.deckItems[1].round, 0);
    },
  );

  test('sends the undo only after the pending decision is saved', () async {
    final repo = _three();
    final o = await _open(repo);

    o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
    final undo = o.vm.undoLast();
    await pumpEventQueue();
    expect(repo.calls, ['decide']);
    expect(repo.undoCalls, 0);

    repo.heldDecides.single.complete();
    expect(await undo, UndoResult.undone);
    expect(repo.calls, ['decide', 'undoLast']);
    expect(o.remaining, ['c1', 'c2', 'c3']);
  });

  /// c1은 저장되고, c2는 되돌리기를 누른 뒤 저장이 실패한다(c2는 이미 덱 맨 앞에 돌아와 있다).
  Future<(FakeStoreDiscoverRepository, _Open, Future<UndoResult>)>
  undoBehindFailedSave() async {
    final repo = _three();
    final o = await _open(repo);
    o.vm.decide(o.state.remaining.first, SwipeOutcome.like);
    await pumpEventQueue();
    repo.heldDecides[0].complete();
    await pumpEventQueue();
    o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
    final undo = o.vm.undoLast();
    await pumpEventQueue();
    repo.heldDecides[1].completeError(const StoreDiscoverFailure());
    return (repo, o, undo);
  }

  test(
    'does not call the server undo when the last decision failed to save',
    () async {
      final (repo, o, undo) = await undoBehindFailedSave();

      // c2는 서버에 없다. 서버 되돌리기를 부르면 그 앞의 c1이 지워진다. 사용자가 되돌리려던 c2는
      // 이미 덱 맨 앞에 있으므로 되돌린 것으로 끝낸다.
      expect(await undo, UndoResult.undone);
      expect(repo.undoCalls, 0);
      expect(o.remaining, ['c2', 'c3']);
      expect(repo.decisions.map((d) => d.creatorId), ['c1']);
      expect(o.state.toast?.message, DiscoveryTexts.retryLater);
    },
  );

  test(
    'sends the next undo to the server after a failed save was undone',
    () async {
      final (repo, o, undo) = await undoBehindFailedSave();
      await undo;

      expect(await o.vm.undoLast(), UndoResult.undone);
      expect(repo.undoCalls, 1);
      expect(o.remaining, ['c1', 'c2', 'c3']);
    },
  );

  test(
    'treats a failed save that already came back as the last decision once',
    () async {
      final repo = _three();
      final o = await _open(repo);

      o.vm.decide(o.state.remaining.first, SwipeOutcome.like);
      await pumpEventQueue();
      repo.heldDecides[0].complete();
      o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
      await pumpEventQueue();
      repo.heldDecides[1].completeError(const StoreDiscoverFailure());
      await pumpEventQueue();
      expect(o.remaining, ['c2', 'c3']);

      expect(await o.vm.undoLast(), UndoResult.undone);
      expect(repo.undoCalls, 0);
      expect(o.remaining, ['c2', 'c3']);
      expect(await o.vm.undoLast(), UndoResult.undone);
      expect(repo.undoCalls, 1);
      expect(o.remaining, ['c1', 'c2', 'c3']);
    },
  );

  test('forgets a failed save once a later decision is made', () async {
    final repo = _three();
    final o = await _open(repo);

    o.vm.decide(o.state.remaining.first, SwipeOutcome.like);
    await pumpEventQueue();
    repo.heldDecides[0].complete();
    o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
    await pumpEventQueue();
    repo.heldDecides[1].completeError(const StoreDiscoverFailure());
    await pumpEventQueue();

    // 돌아온 c2를 다시 넘겼다. 실패했던 결정은 더는 마지막이 아니다.
    o.vm.decide(o.state.remaining.first, SwipeOutcome.hold);
    await pumpEventQueue();
    repo.heldDecides[2].complete();

    expect(await o.vm.undoLast(), UndoResult.undone);
    expect(await o.vm.undoLast(), UndoResult.undone);
    expect(repo.undoCalls, 2);
    expect(o.remaining, ['c1', 'c2', 'c3']);
  });

  test('keeps the ledger entry when the server undo fails', () async {
    final repo = _three();
    final o = await _open(repo);

    // c1의 저장은 되돌리기를 누른 뒤 실패하고, c2는 저장된다. 되돌리기는 c2를 노린다.
    o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
    o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
    repo.failUndo = true;
    final undo = o.vm.undoLast();
    await pumpEventQueue();
    repo.heldDecides[0].completeError(const StoreDiscoverFailure());
    await pumpEventQueue();
    repo.heldDecides[1].complete();

    // 서버 되돌리기가 네트워크에서 실패했다. 서버에는 c2가 그대로 있고 덱도 그대로다.
    expect(await undo, UndoResult.failed);
    expect(o.remaining, ['c1', 'c3']);
    expect(repo.decisions.map((d) => d.creatorId), ['c2']);

    // 다음 되돌리기는 여전히 c2를 노려 서버로 간다(실패한 c1을 꺼내 아무 일도 안 하지 않는다).
    repo.failUndo = false;
    expect(await o.vm.undoLast(), UndoResult.undone);
    expect(repo.undoCalls, 2);
    expect(repo.decisions, isEmpty);
    expect(o.remaining, ['c2', 'c1', 'c3']);
  });

  test('keeps the toast of a decision made while an undo waited', () async {
    final repo = _three();
    final o = await _open(repo);

    o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
    final undo = o.vm.undoLast();
    // 되돌리기가 큐에서 c1 저장을 기다리는 사이 다음 카드를 저장한다.
    o.vm.decide(o.state.remaining.first, SwipeOutcome.hold);
    final holdToast = o.state.toast!;
    expect(holdToast.kind, DiscoveryToastKind.hold);
    await pumpEventQueue();
    repo.heldDecides.single.complete();

    expect(await undo, UndoResult.undone);
    expect(o.remaining, ['c1', 'c3']);
    // 늦게 끝난 되돌리기가 그 사이 결정의 알림을 닫지 않는다.
    expect(o.state.toast?.serial, holdToast.serial);
    await pumpEventQueue();
    repo.heldDecides[1].complete();
    await pumpEventQueue();
    expect(repo.decisions.map((d) => d.creatorId), ['c2']);
  });

  test(
    'clears the toast when nothing was decided while the undo waited',
    () async {
      final repo = _three();
      final o = await _open(repo);

      o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
      final undo = o.vm.undoLast();
      await pumpEventQueue();
      repo.heldDecides.single.complete();

      expect(await undo, UndoResult.undone);
      expect(o.state.toast, isNull);
    },
  );

  test(
    'refreshes the saved count after the save succeeds, not before',
    () async {
      final repo = _three();
      final o = await _open(repo);
      expect(o.savedReads, 1);

      o.vm.decide(o.state.remaining.first, SwipeOutcome.hold);
      await pumpEventQueue();
      expect(o.savedReads, 1);

      repo.heldDecides.single.complete();
      await pumpEventQueue();
      expect(o.savedReads, 2);
    },
  );

  test('finishes a pending save quietly after the screen is closed', () async {
    final repo = _three();
    final o = await _open(repo);

    o.vm.decide(o.state.remaining.first, SwipeOutcome.like);
    o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
    await pumpEventQueue();
    o.subscription.close();
    await pumpEventQueue();

    repo.heldDecides[0].complete();
    await pumpEventQueue();
    repo.heldDecides[1].completeError(const StoreDiscoverFailure());
    await pumpEventQueue();

    expect(repo.decisions.map((d) => d.creatorId), ['c1']);
  });

  test('does not send a queued undo after the screen is closed', () async {
    final repo = _three();
    final o = await _open(repo);

    o.vm.decide(o.state.remaining.first, SwipeOutcome.pass);
    final undo = o.vm.undoLast();
    await pumpEventQueue();
    o.subscription.close();
    await pumpEventQueue();

    repo.heldDecides.single.complete();
    expect(await undo, UndoResult.failed);
    expect(repo.undoCalls, 0);
    expect(repo.decisions.single.creatorId, 'c1');
  });
}
