import '../../offer_terms/domain/offer_terms.dart';
import '../../store_browse/domain/store_summary.dart';
import 'offer_kind.dart';
import 'offer_view.dart';

/// 크리에이터가 받은 오퍼 하나. 조건은 보낸 때의 사본이라 가게의 기본 조건이 바뀌어도 그대로다.
class ReceivedOffer {
  const ReceivedOffer({
    required this.id,
    required this.store,
    required this.terms,
    required this.view,
    required this.receivedAt,
    required this.version,
    required this.respondDueAt,
    this.kind = OfferKind.standard,
    this.storeIntro,
    this.bestShootingTime,
    this.canUndoDecline = false,
    this.needsInstagram = false,
    this.myTurn = true,
  });

  final String id;
  final StoreSummary store;
  final String? storeIntro;
  final String? bestShootingTime;
  final OfferTerms terms;
  final OfferView view;
  final DateTime receivedAt;

  /// 지금 보고 있는 판본의 번호. 수락은 이 번호와 함께 보내, 그사이 새 판본이 나왔으면 서버가 거절한다.
  final int version;

  /// 빠른 입찰이면 [OfferKind.bid]다. 카드 표지가 `빠른 입찰 · …`로 바뀐다.
  final OfferKind kind;

  /// 답해야 하는 기한. 입찰 카드의 표지가 남은 날을 센다.
  final DateTime respondDueAt;

  /// 방금 거절해 30초 안에 되돌릴 수 있다.
  final bool canUndoDecline;

  /// 조회수 보상을 받으려면 인스타그램 연동이 필요한데 아직 연동하지 않았다. 이 오퍼는 수락할 수 없다.
  /// 서버는 답을 기다리는 오퍼에서만 true로 보낸다.
  final bool needsInstagram;

  /// 크리에이터가 답할 차례다. 사장님이 판본을 보내 상대 차례인 오퍼는 false라서 `새 오퍼` 카드로 나오지 않는다.
  final bool myTurn;

  ReceivedOffer copyWith({OfferView? view, bool? canUndoDecline}) =>
      ReceivedOffer(
        id: id,
        store: store,
        storeIntro: storeIntro,
        bestShootingTime: bestShootingTime,
        terms: terms,
        view: view ?? this.view,
        receivedAt: receivedAt,
        version: version,
        kind: kind,
        respondDueAt: respondDueAt,
        canUndoDecline: canUndoDecline ?? this.canUndoDecline,
        needsInstagram: needsInstagram,
        myTurn: myTurn,
      );
}
