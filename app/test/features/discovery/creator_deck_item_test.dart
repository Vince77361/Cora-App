import 'package:cora/features/discovery/domain/creator_deck_item.dart';
import 'package:cora/features/discovery/domain/discovery_card.dart';
import 'package:cora/features/discovery/domain/discovery_target.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_discovery_repository.dart';

/// 덱 항목을 `s1+s2`, `s3`처럼 읽기 쉬운 글로 바꾼다.
String _show(CreatorDeckItem item) => switch (item) {
  StorePair(:final first, :final second) =>
    '${first.store.id}+${second.store.id}',
  SingleCard(:final card) => card.store.id,
};

List<String> _shownAll(List<CreatorDeckItem> items) =>
    items.map(_show).toList();

void main() {
  test('pairs store cards in order', () {
    final cards = <StoreCard>[
      discoveryStore('s1'),
      discoveryStore('s2'),
      discoveryStore('s3'),
      discoveryStore('s4'),
    ];

    final items = pairStores(cards, const {});

    expect(_shownAll(items), ['s1+s2', 's3+s4']);
  });

  test('keeps an odd last store as a single card', () {
    final items = pairStores([
      discoveryStore('s1'),
      discoveryStore('s2'),
      discoveryStore('s3'),
    ], const {});

    expect(_shownAll(items), ['s1+s2', 's3']);
    expect(items.last, isA<SingleCard>());
  });

  test('turns a pair with one finished store into a single card', () {
    final items = pairStores(
      [discoveryStore('s1'), discoveryStore('s2'), discoveryStore('s3')],
      {const DiscoveryTarget.store('s1')},
    );

    // 짝은 오늘 목록의 처음 차례로 정해진다. s1이 끝나도 s2가 s3와 새로 짝이 되지 않고
    // 남은 한 장 카드로 바뀐다(덱이 줄어들 때마다 짝이 바뀌면 화면이 어지럽다).
    expect(_shownAll(items), ['s2', 's3']);
    expect(items, everyElement(isA<SingleCard>()));

    final single = pairStores(
      [discoveryStore('s1'), discoveryStore('s2')],
      {const DiscoveryTarget.store('s1')},
    );
    expect(_shownAll(single), ['s2']);
    expect(single.single, isA<SingleCard>());
  });

  test('drops a pair when both stores are finished', () {
    final items = pairStores(
      [discoveryStore('s1'), discoveryStore('s2'), discoveryStore('s3')],
      {const DiscoveryTarget.store('s1'), const DiscoveryTarget.store('s2')},
    );

    expect(_shownAll(items), ['s3']);
  });

  test('is stable for the same input', () {
    final cards = <StoreCard>[
      discoveryStore('s1'),
      discoveryStore('s2'),
      discoveryStore('s3'),
    ];
    final done = {const DiscoveryTarget.store('zzz')};

    expect(
      _shownAll(pairStores(cards, done)),
      _shownAll(pairStores(cards, done)),
    );
    // 입력 목록을 바꾸지 않는다.
    expect(cards.map((c) => c.target).toList(), [
      const DiscoveryTarget.store('s1'),
      const DiscoveryTarget.store('s2'),
      const DiscoveryTarget.store('s3'),
    ]);
  });

  test('treats a returned store with a new round as a different item', () {
    final cards = <StoreCard>[
      discoveryStore('s1'),
      discoveryStore('s2'),
      discoveryStore('s3'),
    ];
    const s1 = DiscoveryTarget.store('s1');
    const s3 = DiscoveryTarget.store('s3');

    final before = pairStores(cards, const {});
    final after = pairStores(cards, const {}, {s1: 1, s3: 1});

    // 덱은 넘긴 항목을 `==`로 기억한다. 돌아온 가게는 새 항목이어야 다시 보인다.
    expect(after[0], isNot(before[0]));
    expect(after[1], isNot(before[1]));
    expect(after[0], pairStores(cards, const {}, {s1: 1})[0]);
    expect((after[1] as SingleCard).round, 1);
  });
}
