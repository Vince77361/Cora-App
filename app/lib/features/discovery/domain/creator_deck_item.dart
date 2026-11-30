import 'discovery_card.dart';
import 'discovery_target.dart';

/// 크리에이터 발견(08) 덱의 한 장. 카드 한 장이거나, 가게 둘을 한 화면에 묶은 짝이다.
///
/// [round]는 그 항목의 가게가 덱에 돌아온 횟수다. 덱은 넘긴 항목을 `==`로 기억하고, 부모가 그 항목을 뺀
/// 목록을 한 번 그려야 잊는다. 저장 실패가 빨리 오면 가게가 빠졌다 돌아오는 일이 한 프레임 안에 끝나
/// 덱이 그 항목을 계속 숨기므로, 돌아올 때마다 [round]가 올라 덱에는 새 항목으로 보이게 한다.
sealed class CreatorDeckItem {
  const CreatorDeckItem({this.round = 0});

  final int round;
}

/// 카드 한 장(짝이 없는 가게 카드).
class SingleCard extends CreatorDeckItem {
  const SingleCard(this.card, {super.round});

  final StoreCard card;

  // 덱이 `==`로 카드를 알아본다. 덱 목록은 상태가 바뀔 때마다 새로 만들어지므로 같은 카드는 같은 항목이어야
  // 날아가는 카드가 되살아나지 않는다.
  @override
  bool operator ==(Object other) =>
      other is SingleCard && other.card == card && other.round == round;

  @override
  int get hashCode => Object.hash(card, round);
}

/// 한 화면에 위·아래로 놓이는 가게 둘(설계 6장 R13). [first]가 위, [second]가 아래다.
/// [round]는 두 가게가 돌아온 횟수의 합이다(어느 쪽이 돌아와도 새 항목이 된다).
class StorePair extends CreatorDeckItem {
  const StorePair(this.first, this.second, {super.round});

  final StoreCard first;
  final StoreCard second;

  @override
  bool operator ==(Object other) =>
      other is StorePair &&
      other.first == first &&
      other.second == second &&
      other.round == round;

  @override
  int get hashCode => Object.hash(first, second, round);
}

/// 오늘 목록의 가게 카드를 나온 차례대로 둘씩 묶는다.
///
/// 짝은 끝난 카드(`done`)를 빼기 전의 목록으로 정한다. 덱이 줄 때마다 남은 가게끼리 다시 묶으면 눈앞의
/// 짝이 바뀌어 버리기 때문이다. 짝 중 하나가 끝났으면 남은 하나는 [SingleCard]가 되고, 둘 다 끝났으면
/// 짝은 사라진다. 짝이 안 맞는 마지막 가게는 [SingleCard]다. [rounds]는 가게별로 덱에 돌아온
/// 횟수다(없으면 0). 같은 입력이면 같은 결과다(순수 함수).
List<CreatorDeckItem> pairStores(
  List<StoreCard> cards,
  Set<DiscoveryTarget> done, [
  Map<DiscoveryTarget, int> rounds = const {},
]) {
  int roundOf(StoreCard card) => rounds[card.target] ?? 0;
  final items = <CreatorDeckItem>[];
  for (var index = 0; index < cards.length; index += 2) {
    final alive = [
      cards[index],
      if (index + 1 < cards.length) cards[index + 1],
    ].where((s) => !done.contains(s.target)).toList();
    if (alive.length == 2) {
      items.add(
        StorePair(
          alive[0],
          alive[1],
          round: roundOf(alive[0]) + roundOf(alive[1]),
        ),
      );
    } else if (alive.length == 1) {
      items.add(SingleCard(alive.single, round: roundOf(alive.single)));
    }
  }
  return items;
}
