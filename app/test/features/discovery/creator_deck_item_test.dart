import 'package:cora/features/discovery/domain/creator_deck_item.dart';
import 'package:cora/features/discovery/domain/discovery_card.dart';
import 'package:cora/features/discovery/domain/discovery_target.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_discovery_repository.dart';

/// 덱 항목을 `s1+s2`, `s3`, `c1`처럼 읽기 쉬운 글로 바꾼다.
String _show(CreatorDeckItem item) => switch (item) {
  StorePair(:final first, :final second) =>
    '${first.store.id}+${second.store.id}',
  SingleCard(:final card) => switch (card) {
    StoreCard() => card.store.id,
    CampaignCard() => card.campaignId,
  },
};

List<String> _shownAll(List<CreatorDeckItem> items) =>
    items.map(_show).toList();

void main() {
  test('pairs store cards in order and leaves campaigns alone', () {
    final cards = <DiscoveryCard>[
      discoveryStore('s1'),
      discoveryCampaign('c1'),
      discoveryStore('s2'),
      discoveryStore('s3'),
      discoveryCampaign('c2'),
      discoveryStore('s4'),
    ];

    final items = pairStores(cards, const {});

    // 짝은 첫 번째 가게의 자리에 놓이고, 캠페인은 그대로다.
    expect(_shownAll(items), ['s1+s2', 'c1', 's3+s4', 'c2']);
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
      [discoveryStore('s1'), discoveryStore('s2'), discoveryCampaign('c1')],
      {const DiscoveryTarget.store('s1'), const DiscoveryTarget.store('s2')},
    );

    expect(_shownAll(items), ['c1']);
  });

  test('drops finished campaigns too', () {
    final items = pairStores(
      [discoveryCampaign('c1'), discoveryCampaign('c2')],
      {const DiscoveryTarget.campaign('c1')},
    );

    expect(_shownAll(items), ['c2']);
  });

  test('is stable for the same input', () {
    final cards = <DiscoveryCard>[
      discoveryStore('s1'),
      discoveryCampaign('c1'),
      discoveryStore('s2'),
      discoveryStore('s3'),
    ];
    final done = {const DiscoveryTarget.campaign('zzz')};

    expect(
      _shownAll(pairStores(cards, done)),
      _shownAll(pairStores(cards, done)),
    );
    // 입력 목록을 바꾸지 않는다.
    expect(cards.map((c) => c.target).toList(), [
      const DiscoveryTarget.store('s1'),
      const DiscoveryTarget.campaign('c1'),
      const DiscoveryTarget.store('s2'),
      const DiscoveryTarget.store('s3'),
    ]);
  });
}
