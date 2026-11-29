import 'package:cora/core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import 'package:cora/features/discovery/domain/creator_deck_item.dart';
import 'package:cora/features/discovery/domain/discovery_card.dart';
import 'package:cora/features/discovery/domain/discovery_repository.dart';
import 'package:cora/features/discovery/domain/discovery_target.dart';
import 'package:cora/features/discovery/domain/pass_reason.dart';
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
  );
}

CreatorDiscoveryState _state(ProviderContainer c) =>
    c.read(creatorDiscoveryViewModelProvider).requireValue;

StorePair _pairOf(CreatorDiscoveryState state) =>
    state.deckItems.first as StorePair;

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

      await s.vm.passPair(pair);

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
      // 알림은 지금 넘김 문구 하나이고, 이유 남기기가 두 대상을 안다.
      expect(state.toast!.kind, CreatorToastKind.pass);
      expect(state.toast!.target, _s1);
      expect(state.toast!.pairTarget, _s2);
      expect(state.lastPair, [_s1, _s2]);
      expect(state.canUndo, isTrue);
    });

    test('keeps the first pass when the second fails and leaves one store '
        'card', () async {
      final s = _setup([discoveryStore('s1'), discoveryStore('s2')]);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      s.repo.failDecideOn.add(_s2);
      final pair = _pairOf(_state(s.container));

      await expectLater(s.vm.passPair(pair), throwsA(isA<DiscoveryFailure>()));

      expect(s.repo.decisions.map((d) => d.target), [_s1]);
      final state = _state(s.container);
      expect(state.done, {_s1});
      // 남은 가게는 한 장 카드로 보인다.
      final item = state.deckItems.single as SingleCard;
      expect(item.card.store.id, 's2');
      // 짝으로 넘긴 것이 아니므로 짝 되돌리기 기록과 알림은 없다.
      expect(state.lastPair, isNull);
      expect(state.toast, isNull);
    });

    test('undoes a pair pass with two server undos', () async {
      final s = _setup([
        discoveryStore('s1'),
        discoveryStore('s2'),
        discoveryStore('s3'),
      ]);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      await s.vm.passPair(_pairOf(_state(s.container)));

      final result = await s.vm.undoLast();

      expect(result, UndoResult.undone);
      expect(s.repo.undoCalls, 2);
      expect(s.repo.decisions, isEmpty);
      final state = _state(s.container);
      expect(state.done, isEmpty);
      expect(state.deckItems.first, isA<StorePair>());
      expect(state.lastPair, isNull);
      expect(state.toast, isNull);
      // 서버 호출은 되돌리기 뒤 다시 읽지 않는다(이 세션의 결정이라서).
      expect(s.repo.campaignFetchCalls, 1);
    });

    test(
      'restores only one store when the second undo returns nothing',
      () async {
        final s = _setup([discoveryStore('s1'), discoveryStore('s2')]);
        await s.container.read(creatorDiscoveryViewModelProvider.future);
        await s.vm.passPair(_pairOf(_state(s.container)));
        // 서버에는 둘째 가게의 넘김만 남아 있다(첫째는 이미 사라졌다).
        s.repo.decisions.removeWhere((d) => d.target == _s1);

        final result = await s.vm.undoLast();

        expect(result, UndoResult.undone);
        expect(s.repo.undoCalls, 2);
        final state = _state(s.container);
        expect(state.done, {_s1});
        final item = state.deckItems.single as SingleCard;
        expect(item.card.store.id, 's2');
        expect(state.lastPair, isNull);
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
      await s.vm.decide(_state(s.container).remaining.last, SwipeOutcome.pass);
      await s.vm.passPair(_pairOf(_state(s.container)));
      s.repo.decisions.removeWhere((d) => d.target == _s1);

      await s.vm.undoLast();

      // 둘째 서버 되돌리기가 돌려준 것은 셋째 가게다. 짝의 가게가 아니라서 짝 쪽 상태만 되살린다.
      final state = _state(s.container);
      expect(state.done, {const DiscoveryTarget.store('s3'), _s1});
      expect(s.repo.undoCalls, 2);
    });

    test(
      'a plain pass of a single card still undoes with one server undo',
      () async {
        final s = _setup([discoveryStore('s1')]);
        await s.container.read(creatorDiscoveryViewModelProvider.future);
        await s.vm.decide(
          _state(s.container).remaining.first,
          SwipeOutcome.pass,
        );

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

      await s.vm.decide(card(_s3), SwipeOutcome.pass);
      await s.vm.decide(card(_s1), SwipeOutcome.like);

      // 지원은 서버의 결정 기록에 없어서, 되돌리면 그 전의 넘김(s3)이 엉뚱하게 돌아온다.
      expect(_state(s.container).canUndo, isFalse);
      expect(await s.vm.undoLast(), UndoResult.nothing);
      expect(s.repo.undoCalls, 0);
      expect(_state(s.container).done, {_s1, _s3});

      await s.vm.decide(card(_s2), SwipeOutcome.pass);

      expect(_state(s.container).canUndo, isTrue);
    });

    test('saves the pass reason to both stores', () async {
      final s = _setup([discoveryStore('s1'), discoveryStore('s2')]);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      await s.vm.passPair(_pairOf(_state(s.container)));
      final toast = _state(s.container).toast!;

      await s.vm.savePassReason(toast, PassReason.region);

      expect(s.repo.reasons.map((r) => r.target), [_s1, _s2]);
      expect(
        s.repo.reasons.map((r) => r.reason),
        everyElement(PassReason.region),
      );
    });

    test('saves the pass reason to one target for a single pass', () async {
      final s = _setup([discoveryStore('s1')]);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      await s.vm.decide(_state(s.container).remaining.first, SwipeOutcome.pass);

      await s.vm.savePassReason(_state(s.container).toast!, PassReason.region);

      expect(s.repo.reasons.map((r) => r.target), [_s1]);
    });

    test('the deck follows the pairing of the original list', () async {
      final s = _setup([
        discoveryStore('s1'),
        discoveryStore('s2'),
        discoveryStore('s3'),
      ]);
      await s.container.read(creatorDiscoveryViewModelProvider.future);
      await s.vm.decide(_state(s.container).remaining.first, SwipeOutcome.pass);

      // s1이 끝나도 s2와 s3가 새 짝이 되지 않는다.
      final items = _state(s.container).deckItems;
      expect(items, hasLength(2));
      expect(items[0], isA<SingleCard>());
      expect(items[1], isA<SingleCard>());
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
