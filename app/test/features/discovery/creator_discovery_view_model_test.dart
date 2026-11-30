import 'package:cora/core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import 'package:cora/features/discovery/domain/creator_deck_item.dart';
import 'package:cora/features/discovery/domain/discovery_card.dart';
import 'package:cora/features/discovery/domain/discovery_repository.dart';
import 'package:cora/features/discovery/domain/discovery_target.dart';
import 'package:cora/features/discovery/presentation/creator_discovery_text.dart';
import 'package:cora/features/discovery/presentation/discovery_text.dart';
import 'package:cora/features/discovery/presentation/viewmodels/creator_discovery_view_model.dart';
import 'package:cora/features/principles/domain/principles_repository.dart';
import 'package:cora/features/store_browse/domain/store_browse_repository.dart';
import 'package:cora/features/store_browse/domain/store_detail.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../principles/fake_principles_repository.dart';
import '../store_browse/fake_store_browse_repository.dart';
import 'fake_discovery_repository.dart';

const _s1 = DiscoveryTarget.store('s1');
const _s2 = DiscoveryTarget.store('s2');
const _s3 = DiscoveryTarget.store('s3');

({
  ProviderContainer container,
  FakeDiscoveryRepository repo,
  FakeStoreBrowseRepository stores,
  CreatorDiscoveryViewModel vm,
  ProviderSubscription<AsyncValue<CreatorDiscoveryState>> sub,
})
_setup(List<StoreCard> cards) {
  final repo = FakeDiscoveryRepository(campaignCards: cards);
  final stores = FakeStoreBrowseRepository(
    stores: [
      for (final id in ['s1', 's2', 's3', 'other']) ramenStore(id: id),
    ],
  );
  final container = ProviderContainer(
    overrides: [
      discoveryRepositoryProvider.overrideWithValue(repo),
      storeBrowseRepositoryProvider.overrideWithValue(stores),
      principlesRepositoryProvider.overrideWithValue(
        FakePrinciplesRepository(principles: defaultPrinciples),
      ),
    ],
  );
  addTearDown(container.dispose);
  // 화면이 보고 있는 것처럼 살려 둔다(autoDispose).
  final sub = container.listen(creatorDiscoveryViewModelProvider, (_, _) {});
  addTearDown(sub.close);
  return (
    container: container,
    repo: repo,
    stores: stores,
    vm: container.read(creatorDiscoveryViewModelProvider.notifier),
    sub: sub,
  );
}

CreatorDiscoveryState _state(ProviderContainer c) =>
    c.read(creatorDiscoveryViewModelProvider).requireValue;

StorePair _pairOf(CreatorDiscoveryState state) =>
    state.deckItems.first as StorePair;

StoreCard _card(ProviderContainer c, DiscoveryTarget target) =>
    _state(c).loaded.firstWhere((card) => card.target == target);

