import 'discovery_card.dart';
import 'discovery_target.dart';

/// 크리에이터 발견(08) 덱의 한 장. 카드 한 장이거나, 가게 둘을 한 화면에 묶은 짝이다.
sealed class CreatorDeckItem {
  const CreatorDeckItem();
}

/// 지금까지처럼 카드 한 장(캠페인 카드, 짝이 없는 가게 카드).
class SingleCard extends CreatorDeckItem {
  const SingleCard(this.card);

  final DiscoveryCard card;

  // 덱이 `==`로 카드를 알아본다. 덱 목록은 상태가 바뀔 때마다 새로 만들어지므로 같은 카드는 같은 항목이어야
  // 날아가는 카드가 되살아나지 않는다.
  @override
  bool operator ==(Object other) => other is SingleCard && other.card == card;

  @override
  int get hashCode => card.hashCode;
}

/// 한 화면에 위·아래로 놓이는 가게 둘(설계 6장 R13). [first]가 위, [second]가 아래다.
class StorePair extends CreatorDeckItem {
  const StorePair(this.first, this.second);

  final StoreCard first;
  final StoreCard second;

  @override
  bool operator ==(Object other) =>
      other is StorePair && other.first == first && other.second == second;

  @override
  int get hashCode => Object.hash(first, second);
}

/// 오늘 목록에서 가게 카드를 나온 차례대로 둘씩 묶는다. 짝은 첫 번째 가게의 자리에 놓이고,
/// 캠페인 카드는 그대로다.
///
/// 짝은 끝난 카드(`done`)를 빼기 전의 목록으로 정한다. 덱이 줄 때마다 남은 가게끼리 다시 묶으면 눈앞의
/// 짝이 바뀌어 버리기 때문이다. 짝 중 하나가 끝났으면 남은 하나는 [SingleCard]가 되고, 둘 다 끝났으면
/// 짝은 사라진다. 짝이 안 맞는 마지막 가게는 [SingleCard]다. 같은 입력이면 같은 결과다(순수 함수).
List<CreatorDeckItem> pairStores(
  List<DiscoveryCard> cards,
  Set<DiscoveryTarget> done,
) {
  final stores = cards.whereType<StoreCard>().toList();
  final items = <CreatorDeckItem>[];
  var storeIndex = 0;
  for (final card in cards) {
    switch (card) {
      case CampaignCard():
        if (!done.contains(card.target)) items.add(SingleCard(card));
      case StoreCard():
        final index = storeIndex++;
        // 짝의 둘째 가게는 첫째 가게의 자리에서 이미 처리했다.
        if (index.isOdd) continue;
        final alive = [
          card,
          if (index + 1 < stores.length) stores[index + 1],
        ].where((s) => !done.contains(s.target)).toList();
        if (alive.length == 2) {
          items.add(StorePair(alive[0], alive[1]));
        } else if (alive.length == 1) {
          items.add(SingleCard(alive.single));
        }
    }
  }
  return items;
}