void main() {
  group('pair pass', () {
    test('passes both stores of a pair', () async {
      final s = _setup([
        discoveryStore('s1'),
        discoveryStore('s2', name: '둘째 식당'),
        discoveryStore('s3'),
      ]);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      final pair = _pairOf(_state(s.container));

      s.vm.passPair(pair);
      await pumpEventQueue();

      // 서버에는 가게마다 넘김이 한 번씩 간다.
      expect(s.repo.decisions.map((d) => d.target), [_s1, _s2]);
      expect(
        s.repo.decisions.map((d) => d.outcome),
        everyElement(SwipeOutcome.pass),
      );
      final state = _state(s.container);
      expect(state.done, {_s1, _s2});
      expect(state.deckItems, hasLength(1));
      expect(state.deckItems.single, isA<SingleCard>());
      // 알림은 지금 넘김 문구 하나다.
      expect(state.toast!.kind, CreatorToastKind.pass);
      expect(state.canUndo, isTrue);
    });

    test('undoes a pair pass with two server undos', () async {
      final s = _setup([
        discoveryStore('s1'),
        discoveryStore('s2'),
        discoveryStore('s3'),
      ]);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      s.vm.passPair(_pairOf(_state(s.container)));

      final result = await s.vm.undoLast();

      expect(result, UndoResult.undone);
      expect(s.repo.undoCalls, 2);
      expect(s.repo.decisions, isEmpty);
      final state = _state(s.container);
      expect(state.done, isEmpty);
      expect(state.deckItems.first, isA<StorePair>());
      expect(state.toast, isNull);
      // 서버 호출은 되돌리기 뒤 다시 읽지 않는다(이 세션의 결정이라서).
      expect(s.repo.campaignFetchCalls, 1);
    });

    test(
      'restores only one store when the second undo returns nothing',
      () async {
        final s = _setup([discoveryStore('s1'), discoveryStore('s2')]);
        await s.container.read(creatorDiscoveryViewModelProvider.future);
        s.vm.passPair(_pairOf(_state(s.container)));
        await pumpEventQueue();
        // 서버에는 둘째 가게의 넘김만 남아 있다(첫째는 이미 사라졌다).
        s.repo.decisions.removeWhere((d) => d.target == _s1);

        final result = await s.vm.undoLast();

        expect(result, UndoResult.undone);
        expect(s.repo.undoCalls, 2);
        final state = _state(s.container);
        expect(state.done, {_s1});
        final item = state.deckItems.single as SingleCard;
        expect(item.card.store.id, 's2');
      },
    );

    test('does not touch cards outside the pair when the second undo returns '
        'another card', () async {
      final s = _setup([
        discoveryStore('s1'),
        discoveryStore('s2'),
        discoveryStore('s3'),
      ]);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      // 먼저 짝이 없는 셋째 가게를 넘기고, 그 뒤 짝을 넘긴다. 짝의 첫째 결정이 서버에서 빠져 있다고 하자.
      s.vm.decide(_state(s.container).remaining.last, SwipeOutcome.pass);
      s.vm.passPair(_pairOf(_state(s.container)));
      await pumpEventQueue();
      s.repo.decisions.removeWhere((d) => d.target == _s1);

      await s.vm.undoLast();

      // 둘째 서버 되돌리기가 돌려준 것은 셋째 가게다. 짝의 가게가 아니라서 짝 쪽 상태만 되살린다.
      final state = _state(s.container);
      expect(state.done, {const DiscoveryTarget.store('s3'), _s1});
      expect(s.repo.undoCalls, 2);
    });

    test(
      'keeps the other store of a pair in the ledger when its undo fails',
      () async {
        final s = _setup([
          for (final id in ['s1', 's2', 's3', 's4']) discoveryStore(id),
        ]);
        await s.container.read(creatorDiscoveryViewModelProvider.future);
        s.vm.passPair(_pairOf(_state(s.container)));
        s.vm.passPair(_pairOf(_state(s.container)));
        await pumpEventQueue();
        // 뒤 짝(s3, s4)의 첫 서버 되돌리기는 s4를 돌려받고, 둘째(s3)는 네트워크에서 실패한다.
        s.repo.failUndoOnCalls.add(2);

        expect(await s.vm.undoLast(), UndoResult.undone);
        expect(_state(s.container).done, {_s1, _s2, _s3});

        // 서버에 남은 s3은 장부에도 남아 다음 되돌리기가 되살린다.
        expect(await s.vm.undoLast(), UndoResult.undone);
        expect(_state(s.container).done, {_s1, _s2});

        // 앞 짝은 여전히 한 줄이라 두 가게가 함께 돌아온다.
        expect(await s.vm.undoLast(), UndoResult.undone);
        expect(s.repo.undoCalls, 5);
        expect(s.repo.decisions, isEmpty);
        final state = _state(s.container);
        expect(state.done, isEmpty);
        expect(state.deckItems.first, isA<StorePair>());
      },
    );

    test(
      'a plain pass of a single card still undoes with one server undo',
      () async {
        final s = _setup([discoveryStore('s1')]);
        await s.container.read(creatorDiscoveryViewModelProvider.future);
        s.vm.decide(_state(s.container).remaining.first, SwipeOutcome.pass);

        await s.vm.undoLast();

        expect(s.repo.undoCalls, 1);
        expect(_state(s.container).done, isEmpty);
      },
    );

    test('an apply turns undo off until the next pass', () async {
      final s = _setup([
        discoveryStore('s1'),
        discoveryStore('s2'),
        discoveryStore('s3'),
      ]);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      StoreCard card(DiscoveryTarget t) =>
          _state(s.container).remaining.firstWhere((c) => c.target == t);

      s.vm.decide(card(_s3), SwipeOutcome.pass);
      s.vm.decide(card(_s1), SwipeOutcome.like);
      await pumpEventQueue();

      // 지원은 서버의 결정 기록에 없어서, 되돌리면 그 전의 넘김(s3)이 엉뚱하게 돌아온다.
      expect(_state(s.container).canUndo, isFalse);
      expect(await s.vm.undoLast(), UndoResult.nothing);
      expect(s.repo.undoCalls, 0);
      expect(_state(s.container).done, {_s1, _s3});

      s.vm.decide(card(_s2), SwipeOutcome.pass);

      expect(_state(s.container).canUndo, isTrue);
    });

    test('the deck follows the pairing of the original list', () async {
      final s = _setup([
        discoveryStore('s1'),
        discoveryStore('s2'),
        discoveryStore('s3'),
      ]);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      s.vm.decide(_state(s.container).remaining.first, SwipeOutcome.pass);

      // s1이 끝나도 s2와 s3가 새 짝이 되지 않는다.
      final items = _state(s.container).deckItems;
      expect(items, hasLength(2));
      expect(items[0], isA<SingleCard>());
      expect(items[1], isA<SingleCard>());
    });
  });

  group('deferred saves', () {
    List<StoreCard> three() => [
      discoveryStore('s1'),
      discoveryStore('s2'),
      discoveryStore('s3'),
    ];

    test('removes a passed store before the server answers', () async {
      final s = _setup(three());
      s.repo.holdDecides = true;
      await s.container.read(creatorDiscoveryViewModelProvider.future);

      s.vm.decide(_card(s.container, _s3), SwipeOutcome.pass);

      var state = _state(s.container);
      expect(state.done, {_s3});
      expect(state.toast?.kind, CreatorToastKind.pass);
      await pumpEventQueue();
      expect(s.repo.heldDecides, hasLength(1));
      expect(s.repo.decisions, isEmpty);

      s.repo.heldDecides.single.complete();
      await pumpEventQueue();
      state = _state(s.container);
      expect(s.repo.decisions.single.target, _s3);
      expect(state.done, {_s3});
      expect(state.toast?.kind, CreatorToastKind.pass);
    });

    test('shows the applied toast only after the apply call answers', () async {
      final s = _setup(three());
      s.stores.holdApplies = true;
      await s.container.read(creatorDiscoveryViewModelProvider.future);

      s.vm.decide(_card(s.container, _s3), SwipeOutcome.like);

      var state = _state(s.container);
      expect(state.done, {_s3});
      expect(state.lastWasApply, isTrue);
      expect(state.canUndo, isFalse);
      expect(state.toast, isNull);
      await pumpEventQueue();
      expect(s.stores.heldApplies, hasLength(1));
      expect(_state(s.container).toast, isNull);

      s.stores.heldApplies.single.complete();
      await pumpEventQueue();
      state = _state(s.container);
      expect(s.stores.applied, ['s3']);
      expect(state.toast?.kind, CreatorToastKind.applied);
      expect(state.done, {_s3});
    });

    test(
      'shows the already-applied notice when the apply call conflicts',
      () async {
        final s = _setup(three());
        s.stores.conflictOnChange = true;
        await s.container.read(creatorDiscoveryViewModelProvider.future);

        s.vm.decide(_card(s.container, _s3), SwipeOutcome.like);
        await pumpEventQueue();

        final state = _state(s.container);
        expect(state.toast?.kind, CreatorToastKind.notice);
        expect(state.toast?.message, CreatorDiscoveryTexts.alreadyAppliedToast);
        // 이미 된 일이라 카드는 치운 채로 둔다.
        expect(state.done, {_s3});
        expect(state.lastWasApply, isTrue);
      },
    );

    test('brings the card back and clears lastWasApply when the apply call '
        'fails', () async {
      final s = _setup(three());
      s.stores
        ..holdApplies = true
        ..failApply = true;
      await s.container.read(creatorDiscoveryViewModelProvider.future);

      s.vm.decide(_card(s.container, _s3), SwipeOutcome.like);
      expect(_state(s.container).lastWasApply, isTrue);
      await pumpEventQueue();
      s.stores.heldApplies.single.complete();
      await pumpEventQueue();

      final state = _state(s.container);
      expect(state.done, isEmpty);
      expect(state.lastWasApply, isFalse);
      expect(state.toast?.kind, CreatorToastKind.notice);
      expect(state.toast?.message, DiscoveryTexts.retryLater);
      // 돌아온 카드는 덱에 새 항목으로 보인다(덱이 넘긴 항목을 `==`로 기억해 숨기지 않게).
      final back = state.deckItems.last as SingleCard;
      expect(back.card.store.id, 's3');
      expect(back.round, 1);
    });

    test(
      'keeps the first store of a pair when the second pass fails',
      () async {
        final s = _setup([...three(), discoveryStore('s4')]);
        s.repo
          ..holdDecides = true
          ..failDecideOn.add(_s2);
        await s.container.read(creatorDiscoveryViewModelProvider.future);

        s.vm.passPair(_pairOf(_state(s.container)));

        var state = _state(s.container);
        expect(state.done, {_s1, _s2});
        expect(state.toast?.kind, CreatorToastKind.pass);
        await pumpEventQueue();
        // 짝의 두 넘김은 차례로 간다. 첫째의 답이 오기 전에는 둘째를 보내지 않는다.
        expect(s.repo.heldDecides, hasLength(1));
        s.repo.heldDecides[0].complete();
        await pumpEventQueue();
        expect(s.repo.heldDecides, hasLength(2));
        s.repo.heldDecides[1].complete();
        await pumpEventQueue();

        state = _state(s.container);
        expect(s.repo.decisions.map((d) => d.target), [_s1]);
        expect(state.done, {_s1});
        final item = state.deckItems.first as SingleCard;
        expect(item.card.store.id, 's2');
        expect(state.toast?.message, DiscoveryTexts.retryLater);
      },
    );

    test(
      'brings both stores of a pair back when the first pass fails',
      () async {
        final s = _setup([...three(), discoveryStore('s4')]);
        s.repo.failDecideOn.add(_s1);
        await s.container.read(creatorDiscoveryViewModelProvider.future);
        final pair = _pairOf(_state(s.container));

        s.vm.passPair(pair);
        await pumpEventQueue();

        final state = _state(s.container);
        // 첫째가 실패하면 둘째는 보내지 않는다(지금 규칙: 짝이 그대로 돌아온다).
        expect(s.repo.calls, ['decide']);
        expect(state.done, isEmpty);
        final back = state.deckItems.first as StorePair;
        expect([back.first.store.id, back.second.store.id], ['s1', 's2']);
        expect(back, isNot(pair));
        expect(state.toast?.message, DiscoveryTexts.retryLater);
      },
    );

    test('undoes the saved first store after the second pass of a pair '
        'failed', () async {
      final s = _setup([...three(), discoveryStore('s4')]);
      s.repo.failDecideOn.add(_s2);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      s.vm.passPair(_pairOf(_state(s.container)));
      await pumpEventQueue();

      final result = await s.vm.undoLast();

      // 서버에는 첫째의 넘김만 있다. 그것 하나만 되돌리면 짝이 다시 모인다.
      expect(result, UndoResult.undone);
      expect(s.repo.undoCalls, 1);
      final state = _state(s.container);
      expect(state.done, isEmpty);
      expect(state.deckItems.first, isA<StorePair>());
    });

    test('sends the undo only after the pending pass is saved', () async {
      final s = _setup(three());
      s.repo.holdDecides = true;
      await s.container.read(creatorDiscoveryViewModelProvider.future);

      s.vm.decide(_card(s.container, _s3), SwipeOutcome.pass);
      final undo = s.vm.undoLast();
      await pumpEventQueue();
      expect(s.repo.calls, ['decide']);
      expect(s.repo.undoCalls, 0);

      s.repo.heldDecides.single.complete();
      expect(await undo, UndoResult.undone);
      expect(s.repo.calls, ['decide', 'undoLast']);
      expect(_state(s.container).done, isEmpty);
    });

    test('keeps the two undos of a pair together in the queue', () async {
      final s = _setup(three());
      s.repo.holdDecides = true;
      await s.container.read(creatorDiscoveryViewModelProvider.future);

      s.vm.passPair(_pairOf(_state(s.container)));
      final undo = s.vm.undoLast();
      // 되돌리기를 누른 뒤 한 결정은 짝의 두 되돌리기 사이에 끼지 않는다.
      s.vm.decide(_card(s.container, _s3), SwipeOutcome.pass);
      await pumpEventQueue();
      s.repo.heldDecides[0].complete();
      await pumpEventQueue();
      s.repo.heldDecides[1].complete();
      expect(await undo, UndoResult.undone);
      await pumpEventQueue();
      s.repo.heldDecides[2].complete();
      await pumpEventQueue();

      expect(s.repo.calls, [
        'decide',
        'decide',
        'undoLast',
        'undoLast',
        'decide',
      ]);
      expect(s.repo.decisions.map((d) => d.target), [_s3]);
      expect(_state(s.container).done, {_s3});
    });

    test(
      'keeps undo off for an apply made while an earlier undo waited',
      () async {
        final s = _setup(three());
        s.repo.holdDecides = true;
        await s.container.read(creatorDiscoveryViewModelProvider.future);

        s.vm.decide(_card(s.container, _s1), SwipeOutcome.pass);
        final undo = s.vm.undoLast();
        // 되돌리기가 큐에서 기다리는 사이 다음 카드에 지원한다.
        s.vm.decide(_card(s.container, _s3), SwipeOutcome.like);
        await pumpEventQueue();
        s.repo.heldDecides.single.complete();
        expect(await undo, UndoResult.undone);
        await pumpEventQueue();

        final state = _state(s.container);
        expect(state.done, {_s3});
        // 늦게 끝난 되돌리기가 지원이 끈 되돌리기를 다시 켜지 않는다.
        expect(state.lastWasApply, isTrue);
        expect(state.canUndo, isFalse);
        expect(await s.vm.undoLast(), UndoResult.nothing);
        expect(s.repo.undoCalls, 1);
      },
    );

    /// s1은 저장되고, s2는 되돌리기를 누른 뒤 저장이 실패한다(s2는 이미 덱에 돌아와 있다).
    Future<
      (
        ({
          ProviderContainer container,
          FakeDiscoveryRepository repo,
          FakeStoreBrowseRepository stores,
          CreatorDiscoveryViewModel vm,
          ProviderSubscription<AsyncValue<CreatorDiscoveryState>> sub,
        }),
        Future<UndoResult>,
      )
    >
    undoBehindFailedPass() async {
      final s = _setup(three());
      s.repo.holdDecides = true;
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      s.vm.decide(_card(s.container, _s1), SwipeOutcome.pass);
      await pumpEventQueue();
      s.repo.heldDecides[0].complete();
      await pumpEventQueue();
      s.vm.decide(_card(s.container, _s2), SwipeOutcome.pass);
      final undo = s.vm.undoLast();
      await pumpEventQueue();
      s.repo.heldDecides[1].completeError(const DiscoveryFailure());
      return (s, undo);
    }

    test(
      'does not call the server undo when the last pass failed to save',
      () async {
        final (s, undo) = await undoBehindFailedPass();

        // 실패한 넘김은 서버에 없다. 서버를 부르면 그 앞의 s1 넘김이 지워진다.
        expect(await undo, UndoResult.undone);
        expect(s.repo.undoCalls, 0);
        final state = _state(s.container);
        expect(state.done, {_s1});
        expect(state.toast?.message, DiscoveryTexts.retryLater);
      },
    );

    test(
      'sends the next undo to the server after a failed pass was undone',
      () async {
        final (s, undo) = await undoBehindFailedPass();
        await undo;

        expect(await s.vm.undoLast(), UndoResult.undone);

        expect(s.repo.undoCalls, 1);
        expect(_state(s.container).done, isEmpty);
      },
    );

    test('keeps the ledger entry when the server undo fails', () async {
      final s = _setup(three());
      s.repo.holdDecides = true;
      await s.container.read(creatorDiscoveryViewModelProvider.future);

      // s1의 저장은 되돌리기를 누른 뒤 실패하고, s3은 저장된다. 되돌리기는 s3을 노린다.
      s.vm.decide(_card(s.container, _s1), SwipeOutcome.pass);
      s.vm.decide(_card(s.container, _s3), SwipeOutcome.pass);
      s.repo.failUndo = true;
      final undo = s.vm.undoLast();
      await pumpEventQueue();
      s.repo.heldDecides[0].completeError(const DiscoveryFailure());
      await pumpEventQueue();
      s.repo.heldDecides[1].complete();

      // 서버 되돌리기가 네트워크에서 실패했다. 서버에는 s3이 그대로 있고 덱도 그대로다.
      expect(await undo, UndoResult.failed);
      expect(_state(s.container).done, {_s3});
      expect(s.repo.decisions.map((d) => d.target), [_s3]);

      // 다음 되돌리기는 여전히 s3을 노려 서버로 간다(실패한 s1을 꺼내 아무 일도 안 하지 않는다).
      s.repo.failUndo = false;
      expect(await s.vm.undoLast(), UndoResult.undone);
      expect(s.repo.undoCalls, 2);
      expect(s.repo.decisions, isEmpty);
      expect(_state(s.container).done, isEmpty);
    });

    test(
      'finishes a pending save quietly after the screen is closed',
      () async {
        final s = _setup(three());
        s.repo.holdDecides = true;
        await s.container.read(creatorDiscoveryViewModelProvider.future);
        s.vm.decide(_card(s.container, _s3), SwipeOutcome.pass);
        await pumpEventQueue();

        s.sub.close();
        await pumpEventQueue();
        s.repo.heldDecides.single.complete();
        await pumpEventQueue();

        // 화면을 떠나도 저장은 끝까지 가고 결과만 버린다.
        expect(s.repo.decisions.single.target, _s3);
      },
    );

    test('does not send a queued undo after the screen is closed', () async {
      final s = _setup(three());
      s.repo.holdDecides = true;
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      s.vm.decide(_card(s.container, _s3), SwipeOutcome.pass);
      final undo = s.vm.undoLast();
      await pumpEventQueue();

      s.sub.close();
      await pumpEventQueue();
      s.repo.heldDecides.single.complete();

      expect(await undo, UndoResult.failed);
      expect(s.repo.undoCalls, 0);
    });
  });

  group('store detail result', () {
    List<StoreCard> cards() => [
      discoveryStore('s1'),
      discoveryStore('s2', name: '둘째 식당'),
      discoveryStore('s3'),
    ];

    test('turns a pair into a single card after applying from the store '
        'detail', () async {
      final s = _setup(cards());
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      await s.stores.apply('s1');

      await s.vm.syncStoreAfterDetail('s1');

      final state = _state(s.container);
      expect(state.done, {_s1});
      // 짝은 남은 가게의 한 장 카드가 되어 그 자리에 남는다.
      final item = state.deckItems.first as SingleCard;
      expect(item.card.store.id, 's2');
      // 지원은 서버의 결정 기록에 없어서 되돌리기를 끈다. 결정(넘김)은 하나도 가지 않았다.
      expect(state.lastWasApply, isTrue);
      expect(state.canUndo, isFalse);
      expect(s.repo.decisions, isEmpty);
    });

    test('turns a pair into a single card after an offer arrives while the '
        'store detail was open', () async {
      // 가게 상세에는 넘김이 없다. 상세에서 바뀔 수 있는 건 지원과 가게가 보낸 오퍼 상태다.
      final s = _setup(cards());
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      s.stores.statuses['s2'] = MyApplicationStatus.offered;

      await s.vm.syncStoreAfterDetail('s2');

      final state = _state(s.container);
      expect(state.done, {_s2});
      final item = state.deckItems.first as SingleCard;
      expect(item.card.store.id, 's1');
    });

    test(
      'keeps the pair when the store detail is closed without a decision',
      () async {
        final s = _setup(cards());
        await s.container.read(creatorDiscoveryViewModelProvider.future);

        await s.vm.syncStoreAfterDetail('s1');

        final state = _state(s.container);
        expect(state.done, isEmpty);
        expect(state.deckItems.first, isA<StorePair>());
        expect(state.lastWasApply, isFalse);
      },
    );

    test('keeps the pair when the application was cancelled in the store '
        'detail', () async {
      final s = _setup(cards());
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      await s.stores.apply('s1');
      await s.stores.cancelApplication('s1');

      await s.vm.syncStoreAfterDetail('s1');

      expect(_state(s.container).deckItems.first, isA<StorePair>());
    });

    test(
      'ignores a store that is not in today list and a failed read',
      () async {
        final s = _setup(cards());
        await s.container.read(creatorDiscoveryViewModelProvider.future);
        await s.stores.apply('other');
        await s.vm.syncStoreAfterDetail('other');
        expect(_state(s.container).done, isEmpty);

        s.stores.failFetch = true;
        await s.vm.syncStoreAfterDetail('s1');
        expect(_state(s.container).done, isEmpty);
      },
    );
  });
}
